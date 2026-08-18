import express, { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import mongoose from 'mongoose';
import { authenticateToken, AuthRequest } from '../middleware/authMiddleware';
import Scan from '../models/Scan';
import { analyzeDetailed } from '../services/staticAnalyzer';
import { getVulnerabilityProbability } from '../services/mlClient';
import { computeRiskScore } from '../services/riskScoring';
import { generatePdf } from '../services/pdfReport';
import { fetchScanTarget, UnsafeTargetError } from '../services/urlFetcher';
import { config } from '../config';

const router = express.Router();
const auth = authenticateToken as express.RequestHandler;

const userIdOf = (req: ExpressRequest) => (req as AuthRequest).user!.userId;

router.post('/scan', auth, async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const { inputType, url, code } = req.body ?? {};

    if (inputType !== 'url' && inputType !== 'code') {
      return res.status(400).json({ error: 'inputType must be "url" or "code".' });
    }

    let contentToScan = '';
    let target = '';

    if (inputType === 'url') {
      if (typeof url !== 'string' || !url.trim()) {
        return res.status(400).json({ error: 'Enter a URL to scan.' });
      }
      try {
        const fetched = await fetchScanTarget(url.trim());
        contentToScan = fetched.content;
        target = fetched.finalUrl;
      } catch (e) {
        if (e instanceof UnsafeTargetError) {
          return res.status(400).json({ error: e.message });
        }
        return res.status(502).json({
          error: `Could not fetch that URL: ${(e as Error).message}`,
        });
      }
    } else {
      if (typeof code !== 'string' || !code.trim()) {
        return res.status(400).json({ error: 'Paste some code to scan.' });
      }
      if (Buffer.byteLength(code, 'utf8') > config.maxScanBytes) {
        return res.status(413).json({
          error: `That snippet is larger than the ${Math.round(
            config.maxScanBytes / 1024
          )} KB limit.`,
        });
      }
      contentToScan = code;
      target = code.trim().split('\n')[0].slice(0, 80) || 'Snippet';
    }

    // 1. Static analysis
    const { findings, language, linesScanned } = analyzeDetailed(contentToScan);

    // 2. ML prediction (null when the service is down)
    const mlScore = await getVulnerabilityProbability(contentToScan);

    // 3. Let the model raise a flag *before* scoring, so the flag actually
    //    counts toward the score. Previously it was appended afterwards (F-09).
    const issues = [...findings];
    if (mlScore !== null && mlScore > 0.8 && findings.length === 0) {
      issues.push({
        ruleId: 'ML-FLAG',
        type: 'ML_FLAG',
        severity: 'Medium',
        confidence: 'Low',
        cwe: 'n/a',
        owasp: 'n/a',
        description:
          'The model scored this submission as suspicious but no rule matched. This is a prompt for human review, not a specific defect.',
        recommendation: 'Review manually. If a real issue is found, add a rule for it.',
        line: 1,
        snippet: '',
        location: 'whole submission',
      });
    }

    // 4. Score
    const breakdown = computeRiskScore(issues, mlScore);

    const newScan = new Scan({
      userId: userIdOf(req),
      inputType,
      target,
      rawInput: contentToScan.slice(0, 20000),
      language,
      linesScanned,
      issues,
      mlScore,
      mlAvailable: breakdown.mlAvailable,
      riskScore: breakdown.riskScore,
      staticScore: breakdown.staticScore,
      scoreBreakdown: breakdown,
    });

    await newScan.save();
    return res.status(201).json(newScan);
  } catch (err) {
    console.error('[scan] failed:', err);
    return res.status(500).json({ error: 'The scan could not be completed.' });
  }
});

router.get('/scans', auth, async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const scans = await Scan.find({ userId: userIdOf(req) })
      .sort({ createdAt: -1 })
      .limit(200);
    return res.json(scans);
  } catch (err) {
    console.error('[scan] list failed:', err);
    return res.status(500).json({ error: 'Could not load your scans.' });
  }
});

router.get('/scans/:id', auth, async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'That is not a valid scan id.' });
    }
    const scan = await Scan.findOne({ _id: req.params.id, userId: userIdOf(req) });
    if (!scan) return res.status(404).json({ error: 'Scan not found.' });
    return res.json(scan);
  } catch (err) {
    console.error('[scan] fetch failed:', err);
    return res.status(500).json({ error: 'Could not load that scan.' });
  }
});

/**
 * PDF report.
 *
 * This route previously had no auth middleware and no ownership filter, so
 * anyone could download any user's report by guessing an id (F-02). It is now
 * authenticated and scoped to the owner like every other scan route; the client
 * fetches it as a blob with the Authorization header rather than window.open().
 */
router.get('/scans/:id/report', auth, async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'That is not a valid scan id.' });
    }
    const scan = await Scan.findOne({ _id: req.params.id, userId: userIdOf(req) });
    if (!scan) return res.status(404).json({ error: 'Scan not found.' });

    const pdfBuffer = await generatePdf(scan);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(pdfBuffer.length),
      'Content-Disposition': `attachment; filename="securai-scan-${scan.id}.pdf"`,
    });
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('[scan] report failed:', err);
    return res.status(500).json({ error: 'Could not generate the report.' });
  }
});

export default router;
