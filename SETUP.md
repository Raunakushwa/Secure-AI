# SecurAI Analyzer - Setup Guide

This guide will help you set up and run the SecurAI Analyzer project.

## Prerequisites

- **Node.js** (v18 or higher)
- **Python** (v3.8 or higher)
- **MongoDB** (running locally or connection string)
- **npm** or **yarn**

## Project Structure

```
securai-analyzer/
├── /                    # React Frontend (Vite)
├── /server              # Node.js + Express Backend
└── /ml-service          # Python Flask ML Service
```

## Setup Steps

### 1. Install Frontend Dependencies

```bash
npm install
```

### 2. Install Backend Dependencies

```bash
cd server
npm install
cd ..
```

### 3. Install Python ML Service Dependencies

```bash
cd ml-service
pip install -r requirements.txt
python train.py  # Train the initial ML model
cd ..
```

### 4. Environment Variables

Create a `.env` file in the root directory (optional, defaults are provided):

```env
# Frontend (optional)
GEMINI_API_KEY=your_gemini_api_key_here

# Backend
SERVER_PORT=5000
MONGO_URI=mongodb://localhost:27017/securai
JWT_SECRET=your_jwt_secret_key_here
ML_SERVICE_URL=http://localhost:5001

# ML Service
PORT=5001
```

Create a `.env` file in the `server/` directory for backend-specific variables:

```env
SERVER_PORT=5000
MONGO_URI=mongodb://localhost:27017/securai
JWT_SECRET=your_jwt_secret_key_here
ML_SERVICE_URL=http://localhost:5001
```

### 5. MongoDB Setup

Ensure MongoDB is running:

**Windows:**
```bash
# If installed as a service, it should start automatically
# Or start manually:
mongod
```

**macOS (Homebrew):**
```bash
brew services start mongodb-community
```

**Linux:**
```bash
sudo systemctl start mongod
```

Or use MongoDB Atlas (cloud) and update `MONGO_URI` in your `.env` file.

## Running the Application

### Option 1: Run All Services Manually

**Terminal 1 - ML Service:**
```bash
cd ml-service
python app.py
# Should run on http://localhost:5001
```

**Terminal 2 - Backend Server:**
```bash
cd server
npm run dev
# Should run on http://localhost:5000
```

**Terminal 3 - Frontend:**
```bash
npm run dev
# Should run on http://localhost:3000
```

### Option 2: Use Process Managers (Recommended for Development)

You can use tools like `concurrently` or `pm2` to run all services together.

## Verification

1. **ML Service Health Check:**
   ```bash
   curl http://localhost:5001/health
   ```
   Should return: `{"status":"ok","model_loaded":true}`

2. **Backend Health:**
   - Check console for "MongoDB connected" and "Server running on port 5000"

3. **Frontend:**
   - Open http://localhost:3000 in your browser
   - You should see the login page

## Demo Credentials

- **Email:** `demo@example.com`
- **Password:** `password`

(Note: You may need to register this user first via the registration endpoint)

## Troubleshooting

### MongoDB Connection Issues
- Ensure MongoDB is running: `mongosh` or check service status
- Verify connection string in `.env` file
- For MongoDB Atlas, ensure your IP is whitelisted

### ML Service Not Responding
- Check if model file exists: `ml-service/vulnerability_model.pkl`
- If missing, run `python train.py` in the `ml-service` directory
- Verify Python dependencies are installed

### Port Already in Use
- Change ports in respective configuration files
- Update `ML_SERVICE_URL` in backend `.env` if ML service port changes
- Update `API_URL` in `services/api.ts` if backend port changes

### TypeScript Errors
- Run `npm install` in both root and `server/` directories
- Ensure `tsconfig.json` exists in `server/` directory
- Check Node.js version compatibility

## Development Notes

- The frontend has mock data fallback if backend is unreachable
- ML service has rule-based fallback if model is not loaded
- All services can run independently for testing


