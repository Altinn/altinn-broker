import http from 'k6/http';
import { check, sleep } from 'k6';
import crypto from 'k6/crypto';
import { buildInitializeFileTransferPayload } from '../helpers/brokerPayloadBuilder.js';
import { getSenderAltinnToken, getRecipientAltinnToken } from '../helpers/altinnTokenService.js';

const baseUrl = __ENV.base_url;
const apiUrl = `${baseUrl}/broker/api/v1/filetransfer`;
const resourceId = 'bruksmonster-broker';
const POLL_ATTEMPTS = 20;
const POLL_INTERVAL_SECONDS = 30;

const TUS_CLIENT_VERSION = '1.0.0';

export const Status = {
    Published: { code: 3, name: 'published' },
    AllConfirmedDownloaded: { code: 5, name: 'allconfirmeddownloaded' },
};

function hasStatus(value, status) {
    if (typeof value === 'number') return value === status.code;
    if (typeof value === 'string') return value.toLowerCase() === status.name;
    return false;
}

async function authHeaders(role, extra = {}) {
    const token = role === 'recipient' ? await getRecipientAltinnToken() : await getSenderAltinnToken();
    check(token, { [`${role} Altinn token obtained`]: t => typeof t === 'string' && t.length > 0 });
    return { Authorization: `Bearer ${token}`, ...extra };
}

function header(response, name) {
    const key = Object.keys(response.headers).find(k => k.toLowerCase() === name.toLowerCase());
    return key ? response.headers[key] : undefined;
}

function stepError(step, response) {
    return new Error(`${step} failed. Status: ${response.status}. Body: ${response.body}`);
}

export async function initializeFileTransfer(recipient) {
    const headers = await authHeaders('sender', { 'Content-Type': 'application/json', Accept: 'application/json' });
    const payload = buildInitializeFileTransferPayload(recipient);
    const response = http.post(apiUrl, JSON.stringify(payload), { headers });
    if (!check(response, { 'Initialize status 200': r => r.status === 200 })) {
        throw stepError('Initialize', response);
    }

    const fileTransferId = response.json('fileTransferId');
    if (!check(fileTransferId, { 'File transfer ID obtained': id => typeof id === 'string' && id.length > 0 })) {
        throw new Error('Initialize returned no fileTransferId');
    }
    console.log(`Initialized file transfer ${fileTransferId}`);
    return fileTransferId;
}

export async function uploadDirect(fileTransferId, bytes) {
    const headers = await authHeaders('sender', { 'Content-Type': 'application/octet-stream' });
    const response = http.post(`${apiUrl}/${fileTransferId}/upload`, bytes, { headers });
    if (!check(response, { 'Upload status 200': r => r.status === 200 })) {
        throw stepError('Upload', response);
    }
    console.log('Direct upload completed');
}

export async function initializeAndUpload(recipient, bytes, fileName) {
    const meta = buildInitializeFileTransferPayload(recipient);
    const formBody = {
        'Metadata.FileName': fileName,
        'Metadata.ResourceId': meta.resourceId,
        'Metadata.SendersFileTransferReference': meta.sendersFileTransferReference,
        'Metadata.Sender': meta.sender,
        'Metadata.Recipients[0]': meta.recipients[0],
        'Metadata.DisableVirusScan': String(!!meta.disableVirusScan),
        'Metadata.PropertyList.testTag': meta.propertyList.testTag,
        'Metadata.PropertyList.useCase': meta.propertyList.useCase,
        'Metadata.PropertyList.description': meta.propertyList.description,
        'FileTransfer': http.file(bytes, fileName, 'text/plain'),
    };

    const headers = await authHeaders('sender');
    const response = http.post(`${apiUrl}/upload`, formBody, { headers });
    if (!check(response, { 'InitializeAndUpload status 200': r => r.status === 200 })) {
        throw stepError('InitializeAndUpload', response);
    }

    const fileTransferId = response.json('fileTransferId');
    if (!check(fileTransferId, { 'InitializeAndUpload fileTransferId obtained': id => typeof id === 'string' && id.length > 0 })) {
        throw new Error('InitializeAndUpload returned no fileTransferId');
    }
    console.log(`InitializeAndUpload created file transfer ${fileTransferId}`);
    return fileTransferId;
}

/** Creates the tus upload and returns its absolute URL. */
export async function tusCreateUpload(fileTransferId, uploadLength) {
    const headers = await authHeaders('sender', {
        'Tus-Resumable': TUS_CLIENT_VERSION,
        'Upload-Length': String(uploadLength),
    });
    const response = http.post(`${apiUrl}/upload/tus/${fileTransferId}`, null, { headers });
    if (!check(response, { 'tus create status 201': r => r.status === 201 })) {
        throw stepError('tus create', response);
    }

    const location = header(response, 'Location');
    if (!check(location, { 'tus create returned Location': l => typeof l === 'string' && l.length > 0 })) {
        throw new Error('tus create returned no Location header');
    }
    console.log(`tus upload created at ${location}`);
    return location.startsWith('http') ? location : `${baseUrl}${location}`;
}

/** Asks the server how many bytes it has, as a client does before resuming. */
export async function tusGetOffset(uploadUrl) {
    const headers = await authHeaders('sender', { 'Tus-Resumable': TUS_CLIENT_VERSION });
    const response = http.request('HEAD', uploadUrl, null, { headers });
    if (!check(response, { 'tus HEAD status 200': r => r.status === 200 })) {
        throw stepError('tus HEAD', response);
    }
    return Number(header(response, 'Upload-Offset'));
}

/** Sends bytes[fromOffset, toOffset) in chunks of chunkSize. Returns the final offset. */
export async function tusUploadChunks(uploadUrl, bytes, { chunkSize, fromOffset = 0, toOffset = bytes.byteLength }) {
    const baseHeaders = await authHeaders('sender', {
        'Tus-Resumable': TUS_CLIENT_VERSION,
        'Content-Type': 'application/offset+octet-stream',
    });
    let offset = fromOffset;
    while (offset < toOffset) {
        const end = Math.min(offset + chunkSize, toOffset);
        const headers = { ...baseHeaders, 'Upload-Offset': String(offset) };
        const response = http.patch(uploadUrl, bytes.slice(offset, end), { headers });

        const ok = check(response, {
            'tus PATCH status 204': r => r.status === 204,
            'tus PATCH advanced Upload-Offset': r => Number(header(r, 'Upload-Offset')) === end,
        });
        if (!ok) {
            throw stepError(`tus PATCH at offset ${offset}`, response);
        }
        console.log(`tus PATCH ${offset}-${end}: status ${response.status}`);
        offset = end;
    }
    console.log(`tus sent bytes ${fromOffset}-${offset}`);
    return offset;
}

export async function waitForStatus(fileTransferId, status) {
    const headers = await authHeaders('sender');
    let statusValue = null;

    for (let attempt = 1; attempt <= POLL_ATTEMPTS; attempt++) {
        sleep(POLL_INTERVAL_SECONDS);
        const response = http.get(`${apiUrl}/${fileTransferId}/details`, { headers });

        if (response.status === 200) {
            statusValue = response.json('fileTransferStatus');
            if (hasStatus(statusValue, status)) {
                console.log(`${fileTransferId} reached ${status.name} on attempt ${attempt}/${POLL_ATTEMPTS}`);
                break;
            }
            console.log(`${fileTransferId} not yet ${status.name} on attempt ${attempt}/${POLL_ATTEMPTS} (status=${statusValue})`);
        } else if (response.status === 404) {
            console.log(`${fileTransferId} not found on attempt ${attempt}/${POLL_ATTEMPTS}`);
        } else if (response.status === 401 || response.status === 403) {
            throw stepError(`Polling ${fileTransferId}`, response);
        } else {
            console.error(`Polling ${fileTransferId} failed. Status: ${response.status}. Body: ${response.body}`);
        }
    }

    const reached = hasStatus(statusValue, status);
    check(reached, { [`File transfer reached ${status.name} within ${POLL_ATTEMPTS * POLL_INTERVAL_SECONDS}s`]: r => r === true });
    if (!reached) {
        throw new Error(`${fileTransferId} never reached ${status.name} (last status=${statusValue})`);
    }
}

export async function searchAsRecipient(fileTransferId) {
    const headers = await authHeaders('recipient');
    const response = http.get(`${apiUrl}/${fileTransferId}`, { headers });
    if (!check(response, { 'File transfer found by recipient status 200': r => r.status === 200 })) {
        throw stepError('Recipient lookup', response);
    }
}

export async function downloadAndVerify(fileTransferId, expectedBytes) {
    const headers = await authHeaders('recipient');
    const response = http.get(`${apiUrl}/${fileTransferId}/download`, { headers, responseType: 'binary' });
    if (!check(response, { 'File download status 200': r => r.status === 200 })) {
        throw stepError('Download', response);
    }

    const verified = check(response.body, {
        'Downloaded hash equals fixture': b => crypto.sha256(b, 'hex') === crypto.sha256(expectedBytes, 'hex'),
        'Downloaded length equals fixture length': b => b.byteLength === expectedBytes.byteLength,
    });
    if (!verified) {
        throw new Error(`Downloaded content for ${fileTransferId} does not match fixture (got ${response.body.byteLength} bytes, expected ${expectedBytes.byteLength})`);
    }
}

export async function confirmDownload(fileTransferId) {
    const headers = await authHeaders('recipient');
    const response = http.post(`${apiUrl}/${fileTransferId}/confirmdownload`, null, { headers });
    if (!check(response, { 'Confirm download status 204': r => r.status === 204 })) {
        throw stepError('Confirm download', response);
    }
}

export async function verifyStatus(fileTransferId, status) {
    const headers = await authHeaders('sender');
    const response = http.get(`${apiUrl}/${fileTransferId}`, { headers });
    if (!check(response, { 'Get file transfer status 200': r => r.status === 200 })) {
        throw stepError('Get file transfer', response);
    }
    check(response.json('fileTransferStatus'), { [`File transfer has status ${status.name}`]: v => hasStatus(v, status) });
}

export async function verifyListedAsSender(fileTransferIds) {
    const headers = await authHeaders('sender');
    const url = `${apiUrl}?resourceId=${encodeURIComponent(resourceId)}&role=Sender`;
    const response = http.get(url, { headers });
    if (!check(response, { 'GetFileTransfers status 200': r => r.status === 200 })) {
        throw stepError('GetFileTransfers', response);
    }

    const ids = Array.isArray(response.json()) ? response.json() : [];
    fileTransferIds.forEach((id, i) => {
        check(ids, { [`GetFileTransfers contains transfer #${i + 1}`]: list => list.includes(id) });
    });
}
