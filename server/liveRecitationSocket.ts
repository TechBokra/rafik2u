import type { IncomingMessage } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import {
  evaluateTranscriptAgainstReference,
  prepareReferenceEvaluationTarget,
  type PreparedEvaluationTarget,
} from '../src/utils/recitationEvaluator.ts';
import type {
  AcceptableNarrationOption,
  RecitationAnalysisReport,
  RecognizedWordTiming,
} from '../src/types.ts';
import {
  createCloudSpeechV2StreamingSession,
  isCloudSpeechV2Configured,
  type SttV2StreamingSession,
} from './speechToTextV2.ts';
import { authenticateIncomingRequest } from './authStore.ts';

export const LIVE_RECITATION_WS_PATH = '/ws/recitation-live';

const MAX_CHUNK_BASE64_LEN = 256 * 1024;
const MAX_SESSION_BYTES = 20 * 1024 * 1024;
const MAX_QUEUED_CHUNKS = 200;
const FINALIZE_IDLE_SETTLE_MS = 450;
const FINALIZE_NO_TRANSCRIPT_SETTLE_MS = 950;
const FINALIZE_CHUNK_EXTEND_MS = 220;
const FINALIZE_MAX_WAIT_MS = 1600;

interface StartControlPayload {
  type: 'start';
  subjectMode?: 'quran' | 'hadith';
  surahNumber?: number;
  surahName?: string;
  fromAyah?: number;
  toAyah?: number;
  referenceText: string;
  ayahBoundaries?: { ayahNumber: number; text: string }[];
  acceptableNarrations?: AcceptableNarrationOption[];
  hidePassageText?: boolean;
  maxAllowedConfirmedErrors?: number;
}

interface AudioChunkPayload {
  type: 'audio';
  pcmBase64: string;
}

interface StopControlPayload {
  type: 'stop';
}

type ClientWsMessage =
  | StartControlPayload
  | AudioChunkPayload
  | StopControlPayload;

export type LiveSocketStage =
  | 'listening'
  | 'recognized'
  | 'finalizing'
  | 'corrected';

export type ServerWsEvent =
  | { type: 'status'; stage: LiveSocketStage; wordCount?: number }
  | {
      type: 'transcript_progress';
      wordCount: number;
      isInterim: boolean;
      previewText?: string;
      wordTimings?: RecognizedWordTiming[];
    }
  | { type: 'final'; report: RecitationAnalysisReport; elapsedMs: number }
  | { type: 'error'; code: string; message: string; recoverable?: boolean };

function sendJson(ws: WebSocket, event: ServerWsEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event));
  }
}

export function combineTranscriptParts(
  finalSegments: string[],
  interimTail: string
): string {
  const joinedFinal = finalSegments.join(' ').replace(/\s+/g, ' ').trim();
  const cleanInterim = interimTail.replace(/\s+/g, ' ').trim();
  if (!cleanInterim) return joinedFinal;
  if (!joinedFinal) return cleanInterim;
  if (joinedFinal.endsWith(cleanInterim)) return joinedFinal;
  return `${joinedFinal} ${cleanInterim}`.trim();
}

export function countArabicTranscriptWords(text: string): number {
  const cleaned = text
    .replace(/\[.*?\]/g, ' ')
    .replace(/﴿[^﴾]*﴾/g, ' ')
    .replace(/[\u06DD\u06DE0-9\u0660-\u0669\u06F0-\u06F9]/g, ' ')
    .replace(/[.,،؛:!؟«»"'`()\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export class AcousticNoiseTracker {
  private noisyStreakMs = 0;
  private maxNoisyStreakMs = 0;
  private totalWindows = 0;
  private audibleSpeechWindows = 0;

  feedPcm16Buffer(pcmBuf: Buffer): void {
    const windowSamples = 1024; // 64ms @ 16kHz
    const windowBytes = windowSamples * 2;
    const windowMs = 64;

    for (let off = 0; off + windowBytes <= pcmBuf.length; off += windowBytes) {
      let sumSq = 0;
      let zc = 0;
      let prev = 0;
      for (let i = 0; i < windowSamples; i++) {
        const s = pcmBuf.readInt16LE(off + i * 2);
        sumSq += s * s;
        if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) {
          zc += 1;
        }
        prev = s;
      }
      const rms = Math.sqrt(sumSq / windowSamples);
      const zcr = zc / windowSamples;
      this.totalWindows += 1;

      if (rms >= 320 && zcr < 0.175) {
        this.audibleSpeechWindows += 1;
      }

      if (rms >= 250 && zcr >= 0.175) {
        this.noisyStreakMs += windowMs;
        if (this.noisyStreakMs > this.maxNoisyStreakMs) {
          this.maxNoisyStreakMs = this.noisyStreakMs;
        }
      } else {
        this.noisyStreakMs = Math.max(0, this.noisyStreakMs - windowMs);
      }
    }
  }

  hasSustainedNoiseSegment(): boolean {
    return this.maxNoisyStreakMs >= 1100;
  }

  isOverallVolumeWeak(): boolean {
    return this.totalWindows >= 12 && this.audibleSpeechWindows === 0;
  }

  reset(): void {
    this.noisyStreakMs = 0;
    this.maxNoisyStreakMs = 0;
    this.totalWindows = 0;
    this.audibleSpeechWindows = 0;
  }
}

export function attachLiveRecitationWebSocket(httpServer: {
  on: (
    event: 'upgrade',
    listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
  ) => void;
}): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '';
    const [reqPath, queryPart] = rawUrl.split('?');
    if (reqPath !== LIVE_RECITATION_WS_PATH) {
      return;
    }

    const params = new URLSearchParams(queryPart || '');
    const explicitToken = params.get('token');
    const auth = authenticateIncomingRequest(req, explicitToken);
    if (!auth) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    let sttSession: SttV2StreamingSession | null = null;
    let isStopping = false;
    let closed = false;
    let totalBytesReceived = 0;

    let pendingChunks: Buffer[] = [];
    let finalSegments: string[] = [];
    let interimTail = '';
    let collectedWordTimings: RecognizedWordTiming[] = [];
    let hasReceivedLiveTranscript = false;
    let liveUpstreamError: string | null = null;
    let sessionStartTimestamp = 0;
    let firstWordTimestamp: number | null = null;

    let sessionMeta: {
      subjectMode: 'quran' | 'hadith';
      surahNumber?: number;
      surahName?: string;
      fromAyah: number;
      toAyah: number;
      referenceText: string;
      ayahBoundaries?: { ayahNumber: number; text: string }[];
      acceptableNarrations?: AcceptableNarrationOption[];
      preparedTarget: PreparedEvaluationTarget;
      hidePassageText: boolean;
      maxAllowedConfirmedErrors: number;
    } | null = null;

    let resolveFlushWaiter: (() => void) | null = null;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const acousticNoiseTracker = new AcousticNoiseTracker();

    const cleanupResources = () => {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      pendingChunks = [];
      finalSegments = [];
      interimTail = '';
      collectedWordTimings = [];
      if (sttSession) {
        try {
          sttSession.close();
        } catch {
          // Ignore close errors
        }
        sttSession = null;
      }
    };

    const emitTranscriptProgress = (isInterim: boolean) => {
      const currentText = combineTranscriptParts(finalSegments, interimTail);
      const wordCount = countArabicTranscriptWords(currentText);
      if (wordCount > 0) {
        hasReceivedLiveTranscript = true;
        if (firstWordTimestamp === null && sessionStartTimestamp > 0) {
          firstWordTimestamp = Date.now();
        }
      }
      sendJson(ws, {
        type: 'transcript_progress',
        wordCount,
        isInterim,
        ...(sessionMeta?.hidePassageText ? {} : { previewText: currentText }),
        ...(collectedWordTimings.length > 0
          ? { wordTimings: collectedWordTimings }
          : {}),
      });
    };

    const startCloudSpeechV2Session = () => {
      if (sttSession || closed || !sessionMeta) return;
      if (!isCloudSpeechV2Configured()) {
        sendJson(ws, {
          type: 'error',
          code: 'CLOUD_STT_UNCONFIGURED',
          message:
            'خدمة Cloud Speech-to-Text V2 غير مهيأة على الخادم؛ استخدم التعرف الصوتي المباشر في المتصفح.',
          recoverable: false,
        });
        return;
      }

      try {
        sttSession = createCloudSpeechV2StreamingSession({
          referenceText: sessionMeta.referenceText,
          callbacks: {
            onReady: () => {
              if (!closed && !isStopping) {
                sendJson(ws, { type: 'status', stage: 'listening' });
              }
              if (pendingChunks.length > 0 && sttSession) {
                const queued = pendingChunks;
                pendingChunks = [];
                for (const buf of queued) {
                  if (closed || !sttSession) break;
                  sttSession.sendAudioPcm16(buf);
                }
              }
            },
            onInterimTranscript: (text) => {
              if (closed) return;
              interimTail = text;
              emitTranscriptProgress(true);
              if (isStopping && resolveFlushWaiter) {
                if (flushTimer) clearTimeout(flushTimer);
                flushTimer = setTimeout(() => {
                  resolveFlushWaiter?.();
                }, FINALIZE_CHUNK_EXTEND_MS);
              }
            },
            onFinalSegment: (text, words) => {
              if (closed) return;
              finalSegments.push(text);
              interimTail = '';
              if (words.length > 0) {
                collectedWordTimings.push(...words);
              }
              emitTranscriptProgress(false);
              if (isStopping && resolveFlushWaiter) {
                if (flushTimer) clearTimeout(flushTimer);
                flushTimer = setTimeout(() => {
                  resolveFlushWaiter?.();
                }, FINALIZE_CHUNK_EXTEND_MS);
              }
            },
            onError: (err) => {
              liveUpstreamError =
                err?.message || 'حدث خلل في خدمة التعرف الصوتي المباشر.';
              if (isStopping && resolveFlushWaiter) {
                resolveFlushWaiter();
                return;
              }
              if (!closed) {
                sendJson(ws, {
                  type: 'error',
                  code: 'UPSTREAM_STT_ERROR',
                  message:
                    'تعذر متابعة البث الصوتي المباشر مع خدمة Speech-to-Text. تأكد من الاتصال ثم أعد المحاولة.',
                  recoverable: true,
                });
              }
            },
            onEnd: () => {
              sttSession = null;
              if (isStopping && resolveFlushWaiter) {
                resolveFlushWaiter();
              }
            },
          },
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'تعذر فتح جلسة التعرف الصوتي المباشر.';
        if (!closed) {
          sendJson(ws, {
            type: 'error',
            code: 'STT_CONNECT_FAILED',
            message: msg,
            recoverable: true,
          });
        }
      }
    };

    const finalizeAndGrade = async () => {
      if (isStopping || closed) return;
      isStopping = true;
      const tStopStart = Date.now();

      sendJson(ws, {
        type: 'status',
        stage: hasReceivedLiveTranscript ? 'finalizing' : 'listening',
      });

      if (sttSession) {
        sttSession.endAudio();
        await new Promise<void>((resolve) => {
          let settled = false;
          const finishWait = () => {
            if (settled) return;
            settled = true;
            if (flushTimer) {
              clearTimeout(flushTimer);
              flushTimer = null;
            }
            clearTimeout(hardCapTimer);
            resolve();
          };
          resolveFlushWaiter = finishWait;
          flushTimer = setTimeout(
            finishWait,
            hasReceivedLiveTranscript
              ? FINALIZE_IDLE_SETTLE_MS
              : FINALIZE_NO_TRANSCRIPT_SETTLE_MS
          );
          const hardCapTimer = setTimeout(finishWait, FINALIZE_MAX_WAIT_MS);
        });
        resolveFlushWaiter = null;
      }

      if (closed) {
        cleanupResources();
        return;
      }

      const asrFinalizeMs = Math.max(0, Date.now() - tStopStart);
      const rawTranscript = combineTranscriptParts(finalSegments, interimTail);
      const wordTimingsSnapshot = [...collectedWordTimings];
      const wordCount = countArabicTranscriptWords(rawTranscript);
      const meta = sessionMeta;

      cleanupResources();

      if (!meta || !meta.referenceText) {
        sendJson(ws, {
          type: 'error',
          code: 'INVALID_SESSION_META',
          message: 'بيانات المقطع المرجعي غير مكتملة.',
        });
        return;
      }

      const disconnectedEmpty = Boolean(liveUpstreamError) && wordCount === 0;
      const report = evaluateTranscriptAgainstReference({
        rawTranscript,
        referenceText: meta.referenceText,
        fromAyah: meta.fromAyah,
        toAyah: meta.toAyah,
        surahNumber: meta.surahNumber,
        surahName: meta.surahName,
        ayahBoundaries: meta.ayahBoundaries,
        subjectMode: meta.subjectMode,
        acceptableNarrations: meta.acceptableNarrations,
        preparedTarget: meta.preparedTarget,
        streamDisconnectedPrematurely: disconnectedEmpty,
        hasAcousticUnclearSegment: acousticNoiseTracker.hasSustainedNoiseSegment(),
        isAcousticVolumeWeak: acousticNoiseTracker.isOverallVolumeWeak(),
        wordTimings: wordTimingsSnapshot,
        sttProvider: 'cloud_stt_v2',
        maxAllowedConfirmedErrors: meta.maxAllowedConfirmedErrors,
      });

      const totalStopToResultMs = Math.max(0, Date.now() - tStopStart);
      report.timingMetrics = {
        ...(report.timingMetrics ?? {}),
        asrFinalizeMs,
        totalStopToResultMs,
        ...(firstWordTimestamp && sessionStartTimestamp > 0
          ? { firstWordMs: Math.max(0, firstWordTimestamp - sessionStartTimestamp) }
          : {}),
      };

      sendJson(ws, {
        type: 'final',
        report,
        elapsedMs: totalStopToResultMs,
      });
    };

    ws.on('message', (rawData) => {
      if (closed) return;
      let parsed: ClientWsMessage;
      try {
        const text =
          typeof rawData === 'string'
            ? rawData
            : Buffer.isBuffer(rawData)
              ? rawData.toString('utf8')
              : String(rawData);
        parsed = JSON.parse(text) as ClientWsMessage;
      } catch {
        sendJson(ws, {
          type: 'error',
          code: 'BAD_PAYLOAD',
          message: 'رسالة البث الصوتي غير صالحة.',
        });
        return;
      }

      if (parsed.type === 'start') {
        const ref =
          typeof parsed.referenceText === 'string'
            ? parsed.referenceText.trim().slice(0, 12000)
            : '';
        if (!ref) {
          sendJson(ws, {
            type: 'error',
            code: 'MISSING_REFERENCE',
            message: 'النص المرجعي مطلوب لبدء التسميع المباشر.',
          });
          return;
        }
        const subjectMode: 'quran' | 'hadith' =
          parsed.subjectMode === 'hadith' ? 'hadith' : 'quran';
        const fromAyah =
          typeof parsed.fromAyah === 'number' && Number.isFinite(parsed.fromAyah)
            ? parsed.fromAyah
            : 1;
        const toAyah =
          typeof parsed.toAyah === 'number' && Number.isFinite(parsed.toAyah)
            ? parsed.toAyah
            : fromAyah;

        const maxAllowedConfirmedErrors =
          typeof parsed.maxAllowedConfirmedErrors === 'number' &&
          Number.isFinite(parsed.maxAllowedConfirmedErrors)
            ? Math.max(0, Math.floor(parsed.maxAllowedConfirmedErrors))
            : 0;

        const ayahBoundaries = Array.isArray(parsed.ayahBoundaries)
          ? parsed.ayahBoundaries
              .filter(
                (b): b is { ayahNumber: number; text: string } =>
                  Boolean(b) &&
                  typeof b.ayahNumber === 'number' &&
                  Number.isFinite(b.ayahNumber) &&
                  typeof b.text === 'string' &&
                  b.text.trim().length > 0
              )
              .slice(0, 80)
          : undefined;

        const acceptableNarrations = Array.isArray(parsed.acceptableNarrations)
          ? parsed.acceptableNarrations
              .filter(
                (n): n is AcceptableNarrationOption =>
                  Boolean(n) &&
                  typeof n.id === 'string' &&
                  typeof n.bookTitle === 'string' &&
                  typeof n.text === 'string' &&
                  n.text.trim().length > 0
              )
              .map((n) => ({
                id: n.id.slice(0, 80),
                bookTitle: n.bookTitle.slice(0, 120),
                text: n.text.trim().slice(0, 12000),
              }))
              .slice(0, 8)
          : undefined;

        const surahName =
          typeof parsed.surahName === 'string'
            ? parsed.surahName.trim().slice(0, 120)
            : undefined;
        const surahNumber =
          typeof parsed.surahNumber === 'number' &&
          Number.isFinite(parsed.surahNumber) &&
          parsed.surahNumber >= 1 &&
          parsed.surahNumber <= 114
            ? Math.floor(parsed.surahNumber)
            : undefined;

        const preparedTarget = prepareReferenceEvaluationTarget({
          referenceText: ref,
          fromAyah,
          toAyah,
          surahNumber,
          surahName,
          ayahBoundaries,
          subjectMode,
          acceptableNarrations,
        });

        sessionMeta = {
          subjectMode,
          surahNumber,
          surahName,
          fromAyah,
          toAyah,
          referenceText: ref,
          ayahBoundaries,
          acceptableNarrations,
          preparedTarget,
          hidePassageText: Boolean(parsed.hidePassageText),
          maxAllowedConfirmedErrors,
        };
        sessionStartTimestamp = Date.now();
        firstWordTimestamp = null;
        hasReceivedLiveTranscript = false;
        finalSegments = [];
        interimTail = '';
        collectedWordTimings = [];
        pendingChunks = [];
        liveUpstreamError = null;
        isStopping = false;
        acousticNoiseTracker.reset();

        startCloudSpeechV2Session();
        return;
      }

      if (parsed.type === 'audio') {
        if (isStopping || !sessionMeta) return;
        const pcmBase64 =
          typeof parsed.pcmBase64 === 'string' ? parsed.pcmBase64 : '';
        if (!pcmBase64 || pcmBase64.length > MAX_CHUNK_BASE64_LEN) {
          return;
        }
        const rawPcmBuf = Buffer.from(pcmBase64, 'base64');
        acousticNoiseTracker.feedPcm16Buffer(rawPcmBuf);
        totalBytesReceived += rawPcmBuf.length;
        if (totalBytesReceived > MAX_SESSION_BYTES) {
          sendJson(ws, {
            type: 'error',
            code: 'SESSION_LIMIT',
            message: 'تجاوز التسجيل الحد الأقصى لطول الجلسة الواحدة.',
          });
          void finalizeAndGrade();
          return;
        }

        if (sttSession) {
          sttSession.sendAudioPcm16(rawPcmBuf);
        } else if (pendingChunks.length < MAX_QUEUED_CHUNKS) {
          pendingChunks.push(rawPcmBuf);
        }
        return;
      }

      if (parsed.type === 'stop') {
        void finalizeAndGrade();
      }
    });

    ws.on('close', () => {
      closed = true;
      cleanupResources();
    });

    ws.on('error', () => {
      closed = true;
      cleanupResources();
    });
  });

  return wss;
}
