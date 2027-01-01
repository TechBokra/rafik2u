import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { recitationBoard, trackRecitation } from '@rafiq/core';
import { getAyah, toDisplayText } from '@rafiq/quran-text';
import { arNum, Body, Btn, Card, Muted, Notice, Row } from './ui';

const lexical = (w: string) => /[\u0621-\u063A\u0641-\u064A\u0671]/.test(w);
/**
 * Omar 0.7 (item 5), EXPERIMENTAL: while the learner recites, what the phone hears is written on screen.
 * On-device recognition only (requiresOnDeviceRecognition): no audio leaves the phone. It can mishear
 * correct recitation, so nothing here is a verdict and nothing is saved.
 */
export function LiveText({ surah, from, to, beforeStart }: { surah: number; from: number; to: number; beforeStart?: () => void }) {
  const [on, setOn] = useState(false), [text, setText] = useState(''), [partial, setPartial] = useState(''), [err, setErr] = useState<string | null>(null);
  const [need, setNeed] = useState<'none' | 'model' | 'unsupported'>('none'), [locale, setLocale] = useState('ar-SA');
  const expected = useMemo(() => { const w: string[] = []; for (let a = from; a <= to; a++) w.push(...getAyah(surah, a).text.split(' ').filter(lexical)); return w; }, [surah, from, to]);
  useSpeechRecognitionEvent('result', e => {
    const t = e.results[0]?.transcript ?? '';
    if (e.isFinal) { setText(x => (x + ' ' + t).trim()); setPartial(''); } else setPartial(t);
  });
  useSpeechRecognitionEvent('end', () => setOn(false));
  useSpeechRecognitionEvent('error', e => {
    setOn(false);
    if (e.error === 'language-not-supported' || e.error === 'service-not-allowed') setNeed('model');
    else if (e.error !== 'no-speech' && e.error !== 'aborted') setErr('توقف التعرّف: ' + e.message);
  });
  useEffect(() => () => { try { ExpoSpeechRecognitionModule.abort(); } catch { /* not running */ } }, []);
  const start = async () => {
    setErr(null);
    if (Platform.OS !== 'android' || !ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) { setNeed('unsupported'); return; }
    try {
      const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({ androidRecognitionServicePackage: 'com.google.android.as' });
      const ar = installedLocales.find(l => /^ar[-_]EG/i.test(l)) ?? installedLocales.find(l => /^ar[-_]SA/i.test(l)) ?? installedLocales.find(l => /^ar\b/i.test(l));
      if (!ar) { setNeed('model'); return; }
      setLocale(ar);
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) { setErr('يحتاج التطبيق إذن الميكروفون.'); return; }
      beforeStart?.();
      setText(''); setPartial(''); setNeed('none');
      ExpoSpeechRecognitionModule.start({ lang: ar, interimResults: true, continuous: true, requiresOnDeviceRecognition: true, addsPunctuation: false, androidRecognitionServicePackage: 'com.google.android.as' });
      setOn(true);
    } catch (e) { setErr('تعذّر بدء التعرّف على هذا الجهاز.'); }
  };
  const heard = (text + ' ' + partial).trim();
  const board = !on && text ? recitationBoard(trackRecitation(expected, text)) : null;
  return <Card title="التسميع بالكتابة (تجريبي)">
    <Muted>يكتب الهاتف ما يسمعه منك أثناء التسميع. التعرّف على جهازك فقط، ولا يُرسل الصوت إلى أي مكان. قد يخطئ حتى في التلاوة الصحيحة، فهو ليس تقييمًا.</Muted>
    {need === 'unsupported' && <Notice>هذا الجهاز لا يدعم التعرّف دون اتصال. الميزة تحتاج أندرويد ١٣ أو أحدث مع خدمة Google للكلام.</Notice>}
    {need === 'model' && <><Notice>يلزم تنزيل حزمة العربية للتعرّف دون اتصال (مرة واحدة).</Notice>
      <Btn small title="نزّل حزمة العربية" onPress={() => { ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({ locale: 'ar-SA' }).then(r => setErr(r.status === 'download_success' ? null : 'تابع التنزيل من إعدادات الهاتف ثم أعد المحاولة.')).catch(() => setErr('افتح إعدادات الكلام في الهاتف ونزّل العربية دون اتصال.')); }} /></>}
    {err && <Notice tone="error">{err}</Notice>}
    <Row>{on ? <Btn testID="live-stop" kind="primary" title="■ أنهيت التسميع" onPress={() => ExpoSpeechRecognitionModule.stop()} />
      : <Btn testID="live-start" kind="primary" title="🎙 ابدأ التسميع بالكتابة" onPress={() => void start()} />}</Row>
    {(on || heard) && <View style={{ backgroundColor: '#FFFDF6', borderRadius: 12, borderWidth: 1, borderColor: '#E8DCB5', padding: 12 }}>
      <Body testID="live-text">{heard || '…'}</Body>
      {on && <Muted>أستمع… ({locale})</Muted>}
    </View>}
    {board && <Muted>سمع الهاتف {arNum(board.matched)} كلمة مطابقة من {arNum(expected.length)}{board.differs.length ? ` · مختلفة: ${board.differs.slice(0, 5).map(d => toDisplayText(d.text)).join('، ')}` : ''}{board.skipped.length ? ` · لم تُسمع: ${arNum(board.skipped.length)}` : ''}.</Muted>}
  </Card>;
}
