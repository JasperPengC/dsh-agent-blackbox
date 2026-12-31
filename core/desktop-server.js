/**
 * Native macOS app sidecar entry.
 *
 * Serves the existing UI on loopback only. The SwiftUI host owns this process
 * and opens the READY URL in WKWebView; this entry never launches a browser.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { startServer } from "./server.js";
const FIXTURE_URL = new URL('../fixtures/mission-demo.ndjson', import.meta.url);
/** Keep desktop-generated data out of DSH's profile by default. */
export function applyDesktopCacheDefaults(home = homedir()) {
    const root = join(home, 'Library', 'Caches', 'AgentBlackbox');
    if (!process.env['BLACKBOX_CACHE'])
        process.env['BLACKBOX_CACHE'] = join(root, 'overview-cache.json');
    if (!process.env['BLACKBOX_EVENT_CACHE'])
        process.env['BLACKBOX_EVENT_CACHE'] = join(root, 'events');
    if (!process.env['BLACKBOX_SNAPSHOT_CACHE'])
        process.env['BLACKBOX_SNAPSHOT_CACHE'] = join(root, 'snapshots');
}
export async function startDesktopServer() {
    applyDesktopCacheDefaults();
    return startServer({
        file: fileURLToPath(FIXTURE_URL),
        host: '127.0.0.1',
        port: 0,
    });
}
export async function main() {
    const server = await startDesktopServer();
    process.stdout.write(`READY ${server.url}/overview\n`);
    let stopping = false;
    let parentWatchdog;
    const stop = () => {
        if (stopping)
            return;
        stopping = true;
        if (parentWatchdog !== undefined)
            clearInterval(parentWatchdog);
        void server.close().then(() => {
            process.stdout.write('STOPPED\n');
        }, (error) => {
            process.stderr.write(`desktop server shutdown failed: ${error instanceof Error ? error.message : String(error)}\n`);
            process.exitCode = 1;
        });
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    const parentPid = Number(process.env['BLACKBOX_PARENT_PID']);
    if (Number.isSafeInteger(parentPid) && parentPid > 1) {
        parentWatchdog = setInterval(() => {
            try {
                process.kill(parentPid, 0);
            }
            catch (error) {
                if (error.code === 'ESRCH')
                    stop();
            }
        }, 500);
        parentWatchdog.unref();
    }
}
const invokedPath = process.argv[1];
const isEntry = invokedPath !== undefined && pathToFileURL(invokedPath).href === import.meta.url;
if (isEntry) {
    main().catch((error) => {
        process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
        process.exitCode = 1;
    });
}
