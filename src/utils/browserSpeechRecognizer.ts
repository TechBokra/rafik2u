import type { RecognizedWordTiming } from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstanceLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isBrowserSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

export interface BrowserSpeechProgressSnapshot {
  fullTranscript: string;
  finalizedText: string;
  interimText: string;
  wordCount: number;
  wordTimings: RecognizedWordTiming[];
  firstWordMs: number | null;
}

export interface BrowserSpeechController {
  start: () => void;
  stopAndFinalize: (settleTimeoutMs?: number) => Promise<BrowserSpeechProgressSnapshot>;
  abort: () => void;
  getSnapshot: () => BrowserSpeechProgressSnapshot;
}

function splitCleanTokens(text: string): string[] {
  return text
    .replace(/[.,،؛:!؟«»"'`()\-–—]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Real-time continuous Arabic Speech-to-Text controller built purely on the
 * browser's native Web Speech API (zero Gemini / zero generative AI).
 * Tracks word timestamps & segment confidence scores continuously during reading.
 */
export function createBrowserSpeechRecognizer(options: {
  lang?: string;
  onProgress?: (snapshot: BrowserSpeechProgressSnapshot, isInterim: boolean) => void;
  onFatalError?: (arabicMessage: string) => void;
}): BrowserSpeechController {
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) {
    throw new Error(
      'المتصفح الحالي لا يدعم واجهة التعرف الصوتي المباشر (SpeechRecognition).'
    );
  }

  let recognition: SpeechRecognitionInstanceLike | null = null;
  let shouldKeepListening = false;
  let isStopping = false;
  let sessionStartPerf = 0;
  let firstWordMs: number | null = null;
  let lastWordEndMs = 0;

  const finalizedSegments: string[] = [];
  const committedTimings: RecognizedWordTiming[] = [];
  let activeRunFinalText = '';
  let activeRunInterimText = '';
  const activeRunFinalTimings: RecognizedWordTiming[] = [];
  let finalizeResolve: ((snap: BrowserSpeechProgressSnapshot) => void) | null = null;
  let finalizeTimer: number | null = null;

  const buildSnapshot = (): BrowserSpeechProgressSnapshot => {
    const finalizedJoined = [
      ...finalizedSegments,
      activeRunFinalText,
    ]
      .filter((s) => s.trim().length > 0)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const interimClean = activeRunInterimText.replace(/\s+/g, ' ').trim();
    const fullTranscript = [finalizedJoined, interimClean]
      .filter(Boolean)
      .join(' ')
      .trim();

    const interimTokens = splitCleanTokens(interimClean);
    const nowOffset = Math.max(0, Math.round(performance.now() - sessionStartPerf));
    const interimTimings: RecognizedWordTiming[] = interimTokens.map((word, idx) => ({
      word,
      confidence: 0.72,
      startMs: lastWordEndMs + idx * 120,
      endMs: Math.max(lastWordEndMs + idx * 120 + 100, nowOffset),
      isFinal: false,
    }));

    const wordTimings = [
      ...committedTimings,
      ...activeRunFinalTimings,
      ...interimTimings,
    ];

    return {
      fullTranscript,
      finalizedText: finalizedJoined,
      interimText: interimClean,
      wordCount: splitCleanTokens(fullTranscript).length,
      wordTimings,
      firstWordMs,
    };
  };

  const commitActiveRunIntoHistory = () => {
    if (activeRunFinalText.trim()) {
      finalizedSegments.push(activeRunFinalText.trim());
    }
    if (activeRunFinalTimings.length > 0) {
      committedTimings.push(...activeRunFinalTimings);
    }
    activeRunFinalText = '';
    activeRunFinalTimings.length = 0;
    activeRunInterimText = '';
  };

  const spawnRecognitionInstance = () => {
    const rec = new Ctor();
    rec.lang = options.lang || 'ar-EG';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;

    rec.onresult = (event) => {
      const elapsedNow = Math.max(
        0,
        Math.round(performance.now() - sessionStartPerf)
      );
      let runFinals = '';
      let runInterim = '';
      const runFinalTimings: RecognizedWordTiming[] = [];
      let cursorMs = Math.max(
        lastWordEndMs,
        committedTimings[committedTimings.length - 1]?.endMs ?? 0
      );

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const primaryAlt = res[0];
        if (!primaryAlt?.transcript) continue;
        const text = primaryAlt.transcript.trim();
        if (!text) continue;

        if (res.isFinal) {
          runFinals = runFinals ? `${runFinals} ${text}` : text;
          const tokens = splitCleanTokens(text);
          const segConf =
            typeof primaryAlt.confidence === 'number' &&
            Number.isFinite(primaryAlt.confidence) &&
            primaryAlt.confidence > 0
              ? primaryAlt.confidence
              : 0.85;
          const spanEnd = Math.max(cursorMs + tokens.length * 160, elapsedNow);
          const perWordMs =
            tokens.length > 0
              ? Math.max(90, Math.round((spanEnd - cursorMs) / tokens.length))
              : 120;

          tokens.forEach((word) => {
            const startMs = cursorMs;
            const endMs = startMs + perWordMs;
            cursorMs = endMs;
            runFinalTimings.push({
              word,
              confidence: segConf,
              startMs,
              endMs,
              isFinal: true,
            });
          });
        } else {
          runInterim = runInterim ? `${runInterim} ${text}` : text;
        }
      }

      activeRunFinalText = runFinals;
      activeRunFinalTimings.length = 0;
      activeRunFinalTimings.push(...runFinalTimings);
      activeRunInterimText = runInterim;
      if (runFinalTimings.length > 0) {
        lastWordEndMs = Math.max(
          lastWordEndMs,
          runFinalTimings[runFinalTimings.length - 1].endMs ?? elapsedNow
        );
      }

      const snap = buildSnapshot();
      if (snap.wordCount > 0 && firstWordMs === null) {
        firstWordMs = elapsedNow;
        snap.firstWordMs = firstWordMs;
      }

      options.onProgress?.(snap, runInterim.length > 0);
    };

    rec.onerror = (event) => {
      const code = event.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        shouldKeepListening = false;
        options.onFatalError?.(
          'لم يُمنح إذن الميكروفون أو خدمة التعرف الصوتي في المتصفح.'
        );
      } else if (code === 'network') {
        shouldKeepListening = false;
        options.onFatalError?.(
          'تعذر الوصول إلى خدمة التعرف الصوتي بالمتصفح. تأكد من اتصال الإنترنت ثم أعد المحاولة.'
        );
      } else if (code === 'audio-capture') {
        shouldKeepListening = false;
        options.onFatalError?.(
          'تعذر التقاط الصوت من الميكروفون. تحقق من توصيل الميكروفون.'
        );
      }
      // 'no-speech' and 'aborted' are handled cleanly by onend auto-restart when recording
    };

    rec.onend = () => {
      commitActiveRunIntoHistory();
      if (isStopping && finalizeResolve) {
        if (finalizeTimer !== null) {
          window.clearTimeout(finalizeTimer);
          finalizeTimer = null;
        }
        const resolve = finalizeResolve;
        finalizeResolve = null;
        resolve(buildSnapshot());
        return;
      }
      if (shouldKeepListening && !isStopping) {
        try {
          recognition = spawnRecognitionInstance();
          recognition.start();
        } catch {
          // Wait briefly before retry if browser hasn't released mic lock yet
          window.setTimeout(() => {
            if (shouldKeepListening && !isStopping) {
              try {
                recognition = spawnRecognitionInstance();
                recognition.start();
              } catch {
                // Ignore repeated failure
              }
            }
          }, 150);
        }
      }
    };

    return rec;
  };

  return {
    start() {
      shouldKeepListening = true;
      isStopping = false;
      sessionStartPerf = performance.now();
      firstWordMs = null;
      lastWordEndMs = 0;
      finalizedSegments.length = 0;
      committedTimings.length = 0;
      activeRunFinalText = '';
      activeRunFinalTimings.length = 0;
      activeRunInterimText = '';

      recognition = spawnRecognitionInstance();
      recognition.start();
    },

    stopAndFinalize(settleTimeoutMs = 450): Promise<BrowserSpeechProgressSnapshot> {
      shouldKeepListening = false;
      isStopping = true;

      return new Promise((resolve) => {
        if (!recognition) {
          commitActiveRunIntoHistory();
          resolve(buildSnapshot());
          return;
        }

        finalizeResolve = resolve;
        finalizeTimer = window.setTimeout(() => {
          commitActiveRunIntoHistory();
          if (finalizeResolve) {
            const cb = finalizeResolve;
            finalizeResolve = null;
            cb(buildSnapshot());
          }
        }, settleTimeoutMs);

        try {
          recognition.stop();
        } catch {
          if (finalizeTimer !== null) {
            window.clearTimeout(finalizeTimer);
            finalizeTimer = null;
          }
          commitActiveRunIntoHistory();
          if (finalizeResolve) {
            const cb = finalizeResolve;
            finalizeResolve = null;
            cb(buildSnapshot());
          }
        }
      });
    },

    abort() {
      shouldKeepListening = false;
      isStopping = true;
      if (finalizeTimer !== null) {
        window.clearTimeout(finalizeTimer);
        finalizeTimer = null;
      }
      finalizeResolve = null;
      if (recognition) {
        try {
          recognition.abort();
        } catch {
          // ignore
        }
        recognition = null;
      }
    },

    getSnapshot: buildSnapshot,
  };
}
