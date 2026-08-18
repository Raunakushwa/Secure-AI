export type Severity = 'High' | 'Medium' | 'Low';
export type Confidence = 'High' | 'Medium' | 'Low';
export type Language = 'js' | 'py' | 'php' | 'any';

export interface Rule {
  /** Stable identifier, e.g. SQLI-002. Referenced by findings and by the benchmark. */
  id: string;
  title: string;
  category: string;
  cwe: string;
  owasp: string;
  severity: Severity;
  confidence: Confidence;
  languages: Language[];
  /** Matched against a single line first, then against a small multi-line window. */
  pattern: RegExp;
  /** If this also matches, the finding is suppressed (sanitisers, safe defaults). */
  suppressIf?: RegExp;
  /** Capture group whose Shannon entropy must clear `minEntropy` for the rule to fire. */
  entropyGroup?: number;
  minEntropy?: number;
  description: string;
  recommendation: string;
}

export interface Finding {
  ruleId: string;
  type: string;
  severity: Severity;
  confidence: Confidence;
  cwe: string;
  owasp: string;
  description: string;
  recommendation: string;
  /** 1-indexed line the match starts on. */
  line: number;
  /** The matching source line, trimmed and truncated. */
  snippet: string;
  location: string;
}
