import mongoose, { Schema, Document } from 'mongoose';

export interface IIssue {
  type: string;
  severity: 'High' | 'Medium' | 'Low';
  description: string;
  recommendation: string;
}

export interface IScan extends Document {
  userId: mongoose.Types.ObjectId;
  inputType: 'url' | 'code';
  target: string;
  rawInput: string;
  issues: IIssue[];
  mlScore: number;
  riskScore: number;
  createdAt: Date;
}

const ScanSchema: Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  inputType: { type: String, enum: ['url', 'code'], required: true },
  target: { type: String, required: true },
  rawInput: { type: String }, // Store content if needed, handle large size carefully
  issues: [
    {
      type: { type: String },
      severity: { type: String, enum: ['High', 'Medium', 'Low'] },
      description: { type: String },
      recommendation: { type: String },
    },
  ],
  mlScore: { type: Number, default: 0 },
  riskScore: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model<IScan>('Scan', ScanSchema);