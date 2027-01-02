import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const script = fileURLToPath(new URL('../scripts/grant-role.mjs', import.meta.url));
const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], { env: { ...process.env, ...env }, encoding: 'utf8' });

test('refuses production-like or unconfirmed projects before touching any backend', () => {
  for (const project of ['rafiq-prod', 'rafiq-dev-prod', 'techbokra-main']) {
    const r = spawnSync(process.execPath, [script, '--project', project, '--uid', 'u', '--role', 'admin', '--confirm'], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
    assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /not an allowed development project/);
  }
  const r = spawnSync(process.execPath, [script, '--project', 'rafiq-dev-x', '--uid', 'u', '--role', 'admin'], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(r.status, 2); assert.match(r.stderr, /--confirm/);
  assert.equal(run(['--emulator', '--uid', 'u', '--role', 'superuser']).status, 2);
});

test('grants and revokes teacher claim on the Auth emulator', async () => {
  assert.ok(process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Auth emulator required');
  const res = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `t${Date.now()}@example.invalid`, password: 'demo-password-1', returnSecureToken: true }),
  });
  const { localId } = await res.json();
  assert.ok(localId);
  execFileSync(process.execPath, [script, '--emulator', '--uid', localId, '--role', 'teacher']);
  initializeApp({ projectId: 'demo-rafiq' }, 'verify');
  const auth = getAuth((await import('firebase-admin/app')).getApp('verify'));
  assert.deepEqual((await auth.getUser(localId)).customClaims, { teacher: true });
  execFileSync(process.execPath, [script, '--emulator', '--uid', localId, '--role', 'teacher', '--revoke']);
  assert.deepEqual((await auth.getUser(localId)).customClaims ?? {}, {});
});

test('grants and revokes the tester claim (dev-portal audio allowlist) and rejects unknown roles', async () => {
  const res = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `tester${Date.now()}@example.invalid`, password: 'demo-password-1', returnSecureToken: true }),
  });
  const { localId } = await res.json();
  execFileSync(process.execPath, [script, '--emulator', '--uid', localId, '--role', 'tester']);
  const { getApps, initializeApp: init } = await import('firebase-admin/app');
  const app = getApps().find(a => a.name === 'verify-tester') ?? init({ projectId: 'demo-rafiq' }, 'verify-tester');
  const auth = getAuth(app);
  assert.deepEqual((await auth.getUser(localId)).customClaims, { tester: true });
  execFileSync(process.execPath, [script, '--emulator', '--uid', localId, '--role', 'tester', '--revoke']);
  assert.deepEqual((await auth.getUser(localId)).customClaims ?? {}, {});
  assert.throws(() => execFileSync(process.execPath, [script, '--emulator', '--uid', localId, '--role', 'superuser'], { stdio: 'pipe' }));
});
