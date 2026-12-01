import { evaluateTranscriptAgainstReference } from '../src/utils/recitationEvaluator.ts';
import { AcousticNoiseTracker } from './liveRecitationSocket.ts';
import { recognizeAudioViaCloudSpeechV2 } from './speechToTextV2.ts';
import type {
  AcceptableNarrationOption,
  RecitationAnalysisReport,
} from '../src/types.ts';

const ALLOWED_AUDIO_MIME_PREFIXES = [
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/aac',
];

const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB transient limit

export function isSupportedAudioMimeType(mimeType: string): boolean {
  const baseMime = mimeType.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIME_PREFIXES.includes(baseMime);
}

export function estimateBase64ByteLength(base64Str: string): number {
  const trimmed = base64Str.trim();
  const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
  return Math.floor((trimmed.length * 3) / 4) - padding;
}

export interface AnalyzeRecitationInput {
  audioBase64: string;
  mimeType: string;
  subjectMode?: 'quran' | 'hadith';
  surahNumber?: number;
  surahName: string;
  fromAyah: number;
  toAyah: number;
  referenceText: string;
  ayahBoundaries?: { ayahNumber: number; text: string }[];
  acceptableNarrations?: AcceptableNarrationOption[];
  maxAllowedConfirmedErrors?: number;
}

function analyzeWavAcoustics(
  audioBase64: string,
  mimeType: string
): { hasNoise: boolean; isVolumeWeak: boolean } {
  if (!mimeType.toLowerCase().includes('wav')) {
    return { hasNoise: false, isVolumeWeak: false };
  }
  try {
    const buf = Buffer.from(audioBase64, 'base64');
    if (buf.length <= 44) return { hasNoise: false, isVolumeWeak: true };
    const pcmSlice = buf.subarray(44);
    const tracker = new AcousticNoiseTracker();
    tracker.feedPcm16Buffer(pcmSlice);
    return {
      hasNoise: tracker.hasSustainedNoiseSegment(),
      isVolumeWeak: tracker.isOverallVolumeWeak(),
    };
  } catch {
    return { hasNoise: false, isVolumeWeak: false };
  }
}

/**
 * Non-generative Speech-to-Text V2 recitation analyzer (zero Gemini / zero LLM).
 * Transcribes Arabic speech with word timings & confidence, then evaluates
 * deterministically against the targeted reference passage.
 */
export async function analyzeRecitationAudio(
  input: AnalyzeRecitationInput
): Promise<RecitationAnalysisReport> {
  const tStart = Date.now();
  const {
    audioBase64,
    mimeType,
    subjectMode = 'quran',
    surahNumber,
    surahName,
    fromAyah,
    toAyah,
    referenceText,
    ayahBoundaries,
    acceptableNarrations,
    maxAllowedConfirmedErrors = 0,
  } = input;

  if (!isSupportedAudioMimeType(mimeType)) {
    throw new Error('صيغة الملف الصوتي غير مدعومة.');
  }

  const byteLen = estimateBase64ByteLength(audioBase64);
  if (byteLen <= 128 || byteLen > MAX_AUDIO_BYTES) {
    throw new Error(
      byteLen <= 128
        ? 'التسجيل الصوتي قصير جداً أو فارغ. يرجى المحاولة مرة أخرى.'
        : 'حجم التسجيل الصوتي يتجاوز الحد المسموح (15 ميجابايت).'
    );
  }

  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  const audioBuffer = Buffer.from(audioBase64, 'base64');
  const acoustics = analyzeWavAcoustics(audioBase64, cleanMime);

  const sttResult = await recognizeAudioViaCloudSpeechV2({
    audioBuffer,
    mimeType: cleanMime,
    referenceText,
  });

  const asrMs = Math.max(0, Date.now() - tStart);

  const report = evaluateTranscriptAgainstReference({
    rawTranscript: sttResult.transcript,
    referenceText,
    fromAyah,
    toAyah,
    surahNumber,
    surahName,
    ayahBoundaries,
    subjectMode,
    acceptableNarrations,
    hasAcousticUnclearSegment: acoustics.hasNoise,
    isAcousticVolumeWeak: acoustics.isVolumeWeak,
    wordTimings: sttResult.wordTimings,
    sttProvider: 'cloud_stt_v2',
    maxAllowedConfirmedErrors,
  });

  report.timingMetrics = {
    ...(report.timingMetrics ?? {}),
    asrFinalizeMs: asrMs,
    totalStopToResultMs: Math.max(0, Date.now() - tStart),
  };

  return report;
}
