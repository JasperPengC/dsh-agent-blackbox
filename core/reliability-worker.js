import { parentPort } from 'node:worker_threads';
import { scanReliability } from "./reliability.js";
parentPort?.on('message', (request) => {
    try {
        const report = scanReliability(request.options);
        parentPort?.postMessage({ id: request.id, ok: true, report });
    }
    catch {
        // Do not send source paths or decoder text through an error message.
        parentPort?.postMessage({ id: request.id, ok: false, error: '可靠性扫描失败，请重试。' });
    }
});
