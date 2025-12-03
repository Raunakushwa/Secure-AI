import axios from 'axios';

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5001';

export const getVulnerabilityProbability = async (code: string): Promise<number> => {
  try {
    const response = await axios.post(`${ML_SERVICE_URL}/predict`, { code });
    return response.data.probability_vulnerable;
  } catch (error) {
    console.error('ML Service unreachable:', error);
    // Fallback if ML service is down
    return 0.5;
  }
};