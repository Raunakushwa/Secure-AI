import express, { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import multer from 'multer';
import { authenticateToken, AuthRequest } from '../middleware/authMiddleware';
import Scan from '../models/Scan';
import { analyseMedia, DeepfakeServiceError } from '../services/deepfakeClient';
import { config } from '../config';

const router = express.Router();
const auth = authenticateToken as express.RequestHandler;
const userIdOf = (req: ExpressRequest) => (req as AuthRequest).user!.userId;

/**
 * Uploads are held in memory and forwarded straight to the detection service.
 *
 * Nothing is written to disk. The originals are somebody's face - often a face
 * belonging to a person who never consented to this analysis - so the less time
 * the file spends anywhere, the better. Only derived data is persisted:
 * dimensions, scores, and the heat map overlays, which are small and already
 * abstracted from the source.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxMediaBytes, files: 1 },
});

/**
 * Identify the media type from the file's own bytes.
 *
 * The client-declared mimetype is not trustworthy - it is attacker-controlled,
 * and even honest clients get it wrong (curl sends application/octet-stream for
 * a .mp4). Sniffing the magic bytes is both safer and more forgiving, and it
 * matches what the detection service does before decoding.
 */
function sniffMedia(buf: Buffer): { kind: 'image' | 'video'; mime: string } | null {
  const startsWith = (...bytes: number[]) =>
    bytes.every((b, i) => buf[i] === b);

  if (buf.length < 12) return null;
  if (startsWith(0xff, 0xd8, 0xff)) return { kind: 'image', mime: 'image/jpeg' };
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return { kind: 'image', mime: 'image/png' };
  if (startsWith(0x42, 0x4d)) return { kind: 'image', mime: 'image/bmp' };
  if (buf.subarray(0, 3).toString('latin1') === 'GIF') return { kind: 'image', mime: 'image/gif' };

  const riff = buf.subarray(0, 4).toString('latin1');
  const form = buf.subarray(8, 12).toString('latin1');
  if (riff === 'RIFF' && form === 'WEBP') return { kind: 'image', mime: 'image/webp' };
  if (riff === 'RIFF' && form === 'AVI ') return { kind: 'video', mime: 'video/x-msvideo' };

  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('latin1');
    return { kind: 'video', mime: brand.startsWith('qt') ? 'video/quicktime' : 'video/mp4' };
  }
  if (startsWith(0x1a, 0x45, 0xdf, 0xa3)) return { kind: 'video', mime: 'video/webm' };

  return null;
}

/** Keep the stored document well clear of MongoDB's 16 MB ceiling. */
const MAX_HEATMAPS = 4;
const MAX_FRAMES_STORED = 64;

router.post(
  '/scan/media',
  auth,
  (req: ExpressRequest, res: ExpressResponse, next) => {
    upload.single('file')(req as never, res as never, (err: unknown) => {
      if (err) {
        const code = (err as { code?: string }).code;
        if (code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: `That file is larger than the ${Math.round(
              config.maxMediaBytes / (1024 * 1024)
            )} MB limit.`,
          });
        }
        return res.status(400).json({ error: (err as Error).message });
      }
      next();
    });
  },
  async (req: ExpressRequest, res: ExpressResponse) => {
    const file = (req as ExpressRequest & { file?: Express.Multer.File }).file;
    if (!file) {
      return res.status(400).json({ error: 'Attach a file to analyse.' });
    }
    const sniffed = sniffMedia(file.buffer);
    if (!sniffed) {
      return res.status(415).json({
        error:
          'That file is not a supported image or video. Upload a JPEG, PNG, WebP, BMP or GIF image, ' +
          'or an MP4, MOV, WebM or AVI video.',
      });
    }

    try {
      const analysis = await analyseMedia(file.buffer, file.originalname, sniffed.mime);

      const scan = new Scan({
        userId: userIdOf(req),
        scanType: 'media',
        inputType: analysis.mediaType,
        target: file.originalname,
        status: 'complete',
        media: {
          filename: file.originalname,
          mimetype: sniffed.mime,
          sizeBytes: file.size,
          mediaType: analysis.mediaType,
          width: analysis.meta.width as number | undefined,
          height: analysis.meta.height as number | undefined,
          durationSeconds: analysis.meta.durationSeconds as number | undefined,
          framesSampled: analysis.meta.framesSampled as number | undefined,
          facesDetected: analysis.facesDetected,
        },
        riskScore: Math.round(analysis.score),
        verdict: analysis.verdict,
        confidence: analysis.confidence,
        mlScore: analysis.modelScore,
        mlAvailable: analysis.modelAvailable,
        forensicScore: analysis.forensicScore,
        signals: analysis.signals.map((s) => ({
          key: s.key,
          title: s.title,
          score: s.score,
          weight: s.weight,
          detail: s.detail,
        })),
        frames: analysis.frames.slice(0, MAX_FRAMES_STORED),
        heatmaps: analysis.heatmaps.slice(0, MAX_HEATMAPS),
        scoreBreakdown: analysis.meta,
        // Reuse the findings list so the dashboard, history and PDF export work
        // for media scans with no changes: each forensic signal that fired
        // becomes an issue.
        issues: analysis.signals
          .filter((s) => s.score >= 0.6)
          .map((s) => ({
            ruleId: `FORENSIC-${s.key.toUpperCase()}`,
            type: 'MediaForensics',
            severity: s.score >= 0.8 ? 'High' : 'Medium',
            confidence: analysis.confidence,
            cwe: 'n/a',
            owasp: 'n/a',
            description: `${s.title}. ${s.detail}`,
            recommendation:
              'Treat as an indicator for human review, not proof. Corroborate with the source and provenance of the file.',
            location: 'whole file',
          })),
      });

      await scan.save();
      return res.status(201).json(scan);
    } catch (err) {
      if (err instanceof DeepfakeServiceError) {
        return res.status(err.status).json({ error: err.message });
      }
      console.error('[media] scan failed:', err);
      return res.status(500).json({ error: 'The media could not be analysed.' });
    }
  }
);

export default router;
