import puppeteer, { Browser } from 'puppeteer';
import { IScan } from '../models/Scan';
import { Buffer } from 'buffer';

/**
 * Escapes text for interpolation into HTML.
 *
 * Previously scan.target and every issue field went into page.setContent()
 * unescaped, in a browser launched with --no-sandbox, so a scan target of
 * `<img src=x onerror=...>` executed inside the renderer (F-06).
 */
const esc = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** One browser reused across reports rather than a fresh launch per request. */
let browserPromise: Promise<Browser> | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      headless: true,
      args: ['--disable-dev-shm-usage'],
    });
    browserPromise.catch(() => {
      browserPromise = null;
    });
  }
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    browserPromise = null;
    if (b) await b.close();
  }
}

const severityColour = (s: string) =>
  s === 'High' ? '#b42318' : s === 'Medium' ? '#b54708' : '#175cd3';

/** Media scans get a verdict-led layout; code scans get the findings list. */
function mediaSection(scan: IScan): string {
  if (scan.scanType !== 'media') return '';
  const signals = (scan.signals || []) as Array<Record<string, any>>;
  const frames = (scan.frames || []) as Array<Record<string, any>>;
  const heat = (scan.heatmaps || []) as Array<Record<string, any>>;
  const media = (scan.media || {}) as Record<string, any>;
  const flagged = frames.filter((f) => Number(f.score) >= 0.6).length;

  return `
    <div class="verdict">
      <h2 style="margin:0 0 4px">${esc(scan.verdict || 'Inconclusive')}</h2>
      <p style="margin:0;color:#475467;font-size:13px">
        Fused score ${esc(scan.riskScore)}/100 &middot; confidence ${esc(scan.confidence || 'Low')}
        &middot; model ${scan.mlAvailable && scan.mlScore != null ? esc((scan.mlScore * 100).toFixed(1)) + '%' : 'unavailable'}
        &middot; forensics ${scan.forensicScore != null ? esc((scan.forensicScore * 100).toFixed(1)) + '%' : 'n/a'}
      </p>
    </div>
    <div class="meta">
      <p><strong>File:</strong> ${esc(media.filename)} (${esc(media.mimetype)}, ${esc(((media.sizeBytes || 0) / 1048576).toFixed(2))} MB)</p>
      <p><strong>Type:</strong> ${esc(media.mediaType)}${
        media.durationSeconds ? ` &middot; ${esc(media.durationSeconds)}s &middot; ${esc(media.framesSampled)} frames sampled${flagged ? `, ${flagged} flagged` : ''}` : ''
      }</p>
      <p><strong>Faces detected:</strong> ${esc(media.facesDetected ?? 0)}</p>
    </div>
    ${heat.length ? `<h2 style="font-size:16px;margin-top:26px">Where the detector objected</h2>
      <div class="heatgrid">${heat.slice(0, 4).map((h) => `
        <figure>
          <img src="${esc(h.overlay)}" alt="" />
          <figcaption>${esc(h.label)}${h.score != null ? ` &middot; ${esc((h.score * 100).toFixed(1))}%` : ''}</figcaption>
        </figure>`).join('')}</div>` : ''}
    ${signals.length ? `<h2 style="font-size:16px;margin-top:26px">Forensic signals</h2>
      <table class="signals">
        <thead><tr><th>Signal</th><th>Score</th><th>Reading</th></tr></thead>
        <tbody>${signals.map((sig) => `
          <tr>
            <td><strong>${esc(sig.title)}</strong><br><span class="mono">${esc(sig.key)}</span></td>
            <td class="mono">${esc((Number(sig.score) * 100).toFixed(0))}%</td>
            <td>${esc(sig.detail)}</td>
          </tr>`).join('')}</tbody>
      </table>` : ''}
    <div class="caveat">
      <strong>How to read this.</strong> A detector output is an indicator for human review,
      never proof. Forensic signals are erased by re-encoding, so media that has passed
      through a platform shows little forensic signal regardless of authenticity. The model
      was trained on one dataset of frontal face crops and is less reliable on faces,
      lighting and generators unlike its training data. A false accusation is far more
      damaging than a missed fake.
    </div>`;
}

export const generatePdf = async (scan: IScan): Promise<Buffer> => {
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    const scoreColour =
      scan.riskScore > 70 ? '#b42318' : scan.riskScore > 30 ? '#b54708' : '#067647';

    const issuesHtml = scan.issues.length
      ? scan.issues
          .map(
            (issue: any) => `
        <div class="issue" style="border-left-color:${severityColour(issue.severity)}">
          <div class="issue-head">
            <span class="sev" style="color:${severityColour(issue.severity)}">${esc(issue.severity)}</span>
            <span class="type">${esc(issue.type)}</span>
            ${issue.ruleId ? `<span class="rule">${esc(issue.ruleId)}</span>` : ''}
            ${issue.location ? `<span class="loc">${esc(issue.location)}</span>` : ''}
          </div>
          ${
            issue.cwe || issue.owasp
              ? `<div class="tags">${issue.cwe ? `<span>${esc(issue.cwe)}</span>` : ''}${
                  issue.owasp ? `<span>${esc(issue.owasp)}</span>` : ''
                }${issue.confidence ? `<span>Confidence: ${esc(issue.confidence)}</span>` : ''}</div>`
              : ''
          }
          <p>${esc(issue.description)}</p>
          ${issue.snippet ? `<pre>${esc(issue.snippet)}</pre>` : ''}
          <p class="rec"><strong>Remediation:</strong> ${esc(issue.recommendation)}</p>
        </div>`
          )
          .join('')
      : '<p class="clean">No findings. The rule engine matched nothing in this submission.</p>';

    const html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { font-family: -apple-system, "Segoe UI", Roboto, sans-serif; padding: 40px; color: #101828; }
  h1 { color: #101828; border-bottom: 2px solid #eaecf0; padding-bottom: 10px; margin-bottom: 4px; }
  .sub { color: #667085; font-size: 12px; margin-bottom: 28px; }
  .meta p { margin: 3px 0; color: #475467; font-size: 13px; }
  .score { font-size: 34px; font-weight: 700; color: ${scoreColour}; }
  .grid { display: flex; gap: 32px; margin: 24px 0 32px; }
  .stat { border: 1px solid #eaecf0; border-radius: 8px; padding: 14px 18px; min-width: 150px; }
  .stat .label { font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: #667085; }
  .issue { border: 1px solid #eaecf0; border-left-width: 5px; padding: 14px 16px; margin-bottom: 14px; border-radius: 6px; }
  .issue-head { display: flex; gap: 10px; align-items: baseline; margin-bottom: 6px; }
  .sev { font-size: 10px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; }
  .type { font-weight: 700; font-size: 15px; }
  .rule, .loc { font-family: monospace; font-size: 11px; color: #667085; }
  .tags { margin-bottom: 8px; }
  .tags span { font-size: 10px; background: #f2f4f7; color: #475467; padding: 2px 7px; border-radius: 3px; margin-right: 6px; }
  .issue p { margin: 6px 0; font-size: 13px; color: #344054; line-height: 1.55; }
  .issue pre { background: #f9fafb; border: 1px solid #eaecf0; border-radius: 4px; padding: 8px 10px;
               font-size: 11px; overflow-x: auto; white-space: pre-wrap; word-break: break-all; color: #475467; }
  .rec { border-top: 1px dashed #eaecf0; padding-top: 8px; }
  .clean { color: #067647; font-size: 14px; }
  .verdict { border: 1px solid #eaecf0; border-left: 5px solid ${scoreColour}; border-radius: 8px;
             padding: 16px 18px; margin-bottom: 22px; }
  .heatgrid { display: flex; flex-wrap: wrap; gap: 10px; }
  .heatgrid figure { margin: 0; width: 168px; border: 1px solid #eaecf0; border-radius: 6px; overflow: hidden; }
  .heatgrid img { width: 100%; display: block; }
  .heatgrid figcaption { font-size: 10px; color: #475467; padding: 5px 7px; }
  table.signals { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
  table.signals th { text-align: left; background: #f9fafb; color: #475467; font-size: 10px;
                     text-transform: uppercase; letter-spacing: .08em; padding: 7px 9px; }
  table.signals td { padding: 8px 9px; border-top: 1px solid #eaecf0; vertical-align: top; color: #344054; }
  .mono { font-family: monospace; font-size: 10px; color: #667085; }
  .caveat { margin-top: 24px; background: #fffaeb; border: 1px solid #fedf89; border-radius: 6px;
            padding: 12px 14px; font-size: 11.5px; color: #93370d; line-height: 1.55; }
</style></head><body>
  <h1>${scan.scanType === 'media' ? 'SecurAI Media Authenticity Report' : 'SecurAI Scan Report'}</h1>
  <div class="sub">Generated ${esc(new Date().toISOString())}</div>
  <div class="meta">
    <p><strong>Target:</strong> ${esc(scan.target)}</p>
    <p><strong>Scanned:</strong> ${esc(new Date(scan.createdAt).toLocaleString())}</p>
    <p><strong>Input type:</strong> ${esc(scan.inputType)}</p>
  </div>
  <div class="grid">
    <div class="stat"><div class="label">Risk score</div><div class="score">${esc(scan.riskScore)}<span style="font-size:15px;color:#98a2b3"> / 100</span></div></div>
    <div class="stat"><div class="label">Findings</div><div class="score" style="color:#101828">${scan.issues.length}</div></div>
    <div class="stat"><div class="label">ML probability</div><div class="score" style="color:#101828">${
      scan.mlAvailable && scan.mlScore != null
        ? esc((scan.mlScore * 100).toFixed(1)) + '%'
        : 'n/a'
    }</div>${scan.mlAvailable ? '' : '<div style="font-size:10px;color:#b54708">service unavailable</div>'}</div>
  </div>
  ${scan.scanType === 'media' ? mediaSection(scan) : `
    <h2 style="font-size:18px;margin-bottom:12px">Findings</h2>
    ${issuesHtml}`}
</body></html>`;

    await page.setContent(html, { waitUntil: 'load' });
    const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true });
    return Buffer.from(pdfBuffer);
  } finally {
    await page.close();
  }
};
