import { check } from 'k6';
import {
    Status,
    initializeFileTransfer,
    uploadDirect,
    initializeAndUpload,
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

// open() is only allowed in the init context, so fixtures are loaded here and passed to the steps
const fixtureBytes = open('./fixtures/usecase-broker-test-file.txt', 'b');
const fixture2Bytes = open('./fixtures/usecase-broker-test-file2.txt', 'b');

export default async function () {
    let fileTransferId = null;
    let initializeAndUploadId = null;

    check(false, { 'Intentional failure to test workflow': () => false });

    // TC1–TC7: initialize, upload, download, confirm
    try {
        fileTransferId = await initializeFileTransfer(recipient);                    // TC1
        await uploadDirect(fileTransferId, fixtureBytes);                            // TC2
        await waitForStatus(fileTransferId, Status.Published);                       // TC3
        await searchAsRecipient(fileTransferId);                                     // TC4
        await downloadAndVerify(fileTransferId, fixtureBytes);                       // TC5
        await confirmDownload(fileTransferId);                                       // TC6
        await verifyStatus(fileTransferId, Status.AllConfirmedDownloaded);           // TC7
    } catch (e) {
        check(false, { 'No exceptions in initialize flow (TC1–TC7)': () => false });
        console.error(`Initialize flow failed: ${e.message}`);
    }

    // TC8: initialize and upload in one request
    try {
        initializeAndUploadId = await initializeAndUpload(recipient, fixture2Bytes, 'usecase-broker-test-file2.txt');
        await waitForStatus(initializeAndUploadId, Status.Published);
    } catch (e) {
        check(false, { 'No exceptions in initializeAndUpload flow (TC8)': () => false });
        console.error(`InitializeAndUpload flow failed: ${e.message}`);
    }

    // TC9: list the transfers the flows above created
    const createdIds = [fileTransferId, initializeAndUploadId].filter(Boolean);
    if (createdIds.length > 0) {
        await verifyListedAsSender(createdIds);
    }
}
