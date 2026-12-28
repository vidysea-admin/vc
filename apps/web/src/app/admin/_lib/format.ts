/** S8: the dashboard compares cost per student with the 50 INR target. */
export const COST_TARGET_INR = 50;

export function formatInt(n: number): string {
  return Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "0";
}

export function formatInr(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

export function formatUsd(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

export function costStatus(costPerStudentInr: number): "under" | "over" {
  return costPerStudentInr <= COST_TARGET_INR ? "under" : "over";
}

export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Default dashboard window: the last 7 days ending today (UTC). */
export function defaultRange(now: Date = new Date()): { from: string; to: string } {
  const to = isoDay(now);
  const from = isoDay(new Date(now.getTime() - 6 * 86_400_000));
  return { from, to };
}

/** 28 Dec: a "YYYY-MM" month in India time (UTC+05:30), as the two instants the report route takes: from inclusive, to exclusive. */
export function istMonthWindow(month: string): { from: string; to: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  const y = m ? Number(m[1]) : NaN;
  const mo = m ? Number(m[2]) : NaN;
  if (!m || mo < 1 || mo > 12) throw new RangeError("month must be YYYY-MM");
  const edge = (yy: number, mm: number) => new Date(Date.UTC(yy, mm - 1, 1) - 5.5 * 3_600_000).toISOString();
  return { from: edge(y, mo), to: mo === 12 ? edge(y + 1, 1) : edge(y, mo + 1) };
}

/**
 * The window the API is asked for. The picker's To date is INCLUSIVE (the default is today), but the API's `to` is an exclusive instant, so the
 * request carries the day after: otherwise a default window would never contain a single row stamped today.
 */
export function metricsWindow(r: { from: string; to: string }): { from: string; to: string } {
  const t = Date.parse(`${r.to}T00:00:00.000Z`);
  return { from: r.from, to: Number.isFinite(t) ? isoDay(new Date(t + 86_400_000)) : r.to };
}
