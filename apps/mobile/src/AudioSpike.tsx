import React, { useEffect, useRef, useState } from 'react';
import { AppState, Button, Text, View } from 'react-native';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioPlayer, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { File } from 'expo-file-system';
import { colors } from './theme';

function discard(uri: string | null) {
  if (!uri) return;
  try { const file = new File(uri); if (file.exists) file.delete(); } catch { /* Cache cleanup is best effort; never upload. */ }
}
export function AudioSpike() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const player = useAudioPlayer(null);
  const [message, setMessage] = useState('التسجيل محلي مؤقت. لا يُرسل إلى الخادم.');
  const [uri, setUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const mounted = useRef(true);
  const clip = useRef<string | null>(null);
  const inFlight = useRef(false);
  const clear = () => {
    player.pause(); player.replace(null);
    discard(clip.current); clip.current = null; setUri(null);
  };
  const stop = async () => {
    if (!active.current || inFlight.current) return;
    inFlight.current = true; setBusy(true);
    try {
      await recorder.stop();
      active.current = false;
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      const result = recorder.uri;
      if (!mounted.current) { discard(result); return; }
      clip.current = result; setUri(result);
      setMessage(result ? 'تم إنهاء التسجيل. يمكنك الاستماع أو الحذف.' : 'لم يتوفر ملف التسجيل.');
    } catch {
      active.current = false;
      discard(recorder.uri);
      if (mounted.current) setMessage('تعذر إنهاء التسجيل. حاول مرة أخرى.');
    } finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  };
  const start = async () => {
    if (inFlight.current || active.current) return;
    inFlight.current = true; setBusy(true);
    try {
      clear();
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { setMessage('لم يتم السماح بالميكروفون.'); return; }
      if (!mounted.current || AppState.currentState !== 'active') return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!mounted.current || AppState.currentState !== 'active') {
        await recorder.stop().catch(() => undefined); discard(recorder.uri);
        await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined); return;
      }
      recorder.record(); active.current = true; setMessage('جاري التسجيل — الحد الأقصى 30 ثانية.');
    } catch { if (mounted.current) setMessage('تعذر بدء التسجيل.'); }
    finally { inFlight.current = false; if (mounted.current) setBusy(false); }
  };
  useEffect(() => {
    if (state.isRecording && state.durationMillis >= 30000) void stop();
  }, [state.isRecording, state.durationMillis]);
  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener('change', next => {
      if (next !== 'active') { player.pause(); void stop(); }
    });
    return () => {
      mounted.current = false; sub.remove();
      if (active.current && !inFlight.current) {
        void recorder.stop().then(() => discard(recorder.uri)).catch(() => undefined);
      }
      discard(clip.current);
      void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    };
  }, []);
  return <View style={{ gap: 12, backgroundColor: colors.paper, borderRadius: 16, padding: 18 }}>
    <Text style={{ fontSize: 22, fontWeight: 'bold', color: colors.ink, textAlign: 'right' }}>اختبار التسجيل الصوتي</Text>
    <Text accessibilityLiveRegion="polite" style={{ color: colors.muted, textAlign: 'right' }}>{message}</Text>
    <Text style={{ color: colors.ink, textAlign: 'right' }}>{Math.floor(state.durationMillis / 1000)} ثانية</Text>
    <Button title="بدء التسجيل" disabled={busy || state.isRecording || active.current} onPress={() => void start()} />
    <Button title="إيقاف التسجيل" disabled={busy || !active.current} onPress={() => void stop()} />
    <Button title="استمع للتسجيل" disabled={!uri || busy || state.isRecording} onPress={() => { if (uri) { player.replace(uri); player.play(); } }} />
    <Button title="إيقاف الاستماع" disabled={!uri} onPress={() => player.pause()} />
    <Button title="حذف التسجيل" disabled={!uri || busy || state.isRecording} onPress={() => { clear(); setMessage('تم حذف التسجيل المحلي إن كان متاحًا.'); }} />
  </View>;
}
