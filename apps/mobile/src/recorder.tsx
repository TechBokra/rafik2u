import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';
import {
  getRecordingPermissionsAsync, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync,
  useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { arNum, Btn, Muted, Notice, Row } from './ui';
import { fileKV } from './kv';
const MIC_TIP_KEY = 'rafiq.mic-tip.v1';

/**
 * Self-recitation recorder. Recordings are PRIVATE and LOCAL: they are kept in the app's own document
 * folder, never uploaded (not to Firebase, not anywhere), and can be deleted at any time.
 *
 * Fixes for the earlier recording test (docs/RAFIQ-08 §C):
 *  1. The Android permission dialog briefly moves the app out of the "active" state. The old code then
 *     returned silently, so the first tap after "Allow" recorded nothing. We now wait for the app to be
 *     active again before starting.
 *  2. Every outcome is shown (denied, permanently denied → open Settings, failed start, too short).
 *  3. Recordings were kept in the cache folder and deleted when leaving the screen. They now live in a
 *     private folder until the learner deletes them; re-recording replaces only after a new take succeeds.
 *  4. Recording mode is switched off before playback so audio plays through the loudspeaker.
 */
export const MAX_RECORDING_MS = 3 * 60 * 1000;
const MIN_RECORDING_MS = 800;

// Recordings are kept per data owner (device guest or one account), so on a shared device one person's
// recordings are never listed or played under another account. Folder: rafiq-recordings/<owner>/.
let owner = 'guest';
let permissionDeniedThisRun = false;
const ownerDir = (o: string) => new Directory(Paths.document, 'rafiq-recordings', o.replace(/[^a-zA-Z0-9_-]/g, '_'));
export function setRecordingOwner(o: string) {
  owner = o;
  // 0.3.0 kept recordings directly in rafiq-recordings/: they were made before any account separation, so they
  // belong to the device guest. Move them once into the guest folder.
  try {
    const root = new Directory(Paths.document, 'rafiq-recordings');
    if (!root.exists) return;
    const legacy = root.list().filter((x): x is File => x instanceof File);
    if (!legacy.length) return;
    const g = ownerDir('guest'); if (!g.exists) g.create({ intermediates: true });
    for (const f of legacy) f.move(g);
  } catch { /* leave them; they stay unlisted rather than shown to the wrong owner */ }
}
function recDir() { const d = ownerDir(owner); if (!d.exists) d.create({ intermediates: true }); return d; }
const safe = (tag: string) => tag.replace(/[^0-9a-z-]/gi, '_');

export interface RecordingInfo { uri: string; tag: string; at: number; size: number }
export function listRecordings(): RecordingInfo[] {
  try {
    return recDir().list().filter((x): x is File => x instanceof File && x.name.endsWith('.m4a')).map(f => {
      const m = f.name.match(/^(.+)__(\d+)\.m4a$/);
      return { uri: f.uri, tag: m?.[1] ?? f.name, at: Number(m?.[2] ?? 0), size: f.size ?? 0 };
    }).sort((a, b) => b.at - a.at);
  } catch { return []; }
}
export function deleteRecording(uri: string) { try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* already gone */ } }
/** Account deletion: remove the recordings folder of one owner (e.g. `u_<uid>`). */
export function deleteOwnerRecordings(o: string) { try { const d = ownerDir(o); if (d.exists) d.delete(); } catch { /* already gone */ } }
export function deleteAllRecordings() { for (const r of listRecordings()) deleteRecording(r.uri); }
const latestFor = (tag: string) => listRecordings().find(r => r.tag === safe(tag)) ?? null;

function waitUntilActive(timeoutMs = 4000): Promise<boolean> {
  if (AppState.currentState === 'active') return Promise.resolve(true);
  return new Promise(resolve => {
    const t = setTimeout(() => { sub.remove(); resolve(AppState.currentState === 'active'); }, timeoutMs);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') { clearTimeout(t); sub.remove(); resolve(true); } });
  });
}

/** Record → listen → re-record or delete, for one passage (tag e.g. "114-1-5"). */
export function RecordPanel({ tag, onRecorded, beforeRecord }: { tag: string; onRecorded?: () => void; beforeRecord?: () => void }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder, 250);
  const player = useAudioPlayer(null);
  const ps = useAudioPlayerStatus(player);
  const [clip, setClip] = useState<RecordingInfo | null>(() => latestFor(tag));
  const [msg, setMsg] = useState<{ tone: 'info' | 'ok' | 'error'; t: string; settings?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const mounted = useRef(true);

  useEffect(() => { setClip(latestFor(tag)); setMsg(null); }, [tag]);

  const stop = useCallback(async (reason?: 'limit' | 'background') => {
    if (!active.current) return;
    active.current = false; setBusy(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      const uri = recorder.uri;
      const ms = rec.durationMillis;
      if (!uri) throw new Error('no file');
      const tmp = new File(uri);
      if (!tmp.exists || ms < MIN_RECORDING_MS) { if (tmp.exists) tmp.delete(); if (mounted.current) setMsg({ tone: 'error', t: 'التسجيل قصير جدًا. اضغط «سجّل» وتلُ ثم اضغط «إيقاف».' }); return; }
      const dest = new File(recDir(), `${safe(tag)}__${Date.now()}.m4a`);
      await tmp.move(dest);
      // Re-recording replaces the previous take only now that the new one is safely saved.
      for (const old of listRecordings()) if (old.tag === safe(tag) && old.uri !== dest.uri) deleteRecording(old.uri);
      if (!mounted.current) return;
      setClip(latestFor(tag));
      setMsg({ tone: 'ok', t: reason === 'limit' ? 'وصلت للحد الأقصى (٣ دقائق) وحُفظ التسجيل على جهازك.' : reason === 'background' ? 'توقف التسجيل لأنك غادرت التطبيق، وحُفظ ما سُجّل.' : 'حُفظ التسجيل على جهازك فقط. استمع إليه وقارن بتلاوة الشيخ.' });
      onRecorded?.();
    } catch {
      if (mounted.current) setMsg({ tone: 'error', t: 'تعذّر حفظ التسجيل. حاول مرة أخرى.' });
    } finally { if (mounted.current) setBusy(false); }
  }, [recorder, rec.durationMillis, tag, onRecorded]);

  const start = useCallback(async () => {
    if (busy || active.current) return;
    setBusy(true); setMsg(null);
    try {
      beforeRecord?.();
      try { player.pause(); } catch { /* nothing playing */ }
      let perm = await getRecordingPermissionsAsync();
      let justAsked = false;
      if (!perm.granted && !permissionDeniedThisRun && perm.canAskAgain) { perm = await requestRecordingPermissionsAsync(); justAsked = true; }
      if (!perm.granted) {
        permissionDeniedThisRun = true;
        setMsg({ tone: 'error', t: 'إذن الميكروفون غير متاح. افتح إعدادات التطبيق واسمح بالميكروفون إن أردت التسجيل.', settings: true });
        return;
      }
      permissionDeniedThisRun = false;
      // Fix (1): after the permission dialog the app may not be active yet — wait instead of giving up.
      if (!(await waitUntilActive())) { setMsg({ tone: 'error', t: 'لم يبدأ التسجيل. اضغط «سجّل» مرة أخرى.' }); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      active.current = true;
      // RAFIQ-18 (Omar): Android asks again every session if «Only this time» was chosen; we cannot stop that, so we
      // explain it once, the first time the permission is granted.
      const tip = justAsked && !(await fileKV.get(MIC_TIP_KEY).catch(() => null));
      if (tip) await fileKV.set(MIC_TIP_KEY, JSON.stringify({ at: Date.now() })).catch(() => undefined);
      setMsg({ tone: 'info', t: 'جارٍ التسجيل… تلُ من حفظك ثم اضغط «إيقاف».' + (tip ? ' ملاحظة: حتى لا يتكرر سؤال الميكروفون، اختر «أثناء استخدام التطبيق» إن سألك الهاتف مرة أخرى.' : '') });
    } catch {
      active.current = false;
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      setMsg({ tone: 'error', t: 'تعذّر بدء التسجيل. تأكد أن تطبيقًا آخر لا يستخدم الميكروفون ثم حاول مرة أخرى.' });
    } finally { if (mounted.current) setBusy(false); }
  }, [busy, recorder, player, beforeRecord]);

  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => { if (rec.isRecording && rec.durationMillis >= MAX_RECORDING_MS) void stop('limit'); }, [rec.isRecording, rec.durationMillis, stop]);
  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener('change', s => { if (s !== 'active') { try { player.pause(); } catch { /* */ } void stopRef.current('background'); } });
    return () => { mounted.current = false; sub.remove(); if (active.current) { active.current = false; void recorder.stop().catch(() => undefined); } void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined); };
  }, []);

  // 0.6 (Abdelrahman, Samsung: "listening to your recitation doesn't work"): set the full playback mode (loudspeaker,
  // not the earpiece), wait until the file is loaded, start from 0, and say so visibly if nothing plays.
  const listen = async () => {
    if (!clip) return;
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, interruptionMode: 'doNotMix', shouldPlayInBackground: false }).catch(() => undefined);
    try {
      player.replace({ uri: clip.uri });
      for (let i = 0; i < 30 && !player.isLoaded; i++) await new Promise(r => setTimeout(r, 100));
      try { await player.seekTo(0); } catch { /* not seekable yet */ }
      player.play();
      setTimeout(() => {
        if (!mounted.current || player.playing || player.currentTime > 0) return;
        console.warn('[recorder] playback did not start', JSON.stringify({ loaded: player.isLoaded, duration: player.duration }));
        setMsg({ tone: 'error', t: 'لم يبدأ تشغيل التسجيل' + (player.isLoaded ? '' : ' (لم يُحمَّل الملف)') + '. ارفع صوت الوسائط وحاول مجددًا، وإن تكرر فأخبرنا باسم هاتفك.' });
      }, 2500);
    } catch (e) {
      console.warn('[recorder] playback failed', String(e));
      setMsg({ tone: 'error', t: 'تعذّر تشغيل التسجيل: ' + String(e).slice(0, 80) });
    }
  };
  const remove = () => { try { player.pause(); player.replace(null); } catch { /* */ } if (clip) deleteRecording(clip.uri); setClip(null); setMsg({ tone: 'ok', t: 'حُذف التسجيل من جهازك.' }); };
  const secs = Math.floor(rec.durationMillis / 1000);

  return <View style={{ gap: 8 }}>
    <Row>
      {!rec.isRecording
        ? <Btn testID="rec-start" kind="primary" small title={clip ? '● أعد التسجيل' : '● سجّل تلاوتي'} disabled={busy} onPress={() => void start()} />
        : <Btn testID="rec-stop" kind="forgot" small title={`■ إيقاف (${arNum(secs)} ث)`} onPress={() => void stop()} />}
      {clip && !rec.isRecording && <Btn testID="rec-play" small title={ps.playing ? '❚❚ إيقاف الاستماع' : '▶ استمع لتسجيلي'} onPress={() => (ps.playing ? player.pause() : void listen())} />}
      {clip && !rec.isRecording && <Btn testID="rec-delete" small kind="ghost" title="حذف" onPress={remove} />}
    </Row>
    {msg && <Notice tone={msg.tone}>{msg.t}</Notice>}
    {msg?.settings && <Btn small title="فتح الإعدادات" onPress={() => void Linking.openSettings()} />}
    <Muted>التسجيل خاص بك ويبقى على هذا الجهاز فقط. لا يوجد تقييم آلي للتلاوة.</Muted>
  </View>;
}
