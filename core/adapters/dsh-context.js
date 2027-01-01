/** Context-checked, redacted projections for DSH approval and image-offload events. */
const APPROVAL_OUTCOMES = new Set(['allowed-once', 'rejected', 'cancelled', 'unavailable']);
const SURFACE_TYPES = new Set(['system/message', 'user/message', 'developer/message', 'assistant/message', 'tool/result']);
const ENVELOPE_KEYS = new Set(['type', 'seq', 'time', 'data', 'ignorable']);
const SURFACE_ENVELOPE_KEYS = new Set([...ENVELOPE_KEYS, 'surfaceOp', 'sourceEventSeqs']);
const CONTENT_BLOCK_TYPES = new Set(['text', 'reasoning', 'tool-call', 'tool-addition', 'tool-removal', 'file', 'image']);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isIndex = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
const hasOnlyKeys = (value, allowed) => Object.keys(value).every((key) => allowed.has(key));
const hasKeys = (value, required) => required.every((key) => Object.hasOwn(value, key));
function parseEvents(lines) {
    const events = [];
    let previousSeq = -1;
    for (const line of lines) {
        let value;
        try {
            value = JSON.parse(line);
        }
        catch {
            return undefined;
        }
        if (!isObject(value) || typeof value['type'] !== 'string')
            return undefined;
        const seq = value['seq'];
        if (seq === undefined) {
            if (value['type'] === 'session')
                continue;
            return undefined;
        }
        if (!isIndex(seq) || seq <= previousSeq)
            return undefined;
        previousSeq = seq;
        events.push(value);
    }
    return events;
}
function validEnvelope(event, allowed = ENVELOPE_KEYS) {
    return hasOnlyKeys(event, allowed)
        && isIndex(event['seq'])
        && typeof event['time'] === 'number'
        && Number.isSafeInteger(event['time'])
        && event['time'] >= 0
        && (event['ignorable'] === undefined || event['ignorable'] === true)
        && isObject(event['data']);
}
function projectApprovals(events) {
    const asked = new Map();
    const decided = new Map();
    const relevant = events.filter((event) => event['type'] === 'approval/asked' || event['type'] === 'approval/decided');
    for (const event of relevant) {
        if (!validEnvelope(event) || !isObject(event['data']))
            return undefined;
        const data = event['data'];
        if (event['type'] === 'approval/asked') {
            if (!hasOnlyKeys(data, new Set(['id', 'toolName', 'callId', 'reason']))
                || typeof data['id'] !== 'string' || data['id'].length === 0
                || typeof data['toolName'] !== 'string' || data['toolName'].length === 0
                || (data['callId'] !== undefined && (typeof data['callId'] !== 'string' || data['callId'].length === 0))
                || (data['reason'] !== undefined && typeof data['reason'] !== 'string')
                || asked.has(data['id']))
                return undefined;
            asked.set(data['id'], { event, data });
        }
        else {
            if (!hasOnlyKeys(data, new Set(['id', 'outcome']))
                || typeof data['id'] !== 'string' || data['id'].length === 0
                || typeof data['outcome'] !== 'string' || !APPROVAL_OUTCOMES.has(data['outcome'])
                || decided.has(data['id']))
                return undefined;
            decided.set(data['id'], { event, data });
        }
    }
    if (asked.size !== decided.size)
        return undefined;
    const markers = [];
    for (const [id, ask] of asked) {
        const decision = decided.get(id);
        if (!decision || ask.event.seq >= decision.event.seq)
            return undefined;
        const callId = ask.data['callId'];
        if (typeof callId === 'string') {
            const matchingCalls = events.filter((event) => {
                if (event['type'] !== 'tool/call' || event.seq >= ask.event.seq || !isObject(event['data']))
                    return false;
                return event['data']['callId'] === callId && event['data']['name'] === ask.data['toolName'];
            });
            if (matchingCalls.length !== 1)
                return undefined;
        }
        markers.push({ seq: ask.event.seq, kind: 'approval', phase: 'asked' });
        markers.push({
            seq: decision.event.seq,
            kind: 'approval',
            phase: 'decided',
            outcome: decision.data['outcome'],
        });
    }
    return markers;
}
function messageContent(event) {
    const data = event['data'];
    if (!isObject(data))
        return undefined;
    if (event['type'] === 'user/message')
        return data['content'];
    if (event['type'] === 'tool/result') {
        const message = data['message'];
        return isObject(message) ? message['content'] : undefined;
    }
    return undefined;
}
function imageOccurrences(content) {
    if (!Array.isArray(content))
        return undefined;
    let count = 0;
    const preOffloaded = new Set();
    for (const block of content) {
        if (!isObject(block) || typeof block['type'] !== 'string' || !CONTENT_BLOCK_TYPES.has(block['type']))
            return undefined;
        if (block['type'] === 'image') {
            if (block['offloaded'] !== undefined && block['offloaded'] !== true)
                return undefined;
            if (block['offloaded'] === true)
                preOffloaded.add(count);
            count += 1;
        }
    }
    return { count, preOffloaded };
}
function surfaceOp(event) {
    const op = event['surfaceOp'];
    if (op === 'append')
        return { kind: 'append' };
    if (!isObject(op) || !hasOnlyKeys(op, new Set(['op', 'startSeq', 'endSeq']))
        || op['op'] !== 'replace' || !isIndex(op['startSeq']) || !isIndex(op['endSeq']))
        return undefined;
    return { kind: 'replace', start: op['startSeq'], end: op['endSeq'] };
}
function projectImageOffloads(events) {
    const offloads = events.filter((event) => event['type'] === 'image/offload');
    if (offloads.length === 0)
        return [];
    const surface = [];
    const bySeq = new Map(events.map((event) => [event.seq, event]));
    const occurrences = new Map();
    const offloaded = new Map();
    const markers = [];
    for (const event of events) {
        if (SURFACE_TYPES.has(event['type'])) {
            if (!validEnvelope(event, SURFACE_ENVELOPE_KEYS))
                return undefined;
            if (event['type'] === 'assistant/message' && Object.hasOwn(event, 'sourceEventSeqs'))
                return undefined;
            const sourceEventSeqs = event['sourceEventSeqs'];
            if (sourceEventSeqs !== undefined) {
                if (!Array.isArray(sourceEventSeqs) || sourceEventSeqs.length === 0
                    || !sourceEventSeqs.every(isIndex)
                    || sourceEventSeqs.some((sourceSeq) => sourceSeq >= event.seq || !bySeq.has(sourceSeq))
                    || new Set(sourceEventSeqs).size !== sourceEventSeqs.length)
                    return undefined;
            }
            const op = surfaceOp(event);
            if (!op)
                return undefined;
            const content = messageContent(event);
            if (event['type'] === 'user/message' || event['type'] === 'tool/result') {
                const images = imageOccurrences(content);
                if (images === undefined)
                    return undefined;
                occurrences.set(event.seq, images);
            }
            if (op.kind === 'append') {
                surface.push(event.seq);
            }
            else {
                const first = surface.indexOf(op.start);
                const last = surface.indexOf(op.end);
                if (first < 0 || last < first || !Array.isArray(event['sourceEventSeqs']))
                    return undefined;
                const sources = event['sourceEventSeqs'];
                if (!sources.every(isIndex) || sources.some((seq) => seq >= event.seq)
                    || new Set(sources).size !== sources.length)
                    return undefined;
                const removed = surface.slice(first, last + 1);
                if (removed.some((seq) => !sources.includes(seq)))
                    return undefined;
                surface.splice(first, removed.length, event.seq);
            }
        }
        if (event['type'] !== 'image/offload')
            continue;
        if (!validEnvelope(event) || !hasOnlyKeys(event['data'], new Set(['targets'])))
            return undefined;
        const data = event['data'];
        if (!Array.isArray(data['targets']) || data['targets'].length === 0)
            return undefined;
        const targetSeqs = new Set();
        const targets = [];
        for (const rawTarget of data['targets']) {
            if (!isObject(rawTarget) || !hasOnlyKeys(rawTarget, new Set(['seq', 'imageIndexes']))
                || !isIndex(rawTarget['seq']) || !Array.isArray(rawTarget['imageIndexes'])
                || rawTarget['imageIndexes'].length === 0)
                return undefined;
            const targetSeq = rawTarget['seq'];
            const targetEvent = bySeq.get(targetSeq);
            const images = occurrences.get(targetSeq);
            if (targetSeq >= event.seq || targetSeqs.has(targetSeq) || !surface.includes(targetSeq)
                || (targetEvent?.type !== 'user/message' && targetEvent?.type !== 'tool/result')
                || images === undefined)
                return undefined;
            targetSeqs.add(targetSeq);
            let previous = -1;
            const indexes = [];
            const alreadyOffloaded = offloaded.get(targetSeq) ?? new Set(images.preOffloaded);
            for (const rawIndex of rawTarget['imageIndexes']) {
                if (!isIndex(rawIndex) || rawIndex <= previous || rawIndex >= images.count || alreadyOffloaded.has(rawIndex))
                    return undefined;
                previous = rawIndex;
                indexes.push(rawIndex);
            }
            targets.push({ seq: targetSeq, imageIndexes: indexes });
        }
        for (const target of targets) {
            const selected = offloaded.get(target.seq)
                ?? new Set(occurrences.get(target.seq)?.preOffloaded ?? []);
            for (const index of target.imageIndexes)
                selected.add(index);
            offloaded.set(target.seq, selected);
        }
        markers.push({ seq: event.seq, kind: 'image-offload', targets });
    }
    return markers;
}
/**
 * Project only context-proven DSH markers. Any malformed relation rejects its
 * whole event family, and incomplete sources never produce a marker.
 */
export function projectDshContextMarkers(lines, complete) {
    const events = parseEvents(lines);
    if (!events) {
        return { markers: [], rejectedFamilies: ['approval', 'image-offload'] };
    }
    const hasApproval = events.some((event) => event['type'] === 'approval/asked' || event['type'] === 'approval/decided');
    const hasImageOffload = events.some((event) => event['type'] === 'image/offload');
    if (!complete) {
        return {
            markers: [],
            rejectedFamilies: [...(hasApproval ? ['approval'] : []), ...(hasImageOffload ? ['image-offload'] : [])],
        };
    }
    const markers = [];
    const rejectedFamilies = [];
    if (hasApproval) {
        const approvalMarkers = projectApprovals(events);
        if (approvalMarkers)
            markers.push(...approvalMarkers);
        else
            rejectedFamilies.push('approval');
    }
    if (hasImageOffload) {
        const imageMarkers = projectImageOffloads(events);
        if (imageMarkers)
            markers.push(...imageMarkers);
        else
            rejectedFamilies.push('image-offload');
    }
    markers.sort((a, b) => a.seq - b.seq);
    return { markers, rejectedFamilies };
}
