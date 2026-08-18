import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import { config } from '../config';
import { authenticateToken, AuthRequest } from '../middleware/authMiddleware';

const router = express.Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD = 8;

function validate(email: unknown, password: unknown): string | null {
  if (typeof email !== 'string' || !EMAIL.test(email.trim())) {
    return 'Enter a valid email address.';
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    return `Password must be at least ${MIN_PASSWORD} characters.`;
  }
  return null;
}

const issueToken = (user: { _id: unknown; email: string }) =>
  jwt.sign({ userId: String(user._id), email: user.email }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);

router.post('/register', async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    const problem = validate(email, password);
    if (problem) return res.status(400).json({ error: problem });

    const normalised = String(email).trim().toLowerCase();
    if (await User.findOne({ email: normalised })) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }

    const user = new User({
      email: normalised,
      passwordHash: await bcrypt.hash(String(password), 12),
    });
    await user.save();

    return res.status(201).json({
      token: issueToken(user),
      user: { _id: user._id, email: user.email },
    });
  } catch (err) {
    console.error('[auth] register failed:', err);
    return res.status(500).json({ error: 'Could not create the account. Try again.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    // Compare against a dummy hash when the user is absent so both paths take
    // the same time and the response cannot be used to enumerate accounts.
    const hash = user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
    const ok = await bcrypt.compare(password, hash);

    if (!user || !ok) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }

    return res.json({
      token: issueToken(user),
      user: { _id: user._id, email: user.email },
    });
  } catch (err) {
    console.error('[auth] login failed:', err);
    return res.status(500).json({ error: 'Could not sign you in. Try again.' });
  }
});

router.get('/me', authenticateToken as express.RequestHandler, (req, res) => {
  const user = (req as AuthRequest).user!;
  res.json({ user: { _id: user.userId, email: user.email } });
});

export default router;
