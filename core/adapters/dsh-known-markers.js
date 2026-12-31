/** Strict, payload-free markers for DSH team events whose historical projection is ignored. */
const KNOWN_MARKER_TYPES = new Set([
    'team/member',
    'team/message/queued',
    'team/message/delivered',
    'compaction/start',
    'compaction/end',
    'session/end-seed',
    'session-log-deepseek/delivery-accepted',
    'compaction/prune',
    'goal/change',
    'subagent/descriptor',
    'team/task',
]);
const ENVELOPE_KEYS = new Set(['type', 'seq', 'time', 'data', 'ignorable']);
const MEMBER_DATA_KEYS = new Set(['member', 'teamId', 'version']);
const MEMBER_KEYS = new Set(['context', 'description', 'error', 'id', 'name', 'phase', 'provider']);
const QUEUED_DATA_KEYS = new Set(['message', 'teamId', 'version']);
const MESSAGE_KEYS = new Set(['content', 'id', 'senderId', 'senderName', 'targetId']);
const TEXT_BLOCK_KEYS = new Set(['text', 'type']);
const DELIVERED_DATA_KEYS = new Set(['messageId', 'targetId', 'teamId', 'version']);
const COMPACTION_START_DATA_KEYS = new Set(['compactionId', 'sourceCommandId', 'turn']);
const COMPACTION_END_DATA_KEYS = new Set(['compactionId', 'error', 'sourceCommandId', 'turn']);
const SESSION_END_SEED_DATA_KEYS = new Set(['inherited']);
const DELIVERY_ACCEPTED_DATA_KEYS = new Set(['sessionFormatVersion', 'sessionId', 'throughSeq']);
const PRUNE_DATA_KEYS = new Set(['shadowedRange', 'shadowedSeqs', 'shadowedTokenCount']);
const PRUNE_RANGE_KEYS = new Set(['start', 'end']);
const GOAL_SNAPSHOT_KEYS = new Set(['blockedReason', 'id', 'maxGoalRounds', 'objective', 'phase', 'revision']);
const GOAL_REF_KEYS = new Set(['id', 'revision']);
const GOAL_BLOCK_REASON_KEYS = new Set(['code', 'message']);
const GOAL_SNAPSHOT_CHANGE_KEYS = new Set([
    'createdAt', 'goal', 'kind', 'operation', 'roundsStarted', 'updatedAt', 'version',
]);
const GOAL_CLEAR_CHANGE_KEYS = new Set(['cleared', 'clearedAt', 'kind', 'operation', 'version']);
const CONTINUABLE_DESCRIPTOR_KEYS = new Set([
    'agentModel', 'agentProvider', 'agentReasoningEffort', 'label', 'mode', 'persona', 'provider', 'toolFilter', 'version',
]);
const ONE_SHOT_DESCRIPTOR_KEYS = new Set(['label', 'mode', 'provider', 'version']);
const TOOL_RESTRICTION_KEYS = new Set(['allow', 'deny']);
const TEAM_TASK_DATA_KEYS = new Set(['task', 'teamId', 'version']);
const TEAM_TASK_KEYS = new Set([
    'blockedBy', 'description', 'id', 'ownerId', 'ownerName', 'revision', 'status', 'subject', 'writeScopes',
]);
const SURFACE_EVENT_TYPES = new Set([
    'system/message', 'developer/message', 'user/message', 'assistant/message', 'tool/result',
]);
const SURFACE_ENVELOPE_KEYS = new Set([...ENVELOPE_KEYS, 'surfaceOp', 'sourceEventSeqs']);
const MEMBER_CONTEXTS = new Set(['fork', 'fresh']);
const MEMBER_PHASES = new Set(['provisioning', 'failed', 'active']);
const GOAL_PHASES = new Set(['active', 'blocked', 'complete', 'paused']);
const GOAL_SNAPSHOT_OPERATIONS = new Set(['create', 'edit', 'complete', 'block', 'pause', 'resume']);
const SUBAGENT_MODES = new Set(['continuable', 'one-shot']);
const TEAM_TASK_STATUSES = new Set(['completed', 'deleted', 'in_progress', 'pending']);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isSeq = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
const hasOnlyKeys = (value, allowed) => Object.keys(value).every((key) => allowed.has(key));
const hasKeys = (value, required) => required.every((key) => Object.hasOwn(value, key));
const isString = (value) => typeof value === 'string';
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isOptionalSeq = (value) => value === null || isSeq(value);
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
function validCompactionStart(dataValue) {
    return isObject(dataValue)
        && hasOnlyKeys(dataValue, COMPACTION_START_DATA_KEYS)
        && hasKeys(dataValue, ['compactionId', 'turn'])
        && isString(dataValue['compactionId'])
        && isOptionalSeq(dataValue['turn'])
        && (dataValue['sourceCommandId'] === undefined || isString(dataValue['sourceCommandId']));
}
function validCompactionEnd(dataValue) {
    return isObject(dataValue)
        && hasOnlyKeys(dataValue, COMPACTION_END_DATA_KEYS)
        && hasKeys(dataValue, ['compactionId', 'turn'])
        && isString(dataValue['compactionId'])
        && isOptionalSeq(dataValue['turn'])
        && (dataValue['error'] === undefined || isString(dataValue['error']))
        && (dataValue['sourceCommandId'] === undefined || isString(dataValue['sourceCommandId']));
}
function validSessionEndSeed(dataValue) {
    return isObject(dataValue)
        && hasOnlyKeys(dataValue, SESSION_END_SEED_DATA_KEYS)
        && (dataValue['inherited'] === undefined || dataValue['inherited'] === true);
}
function validDeliveryAccepted(dataValue) {
    return isObject(dataValue)
        && hasOnlyKeys(dataValue, DELIVERY_ACCEPTED_DATA_KEYS)
        && hasKeys(dataValue, ['sessionId', 'throughSeq'])
        && isString(dataValue['sessionId'])
        && isSeq(dataValue['throughSeq'])
        && (dataValue['sessionFormatVersion'] === undefined || isFiniteNumber(dataValue['sessionFormatVersion']));
}
function validPrune(dataValue) {
    if (!isObject(dataValue) || !hasOnlyKeys(dataValue, PRUNE_DATA_KEYS)
        || !hasKeys(dataValue, ['shadowedRange', 'shadowedSeqs', 'shadowedTokenCount']))
        return false;
    const range = dataValue['shadowedRange'];
    const seqs = dataValue['shadowedSeqs'];
    return isObject(range)
        && hasOnlyKeys(range, PRUNE_RANGE_KEYS)
        && hasKeys(range, ['start', 'end'])
        && isSeq(range['start'])
        && isSeq(range['end'])
        && Array.isArray(seqs)
        && seqs.every(isSeq)
        && isFiniteNumber(dataValue['shadowedTokenCount']);
}
function validSurfaceEnvelope(event) {
    return hasOnlyKeys(event, SURFACE_ENVELOPE_KEYS)
        && isSeq(event['seq'])
        && typeof event['time'] === 'number'
        && Number.isSafeInteger(event['time'])
        && event['time'] >= 0
        && !Object.is(event['time'], -0)
        && (event['ignorable'] === undefined || event['ignorable'] === true)
        && isObject(event['data']);
}
function surfaceOperation(event) {
    const operation = event['surfaceOp'];
    if (operation === 'append')
        return { kind: 'append' };
    if (!isObject(operation) || !hasOnlyKeys(operation, new Set(['op', 'startSeq', 'endSeq']))
        || operation['op'] !== 'replace' || !isSeq(operation['startSeq']) || !isSeq(operation['endSeq']))
        return undefined;
    return { kind: 'replace', start: operation['startSeq'], end: operation['endSeq'] };
}
/** Verify prune's documented current-surface span and immediately following replacement. */
function validPruneRelationships(events) {
    const surface = [];
    for (let index = 0; index < events.length; index++) {
        const event = events[index];
        if (!event)
            continue;
        if (event['type'] === 'compaction/prune') {
            const dataValue = event['data'];
            if (!validPrune(dataValue))
                return false;
            const data = dataValue;
            const range = data['shadowedRange'];
            const seqs = data['shadowedSeqs'];
            const first = surface.indexOf(range['start']);
            const last = surface.indexOf(range['end']);
            if (first < 0 || last < first)
                return false;
            const currentSpan = surface.slice(first, last + 1);
            if (currentSpan.length !== seqs.length || currentSpan.some((seq, position) => seq !== seqs[position]))
                return false;
            const replacement = events[index + 1];
            if (!replacement || !SURFACE_EVENT_TYPES.has(replacement['type']) || !validSurfaceEnvelope(replacement))
                return false;
            const operation = surfaceOperation(replacement);
            const sourceEventSeqs = replacement['sourceEventSeqs'];
            if (!operation || operation.kind !== 'replace'
                || operation.start !== range['start'] || operation.end !== range['end']
                || !Array.isArray(sourceEventSeqs) || !sourceEventSeqs.every(isSeq)
                || sourceEventSeqs.some((seq) => seq >= replacement.seq)
                || new Set(sourceEventSeqs).size !== sourceEventSeqs.length
                || seqs.some((seq) => !sourceEventSeqs.includes(seq)))
                return false;
        }
        if (!SURFACE_EVENT_TYPES.has(event['type']))
            continue;
        if (!validSurfaceEnvelope(event)
            || (event['type'] === 'assistant/message' && Object.hasOwn(event, 'sourceEventSeqs')))
            return false;
        const sourceEventSeqs = event['sourceEventSeqs'];
        if (sourceEventSeqs !== undefined && (!Array.isArray(sourceEventSeqs)
            || !sourceEventSeqs.every(isSeq)
            || sourceEventSeqs.some((seq) => seq >= event.seq)
            || new Set(sourceEventSeqs).size !== sourceEventSeqs.length))
            return false;
        const operation = surfaceOperation(event);
        if (!operation)
            return false;
        if (operation.kind === 'append') {
            surface.push(event.seq);
            continue;
        }
        if (!Array.isArray(sourceEventSeqs))
            return false;
        const first = surface.indexOf(operation.start);
        const last = surface.indexOf(operation.end);
        if (first < 0 || last < first)
            return false;
        const replaced = surface.slice(first, last + 1);
        if (replaced.some((seq) => !sourceEventSeqs.includes(seq)))
            return false;
        surface.splice(first, replaced.length, event.seq);
    }
    return true;
}
function validGoalRef(value) {
    return isObject(value)
        && hasOnlyKeys(value, GOAL_REF_KEYS)
        && hasKeys(value, ['id', 'revision'])
        && isString(value['id'])
        && isFiniteNumber(value['revision']);
}
function validGoalSnapshot(value) {
    if (!isObject(value) || !hasOnlyKeys(value, GOAL_SNAPSHOT_KEYS)
        || !hasKeys(value, ['id', 'maxGoalRounds', 'objective', 'phase', 'revision']))
        return false;
    const blockedReason = value['blockedReason'];
    return isString(value['id'])
        && isFiniteNumber(value['revision'])
        && isFiniteNumber(value['maxGoalRounds'])
        && isString(value['objective'])
        && GOAL_PHASES.has(String(value['phase']))
        && (blockedReason === undefined || (isObject(blockedReason)
            && hasOnlyKeys(blockedReason, GOAL_BLOCK_REASON_KEYS)
            && hasKeys(blockedReason, ['code', 'message'])
            && isString(blockedReason['code'])
            && isString(blockedReason['message'])));
}
function validGoalChange(dataValue) {
    if (!isObject(dataValue))
        return false;
    if (dataValue['operation'] === 'clear') {
        return hasOnlyKeys(dataValue, GOAL_CLEAR_CHANGE_KEYS)
            && hasKeys(dataValue, ['cleared', 'clearedAt', 'kind', 'operation', 'version'])
            && dataValue['kind'] === 'goal/change'
            && dataValue['version'] === 1
            && validGoalRef(dataValue['cleared'])
            && isFiniteNumber(dataValue['clearedAt']);
    }
    return hasOnlyKeys(dataValue, GOAL_SNAPSHOT_CHANGE_KEYS)
        && hasKeys(dataValue, ['createdAt', 'goal', 'kind', 'operation', 'roundsStarted', 'updatedAt', 'version'])
        && dataValue['kind'] === 'goal/change'
        && dataValue['version'] === 1
        && GOAL_SNAPSHOT_OPERATIONS.has(String(dataValue['operation']))
        && validGoalSnapshot(dataValue['goal'])
        && isFiniteNumber(dataValue['roundsStarted'])
        && isFiniteNumber(dataValue['createdAt'])
        && isFiniteNumber(dataValue['updatedAt']);
}
function validStringArray(value) {
    return Array.isArray(value) && value.every(isString);
}
function validToolRestriction(value) {
    return isObject(value)
        && hasOnlyKeys(value, TOOL_RESTRICTION_KEYS)
        && (value['allow'] === undefined || validStringArray(value['allow']))
        && (value['deny'] === undefined || validStringArray(value['deny']));
}
function validSubagentDescriptor(dataValue) {
    if (!isObject(dataValue) || !SUBAGENT_MODES.has(String(dataValue['mode']))
        || !isString(dataValue['provider']) || !isFiniteNumber(dataValue['version']))
        return false;
    if (dataValue['mode'] === 'one-shot') {
        return hasOnlyKeys(dataValue, ONE_SHOT_DESCRIPTOR_KEYS)
            && (dataValue['label'] === undefined || isString(dataValue['label']));
    }
    return hasOnlyKeys(dataValue, CONTINUABLE_DESCRIPTOR_KEYS)
        && isString(dataValue['label'])
        && (dataValue['agentModel'] === undefined || isString(dataValue['agentModel']))
        && (dataValue['agentProvider'] === undefined || isString(dataValue['agentProvider']))
        && (dataValue['agentReasoningEffort'] === undefined || isString(dataValue['agentReasoningEffort']))
        && (dataValue['persona'] === undefined || isString(dataValue['persona']))
        && (dataValue['toolFilter'] === undefined || validToolRestriction(dataValue['toolFilter']));
}
function validTeamTask(dataValue) {
    if (!isObject(dataValue) || !hasOnlyKeys(dataValue, TEAM_TASK_DATA_KEYS)
        || !hasKeys(dataValue, ['task', 'teamId', 'version'])
        || dataValue['version'] !== 2 || !isString(dataValue['teamId']))
        return false;
    const task = dataValue['task'];
    return isObject(task)
        && hasOnlyKeys(task, TEAM_TASK_KEYS)
        && hasKeys(task, ['blockedBy', 'description', 'id', 'revision', 'status', 'subject', 'writeScopes'])
        && validStringArray(task['blockedBy'])
        && isString(task['description'])
        && isString(task['id'])
        && (task['ownerId'] === undefined || isString(task['ownerId']))
        && (task['ownerName'] === undefined || isString(task['ownerName']))
        && isFiniteNumber(task['revision'])
        && TEAM_TASK_STATUSES.has(String(task['status']))
        && isString(task['subject'])
        && validStringArray(task['writeScopes']);
}
function isValidEvent(event) {
    if (!KNOWN_MARKER_TYPES.has(event['type']) || !validEnvelope(event))
        return false;
    if (event['type'] === 'team/member')
        return validMember(event['data']);
    if (event['type'] === 'team/message/queued')
        return validQueuedMessage(event['data']);
    if (event['type'] === 'team/message/delivered')
        return validDeliveredMessage(event['data']);
    if (event['type'] === 'compaction/start')
        return validCompactionStart(event['data']);
    if (event['type'] === 'compaction/end')
        return validCompactionEnd(event['data']);
    if (event['type'] === 'session/end-seed')
        return validSessionEndSeed(event['data']);
    if (event['type'] === 'session-log-deepseek/delivery-accepted')
        return validDeliveryAccepted(event['data']);
    if (event['type'] === 'compaction/prune')
        return validPrune(event['data']);
    if (event['type'] === 'goal/change')
        return validGoalChange(event['data']);
    if (event['type'] === 'subagent/descriptor')
        return validSubagentDescriptor(event['data']);
    return validTeamTask(event['data']);
}
/**
 * Recognize catalogued DSH marker shapes without restoring their historical
 * payload projection. Only source type and seq survive; private payload values
 * never leave this validator.
 */
export function projectDshKnownMarkers(lines) {
    const events = parseEvents(lines);
    if (!events)
        return { markers: [], rejectedTypes: [...KNOWN_MARKER_TYPES] };
    const relevant = events.filter((event) => KNOWN_MARKER_TYPES.has(event['type']));
    const grouped = new Map();
    for (const event of relevant) {
        const type = event['type'];
        const group = grouped.get(type) ?? [];
        group.push(event);
        grouped.set(type, group);
    }
    const markers = [];
    const rejectedTypes = [];
    const pruneRelationshipsValid = !grouped.has('compaction/prune') || validPruneRelationships(events);
    for (const [type, group] of grouped) {
        if (!group.every(isValidEvent) || (type === 'compaction/prune' && !pruneRelationshipsValid)) {
            rejectedTypes.push(type);
            continue;
        }
        markers.push(...group.map((event) => ({ seq: event.seq, type })));
    }
    markers.sort((a, b) => a.seq - b.seq);
    return { markers, rejectedTypes };
}
