import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.resolve(DATA_DIR, 'noor_studio.db');
if (!DB_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database path resolution');
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    is_active INTEGER NOT NULL DEFAULT 1,
    session_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    thumbnail_data TEXT NOT NULL,
    state_json TEXT NOT NULL,
    width INTEGER NOT NULL DEFAULT 1080,
    height INTEGER NOT NULL DEFAULT 1440,
    aspect_ratio TEXT NOT NULL DEFAULT '3:4',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_projects_owner_updated
    ON projects (owner_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS login_attempts (
    key TEXT PRIMARY KEY,
    failed_count INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0,
    last_attempt_at INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id TEXT,
    actor_email TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    status TEXT NOT NULL,
    ip_address TEXT,
    details TEXT,
    created_at TEXT NOT NULL
  );
`);

export interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: 'user' | 'admin';
  is_active: number;
  session_version: number;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  createdAt: string;
}

export interface ProjectRow {
  id: string;
  owner_id: string;
  title: string;
  thumbnail_data: string;
  state_json: string;
  width: number;
  height: number;
  aspect_ratio: string;
  created_at: string;
  updated_at: string;
}

export interface AuditLogRow {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  status: string;
  ip_address: string | null;
  details: string | null;
  created_at: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
  };
}

// Parameterized user queries
const stmtGetUserByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
const stmtGetUserById = db.prepare('SELECT * FROM users WHERE id = ?');
const stmtCountAdmins = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
const stmtInsertUser = db.prepare(`
  INSERT INTO users (id, email, display_name, password_hash, role, is_active, session_version, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)
`);
const stmtBumpSessionVersion = db.prepare(
  'UPDATE users SET session_version = session_version + 1, updated_at = ? WHERE id = ?'
);
const stmtPromoteUserToAdmin = db.prepare(
  "UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?"
);
const stmtUpdateUserRole = db.prepare(
  'UPDATE users SET role = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?'
);
const stmtUpdateUserActive = db.prepare(
  'UPDATE users SET is_active = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?'
);
const stmtListAllUsers = db.prepare(
  'SELECT id, email, display_name, role, is_active, session_version, created_at, updated_at FROM users ORDER BY created_at DESC LIMIT 200'
);

export function findUserByEmail(email: string): UserRow | undefined {
  return stmtGetUserByEmail.get(email.toLowerCase()) as unknown as UserRow | undefined;
}

export function findUserById(id: string): UserRow | undefined {
  return stmtGetUserById.get(id) as unknown as UserRow | undefined;
}

export function countAdmins(): number {
  const row = stmtCountAdmins.get() as unknown as { count: number };
  return Number(row?.count ?? 0);
}

export function createUser(params: {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  role: 'user' | 'admin';
}): UserRow {
  const now = new Date().toISOString();
  stmtInsertUser.run(
    params.id,
    params.email.toLowerCase(),
    params.displayName,
    params.passwordHash,
    params.role,
    now,
    now
  );
  return findUserById(params.id)!;
}

export function revokeUserSessions(userId: string): void {
  stmtBumpSessionVersion.run(new Date().toISOString(), userId);
}

export function claimAdminAtomically(userId: string): boolean {
  db.exec('BEGIN IMMEDIATE');
  try {
    const admins = countAdmins();
    if (admins > 0) {
      db.exec('ROLLBACK');
      return false;
    }
    stmtPromoteUserToAdmin.run(new Date().toISOString(), userId);
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function setUserRoleByAdmin(targetUserId: string, role: 'user' | 'admin'): void {
  stmtUpdateUserRole.run(role, new Date().toISOString(), targetUserId);
}

export function setUserActiveByAdmin(targetUserId: string, isActive: boolean): void {
  stmtUpdateUserActive.run(isActive ? 1 : 0, new Date().toISOString(), targetUserId);
}

export function listAllUsersForAdmin(): Omit<UserRow, 'password_hash'>[] {
  return stmtListAllUsers.all() as unknown as Omit<UserRow, 'password_hash'>[];
}

// Parameterized owner-only RLS project queries
const stmtListOwnerProjects = db.prepare(`
  SELECT id, owner_id, title, thumbnail_data, width, height, aspect_ratio, created_at, updated_at
  FROM projects
  WHERE owner_id = ?
  ORDER BY updated_at DESC
  LIMIT 50
`);
const stmtGetOwnerProject = db.prepare(`
  SELECT * FROM projects WHERE id = ? AND owner_id = ?
`);
const stmtCheckProjectExists = db.prepare(`
  SELECT id, owner_id FROM projects WHERE id = ?
`);
const stmtInsertProject = db.prepare(`
  INSERT INTO projects (id, owner_id, title, thumbnail_data, state_json, width, height, aspect_ratio, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const stmtUpdateOwnerProject = db.prepare(`
  UPDATE projects
  SET title = ?, thumbnail_data = ?, state_json = ?, width = ?, height = ?, aspect_ratio = ?, updated_at = ?
  WHERE id = ? AND owner_id = ?
`);
const stmtDeleteOwnerProject = db.prepare(`
  DELETE FROM projects WHERE id = ? AND owner_id = ?
`);

export function listProjectsForOwner(ownerId: string): Omit<ProjectRow, 'state_json'>[] {
  return stmtListOwnerProjects.all(ownerId) as unknown as Omit<ProjectRow, 'state_json'>[];
}

export function getProjectForOwner(projectId: string, ownerId: string): ProjectRow | undefined {
  return stmtGetOwnerProject.get(projectId, ownerId) as unknown as ProjectRow | undefined;
}

export function getProjectOwnershipMeta(projectId: string): { id: string; owner_id: string } | undefined {
  return stmtCheckProjectExists.get(projectId) as unknown as { id: string; owner_id: string } | undefined;
}

export function createProjectForOwner(params: {
  id: string;
  ownerId: string;
  title: string;
  thumbnailData: string;
  stateJson: string;
  width: number;
  height: number;
  aspectRatio: string;
}): ProjectRow {
  const now = new Date().toISOString();
  stmtInsertProject.run(
    params.id,
    params.ownerId,
    params.title,
    params.thumbnailData,
    params.stateJson,
    params.width,
    params.height,
    params.aspectRatio,
    now,
    now
  );
  return getProjectForOwner(params.id, params.ownerId)!;
}

export function updateProjectForOwner(params: {
  id: string;
  ownerId: string;
  title: string;
  thumbnailData: string;
  stateJson: string;
  width: number;
  height: number;
  aspectRatio: string;
}): ProjectRow | undefined {
  const result = stmtUpdateOwnerProject.run(
    params.title,
    params.thumbnailData,
    params.stateJson,
    params.width,
    params.height,
    params.aspectRatio,
    new Date().toISOString(),
    params.id,
    params.ownerId
  );
  if (Number(result.changes) === 0) return undefined;
  return getProjectForOwner(params.id, params.ownerId);
}

export function deleteProjectForOwner(projectId: string, ownerId: string): boolean {
  const result = stmtDeleteOwnerProject.run(projectId, ownerId);
  return Number(result.changes) > 0;
}

// Login brute-force lockout tracking (parameterized)
const stmtGetLoginAttempt = db.prepare('SELECT * FROM login_attempts WHERE key = ?');
const stmtUpsertLoginAttempt = db.prepare(`
  INSERT INTO login_attempts (key, failed_count, locked_until, last_attempt_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET
    failed_count = excluded.failed_count,
    locked_until = excluded.locked_until,
    last_attempt_at = excluded.last_attempt_at
`);
const stmtDeleteLoginAttempt = db.prepare('DELETE FROM login_attempts WHERE key = ?');

export function checkAccountLockout(key: string): { locked: boolean; retryAfterSec: number } {
  const row = stmtGetLoginAttempt.get(key) as unknown as
    | { failed_count: number; locked_until: number }
    | undefined;
  if (!row) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (row.locked_until > now) {
    return { locked: true, retryAfterSec: Math.ceil((row.locked_until - now) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordFailedLoginAttempt(key: string): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const row = stmtGetLoginAttempt.get(key) as unknown as
    | { failed_count: number; locked_until: number; last_attempt_at: number }
    | undefined;
  const resetWindowMs = 15 * 60 * 1000;
  const baseCount = row && now - row.last_attempt_at < resetWindowMs ? row.failed_count : 0;
  const nextCount = baseCount + 1;
  // Lock for 15 minutes after 5 consecutive failures
  const lockedUntil = nextCount >= 5 ? now + 15 * 60 * 1000 : 0;
  stmtUpsertLoginAttempt.run(key, nextCount, lockedUntil, now);
  if (lockedUntil > now) {
    return { locked: true, retryAfterSec: 900 };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function clearFailedLoginAttempts(key: string): void {
  stmtDeleteLoginAttempt.run(key);
}

// Audit Logs (parameterized)
const stmtInsertAuditLog = db.prepare(`
  INSERT INTO audit_logs (actor_id, actor_email, action, target_type, target_id, status, ip_address, details, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const stmtListAuditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100');
const stmtCountTotalProjects = db.prepare('SELECT COUNT(*) as count FROM projects');
const stmtCountTotalUsers = db.prepare('SELECT COUNT(*) as count FROM users');

export function logSecurityEvent(params: {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  status: 'SUCCESS' | 'DENIED' | 'ERROR';
  ipAddress?: string | null;
  details?: string | null;
}): void {
  stmtInsertAuditLog.run(
    params.actorId ?? null,
    params.actorEmail ?? null,
    params.action,
    params.targetType ?? null,
    params.targetId ?? null,
    params.status,
    params.ipAddress ?? null,
    params.details ? params.details.slice(0, 400) : null,
    new Date().toISOString()
  );
}

export function listRecentAuditLogs(): AuditLogRow[] {
  return stmtListAuditLogs.all() as unknown as AuditLogRow[];
}

export function getAdminStats(): { usersCount: number; adminsCount: number; projectsCount: number } {
  const usersCount = Number((stmtCountTotalUsers.get() as unknown as { count: number })?.count ?? 0);
  const adminsCount = countAdmins();
  const projectsCount = Number((stmtCountTotalProjects.get() as unknown as { count: number })?.count ?? 0);
  return { usersCount, adminsCount, projectsCount };
}
