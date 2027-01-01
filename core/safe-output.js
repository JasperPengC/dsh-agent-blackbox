import { randomBytes } from 'node:crypto';
import { closeSync, fchmodSync, fsyncSync, linkSync, mkdirSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
/** Publishes one private file with an atomic no-replace link, including concurrent writers. */
export function writePrivateFileExclusive(file, contents) {
    if (!file || file.includes('\0') || file.split(/[\\/]/).includes('..') || ['.', '..', ''].includes(basename(file)) || /[\\/]$/.test(file))
        throw new Error('输出路径不合法。');
    let temp;
    let fd;
    try {
        const directory = dirname(file);
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        temp = join(directory, `.blackbox-${randomBytes(16).toString('hex')}.tmp`);
        fd = openSync(temp, 'wx', 0o600);
        fchmodSync(fd, 0o600);
        writeFileSync(fd, contents, 'utf8');
        fsyncSync(fd);
        closeSync(fd);
        fd = undefined;
        // link(2) fails with EEXIST if another writer creates the target at any point.
        linkSync(temp, file);
    }
    catch (error) {
        if (objectCode(error) === 'EEXIST')
            throw new Error('目标文件已存在，未覆盖。');
        throw new Error('无法安全写入新文件。');
    }
    finally {
        if (fd !== undefined) {
            try {
                closeSync(fd);
            }
            catch { }
        }
        if (temp !== undefined) {
            try {
                unlinkSync(temp);
            }
            catch { }
        }
    }
}
function objectCode(error) {
    return typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
}
