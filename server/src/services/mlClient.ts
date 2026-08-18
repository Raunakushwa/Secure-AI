import axios from 'axios';
import { config } from '../config';

/**
 * Returns the model's probability, or null when the service cannot be reached.
 *
 * The previous version returned 0.5 on failure, which the scorer multiplied by
 * 20 — so an outage silently added 10 points to every scan and a clean file
 * could never score 0 (F-08). null lets the caller record that the ML half did
 * not run and score from the static rules alone.
 */
export const getVulnerabilityProbability = async (
  code: string
): Promise<number | null> => {
  try {
    const response = await axios.post(
      `${config.mlServiceUrl}/predict`,
      { code },
      { timeout: 5000 }
    );
    const value = Number(response.data?.probability_vulnerable);
    if (!Number.isFinite(value)) return null;
    return Math.min(1, Math.max(0, value));
  } catch (error) {
    console.warn(
      '[ml] service unreachable, scoring from static rules only:',
      (error as Error).message
    );
    return null;
  }
};

export const pingMlService = async (): Promise<boolean> => {
  try {
    const res = await axios.get(`${config.mlServiceUrl}/health`, { timeout: 2000 });
    return res.status === 200;
  } catch {
    return false;
  }
};
