import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { Request, Response, NextFunction } from 'express';
import { findUserById, logSecurityEvent, type UserRow } from './db.ts';

// Keep SESSION_SECRET in process.env or generate an ephemeral CSPRNG secret in memory
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_SESSION_SECRET;
}

export const SESSION_COOKIE_NAME = 'noor_session';
const BCRYPT_ROUNDS = 12;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface SessionPayload {
  sub: string;
  role: 'user' | 'admin';
  ver: number;
}

export function signSessionToken(user: UserRow): string {
  const payload: SessionPayload = {
    sub: user.id,
    role: user.role,
    ver: user.session_version,
  };
  return jwt.sign(payload, getSessionSecret(), {
    algorithm: 'HS256',
    expiresIn: '7d',
  });
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const decoded = jwt.verify(token, getSessionSecret(), {
      algorithms: ['HS256'],
    }) as jwt.JwtPayload;
    if (
      typeof decoded.sub !== 'string' ||
      (decoded.role !== 'user' && decoded.role !== 'admin') ||
      typeof decoded.ver !== 'number'
    ) {
      return null;
    }
    return {
      sub: decoded.sub,
      role: decoded.role,
      ver: decoded.ver,
    };
  } catch {
    return null;
  }
}

export function setAuthCookie(res: Response, token: string): void {
  // Explicitly emit HttpOnly, Secure, SameSite=None, Partitioned so cookies work safely inside HTTPS iframes
  const maxAgeSec = 7 * 24 * 60 * 60;
  const cookieHeader = `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.append('Set-Cookie', cookieHeader);
}

export function clearAuthCookie(res: Response): void {
  const cookieHeader = `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
  res.append('Set-Cookie', cookieHeader);
}

export interface AuthenticatedRequest extends Request {
  user?: UserRow;
  authMethod?: 'bearer' | 'cookie';
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function extractToken(req: Request): { token: string | null; method: 'bearer' | 'cookie' | null } {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) {
      return { token, method: 'bearer' };
    }
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return { token: cookieToken, method: 'cookie' };
  }
  return { token: null, method: null };
}

export function verifyCsrfForCookieMutations(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  if (req.authMethod !== 'cookie') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const expectedHost = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  const xRequestedWith = req.headers['x-requested-with'];

  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === expectedHost) {
        next();
        return;
      }
    } catch {
      // Fall through to denial
    }
  } else if (xRequestedWith === 'XMLHttpRequest') {
    next();
    return;
  }

  logSecurityEvent({
    actorId: req.user?.id ?? null,
    actorEmail: req.user?.email ?? null,
    action: 'CSRF_ORIGIN_CHECK',
    status: 'DENIED',
    ipAddress: getClientIp(req),
    details: `Blocked cookie mutation with origin=${origin ?? 'none'}`,
  });
  res.status(403).json({ error: 'CSRF validation failed', code: 'CSRF_BLOCKED' });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { token, method } = extractToken(req);
  if (!token || !method) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session', code: 'INVALID_SESSION' });
    return;
  }
  const user = findUserById(payload.sub);
  if (!user || user.is_active !== 1 || user.session_version !== payload.ver) {
    res.status(401).json({ error: 'Session revoked or user disabled', code: 'SESSION_REVOKED' });
    return;
  }
  req.user = user;
  req.authMethod = method;

  if (method === 'cookie') {
    verifyCsrfForCookieMutations(req, res, next);
    return;
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    return;
  }
  // Re-verify latest role from database
  const fresh = findUserById(req.user.id);
  if (!fresh || fresh.is_active !== 1 || fresh.role !== 'admin') {
    logSecurityEvent({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'ADMIN_ACCESS_ATTEMPT',
      targetType: 'admin_route',
      targetId: req.path,
      status: 'DENIED',
      ipAddress: getClientIp(req),
      details: 'Non-admin user attempted to access admin endpoint',
    });
    res.status(403).json({ error: 'Administrator privileges required', code: 'FORBIDDEN' });
    return;
  }
  next();
}

// Rate limiters
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many authentication attempts. Please wait 15 minutes and try again.',
    code: 'RATE_LIMITED',
  },
});

export const aiRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'AI processing rate limit reached. Please wait a moment.',
    code: 'AI_RATE_LIMITED',
  },
});

export const apiRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests.',
    code: 'API_RATE_LIMITED',
  },
});

// Input sanitization & Zod validation schemas
export function sanitizePlainText(input: string, maxLen = 200): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

const passwordPolicy = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password too long')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[0-9]/, 'Password must include a digit')
  .regex(/[^A-Za-z0-9]/, 'Password must include a symbol');

export const registerSchema = z.object({
  email: z.string().trim().email().max(180),
  displayName: z.string().trim().min(2).max(80),
  password: passwordPolicy,
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

export const claimAdminSchema = z.object({
  passcode: z.string().min(8).max(128).optional(),
});

const base64ImageRegex = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export const projectUpsertSchema = z.object({
  title: z.string().trim().min(1).max(120),
  thumbnailData: z
    .string()
    .max(2_000_000)
    .regex(base64ImageRegex, 'Invalid thumbnail image format'),
  stateJson: z.string().min(2).max(12_000_000),
  width: z.number().int().min(64).max(8192),
  height: z.number().int().min(64).max(8192),
  aspectRatio: z.enum(['original', '1:1', '3:4', '4:3', '9:16', '16:9']),
});

export const aiAnalyzeSchema = z.object({
  imageDataUrl: z.string().max(12_000_000).regex(base64ImageRegex, 'Invalid image payload'),
  goal: z.enum(['portrait_enhance', 'color_match', 'lighting_balance', 'hair_beard_detail']),
  language: z
    .enum(['ar', 'en', 'fr', 'es', 'de', 'pt', 'zh', 'hi', 'ru', 'ja'])
    .default('ar'),
});

export const aiEditSchema = z.object({
  imageDataUrl: z.string().max(12_000_000).regex(base64ImageRegex, 'Invalid image payload'),
  maskDataUrl: z
    .string()
    .max(12_000_000)
    .regex(base64ImageRegex, 'Invalid mask payload')
    .optional(),
  mode: z.enum(['face_hair_beard', 'style_transfer', 'object_remove', 'enhance_4k']),
  prompt: z.string().trim().min(2).max(1000),
  preserveFace: z.boolean().default(true),
  resolution: z.enum(['1K', '2K', '4K']).default('2K'),
  aspectRatio: z.enum(['1:1', '3:4', '4:3', '9:16', '16:9', '4:5']).default('3:4'),
});

export const aiCompositeSchema = z.object({
  subjectDataUrl: z.string().max(12_000_000).regex(base64ImageRegex, 'Invalid subject image'),
  backgroundDataUrl: z.string().max(12_000_000).regex(base64ImageRegex, 'Invalid background image'),
  instruction: z.string().trim().max(800).default(''),
  preserveFace: z.boolean().default(true),
  resolution: z.enum(['1K', '2K', '4K']).default('2K'),
  aspectRatio: z.enum(['1:1', '3:4', '4:3', '9:16', '16:9', '4:5']).default('3:4'),
});

export const aiGenerateSchema = z.object({
  prompt: z.string().trim().min(3).max(1000),
  style: z.string().trim().max(120).optional(),
  resolution: z.enum(['1K', '2K', '4K']).default('2K'),
  aspectRatio: z.enum(['1:1', '3:4', '4:3', '9:16', '16:9', '4:5']).default('3:4'),
});

export const aiBgReplaceSchema = z.object({
  subjectDataUrl: z.string().max(12_000_000).regex(base64ImageRegex, 'Invalid subject image'),
  backgroundDataUrl: z.string().max(12_000_000).regex(base64ImageRegex, 'Invalid background image'),
  instruction: z.string().trim().max(800).default(''),
  preserveFace: z.boolean().default(true),
  resolution: z.enum(['1K', '2K', '4K']).default('2K'),
  aspectRatio: z.enum(['1:1', '3:4', '4:3', '9:16', '16:9', '4:5']).default('3:4'),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(['user', 'admin']).optional(),
  isActive: z.boolean().optional(),
});
