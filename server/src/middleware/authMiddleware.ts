import { Request as ExpressRequest, Response as ExpressResponse, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface AuthUser {
  userId: string;
  email: string;
}

export interface AuthRequest extends ExpressRequest {
  user?: AuthUser;
}

/**
 * Verifies with config.jwtSecret — the same value routes/auth.ts signs with.
 * Both now read from one frozen object, so they cannot drift apart (F-01).
 */
export const authenticateToken = (
  req: AuthRequest,
  res: ExpressResponse,
  next: NextFunction
) => {
  const header = req.headers['authorization'];
  const token = header && header.startsWith('Bearer ') ? header.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Sign in to continue.' });
  }

  jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }, (err, payload) => {
    if (err) {
      const expired = err.name === 'TokenExpiredError';
      return res.status(401).json({
        error: expired ? 'Your session has expired. Sign in again.' : 'Invalid session token.',
        code: expired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
      });
    }
    req.user = payload as AuthUser;
    next();
  });
};
