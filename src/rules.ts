export function possiblyFlaky(outcomes: string[]): { flaky: boolean; sampleSize: number; passes: number; failures: number } {
  const passes = outcomes.filter(x => x === 'passed').length;
  const failures = outcomes.filter(x => x === 'failed' || x === 'error').length;
  return { flaky: passes >= 1 && failures >= 1 && outcomes.length >= 3, sampleSize: outcomes.length, passes, failures };
}
export function durationRegression(history: number[], current: number): { regressed: boolean; baseline: number | null; current: number; increasePercent: number | null } {
  const sorted = history.filter(x => Number.isFinite(x) && x >= 0).sort((a,b)=>a-b);
  if (sorted.length < 3) return { regressed: false, baseline: null, current, increasePercent: null };
  const baseline = sorted[Math.floor(sorted.length / 2)]!;
  const increasePercent = baseline === 0 ? current > 0 ? 100 : 0 : (current - baseline) / baseline * 100;
  return { regressed: current >= baseline * 1.5 && current - baseline >= 1000, baseline, current, increasePercent };
}
