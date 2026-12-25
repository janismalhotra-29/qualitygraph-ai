/** Rounds like Python: exact ties go to the even digit, so reports match older ones. */
export function round(value: number, digits = 0): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  const scaled = value * factor;
  const isExactTie = Number.isInteger(value * 1024) && Math.abs(scaled - Math.trunc(scaled)) === 0.5;
  if (isExactTie) return (2 * Math.round(scaled / 2)) / factor;
  return Number(value.toFixed(digits));
}

export const percent = (part: number, whole: number) => (whole > 0 ? round((part / whole) * 100, 1) : 0);

const logFactorials = [0];
function logFactorial(n: number): number {
  for (let i = logFactorials.length; i <= n; i++) logFactorials[i] = logFactorials[i - 1] + Math.log(i);
  return logFactorials[n];
}

const logChoose = (n: number, k: number) => logFactorial(n) - logFactorial(k) - logFactorial(n - k);

/** Counts of bad and good parts in one group. */
export interface Group {
  bad: number;
  good: number;
}

/** Chance of each possible number of bad parts in group `a`, if the groups did not differ. */
function hypergeometric(a: Group, b: Group) {
  const inA = a.bad + a.good;
  const inB = b.bad + b.good;
  const bad = a.bad + b.bad;
  const total = logChoose(inA + inB, bad);
  const from = Math.max(0, bad - inB);
  const to = Math.min(bad, inA);
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const k = from + i;
    return { k, p: Math.exp(logChoose(inA, k) + logChoose(inB, bad - k) - total) };
  });
}

/** Fisher's exact test: how likely group `a` is this much worse than `b` by chance alone. */
export function fisherWorse(a: Group, b: Group): number {
  const p = hypergeometric(a, b).reduce((sum, x) => (x.k >= a.bad ? sum + x.p : sum), 0);
  return Math.min(1, p);
}

/** Fisher's exact test: how likely the groups differ this much, in either direction, by chance. */
export function fisherDiffers(a: Group, b: Group): number {
  const outcomes = hypergeometric(a, b);
  const observed = outcomes.find((x) => x.k === a.bad)?.p ?? 1;
  return Math.min(1, outcomes.reduce((sum, x) => (x.p <= observed * (1 + 1e-7) ? sum + x.p : sum), 0));
}

/** 95% Wilson interval for a defect rate, in percent. */
export function wilsonInterval(bad: number, total: number): [number, number] {
  if (total <= 0) return [0, 0];
  const z2 = 1.96 ** 2;
  const p = bad / total;
  const denominator = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denominator;
  const margin = (1.96 * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denominator;
  return [round(Math.max(0, center - margin) * 100, 1), round(Math.min(1, center + margin) * 100, 1)];
}

export const sum = <T>(items: Iterable<T>, value: (item: T) => number) => {
  let total = 0;
  for (const item of items) total += value(item);
  return total;
};
