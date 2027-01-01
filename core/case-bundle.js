import { createHash } from 'node:crypto';
import { analyzeReliabilitySession } from "./reliability.js";
import { createRetryIndex, feedRetryEvent, queryRetries } from "./retry-diagnostics.js";
import { normalizedTool, normalizedProvider, normalizedFailureCode, normalizedFailureStatus } from '../web/reliability-labels.js';
export const MAX_CASE_EVENTS = 64;
export const MAX_CASE_BYTES = 256 * 1024;
const KINDS = ['tool_failure', 'tool_unknown', 'retry_incomplete', 'retry_started_no_activity'];
const LIMITATIONS = ['missing_tool_call', 'ambiguous_tool_call', 'missing_retry_scheduled', 'missing_retry_started', 'missing_retry_activity', 'missing_retry_metadata'];
const invalid = () => { throw new Error('用例格式不合法或包含不允许的字段。'); };
const object = (value) => typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
const integer = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const present = (value) => typeof value === 'string' && value.length > 0;
const runtimeOf = (value) => value === 'dsh' || value === 'claude-code' || value === 'codex';
const isKind = (value) => KINDS.includes(value);
function canonical(value) {
    if (Array.isArray(value))
        return `[${value.map(canonical).join(',')}]`;
    if (typeof value === 'object' && value !== null) {
        const record = value;
        return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}
function hash(value) {
    return createHash('sha256').update(canonical(value)).digest('hex').slice(0, 32);
}
function analyze(events, runtime) {
    return analyzeReliabilitySession({ events, runtime, sessionId: 'case-session-1', file: 'case', partial: false });
}
function inferRuntime(events) {
    for (const event of events) {
        if (event.kind === 'session.start' && runtimeOf(event.data['runtime']))
            return event.data['runtime'];
        if ((event.kind === 'llm.retry' || event.kind === 'llm.activity') && object(event.data['source'])['runtime'] === 'dsh')
            return 'dsh';
    }
    return 'codex';
}
function retryKey(event) {
    const source = object(event.data['source']);
    if (!present(event.data['retryId']) || !integer(event.data['retry']) || !integer(source['turn']) || !integer(source['step']))
        return undefined;
    return JSON.stringify([event.run, event.session, event.data['retryId'], event.data['retry'], source['turn'], source['step']]);
}
function select(events, selected, runtime) {
    const limitations = [];
    if (selected.kind === 'tool.result') {
        if (selected.data['ok'] === true)
            throw new Error('仅支持失败、未知结果或 DSH 重试证据。');
        const candidates = events.filter((event) => event.kind === 'tool.call' && present(selected.call) && event.call === selected.call && event.run === selected.run && event.session === selected.session && event.seq < selected.seq);
        const nearest = Math.max(-1, ...candidates.map((event) => event.seq));
        const calls = candidates.filter((event) => event.seq === nearest);
        if (calls.length === 0)
            limitations.push('missing_tool_call');
        if (calls.length > 1)
            limitations.push('ambiguous_tool_call');
        return { events: calls.length === 1 ? [calls[0], selected] : [selected], limitations, kind: selected.data['ok'] === false ? 'tool_failure' : 'tool_unknown', occurrences: 1 };
    }
    if (runtime !== 'dsh' || (selected.kind !== 'llm.retry' && selected.kind !== 'llm.activity'))
        throw new Error('仅支持失败、未知结果或 DSH 重试证据。');
    const index = createRetryIndex();
    for (const event of events)
        feedRetryEvent(index, event);
    const key = selected.kind === 'llm.retry' ? retryKey(selected) : undefined;
    const records = queryRetries(index).records.filter((record) => {
        if ([record.scheduled?.seq, record.started?.seq, record.activity?.seq].includes(selected.seq))
            return true;
        if (key === undefined)
            return false;
        const anchor = events.find((event) => event.seq === (record.scheduled?.seq ?? record.started?.seq));
        return anchor !== undefined && retryKey(anchor) === key;
    });
    if (records.length !== 1)
        throw new Error('未找到唯一可复现的 DSH 重试证据。');
    const record = records[0];
    const anchorSeq = record.scheduled?.seq ?? record.started?.seq;
    const anchor = events.find((event) => event.seq === anchorSeq);
    const groupKey = retryKey(anchor);
    const chosen = events.filter((event) => event.seq === record.activity?.seq || (event.kind === 'llm.retry' && (groupKey === undefined ? event === anchor : retryKey(event) === groupKey)));
    if (!record.scheduled)
        limitations.push('missing_retry_scheduled');
    if (!record.started)
        limitations.push('missing_retry_started');
    if (!record.activity)
        limitations.push('missing_retry_activity');
    if (record.issues.some((issue) => issue.startsWith('missing ')))
        limitations.push('missing_retry_metadata');
    const anchors = [record.scheduled?.seq, record.started?.seq];
    const source = analyze(events, runtime).find((pattern) => pattern.evidence.some((item) => anchors.includes(item.seq)));
    return { events: chosen, limitations, kind: source?.kind ?? 'retry_started_no_activity', occurrences: source ? 1 : 0 };
}
function rank(values) {
    const sorted = [...new Set(values.filter(integer))].sort((a, b) => a - b);
    return (value) => sorted.indexOf(value);
}
function identity(prefix) {
    const ids = new Map();
    return (value) => {
        let id = ids.get(value);
        if (!id) {
            id = `case-${prefix}-${ids.size + 1}`;
            ids.set(value, id);
        }
        return id;
    };
}
function safeFailure(value) {
    const original = object(value);
    const failure = {};
    const code = normalizedFailureCode(original['code']);
    const status = normalizedFailureStatus(original['status']);
    if (code !== undefined)
        failure['code'] = code;
    if (status !== undefined)
        failure['status'] = status === 'other' ? 0 : status;
    return Object.keys(failure).length > 0 ? failure : undefined;
}
function sanitize(events) {
    const agent = identity('agent');
    const call = identity('call');
    const retry = identity('retry');
    const sourceSeq = rank(events.map((event) => object(event.data['source'])['seq']));
    const turn = rank(events.map((event) => object(event.data['source'])['turn']));
    const step = rank(events.map((event) => object(event.data['source'])['step']));
    const start = Math.min(...events.map((event) => event.t));
    return events.map((original, seq) => {
        const data = {};
        const event = { v: 1, seq, t: original.t - start, run: 'case-run-1', session: 'case-session-1', agent: agent(original.agent), kind: original.kind, data };
        if (original.kind === 'tool.call' || original.kind === 'tool.result') {
            if (present(original.call))
                event.call = call(original.call);
            const tool = normalizedTool(original.data['tool']);
            if (tool !== undefined)
                data['tool'] = tool;
            if (original.kind === 'tool.result') {
                if (typeof original.data['ok'] === 'boolean')
                    data['ok'] = original.data['ok'];
                const failure = safeFailure(original.data);
                if (failure?.['code'] !== undefined)
                    data['code'] = failure['code'];
                if (failure?.['status'] !== undefined)
                    data['status'] = failure['status'];
                const nested = safeFailure(original.data['failure']);
                if (nested)
                    data['failure'] = nested;
            }
        }
        else {
            const originalSource = object(original.data['source']);
            const source = { runtime: 'dsh', type: ['llm/retry', 'llm/retry-started', 'assistant/attempt', 'assistant/message'].includes(String(originalSource['type'])) ? originalSource['type'] : 'other' };
            if (integer(originalSource['seq']))
                source['seq'] = sourceSeq(originalSource['seq']);
            if (integer(originalSource['turn']))
                source['turn'] = turn(originalSource['turn']);
            if (integer(originalSource['step']))
                source['step'] = step(originalSource['step']);
            data['source'] = source;
            if (original.kind === 'llm.activity')
                data['activity'] = original.data['activity'];
            else {
                data['phase'] = original.data['phase'];
                if (present(original.data['retryId']))
                    data['retryId'] = retry(original.data['retryId']);
                if (integer(original.data['retry']))
                    data['retry'] = original.data['retry'];
                if (integer(original.data['maxRetries']))
                    data['maxRetries'] = original.data['maxRetries'];
                const provider = normalizedProvider(original.data['provider']);
                if (provider !== undefined)
                    data['provider'] = provider;
                const delay = original.data['delayMs'];
                if (typeof delay === 'number' && Number.isFinite(delay) && delay >= 0)
                    data['delayMs'] = delay;
                const failure = safeFailure(original.data['failure']);
                if (failure)
                    data['failure'] = failure;
            }
        }
        return event;
    });
}
function redactions(original, sanitized) {
    const categories = { content: 0, identifiers: 0, metadata: 0 };
    const count = (value) => typeof value === 'object' && value !== null ? Math.max(1, Object.values(value).reduce((sum, item) => sum + count(item), 0)) : 1;
    const visit = (before, after) => {
        for (const key of Object.keys(before)) {
            const value = before[key];
            const next = after[key];
            if (value === next)
                continue;
            if (typeof value === 'object' && value !== null && !Array.isArray(value) && typeof next === 'object' && next !== null && !Array.isArray(next)) {
                visit(object(value), object(next));
                continue;
            }
            const category = /^(?:run|session|agent|call|retryId|sourceSeq|seq|turn|step|.*Id)$/.test(key) ? 'identifiers' : /^(?:v|t|tool|provider|code|status|type|retry|maxRetries|delayMs|phase|activity|runtime)$/.test(key) ? 'metadata' : 'content';
            categories[category] += count(value);
        }
    };
    original.forEach((event, i) => visit(event, sanitized[i]));
    return { categories };
}
/** Builds a minimal synthetic fixture. It never returns an original event or data object. */
export function createCaseBundle(events, selectedSeq, runtime = inferRuntime(events)) {
    if (!integer(selectedSeq) || !runtimeOf(runtime))
        throw new Error('证据序号或 runtime 不合法。');
    const matches = events.filter((event) => event.seq === selectedSeq);
    if (matches.length !== 1)
        throw new Error('未找到唯一的证据序号。');
    const selection = select(events, matches[0], runtime);
    if (selection.events.length > MAX_CASE_EVENTS)
        throw new Error('最小用例超过 64 个事件，已停止导出。');
    const chosen = [...selection.events].sort((a, b) => a.seq - b.seq);
    if (new Set(chosen.map((event) => event.seq)).size !== chosen.length)
        throw new Error('证据包含重复序号，无法导出。');
    const sanitized = sanitize(chosen);
    const actual = analyze(sanitized, runtime);
    const pattern = actual.find((item) => item.kind === selection.kind);
    if ((pattern?.occurrenceCount ?? 0) !== selection.occurrences || actual.some((item) => item.kind !== selection.kind))
        throw new Error('该证据需要额外上下文，无法生成最小可复现用例。');
    const content = {
        schemaVersion: 1, runtime,
        pattern: { fingerprint: pattern?.fingerprint ?? `rp-${hash({ kind: selection.kind, runtime, events: sanitized })}`, kind: selection.kind },
        events: sanitized,
        assertion: { kind: selection.kind, occurrences: selection.occurrences },
        limitations: selection.limitations,
        redactions: redactions(chosen, sanitized),
    };
    return parseCaseBundle({ ...content, caseId: `case-${hash(content)}` });
}
function shape(value, required, optional = []) {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
        return invalid();
    const record = value;
    if (Object.keys(record).some((key) => !required.includes(key) && !optional.includes(key)) || required.some((key) => !Object.hasOwn(record, key)))
        return invalid();
    return record;
}
function label(data, key, normalize) {
    if (Object.hasOwn(data, key) && (typeof data[key] !== 'string' || normalize(data[key]) !== data[key]))
        invalid();
}
function failure(value) {
    const record = shape(value, [], ['code', 'status']);
    label(record, 'code', normalizedFailureCode);
    if (Object.hasOwn(record, 'status') && record['status'] !== 0 && normalizedFailureStatus(record['status']) !== record['status'])
        invalid();
    if (Object.hasOwn(record, 'status') && typeof record['status'] !== 'number')
        invalid();
}
function synthetic(value, kind) {
    if (typeof value !== 'string')
        return false;
    const match = new RegExp(`^case-${kind}-([1-9][0-9]?)$`).exec(value);
    return Boolean(match && Number(match[1]) <= MAX_CASE_EVENTS);
}
function validateCaseEvent(value, seq) {
    const event = shape(value, ['v', 'seq', 't', 'run', 'session', 'agent', 'kind', 'data'], ['call']);
    if (event['v'] !== 1 || event['seq'] !== seq || typeof event['t'] !== 'number' || !Number.isFinite(event['t']) || event['t'] < 0 || event['run'] !== 'case-run-1' || event['session'] !== 'case-session-1' || !synthetic(event['agent'], 'agent'))
        invalid();
    const kind = event['kind'];
    if (kind === 'tool.call' || kind === 'tool.result') {
        if (Object.hasOwn(event, 'call') && !synthetic(event['call'], 'call'))
            invalid();
        const data = shape(event['data'], [], kind === 'tool.call' ? ['tool'] : ['tool', 'ok', 'code', 'status', 'failure']);
        label(data, 'tool', normalizedTool);
        if (Object.hasOwn(data, 'ok') && typeof data['ok'] !== 'boolean')
            invalid();
        const top = {};
        if (Object.hasOwn(data, 'code'))
            top['code'] = data['code'];
        if (Object.hasOwn(data, 'status'))
            top['status'] = data['status'];
        failure(top);
        if (Object.hasOwn(data, 'failure'))
            failure(data['failure']);
        return;
    }
    if (Object.hasOwn(event, 'call') || (kind !== 'llm.retry' && kind !== 'llm.activity'))
        invalid();
    const data = kind === 'llm.retry' ? shape(event['data'], ['phase', 'source'], ['retryId', 'retry', 'maxRetries', 'provider', 'delayMs', 'failure']) : shape(event['data'], ['activity', 'source']);
    const source = shape(data['source'], ['runtime', 'type'], ['seq', 'turn', 'step']);
    if (source['runtime'] !== 'dsh' || !['llm/retry', 'llm/retry-started', 'assistant/attempt', 'assistant/message', 'other'].includes(source['type']))
        invalid();
    for (const key of ['seq', 'turn', 'step'])
        if (Object.hasOwn(source, key) && (!integer(source[key]) || source[key] >= MAX_CASE_EVENTS))
            invalid();
    if (kind === 'llm.activity') {
        if (data['activity'] !== 'attempt' && data['activity'] !== 'message')
            invalid();
        return;
    }
    if (data['phase'] !== 'scheduled' && data['phase'] !== 'started')
        invalid();
    if (Object.hasOwn(data, 'retryId') && !synthetic(data['retryId'], 'retry'))
        invalid();
    for (const key of ['retry', 'maxRetries'])
        if (Object.hasOwn(data, key) && !integer(data[key]))
            invalid();
    label(data, 'provider', normalizedProvider);
    if (Object.hasOwn(data, 'delayMs') && (typeof data['delayMs'] !== 'number' || !Number.isFinite(data['delayMs']) || data['delayMs'] < 0))
        invalid();
    if (Object.hasOwn(data, 'failure'))
        failure(data['failure']);
}
/** Hostile-input boundary. Unknown fields and arbitrary text labels are rejected. */
export function parseCaseBundle(value) {
    try {
        const text = JSON.stringify(value);
        if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_CASE_BYTES)
            return invalid();
        const bundle = shape(value, ['schemaVersion', 'caseId', 'runtime', 'pattern', 'events', 'assertion', 'limitations', 'redactions']);
        if (bundle['schemaVersion'] !== 1 || typeof bundle['caseId'] !== 'string' || !/^case-[a-f0-9]{32}$/.test(bundle['caseId']) || !runtimeOf(bundle['runtime']))
            return invalid();
        const pattern = shape(bundle['pattern'], ['fingerprint', 'kind']);
        if (typeof pattern['fingerprint'] !== 'string' || !/^rp-[a-f0-9]{32}$/.test(pattern['fingerprint']) || !isKind(pattern['kind']))
            return invalid();
        const assertion = shape(bundle['assertion'], ['kind', 'occurrences']);
        if (assertion['kind'] !== pattern['kind'] || !integer(assertion['occurrences']) || assertion['occurrences'] > MAX_CASE_EVENTS)
            return invalid();
        if (!Array.isArray(bundle['events']) || bundle['events'].length === 0 || bundle['events'].length > MAX_CASE_EVENTS)
            return invalid();
        bundle['events'].forEach(validateCaseEvent);
        if (!bundle['events'].some((event) => object(event)['t'] === 0))
            return invalid();
        if (!Array.isArray(bundle['limitations']) || bundle['limitations'].some((item) => !LIMITATIONS.includes(item)) || new Set(bundle['limitations']).size !== bundle['limitations'].length)
            return invalid();
        const redactions = shape(bundle['redactions'], ['categories']);
        const categories = shape(redactions['categories'], ['content', 'identifiers', 'metadata']);
        if (Object.values(categories).some((count) => !integer(count)))
            return invalid();
        const { caseId, ...content } = bundle;
        if (caseId !== `case-${hash(content)}`)
            return invalid();
        return JSON.parse(text);
    }
    catch {
        return invalid();
    }
}
export function verifyCaseBundle(value) {
    const bundle = parseCaseBundle(value);
    const patterns = analyze(bundle.events, bundle.runtime);
    const matching = patterns.filter((pattern) => pattern.kind === bundle.assertion.kind && pattern.fingerprint === bundle.pattern.fingerprint);
    const actual = { kind: patterns[0]?.kind ?? bundle.assertion.kind, occurrences: patterns.reduce((sum, pattern) => sum + pattern.occurrenceCount, 0) };
    const exactPattern = patterns.length === 1 && matching.length === 1 && matching[0].occurrenceCount === bundle.assertion.occurrences;
    const observedRetryActivity = bundle.runtime === 'dsh' && bundle.assertion.kind === 'retry_started_no_activity' && bundle.assertion.occurrences === 0 && patterns.length === 0 && bundle.events.every((event) => event.kind === 'llm.retry' || event.kind === 'llm.activity') && (() => {
        const index = createRetryIndex();
        for (const event of bundle.events)
            feedRetryEvent(index, event);
        const records = queryRetries(index).records;
        if (records.length !== 1 || records[0].status !== 'activity_observed')
            return false;
        const evidenceSeqs = [records[0].scheduled?.seq, records[0].started?.seq, records[0].activity?.seq];
        return evidenceSeqs.every(integer) && bundle.events.length === 3 && evidenceSeqs.every((seq) => bundle.events.some((event) => event.seq === seq));
    })();
    const noActivityFingerprint = `rp-${hash({ kind: bundle.assertion.kind, runtime: bundle.runtime, events: bundle.events })}`;
    const validZeroAssertion = observedRetryActivity && bundle.pattern.fingerprint === noActivityFingerprint;
    return { ok: exactPattern || validZeroAssertion, caseId: bundle.caseId, expected: { kind: bundle.assertion.kind, occurrences: bundle.assertion.occurrences }, actual };
}
