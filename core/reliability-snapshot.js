import { toReliabilitySnapshot as projectSnapshot } from '../web/reliability-comparison.js';
export { compareReliabilitySnapshots, parseReliabilitySnapshot } from '../web/reliability-comparison.js';
export function toReliabilitySnapshot(report) {
    return projectSnapshot(report);
}
