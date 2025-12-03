import puppeteer from 'puppeteer';
import { IScan } from '../models/Scan';
import { Buffer } from 'buffer';

export const generatePdf = async (scan: IScan): Promise<Buffer> => {
  const browser = await puppeteer.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();

  const htmlContent = `
    <html>
      <head>
        <style>
          body { font-family: sans-serif; padding: 40px; }
          h1 { color: #1e293b; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; }
          .meta { margin-bottom: 30px; color: #64748b; }
          .score { font-size: 24px; font-weight: bold; color: ${scan.riskScore > 70 ? '#ef4444' : scan.riskScore > 30 ? '#eab308' : '#22c55e'}; }
          .issue { border: 1px solid #e2e8f0; padding: 15px; margin-bottom: 15px; border-radius: 8px; }
          .high { border-left: 5px solid #ef4444; }
          .medium { border-left: 5px solid #eab308; }
          .low { border-left: 5px solid #3b82f6; }
        </style>
      </head>
      <body>
        <h1>SecurAI Scan Report</h1>
        <div class="meta">
          <p>Target: ${scan.target}</p>
          <p>Date: ${new Date(scan.createdAt).toLocaleDateString()}</p>
          <p>Type: ${scan.inputType}</p>
        </div>
        
        <div style="margin-bottom: 40px;">
          <h2>Overall Risk Score</h2>
          <div class="score">${scan.riskScore} / 100</div>
          <p>ML Confidence: ${(scan.mlScore * 100).toFixed(1)}%</p>
        </div>

        <h2>Detailed Findings</h2>
        ${scan.issues.map(issue => `
          <div class="issue ${issue.severity.toLowerCase()}">
            <h3>[${issue.severity}] ${issue.type}</h3>
            <p>${issue.description}</p>
            <p><strong>Recommendation:</strong> ${issue.recommendation}</p>
          </div>
        `).join('')}
      </body>
    </html>
  `;

  await page.setContent(htmlContent);
  const pdfBuffer = await page.pdf({ format: 'A4' });

  await browser.close();
  return Buffer.from(pdfBuffer);
};