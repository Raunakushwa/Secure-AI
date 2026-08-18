/**
 * Public entry point for static analysis.
 *
 * The rule table lives in ./analyzer/rules.ts and the scanning loop in
 * ./analyzer/engine.ts. This file keeps the original `analyze()` signature so
 * existing callers do not change, and adds `analyzeDetailed()` for callers that
 * want the language, line count and per-rule metadata.
 */
export { analyzeDetailed, detectLanguage, shannonEntropy, rules } from './analyzer/engine';
export type { Finding, Rule, Severity, Confidence } from './analyzer/types';

import { analyzeDetailed } from './analyzer/engine';
import { Finding } from './analyzer/types';

export const analyze = (input: string): Finding[] => analyzeDetailed(input).findings;

export default analyze;
