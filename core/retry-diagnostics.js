/**
 * DSH retry diagnostics. This module stores only normalized evidence metadata,
 * never an assistant body, prompt, stream, tool arguments, or raw source row.
 */
export function createRetryIndex() {
    return { retries: [], activities: [], nextEventId: 0 };
}
function object(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value
        : {};
}
function nonNegativeInteger(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
function nonEmptyString(value) {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}
function failureOf(value) {
    const raw = object(value);
    const failure = {};
    if (typeof raw['message'] === 'string')
        failure.message = raw['message'];
    if (typeof raw['code'] === 'string')
        failure.code = raw['code'];
    const status = nonNegativeInteger(raw['status']);
    if (status !== undefined)
        failure.status = status;
    return Object.keys(failure).length > 0 ? failure : undefined;
}
function sourceOf(event) {
    return object(event.data['source']);
}
function validSource(event) {
    const source = sourceOf(event);
    return source['runtime'] === 'dsh' ? source : undefined;
}
export function feedRetryEvent(index, event) {
    if (event.kind !== 'llm.retry' && event.kind !== 'llm.activity')
        return;
    const source = validSource(event);
    if (!source || !Number.isSafeInteger(event.seq) || !Number.isFinite(event.t))
        return;
    const eventId = index.nextEventId++;
    const sourceSeq = nonNegativeInteger(source['seq']);
    const turn = nonNegativeInteger(source['turn']);
    const step = nonNegativeInteger(source['step']);
    const type = nonEmptyString(source['type']) ?? '';
    if (event.kind === 'llm.activity') {
        const activity = event.data['activity'];
        if (activity !== 'attempt' && activity !== 'message')
            return;
        const observation = {
            run: event.run,
            session: event.session,
            agent: event.agent,
            activity,
            apiSeq: event.seq,
            t: event.t,
            type,
            eventId,
        };
        if (sourceSeq !== undefined)
            observation.sourceSeq = sourceSeq;
        if (turn !== undefined)
            observation.turn = turn;
        if (step !== undefined)
            observation.step = step;
        index.activities.push(observation);
        return;
    }
    const phase = event.data['phase'];
    if (phase !== 'scheduled' && phase !== 'started')
        return;
    const observation = {
        run: event.run,
        session: event.session,
        agent: event.agent,
        phase,
        apiSeq: event.seq,
        t: event.t,
        type,
        issues: [],
        eventId,
    };
    const retryId = nonEmptyString(event.data['retryId']);
    const retry = nonNegativeInteger(event.data['retry']);
    const maxRetries = nonNegativeInteger(event.data['maxRetries']);
    const provider = nonEmptyString(event.data['provider']);
    const mode = nonEmptyString(event.data['mode']);
    const policyKey = nonEmptyString(event.data['policyKey']);
    const delayMs = event.data['delayMs'];
    if (retryId !== undefined)
        observation.retryId = retryId;
    if (retry !== undefined)
        observation.retry = retry;
    if (maxRetries !== undefined)
        observation.maxRetries = maxRetries;
    if (provider !== undefined)
        observation.provider = provider;
    if (mode !== undefined)
        observation.mode = mode;
    if (policyKey !== undefined)
        observation.policyKey = policyKey;
    if (typeof delayMs === 'number' && Number.isFinite(delayMs) && delayMs >= 0)
        observation.delayMs = delayMs;
    const failure = failureOf(event.data['failure']);
    if (failure)
        observation.failure = failure;
    if (sourceSeq !== undefined)
        observation.sourceSeq = sourceSeq;
    if (turn !== undefined)
        observation.turn = turn;
    if (step !== undefined)
        observation.step = step;
    index.retries.push(observation);
}
function completeKey(item) {
    if (item.retryId === undefined || item.retry === undefined || item.turn === undefined || item.step === undefined)
        return undefined;
    return JSON.stringify([item.run, item.session, item.retryId, item.turn, item.step, item.retry]);
}
function evidence(item) {
    const out = { seq: item.apiSeq, t: item.t, type: item.type };
    if (item.sourceSeq !== undefined)
        out.sourceSeq = item.sourceSeq;
    return out;
}
function phaseIssues(item) {
    const issues = [...item.issues];
    for (const field of ['retryId', 'retry', 'turn', 'step', 'sourceSeq']) {
        if (item[field] === undefined)
            issues.push(`missing ${field}`);
    }
    const expectedType = item.phase === 'scheduled' ? 'llm/retry' : 'llm/retry-started';
    if (item.type !== expectedType)
        issues.push(`source type does not match ${item.phase}`);
    return issues;
}
function retryIdFor(item, phase) {
    return JSON.stringify([item.run, item.session, item.retryId ?? null, item.turn ?? null, item.step ?? null, item.retry ?? null, phase, item.apiSeq]);
}
function stepKey(run, session, turn, step) {
    return JSON.stringify([run, session, turn, step]);
}
function lowerBound(items, predicate) {
    let low = 0;
    let high = items.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (predicate(items[middle]))
            high = middle;
        else
            low = middle + 1;
    }
    return low;
}
function groupRetries(items) {
    const groups = new Map();
    for (const item of items) {
        const key = completeKey(item) ?? `incomplete:${item.eventId}`;
        let group = groups.get(key);
        if (!group) {
            group = { key, retries: [] };
            groups.set(key, group);
        }
        group.retries.push(item);
    }
    return [...groups.values()];
}
export function queryRetries(index, options = {}) {
    const at = options.at;
    const visibleRetries = index.retries.filter((item) => (at === undefined || (Number.isFinite(at) && item.t <= at)) &&
        (options.session === undefined || item.session === options.session));
    const visibleActivities = index.activities.filter((item) => (at === undefined || (Number.isFinite(at) && item.t <= at)) &&
        (options.session === undefined || item.session === options.session));
    const groups = groupRetries(visibleRetries);
    const schedulesByStep = new Map();
    const activitiesByStep = new Map();
    for (const item of visibleRetries) {
        if (item.phase !== 'scheduled' || item.sourceSeq === undefined || item.turn === undefined || item.step === undefined)
            continue;
        const key = stepKey(item.run, item.session, item.turn, item.step);
        const items = schedulesByStep.get(key);
        if (items)
            items.push(item);
        else
            schedulesByStep.set(key, [item]);
    }
    for (const item of visibleActivities) {
        if (item.sourceSeq === undefined || item.turn === undefined || item.step === undefined)
            continue;
        const key = stepKey(item.run, item.session, item.turn, item.step);
        const items = activitiesByStep.get(key);
        if (items)
            items.push(item);
        else
            activitiesByStep.set(key, [item]);
    }
    for (const items of schedulesByStep.values())
        items.sort((a, b) => a.sourceSeq - b.sourceSeq);
    for (const items of activitiesByStep.values())
        items.sort((a, b) => a.sourceSeq - b.sourceSeq);
    const records = [];
    const groupData = [];
    for (const group of groups) {
        const scheduledItems = group.retries.filter((item) => item.phase === 'scheduled').sort((a, b) => a.apiSeq - b.apiSeq);
        const startedItems = group.retries.filter((item) => item.phase === 'started').sort((a, b) => a.apiSeq - b.apiSeq);
        const scheduled = scheduledItems[0];
        const started = startedItems[0];
        const anchor = scheduled ?? started;
        const issues = [
            ...scheduledItems.flatMap(phaseIssues),
            ...startedItems.flatMap(phaseIssues),
        ];
        if (scheduledItems.length > 1)
            issues.push('duplicate scheduled phase');
        if (startedItems.length > 1)
            issues.push('duplicate started phase');
        if (!scheduled && started)
            issues.push('started without scheduled phase');
        if (scheduled && started) {
            if (scheduled.run !== started.run || scheduled.session !== started.session)
                issues.push('phase identity mismatch');
            if (scheduled.agent !== started.agent)
                issues.push('agent mismatch');
            if (scheduled.sourceSeq === undefined || started.sourceSeq === undefined || scheduled.sourceSeq >= started.sourceSeq) {
                issues.push('scheduled source sequence is not before started source sequence');
            }
        }
        const record = {
            id: completeKey(anchor) ?? retryIdFor(anchor, anchor.phase),
            session: anchor.session,
            agent: anchor.agent,
            status: 'incomplete',
            issues: [...new Set(issues)],
        };
        if (anchor.turn !== undefined)
            record.turn = anchor.turn;
        if (anchor.step !== undefined)
            record.step = anchor.step;
        if (anchor.retryId !== undefined)
            record.retryId = anchor.retryId;
        if (anchor.retry !== undefined)
            record.retry = anchor.retry;
        const metadata = scheduled ?? started;
        if (metadata?.maxRetries !== undefined)
            record.maxRetries = metadata.maxRetries;
        if (metadata?.provider !== undefined)
            record.provider = metadata.provider;
        if (metadata?.mode !== undefined)
            record.mode = metadata.mode;
        if (metadata?.policyKey !== undefined)
            record.policyKey = metadata.policyKey;
        if (metadata?.delayMs !== undefined)
            record.delayMs = metadata.delayMs;
        if (metadata?.failure !== undefined)
            record.failure = metadata.failure;
        if (scheduled)
            record.scheduled = evidence(scheduled);
        if (started)
            record.started = evidence(started);
        records.push(record);
        groupData.push({ record, scheduled, started, key: completeKey(anchor) });
    }
    const validStarts = groupData.filter((data) => data.scheduled && data.started && data.key && data.scheduled.sourceSeq !== undefined && data.started.sourceSeq !== undefined &&
        data.scheduled.sourceSeq < data.started.sourceSeq && data.record.issues.length === 0);
    const candidates = new Map();
    for (const data of validStarts) {
        const { started } = data;
        if (!started || started.sourceSeq === undefined || started.turn === undefined || started.step === undefined)
            continue;
        const key = stepKey(started.run, started.session, started.turn, started.step);
        const schedules = schedulesByStep.get(key) ?? [];
        const activities = activitiesByStep.get(key) ?? [];
        const nextScheduleIndex = lowerBound(schedules, (item) => item.sourceSeq > started.sourceSeq);
        const nextSchedule = schedules[nextScheduleIndex]?.sourceSeq;
        const firstActivityIndex = lowerBound(activities, (item) => item.sourceSeq > started.sourceSeq);
        const firstActivity = activities[firstActivityIndex];
        if (!firstActivity || (nextSchedule !== undefined && firstActivity.sourceSeq >= nextSchedule))
            continue;
        const next = [firstActivity];
        for (let i = firstActivityIndex + 1; i < activities.length; i++) {
            const item = activities[i];
            if (item.sourceSeq !== firstActivity.sourceSeq)
                break;
            next.push(item);
        }
        candidates.set(data.record.id, next);
    }
    const assignments = new Map();
    for (const candidatesForRecord of candidates.values()) {
        for (const candidate of candidatesForRecord)
            assignments.set(candidate.eventId, (assignments.get(candidate.eventId) ?? 0) + 1);
    }
    for (const data of groupData) {
        const { record, scheduled, started } = data;
        const eligible = Boolean(scheduled && started && data.key && scheduled.sourceSeq !== undefined && started.sourceSeq !== undefined && scheduled.sourceSeq < started.sourceSeq);
        const found = candidates.get(record.id);
        if (eligible && found && found.length === 1 && assignments.get(found[0].eventId) === 1 && record.issues.length === 0) {
            const observed = found[0];
            const item = { ...evidence(observed), activity: observed.activity };
            record.activity = item;
            record.status = 'activity_observed';
        }
        else if (eligible && found && (found.length > 1 || found.some((item) => (assignments.get(item.eventId) ?? 0) > 1))) {
            record.issues.push('next activity is ambiguous');
            record.status = 'incomplete';
        }
        else if (eligible && record.issues.length === 0) {
            record.status = 'started';
        }
        else if (!started && scheduled && record.issues.length === 0) {
            record.status = 'scheduled';
        }
        else {
            record.status = 'incomplete';
        }
    }
    records.sort((a, b) => {
        const latestA = Math.max(a.scheduled?.t ?? -1, a.started?.t ?? -1, a.activity?.t ?? -1);
        const latestB = Math.max(b.scheduled?.t ?? -1, b.started?.t ?? -1, b.activity?.t ?? -1);
        return latestB - latestA || Math.max(b.scheduled?.seq ?? -1, b.started?.seq ?? -1, b.activity?.seq ?? -1) - Math.max(a.scheduled?.seq ?? -1, a.started?.seq ?? -1, a.activity?.seq ?? -1);
    });
    const total = records.length;
    const limit = options.limit;
    const selected = limit === undefined ? records : records.slice(0, Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0);
    return { total, records: selected };
}
