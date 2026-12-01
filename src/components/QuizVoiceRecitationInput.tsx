import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Keyboard,
  Loader2,
  Mic,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ShieldCheck,
  Square,
  Trash2,
  WifiOff,
} from 'lucide-react';
import {
  AcceptableNarrationOption,
  RecitationAnalysisReport,
} from '../types';
import {
  blobToBase64,
  downsampleFloat32To16kInt16,
  encodePcm16ChunksToWavBlob,
  formatDurationMMSS,
  int16ArrayToBase64,
} from '../utils/audioPcmUtils';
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
import { VoiceRecitationReportPanel } from './VoiceRecitationReportPanel';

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
  surahNumber?: number;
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
  surahNumber,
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
        surahNumber,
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
    surahNumber,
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
              ...(typeof surahNumber === 'number' ? { surahNumber } : {}),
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
        surahNumber,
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
          ...(typeof surahNumber === 'number' ? { surahNumber } : {}),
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

      {/* Instant Voice Analysis Report & Confirmation Controls */}
      {report && (
        <VoiceRecitationReportPanel
          report={report}
          subjectMode={subjectMode}
          toAyah={toAyah}
          hidePassageText={hidePassageText}
          quizSubmitted={quizSubmitted}
          hideQuizConfirmButtons={hideQuizConfirmButtons}
          onRerecord={() => {
            handleResetForRerecord();
            void startRecording();
          }}
          onCompleteEvaluation={onCompleteEvaluation}
        />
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
