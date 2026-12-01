import fs from 'fs';
import { v2, type protos } from '@google-cloud/speech';
import type { RecognizedWordTiming } from '../src/types.ts';
import { buildTargetedPhraseHints } from '../src/utils/quranPageUtils.ts';

export interface SpeechCapabilitiesResponse {
  cloudSttV2Configured: boolean;
  preferredProvider: 'cloud_stt_v2' | 'web_speech_api';
  usesGenerativeAi: false;
  languageCodes: string[];
  supportsWordTimings: boolean;
  supportsWordConfidence: boolean;
}

export interface SttV2StreamingCallbacks {
  onReady?: () => void;
  onInterimTranscript?: (text: string) => void;
  onFinalSegment?: (text: string, words: RecognizedWordTiming[]) => void;
  onEnd?: () => void;
  onError?: (err: Error) => void;
}

export interface SttV2StreamingSession {
  sendAudioPcm16: (pcmBuffer: Buffer) => void;
  endAudio: () => void;
  close: () => void;
}

function parseJsonCredentialsEnv():
  | { client_email?: string; private_key?: string; project_id?: string }
  | undefined {
  const raw = process.env.GOOGLE_CLOUD_SPEECH_CREDENTIALS_JSON?.trim();
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as {
      client_email?: string;
      private_key?: string;
      project_id?: string;
    };
  } catch {
    return undefined;
  }
}

export function resolveSpeechV2ProjectId(): string | null {
  const explicit =
    process.env.GOOGLE_CLOUD_SPEECH_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCLOUD_PROJECT?.trim();
  if (explicit) return explicit;

  const jsonCreds = parseJsonCredentialsEnv();
  if (jsonCreds?.project_id) return jsonCreds.project_id;

  const credsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (credsPath && fs.existsSync(credsPath)) {
    try {
      const fileJson = JSON.parse(fs.readFileSync(credsPath, 'utf8')) as {
        project_id?: string;
      };
      if (fileJson.project_id) return fileJson.project_id;
    } catch {
      // ignore malformed file
    }
  }
  return null;
}

export function isCloudSpeechV2Configured(): boolean {
  const projectId = resolveSpeechV2ProjectId();
  if (!projectId) return false;
  const hasJsonCreds = Boolean(parseJsonCredentialsEnv());
  const credsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  const hasCredsFile = Boolean(credsPath && fs.existsSync(credsPath));
  return hasJsonCreds || hasCredsFile;
}

export function getSpeechCapabilities(): SpeechCapabilitiesResponse {
  const cloudSttV2Configured = isCloudSpeechV2Configured();
  return {
    cloudSttV2Configured,
    preferredProvider: cloudSttV2Configured ? 'cloud_stt_v2' : 'web_speech_api',
    usesGenerativeAi: false,
    languageCodes: ['ar-EG', 'ar-SA'],
    supportsWordTimings: true,
    supportsWordConfidence: true,
  };
}

let cachedV2Client: v2.SpeechClient | null = null;

function getSpeechV2Client(): v2.SpeechClient {
  if (cachedV2Client) return cachedV2Client;
  const location =
    process.env.GOOGLE_CLOUD_SPEECH_LOCATION?.trim() || 'global';
  const apiEndpoint =
    location !== 'global' ? `${location}-speech.googleapis.com` : undefined;
  const credentials = parseJsonCredentialsEnv();
  cachedV2Client = new v2.SpeechClient({
    ...(apiEndpoint ? { apiEndpoint } : {}),
    ...(credentials ? { credentials } : {}),
  });
  return cachedV2Client;
}

function durationToMs(
  d?: protos.google.protobuf.IDuration | null
): number | undefined {
  if (!d) return undefined;
  const secs = Number(d.seconds ?? 0);
  const nanos = Number(d.nanos ?? 0);
  if (!Number.isFinite(secs) || !Number.isFinite(nanos)) return undefined;
  return Math.max(0, Math.round(secs * 1000 + nanos / 1e6));
}

function buildV2RecognitionConfig(
  referenceText: string,
  sampleRateHertz = 16000,
  encoding: 'LINEAR16' | 'AUTO' = 'LINEAR16'
): protos.google.cloud.speech.v2.IRecognitionConfig {
  const location =
    process.env.GOOGLE_CLOUD_SPEECH_LOCATION?.trim() || 'global';
  const model =
    process.env.GOOGLE_CLOUD_SPEECH_MODEL?.trim() ||
    (location === 'global' ? 'latest_long' : 'chirp_2');

  const hints = buildTargetedPhraseHints(referenceText, 160);
  const adaptation: protos.google.cloud.speech.v2.ISpeechAdaptation | undefined =
    hints.length > 0
      ? {
          phraseSets: [
            {
              inlinePhraseSet: {
                phrases: hints.map((value) => ({ value, boost: 8 })),
              },
            },
          ],
        }
      : undefined;

  return {
    ...(encoding === 'LINEAR16'
      ? {
          explicitDecodingConfig: {
            encoding: 'LINEAR16',
            sampleRateHertz,
            audioChannelCount: 1,
          },
        }
      : { autoDecodingConfig: {} }),
    languageCodes: ['ar-EG', 'ar-SA'],
    model,
    features: {
      enableWordTimeOffsets: true,
      enableWordConfidence: true,
      enableAutomaticPunctuation: false,
    },
    ...(adaptation ? { adaptation } : {}),
  };
}

function extractWordTimings(
  alt?: protos.google.cloud.speech.v2.ISpeechRecognitionAlternative | null,
  isFinal = true
): RecognizedWordTiming[] {
  const words = alt?.words ?? [];
  const segmentConf =
    typeof alt?.confidence === 'number' && alt.confidence > 0
      ? alt.confidence
      : undefined;

  const result: RecognizedWordTiming[] = [];
  for (const w of words) {
    const token = (w.word ?? '').trim();
    if (!token) continue;
    const wordConf =
      typeof w.confidence === 'number' && w.confidence > 0
        ? w.confidence
        : segmentConf;
    result.push({
      word: token,
      ...(wordConf !== undefined ? { confidence: wordConf } : {}),
      ...(w.startOffset ? { startMs: durationToMs(w.startOffset) } : {}),
      ...(w.endOffset ? { endMs: durationToMs(w.endOffset) } : {}),
      isFinal,
    });
  }
  return result;
}

export function createCloudSpeechV2StreamingSession(params: {
  referenceText: string;
  callbacks: SttV2StreamingCallbacks;
}): SttV2StreamingSession {
  const projectId = resolveSpeechV2ProjectId();
  if (!projectId || !isCloudSpeechV2Configured()) {
    throw new Error(
      'بيانات اعتماد Google Cloud Speech-to-Text V2 غير مهيأة على الخادم.'
    );
  }

  const location =
    process.env.GOOGLE_CLOUD_SPEECH_LOCATION?.trim() || 'global';
  const recognizerId =
    process.env.GOOGLE_CLOUD_SPEECH_RECOGNIZER?.trim() || '_';
  const recognizerName = `projects/${projectId}/locations/${location}/recognizers/${recognizerId}`;

  const client = getSpeechV2Client();
  const recognizeStream = client._streamingRecognize();

  let streamClosed = false;
  let audioEnded = false;

  const initRequest: protos.google.cloud.speech.v2.IStreamingRecognizeRequest =
    {
      recognizer: recognizerName,
      streamingConfig: {
        config: buildV2RecognitionConfig(params.referenceText, 16000, 'LINEAR16'),
        streamingFeatures: {
          interimResults: true,
          enableVoiceActivityEvents: true,
        },
      },
    };

  recognizeStream.on(
    'data',
    (resp: protos.google.cloud.speech.v2.IStreamingRecognizeResponse) => {
      if (streamClosed || !resp.results) return;
      for (const result of resp.results) {
        const alt = result.alternatives?.[0];
        if (!alt?.transcript) continue;
        const text = alt.transcript.trim();
        if (!text) continue;

        if (result.isFinal) {
          const words = extractWordTimings(alt, true);
          params.callbacks.onFinalSegment?.(text, words);
        } else {
          params.callbacks.onInterimTranscript?.(text);
        }
      }
    }
  );

  recognizeStream.on('error', (err: Error) => {
    if (streamClosed) return;
    streamClosed = true;
    params.callbacks.onError?.(err);
  });

  recognizeStream.on('end', () => {
    if (streamClosed) return;
    streamClosed = true;
    params.callbacks.onEnd?.();
  });

  recognizeStream.write(initRequest);
  params.callbacks.onReady?.();

  return {
    sendAudioPcm16(pcmBuffer: Buffer) {
      if (streamClosed || audioEnded || pcmBuffer.length === 0) return;
      recognizeStream.write({ audio: pcmBuffer });
    },
    endAudio() {
      if (streamClosed || audioEnded) return;
      audioEnded = true;
      try {
        recognizeStream.end();
      } catch {
        // Ignore stream end errors
      }
    },
    close() {
      if (streamClosed) return;
      streamClosed = true;
      audioEnded = true;
      try {
        recognizeStream.destroy();
      } catch {
        // Ignore close errors
      }
    },
  };
}

export async function recognizeAudioViaCloudSpeechV2(params: {
  audioBuffer: Buffer;
  mimeType: string;
  referenceText: string;
}): Promise<{
  transcript: string;
  wordTimings: RecognizedWordTiming[];
}> {
  const projectId = resolveSpeechV2ProjectId();
  if (!projectId || !isCloudSpeechV2Configured()) {
    throw new Error(
      'خدمة Google Cloud Speech-to-Text V2 غير مهيأة بملف اعتماد على الخادم. يُستخدم التعرف اللحظي عبر المتصفح بديلاً مباشراً دون أي نموذج ذكاء اصطناعي توليدي.'
    );
  }

  const location =
    process.env.GOOGLE_CLOUD_SPEECH_LOCATION?.trim() || 'global';
  const recognizerId =
    process.env.GOOGLE_CLOUD_SPEECH_RECOGNIZER?.trim() || '_';
  const recognizerName = `projects/${projectId}/locations/${location}/recognizers/${recognizerId}`;

  const client = getSpeechV2Client();
  const isWav = params.mimeType.toLowerCase().includes('wav');
  const contentBuf =
    isWav && params.audioBuffer.length > 44
      ? params.audioBuffer.subarray(44)
      : params.audioBuffer;

  const [response] = await client.recognize({
    recognizer: recognizerName,
    config: buildV2RecognitionConfig(
      params.referenceText,
      16000,
      isWav ? 'LINEAR16' : 'AUTO'
    ),
    content: contentBuf,
  });

  const transcripts: string[] = [];
  const wordTimings: RecognizedWordTiming[] = [];

  for (const result of response.results ?? []) {
    const alt = result.alternatives?.[0];
    if (alt?.transcript) {
      transcripts.push(alt.transcript.trim());
    }
    wordTimings.push(...extractWordTimings(alt, true));
  }

  return {
    transcript: transcripts.join(' ').replace(/\s+/g, ' ').trim(),
    wordTimings,
  };
}
