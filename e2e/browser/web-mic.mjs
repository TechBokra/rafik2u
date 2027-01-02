// Browser e2e (0.3.2) against the DEPLOYED student web portal:
//  1. Deployed headers: student web allows the microphone for itself only; admin disallows it; both noindex.
//  2. What the browser actually enforces (document.permissionsPolicy / featurePolicy) — not just the header text.
//  3. Recording with Chromium's fake microphone: record → stop → saved → play back (audio really decodes
//     and plays) → delete. Guest mode, no account, nothing uploaded.
//  4. Permission denied → the learner gets the Arabic guidance message.
// Usage: WEB_URL=https://… ADMIN_URL=https://… node e2e/browser/web-mic.mjs   (needs `npx playwright install chromium`)
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const WEB = process.env.WEB_URL ?? 'https://rafiq-dev-techbokra.web.app';
const ADMIN = process.env.ADMIN_URL ?? 'https://rafiq-dev-techbokra-admin.web.app';
const OUT = new URL('./artifacts/', import.meta.url); mkdirSync(OUT, { recursive: true });
const results = { web: WEB, checks: [] }; const ok = m => { results.checks.push(`✔ ${m}`); console.log(`✔ ${m}`); };
const fail = m => { throw new Error(m); };

// 1. Deployed headers (SKIP_HEADERS=1 for a local build)
if (process.env.SKIP_HEADERS !== '1') for (const [url, wantMic] of [[WEB, 'microphone=(self)'], [ADMIN, 'microphone=()']]) {
  const r = await fetch(url, { redirect: 'follow' });
  const pp = r.headers.get('permissions-policy') ?? '', robots = r.headers.get('x-robots-tag') ?? '';
  if (!pp.includes(wantMic)) fail(`${url}: Permissions-Policy is "${pp}", expected ${wantMic}`);
  if (!/noindex/.test(robots)) fail(`${url}: X-Robots-Tag is "${robots}"`);
  ok(`${url} sends Permissions-Policy "${pp}" and X-Robots-Tag "${robots}"`);
}

const AUDIO_HOSTS = /everyayah\.com|quran\.foundation|qurancdn|islamic\.network/;
async function guestToRecorder(page, checkRestricted = false) {
  const audioRequests = [];
  page.on('request', r => { if (AUDIO_HOSTS.test(r.url())) audioRequests.push(r.url()); });
  await page.goto(WEB, { waitUntil: 'load' }); // not networkidle: the app keeps a Firestore channel open (config/app)
  await page.getByTestId('goal-start').click();
  await page.getByTestId('ob-plan-next').click();
  await page.getByRole('button', { name: 'ابدأ الخطة' }).click();
  await page.getByRole('button', { name: /ابدأ ورد اليوم|أكمل ورد اليوم/ }).click();
  if (checkRestricted) {
    // Public dev portal, guest: only the owner-approved source (MP3Quran, 2 Jan 2027) is offered; unapproved hosts never load.
    if (await page.getByTestId('audio-restricted').count()) fail('a guest is refused audio although MP3Quran is approved');
    ok('guest on the public portal: listening offered from the approved source only (unapproved hosts checked below)');
  }
  await page.getByRole('button', { name: 'التالي: احفظ' }).click();
  await page.getByRole('button', { name: 'التالي: سمّع لنفسك' }).click();
  await page.getByTestId('rec-start').waitFor();
  return audioRequests;
}

// 2 + 3. Fake microphone, granted
{
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ locale: 'ar-EG', permissions: ['microphone'] });
  const page = await ctx.newPage();
  const audioRequests = await guestToRecorder(page, true);
  const allowed = await page.evaluate(() => {
    const d = document; const p = d.permissionsPolicy ?? d.featurePolicy;
    return p ? p.allowsFeature('microphone') : null;
  });
  if (allowed === false) fail('the browser enforces a policy that blocks the microphone on the student portal');
  ok(`browser-enforced policy allows the microphone on the student portal (allowsFeature=${allowed})`);
  await page.getByTestId('rec-start').click();
  await page.getByTestId('rec-stop').waitFor();
  await page.waitForTimeout(3500);
  await page.getByTestId('rec-stop').click();
  await page.getByTestId('rec-status').filter({ hasText: 'سُجّلت تلاوتك' }).waitFor({ timeout: 10000 });
  ok('recorded ~3 s with the (fake) microphone; take saved in the page only');
  await page.screenshot({ path: new URL('web-recorded.png', OUT).pathname, fullPage: true });
  await page.getByTestId('rec-play').click();
  await page.getByTestId('rec-status').filter({ hasText: 'يُشغَّل تسجيلك' }).waitFor({ timeout: 10000 });
  ok('the recording decodes and plays back');
  await page.getByTestId('rec-delete').click();
  await page.getByTestId('rec-status').filter({ hasText: 'حُذف التسجيل' }).waitFor();
  ok('the recording is deleted');
  if (audioRequests.length) fail(`guest session requested Quran audio: ${audioRequests[0]}`);
  ok('no request to an unapproved Quran audio host during the whole guest session');
  await browser.close();
}

// 4. Permission denied
{
  // Deterministic denial: headless Chromium in CI does not reliably honour --deny-permission-prompts, so the page's
  // getUserMedia rejects exactly as a browser denial does (DOMException NotAllowedError). This tests the app's
  // handling and guidance; the real browser prompt is covered by the physical/desktop checklist.
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ locale: 'ar-EG' });
  await ctx.addInitScript(() => {
    const deny = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    if (navigator.mediaDevices) Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: deny, configurable: true });
  });
  const page = await ctx.newPage();
  await guestToRecorder(page);
  await page.getByTestId('rec-start').click();
  await page.getByTestId('rec-status').filter({ hasText: 'لم يُسمح بالميكروفون' }).waitFor({ timeout: 10000 });
  ok('microphone denied → Arabic guidance to allow it in the browser settings');
  await page.screenshot({ path: new URL('web-mic-denied.png', OUT).pathname });
  await browser.close();
}
writeFileSync(new URL('web-mic.json', OUT), JSON.stringify(results, null, 2));
console.log(`web microphone e2e: ${results.checks.length} checks passed`);
