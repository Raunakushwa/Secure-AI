import mongoose, { Schema, Document } from 'mongoose';

export interface IIssue {
  ruleId?: string;
  type: string;
  severity: 'High' | 'Medium' | 'Low';
  confidence?: 'High' | 'Medium' | 'Low';
  cwe?: string;
  owasp?: string;
  description: string;
  recommendation: string;
  line?: number;
  snippet?: string;
  location?: string;
}

export interface IMediaInfo {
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

export interface IFrameScore {
  index: number;
  timestamp: number;
  modelScore: number | null;
  forensicScore: number;
  score: number;
  facesFound: number;
}

export interface IHeatmap {
  label: string;
  method: string;
  description: string;
  overlay: string;
  score: number | null;
}

export interface IForensicSignal {
  key: string;
  title: string;
  score: number;
  weight: number;
  detail: string;
}

export interface IScan extends Document {
  userId: mongoose.Types.ObjectId;
  /** 'code' and 'url' run the rule engine; 'media' runs the deepfake detector. */
  scanType: 'code' | 'media';
  inputType: 'url' | 'code' | 'image' | 'video';
  target: string;
  rawInput: string;
  language?: string;
  linesScanned?: number;
  issues: IIssue[];
  /** Null when the ML service could not be reached. */
  mlScore: number | null;
  mlAvailable: boolean;
  riskScore: number;
  staticScore?: number;
  scoreBreakdown?: Record<string, unknown>;

  // --- media scans only ---
  status: 'complete' | 'processing' | 'failed';
  media?: IMediaInfo;
  verdict?: string;
  confidence?: 'High' | 'Medium' | 'Low';
  forensicScore?: number;
  signals?: IForensicSignal[];
  frames?: IFrameScore[];
  heatmaps?: IHeatmap[];
  failureReason?: string;

  createdAt: Date;
}

const IssueSchema = new Schema<IIssue>(
  {
    ruleId: String,
    type: { type: String, required: true },
    severity: { type: String, enum: ['High', 'Medium', 'Low'], required: true },
    confidence: { type: String, enum: ['High', 'Medium', 'Low'] },
    cwe: String,
    owasp: String,
    description: String,
    recommendation: String,
    line: Number,
    snippet: String,
    location: String,
  },
  { _id: false }
);

const ScanSchema: Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  scanType: { type: String, enum: ['code', 'media'], default: 'code', index: true },
  inputType: { type: String, enum: ['url', 'code', 'image', 'video'], required: true },
  target: { type: String, required: true },
  rawInput: { type: String },
  language: { type: String },
  linesScanned: { type: Number },
  issues: { type: [IssueSchema], default: [] },
  mlScore: { type: Number, default: null },
  mlAvailable: { type: Boolean, default: false },
  riskScore: { type: Number, default: 0 },
  staticScore: { type: Number, default: 0 },
  scoreBreakdown: { type: Schema.Types.Mixed },

  status: { type: String, enum: ['complete', 'processing', 'failed'], default: 'complete' },
  media: { type: Schema.Types.Mixed },
  verdict: { type: String },
  confidence: { type: String, enum: ['High', 'Medium', 'Low'] },
  forensicScore: { type: Number },
  signals: { type: [Schema.Types.Mixed], default: undefined },
  frames: { type: [Schema.Types.Mixed], default: undefined },
  // Heatmaps are base64 data URIs. They are capped in the route before saving so
  // a long video cannot push the document past MongoDB's 16 MB limit.
  heatmaps: { type: [Schema.Types.Mixed], default: undefined },
  failureReason: { type: String },

  createdAt: { type: Date, default: Date.now },
});

// The dashboard always reads a user's scans newest-first.
ScanSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model<IScan>('Scan', ScanSchema);
