/**
 * Deadlines that make audio description urgent, shown on the home page.
 * Check them before any meeting: dates move (the DOJ moved Title II once).
 * Sources: U.S. DOJ ADA Title II web rule (WCAG 2.1 AA), interim final rule
 * Apr 20, 2026; 47 CFR § 79.3; FCC compliance guide DA-24-190. Checked Dec 5, 2026.
 */
export const DEADLINES = {
  /** State and local governments serving 50,000+ people (a state university uses the state's population). */
  adaTitleIILarge: "2027-04-26",
  /** Smaller governments and special districts. */
  adaTitleIISmall: "2028-04-26",
  /** FCC description rules reach TV markets 121–130. */
  fccMarkets130: "2027-01-01",
} as const;

export const REGULATION_SOURCES =
  "U.S. DOJ ADA Title II rule (WCAG 2.1 AA), interim final rule Apr 20, 2026; 47 CFR § 79.3; FCC guide DA-24-190. Checked Dec 5, 2026.";

/** Whole days from `today` to a YYYY-MM-DD date (local calendar days; negative once passed). */
export function daysUntil(isoDate: string, today = new Date()): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target - now) / 86_400_000);
}
