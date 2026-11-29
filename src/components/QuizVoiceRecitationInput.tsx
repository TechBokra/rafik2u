import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Keyboard,
  Loader2,
  Mic,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  AcceptableNarrationOption,
  RecitationAnalysisReport,
  RecitationWordOrderItem,
} from '../types';
import {
  BrowserSpeechController,
  createBrowserSpeechRecognizer,
  isBrowserSpeechRecognitionSupported,
} from '../utils/browserSpeechRecognizer';
import {
  evaluateTranscriptAgainstReference,
  prepareReferenceEvaluationTarget,
} from '../utils/recitationEvaluator';
import { useAuth } from '../contexts/AuthContext';

interface SpeechCapabilitiesInfo {
  cloudSttV2Configured: boolean;
  preferredProvider: 'cloud_stt_v2' | 'web_speech_api';
  usesGenerativeAi: false;
}

let cachedSpeechCapabilities: SpeechCapabilitiesInfo | null = null;
let capabilitiesFetchPromise: Promise<SpeechCapabilitiesInfo> | null = null;

async function getCachedSpeechCapabilities(): Promise<SpeechCapabilitiesInfo> {
  if (cachedSpeechCapabilities) return cachedSpeechCapabilities;
  if (!capabilitiesFetchPromise) {
    capabilitiesFetchPromise = fetch('/api/speech/capabilities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SpeechCapabilitiesInfo | null) => {
        const resolved: SpeechCapabilitiesInfo = data && typeof data.cloudSttV2Configured === 'boolean'
          ? data
          : {
              cloudSttV2Configured: false,
              preferredProvider: 'web_speech_api',
              usesGenerativeAi: false,
            };
        cachedSpeechCapabilities = resolved;
        return resolved;
      })
      .catch(() => ({
        cloudSttV2Configured: false,
        preferredProvider: 'web_speech_api',
        usesGenerativeAi: false,
      }));
  }
  return capabilitiesFetchPromise;
}

interface QuizVoiceRecitationInputProps {
  surahName: string;
  fromAyah: number;
  toAyah: number;
  referenceText: string;
  ayahBoundaries?: { ayahNumber: number; text: string }[];
  acceptableNarrations?: AcceptableNarrationOption[];
  hidePassageText?: boolean;
  quizSubmitted: boolean;
  initialReport?: RecitationAnalysisReport | null;
  onReportReady?: (report: RecitationAnalysisReport) => void;
  onCompleteEvaluation: (
    isCorrect: boolean,
    summaryNote: string,
    report?: RecitationAnalysisReport | null
  ) => void;
  onSwitchToWrite?: () => void;
  subjectMode?: 'quran' | 'hadith';
  maxAllowedConfirmedErrors?: number;
  hideQuizConfirmButtons?: boolean;
}

type LiveProcessingStage =
  | 'idle'
  | 'listening'
  | 'recognized'
  | 'finalizing'
  | 'corrected'
  | 'error';

type ServerWsMessage =
  | { type: 'status'; stage: 'listening' | 'recognized' | 'finalizing' | 'corrected'; wordCount?: number }
  | { type: 'transcript_progress'; wordCount: number; isInterim: boolean; previewText?: string }
  | { type: 'final'; report: RecitationAnalysisReport; elapsedMs?: number }
  | { type: 'error'; code?: string; message: string; recoverable?: boolean };

function formatDurationMMSS(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const secs = (totalSeconds % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
}

function downsampleFloat32To16kInt16(
  input: Float32Array,
  inputSampleRate: number
): Int16Array {
  const targetRate = 16000;
  let samples: Float32Array;
  if (inputSampleRate === targetRate || inputSampleRate <= 0) {
    samples = input;
  } else {
    const ratio = inputSampleRate / targetRate;
    const outputLength = Math.max(1, Math.floor(input.length / ratio));
    samples = new Float32Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += input[j];
        count += 1;
      }
      samples[i] = count > 0 ? sum / count : input[Math.min(start, input.length - 1)];
    }
  }

  const pcm16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm16[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return pcm16;
}

function int16ArrayToBase64(pcm16: Int16Array): string {
  const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function encodePcm16ChunksToWavBlob(chunks: Int16Array[]): Blob {
  const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
  const dataByteLength = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 16000, true); // sample rate
  view.setUint32(28, 32000, true); // byte rate (16000 * 1 * 2)
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      view.setInt16(offset, chunk[i], true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف الصوتي.'));
    reader.readAsDataURL(blob);
  });
}

function getWordOrderStyle(status: RecitationWordOrderItem['status']): {
  boxCls: string;
  subLabel: string;
} {
  switch (status) {
    case 'recognized':
      return {
        boxCls:
          'bg-[#1B6B46]/12 border-[#1B6B46]/40 text-[#133A2A] dark:text-[#6EE7B7]',
        subLabel: 'متعرف عليها',
      };
    case 'uncertain_audio':
      return {
        boxCls:
          'bg-[#C69749]/15 border-[#C69749]/50 text-[#8A6118] dark:text-[#E8C170]',
        subLabel: 'غير مؤكد (لا خصم)',
      };
    case 'missing_forgotten':
      return {
        boxCls:
          'bg-[#B84A39]/14 border-[#B84A39]/50 text-[#9E2A1C] dark:text-[#FCA5A5]',
        subLabel: 'نسيان/نقص محتمل',
      };
    case 'different':
      return {
        boxCls:
          'bg-[#B84A39]/14 border-[#B84A39]/50 text-[#9E2A1C] dark:text-[#FCA5A5]',
        subLabel: 'اختلاف محتمل',
      };
    case 'extra':
      return {
        boxCls:
          'bg-[#D97706]/12 border-[#D97706]/40 text-[#9A5B13] dark:text-[#FCD34D]',
        subLabel: 'كلمة زائدة',
      };
    case 'out_of_order':
      return {
        boxCls:
          'bg-[#D97706]/14 border-[#D97706]/50 text-[#9A5B13] dark:text-[#FCD34D]',
        subLabel: 'اختلاف في الترتيب',
      };
  }
}

const PROCESSING_STEPS: Array<{ key: LiveProcessingStage; label: string }> = [
  { key: 'listening', label: 'جاري الاستماع' },
  { key: 'recognized', label: 'تم التعرف على التلاوة' },
  { key: 'finalizing', label: 'جاري إنهاء التصحيح' },
  { key: 'corrected', label: 'تم التصحيح' },
];

function getStageProgressIndex(stage: LiveProcessingStage): number {
  switch (stage) {
    case 'listening':
      return 0;
    case 'recognized':
      return 1;
    case 'finalizing':
      return 2;
    case 'corrected':
      return 3;
    default:
      return -1;
  }
}

export const QuizVoiceRecitationInput: React.FC<
  QuizVoiceRecitationInputProps
> = ({
  surahName,
  fromAyah,
  toAyah,
  referenceText,
  ayahBoundaries,
  acceptableNarrations,
  hidePassageText = false,
  quizSubmitted,
  initialReport = null,
  onReportReady,
  onCompleteEvaluation,
  onSwitchToWrite,
  subjectMode = 'quran',
  maxAllowedConfirmedErrors = 0,
  hideQuizConfirmButtons = false,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [micPermissionState, setMicPermissionState] = useState<
    'idle' | 'granted' | 'denied'
  >('idle');
  const [processingStage, setProcessingStage] = useState<LiveProcessingStage>(
    initialReport ? 'corrected' : 'idle'
  );
  const [liveWordCount, setLiveWordCount] = useState(0);
  const [livePreviewText, setLivePreviewText] = useState('');
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [fallbackWavBlob, setFallbackWavBlob] = useState<Blob | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [keepAudioConsent, setKeepAudioConsent] = useState(false);
  const [autoDeletedNotice, setAutoDeletedNotice] = useState(false);
  const [analyzingFallback, setAnalyzingFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<RecitationAnalysisReport | null>(
    initialReport
  );
  const {
    isAuthenticated,
    authToken,
    authFetch,
    openVoiceAuthPrompt,
    navigateToAuth,
    activeScreen,
  } = useAuth();
  const [capabilities, setCapabilities] = useState<SpeechCapabilitiesInfo | null>(
    cachedSpeechCapabilities
  );

  // Pre-compile reference target structures cleanly whenever passage changes
  const preparedTargetRef = useRef<ReturnType<typeof prepareReferenceEvaluationTarget> | null>(
    null
  );
  useEffect(() => {
    if (referenceText.trim()) {
      preparedTargetRef.current = prepareReferenceEvaluationTarget({
        referenceText,
        fromAyah,
        toAyah,
        surahName,
        ayahBoundaries,
        subjectMode,
        acceptableNarrations,
      });
    } else {
      preparedTargetRef.current = null;
    }
  }, [
    referenceText,
    fromAyah,
    toAyah,
    surahName,
    ayahBoundaries,
    subjectMode,
    acceptableNarrations,
  ]);

  useEffect(() => {
    void getCachedSpeechCapabilities().then((caps) => {
      if (!unmountedRef.current) setCapabilities(caps);
    });
  }, []);

  // Refs used inside real-time audio & STT callbacks to avoid stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyRef = useRef(false);
  const browserSttRef = useRef<BrowserSpeechController | null>(null);
  const activeEngineRef = useRef<'cloud_stt_v2' | 'web_speech_api'>('web_speech_api');
  const acousticStatsRef = useRef<{ totalFrames: number; activeSpeechFrames: number }>({
    totalFrames: 0,
    activeSpeechFrames: 0,
  });
  const pendingPcmBase64Ref = useRef<string[]>([]);
  const recordedPcm16Ref = useRef<Int16Array[]>([]);
  const keepAudioConsentRef = useRef(keepAudioConsent);
  const stopTimeoutRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const sessionTimingRef = useRef<{
    clickStartAt: number;
    micAndWsReadyAt: number | null;
    firstWordAt: number | null;
    clickStopAt: number | null;
  }>({
    clickStartAt: 0,
    micAndWsReadyAt: null,
    firstWordAt: null,
    clickStopAt: null,
  });

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    keepAudioConsentRef.current = keepAudioConsent;
  }, [keepAudioConsent]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        stopAudioCaptureOnly();
        closeWebSocketSafely();
        setIsRecording(false);
        setProcessingStage('error');
        setErrorMsg(
          'انقطع الاتصال بالإنترنت أثناء التسميع — لم تُصدر نتيجة نهائية. يرجى استعادة الاتصال وإعادة المحاولة.'
        );
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const stopAudioCaptureOnly = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setMicLevel(0);
  };

  const closeWebSocketSafely = () => {
    if (stopTimeoutRef.current) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    wsReadyRef.current = false;
    pendingPcmBase64Ref.current = [];
    if (wsRef.current) {
      const sock = wsRef.current;
      wsRef.current = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      try {
        if (
          sock.readyState === WebSocket.OPEN ||
          sock.readyState === WebSocket.CONNECTING
        ) {
          sock.close();
        }
      } catch {
        // ignore
      }
    }
  };

  const clearTemporaryAudio = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    setIsPlayingPreview(false);
    recordedPcm16Ref.current = [];
    setFallbackWavBlob(null);
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  useEffect(() => {
    setReport(initialReport);
    setProcessingStage(initialReport ? 'corrected' : 'idle');
  }, [initialReport]);

  const stopBrowserRecognizerSafely = () => {
    if (browserSttRef.current) {
      try {
        browserSttRef.current.abort();
      } catch {
        // ignore
      }
      browserSttRef.current = null;
    }
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopAudioCaptureOnly();
      stopBrowserRecognizerSafely();
      closeWebSocketSafely();
      recordedPcm16Ref.current = [];
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, []);

  const handleFinalReportReceived = (finalReport: RecitationAnalysisReport) => {
    if (unmountedRef.current) return;
    const t = sessionTimingRef.current;
    const now = performance.now();
    const enrichedReport: RecitationAnalysisReport = {
      ...finalReport,
      timingMetrics: {
        ...(finalReport.timingMetrics ?? {}),
        ...(t.micAndWsReadyAt !== null && t.clickStartAt > 0
          ? { micAndWsReadyMs: Math.round(t.micAndWsReadyAt - t.clickStartAt) }
          : {}),
        ...(t.firstWordAt !== null && t.clickStartAt > 0
          ? { firstWordMs: Math.round(t.firstWordAt - t.clickStartAt) }
          : {}),
        ...(t.clickStopAt !== null
          ? { totalStopToResultMs: Math.round(now - t.clickStopAt) }
          : {}),
      },
    };
    setReport(enrichedReport);
    setProcessingStage('corrected');
    setErrorMsg(null);
    closeWebSocketSafely();
    onReportReady?.(enrichedReport);

    if (keepAudioConsentRef.current && recordedPcm16Ref.current.length > 0) {
      const wavBlob = encodePcm16ChunksToWavBlob(recordedPcm16Ref.current);
      setFallbackWavBlob(wavBlob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(wavBlob);
      });
      recordedPcm16Ref.current = [];
    } else {
      clearTemporaryAudio();
      setAutoDeletedNotice(true);
    }
  };

  const startRecording = async () => {
    // Strictly block guest microphone / STT access BEFORE requesting mic permission
    if (!isAuthenticated) {
      openVoiceAuthPrompt(onSwitchToWrite);
      return;
    }
    setErrorMsg(null);
    setReport(null);
    setLiveWordCount(0);
    setLivePreviewText('');
    setAutoDeletedNotice(false);
    clearTemporaryAudio();

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setProcessingStage('error');
      setErrorMsg(
        'لا يوجد اتصال بالإنترنت حالياً. يرجى استعادة الاتصال لاستخدام التسميع الصوتي المباشر، أو التبديل إلى الإجابة بالكتابة.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setProcessingStage('error');
      setErrorMsg(
        'المتصفح لا يدعم التقاط الميكروفون حالياً. يمكنك استخدام الإجابة بالكتابة.'
      );
      return;
    }

    const caps = capabilities ?? (await getCachedSpeechCapabilities());
    const useCloudSttV2 = caps.cloudSttV2Configured;

    if (!useCloudSttV2 && !isBrowserSpeechRecognitionSupported()) {
      setProcessingStage('error');
      setErrorMsg(
        'هذا المتصفح لا يدعم التعرف الصوتي المباشر (SpeechRecognition) كما لم تُضف بيانات اعتماد Google Cloud Speech-to-Text V2 على الخادم. يرجى استخدام متصفح Chrome/Edge/Safari أو الإجابة بالكتابة.'
      );
      return;
    }

    activeEngineRef.current = useCloudSttV2 ? 'cloud_stt_v2' : 'web_speech_api';
    acousticStatsRef.current = { totalFrames: 0, activeSpeechFrames: 0 };
    sessionTimingRef.current = {
      clickStartAt: performance.now(),
      micAndWsReadyAt: null,
      firstWordAt: null,
      clickStopAt: null,
    };

    try {
      pendingPcmBase64Ref.current = [];
      recordedPcm16Ref.current = [];
      wsReadyRef.current = false;

      if (useCloudSttV2) {
        // Launch Cloud Speech-to-Text V2 WebSocket concurrently with getUserMedia
        const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const tokenQuery = authToken
          ? `?token=${encodeURIComponent(authToken)}`
          : '';
        const wsUrl = `${wsProtocol}//${window.location.host}/ws/recitation-live${tokenQuery}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (unmountedRef.current) {
            ws.close();
            return;
          }
          ws.send(
            JSON.stringify({
              type: 'start',
              subjectMode,
              surahName,
              fromAyah,
              toAyah,
              referenceText,
              ayahBoundaries,
              acceptableNarrations,
              hidePassageText,
              maxAllowedConfirmedErrors,
            })
          );
          wsReadyRef.current = true;
          if (sessionTimingRef.current.micAndWsReadyAt === null && streamRef.current) {
            sessionTimingRef.current.micAndWsReadyAt = performance.now();
          }
          if (pendingPcmBase64Ref.current.length > 0) {
            const queued = pendingPcmBase64Ref.current;
            pendingPcmBase64Ref.current = [];
            for (const pcmBase64 of queued) {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'audio', pcmBase64 }));
              }
            }
          }
        };

        ws.onmessage = (evt) => {
          if (unmountedRef.current) return;
          let msg: ServerWsMessage;
          try {
            msg = JSON.parse(String(evt.data)) as ServerWsMessage;
          } catch {
            return;
          }

          if (msg.type === 'status') {
            if (msg.stage === 'listening') {
              setProcessingStage((prev) =>
                prev === 'recognized' || prev === 'finalizing' ? prev : 'listening'
              );
            } else if (msg.stage === 'finalizing') {
              setProcessingStage('finalizing');
            }
            return;
          }

          if (msg.type === 'transcript_progress') {
            setLiveWordCount(msg.wordCount);
            if (msg.wordCount > 0) {
              if (sessionTimingRef.current.firstWordAt === null) {
                sessionTimingRef.current.firstWordAt = performance.now();
              }
              setProcessingStage((prev) =>
                prev === 'finalizing' || prev === 'corrected' ? prev : 'recognized'
              );
            }
            if (!hidePassageText && typeof msg.previewText === 'string') {
              setLivePreviewText(msg.previewText);
            }
            return;
          }

          if (msg.type === 'final') {
            handleFinalReportReceived(msg.report);
            return;
          }

          if (msg.type === 'error') {
            stopAudioCaptureOnly();
            setIsRecording(false);
            if (recordedPcm16Ref.current.length > 0) {
              setFallbackWavBlob(encodePcm16ChunksToWavBlob(recordedPcm16Ref.current));
            }
            closeWebSocketSafely();
            setProcessingStage('error');
            setErrorMsg(
              msg.message ||
                'تعذر استكمال التعرف الصوتي المباشر. يمكنك إعادة المحاولة.'
            );
          }
        };

        ws.onerror = () => {
          if (unmountedRef.current) return;
          stopAudioCaptureOnly();
          setIsRecording(false);
          if (recordedPcm16Ref.current.length > 0) {
            setFallbackWavBlob(encodePcm16ChunksToWavBlob(recordedPcm16Ref.current));
          }
          closeWebSocketSafely();
          setProcessingStage('error');
          setErrorMsg(
            'تعذر الاتصال بخدمة Speech-to-Text المباشرة. تحقق من اتصال الإنترنت ثم أعد المحاولة.'
          );
        };

        ws.onclose = () => {
          wsReadyRef.current = false;
        };
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (unmountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        closeWebSocketSafely();
        return;
      }

      setMicPermissionState('granted');
      streamRef.current = stream;
      if (
        (!useCloudSttV2 || wsReadyRef.current) &&
        sessionTimingRef.current.micAndWsReadyAt === null
      ) {
        sessionTimingRef.current.micAndWsReadyAt = performance.now();
      }

      // Start Browser Web Speech API real-time streaming if Cloud STT V2 is not configured
      if (!useCloudSttV2) {
        const controller = createBrowserSpeechRecognizer({
          lang: 'ar-EG',
          onProgress: (snap) => {
            if (unmountedRef.current) return;
            setLiveWordCount(snap.wordCount);
            if (snap.wordCount > 0) {
              if (sessionTimingRef.current.firstWordAt === null) {
                sessionTimingRef.current.firstWordAt = performance.now();
              }
              setProcessingStage((prev) =>
                prev === 'finalizing' || prev === 'corrected' ? prev : 'recognized'
              );
            }
            if (!hidePassageText && snap.fullTranscript) {
              setLivePreviewText(snap.fullTranscript);
            }
          },
          onFatalError: (arabicMsg) => {
            if (unmountedRef.current) return;
            stopAudioCaptureOnly();
            stopBrowserRecognizerSafely();
            setIsRecording(false);
            setProcessingStage('error');
            setErrorMsg(arabicMsg);
          },
        });
        browserSttRef.current = controller;
        controller.start();
      }

      // Capture 16kHz mono audio frames for live level meter, weak-volume detection & optional playback/WS stream
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const src = ctx.createMediaStreamSource(stream);
      sourceNodeRef.current = src;
      const processor = ctx.createScriptProcessor(512, 1, 1);
      processorRef.current = processor;

      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < input.length; i += 4) {
          const abs = Math.abs(input[i]);
          if (abs > peak) peak = abs;
        }
        setMicLevel(Math.min(100, Math.round(peak * 220)));

        acousticStatsRef.current.totalFrames += 1;
        if (peak >= 0.025) {
          acousticStatsRef.current.activeSpeechFrames += 1;
        }

        if (useCloudSttV2 || keepAudioConsentRef.current) {
          const pcm16 = downsampleFloat32To16kInt16(input, ctx.sampleRate);
          if (recordedPcm16Ref.current.length < 9600) {
            recordedPcm16Ref.current.push(pcm16);
          }

          if (useCloudSttV2) {
            const pcmBase64 = int16ArrayToBase64(pcm16);
            const sock = wsRef.current;
            if (sock && wsReadyRef.current && sock.readyState === WebSocket.OPEN) {
              sock.send(JSON.stringify({ type: 'audio', pcmBase64 }));
            } else if (pendingPcmBase64Ref.current.length < 300) {
              pendingPcmBase64Ref.current.push(pcmBase64);
            }
          }
        }
      };

      src.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      setIsRecording(true);
      setProcessingStage('listening');
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch {
      stopAudioCaptureOnly();
      stopBrowserRecognizerSafely();
      closeWebSocketSafely();
      setMicPermissionState('denied');
      setProcessingStage('error');
      setErrorMsg(
        'لم يتم منح إذن استخدام الميكروفون أو تعذر فتحه. يرجى السماح بالوصول للميكروفون من إعدادات المتصفح ثم إعادة المحاولة، أو الانتقال إلى الإجابة بالكتابة.'
      );
    }
  };

  const stopRecording = async () => {
    sessionTimingRef.current.clickStopAt = performance.now();
    stopAudioCaptureOnly();
    setIsRecording(false);
    setProcessingStage('finalizing');

    if (activeEngineRef.current === 'web_speech_api') {
      const controller = browserSttRef.current;
      browserSttRef.current = null;
      const tStopAt = performance.now();
      const snapshot = controller
        ? await controller.stopAndFinalize(420)
        : {
            fullTranscript: '',
            finalizedText: '',
            interimText: '',
            wordCount: 0,
            wordTimings: [],
            firstWordMs: null,
          };
      const asrFinalizeMs = Math.max(0, Math.round(performance.now() - tStopAt));

      if (unmountedRef.current) return;

      const stats = acousticStatsRef.current;
      const isMicWeak =
        stats.totalFrames >= 12 &&
        stats.activeSpeechFrames === 0 &&
        snapshot.wordCount === 0;

      const reportResult = evaluateTranscriptAgainstReference({
        rawTranscript: snapshot.fullTranscript,
        referenceText,
        fromAyah,
        toAyah,
        surahName,
        ayahBoundaries,
        subjectMode,
        acceptableNarrations,
        preparedTarget: preparedTargetRef.current ?? undefined,
        isAcousticVolumeWeak: isMicWeak,
        wordTimings: snapshot.wordTimings,
        sttProvider: 'web_speech_api',
        maxAllowedConfirmedErrors,
      });

      reportResult.timingMetrics = {
        ...(reportResult.timingMetrics ?? {}),
        asrFinalizeMs,
        ...(snapshot.firstWordMs !== null
          ? { firstWordMs: snapshot.firstWordMs }
          : {}),
      };

      handleFinalReportReceived(reportResult);
      return;
    }

    const sock = wsRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      if (pendingPcmBase64Ref.current.length > 0 && wsReadyRef.current) {
        const remaining = pendingPcmBase64Ref.current;
        pendingPcmBase64Ref.current = [];
        for (const pcmBase64 of remaining) {
          sock.send(JSON.stringify({ type: 'audio', pcmBase64 }));
        }
      }
      sock.send(JSON.stringify({ type: 'stop' }));

      // Safety watchdog in case network dropped right on Stop
      stopTimeoutRef.current = window.setTimeout(() => {
        if (unmountedRef.current) return;
        setProcessingStage((curr) => {
          if (curr === 'finalizing') {
            if (recordedPcm16Ref.current.length > 0) {
              setFallbackWavBlob(
                encodePcm16ChunksToWavBlob(recordedPcm16Ref.current)
              );
            }
            closeWebSocketSafely();
            setErrorMsg(
              'استغرق إنهاء البث الصوتي وقتاً أطول من المعتاد بسبب الشبكة. يمكنك المحاولة مجدداً أو استخدام التحليل البديل.'
            );
            return 'error';
          }
          return curr;
        });
      }, 4500);
    } else {
      if (recordedPcm16Ref.current.length > 0) {
        setFallbackWavBlob(encodePcm16ChunksToWavBlob(recordedPcm16Ref.current));
      }
      closeWebSocketSafely();
      setProcessingStage('error');
      setErrorMsg(
        'لم يكن البث المباشر متصلاً عند الإيقاف. يرجى إعادة التسميع أو استخدام التحليل البديل أدناه.'
      );
    }
  };

  const analyzeFallbackClip = async () => {
    if (!isAuthenticated) {
      openVoiceAuthPrompt(onSwitchToWrite);
      return;
    }
    if (!fallbackWavBlob) return;
    setAnalyzingFallback(true);
    setProcessingStage('finalizing');
    setErrorMsg(null);
    try {
      const audioBase64 = await blobToBase64(fallbackWavBlob);
      const res = await authFetch('/api/analyze-recitation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: 'audio/wav',
          subjectMode,
          surahName,
          fromAyah,
          toAyah,
          referenceText,
          ayahBoundaries,
          acceptableNarrations,
          maxAllowedConfirmedErrors,
        }),
      });
      const data = (await res.json()) as RecitationAnalysisReport & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحليل التسجيل الصوتي.');
      }
      setReport(data);
      setProcessingStage('corrected');
      onReportReady?.(data);
      if (!keepAudioConsentRef.current) {
        clearTemporaryAudio();
        setAutoDeletedNotice(true);
      } else {
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(fallbackWavBlob);
        });
      }
    } catch (err) {
      setProcessingStage('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'تعذر الاتصال بخدمة التحليل الصوتي.'
      );
    } finally {
      setAnalyzingFallback(false);
    }
  };

  const togglePlayPreview = () => {
    const el = audioElRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleResetForRerecord = () => {
    stopAudioCaptureOnly();
    stopBrowserRecognizerSafely();
    closeWebSocketSafely();
    setErrorMsg(null);
    setReport(null);
    setLiveWordCount(0);
    setLivePreviewText('');
    setAutoDeletedNotice(false);
    setProcessingStage('idle');
    setSeconds(0);
    clearTemporaryAudio();
  };

  const confidencePct =
    report?.confidenceScore ??
    (report?.audioClarity === 'clear'
      ? 88
      : report?.audioClarity === 'moderate'
        ? 68
        : 35);

  const isUnclearRetryNeeded =
    report?.evaluationStatus === 'unclear_retry_needed' ||
    report?.canFinalizeScore === false;

  const confidenceBadge =
    report?.audioClarity === 'clear'
      ? {
          label: `درجة الثقة في التحليل: عالية (${confidencePct}%)`,
          cls: 'text-[#1B6B46] dark:text-[#6EE7B7]',
        }
      : report?.audioClarity === 'moderate'
        ? {
            label: `درجة الثقة في التحليل: متوسطة (${confidencePct}%)`,
            cls: 'text-[#9C6F21] dark:text-[#D6A954]',
          }
        : {
            label: `درجة الثقة في التحليل: منخفضة (${confidencePct}%) — الصوت غير واضح`,
            cls: 'text-[#B84A39] dark:text-[#FCA5A5]',
          };

  const stageProgressIdx = getStageProgressIndex(processingStage);

  return (
    <div className="space-y-4">
      {!isAuthenticated && (
        <div className="p-4 sm:p-5 rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#C69749]" aria-hidden="true" />
              <span>التسميع الصوتي متاح بعد تسجيل الدخول</span>
            </div>
            <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
              سجل حسابك حتى تتمكن من استخدام الميكروفون وحفظ نتائج تسميعك، أو استمر بالتصفح والاختبار الكتابي كضيف.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateToAuth(activeScreen)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-xs font-bold cursor-pointer"
            >
              تسجيل الدخول
            </button>
            {onSwitchToWrite && (
              <button
                type="button"
                onClick={onSwitchToWrite}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-xs font-bold cursor-pointer"
              >
                إلغاء والعودة إلى السؤال
              </button>
            )}
          </div>
        </div>
      )}

      {/* Microphone Permission & Real-Time Streaming Controls Panel */}
      <div className="p-5 rounded-2xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#DFD6C5] dark:border-[#244736] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm sm:text-base font-bold text-[#133A2A] dark:text-[#F7F3EA] flex items-center gap-2">
              {isRecording ? (
                <span
                  className="inline-block w-3 h-3 rounded-full bg-[#B84A39] animate-pulse"
                  aria-hidden="true"
                />
              ) : (
                <Mic className="w-4 h-4 text-[#C69749]" aria-hidden="true" />
              )}
              <span>
                {isRecording
                  ? subjectMode === 'hadith'
                    ? 'التسميع الصوتي اللحظي نشط — يُحلَّل صوتك أثناء القراءة'
                    : 'التسميع الصوتي اللحظي نشط — يُحلَّل صوتك أثناء التلاوة'
                  : processingStage === 'finalizing'
                    ? 'جاري إنهاء التصحيح ومطابقة النص...'
                    : report
                      ? 'تم التصحيح الفوري — راجع النتيجة أدناه'
                      : 'التسميع الصوتي المباشر (يبدأ التعرف أثناء القراءة لتقليل وقت الانتظار)'}
              </span>
            </div>

            <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4] tabular-nums flex flex-wrap items-center gap-3">
              <span>
                {subjectMode === 'hadith' ? 'مدة التسميع' : 'مدة التلاوة'}:{' '}
                {formatDurationMMSS(seconds)}
              </span>
              {micPermissionState === 'granted' && (
                <span className="text-[#1B6B46] dark:text-[#6EE7B7] font-semibold">
                  الميكروفون مفعّل
                </span>
              )}
              {!isOnline && (
                <span className="text-[#B84A39] dark:text-[#FCA5A5] font-bold inline-flex items-center gap-1">
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>غير متصل بالإنترنت</span>
                </span>
              )}
            </div>
          </div>

          {!quizSubmitted && onSwitchToWrite && (
            <button
              type="button"
              disabled={isRecording || processingStage === 'finalizing' || analyzingFallback}
              onClick={onSwitchToWrite}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>التحويل إلى الكتابة</span>
            </button>
          )}
        </div>

        {/* 4 Explicit Real-Time Processing Stages */}
        {processingStage !== 'idle' && (
          <div
            aria-live="polite"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1"
          >
            {PROCESSING_STEPS.map((step, idx) => {
              const isCompleted = stageProgressIdx > idx || (step.key === 'corrected' && processingStage === 'corrected');
              const isCurrent = stageProgressIdx === idx && processingStage !== 'corrected';
              return (
                <div
                  key={step.key}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    isCompleted
                      ? 'bg-[#1B6B46]/12 border-[#1B6B46]/45 text-[#1B6B46] dark:text-[#6EE7B7]'
                      : isCurrent
                        ? 'bg-[#C69749]/20 border-[#C69749] text-[#133A2A] dark:text-[#F7F3EA]'
                        : 'bg-[#FFFDF9] dark:bg-[#132B20] border-[#E5DEC9] dark:border-[#224434] text-[#8C8373] dark:text-[#9CA3AF]'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : isCurrent ? (
                    step.key === 'finalizing' ? (
                      <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <Radio className="w-3.5 h-3.5 shrink-0 animate-pulse" aria-hidden="true" />
                    )
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-current opacity-40 shrink-0" />
                  )}
                  <span>{step.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Live Recording Level Meter & Non-Leaking Live Recognition Counter */}
        {isRecording && (
          <div className="space-y-2">
            <div className="w-full h-2.5 rounded-full bg-[#E5DEC9] dark:bg-[#173326] overflow-hidden">
              <div
                className="h-full bg-[#B84A39] transition-all duration-100"
                style={{ width: `${Math.max(8, micLevel)}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#9E2A1C] dark:text-[#FCA5A5] font-semibold">
                {processingStage === 'recognized'
                  ? `تم التعرف على التلاوة لحظياً (${liveWordCount} كلمة مسموعة)`
                  : 'جاري الاستماع والتقاط الصوت — ابدأ التلاوة الآن'}
              </span>
              <span className="text-[#6B6254] dark:text-[#BFB6A4]">
                اضغط «إيقاف التسجيل» ليصدر التصحيح فوراً
              </span>
            </div>

            {/* Strict Non-Reveal: Only preview live text when passage is NOT hidden */}
            {!hidePassageText && livePreviewText && (
              <div
                dir="rtl"
                className="p-3 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#E5DEC9] dark:border-[#224434] font-quran text-xl leading-[2.2] text-[#1A2A22] dark:text-[#F7F3EA]"
              >
                {livePreviewText}
              </div>
            )}
          </div>
        )}

        {/* Primary Recording Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!isRecording &&
            processingStage !== 'finalizing' &&
            !quizSubmitted &&
            !report && (
              <button
                type="button"
                disabled={analyzingFallback}
                onClick={() => void startRecording()}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>بدء التسجيل</span>
              </button>
            )}

          {isRecording && (
            <button
              type="button"
              onClick={() => void stopRecording()}
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#B84A39] hover:bg-[#9E3C2D] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Square className="w-4 h-4" aria-hidden="true" />
              <span>إيقاف التسجيل ({formatDurationMMSS(seconds)})</span>
            </button>
          )}

          {processingStage === 'finalizing' && (
            <div className="min-h-[46px] px-4 py-2 rounded-xl bg-[#C69749]/20 text-[#133A2A] dark:text-[#F7F3EA] text-sm font-bold inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>جاري إنهاء التصحيح...</span>
            </div>
          )}

          {!isRecording &&
            processingStage === 'error' &&
            fallbackWavBlob &&
            !quizSubmitted && (
              <button
                type="button"
                disabled={analyzingFallback}
                onClick={() => void analyzeFallbackClip()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#C69749] hover:bg-[#B38538] text-[#133A2A] text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {analyzingFallback ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                )}
                <span>تحليل الصوت الملتقط عبر المسار الاحتياطي</span>
              </button>
            )}

          {!isRecording &&
            processingStage !== 'finalizing' &&
            report &&
            !quizSubmitted && (
              <button
                type="button"
                disabled={analyzingFallback}
                onClick={() => {
                  handleResetForRerecord();
                  void startRecording();
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>إعادة التسميع الصوتي</span>
              </button>
            )}
        </div>

        {/* Optional Audio Player Shown ONLY If User Opted Into Temporary Retention */}
        {audioUrl && !isRecording && (
          <div className="pt-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={togglePlayPreview}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isPlayingPreview ? (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إيقاف الاستماع</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>الاستماع إلى نسختك المؤقتة</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={clearTemporaryAudio}
                className="text-xs font-semibold text-[#9E2A1C] dark:text-[#FCA5A5] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>حذف النسخة الصوتية الآن</span>
              </button>
            </div>
            <audio
              ref={audioElRef}
              controls
              src={audioUrl}
              onPlay={() => setIsPlayingPreview(true)}
              onPause={() => setIsPlayingPreview(false)}
              onEnded={() => setIsPlayingPreview(false)}
              className="w-full h-10"
            />
          </div>
        )}

        {/* Privacy Assurance & Optional Temporary Keep Toggle (Unchecked by Default) */}
        <div className="p-3.5 rounded-xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#E5DEC9] dark:border-[#224434] space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-[#133A2A] dark:text-[#D6A954]">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>خصوصية الصوت والبث الآمن</span>
          </div>
          <p className="text-[#5C665E] dark:text-[#BFB6A4] leading-relaxed">
            يُعالج صوتك لحظياً أثناء القراءة دون حفظه أو تخزينه على الخادم، وتُمسح بيانات الصوت من الذاكرة المؤقتة فور انتهاء التصحيح ما لم تختر الاحتفاظ بنسخة مؤقتة أدناه.
          </p>
          {!quizSubmitted && (
            <label className="flex items-center gap-2 cursor-pointer select-none text-[#1A2A22] dark:text-[#F7F3EA]">
              <input
                type="checkbox"
                checked={keepAudioConsent}
                onChange={(e) => setKeepAudioConsent(e.target.checked)}
                className="w-4 h-4 accent-[#C69749]"
              />
              <span>أرغب بالاحتفاظ بنسخة مؤقتة في هذه الجلسة للاستماع بعد التصحيح</span>
            </label>
          )}
        </div>

        {autoDeletedNotice && (
          <div className="text-xs font-semibold text-[#1B6B46] dark:text-[#6EE7B7] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>لم يُحتفظ بأي ملف صوتي بعد اكتمال التصحيح حفاظاً على خصوصيتك.</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-[#B84A39]/12 border border-[#B84A39]/35 text-[#9E2A1C] dark:text-[#FCA5A5] text-xs sm:text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Instant Voice Analysis Report */}
      {report && (
        <div className="p-5 rounded-2xl bg-[#FFFDF9] dark:bg-[#132B20] border border-[#C69749] space-y-5">
          {/* Header: Final Verdict & Confidence */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECE4D4] dark:border-[#214232] pb-4">
            <div className="space-y-1">
              <div className={`text-sm sm:text-base font-bold ${confidenceBadge.cls}`}>
                {confidenceBadge.label}
              </div>
              <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
                {report.clarityNote}
              </p>
            </div>

            {!isUnclearRetryNeeded &&
              typeof report.memorizationScorePct === 'number' && (
                <div className="flex flex-wrap items-center gap-2">
                  {typeof report.confirmedErrorCount === 'number' && (
                    <div className="px-3.5 py-2 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] text-center tabular-nums">
                      <div className="text-[11px] text-[#6B6254] dark:text-[#BFB6A4]">
                        الأخطاء المؤكدة
                      </div>
                      <div
                        className={`text-lg font-bold ${
                          report.confirmedErrorCount <=
                          (report.maxAllowedConfirmedErrors ?? 0)
                            ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                            : 'text-[#B84A39] dark:text-[#FCA5A5]'
                        }`}
                      >
                        {report.confirmedErrorCount}
                        {typeof report.maxAllowedConfirmedErrors === 'number' &&
                        report.maxAllowedConfirmedErrors > 0
                          ? ` / ${report.maxAllowedConfirmedErrors}`
                          : ''}
                      </div>
                    </div>
                  )}
                  <div className="px-4 py-2 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] text-center tabular-nums">
                    <div className="text-[11px] text-[#6B6254] dark:text-[#BFB6A4]">
                      نتيجة تقييم الحفظ
                    </div>
                    <div
                      className={`text-xl font-bold ${
                        report.evaluationStatus === 'passed'
                          ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                          : 'text-[#9C6F21] dark:text-[#D6A954]'
                      }`}
                    >
                      {report.memorizationScorePct}%
                    </div>
                  </div>
                </div>
              )}
          </div>

          {/* Unclear Audio Retry Guard Notice */}
          {isUnclearRetryNeeded && (
            <div className="p-4 rounded-xl bg-[#C69749]/15 border border-[#C69749] space-y-3">
              <div className="flex items-start gap-2 text-sm font-bold text-[#8A6118] dark:text-[#E8C170]">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  لم يتم التأكد من الصوت بدرجة كافية — لم تُخصم أي درجات ولم تصدر نتيجة نهائية
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#E5DDCC] leading-relaxed">
                لا نحتسب عدم وضوح التسجيل خطأً في حفظك. يُرجى إعادة قراءة المقطع بصوت أوضح وبعيداً عن الضوضاء للمطابقة الدقيقة.
              </p>
              {!quizSubmitted && (
                <button
                  type="button"
                  onClick={() => {
                    handleResetForRerecord();
                    void startRecording();
                  }}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#133A2A] hover:bg-[#1B4D38] dark:bg-[#C69749] dark:text-[#133A2A] text-[#F7F3EA] text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Mic className="w-4 h-4" aria-hidden="true" />
                  <span>إعادة التسميع المباشر</span>
                </button>
              )}
            </div>
          )}

          {/* Final Success Banner (Strict Non-Reveal When hidePassageText=true) */}
          {!isUnclearRetryNeeded && report.evaluationStatus === 'passed' && (
            <div className="p-4 rounded-xl bg-[#1B6B46]/12 border border-[#1B6B46]/40 text-sm sm:text-base font-bold text-[#1B6B46] dark:text-[#6EE7B7] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>تم التسميع بنجاح</span>
            </div>
          )}

          {/* Completion, End-Reach & Stop Position Summary */}
          {!isUnclearRetryNeeded && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
              <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                  هل أكمل المقطع المطلوب؟
                </div>
                <div
                  className={`font-bold mt-1 ${
                    report.completedPassage
                      ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                      : 'text-[#9E2A1C] dark:text-[#FCA5A5]'
                  }`}
                >
                  {report.completedPassage
                    ? 'نعم، أُكمل المقطع المطلوب'
                    : 'لا، يوجد نقص أو عدم إكمال في المقطع'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                  هل وصل إلى نهاية المقطع؟
                </div>
                <div
                  className={`font-bold mt-1 ${
                    report.reachedPassageEnd
                      ? 'text-[#1B6B46] dark:text-[#6EE7B7]'
                      : 'text-[#9C6F21] dark:text-[#D6A954]'
                  }`}
                >
                  {report.reachedPassageEnd
                    ? subjectMode === 'hadith'
                      ? 'نعم، وصل إلى نهاية الحديث المطلوب'
                      : `نعم، وصل إلى نهاية المقطع (الآية ${toAyah})`
                    : 'لا، توقف قبل نهاية المقطع'}
                </div>
              </div>

              <div className="sm:col-span-2 p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                <div className="text-xs text-[#6B6254] dark:text-[#BFB6A4]">
                  الموضع الذي توقف عنده:
                </div>
                <div className="font-bold text-[#133A2A] dark:text-[#F7F3EA] mt-1">
                  {report.stoppedAtDescription ||
                    (report.reachedPassageEnd
                      ? subjectMode === 'hadith'
                        ? 'وصل إلى نهاية متن الحديث المطلوب.'
                        : `وصل إلى نهاية المقطع المطلوب (الآية ${toAyah}).`
                      : 'لم يُستكمل المقطع حتى نهايته.')}
                </div>
              </div>
            </div>
          )}

          {/* Full Transcript & Word Sequence Shown ONLY When NOT a Hidden-Passage Memory Test */}
          {!hidePassageText && (
            <>
              <div className="p-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-1.5">
                <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954]">
                  ١. الآيات / النص الذي تم تسميعه:
                </div>
                <p
                  dir="rtl"
                  className="font-quran text-2xl leading-[2.35] text-[#1A2A22] dark:text-[#F7F3EA]"
                >
                  {report.transcribedText || 'لم يتم استخراج نص واضح.'}
                </p>
              </div>

              {report.wordOrderComparison &&
                report.wordOrderComparison.length > 0 && (
                  <div className="p-4 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434] space-y-3">
                    <div className="text-xs font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                      ٢. مقارنة الكلمات وترتيبها مع النص القرآني الصحيح:
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {report.wordOrderComparison.map((item, idx) => {
                        const style = getWordOrderStyle(item.status);
                        return (
                          <div
                            key={`wo-${idx}-${item.expectedWord}-${item.heardWord}`}
                            className={`px-2.5 py-1.5 rounded-xl border text-center ${style.boxCls}`}
                          >
                            <div
                              dir="rtl"
                              className="font-quran text-lg sm:text-xl leading-relaxed"
                            >
                              {item.expectedWord || item.heardWord}
                            </div>
                            <div className="text-[10px] font-bold opacity-85">
                              {style.subLabel}
                              {item.status === 'different' && item.heardWord
                                ? ` (سُمعت: ${item.heardWord})`
                                : ''}
                            </div>
                            {(typeof item.confidence === 'number' ||
                              typeof item.startMs === 'number') && (
                              <div className="text-[9px] opacity-70 tabular-nums mt-0.5">
                                {typeof item.confidence === 'number'
                                  ? `ثقة ${Math.round(item.confidence * 100)}%`
                                  : ''}
                                {typeof item.confidence === 'number' &&
                                typeof item.startMs === 'number'
                                  ? ' · '
                                  : ''}
                                {typeof item.startMs === 'number'
                                  ? `${(item.startMs / 1000).toFixed(1)}ث`
                                  : ''}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
            </>
          )}

          {/* Independent Memorization Breakdown */}
          <div className="space-y-2">
            <div className="text-xs sm:text-sm font-bold text-[#133A2A] dark:text-[#F7F3EA] flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#C69749]" aria-hidden="true" />
              <span>
                {hidePassageText
                  ? subjectMode === 'hadith'
                    ? 'تفاصيل الأخطاء والكلمات الناقصة (دون كشف متن الحديث كاملًا)'
                    : 'تفاصيل الأخطاء والكلمات الناقصة (دون كشف الآيات كاملة)'
                  : subjectMode === 'hadith'
                    ? 'تقييم حفظ الحديث (الكلمات وترتيبها دون خلط الروايات)'
                    : 'تقييم الحفظ المستقل (الكلمات والحروف وترتيب الآيات)'}
              </span>
            </div>

            {report.memorizationSummary && (
              <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
                {report.memorizationSummary}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                <div className="text-xs font-bold text-[#1B6B46] dark:text-[#6EE7B7] mb-1.5 tabular-nums">
                  الكلمات الصحيحة المتعرف عليها ({report.recognizedWords.length})
                </div>
                {hidePassageText ? (
                  <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0] tabular-nums">
                    تم التحقق من نطق {report.recognizedWords.length} كلمة بالترتيب الصحيح من ذاكرتك (مخفية حفاظاً على اختبار الحفظ).
                  </p>
                ) : (
                  <p
                    dir="rtl"
                    className="font-quran text-xl leading-[2.2] text-[#1A2A22] dark:text-[#F7F3EA]"
                  >
                    {report.recognizedWords.length > 0
                      ? report.recognizedWords.join(' · ')
                      : 'لا توجد كلمات مؤكدة بعد.'}
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                <div className="text-xs font-bold text-[#9C6F21] dark:text-[#D6A954] mb-1.5 flex items-center gap-1 tabular-nums">
                  <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    كلمات غير واضحة صوتياً — لا تُخصم ({report.unclearWords.length})
                  </span>
                </div>
                {hidePassageText ? (
                  <p className="text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0] tabular-nums">
                    {report.unclearWords.length > 0
                      ? `توجد ${report.unclearWords.length} كلمة لم يتضح صوتها ولم تُخصم من درجتك.`
                      : 'جميع الكلمات المسموعة كانت واضحة.'}
                  </p>
                ) : (
                  <p
                    dir="rtl"
                    className="font-quran text-xl leading-[2.2] text-[#1A2A22] dark:text-[#F7F3EA]"
                  >
                    {report.unclearWords.length > 0
                      ? report.unclearWords.join(' · ')
                      : 'جميع الكلمات سُمعت بوضوح.'}
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                <div className="text-xs font-bold text-[#9E2A1C] dark:text-[#FCA5A5] mb-1.5 tabular-nums">
                  الكلمات التي أخطأ فيها ومواضعها (
                  {report.mistakesWithPositions?.length ??
                    report.potentialDifferences.length}
                  )
                </div>
                {(report.mistakesWithPositions?.length ??
                  report.potentialDifferences.length) === 0 ? (
                  <p className="text-xs sm:text-sm text-[#5C665E] dark:text-[#BFB6A4]">
                    لم تُرصد أخطاء في الكلمات المسموعة.
                  </p>
                ) : report.mistakesWithPositions &&
                  report.mistakesWithPositions.length > 0 ? (
                  <ul className="space-y-1.5 text-xs sm:text-sm">
                    {report.mistakesWithPositions.map((m, i) => (
                      <li key={`${m.positionLabel}-${i}`}>
                        <span className="font-semibold text-[#6B6254] dark:text-[#BFB6A4]">
                          {m.positionLabel}:
                        </span>{' '}
                        <span className="font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                          الصحيح «{m.expectedWord}»
                        </span>
                        {m.heardAs ? ` · المسموع «${m.heardAs}»` : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="space-y-1.5 text-xs sm:text-sm">
                    {report.potentialDifferences.map((d, i) => (
                      <li key={`${d.expectedWord}-${i}`}>
                        <span className="font-bold">الصحيح: «{d.expectedWord}»</span> ·{' '}
                        <span>المسموع: «{d.heardAs || '—'}»</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#F7F3EA] dark:bg-[#0F241A] border border-[#E5DEC9] dark:border-[#224434]">
                <div className="text-xs font-bold text-[#9E2A1C] dark:text-[#FCA5A5] mb-1.5 tabular-nums">
                  الكلمات التي نسيها القارئ (
                  {report.forgottenWithPositions?.length ??
                    report.forgottenWords?.length ??
                    0}
                  )
                </div>
                {report.forgottenWithPositions &&
                report.forgottenWithPositions.length > 0 ? (
                  <ul className="space-y-1.5 text-xs sm:text-sm">
                    {report.forgottenWithPositions.map((f, idx) => (
                      <li key={`${f.positionLabel}-${idx}`}>
                        <span className="font-semibold text-[#6B6254] dark:text-[#BFB6A4]">
                          {f.positionLabel}:
                        </span>{' '}
                        <span className="font-quran text-lg font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                          {f.expectedWord}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs sm:text-sm text-[#5C665E] dark:text-[#BFB6A4]">
                    {report.forgottenWords && report.forgottenWords.length > 0
                      ? report.forgottenWords.join(' · ')
                      : 'لم يُرصد نسيان كلمات مؤكدة.'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Independent Tajweed Notice (Quran only) */}
          {subjectMode !== 'hadith' && (
            <div className="p-4 rounded-xl bg-[#F4EDE0] dark:bg-[#173326] border border-[#DFD6C5] dark:border-[#244736] space-y-2">
              <div className="text-xs sm:text-sm font-bold text-[#133A2A] dark:text-[#D6A954] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>تقييم التجويد المستقل</span>
              </div>
              <p className="text-xs text-[#46524B] dark:text-[#D8D0C0] leading-relaxed">
                {report.tajweedSectionNote ||
                  'التعرّف الفوري على الكلمات يقيس صحة الحفظ وترتيب الآيات فقط ولا يغني عن المراجعة البشرية لأحكام التجويد.'}
              </p>
              {report.tajweedInitialNotes.length > 0 && (
                <ul className="list-disc pr-5 space-y-1 text-xs sm:text-sm text-[#1A2A22] dark:text-[#F7F3EA]">
                  {report.tajweedInitialNotes.map((note, idx) => (
                    <li key={`tj-${idx}`}>{note}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {report.readingTips.length > 0 && (
            <div className="space-y-1 text-xs sm:text-sm text-[#46524B] dark:text-[#D8D0C0]">
              <div className="font-bold text-[#133A2A] dark:text-[#F7F3EA]">
                نصائح للتثبيت والتحسين:
              </div>
              <ul className="list-disc pr-5 space-y-1">
                {report.readingTips.map((tip, i) => (
                  <li key={`tip-${i}`}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Single-Attempt Quiz Outcome Confirmation Controls */}
      {!quizSubmitted && !hideQuizConfirmButtons && report && !isUnclearRetryNeeded && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {report.evaluationStatus === 'passed' ? (
            <button
              type="button"
              onClick={() =>
                onCompleteEvaluation(
                  true,
                  report.memorizationSummary ||
                    `تم التسميع الصوتي بنجاح (${report.memorizationScorePct ?? 100}%).`,
                  report
                )
              }
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#1B6B46] hover:bg-[#155739] text-white font-bold text-sm sm:text-base inline-flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>اعتماد نتيجة التسميع الصوتي (إجابة صحيحة)</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  onCompleteEvaluation(
                    false,
                    report.memorizationSummary ||
                      'تسميع صوتي يحتاج لمراجعة وتثبيت المواضع المختلفة أو الناقصة.',
                    report
                  )
                }
                className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#B84A39] hover:bg-[#9E3C2D] text-white font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>اعتماد النتيجة وإضافة الموضع للمراجعة</span>
              </button>

              {report.audioClarity !== 'clear' && (
                <button
                  type="button"
                  onClick={() =>
                    onCompleteEvaluation(
                      true,
                      'تم تأكيد التسميع الصوتي (مع مراعاة عدم وضوح بعض الكلمات آلياً).',
                      report
                    )
                  }
                  className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1B6B46] hover:bg-[#155739] text-white font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>قرأت الآيات صحيحة — اعتماد الإجابة</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  handleResetForRerecord();
                  void startRecording();
                }}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#EFE8D8] hover:bg-[#E4DAC4] dark:bg-[#1B3A2C] text-[#133A2A] dark:text-[#F7F3EA] font-bold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>إعادة التسميع للتأكد قبل الاعتماد</span>
              </button>
            </>
          )}
        </div>
      )}

      {!quizSubmitted && !report && !isRecording && processingStage === 'idle' && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B6254] dark:text-[#BFB6A4]">
          <span>
            اضغط «بدء التسجيل» وابدأ القراءة مباشرة؛ يتعرف التطبيق على التلاوة أثناء حديثك وتظهر النتيجة فور الضغط على الإيقاف.
          </span>
        </div>
      )}
    </div>
  );
};
