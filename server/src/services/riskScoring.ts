import { Finding } from './analyzer/types';

const SEVERITY_WEIGHT = { High: 10, Medium: 5, Low: 2 } as const;
const CONFIDENCE_FACTOR = { High: 1, Medium: 0.75, Low: 0.5 } as const;

/** Controls how quickly the static score approaches 100. */
const SATURATION = 30;

export interface ScoreBreakdown {
  riskScore: number;
  staticScore: number;
  mlContribution: number;
  weightedPoints: number;
  counts: { High: number; Medium: number; Low: number };
  byCategory: Record<string, number>;
  mlAvailable: boolean;
}

/**
 * Score findings.
 *
 * Two properties the previous version lacked:
 *
 *  - repeated findings count. The nth occurrence of the same rule contributes
 *    weight/n, so twenty injections outrank one without instantly pinning at 100.
 *  - the total saturates smoothly instead of being clamped, so a file can get
 *    worse indefinitely without the number becoming meaningless.
 *
 * When the ML service is unreachable its contribution is zero rather than a
 * silent 0.5 — a clean file scores 0, not 10.
 */
export const computeRiskScore = (
  findings: Finding[],
  mlScore: number | null
): ScoreBreakdown => {
  const seen = new Map<string, number>();
  const counts = { High: 0, Medium: 0, Low: 0 };
  const byCategory: Record<string, number> = {};
  let weightedPoints = 0;

  for (const f of findings) {
    const n = (seen.get(f.ruleId) || 0) + 1;
    seen.set(f.ruleId, n);
    counts[f.severity] += 1;
    byCategory[f.type] = (byCategory[f.type] || 0) + 1;
    weightedPoints += (SEVERITY_WEIGHT[f.severity] * CONFIDENCE_FACTOR[f.confidence]) / n;
  }

  const staticScore = 100 * (1 - Math.exp(-weightedPoints / SATURATION));
  const mlAvailable = mlScore !== null && mlScore !== undefined;
  const mlContribution = mlAvailable ? (mlScore as number) * 100 : 0;

  const riskScore = mlAvailable
    ? 0.85 * staticScore + 0.15 * mlContribution
    : staticScore;

  return {
    riskScore: Math.round(riskScore),
    staticScore: Math.round(staticScore),
    mlContribution: Math.round(mlContribution),
    weightedPoints: Number(weightedPoints.toFixed(2)),
    counts,
    byCategory,
    mlAvailable,
  };
};
