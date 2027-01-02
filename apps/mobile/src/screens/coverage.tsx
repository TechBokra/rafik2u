import React, { useMemo, useState } from 'react';
import {
  HIDE_LEVEL_AR, segmentCue, exactCoverage, ledgerEvidence, localToday, unionAyahRanges, ayahRangeFromSurah, countAyahRanges, inventoryRangeFromInput, normalizeAyahRanges, rangesToSurahSegments, subtractAyahRanges, TOTAL_AYAH_IDS, SURAH_AYAH_COUNTS, type AyahIdRange, type SurahAyahRange } from '@rafiq/core';
import { getAyah, surahs, toDisplayText } from '@rafiq/quran-text';
import { SimilarCard } from '../similar';
import { useStore, authErrorAr } from '../store';
import { usePlayer } from '../audio';
import { Passage } from '../quran';
import { ListenControls } from '../listen';
import { RecordPanel } from '../recorder';
import { LiveText } from '../liveText';
import { arNum, Back, Body, Btn, Card, Field, Muted, Notice, Pill, Row } from '../ui';

/** Self-reported inventory is independent from daily assignment, mastery and reviews. */
export function CoverageScreen({ back, goal, scrollToTop }: { back?: () => void; goal?: () => void; scrollToTop?: () => void }) {
  const st = useStore(), player = usePlayer();
  const [surah, setSurah] = useState(114), [query, setQuery] = useState(''), [all, setAll] = useState(false);
  const [from, setFrom] = useState('1'), [to, setTo] = useState('6');
  const [picker, setPicker] = useState(false), [pickEnd, setPickEnd] = useState(false), [preview, setPreview] = useState(1);
  const [showDraft, setShowDraft] = useState(false), [choiceLimit,setChoiceLimit] = useState(12), [showSaved, setShowSaved] = useState(false);
  const [draft, setDraft] = useState<AyahIdRange[]>([]);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ok:boolean;t:string}|null>(null);
  const [practice, setPractice] = useState<SurahAyahRange|null>(null), [hidden, setHidden] = useState(true), [revealed, setRevealed] = useState(0), [level, setLevel] = useState(0);
  const saved=useMemo(()=>st.snap?unionAyahRanges(exactCoverage(st.snap).all,st.snap.exactLedger?ledgerEvidence(st.snap.exactLedger,localToday()).learned:[]):[],[st.snap]);
  const allSavedSegments = rangesToSurahSegments(saved);
  const savedSegments = allSavedSegments.filter(x=>x.surah===surah);
  const newlyAdded = countAyahRanges(subtractAyahRanges(draft,saved));
  const selected = surahs()[surah-1];
  const max = SURAH_AYAH_COUNTS[surah-1];
  const range = inventoryRangeFromInput(surah,from,to);
  const choices = surahs().filter(x=>!query.trim() || x.name.includes(query.trim()) || String(x.n)===query.trim() || arNum(x.n)===query.trim());
  const add = (r: AyahIdRange) => { setDraft(d=>normalizeAyahRanges([...d,r])); setMsg(null); };
  const choose = (n:number) => { player.stop();setPractice(null);setSurah(n);setFrom('1');setTo(String(SURAH_AYAH_COUNTS[n-1]));setQuery('');setAll(false);setPicker(false);setPreview(1);setPickEnd(false); };
  const draftCount = countAyahRanges(draft), fullDraft = draftCount === TOTAL_AYAH_IDS;
  const draftSegments = fullDraft ? [] : rangesToSurahSegments(draft);
  const selectAyah = (a:number) => { if (!pickEnd) { setFrom(String(a)); setTo(String(a)); setPickEnd(true); } else { setTo(String(a)); setPickEnd(false); } };
  const startPractice = (x:SurahAyahRange) => {player.stop();if(surah!==x.surah)choose(x.surah);setHidden(true);setRevealed(0);setPractice(x);scrollToTop?.();};
  const practiceTo = practice ? Math.min(practice.to,practice.from+19):0;
  const endPractice = () => {player.stop();setPractice(null);scrollToTop?.();};
  if (practice) return <>
    <Back label="محفوظي" onPress={endPractice} />
    <Card title={'تسميع ذاتي — '+selected.name+' '+arNum(practice.from)+'–'+arNum(practiceTo)}>
      <Muted>تلُ من حفظك. اكشف آية واحدة عند الحاجة أو أظهر المقطع كاملًا للمقارنة. هذا تدريب حر ولا يُحتسب ضمن الورد.</Muted>
      {hidden && (()=>{const c=segmentCue(getAyah(practice.surah,practice.from).text,getAyah(practice.surah,practiceTo).text);return <Muted>يبدأ: «{toDisplayText(c.start)} …»   ينتهي: «… {toDisplayText(c.end)}»</Muted>;})()}
      {hidden && revealed > 0 ? <>
        <Passage surah={practice.surah} from={practice.from} to={practice.from+revealed-1} playing={player.item} />
        <Muted>باقي المقطع مخفي: {arNum(practice.from+revealed)}–{arNum(practiceTo)}</Muted>
      </> : <Passage surah={practice.surah} from={practice.from} to={practiceTo} hidden={hidden} hideLevel={level} playing={player.item} />}
      {!hidden && <><Muted>إخفاء تدريجي: {HIDE_LEVEL_AR[level]}</Muted><Row>
        <Btn testID="hide-more" small title="أخفِ كلمات أكثر" disabled={level>=4} onPress={()=>setLevel(v=>Math.min(4,v+1))} />
        <Btn testID="hide-less" small title="أظهر كلمات أكثر" disabled={level<=0} onPress={()=>setLevel(v=>Math.max(0,v-1))} /></Row></>}
      {!hidden && <SimilarCard surah={practice.surah} from={practice.from} to={practiceTo} />}
      <Row>{hidden && revealed < practiceTo-practice.from && <Btn testID="coverage-reveal-next" title="اكشف الآية التالية" onPress={()=>setRevealed(v=>v+1)} />}
        <Btn title={hidden?'أظهر الآيات':'أخفِ الآيات'} onPress={()=>{setHidden(v=>!v);setRevealed(0);setLevel(0);}} /></Row>
      <RecordPanel key={practice.surah+'-'+practice.from} tag={practice.surah+'-'+practice.from+'-'+practiceTo} beforeRecord={()=>player.stop()} />
      {hidden && st.config.features.liveText && <LiveText key={'live-'+practice.surah+'-'+practice.from} surah={practice.surah} from={practice.from} to={practiceTo} beforeStart={()=>player.stop()} />}
      <ListenControls surah={practice.surah} from={practice.from} to={practiceTo} compact />
      {practiceTo<practice.to && <Btn kind="primary" title="المقطع التالي" onPress={()=>startPractice({...practice,from:practiceTo+1})} />}
      <Btn kind="ghost" title="إنهاء التدريب" onPress={endPractice} />
    </Card>
  </>;
  return <>
    {back && <Back onPress={()=>{player.stop();back();}} />}
    <Card title="سمّع من محفوظك" aside={<Pill label={arNum(countAyahRanges(saved))+' آية'} />}>
      {allSavedSegments.length===0 ? <Muted>أضف محفوظك أولًا من البطاقة التالية، ثم ستجد هنا مقاطعك جاهزة للتسميع والمصحف مخفي.</Muted> : <>
        <Muted>اختر مقطعًا: يُخفى النص فتتلو من حفظك، ويمكنك كشف آية واحدة أو تسجيل تلاوتك.</Muted>
        <Btn testID="coverage-practice" kind="primary" title="ابدأ التسميع من محفوظك" disabled={busy} onPress={()=>startPractice(savedSegments[0]??allSavedSegments[0])} />
        {allSavedSegments.slice(0,showSaved?allSavedSegments.length:6).map(x=><Row key={x.surah+'-'+x.from}><Body>{surahs()[x.surah-1].name} {arNum(x.from)}–{arNum(x.to)}</Body><Btn small testID={'coverage-recite-'+x.surah+'-'+x.from} title="سمّع" onPress={()=>startPractice(x)} /></Row>)}
        {allSavedSegments.length>6 && <Btn small kind="ghost" title={showSaved?'عرض أقل':'عرض كل المقاطع ('+arNum(allSavedSegments.length)+')'} onPress={()=>setShowSaved(v=>!v)} />}
      </>}
    </Card>
    <Card title="أضف إلى محفوظك" aside={<Pill label="تصريح ذاتي" />}>
      <Muted>١) اختر السورة  ٢) اكتب من آية وإلى آية  ٣) اضغط «أضف المقطع»  ٤) اضغط «تأكيد». يمكنك إضافة أكثر من مقطع منفصل من السورة نفسها (مثل ١–٥ ثم ١٧–٢٤) قبل التأكيد. تحديد المحفوظ لا يعني تقييم الإتقان.</Muted>
      <Btn testID="coverage-full-quran" title="أحفظ القرآن كاملًا" disabled={busy} onPress={()=>add({fromId:1,toId:TOTAL_AYAH_IDS})} />
      {!fullDraft && <>
      <Body bold>{selected.name} · {arNum(max)} آية</Body>
      <Row><Btn testID="coverage-whole-surah" title="السورة كاملة" disabled={busy} onPress={()=>add(ayahRangeFromSurah({surah,from:1,to:max}))} />
        <Btn testID="coverage-choose-surah" title="اختر سورة أخرى" disabled={busy} onPress={()=>{setAll(v=>!v);setQuery('');setChoiceLimit(12);}} /></Row>
      {all && <>
        <Field label="ابحث عن سورة بالاسم أو الرقم" value={query} onChangeText={v=>{setQuery(v);setChoiceLimit(12);}} editable={!busy} />
        <Row>{choices.slice(0,choiceLimit).map(x=><Btn key={x.n} small title={arNum(x.n)+' '+x.name} kind={surah===x.n?'primary':'default'} disabled={busy} onPress={()=>choose(x.n)} />)}</Row>
        {choices.length>choiceLimit && <Btn small title="عرض سور أخرى" onPress={()=>setChoiceLimit(v=>v+12)} />}
        {choices.length===0 && <Muted>لا توجد سورة بهذا الاسم أو الرقم.</Muted>}
        <Btn kind="ghost" title="إغلاق اختيار السورة" onPress={()=>setAll(false)} />
      </>}
      <Field label="من آية" value={from} onChangeText={setFrom} keyboardType="number-pad" editable={!busy} maxLength={3} testID="coverage-from" />
      <Field label="إلى آية (بحد أقصى)" value={to} onChangeText={setTo} keyboardType="number-pad" editable={!busy} maxLength={3} testID="coverage-to" />
      {!range && <Muted>اختر بداية ونهاية صحيحتين بين ١ و{arNum(max)}.</Muted>}
      <Btn title={picker?'إغلاق المصحف':'اختيار الآيات من المصحف'} disabled={busy} onPress={()=>{setPicker(v=>!v);setPickEnd(false);}} />
      {picker && <>
        <Body bold>{pickEnd?'اضغط آخر آية في المقطع':'اضغط أول آية في المقطع'}</Body>
        <Passage surah={surah} from={preview} to={Math.min(max,preview+4)} onAyahPress={selectAyah} />
        <Row><Btn small title="الآيات السابقة" disabled={preview===1} onPress={()=>setPreview(v=>Math.max(1,v-5))} />
          <Btn small title="الآيات التالية" disabled={preview+4>=max} onPress={()=>setPreview(v=>v+5)} /></Row>
        <Muted>المقطع المحدد: {arNum(from)}–{arNum(to)}</Muted>
      </>}
      <Btn kind="primary" title="أضف المقطع" disabled={busy||!range} testID="coverage-add-range" onPress={()=>{if(range)add(range);}} />
      </>}
      <Body>الاختيار: {arNum(countAyahRanges(draft))} آية · الجديدة: {arNum(newlyAdded)} آية</Body>
      {fullDraft ? <Body bold>القرآن كاملًا — جاهز للتأكيد</Body> : draftSegments.slice(0,showDraft?draftSegments.length:8).map(x=><Row key={x.surah+'-'+x.from}><Body>{surahs()[x.surah-1].name} {arNum(x.from)}–{arNum(x.to)}</Body><Btn small kind="ghost" title="إزالة من الاختيار" disabled={busy} onPress={()=>setDraft(d=>subtractAyahRanges(d,[ayahRangeFromSurah(x)]))} /></Row>)}
      {draftSegments.length>8 && <Btn small kind="ghost" title={showDraft?'عرض أقل':'عرض بقية الاختيار'} onPress={()=>setShowDraft(v=>!v)} />}
      {draftCount>0 && newlyAdded===0 && <Notice>هذا المقطع موجود بالفعل في محفوظك؛ لن يتكرر ولن يزيد العدد.</Notice>}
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
    {goal && <Card title="هدف الحفظ"><Muted>اختياري — يمكنك الحفظ الجديد أو المراجعة فقط.</Muted><Btn kind="primary" title="ضبط هدف الحفظ" onPress={goal} /></Card>}
  </>;
}
