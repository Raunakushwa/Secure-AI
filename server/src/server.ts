import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth';
import scanRoutes from './routes/scan';

dotenv.config();

const app = express();
const PORT = process.env.SERVER_PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/securai';

// Middleware
app.use(cors() as unknown as express.RequestHandler);
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api', scanRoutes); // /scan, /scans

// Database
mongoose
  .connect(MONGO_URI)
  .then(() => console.log('MongoDB connected'))
  .catch((err) => console.error('MongoDB connection error:', err));

// Start
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});