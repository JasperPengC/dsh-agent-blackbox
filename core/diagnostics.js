export function createDiagnostics(measured = true) {
    return { skippedLines: measured ? 0 : null, salvagedLines: measured ? 0 : null, rawEvents: 0, truncatedEvents: 0, issues: [] };
}
export function countRawEvents(diagnostics, events) {
    for (const event of events) {
        if (event.kind !== 'raw')
            continue;
        diagnostics.rawEvents++;
        if (event.data['truncated'] === true)
            diagnostics.truncatedEvents++;
    }
}
/** 缓存不能把缺失诊断猜成零；未知行计量必须保持 null。 */
export function validDiagnostics(value) {
    if (typeof value !== 'object' || value === null)
        return false;
    const d = value;
    const count = (v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
    return ((d.skippedLines === null || count(d.skippedLines)) &&
        (d.salvagedLines === null || count(d.salvagedLines)) &&
        count(d.rawEvents) && count(d.truncatedEvents) &&
        Array.isArray(d.issues) && d.issues.length <= 20 &&
        d.issues.every((issue) => issue !== null && typeof issue === 'object' && count(issue.line) && issue.line > 0 && typeof issue.error === 'string'));
}
