# SecurAI Analyzer - MERN Stack PoC

A full-stack web security analyzer using React, Node.js, and a Python ML microservice.

## Structure
- `/` (Root): React Client (Vite + React)
- `/server`: Node.js + Express Backend
- `/ml-service`: Python Flask ML Service

## Quick Start

### Prerequisites
- Node.js (v18+)
- Python (v3.8+)
- MongoDB (local or Atlas connection string)

### Setup Steps

1. **Install Frontend Dependencies**
   ```bash
   npm install
   ```

2. **Install Backend Dependencies**
   ```bash
   cd server
   npm install
   cd ..
   ```

3. **Install Python ML Service Dependencies**
   ```bash
   cd ml-service
   pip install -r requirements.txt
   python train.py  # Train the initial model
   cd ..
   ```

4. **Environment Variables (Optional)**
   
   Create `.env` in `server/` directory:
   ```env
   SERVER_PORT=5000
   MONGO_URI=mongodb://localhost:27017/securai
   JWT_SECRET=your_jwt_secret_key_here
   ML_SERVICE_URL=http://localhost:5001
   ```

   Create `.env` in root directory (for frontend):
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```

### Running the Application

**Terminal 1 - ML Service:**
```bash
cd ml-service
python app.py    # Runs on http://localhost:5001
```

**Terminal 2 - Backend Server:**
```bash
cd server
npm run dev      # Runs on http://localhost:5000
```

**Terminal 3 - Frontend:**
```bash
npm run dev      # Runs on http://localhost:3000
```

## Demo Credentials
- Email: `demo@example.com`
- Password: `password`

(You may need to register this user first via the registration endpoint)

## Features

- **Static Code Analysis**: Detects SQL injection, XSS, RCE, and hardcoded secrets
- **ML-Powered Risk Scoring**: Uses trained Random Forest model to predict vulnerability probability
- **PDF Report Generation**: Generate downloadable security reports
- **User Authentication**: JWT-based authentication system
- **Real-time Scanning**: Scan URLs or code snippets for vulnerabilities

## Notes
- The client is configured to mock API calls if the backend is unreachable, allowing UI preview.
- The ML service has rule-based fallback if the model is not loaded.
- Ensure MongoDB is running locally or update `MONGO_URI` in your `.env` file.

## Troubleshooting

See [SETUP.md](./SETUP.md) for detailed setup instructions and troubleshooting guide.
