import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import type { Request, Response, NextFunction } from 'express';
import {
  checkAccountLockout,
  claimAdminAtomically,
  clearFailedLoginAttempts,
  countAdmins,
  createProjectForOwner,
  createUser,
  deleteProjectForOwner,
  findUserByEmail,
  findUserById,
  getAdminStats,
  getProjectForOwner,
  getProjectOwnershipMeta,
  listAllUsersForAdmin,
  listProjectsForOwner,
  listRecentAuditLogs,
  logSecurityEvent,
  recordFailedLoginAttempt,
  revokeUserSessions,
  setUserActiveByAdmin,
  setUserRoleByAdmin,
  toPublicUser,
  updateProjectForOwner,
} from './server/db.ts';
import {
  adminUpdateUserSchema,
  aiAnalyzeSchema,
  aiCompositeSchema,
  aiEditSchema,
  aiGenerateSchema,
  aiBgReplaceSchema,
  aiRateLimiter,
  apiRateLimiter,
  claimAdminSchema,
  clearAuthCookie,
  getClientIp,
  hashPassword,
  loginRateLimiter,
  loginSchema,
  projectUpsertSchema,
  registerSchema,
  requireAdmin,
  requireAuth,
  sanitizePlainText,
  setAuthCookie,
  signSessionToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/security.ts';
import {
  analyzeImageWithGemini,
  compositeImageWithGemini,
  editImageWithGemini,
  generateImageWithGemini,
} from './server/ai.ts';

dotenv.config();

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

export async function createApp() {
  const app = express();

  // Disable framework fingerprint and trust reverse proxy (Cloud Run / TLS terminator)
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Force HTTPS in production behind reverse proxy
  app.use((req: Request, res: Response, next: NextFunction) => {
    const proto = req.headers['x-forwarded-proto'];
    if (IS_PROD && proto === 'http' && req.headers.host) {
      res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
      return;
    }
    next();
  });

  // Security headers with Helmet (HSTS, nosniff, Referrer-Policy, safe CSP)
  app.use(
    helmet({
      contentSecurityPolicy: IS_PROD
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'unsafe-inline'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: ["'self'", 'data:', 'blob:'],
              connectSrc: ["'self'"],
              frameAncestors: ["'self'", 'https://aistudio.google.com', 'https://*.google.com'],
            },
          }
        : false,
      frameguard: false, // Allow AI Studio iframe preview; controlled via frame-ancestors in prod
      crossOriginEmbedderPolicy: false,
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
    })
  );

  // Strict same-origin / APP_URL CORS (never wildcard * on authenticated routes)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
    const appUrl = process.env.APP_URL?.trim();

    if (origin) {
      let allowed = false;
      try {
        const originUrl = new URL(origin);
        if (host && originUrl.host === host) {
          allowed = true;
        }
        if (appUrl && appUrl !== 'MY_APP_URL') {
          const appOrigin = new URL(appUrl).origin;
          if (origin === appOrigin) allowed = true;
        }
      } catch {
        allowed = false;
      }

      if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Requested-With'
        );
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '16mb' }));
  app.use('/api', apiRateLimiter);

  // Public posture metadata (never leaks secrets or keys)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, mode: IS_PROD ? 'production' : 'development' });
  });

  app.get('/api/security/posture', (_req: Request, res: Response) => {
    const adminsCount = countAdmins();
    const envPasscodeConfigured = Boolean(process.env.ADMIN_SETUP_PASSCODE?.trim());
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY?.trim() !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      httpsEnforced: IS_PROD,
      debugModeDisabled: IS_PROD,
      geminiKeyConfiguredOnServer: geminiConfigured,
      hasAdminClaimed: adminsCount > 0,
      adminPasscodeConfigured: envPasscodeConfigured,
      controls: {
        authJwtRevocable: true,
        apiKeyServerOnly: true,
        secureHttpOnlyCookies: true,
        bcryptCost12: true,
        ownerOnlyRls: true,
        zodInputValidation: true,
        parameterizedSqlite: true,
        loginRateLimitAndLockout: true,
        adminDbRoleCheck: true,
      },
    });
  });

  // Authentication Routes
  app.post('/api/auth/register', loginRateLimiter, async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid registration input',
        details: IS_PROD ? undefined : parsed.error.issues[0]?.message,
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const displayName = sanitizePlainText(parsed.data.displayName, 80);
    const existing = findUserByEmail(email);
    if (existing) {
      logSecurityEvent({
        actorEmail: email,
        action: 'USER_REGISTER',
        status: 'DENIED',
        ipAddress: getClientIp(req),
        details: 'Duplicate email registration blocked',
      });
      res.status(409).json({ error: 'An account with this email already exists', code: 'EMAIL_EXISTS' });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    // Always assign least-privilege 'user' role on public registration
    const user = createUser({
      id: crypto.randomUUID(),
      email,
      displayName: displayName || 'Photographer',
      passwordHash,
      role: 'user',
    });

    const token = signSessionToken(user);
    setAuthCookie(res, token);

    logSecurityEvent({
      actorId: user.id,
      actorEmail: user.email,
      action: 'USER_REGISTER',
      targetType: 'user',
      targetId: user.id,
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
    });

    res.status(201).json({ user: toPublicUser(user), token });
  });

  app.post('/api/auth/login', loginRateLimiter, async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login credentials format', code: 'VALIDATION_ERROR' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const ip = getClientIp(req);
    const lockKey = `${email}|${ip}`;
    const lockout = checkAccountLockout(lockKey);
    if (lockout.locked) {
      logSecurityEvent({
        actorEmail: email,
        action: 'USER_LOGIN',
        status: 'DENIED',
        ipAddress: ip,
        details: `Account temporarily locked for ${lockout.retryAfterSec}s`,
      });
      res.status(429).json({
        error: 'Too many failed login attempts. Account temporarily locked.',
        retryAfterSec: lockout.retryAfterSec,
        code: 'ACCOUNT_LOCKED',
      });
      return;
    }

    const user = findUserByEmail(email);
    const valid = user ? await verifyPassword(parsed.data.password, user.password_hash) : false;

    if (!user || !valid || user.is_active !== 1) {
      const result = recordFailedLoginAttempt(lockKey);
      logSecurityEvent({
        actorId: user?.id ?? null,
        actorEmail: email,
        action: 'USER_LOGIN',
        status: 'DENIED',
        ipAddress: ip,
        details: result.locked ? 'Triggered 15-min lockout' : 'Invalid password or disabled user',
      });
      res.status(401).json({
        error: 'Invalid email or password',
        code: 'INVALID_CREDENTIALS',
      });
      return;
    }

    clearFailedLoginAttempts(lockKey);
    const token = signSessionToken(user);
    setAuthCookie(res, token);

    logSecurityEvent({
      actorId: user.id,
      actorEmail: user.email,
      action: 'USER_LOGIN',
      status: 'SUCCESS',
      ipAddress: ip,
    });

    res.json({ user: toPublicUser(user), token });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    clearAuthCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/auth/logout-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    revokeUserSessions(req.user.id);
    clearAuthCookie(res);
    logSecurityEvent({
      actorId: req.user.id,
      actorEmail: req.user.email,
      action: 'SESSION_REVOKE_ALL',
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.json({ user: toPublicUser(req.user) });
  });

  // First-run atomic admin claim OR server passcode verification
  app.post(
    '/api/auth/claim-admin',
    loginRateLimiter,
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const parsed = claimAdminSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid request body', code: 'VALIDATION_ERROR' });
        return;
      }

      const envPasscode = process.env.ADMIN_SETUP_PASSCODE?.trim();
      if (envPasscode) {
        const provided = parsed.data.passcode ?? '';
        const providedBuf = Buffer.from(provided);
        const envBuf = Buffer.from(envPasscode);
        const match =
          providedBuf.length === envBuf.length && crypto.timingSafeEqual(providedBuf, envBuf);
        if (!match) {
          logSecurityEvent({
            actorId: req.user.id,
            actorEmail: req.user.email,
            action: 'ADMIN_CLAIM_PASSCODE',
            status: 'DENIED',
            ipAddress: getClientIp(req),
          });
          res.status(403).json({ error: 'Invalid admin setup passcode', code: 'INVALID_PASSCODE' });
          return;
        }
        setUserRoleByAdmin(req.user.id, 'admin');
        const updated = findUserById(req.user.id)!;
        const token = signSessionToken(updated);
        setAuthCookie(res, token);
        logSecurityEvent({
          actorId: updated.id,
          actorEmail: updated.email,
          action: 'ADMIN_CLAIM_PASSCODE',
          status: 'SUCCESS',
          ipAddress: getClientIp(req),
        });
        res.json({ user: toPublicUser(updated), token });
        return;
      }

      const claimed = claimAdminAtomically(req.user.id);
      if (!claimed) {
        res.status(409).json({
          error: 'An administrator is already configured for this studio.',
          code: 'ADMIN_ALREADY_CLAIMED',
        });
        return;
      }
      const updated = findUserById(req.user.id)!;
      const token = signSessionToken(updated);
      setAuthCookie(res, token);
      logSecurityEvent({
        actorId: updated.id,
        actorEmail: updated.email,
        action: 'ADMIN_FIRST_RUN_CLAIM',
        status: 'SUCCESS',
        ipAddress: getClientIp(req),
      });
      res.json({ user: toPublicUser(updated), token });
    }
  );

  // Owner-Only Projects CRUD (Row-Level Security via owner_id = req.user.id)
  app.get('/api/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const items = listProjectsForOwner(req.user!.id);
    res.json({ projects: items });
  });

  app.get('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const projectId = String(req.params.id ?? '').slice(0, 64);
    const meta = getProjectOwnershipMeta(projectId);
    if (!meta) {
      res.status(404).json({ error: 'Project not found', code: 'NOT_FOUND' });
      return;
    }
    if (meta.owner_id !== req.user!.id) {
      logSecurityEvent({
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PROJECT_READ_CROSS_OWNER',
        targetType: 'project',
        targetId: projectId,
        status: 'DENIED',
        ipAddress: getClientIp(req),
      });
      res.status(403).json({ error: 'Access denied: owner-only record', code: 'FORBIDDEN_OWNER' });
      return;
    }
    const project = getProjectForOwner(projectId, req.user!.id);
    res.json({ project });
  });

  app.post('/api/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = projectUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project payload', code: 'VALIDATION_ERROR' });
      return;
    }
    const project = createProjectForOwner({
      id: crypto.randomUUID(),
      ownerId: req.user!.id,
      title: sanitizePlainText(parsed.data.title, 120) || 'Untitled Edit',
      thumbnailData: parsed.data.thumbnailData,
      stateJson: parsed.data.stateJson,
      width: parsed.data.width,
      height: parsed.data.height,
      aspectRatio: parsed.data.aspectRatio,
    });
    logSecurityEvent({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'PROJECT_CREATE',
      targetType: 'project',
      targetId: project.id,
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
    });
    res.status(201).json({ project });
  });

  app.patch('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const projectId = String(req.params.id ?? '').slice(0, 64);
    const parsed = projectUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project payload', code: 'VALIDATION_ERROR' });
      return;
    }
    const meta = getProjectOwnershipMeta(projectId);
    if (!meta) {
      res.status(404).json({ error: 'Project not found', code: 'NOT_FOUND' });
      return;
    }
    if (meta.owner_id !== req.user!.id) {
      logSecurityEvent({
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PROJECT_UPDATE_CROSS_OWNER',
        targetType: 'project',
        targetId: projectId,
        status: 'DENIED',
        ipAddress: getClientIp(req),
      });
      res.status(403).json({ error: 'Access denied: owner-only record', code: 'FORBIDDEN_OWNER' });
      return;
    }
    const updated = updateProjectForOwner({
      id: projectId,
      ownerId: req.user!.id,
      title: sanitizePlainText(parsed.data.title, 120) || 'Untitled Edit',
      thumbnailData: parsed.data.thumbnailData,
      stateJson: parsed.data.stateJson,
      width: parsed.data.width,
      height: parsed.data.height,
      aspectRatio: parsed.data.aspectRatio,
    });
    res.json({ project: updated });
  });

  app.delete('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const projectId = String(req.params.id ?? '').slice(0, 64);
    const meta = getProjectOwnershipMeta(projectId);
    if (!meta) {
      res.status(404).json({ error: 'Project not found', code: 'NOT_FOUND' });
      return;
    }
    if (meta.owner_id !== req.user!.id) {
      logSecurityEvent({
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PROJECT_DELETE_CROSS_OWNER',
        targetType: 'project',
        targetId: projectId,
        status: 'DENIED',
        ipAddress: getClientIp(req),
      });
      res.status(403).json({ error: 'Access denied: owner-only record', code: 'FORBIDDEN_OWNER' });
      return;
    }
    deleteProjectForOwner(projectId, req.user!.id);
    logSecurityEvent({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'PROJECT_DELETE',
      targetType: 'project',
      targetId: projectId,
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
    });
    res.json({ ok: true });
  });

  // Server-Side Proxied Gemini AI Routes
  function handleAiError(err: unknown, res: Response): void {
    const e = err as { status?: number; statusCode?: number; code?: string; message?: string };
    const status = e?.statusCode || e?.status || 500;
    const msg = e?.message || 'AI request failed';
    const isQuotaOrPaid =
      status === 403 ||
      status === 429 ||
      /RESOURCE_EXHAUSTED|PERMISSION_DENIED|billing|paid|quota/i.test(msg);

    if (e?.code === 'AI_KEY_MISSING') {
      res.status(503).json({
        error: 'Server Gemini API key is not configured in Settings > Secrets.',
        code: 'AI_KEY_MISSING',
        needsPaidKey: false,
      });
      return;
    }

    if (isQuotaOrPaid) {
      res.status(402).json({
        error:
          'This advanced image model requires a billing-enabled Gemini API key in Settings > Secrets.',
        code: 'PAID_KEY_REQUIRED',
        needsPaidKey: true,
      });
      return;
    }

    res.status(502).json({
      error: IS_PROD ? 'AI processing failed. Please try again.' : msg,
      code: 'AI_UPSTREAM_ERROR',
    });
  }

  app.post('/api/ai/analyze', aiRateLimiter, async (req: Request, res: Response) => {
    const parsed = aiAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid image analysis payload', code: 'VALIDATION_ERROR' });
      return;
    }
    try {
      const result = await analyzeImageWithGemini(parsed.data);
      res.json({ analysis: result });
    } catch (err) {
      handleAiError(err, res);
    }
  });

  app.post('/api/ai/edit', aiRateLimiter, async (req: Request, res: Response) => {
    const parsed = aiEditSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI edit payload', code: 'VALIDATION_ERROR' });
      return;
    }
    try {
      const result = await editImageWithGemini({
        ...parsed.data,
        prompt: sanitizePlainText(parsed.data.prompt, 1000),
      });
      res.json(result);
    } catch (err) {
      handleAiError(err, res);
    }
  });

  app.post('/api/ai/composite', aiRateLimiter, async (req: Request, res: Response) => {
    const parsed = aiCompositeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI composite payload', code: 'VALIDATION_ERROR' });
      return;
    }
    try {
      const result = await compositeImageWithGemini({
        ...parsed.data,
        instruction: sanitizePlainText(parsed.data.instruction, 800),
      });
      res.json(result);
    } catch (err) {
      handleAiError(err, res);
    }
  });

  app.post('/api/ai/generate', aiRateLimiter, async (req: Request, res: Response) => {
    const parsed = aiGenerateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid image generation prompt', code: 'VALIDATION_ERROR' });
      return;
    }
    try {
      const result = await generateImageWithGemini({
        ...parsed.data,
        prompt: sanitizePlainText(parsed.data.prompt, 1000),
        style: parsed.data.style ? sanitizePlainText(parsed.data.style, 120) : undefined,
      });
      res.json(result);
    } catch (err) {
      handleAiError(err, res);
    }
  });

  app.post('/api/ai/bg-replace', aiRateLimiter, async (req: Request, res: Response) => {
    const parsed = aiBgReplaceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid background replacement payload', code: 'VALIDATION_ERROR' });
      return;
    }
    try {
      const result = await compositeImageWithGemini({
        subjectDataUrl: parsed.data.subjectDataUrl,
        backgroundDataUrl: parsed.data.backgroundDataUrl,
        instruction:
          'Replace the background entirely with the provided background image. Cut the subject out cleanly with accurate edge segmentation and match the lighting, shadows, and ambient color of the new scene. ' +
          parsed.data.instruction,
        preserveFace: parsed.data.preserveFace,
        resolution: parsed.data.resolution,
        aspectRatio: parsed.data.aspectRatio,
      });
      res.json(result);
    } catch (err) {
      handleAiError(err, res);
    }
  });

  // Strict Admin Routes (Authenticated + DB-verified admin role)
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireAdmin,
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({
        stats: getAdminStats(),
        users: listAllUsersForAdmin(),
        auditLogs: listRecentAuditLogs(),
      });
    }
  );

  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const targetId = String(req.params.id ?? '').slice(0, 64);
      const parsed = adminUpdateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid admin update payload', code: 'VALIDATION_ERROR' });
        return;
      }
      const target = findUserById(targetId);
      if (!target) {
        res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });
        return;
      }
      if (target.id === req.user!.id && parsed.data.role === 'user') {
        res.status(400).json({ error: 'Cannot demote yourself', code: 'SELF_DEMOTE_BLOCKED' });
        return;
      }
      if (parsed.data.role) {
        setUserRoleByAdmin(target.id, parsed.data.role);
      }
      if (typeof parsed.data.isActive === 'boolean') {
        if (target.id === req.user!.id && !parsed.data.isActive) {
          res.status(400).json({ error: 'Cannot disable your own admin account' });
          return;
        }
        setUserActiveByAdmin(target.id, parsed.data.isActive);
      }
      logSecurityEvent({
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ADMIN_USER_UPDATE',
        targetType: 'user',
        targetId: target.id,
        status: 'SUCCESS',
        ipAddress: getClientIp(req),
        details: JSON.stringify(parsed.data),
      });
      const updated = findUserById(target.id)!;
      res.json({ user: toPublicUser(updated) });
    }
  );

  // Unknown API routes return clean JSON 404
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  // Frontend serving: Vite dev middleware in dev, static dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(503).send('Application build not found.');
      }
    });
  }

  // Global error handler — strictly hides stack traces & internal details in production
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (!IS_PROD) {
      console.error('[Server Error]', err);
    }
    res.status(500).json({
      error: IS_PROD ? 'Internal server error' : err.message,
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}

const isMainModule =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isMainModule) {
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Noor Studio server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'prod' : 'dev'})`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
