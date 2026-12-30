import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createCaseBundle, MAX_CASE_BYTES, parseCaseBundle, verifyCaseBundle } from "./case-bundle.js";
import { loadNdjson } from "./ndjson.js";
import { decodeSessionWithDiagnostics } from "./session-source.js";
import { discoverAll } from "./sources.js";
import { writePrivateFileExclusive } from "./safe-output.js";
const usage = '用法为 blackbox case capture --file <session-file> --seq <seq> --out <case.json> 或 blackbox case verify <case.json>';
function readBundleFile(file) {
    const fd = openSync(file, 'r');
    try {
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.size > MAX_CASE_BYTES)
            throw new Error();
        const buffer = Buffer.alloc(MAX_CASE_BYTES + 1);
        let length = 0;
        while (length < buffer.length) {
            const bytes = readSync(fd, buffer, length, buffer.length - length, null);
            if (bytes === 0)
                break;
            length += bytes;
        }
        if (length > MAX_CASE_BYTES)
            throw new Error();
        return JSON.parse(buffer.toString('utf8', 0, length));
    }
    finally {
        closeSync(fd);
    }
}
export function runCaseCommand(args) {
    try {
        const command = args[0];
        if (command === 'verify') {
            if (args.length !== 2 || !args[1] || args[1].startsWith('--'))
                throw new Error(usage);
            let bundle;
            try {
                bundle = readBundleFile(args[1]);
            }
            catch {
                throw new Error('无法读取有效用例，或用例超过 256 KiB。');
            }
            const result = verifyCaseBundle(parseCaseBundle(bundle));
            process.stdout.write(JSON.stringify(result) + '\n');
            return result.ok ? 0 : 1;
        }
        if (command !== 'capture')
            throw new Error(usage);
        let options;
        try {
            options = parseArgs({ args: args.slice(1), strict: true, allowPositionals: false, options: { file: { type: 'string' }, seq: { type: 'string' }, out: { type: 'string' } } });
        }
        catch {
            throw new Error(usage);
        }
        const file = options.values['file'];
        const selected = options.values['seq'];
        const out = options.values['out'];
        if (typeof file !== 'string' || !file || typeof selected !== 'string' || !/^(0|[1-9][0-9]*)$/.test(selected) || !Number.isSafeInteger(Number(selected)) || typeof out !== 'string' || !out)
            throw new Error(usage);
        let bundle;
        try {
            const input = resolve(file);
            const native = discoverAll().find((session) => resolve(session.file) === input);
            if (native)
                bundle = createCaseBundle(decodeSessionWithDiagnostics(native, true).events, Number(selected), native.runtime);
            else {
                if (!file.endsWith('.ndjson'))
                    throw new Error();
                const parsed = loadNdjson(input);
                if (parsed.skipped > 0 || parsed.events.length === 0)
                    throw new Error();
                bundle = createCaseBundle(parsed.events, Number(selected));
            }
        }
        catch {
            throw new Error('无法捕获证据，需明确指定有效 NDJSON 或已发现的原生会话及可复现序号。');
        }
        writePrivateFileExclusive(out, JSON.stringify(bundle, null, 2) + '\n');
        process.stdout.write(JSON.stringify({ ok: true, caseId: bundle.caseId, pattern: bundle.pattern, assertion: bundle.assertion, limitations: bundle.limitations }) + '\n');
        return 0;
    }
    catch (error) {
        process.stderr.write(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : '用例操作失败。' }) + '\n');
        return 2;
    }
}
