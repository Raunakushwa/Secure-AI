/**
 * Runs the analyzer across the project's own source files.
 *
 * Hand-written benchmark cases share the author's mental model, so they measure
 * how well the rules do what they were meant to. Real code is the independent
 * check: thousands of lines nobody wrote as a test case, where the expected
 * result is "very few findings, and each one genuinely a bug".
 */
import * as fs from 'fs';
import * as path from 'path';
import { analyzeDetailed } from '../services/staticAnalyzer';

const ROOT = path.resolve(__dirname, '..', '..', '..');
// The rule table is excluded the way any scanner excludes its own signature
// database: every pattern trivially matches its own definition.
const SKIP = /node_modules|\.git|dist|\.venv|__pycache__|\.run|\.logs|benchmark|analyzer\/rules\.ts/;
const EXT = /\.(ts|tsx|js|jsx|py)$/;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (SKIP.test(full)) continue;
    if (entry.isDirectory()) walk(full, out);
    else if (EXT.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(ROOT);
let totalLines = 0;
let totalFindings = 0;
const bySeverity: Record<string, number> = { High: 0, Medium: 0, Low: 0 };
const rows: string[] = [];

for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const { findings, linesScanned, language } = analyzeDetailed(src);
  totalLines += linesScanned;
  totalFindings += findings.length;
  for (const f of findings) {
    bySeverity[f.severity]++;
    rows.push(
      `  [${f.severity.padEnd(6)}] ${f.ruleId.padEnd(12)} ${path.relative(ROOT, file)}:${f.line}\n` +
      `             ${f.cwe}  ${f.snippet.slice(0, 84)}`
    );
  }
}

console.log('\n' + '='.repeat(72));
console.log('  SELF-SCAN — analyzer run against this repository');
console.log('='.repeat(72));
console.log(`  Files scanned      ${files.length}`);
console.log(`  Lines scanned      ${totalLines}`);
console.log(`  Findings           ${totalFindings}  (High ${bySeverity.High}, Medium ${bySeverity.Medium}, Low ${bySeverity.Low})`);
console.log(`  Findings per KLOC  ${((totalFindings / totalLines) * 1000).toFixed(2)}`);
console.log('='.repeat(72) + '\n');
rows.forEach((r) => console.log(r));
console.log('');
