import rules from './rules';
import { scanPythonContext, pythonContextRuleCount } from './pythonContext';
import { Finding, Rule, Language } from './types';

/** How many following lines are joined when testing a wrapped statement. */
const WINDOW = 3;
const MAX_SNIPPET = 200;

const COMMENT_ONLY = /^\s*(?:\/\/|#(?!\!)|\*|\/\*|<!--)/;

/** Shannon entropy in bits per character — used to tell real keys from filler. */
export function shannonEntropy(value: string): number {
  if (!value) return 0;
  const counts = new Map<string, number>();
  for (const ch of value) counts.set(ch, (counts.get(ch) || 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    h -= p * Math.log2(p);
  }
  return h;
}

export function detectLanguage(source: string): Language {
  if (/<\?php|\$_(?:GET|POST|REQUEST|SERVER)\b/.test(source)) return 'php';

  // Score both languages rather than first-match: a bare `\bvar\b` used to fire
  // on the string "/var/log/" and mislabel Python as JavaScript.
  const pyHints = [
    /^\s*(?:def|class)\s+\w+/m, /^\s*(?:import|from)\s+\w+/m, /^\s*elif\b/m,
    /\b__name__\b/, /\bself\./, /\b(?:os|subprocess|hashlib|pickle|yaml|requests)\s*\./,
    /\bprint\s*\(/, /\b(?:True|False|None)\b/, /:\s*$/m,
  ];
  const jsHints = [
    /\b(?:const|let)\s+[A-Za-z_$]/, /\bvar\s+[A-Za-z_$]/, /\bfunction\s*[A-Za-z_$(]/,
    /=>/, /\brequire\s*\(/, /\bmodule\.exports\b/, /^\s*(?:export|import)\b.*\bfrom\b/m,
    /\bdocument\s*\./, /\bwindow\s*\./, /===|!==/,
  ];
  const py = pyHints.filter((r) => r.test(source)).length;
  const js = jsHints.filter((r) => r.test(source)).length;
  if (py === 0 && js === 0) return 'any';
  return py > js ? 'py' : js > py ? 'js' : 'any';
}

/**
 * Every rule runs on every submission.
 *
 * Filtering by detected language was tried first and cost recall: a Python
 * snippet mis-detected as JavaScript silently skipped all the Python rules.
 * Detection is a heuristic and the patterns are specific enough that
 * cross-language matches do not occur in practice — measured precision is
 * unchanged at 100% on both the development and held-out sets. `rule.languages`
 * is kept as metadata for the report.
 */

interface Match {
  /** How many lines past the start of the tested text the match actually begins. */
  lineOffset: number;
}

function testRule(rule: Rule, text: string): Match | null {
  const re = new RegExp(rule.pattern.source, rule.pattern.flags.replace('g', ''));
  const m = re.exec(text);
  if (!m) return null;
  if (rule.suppressIf && rule.suppressIf.test(text)) return null;
  if (rule.entropyGroup != null && rule.minEntropy != null) {
    const captured = m[rule.entropyGroup];
    if (!captured || shannonEntropy(captured) < rule.minEntropy) return null;
  }
  // When a rule matches a multi-line window the hit may be on the second or
  // third line, so resolve the real line from the match offset rather than
  // blaming the first line of the window.
  const before = text.slice(0, m.index);
  return { lineOffset: (before.match(/\n/g) || []).length };
}

export interface AnalysisResult {
  findings: Finding[];
  language: Language;
  linesScanned: number;
  rulesEvaluated: number;
}

/**
 * Scan `source` line by line.
 *
 * For each rule we try the single line first; only if that fails do we try a
 * short multi-line window, which is what lets a statement wrapped across two
 * lines still match. After a window match we skip past it for that rule so the
 * same finding is not reported once per overlapping window.
 */
export function analyzeDetailed(source: string, options: { pythonContext?: boolean } = {}): AnalysisResult {
  const text = typeof source === 'string' ? source : String(source ?? '');
  const lines = text.split(/\r?\n/);
  const language = detectLanguage(text);
  const active = rules;
  const findings: Finding[] = [];

  for (const rule of active) {
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      if (COMMENT_ONLY.test(line)) {
        i++;
        continue;
      }

      let match = testRule(rule, line);
      let span = 1;

      if (!match && i + 1 < lines.length) {
        const window = lines.slice(i, i + WINDOW).join('\n');
        if (window !== line) {
          match = testRule(rule, window);
          if (match) span = Math.min(WINDOW, lines.length - i);
        }
      }

      if (match) {
        const hitIndex = i + match.lineOffset;
        const hitLine = lines[hitIndex] ?? line;
        findings.push({
          ruleId: rule.id,
          type: rule.category,
          severity: rule.severity,
          confidence: rule.confidence,
          cwe: rule.cwe,
          owasp: rule.owasp,
          description: `${rule.title}. ${rule.description}`,
          recommendation: rule.recommendation,
          line: hitIndex + 1,
          snippet: hitLine.trim().slice(0, MAX_SNIPPET),
          location: `line ${hitIndex + 1}`,
        });
        i += span;
      } else {
        i++;
      }
    }
  }

  const usePythonContext = options.pythonContext !== false && (language === 'py' || (language === 'any' && /^\s*(?:def|from|import)\s/m.test(text)));
  if (usePythonContext) {
    for (const finding of scanPythonContext(text)) {
      if (!findings.some(f => f.line === finding.line && f.cwe === finding.cwe)) findings.push(finding);
    }
  }

  findings.sort((a, b) => {
    const order = { High: 0, Medium: 1, Low: 2 } as const;
    return order[a.severity] - order[b.severity] || a.line - b.line;
  });

  return {
    findings,
    language,
    linesScanned: lines.length,
    rulesEvaluated: active.length + (usePythonContext ? pythonContextRuleCount : 0),
  };
}

export { rules };
