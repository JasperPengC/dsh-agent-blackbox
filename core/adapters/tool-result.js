const obj = (value) => typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {};
/** Only explicit result metadata and the execution header establish an outcome. */
export function codexToolResultOk(payload, text) {
    const output = obj(payload['output']);
    // Tool output text is user/tool content, not a status envelope. Only inspect
    // structured fields on the response record and structured output object.
    const records = [payload, output];
    const codes = records.flatMap((record) => [record['exit_code'], obj(record['metadata'])['exit_code']])
        .filter((value) => typeof value === 'number' && Number.isInteger(value));
    const header = /^(?:Chunk ID:[^\r\n]*\r?\n)?(?:Wall time:[^\r\n]*\r?\n)?Process exited with code (-?\d+)\r?\nFinal output:(?:\r?\n|$)/.exec(text);
    if (header)
        codes.push(Number(header[1]));
    const failed = records.some((record) => record['ok'] === false || record['success'] === false || record['is_error'] === true || record['isError'] === true ||
        (typeof record['error'] === 'string' && record['error'] !== '') ||
        (typeof record['error'] === 'object' && record['error'] !== null));
    if (failed || codes.some((code) => code !== 0))
        return false;
    if (codes.includes(0) || records.some((record) => record['ok'] === true || record['success'] === true || record['is_error'] === false || record['isError'] === false))
        return true;
    return undefined;
}
