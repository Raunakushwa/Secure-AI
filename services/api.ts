import axios from 'axios';

// In a real MERN deployment, this points to your Express server.
// For this PoC, we assume the server is running on localhost:5000
const API_URL = 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Mock Data for Demo purposes if backend is not running
const MOCK_SCANS: any[] = [
  {
    _id: '1',
    target: 'http://example.com/login',
    inputType: 'url',
    riskScore: 85,
    mlScore: 0.92,
    createdAt: new Date().toISOString(),
    issues: [
      { type: 'SQLi', severity: 'High', description: 'Possible SQL Injection in query params', recommendation: 'Use prepared statements' },
      { type: 'XSS', severity: 'Medium', description: 'Reflected XSS pattern found', recommendation: 'Sanitize inputs' }
    ]
  },
  {
    _id: '2',
    target: 'const user = req.query.id; db.query("SELECT * FROM users WHERE id=" + user)',
    inputType: 'code',
    riskScore: 95,
    mlScore: 0.99,
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    issues: [
      { type: 'SQLi', severity: 'High', description: 'Concatenated SQL query detected', recommendation: 'Use parameterized queries' }
    ]
  }
];

export const fetchScans = async () => {
  try {
    const res = await api.get('/scans');
    return res.data;
  } catch (error) {
    console.warn("Backend not reachable, returning mock data");
    return MOCK_SCANS;
  }
};

export const fetchScanById = async (id: string) => {
  try {
    const res = await api.get(`/scans/${id}`);
    return res.data;
  } catch (error) {
     console.warn("Backend not reachable, returning mock data");
     return MOCK_SCANS.find(s => s._id === id) || MOCK_SCANS[0];
  }
};

export const createScan = async (data: { inputType: 'url'|'code', url?: string, code?: string }) => {
  try {
    const res = await api.post('/scan', data);
    return res.data;
  } catch (error) {
     console.warn("Backend not reachable, creating mock scan");
     const newScan = {
       _id: Math.random().toString(36).substr(2, 9),
       target: data.url || data.code?.substring(0, 50) + '...',
       inputType: data.inputType,
       riskScore: Math.floor(Math.random() * 100),
       mlScore: Math.random(),
       createdAt: new Date().toISOString(),
       issues: []
     };
     MOCK_SCANS.unshift(newScan);
     return newScan;
  }
};

export const loginUser = async (email: string, password: string) => {
    try {
        const res = await api.post('/auth/login', { email, password });
        return res.data;
    } catch (e) {
        // Mock login for PoC preview
        if (email === 'demo@example.com') {
            return {
                token: 'mock-jwt-token',
                user: { _id: '123', email: 'demo@example.com' }
            };
        }
        throw e;
    }
};

export const registerUser = async (email: string, password: string) => {
    return api.post('/auth/register', { email, password });
};

export const getReportPdfUrl = (scanId: string) => `${API_URL}/scans/${scanId}/report`;
