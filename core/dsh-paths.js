import { homedir } from 'node:os';
import { join } from 'node:path';
export function dshSessionsRoot() {
    const dshHome = process.env['DSH_HOME'] ?? join(homedir(), '.dsh');
    return process.env['DSH_SESSIONS_DIR'] ?? join(dshHome, 'sessions');
}
