import express, { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { authenticateToken, AuthRequest } from '../middleware/authMiddleware';
import Scan from '../models/Scan';
import { analyze } from '../services/staticAnalyzer';
import { getVulnerabilityProbability } from '../services/mlClient';
import { computeRiskScore } from '../services/riskScoring';
import { generatePdf } from '../services/pdfReport';
import axios from 'axios';

const router = express.Router();

// Create Scan
router.post('/scan', authenticateToken as express.RequestHandler, async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const { inputType, url, code } = req.body;
    let contentToScan = '';

    if (inputType === 'url') {
      try {
        const pageRes = await axios.get(url);
        contentToScan = pageRes.data; // Scanning HTML content
      } catch (e) {
        return res.status(400).json({ error: 'Could not fetch URL' });
      }
    } else {
      contentToScan = code;
    }

    // 1. Static Analysis
    const issues = analyze(contentToScan);

    // 2. ML Prediction
    const mlScore = await getVulnerabilityProbability(contentToScan);

    // 3. Compute Score
    const riskScore = computeRiskScore(issues, mlScore);

    // If ML is very certain but no issues found, flag it
    if (mlScore > 0.8 && issues.length === 0) {
        issues.push({
            type: 'ML_FLAG',
            severity: 'Medium',
            description: 'AI detected suspicious patterns not covered by static rules.',
            recommendation: 'Manual review recommended.'
        });
    }

    const userId = (req as unknown as AuthRequest).user.userId;

    const newScan = new Scan({
      userId: userId,
      inputType,
      target: inputType === 'url' ? url : 'Snippet',
      rawInput: contentToScan.substring(0, 1000), // Truncate for storage
      issues,
      mlScore,
      riskScore
    });

    await newScan.save();
    res.json(newScan);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Scan failed' });
  }
});

// Get User Scans
router.get('/scans', authenticateToken as express.RequestHandler, async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const userId = (req as unknown as AuthRequest).user.userId;
    const scans = await Scan.find({ userId: userId }).sort({ createdAt: -1 });
    res.json(scans);
  } catch (err) {
    res.status(500).json({ error: 'Error fetching scans' });
  }
});

// Get Scan Detail
router.get('/scans/:id', authenticateToken as express.RequestHandler, async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    const userId = (req as unknown as AuthRequest).user.userId;
    const scan = await Scan.findOne({ _id: req.params.id, userId: userId });
    if (!scan) return res.status(404).json({ error: 'Scan not found' });
    res.json(scan);
  } catch (err) {
    res.status(500).json({ error: 'Error fetching scan' });
  }
});

// Get PDF Report
router.get('/scans/:id/report', async (req: ExpressRequest, res: ExpressResponse) => {
  try {
    // Note: In prod, check auth token in query param or cookie for file download
    const scan = await Scan.findById(req.params.id);
    if (!scan) return res.status(404).send('Not found');

    const pdfBuffer = await generatePdf(scan);
    
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': pdfBuffer.length.toString(),
    });
    res.send(pdfBuffer);
  } catch (err) {
    res.status(500).send('Error generating PDF');
  }
});

export default router;