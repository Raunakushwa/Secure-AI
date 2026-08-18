/**
 * Benchmark runner.
 *
 *   npm run bench            table + metrics
 *   npm run bench -- --fail  additionally exit non-zero if below thresholds
 *
 * Thresholds are a regression guard, not a target — raise them as the engine
 * improves so the numbers can never quietly slide backwards.
 */
import { analyzeDetailed } from '../services/staticAnalyzer';
import corpus, { BenchCase } from './corpus';
import holdout from './holdout';

const MIN_RECALL = 0.85;
const MIN_PRECISION = 0.85;

const strict = process.argv.includes('--fail');
const verbose = process.argv.includes('--verbose');

interface Metrics {
  tp: number; fn: number; fp: number; tn: number;
  recall: number; precision: number; f1: number;
  misses: string[]; falseAlarms: string[];
  rows: Row[];
}

interface Row {
  label: string;
  vuln: boolean;
  hit: boolean;
  types: string;
}

function evaluate(cases: BenchCase[]): Metrics {
  const rows: Row[] = [];
  let tp = 0, fn = 0, fp = 0, tn = 0;
  const misses: string[] = [];
  const falseAlarms: string[] = [];

  for (const c of cases) {
    const { findings } = analyzeDetailed(c.code);
    const hit = findings.length > 0;
    const types = findings.map((f) => `${f.type}@${f.line}`).join(', ') || '-';
    rows.push({ label: c.label, vuln: c.vuln, hit, types });

    if (c.vuln) {
      if (hit) tp++;
      else { fn++; misses.push(c.label); }
    } else {
      if (hit) { fp++; falseAlarms.push(`${c.label}  ->  ${types}`); }
      else tn++;
    }
  }

  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { tp, fn, fp, tn, recall, precision, f1, misses, falseAlarms, rows };
}

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n));

function report(name: string, note: string, m: Metrics) {
  if (verbose) {
    console.log('\n' + pad('CASE', 46) + pad('TRUTH', 8) + pad('RESULT', 14) + 'FINDINGS');
    console.log('-'.repeat(120));
    for (const r of m.rows) {
      const result = r.vuln ? (r.hit ? 'detected' : 'MISSED') : (r.hit ? 'FALSE ALARM' : 'clean');
      console.log(pad(r.label, 46) + pad(r.vuln ? 'VULN' : 'SAFE', 8) + pad(result, 14) + r.types);
    }
  }

  console.log('\n' + '='.repeat(72));
  console.log('  ' + name);
  console.log('  ' + note);
  console.log('='.repeat(72));
  console.log(`  Vulnerable cases   ${m.tp + m.fn}     detected ${m.tp}    missed ${m.fn}`);
  console.log(`  Safe cases         ${m.fp + m.tn}     clean ${m.tn}       false alarms ${m.fp}`);
  console.log('  ' + '-'.repeat(68));
  console.log(`  Recall             ${(m.recall * 100).toFixed(1)}%`);
  console.log(`  Precision          ${(m.precision * 100).toFixed(1)}%`);
  console.log(`  F1                 ${(m.f1 * 100).toFixed(1)}%`);
  console.log('='.repeat(72));

  if (m.misses.length) {
    console.log('\n  MISSED (' + m.misses.length + '):');
    m.misses.forEach((x) => console.log('    - ' + x));
  }
  if (m.falseAlarms.length) {
    console.log('\n  FALSE ALARMS (' + m.falseAlarms.length + '):');
    m.falseAlarms.forEach((x) => console.log('    - ' + x));
  }
}

const dev = evaluate(corpus);
const held = evaluate(holdout);

report('DEVELOPMENT SET', 'rules were written against these - not a fair measure', dev);
report('HELD-OUT SET', 'written after the rules, unseen during development', held);

console.log('');

if (strict && (held.recall < MIN_RECALL || held.precision < MIN_PRECISION)) {
  console.error(
    `FAIL (held-out): recall ${(held.recall * 100).toFixed(1)}% (min ${MIN_RECALL * 100}%), ` +
    `precision ${(held.precision * 100).toFixed(1)}% (min ${MIN_PRECISION * 100}%)`
  );
  process.exit(1);
}
