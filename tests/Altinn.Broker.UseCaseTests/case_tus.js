import { check } from 'k6';
import {
    Status,
    initializeFileTransfer,
    tusCreateUpload,
    tusUploadChunks,
    tusGetOffset,
    waitForStatus,
    searchAsRecipient,
    downloadAndVerify,
    confirmDownload,
    verifyStatus,
    verifyListedAsSender,
} from './steps/fileTransferSteps.js';

const recipient = __ENV.recipient;

export const options = {
    thresholds: { checks: ['rate==1'] },
    vus: 1,
    iterations: 1,
};

const fixtureBytes = open('./fixtures/usecase-broker-test-file.txt', 'b');

// The fixture is 66 bytes, so this gives 5 PATCH requests
const CHUNK_SIZE = 16;

export default async function () {
    try {
        const fileTransferId = await initializeFileTransfer(recipient);
        const uploadUrl = await tusCreateUpload(fileTransferId, fixtureBytes.byteLength);

        // Send one chunk, then resume from the offset the server reports, as a client does after an interruption
        await tusUploadChunks(uploadUrl, fixtureBytes, { chunkSize: CHUNK_SIZE, toOffset: CHUNK_SIZE });
        const offset = await tusGetOffset(uploadUrl);
        if (!check(offset, { 'tus HEAD reports offset after first chunk': o => o === CHUNK_SIZE })){
            throw new Error(`tus HEAD reported offset ${offset}, expected ${CHUNK_SIZE}`)
        }
        await tusUploadChunks(uploadUrl, fixtureBytes, { chunkSize: CHUNK_SIZE, fromOffset: offset });

        await waitForStatus(fileTransferId, Status.Published);
        await searchAsRecipient(fileTransferId);
        await downloadAndVerify(fileTransferId, fixtureBytes);
        await confirmDownload(fileTransferId);
        await verifyStatus(fileTransferId, Status.AllConfirmedDownloaded);
        await verifyListedAsSender([fileTransferId]);
    } catch (e) {
        check(false, { 'No exceptions in test execution': () => false });
        throw e;
    }
}
