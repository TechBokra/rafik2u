import React, { useMemo, useState } from 'react';
import { exactCoverage, ledgerEvidence, localToday, unionAyahRanges, ayahRangeFromSurah, countAyahRanges, decodeMemorizedInventory, inventoryRangeFromInput, normalizeAyahRanges, rangesToSurahSegments, subtractAyahRanges, TOTAL_AYAH_IDS, SURAH_AYAH_COUNTS, type AyahIdRange, type SurahAyahRange } from '@rafiq/core';
import { surahs } from '@rafiq/quran-text';
import { useStore, authErrorAr } from '../store';
import { usePlayer } from '../audio';
import { Passage } from '../quran';
import { ListenControls } from '../listen';
import { RecordPanel } from '../recorder';
import { arNum, Back, Body, Btn, Card, Field, Muted, Notice, Pill, Row } from '../ui';

/** Self-reported inventory is independent from daily assignment, mastery and reviews. */
export function CoverageScreen({ back }: { back: () => void }) {
  const st = useStore(), player = usePlayer();
  const [surah, setSurah] = useState(114), [query, setQuery] = useState(''), [all, setAll] = useState(false);
  const [from, setFrom] = useState('1'), [to, setTo] = useState('6');
  const [draft, setDraft] = useState<AyahIdRange[]>([]);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ok:boolean;t:string}|null>(null);
  const [practice, setPractice] = useState<SurahAyahRange|null>(null), [hidden, setHidden] = useState(true);
  const saved=useMemo(()=>st.snap?unionAyahRanges(exactCoverage(st.snap).all,st.snap.exactLedger?ledgerEvidence(st.snap.exactLedger,localToday()).learned:[]):[],[st.snap]);
  const savedSegments = rangesToSurahSegments(saved).filter(x=>x.surah===surah);
  const newlyAdded = countAyahRanges(subtractAyahRanges(draft,saved));
  const selected = surahs()[surah-1];
  const max = SURAH_AYAH_COUNTS[surah-1];
  const range = inventoryRangeFromInput(surah,from,to);
  const choices = surahs().filter(x=>!query.trim() || x.name.includes(query.trim()) || String(x.n)===query.trim() || arNum(x.n)===query.trim());
  const add = (r: AyahIdRange) => { setDraft(d=>normalizeAyahRanges([...d,r])); setMsg(null); };
  const choose = (n:number) => { player.stop();setPractice(null);setSurah(n);setFrom('1');setTo(String(SURAH_AYAH_COUNTS[n-1]));setQuery('');setAll(false); };
  const startPractice = (x:SurahAyahRange) => {player.stop();setHidden(true);setPractice(x);};
  const practiceTo = practice ? Math.min(practice.to,practice.from+19):0;
  return <>
    <Back onPress={()=>{player.stop();back();}} />
    <Card title="محفوظي" aside={<Pill label="تصريح ذاتي" />}>
      <Body bold>{arNum(countAyahRanges(saved))} من {arNum(TOTAL_AYAH_IDS)} آية</Body>
      <Muted>حدّد ما تحفظه بدقة: سورة كاملة أو آيات متفرّقة. لا تُعد هذه الإضافة تقييمًا للإتقان أو إنجازًا لورد اليوم.</Muted>
      <Field label="ابحث عن سورة بالاسم أو الرقم" value={query} onChangeText={setQuery} editable={!busy} />
      <Row>{choices.slice(0,all?114:8).map(x=><Btn key={x.n} small title={arNum(x.n)+' '+x.name} kind={surah===x.n?'primary':'default'} disabled={busy} onPress={()=>choose(x.n)} />)}</Row>
      {choices.length>8 && <Btn small kind="ghost" title={all?'عرض أقل':'عرض كل السور'} disabled={busy} onPress={()=>setAll(v=>!v)} />}
      <Body bold>{selected.name} · {arNum(max)} آية</Body>
      <Row><Btn small title="السورة كاملة" disabled={busy} onPress={()=>add(ayahRangeFromSurah({surah,from:1,to:max}))} />
        <Btn small title="القرآن كاملًا" disabled={busy} onPress={()=>add({fromId:1,toId:TOTAL_AYAH_IDS})} /></Row>
      <Field label="من آية" value={from} onChangeText={setFrom} keyboardType="number-pad" editable={!busy} maxLength={3} testID="coverage-from" />
      <Field label="إلى آية (بحد أقصى)" value={to} onChangeText={setTo} keyboardType="number-pad" editable={!busy} maxLength={3} testID="coverage-to" />
      <Btn title="أضف المقطع إلى الاختيار" disabled={busy||!range} testID="coverage-add-range" onPress={()=>{if(range)add(range);}} />
      <Body>الاختيار: {arNum(countAyahRanges(draft))} آية · الجديدة: {arNum(newlyAdded)} آية</Body>
      {rangesToSurahSegments(draft).filter(x=>x.surah===surah).map(x=><Row key={x.from}><Muted>{selected.name} {arNum(x.from)}–{arNum(x.to)}</Muted><Btn small kind="ghost" title="إزالة من الاختيار" disabled={busy} onPress={()=>setDraft(d=>subtractAyahRanges(d,[ayahRangeFromSurah(x)]))} /></Row>)}
      {msg && <Notice tone={msg.ok?'ok':'error'}>{msg.t}</Notice>}
      <Row><Btn title="مسح الاختيار" kind="ghost" disabled={busy||!draft.length} onPress={()=>setDraft([])} />
        <Btn testID="coverage-save" kind="primary" title={busy?'جارٍ الحفظ…':'تأكيد إضافة '+arNum(newlyAdded)+' آية'} disabled={busy||st.stale||!newlyAdded||!st.repo.declareMemorized} onPress={async()=>{
          if(!st.repo.declareMemorized)return;
          setBusy(true);setMsg(null);
          try{const n=await st.repo.declareMemorized(st.uid,subtractAyahRanges(draft,saved));setDraft([]);setMsg({ok:true,t:'تم حفظ '+arNum(n)+' آية.'});}
          catch(e){setMsg({ok:false,t:authErrorAr(e)});}finally{setBusy(false);}
        }} /></Row>
      <Muted>يُستخدم المحفوظ المحدد والحفظ المسجّل لإعداد الورد اليومي دون تكرار.</Muted>
    </Card>
    <Card title={'المحفوظ من '+selected.name}>
      {savedSegments.length===0?<Muted>لم تحدّد محفوظًا من هذه السورة بعد.</Muted>:savedSegments.map(x=><Row key={x.from}><Body>{arNum(x.from)}–{arNum(x.to)}</Body><Btn small title="راجع بنفسك" onPress={()=>startPractice(x)} /></Row>)}
    </Card>
    {practice && <Card title={'تسميع ذاتي — '+selected.name+' '+arNum(practice.from)+'–'+arNum(practiceTo)}>
      <Muted>تدريب حر، لا يُحتسب ضمن الإنجاز اليومي ولا يعد تقييمًا آليًا.</Muted>
      <Passage surah={practice.surah} from={practice.from} to={practiceTo} hidden={hidden} playing={player.item} />
      <Btn title={hidden?'أظهر الآيات':'أخفِ الآيات'} onPress={()=>setHidden(v=>!v)} />
      <ListenControls surah={practice.surah} from={practice.from} to={practiceTo} compact />
      <RecordPanel key={practice.surah+'-'+practice.from} tag={practice.surah+'-'+practice.from+'-'+practiceTo} beforeRecord={()=>player.stop()} />
      {practiceTo<practice.to && <Btn kind="primary" title="المقطع التالي" onPress={()=>startPractice({...practice,from:practiceTo+1})} />}
      <Btn kind="ghost" title="إنهاء التدريب" onPress={()=>{player.stop();setPractice(null);}} />
    </Card>}
  </>;
}
