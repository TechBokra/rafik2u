import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import type { Request, Response } from 'express';
import type {
  AccountProgressSnapshot,
  AuthProvidersInfo,
  AuthUser,
} from '../src/types.ts';

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const AUTH_DIR = path.resolve(DATA_ROOT, 'auth');
const USERS_FILE = path.resolve(AUTH_DIR, 'users.json');
const SNAPSHOTS_DIR = path.resolve(AUTH_DIR, 'snapshots');

const SESSION_COOKIE_NAME = 'rifq_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const RESET_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutes

// Read signing secret from environment with ephemeral in-memory random fallback
const SESSION_SIGNING_SECRET =
  process.env.AUTH_SESSION_SECRET && process.env.AUTH_SESSION_SECRET.trim().length >= 16
    ? process.env.AUTH_SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface StoredAuthUser {
  id: string;
  name: string;
  email: string; // canonical lowercase
  passwordSalt: string;
  passwordHash: string;
  provider: 'password' | 'google';
  googleSub?: string;
  createdAt: string;
  updatedAt: string;
  resetCodeHash?: string;
  resetCodeSalt?: string;
  resetCodeExpiresAt?: number;
}

interface SessionPayload {
  uid: string;
  jti: string;
  iat: number;
  exp: number;
}

// Track revoked JTIs in memory (+ cleaned periodically) so logout invalidates tokens immediately
const revokedJtis = new Map<string, number>();

function ensureAuthDirs(): void {
  if (!fs.existsSync(AUTH_DIR)) {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
  }
  if (!fs.existsSync(SNAPSHOTS_DIR)) {
    fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  }
}

function assertSafeUserId(userId: string): string {
  const clean = String(userId || '').trim();
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(clean)) {
    throw new Error('معرف المستخدم غير صالح.');
  }
  return clean;
}

function resolveUserSnapshotPath(userId: string): string {
  const safeId = assertSafeUserId(userId);
  const resolved = path.resolve(SNAPSHOTS_DIR, `${safeId}.json`);
  if (!resolved.startsWith(SNAPSHOTS_DIR + path.sep)) {
    throw new Error('مسار ملف المستخدم غير مصرح به.');
  }
  return resolved;
}

function readUsersIndex(): StoredAuthUser[] {
  ensureAuthDirs();
  if (!fs.existsSync(USERS_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAuthUser[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUsersIndex(users: StoredAuthUser[]): void {
  ensureAuthDirs();
  const tmpFile = path.resolve(
    AUTH_DIR,
    `users.${process.pid}.${Date.now()}.tmp.json`
  );
  if (!tmpFile.startsWith(AUTH_DIR + path.sep)) {
    throw new Error('مسار الحفظ المؤقت غير صالح.');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(users, null, 2), 'utf8');
  fs.renameSync(tmpFile, USERS_FILE);
}

function toPublicUser(u: StoredAuthUser): AuthUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    provider: u.provider,
    createdAt: u.createdAt,
  };
}

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const norm = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(norm) && norm.length <= 200;
}

function hashSecret(secret: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

function verifySecretHash(secret: string, salt: string, expectedHashHex: string): boolean {
  if (!salt || !expectedHashHex) return false;
  try {
    const derived = crypto.scryptSync(secret, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function signSessionToken(userId: string): string {
  const now = Date.now();
  const payload: SessionPayload = {
    uid: assertSafeUserId(userId),
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!payload.uid || !payload.jti || typeof payload.exp !== 'number') {
      return null;
    }
    if (Date.now() > payload.exp) return null;

    // Clean expired revocations lazily
    for (const [key, expTs] of revokedJtis.entries()) {
      if (Date.now() > expTs) revokedJtis.delete(key);
    }
    if (revokedJtis.has(payload.jti)) return null;

    return payload;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string | null | undefined): void {
  if (!token) return;
  const payload = verifySessionToken(token);
  if (payload) {
    revokedJtis.set(payload.jti, payload.exp);
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) result[k] = decodeURIComponent(v);
  }
  return result;
}

export function extractTokenFromIncomingMessage(
  req: IncomingMessage,
  explicitToken?: string | null
): string | null {
  if (explicitToken && explicitToken.trim()) {
    return explicitToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (tok) return tok;
  }
  const cookies = parseCookies(
    typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined
  );
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}

export function authenticateIncomingRequest(
  req: IncomingMessage,
  explicitToken?: string | null
): { user: AuthUser; token: string } | null {
  const token = extractTokenFromIncomingMessage(req, explicitToken);
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const users = readUsersIndex();
  const found = users.find((u) => u.id === payload.uid);
  if (!found) return null;

  return { user: toPublicUser(found), token };
}

function isSecureRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure === true;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

/**
 * Prevents CSRF when authentication comes via HttpOnly cookie by verifying same-origin
 * or custom X-Requested-With header (while still allowing explicit Authorization Bearer calls).
 */
export function verifyMutationOriginOrHeader(req: Request): boolean {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return true;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin === 'string' && typeof host === 'string') {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export function getAuthProvidersInfo(): AuthProvidersInfo {
  const googleClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || '';
  return {
    emailPassword: true,
    googleConfigured: googleClientId.length > 0,
    ...(googleClientId ? { googleClientId } : {}),
  };
}

export function registerAccount(params: {
  name: string;
  email: string;
  password: string;
}): { user: AuthUser; token: string } {
  const cleanName = String(params.name || '').trim();
  const cleanEmail = normalizeEmail(params.email);
  const password = String(params.password || '');

  if (cleanName.length < 2 || cleanName.length > 80) {
    throw new Error('يرجى إدخال اسم صحيح (من حرفين إلى ٨٠ حرفاً).');
  }
  if (!isValidEmail(cleanEmail)) {
    throw new Error('صيغة البريد الإلكتروني غير صحيحة.');
  }
  if (password.length < 6 || password.length > 128) {
    throw new Error('يجب أن تتكون كلمة المرور من ٦ أحرف على الأقل.');
  }

  const users = readUsersIndex();
  if (users.some((u) => u.email === cleanEmail)) {
    throw new Error('هذا البريد الإلكتروني مسجل بالفعل. يمكنك تسجيل الدخول أو استعادة كلمة المرور.');
  }

  const now = new Date().toISOString();
  const userId = `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const { salt, hash } = hashSecret(password);

  const created: StoredAuthUser = {
    id: userId,
    name: cleanName,
    email: cleanEmail,
    passwordSalt: salt,
    passwordHash: hash,
    provider: 'password',
    createdAt: now,
    updatedAt: now,
  };

  users.push(created);
  writeUsersIndex(users);

  const token = signSessionToken(created.id);
  return { user: toPublicUser(created), token };
}

export function loginWithPassword(params: {
  email: string;
  password: string;
}): { user: AuthUser; token: string } {
  const cleanEmail = normalizeEmail(params.email);
  const password = String(params.password || '');

  if (!isValidEmail(cleanEmail) || !password) {
    throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
  }

  const users = readUsersIndex();
  const found = users.find((u) => u.email === cleanEmail);
  if (!found || !verifySecretHash(password, found.passwordSalt, found.passwordHash)) {
    throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
  }

  const token = signSessionToken(found.id);
  return { user: toPublicUser(found), token };
}

export async function loginWithGoogleIdToken(
  idToken: string
): Promise<{ user: AuthUser; token: string }> {
  const configuredClientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  if (!configuredClientId) {
    throw new Error(
      'تسجيل الدخول بحساب Google غير مفعّل على الخادم حالياً. يمكنك استخدام البريد الإلكتروني وكلمة المرور.'
    );
  }
  const cleanToken = String(idToken || '').trim();
  if (!cleanToken) {
    throw new Error('رمز التحقق من Google مفقود.');
  }

  const verifyUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(cleanToken)}`;
  const resp = await fetch(verifyUrl);
  if (!resp.ok) {
    throw new Error('تعذر التحقق من حساب Google.');
  }
  const info = (await resp.json()) as {
    aud?: string;
    sub?: string;
    email?: string;
    email_verified?: string | boolean;
    name?: string;
  };
  if (info.aud !== configuredClientId || !info.sub || !info.email) {
    throw new Error('بيانات التحقق من Google غير مطابقة لإعدادات التطبيق.');
  }
  if (info.email_verified !== true && info.email_verified !== 'true') {
    throw new Error('البريد الإلكتروني في حساب Google غير موثق.');
  }

  const cleanEmail = normalizeEmail(info.email);
  const users = readUsersIndex();
  let found = users.find((u) => u.email === cleanEmail);
  const now = new Date().toISOString();

  if (!found) {
    const randomPw = crypto.randomBytes(24).toString('hex');
    const { salt, hash } = hashSecret(randomPw);
    found = {
      id: `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
      name: (info.name || 'مستخدم رفيق').trim().slice(0, 80),
      email: cleanEmail,
      passwordSalt: salt,
      passwordHash: hash,
      provider: 'google',
      googleSub: info.sub,
      createdAt: now,
      updatedAt: now,
    };
    users.push(found);
    writeUsersIndex(users);
  }

  const token = signSessionToken(found.id);
  return { user: toPublicUser(found), token };
}

export function requestPasswordReset(email: string): {
  sent: boolean;
  devResetCode?: string;
  message: string;
} {
  const cleanEmail = normalizeEmail(email);
  if (!isValidEmail(cleanEmail)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }

  const users = readUsersIndex();
  const idx = users.findIndex((u) => u.email === cleanEmail);
  if (idx === -1) {
    // Do not leak email enumeration unconditionally on production; return standard calm confirmation
    return {
      sent: true,
      message:
        'إذا كان البريد مسجلاً لدينا فستتمكن من إتمام خطوة استعادة كلمة المرور.',
    };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const { salt, hash } = hashSecret(code);
  users[idx] = {
    ...users[idx],
    resetCodeSalt: salt,
    resetCodeHash: hash,
    resetCodeExpiresAt: Date.now() + RESET_CODE_TTL_MS,
    updatedAt: new Date().toISOString(),
  };
  writeUsersIndex(users);

  const isProd = process.env.NODE_ENV === 'production';
  return {
    sent: true,
    ...(!isProd ? { devResetCode: code } : {}),
    message:
      'تم إنشاء رمز استعادة كلمة المرور الصالح لمدة ١٥ دقيقة. أدخل الرمز وكلمة المرور الجديدة أدناه.',
  };
}

export function confirmPasswordReset(params: {
  email: string;
  resetCode: string;
  newPassword: string;
}): { success: boolean; message: string } {
  const cleanEmail = normalizeEmail(params.email);
  const code = String(params.resetCode || '').trim();
  const newPassword = String(params.newPassword || '');

  if (!isValidEmail(cleanEmail) || !code) {
    throw new Error('البريد الإلكتروني أو رمز الاستعادة غير صحيح.');
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    throw new Error('يجب أن تتكون كلمة المرور الجديدة من ٦ أحرف على الأقل.');
  }

  const users = readUsersIndex();
  const idx = users.findIndex((u) => u.email === cleanEmail);
  if (idx === -1) {
    throw new Error('تعذر التحقق من رمز الاستعادة. تأكد من البريد والرمز.');
  }

  const user = users[idx];
  if (
    !user.resetCodeHash ||
    !user.resetCodeSalt ||
    !user.resetCodeExpiresAt ||
    Date.now() > user.resetCodeExpiresAt ||
    !verifySecretHash(code, user.resetCodeSalt, user.resetCodeHash)
  ) {
    throw new Error('رمز الاستعادة غير صحيح أو انتهت صلاحيته.');
  }

  const { salt, hash } = hashSecret(newPassword);
  users[idx] = {
    ...user,
    passwordSalt: salt,
    passwordHash: hash,
    resetCodeHash: undefined,
    resetCodeSalt: undefined,
    resetCodeExpiresAt: undefined,
    updatedAt: new Date().toISOString(),
  };
  writeUsersIndex(users);

  return {
    success: true,
    message: 'تم تحديث كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.',
  };
}

export function loadUserAccountSnapshot(
  userId: string
): AccountProgressSnapshot | null {
  const filePath = resolveUserSnapshotPath(userId);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as AccountProgressSnapshot;
  } catch {
    return null;
  }
}

export function saveUserAccountSnapshot(
  userId: string,
  snapshot: AccountProgressSnapshot
): AccountProgressSnapshot {
  ensureAuthDirs();
  const filePath = resolveUserSnapshotPath(userId);
  const nextSnapshot: AccountProgressSnapshot = {
    ...snapshot,
    version: typeof snapshot.version === 'number' ? snapshot.version : 1,
    updatedAt: new Date().toISOString(),
  };

  const tmpPath = path.resolve(
    SNAPSHOTS_DIR,
    `${assertSafeUserId(userId)}.${Date.now()}.tmp.json`
  );
  if (!tmpPath.startsWith(SNAPSHOTS_DIR + path.sep)) {
    throw new Error('مسار الحفظ غير مصرح به.');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(nextSnapshot, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
  return nextSnapshot;
}
