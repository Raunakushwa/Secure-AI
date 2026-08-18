import axios from 'axios';
import { ScanResult, HealthReport } from '../types';

const API_URL =
  (import.meta as any).env?.VITE_API_URL ?? 'http://localhost:5000/api';

/**
 * Demo data is opt-in.
 *
 * Every call here used to catch its own errors and return fabricated data, so a
 * failed request — including a *wrong password* — looked exactly like a
 * successful one and the UI was indistinguishable from a version with no
 * backend at all (F-03). Mocks now only run when VITE_USE_MOCKS=true, and the
 * app shows a banner when they do.
 */
export const USE_MOCKS =
  String((import.meta as any).env?.VITE_USE_MOCKS ?? '').toLowerCase() === 'true';

const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Turns an axios failure into a message worth showing a person. */
export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function toApiError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return new ApiError(
        'Cannot reach the API server. Is it running on port 5000?',
        0,
        'NETWORK'
      );
    }
    const data = error.response.data as { error?: string; code?: string } | undefined;
    return new ApiError(
      data?.error || `Request failed (${error.response.status}).`,
      error.response.status,
      data?.code
    );
  }
  return new ApiError((error as Error)?.message || 'Something went wrong.', 0);
}

api.interceptors.response.use(
  (r) => r,
  (error) => {
    const apiError = toApiError(error);
    // An expired or invalid session should return the user to the login screen
    // rather than silently rendering empty data.
    if (apiError.status === 401 && localStorage.getItem('token')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (!location.hash.startsWith('#/login')) location.hash = '#/login';
    }
    return Promise.reject(apiError);
  }
);

// ---------------------------------------------------------------- demo data
const MOCK_SCANS: ScanResult[] = [
  {
    _id: 'demo000000000000000001',
    target: 'https://example.com/login',
    inputType: 'url',
    riskScore: 71,
    staticScore: 68,
    mlScore: 0.92,
    mlAvailable: true,
    language: 'js',
    linesScanned: 240,
    createdAt: new Date().toISOString(),
    issues: [
      {
        ruleId: 'SQLI-001',
        type: 'SQLi',
        severity: 'High',
        confidence: 'High',
        cwe: 'CWE-89',
        owasp: 'A03:2021 Injection',
        description: 'SQL query built by string concatenation.',
        recommendation: 'Use bound parameters.',
        line: 42,
        location: 'line 42',
        snippet: 'db.query("SELECT * FROM users WHERE id=" + req.query.id)',
      },
    ],
  },
];

const mockOr = async <T>(real: () => Promise<T>, mock: () => T): Promise<T> => {
  if (USE_MOCKS) return mock();
  return real();
};

// ------------------------------------------------------------------- calls
export const fetchScans = async (): Promise<ScanResult[]> =>
  mockOr(
    async () => (await api.get('/scans')).data,
    () => MOCK_SCANS
  );

export const fetchScanById = async (id: string): Promise<ScanResult> =>
  mockOr(
    async () => (await api.get(`/scans/${id}`)).data,
    () => MOCK_SCANS.find((s) => s._id === id) ?? MOCK_SCANS[0]
  );

export const createScan = async (data: {
  inputType: 'url' | 'code';
  url?: string;
  code?: string;
}): Promise<ScanResult> =>
  mockOr(
    async () => (await api.post('/scan', data)).data,
    () => {
      const scan: ScanResult = {
        ...MOCK_SCANS[0],
        _id: 'demo' + Math.random().toString(36).slice(2, 12),
        target: data.url || (data.code ?? '').slice(0, 60),
        inputType: data.inputType,
        createdAt: new Date().toISOString(),
      };
      MOCK_SCANS.unshift(scan);
      return scan;
    }
  );

/** Upload media for deepfake analysis. Reports upload progress to the caller. */
export const createMediaScan = async (
  file: File,
  onProgress?: (percent: number) => void
): Promise<ScanResult> => {
  if (USE_MOCKS) {
    return { ...MOCK_SCANS[0], _id: 'demo-media', scanType: 'media' } as ScanResult;
  }
  const form = new FormData();
  form.append('file', file);
  const res = await api.post('/scan/media', form, {
    // Video analysis samples 32 frames and runs a model on each; it is slow by
    // nature, so the client must not give up before the service does.
    timeout: 300000,
    onUploadProgress: (e) => {
      if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100));
    },
  });
  return res.data;
};

export const loginUser = async (email: string, password: string) =>
  mockOr(
    async () => (await api.post('/auth/login', { email, password })).data,
    () => ({ token: 'demo-token', user: { _id: 'demo', email } })
  );

export const registerUser = async (email: string, password: string) =>
  mockOr(
    async () => (await api.post('/auth/register', { email, password })).data,
    () => ({ token: 'demo-token', user: { _id: 'demo', email } })
  );

export const fetchHealth = async (): Promise<HealthReport> => {
  if (USE_MOCKS) {
    return {
      status: 'ok',
      services: {
        api: { up: true },
        database: { up: true, detail: 'demo mode' },
        mlService: { up: true, detail: 'demo mode' },
      },
      uptimeSeconds: 0,
    };
  }
  try {
    return (await api.get('/health')).data;
  } catch (e) {
    const detail = e instanceof ApiError ? e.message : 'unreachable';
    return {
      status: 'down',
      services: {
        api: { up: false, detail },
        database: { up: false, detail: 'unknown' },
        mlService: { up: false, detail: 'unknown' },
      },
      uptimeSeconds: 0,
    };
  }
};

/**
 * Downloads the PDF as a blob so the Authorization header is sent.
 * window.open() cannot set headers, which is why the route used to be
 * unauthenticated (F-02).
 */
export const downloadReport = async (scanId: string, filename: string) => {
  const res = await api.get(`/scans/${scanId}/report`, { responseType: 'blob' });
  const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
