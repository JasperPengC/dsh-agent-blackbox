import { Worker } from 'node:worker_threads';
const WORKER_FILE = import.meta.url.endsWith('.js') ? './reliability-worker.js' : './reliability-worker.ts';
const WORKER_URL = new URL(WORKER_FILE, import.meta.url);
const MAX_AGE_MS = 15_000;
const TIMEOUT_MS = 120_000;
const memo = new Map();
const inflight = new Map();
let nextId = 0;
function queryKey(options) {
    return JSON.stringify({ roots: options.roots ?? null, runtime: options.runtime ?? null, limit: options.limit ?? 500, evidenceLimit: options.evidenceLimit ?? 12 });
}
function startWorker(key, options) {
    if (inflight.has(key))
        return;
    let worker;
    try {
        worker = new Worker(WORKER_URL);
    }
    catch {
        memo.set(key, { loading: false, error: '可靠性扫描 worker 无法启动。', at: Date.now() });
        return;
    }
    const id = ++nextId;
    let settled = false;
    const finish = (snapshot) => {
        if (settled)
            return;
        settled = true;
        clearTimeout(timer);
        if (inflight.get(key)?.id !== id)
            return;
        inflight.delete(key);
        memo.set(key, snapshot);
        while (memo.size > 8) {
            const first = memo.keys().next().value;
            if (first === undefined)
                break;
            memo.delete(first);
        }
        void worker.terminate();
    };
    const timer = setTimeout(() => finish({ loading: false, error: '可靠性扫描超时。', at: Date.now() }), TIMEOUT_MS);
    timer.unref?.();
    inflight.set(key, { id, worker, timer });
    worker.on('message', (message) => {
        if (message.id !== id)
            return;
        if (message.ok && message.report)
            finish({ loading: false, report: message.report, at: Date.now() });
        else
            finish({ loading: false, error: message.error ?? '可靠性扫描失败。', at: Date.now() });
    });
    worker.on('error', () => finish({ loading: false, error: '可靠性扫描 worker 出错。', at: Date.now() }));
    worker.on('exit', () => finish({ loading: false, error: '可靠性扫描 worker 提前退出。', at: Date.now() }));
    try {
        worker.postMessage({ id, options });
    }
    catch {
        finish({ loading: false, error: '可靠性扫描 worker 无法接收请求。', at: Date.now() });
    }
}
export function reliabilitySnapshot(options, refresh = false) {
    const key = queryKey(options);
    const hit = memo.get(key);
    if (inflight.has(key))
        return { loading: true, ...(hit?.report ? { report: hit.report } : {}), at: hit?.at ?? 0 };
    if (hit && !refresh && Date.now() - hit.at <= MAX_AGE_MS)
        return hit;
    startWorker(key, options);
    return { loading: true, ...(hit?.report ? { report: hit.report } : {}), at: hit?.at ?? 0 };
}
export function disposeReliability() {
    for (const { worker, timer } of inflight.values()) {
        clearTimeout(timer);
        void worker.terminate();
    }
    inflight.clear();
    memo.clear();
}
