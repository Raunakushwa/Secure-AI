import { Request as ExpressRequest, Response as ExpressResponse, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthRequest extends ExpressRequest {
  user?: any;
}

export const authenticateToken = (req: AuthRequest, res: ExpressResponse, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).send('Unauthorized');

  jwt.verify(token, process.env.JWT_SECRET || 'secret_dev_key', (err: any, user: any) => {
    if (err) return res.status(403).send('Forbidden');
    req.user = user;
    next();
  });
};