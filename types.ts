export interface Issue {
  type: "SQLi" | "XSS" | "CSRF" | "ML_FLAG" | "General";
  severity: "High" | "Medium" | "Low";
  description: string;
  recommendation: string;
  location?: string;
}

export interface ScanResult {
  _id: string;
  target: string;
  inputType: "url" | "code";
  riskScore: number;
  mlScore: number;
  issues: Issue[];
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
