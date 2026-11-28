# Security Summary

**Reviewed Files**: 6 (`server.ts`, `server/db.ts`, `server/security.ts`, `server/ai.ts`, `src/utils/api.ts`, `src/components/AccountView.tsx`)
**Issues Resolved**: 0

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Sessions | `server/security.ts` | Uses signed JWTs (`HS256`) paired with database-tracked `session_version` revocation and strict `requireAuth` checks on every protected route. |
| API Key Protection | `server/ai.ts` | Loads `GEMINI_API_KEY` exclusively from server-side `process.env` and proxies all Gemini AI requests through `/api/ai/*` without exposing keys in client bundles. |
| HTTPS & Secure Cookies | `server.ts`, `server/security.ts` | Trusts proxy headers, redirects HTTP to HTTPS (`301`) in production, enables Helmet HSTS headers, and issues `HttpOnly; Secure; SameSite=None; Partitioned` cookies with CSRF origin checks. |
| Password Hashing | `server/security.ts` | Hashes all user passwords with `bcryptjs` (cost factor 12 and automatic per-user salt) and enforces complexity rules via Zod. |
| Database Access Control (Owner-Only) | `server/db.ts`, `server.ts` | Enforces owner-only filtering (`WHERE id = ? AND owner_id = ?`) on every project read, update, and delete operation using the verified session user ID. |
| Server-Side Input Validation | `server/security.ts` | Validates and sanitizes every authentication, project, admin, and AI request payload on the server using strict Zod schemas and control-character/tag stripping. |
| Parameterized Queries | `server/db.ts` | Executes all database operations using `node:sqlite` prepared statements with bound parameters, preventing SQL injection. |
| Rate Limiting & Lockout | `server/security.ts`, `server/db.ts` | Applies `express-rate-limit` on `/api/auth/*`, `/api/ai/*`, and `/api/*`, alongside a 15-minute account lockout after 5 consecutive failed logins. |
| Admin Route Protection | `server/security.ts`, `server.ts` | Protects all `/api/admin/*` endpoints with `requireAuth` + `requireAdmin`, re-verifying `role === 'admin'` and `is_active === 1` from SQLite on every request, with a first-run claim / `ADMIN_SETUP_PASSCODE` flow. |
| Production Debug Hardening | `server.ts` | Disables `x-powered-by`, omits Zod validation details and stack traces in `NODE_ENV=production`, and returns clean generic error payloads. |
| Dependency Security | `package.json` | Updated `@google/genai`, `bcryptjs`, `zod`, `helmet`, `express-rate-limit`, `jsonwebtoken`, and `cookie-parser`; `bun audit` verified 0 known vulnerabilities across 280 packages. |
