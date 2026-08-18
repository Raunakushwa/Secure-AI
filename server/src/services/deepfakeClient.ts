import axios from 'axios';
import FormData from 'form-data';
import { config } from '../config';

/**
 * Client for the deepfake detection service on :5002.
 *
 * Same contract as mlClient: a failure returns null rather than a made-up
 * number, so the caller can record that the analysis did not run instead of
 * presenting a degraded result as a normal one.
 */

export interface ForensicSignal {
  key: string;
  title: string;
  score: number;
  weight: number;
  detail: string;
  measurements: Record<string, unknown>;
}

export interface FrameScore {
  index: number;
  timestamp: number;
  modelScore: number | null;
  forensicScore: number;
  score: number;
  facesFound: number;
}

export interface Heatmap {
  label: string;
  method: string;
  description: string;
  overlay: string;
  box: { x: number; y: number; w: number; h: number } | null;
  score: number | null;
}

export interface DeepfakeAnalysis {
  mediaType: 'image' | 'video';
  verdict: string;
  score: number;
  probability: number;
  confidence: 'High' | 'Medium' | 'Low';
  modelAvailable: boolean;
  modelScore: number | null;
  forensicScore: number;
  signals: ForensicSignal[];
  frames: FrameScore[];
  heatmaps: Heatmap[];
  facesDetected: number;
  meta: Record<string, unknown>;
}

export class DeepfakeServiceError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export const analyseMedia = async (
  buffer: Buffer,
  filename: string,
  mimetype: string
): Promise<DeepfakeAnalysis> => {
  const form = new FormData();
  form.append('file', buffer, { filename, contentType: mimetype });

  try {
    const res = await axios.post(`${config.deepfakeServiceUrl}/analyze`, form, {
      headers: form.getHeaders(),
      timeout: config.deepfakeTimeoutMs,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
    return res.data as DeepfakeAnalysis;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (!error.response) {
        throw new DeepfakeServiceError(
          'The media analysis service is not responding. Start it on port 5002.',
          503
        );
      }
      const detail = (error.response.data as { error?: string })?.error;
      throw new DeepfakeServiceError(
        detail || `Media analysis failed (${error.response.status}).`,
        error.response.status
      );
    }
    throw new DeepfakeServiceError((error as Error).message);
  }
};

export const pingDeepfakeService = async (): Promise<{ up: boolean; detail: string }> => {
  try {
    const res = await axios.get(`${config.deepfakeServiceUrl}/health`, { timeout: 2500 });
    const model = res.data?.model;
    if (model?.available) {
      const auc = model.test_auc ?? model.val_auc;
      return { up: true, detail: auc ? `model loaded (test AUC ${auc})` : 'model loaded' };
    }
    return { up: true, detail: 'running without a model — forensic signals only' };
  } catch {
    return { up: false, detail: 'unreachable' };
  }
};
