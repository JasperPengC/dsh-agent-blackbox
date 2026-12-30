import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { scanReliability } from "./reliability.js";
import { compareReliabilitySnapshots, parseReliabilitySnapshot, toReliabilitySnapshot } from "./reliability-snapshot.js";
import { writePrivateFileExclusive } from "./safe-output.js";
const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
const RUNTIMES = new Set(['dsh', 'claude-code', 'codex']);
function readSnapshot(file) {
    const fd = openSync(file, 'r');
    try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.size > MAX_SNAPSHOT_BYTES)
            throw new Error('无效的可靠性快照。');
        const buffer = Buffer.alloc(MAX_SNAPSHOT_BYTES + 1);
        let length = 0;
        while (length < buffer.length) {
            const bytes = readSync(fd, buffer, length, buffer.length - length, null);
            if (bytes === 0)
                break;
            length += bytes;
        }
        if (length > MAX_SNAPSHOT_BYTES)
            throw new Error('无效的可靠性快照。');
        return parseReliabilitySnapshot(JSON.parse(buffer.toString('utf8', 0, length)));
    }
    finally {
        closeSync(fd);
    }
}
function required(value) {
    if (value === undefined || value.trim().length === 0)
        throw new Error('缺少必要参数。');
    return value;
}
/** CLI subcommand handler. Errors never echo paths, labels or snapshot content. */
export function runReliabilityCommand(args) {
    try {
        const [command, ...rest] = args;
        if (command === 'snapshot') {
            const parsed = parseArgs({ args: rest, strict: true, allowPositionals: false, options: { out: { type: 'string' }, runtime: { type: 'string' }, limit: { type: 'string' } } });
            const out = required(parsed.values.out);
            const runtime = parsed.values.runtime;
            if (runtime !== undefined && !RUNTIMES.has(runtime))
                throw new Error('无效的 runtime。');
            const rawLimit = parsed.values.limit;
            if (rawLimit !== undefined && !/^[1-9]\d{0,2}$/.test(rawLimit))
                throw new Error('无效的 limit。');
            const limit = rawLimit === undefined ? 500 : Number(rawLimit);
            if (limit > 500)
                throw new Error('无效的 limit。');
            const snapshot = toReliabilitySnapshot(scanReliability({ ...(runtime === undefined ? {} : { runtime: runtime }), limit }));
            writePrivateFileExclusive(out, JSON.stringify(snapshot, null, 2) + '\n');
            process.stdout.write('已保存匿名可靠性快照。\n');
            return 0;
        }
        if (command === 'compare') {
            const parsed = parseArgs({ args: rest, strict: true, allowPositionals: false, options: { before: { type: 'string' }, after: { type: 'string' }, json: { type: 'boolean', default: false }, 'same-session-set': { type: 'boolean', default: false }, 'fail-on-increase': { type: 'boolean', default: false } } });
            const before = readSnapshot(required(parsed.values.before));
            const after = readSnapshot(required(parsed.values.after));
            const comparison = compareReliabilitySnapshots(before, after, { sameSessionSet: parsed.values['same-session-set'] });
            if (parsed.values.json) {
                process.stdout.write(JSON.stringify(comparison, null, 2) + '\n');
            }
            else {
                process.stdout.write(comparison.comparable ? '覆盖完整且相同；已确认会话集合一致，可比较观察记录数量。\n' : '覆盖不完整、不一致或未确认会话集合，观察数量变化不可直接比较。\n');
                for (const pattern of comparison.patterns)
                    process.stdout.write(`${pattern.fingerprint} ${pattern.change} ${pattern.beforeCount} → ${pattern.afterCount} (${pattern.delta >= 0 ? '+' : ''}${pattern.delta})\n`);
                if (comparison.patterns.length === 0)
                    process.stdout.write('当前未观察到可靠性模式。\n');
            }
            if (!parsed.values['fail-on-increase'])
                return 0;
            if (!comparison.comparable)
                return 2;
            return comparison.summary.new + comparison.summary.increased > 0 ? 1 : 0;
        }
        process.stderr.write('用法 blackbox reliability snapshot --out <file> [--runtime dsh|claude-code|codex] [--limit 500]\n或 blackbox reliability compare --before <file> --after <file> [--same-session-set] [--json] [--fail-on-increase]\n');
        return 2;
    }
    catch {
        process.stderr.write('可靠性命令失败，请检查参数、快照格式以及输出文件是否已存在。\n');
        return 2;
    }
}
