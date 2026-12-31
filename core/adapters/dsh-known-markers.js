/** Strict, payload-free markers for DSH team events whose historical projection is ignored. */
const TEAM_TYPES = new Set([
    'team/member',
    'team/message/queued',
    'team/message/delivered',
]);
const ENVELOPE_KEYS = new Set(['type', 'seq', 'time', 'data', 'ignorable']);
const MEMBER_DATA_KEYS = new Set(['member', 'teamId', 'version']);
const MEMBER_KEYS = new Set(['context', 'description', 'error', 'id', 'name', 'phase', 'provider']);
const QUEUED_DATA_KEYS = new Set(['message', 'teamId', 'version']);
const MESSAGE_KEYS = new Set(['content', 'id', 'senderId', 'senderName', 'targetId']);
const TEXT_BLOCK_KEYS = new Set(['text', 'type']);
const DELIVERED_DATA_KEYS = new Set(['messageId', 'targetId', 'teamId', 'version']);
const MEMBER_CONTEXTS = new Set(['fork', 'fresh']);
const MEMBER_PHASES = new Set(['provisioning', 'failed', 'active']);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isSeq = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
const hasOnlyKeys = (value, allowed) => Object.keys(value).every((key) => allowed.has(key));
const hasKeys = (value, required) => required.every((key) => Object.hasOwn(value, key));
const isString = (value) => typeof value === 'string';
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
        if (value['seq'] === undefined && value['type'] === 'session')
            continue;
        if (!isSeq(value['seq']) || value['seq'] <= previousSeq)
            return undefined;
        previousSeq = value['seq'];
        events.push(value);
    }
    return events;
}
function validEnvelope(event) {
    return hasOnlyKeys(event, ENVELOPE_KEYS)
        && isSeq(event['seq'])
        && typeof event['time'] === 'number'
        && Number.isSafeInteger(event['time'])
        && event['time'] >= 0
        && !Object.is(event['time'], -0)
        && (event['ignorable'] === undefined || event['ignorable'] === true)
        && isObject(event['data']);
}
function validMember(dataValue) {
    if (!isObject(dataValue) || !hasOnlyKeys(dataValue, MEMBER_DATA_KEYS)
        || !hasKeys(dataValue, ['member', 'teamId', 'version'])
        || dataValue['version'] !== 2 || !isString(dataValue['teamId']))
        return false;
    const member = dataValue['member'];
    if (!isObject(member) || !hasOnlyKeys(member, MEMBER_KEYS)
        || !hasKeys(member, ['context', 'description', 'id', 'name', 'phase', 'provider']))
        return false;
    return MEMBER_CONTEXTS.has(String(member['context']))
        && isString(member['description'])
        && (member['error'] === undefined || isString(member['error']))
        && isString(member['id'])
        && isString(member['name'])
        && MEMBER_PHASES.has(String(member['phase']))
        && isString(member['provider']);
}
function validQueuedMessage(dataValue) {
    if (!isObject(dataValue) || !hasOnlyKeys(dataValue, QUEUED_DATA_KEYS)
        || !hasKeys(dataValue, ['message', 'teamId', 'version'])
        || dataValue['version'] !== 2 || !isString(dataValue['teamId']))
        return false;
    const message = dataValue['message'];
    if (!isObject(message) || !hasOnlyKeys(message, MESSAGE_KEYS)
        || !hasKeys(message, ['content', 'id', 'senderId', 'senderName', 'targetId'])
        || !isString(message['id']) || !isString(message['senderId'])
        || !isString(message['senderName']) || !isString(message['targetId'])
        || !Array.isArray(message['content']))
        return false;
    // All queued records in the accepted real cohort use DSH's text block.
    // Other official message-content variants remain opaque until observed and audited.
    return message['content'].every((block) => isObject(block)
        && hasOnlyKeys(block, TEXT_BLOCK_KEYS)
        && hasKeys(block, ['text', 'type'])
        && block['type'] === 'text'
        && isString(block['text']));
}
function validDeliveredMessage(dataValue) {
    return isObject(dataValue)
        && hasOnlyKeys(dataValue, DELIVERED_DATA_KEYS)
        && hasKeys(dataValue, ['messageId', 'targetId', 'teamId', 'version'])
        && dataValue['version'] === 2
        && isString(dataValue['messageId'])
        && isString(dataValue['targetId'])
        && isString(dataValue['teamId']);
}
function isValidEvent(event) {
    if (!TEAM_TYPES.has(event['type']) || !validEnvelope(event))
        return false;
    if (event['type'] === 'team/member')
        return validMember(event['data']);
    if (event['type'] === 'team/message/queued')
        return validQueuedMessage(event['data']);
    return validDeliveredMessage(event['data']);
}
/**
 * Recognize the v2 team roster/mailbox log shapes without restoring their
 * historical projection. Only source type and seq survive; message text,
 * teammate identities, and team IDs never leave this validator.
 */
export function projectDshTeamMarkers(lines) {
    const events = parseEvents(lines);
    if (!events)
        return { markers: [], rejectedTypes: [...TEAM_TYPES] };
    const relevant = events.filter((event) => TEAM_TYPES.has(event['type']));
    const grouped = new Map();
    for (const event of relevant) {
        const type = event['type'];
        const group = grouped.get(type) ?? [];
        group.push(event);
        grouped.set(type, group);
    }
    const markers = [];
    const rejectedTypes = [];
    for (const [type, group] of grouped) {
        if (!group.every(isValidEvent)) {
            rejectedTypes.push(type);
            continue;
        }
        markers.push(...group.map((event) => ({ seq: event.seq, type })));
    }
    markers.sort((a, b) => a.seq - b.seq);
    return { markers, rejectedTypes };
}
