import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  AuthStatusResponse,
  CreateUserInput,
  FirstRunSetupInput,
  FirstRunSetupResponse,
  LoginInput,
  PublicUser,
  UserRole,
} from '../../shared/schemas/auth';
import { runInTransaction } from '../db/database';
import { logAuditEvent } from './auditLogger';
import {
  generateMasterKey,
  generateRecoveryKey,
  protectKeyForCurrentUser,
  unprotectKeyForCurrentUser,
  wrapMasterKeyWithRecoveryKey,
} from './cryptoService';

interface UserRow {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  password_hash: string;
  is_active: number;
  failed_attempts: number;
  locked_until: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SessionRecord {
  token: string;
  userId: number;
  username: string;
  role: UserRole;
  locked: boolean;
  createdAtMs: number;
  lastActivityMs: number;
}

export class AuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

const ARGON_MEMORY = 32768;
const ARGON_PASSES = 3;
const ARGON_PARALLELISM = 1;
const ARGON_TAG_LEN = 32;
const DEFAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

export function hashPasswordArgon2id(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.argon2Sync('argon2id', {
    message: password,
    nonce: salt,
    parallelism: ARGON_PARALLELISM,
    passes: ARGON_PASSES,
    memory: ARGON_MEMORY,
    tagLength: ARGON_TAG_LEN,
  });
  return `argon2id$m=${ARGON_MEMORY},t=${ARGON_PASSES},p=${ARGON_PARALLELISM}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPasswordArgon2id(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'argon2id') {
    return false;
  }
  const salt = Buffer.from(parts[2], 'base64');
  const expected = Buffer.from(parts[3], 'base64');
  const derived = crypto.argon2Sync('argon2id', {
    message: password,
    nonce: salt,
    parallelism: ARGON_PARALLELISM,
    passes: ARGON_PASSES,
    memory: ARGON_MEMORY,
    tagLength: expected.length,
  });
  return (
    derived.length === expected.length &&
    crypto.timingSafeEqual(derived, expected)
  );
}

function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    isActive: row.is_active === 1,
    lastLoginAt: row.last_login_at,
  };
}

export class AuthService {
  private readonly db: DatabaseSync;
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly idleTimeoutMs: number;
  private readonly allowTestKeyFallback: boolean;
  private cachedMasterKey: Buffer | null = null;

  constructor(
    db: DatabaseSync,
    options?: { idleTimeoutMs?: number; allowTestKeyFallback?: boolean }
  ) {
    this.db = db;
    this.idleTimeoutMs = options?.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
    this.allowTestKeyFallback = options?.allowTestKeyFallback ?? false;
  }

  setDb(newDb: DatabaseSync): void {
    (this as unknown as { db: DatabaseSync }).db = newDb;
  }

  isInitialized(): boolean {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as {
      cnt: number;
    };
    return row.cnt > 0;
  }

  demoQuickLogin(): {
    user: PublicUser;
    sessionToken: string;
    recoveryKey: string | null;
    demoPasswordHint: string;
  } {
    const demoUsername = 'demo_admin';
    const demoPassword = 'DemoUser#2026';

    if (!this.isInitialized()) {
      const setup = this.firstRunSetup({
        username: demoUsername,
        fullName: 'Demo Office Admin',
        password: demoPassword,
      });
      logAuditEvent(this.db, {
        userId: setup.result.user.id,
        username: setup.result.user.username,
        action: 'DEMO_QUICK_LOGIN',
        entityType: 'auth',
        entityId: setup.result.user.id,
      });
      return {
        user: setup.result.user,
        sessionToken: setup.sessionToken,
        recoveryKey: setup.result.recoveryKey,
        demoPasswordHint: demoPassword,
      };
    }

    let row = this.db
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(demoUsername) as unknown as UserRow | undefined;

    if (!row) {
      const now = new Date().toISOString();
      const passwordHash = hashPasswordArgon2id(demoPassword);
      const res = this.db
        .prepare(
          `INSERT INTO users (username, full_name, role, password_hash, is_active, failed_attempts, last_login_at, created_at, updated_at)
           VALUES (?, 'Demo Office Admin', 'admin', ?, 1, 0, ?, ?, ?)`
        )
        .run(demoUsername, passwordHash, now, now, now);
      const newId = Number(res.lastInsertRowid);
      row = this.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(newId) as unknown as UserRow;
    } else {
      const now = new Date().toISOString();
      this.db
        .prepare(
          'UPDATE users SET failed_attempts = 0, locked_until = NULL, is_active = 1, last_login_at = ?, updated_at = ? WHERE id = ?'
        )
        .run(now, now, row.id);
      row = this.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(row.id) as unknown as UserRow;
    }

    logAuditEvent(this.db, {
      userId: row.id,
      username: row.username,
      action: 'DEMO_QUICK_LOGIN',
      entityType: 'auth',
      entityId: row.id,
    });

    const session = this.createSession(row);
    return {
      user: toPublicUser(row),
      sessionToken: session.token,
      recoveryKey: null,
      demoPasswordHint: demoPassword,
    };
  }

  getMasterKey(): Buffer {
    if (this.cachedMasterKey) {
      return this.cachedMasterKey;
    }
    const row = this.db
      .prepare('SELECT value FROM application_settings WHERE key = ?')
      .get('master_key_protected') as { value: string } | undefined;
    if (!row) {
      throw new AuthError('Application encryption key is not initialized', 500);
    }
    this.cachedMasterKey = unprotectKeyForCurrentUser(row.value);
    return this.cachedMasterKey;
  }

  firstRunSetup(input: FirstRunSetupInput): {
    result: FirstRunSetupResponse;
    sessionToken: string;
  } {
    if (this.isInitialized()) {
      throw new AuthError('Initial setup has already been completed', 409);
    }

    const now = new Date().toISOString();
    const passwordHash = hashPasswordArgon2id(input.password);
    const masterKey = generateMasterKey();
    const recoveryKey = generateRecoveryKey();
    const protectedMaster = protectKeyForCurrentUser(
      masterKey,
      this.allowTestKeyFallback
    );
    const recoveryWrapped = wrapMasterKeyWithRecoveryKey(masterKey, recoveryKey);

    let createdUserId = 0;
    runInTransaction(this.db, () => {
      const insertUser = this.db
        .prepare(
          `INSERT INTO users (username, full_name, role, password_hash, is_active, failed_attempts, last_login_at, created_at, updated_at)
           VALUES (?, ?, 'admin', ?, 1, 0, ?, ?, ?)`
        )
        .run(input.username, input.fullName, passwordHash, now, now, now);
      createdUserId = Number(insertUser.lastInsertRowid);

      const upsertSetting = this.db.prepare(
        `INSERT INTO application_settings (key, value, updated_at, updated_by)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
      );
      upsertSetting.run('master_key_protected', protectedMaster, now, createdUserId);
      upsertSetting.run('master_key_recovery_wrapped', recoveryWrapped, now, createdUserId);
      upsertSetting.run('office_name', 'Rajasthan Property Registration Office (Demo)', now, createdUserId);
      upsertSetting.run('default_paper_size', 'A4', now, createdUserId);

      logAuditEvent(this.db, {
        userId: createdUserId,
        username: input.username,
        action: 'FIRST_RUN_SETUP',
        entityType: 'user',
        entityId: createdUserId,
        details: { role: 'admin', recoveryKeyGenerated: true },
      });
    });

    this.cachedMasterKey = masterKey;
    const userRow = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(createdUserId) as unknown as UserRow;
    const session = this.createSession(userRow);

    return {
      result: {
        user: toPublicUser(userRow),
        recoveryKey,
      },
      sessionToken: session.token,
    };
  }

  login(input: LoginInput): { user: PublicUser; sessionToken: string } {
    if (!this.isInitialized()) {
      throw new AuthError('Application needs first-time setup', 400);
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(input.username) as unknown as UserRow | undefined;

    if (!row || row.is_active !== 1) {
      logAuditEvent(this.db, {
        username: input.username,
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        details: { reason: 'invalid_credentials_or_inactive' },
      });
      throw new AuthError('Invalid username or password', 401);
    }

    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      const remainingSec = Math.ceil(
        (new Date(row.locked_until).getTime() - Date.now()) / 1000
      );
      throw new AuthError(
        `Too many failed attempts. Try again in ${remainingSec} seconds.`,
        423
      );
    }

    const valid = verifyPasswordArgon2id(input.password, row.password_hash);
    if (!valid) {
      const nextAttempts = row.failed_attempts + 1;
      let lockedUntil: string | null = null;
      if (nextAttempts >= 10) {
        lockedUntil = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      } else if (nextAttempts >= 5) {
        lockedUntil = new Date(Date.now() + 60 * 1000).toISOString();
      }

      this.db
        .prepare(
          'UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?'
        )
        .run(nextAttempts, lockedUntil, new Date().toISOString(), row.id);

      logAuditEvent(this.db, {
        userId: row.id,
        username: row.username,
        action: 'LOGIN_FAILED',
        entityType: 'user',
        entityId: row.id,
        details: { failedAttempts: nextAttempts, lockedUntil },
      });

      throw new AuthError(
        lockedUntil
          ? 'Account temporarily locked after repeated failed attempts.'
          : 'Invalid username or password',
        lockedUntil ? 423 : 401
      );
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?'
      )
      .run(now, now, row.id);

    logAuditEvent(this.db, {
      userId: row.id,
      username: row.username,
      action: 'LOGIN_SUCCESS',
      entityType: 'user',
      entityId: row.id,
    });

    const refreshed = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(row.id) as unknown as UserRow;
    const session = this.createSession(refreshed);
    return { user: toPublicUser(refreshed), sessionToken: session.token };
  }

  getSession(token: string | null): SessionRecord | null {
    if (!token) return null;
    const session = this.sessions.get(token);
    if (!session) return null;

    const now = Date.now();
    if (now - session.lastActivityMs > this.idleTimeoutMs && !session.locked) {
      session.locked = true;
      logAuditEvent(this.db, {
        userId: session.userId,
        username: session.username,
        action: 'SESSION_IDLE_LOCKED',
        entityType: 'auth',
        entityId: session.userId,
      });
    }
    return session;
  }

  touchSession(token: string): void {
    const session = this.sessions.get(token);
    if (session && !session.locked) {
      session.lastActivityMs = Date.now();
    }
  }

  lockSession(token: string): void {
    const session = this.sessions.get(token);
    if (!session) return;
    session.locked = true;
    logAuditEvent(this.db, {
      userId: session.userId,
      username: session.username,
      action: 'SESSION_LOCKED',
      entityType: 'auth',
      entityId: session.userId,
    });
  }

  unlockSession(token: string, password: string): PublicUser {
    const session = this.sessions.get(token);
    if (!session) {
      throw new AuthError('Session expired. Please sign in again.', 401);
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(session.userId) as unknown as UserRow | undefined;
    if (!row || row.is_active !== 1) {
      this.sessions.delete(token);
      throw new AuthError('Account is inactive', 401);
    }

    if (!verifyPasswordArgon2id(password, row.password_hash)) {
      logAuditEvent(this.db, {
        userId: row.id,
        username: row.username,
        action: 'UNLOCK_FAILED',
        entityType: 'auth',
        entityId: row.id,
      });
      throw new AuthError('Incorrect password', 401);
    }

    session.locked = false;
    session.lastActivityMs = Date.now();
    logAuditEvent(this.db, {
      userId: row.id,
      username: row.username,
      action: 'SESSION_UNLOCKED',
      entityType: 'auth',
      entityId: row.id,
    });
    return toPublicUser(row);
  }

  logout(token: string | null): void {
    if (!token) return;
    const session = this.sessions.get(token);
    if (session) {
      logAuditEvent(this.db, {
        userId: session.userId,
        username: session.username,
        action: 'LOGOUT',
        entityType: 'auth',
        entityId: session.userId,
      });
      this.sessions.delete(token);
    }
  }

  getAuthStatus(token: string | null): AuthStatusResponse {
    const initialized = this.isInitialized();
    const idleTimeoutMinutes = Math.round(this.idleTimeoutMs / 60000);
    if (!initialized) {
      return {
        initialized: false,
        authenticated: false,
        locked: false,
        user: null,
        idleTimeoutMinutes,
      };
    }

    const session = this.getSession(token);
    if (!session) {
      return {
        initialized: true,
        authenticated: false,
        locked: false,
        user: null,
        idleTimeoutMinutes,
      };
    }

    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(session.userId) as unknown as UserRow | undefined;
    if (!row || row.is_active !== 1) {
      this.sessions.delete(session.token);
      return {
        initialized: true,
        authenticated: false,
        locked: false,
        user: null,
        idleTimeoutMinutes,
      };
    }

    return {
      initialized: true,
      authenticated: true,
      locked: session.locked,
      user: toPublicUser(row),
      idleTimeoutMinutes,
    };
  }

  createUser(actor: SessionRecord, input: CreateUserInput): PublicUser {
    if (actor.role !== 'admin') {
      throw new AuthError('Administrator permission required', 403);
    }

    const existing = this.db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(input.username);
    if (existing) {
      throw new AuthError('A user with this username already exists', 409);
    }

    const now = new Date().toISOString();
    const passwordHash = hashPasswordArgon2id(input.password);
    const res = this.db
      .prepare(
        `INSERT INTO users (username, full_name, role, password_hash, is_active, failed_attempts, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, 0, ?, ?)`
      )
      .run(input.username, input.fullName, input.role, passwordHash, now, now);
    const newId = Number(res.lastInsertRowid);

    logAuditEvent(this.db, {
      userId: actor.userId,
      username: actor.username,
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: newId,
      details: { createdUsername: input.username, role: input.role },
    });

    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(newId) as unknown as UserRow;
    return toPublicUser(row);
  }

  listUsers(actor: SessionRecord): PublicUser[] {
    if (actor.role !== 'admin') {
      throw new AuthError('Administrator permission required', 403);
    }
    const rows = this.db
      .prepare('SELECT * FROM users ORDER BY id ASC')
      .all() as unknown as UserRow[];
    return rows.map(toPublicUser);
  }

  private createSession(row: UserRow): SessionRecord {
    const token = crypto.randomBytes(32).toString('hex');
    const nowMs = Date.now();
    const session: SessionRecord = {
      token,
      userId: row.id,
      username: row.username,
      role: row.role,
      locked: false,
      createdAtMs: nowMs,
      lastActivityMs: nowMs,
    };
    this.sessions.set(token, session);
    return session;
  }
}
