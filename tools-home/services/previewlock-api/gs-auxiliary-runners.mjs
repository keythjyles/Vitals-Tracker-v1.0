// The existing five-minute tick starts independent single-flight duties.
// A stalled sibling must not hold the next household check.
export function createAuxiliaryRunners(tasks, {clock = Date.now, onError = () => {}} = {}) {
 const runs = Object.fromEntries(Object.keys(tasks).map(name => [name, {pending: null, startedAt: null, completedAt: null, failed: false, failureSince: null}]));
 return {
  tick() {
   for (const [name, task] of Object.entries(tasks)) {
    const run = runs[name];
    if (run.pending) continue;
    run.startedAt = new Date(clock()).toISOString();
    run.pending = Promise.resolve().then(task).then(() => { run.failed = false; run.failureSince = null; }, () => {
     run.failed = true; run.failureSince ||= new Date(clock()).toISOString(); try { onError(name); } catch { /* Reporting cannot break the runner. */ }
    })
     .finally(() => { run.completedAt = new Date(clock()).toISOString(); run.pending = null; });
   }
  },
  status() { return Object.fromEntries(Object.entries(runs).map(([name, run]) => [name,
   {running: Boolean(run.pending), startedAt: run.startedAt, completedAt: run.completedAt, failed: run.failed, failureSince: run.failureSince}])); }
 };
}
