/**
 * Central configuration.
 *
 * This module MUST be imported before any other application module, because it
 * is what loads the .env file. Previously `dotenv.config()` lived in server.ts
 * *after* the route imports, and since CommonJS hoists requires, routes/auth.ts
 * captured its JWT secret before the .env file existed. Signing and verification
 * then used different secrets and every authenticated request returned 403.
 *
 * Exporting a single frozen object means both the signer and the verifier read
 * the exact same value, by construction.
 */
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const isProd = process.env.NODE_ENV === 'production';

function requireInProd(name: string, fallback: string): string {
  const value = process.env[name];
  if (value && value.trim()) return value;
  if (isProd) {
    throw new Error(
      `${name} is not set. Refusing to start in production with a default value.`
    );
  }
  console.warn(`[config] ${name} is not set — using an insecure development default.`);
  return fallback;
}

export const config = Object.freeze({
  env: process.env.NODE_ENV || 'development',
  isProd,
  port: Number(process.env.SERVER_PORT || 5000),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/securai',
  jwtSecret: requireInProd('JWT_SECRET', 'insecure-development-secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  mlServiceUrl: process.env.ML_SERVICE_URL || 'http://localhost:5001',
  deepfakeServiceUrl: process.env.DEEPFAKE_SERVICE_URL || 'http://localhost:5002',
  /** Video analysis is slow; allow for it rather than timing out mid-scan. */
  deepfakeTimeoutMs: Number(process.env.DEEPFAKE_TIMEOUT_MS || 300000),
  /** Largest media upload accepted, in bytes. */
  maxMediaBytes: Number(process.env.MAX_MEDIA_BYTES || 64 * 1024 * 1024),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',

  /** Largest scan payload we accept, in bytes. */
  maxScanBytes: Number(process.env.MAX_SCAN_BYTES || 512 * 1024),
  /** Largest response we will pull down when scanning a URL. */
  maxFetchBytes: Number(process.env.MAX_FETCH_BYTES || 2 * 1024 * 1024),
  /** Timeout for outbound URL scans, in ms. */
  fetchTimeoutMs: Number(process.env.FETCH_TIMEOUT_MS || 8000),
  /** Allow scanning private/loopback addresses. Off by default — see F-05 (SSRF). */
  allowPrivateScanTargets: process.env.ALLOW_PRIVATE_SCAN_TARGETS === 'true',
});
