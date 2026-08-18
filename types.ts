export type Severity = 'High' | 'Medium' | 'Low';
export type Confidence = 'High' | 'Medium' | 'Low';

export interface Issue {
  /** Rule that produced the finding, e.g. SQLI-002. */
  ruleId?: string;
  /** Category — open-ended, because the rule table grows. */
  type: string;
  severity: Severity;
  confidence?: Confidence;
  cwe?: string;
  owasp?: string;
  description: string;
  recommendation: string;
  line?: number;
  snippet?: string;
  location?: string;
}

export interface ScoreBreakdown {
  riskScore: number;
  staticScore: number;
  mlContribution: number;
  weightedPoints: number;
  counts: { High: number; Medium: number; Low: number };
  byCategory: Record<string, number>;
  mlAvailable: boolean;
}

export interface ForensicSignal {
  key: string;
  title: string;
  score: number;
  weight: number;
  detail: string;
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
  /** base64 data URI */
  overlay: string;
  score: number | null;
}

export interface MediaInfo {
  filename: string;
  mimetype: string;
  sizeBytes: number;
  mediaType: 'image' | 'video';
  width?: number;
  height?: number;
  durationSeconds?: number;
  framesSampled?: number;
  facesDetected?: number;
}

export interface ScanResult {
  scanType?: 'code' | 'media';
  status?: 'complete' | 'processing' | 'failed';
  media?: MediaInfo;
  verdict?: string;
  confidence?: 'High' | 'Medium' | 'Low';
  forensicScore?: number;
  signals?: ForensicSignal[];
  frames?: FrameScore[];
  heatmaps?: Heatmap[];
  _id: string;
  target: string;
  inputType: 'url' | 'code' | 'image' | 'video';
  riskScore: number;
  staticScore?: number;
  /** Null when the ML service was unreachable during the scan. */
  mlScore: number | null;
  mlAvailable?: boolean;
  language?: string;
  linesScanned?: number;
  issues: Issue[];
  scoreBreakdown?: ScoreBreakdown;
  createdAt: string;
  rawInput?: string;
}

export interface User {
  email: string;
  _id: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface ServiceState {
  up: boolean;
  detail?: string;
}

export interface HealthReport {
  status: 'ok' | 'degraded' | 'down';
  services: {
    api: ServiceState;
    database: ServiceState;
    mlService: ServiceState;
    deepfakeService?: ServiceState;
  };
  uptimeSeconds: number;
}
