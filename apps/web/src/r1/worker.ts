/// <reference lib="webworker" />
// RESEARCH TRACK R1 — speech recognition in a worker so the page stays responsive.
// Audio arrives as 16 kHz mono samples from the page and never leaves the browser.
import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;
type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;
let asr: Asr | null = null;

self.onmessage = async (e: MessageEvent) => {
  const m = e.data as { type: 'load'; model: string; device: 'wasm' | 'webgpu'; dtype: string } | { type: 'run'; id: number; audio: Float32Array };
  try {
    if (m.type === 'load') {
      const t0 = performance.now();
      asr = (await pipeline('automatic-speech-recognition', m.model, {
        device: m.device, dtype: m.dtype as 'q8',
        progress_callback: (p: unknown) => postMessage({ type: 'progress', p }),
      })) as unknown as Asr;
      postMessage({ type: 'ready', ms: Math.round(performance.now() - t0) });
    } else if (m.type === 'run') {
      if (!asr) throw new Error('model not loaded');
      const t0 = performance.now();
      // No task/language: this fine-tune's generation config is Arabic-only and transformers.js rejects both options.
      const out = await asr(m.audio, {});
      const text = Array.isArray(out) ? out.map(o => o.text).join(' ') : out.text;
      postMessage({ type: 'result', id: m.id, text, ms: Math.round(performance.now() - t0), seconds: m.audio.length / 16000 });
    }
  } catch (err) {
    postMessage({ type: 'error', id: (m as { id?: number }).id, message: String((err as Error)?.message ?? err) });
  }
};
