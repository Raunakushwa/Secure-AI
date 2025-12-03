import { IIssue } from '../models/Scan';

export const computeRiskScore = (issues: IIssue[], mlScore: number): number => {
  let baseScore = 0;

  issues.forEach(issue => {
    switch (issue.severity) {
      case 'High': baseScore += 25; break;
      case 'Medium': baseScore += 15; break;
      case 'Low': baseScore += 5; break;
    }
  });

  // Cap heuristic score at 80 so ML can push it to 100
  baseScore = Math.min(80, baseScore);

  // Combine with ML Score (0-1). If ML says high prob, boost score significantly
  const mlImpact = mlScore * 20; 

  // Final sum
  return Math.min(100, Math.round(baseScore + mlImpact));
};