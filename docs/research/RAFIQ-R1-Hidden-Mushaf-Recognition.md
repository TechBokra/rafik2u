# R1 — Hidden mushaf with live recognition (research track)

**Status:** research approved by the owner on 21 Dec 2026. It is not part of any learner build.
**Request (Omar, 0.5.0 and 0.6.0 reviews):**
- The text is hidden, and words appear as he recites.
- A word that differs gets a red mark, and he can hear it in his own voice, then the chosen sheikh's.
- Reciting does not stop on a mistake. An error board appears at the end.
- The feature sits on its own page next to the Mushaf.

## Rules for this track
- **Audio stays on the device.** No recording is uploaded without explicit approval.
- **No accuracy claims** until accuracy is measured on consented recordings.
  - A red mark means "the recognizer heard something different". It is never a verdict on the reciter.
- **The canonical text is never changed.** Arabic normalization separates spelling differences from letter differences, as in the written quiz.
- **No tajweed judgement.** Tajweed stays with a qualified human reviewer.
- **Nothing ships to learners** without the owner's approval and a measured result.

## Candidate recognizers (checked 21 Dec 2026)

| Option | Where it runs | Notes |
|---|---|---|
| `tarteel-ai/whisper-base-ar-quran` | Browser (transformers.js, ONNX) or Android (ONNX Runtime) | Apache-2.0, fine-tuned on recitations. A browser ONNX export exists; its stated aim is that audio never leaves the device. About 75 MB. Not streaming: it works on chunks. |
| `tarteel-ai/whisper-tiny-ar-quran` | Same | Smaller and faster, but less accurate. The model card reports WER about 7 on its own evaluation set, which is not our audio. |
| Larger Quran fine-tunes (medium, large-v3, FastConformer) | Server or GPU | Too heavy for phones. A server would mean uploading audio, which is outside our rules. |
| Android `SpeechRecognizer` / ML Kit on-device | Android | General Arabic, not Quran-tuned. Offline support varies by device. On Android 15 and earlier the system recognizer is often cloud-based. |

## Plan
1. **Alignment engine — done.**
   - `packages/core/src/recitationTracker.ts`, with tests.
   - It aligns recognized words to the canonical words of a passage, revealing only what has been recited.
   - Each word gets a status: matched, differs, skipped or pending.
2. **Browser prototype — built (23 Dec 2026), not yet measured.** Open `https://rafiq-dev-techbokra.web.app/#r1` once deployed.
   - Code: `apps/web/src/r1/Lab.tsx` (page) and `apps/web/src/r1/worker.ts` (recognition in a Web Worker). Loaded only at `#r1`; a browser test checks that the app never loads it.
   - Model: `aaqibhabib/whisper-base-ar-quran-onnx` (an ONNX export of `tarteel-ai/whisper-base-ar-quran`). WASM int8 by default (about 100 MB, cached by the browser after the first load); WebGPU fp16 is offered where the device supports `shader-f16`. The model id can be changed on the page.
   - Audio: microphone → AudioWorklet → 16 kHz. Recognized every 2.5 s on the current segment; segments close at 25 s. Text is joined and aligned with `trackRecitation`; the board comes from `recitationBoard`.
   - The board lists words heard differently or not heard, with the sheikh's ayah for each. The learner's own recording plays back on the device. **Per-word clips of the learner's voice are not done yet** (needs word timestamps).
   - "Download measurement report" saves a local JSON (passage, recognized text, board, load time, each inference's time and audio length, JS heap where available). It contains no audio.
   - Not yet known: whether the export runs with transformers.js 3.8 as-is, and the latency on a mid-range phone. Both are checked on the dev site after merge.
   - Original plan for this step:
   - Load the whisper-base Quran model with transformers.js.
   - Recognize in 3–5 second chunks and feed the tracker.
   - Measure latency and memory on a mid-range phone browser.
   - Show the error board at the end.
   - Play the learner's own clip of each marked word (cut from the local recording), then the sheikh's ayah.
3. **Measurement**, with consent.
   - About 30 short recitations from 3–5 volunteers, recorded locally, with known deliberate mistakes.
   - Report word-level precision and recall of "differs" marks, and the false-alarm rate on correct recitations.
   - The results decide whether R1 continues.
4. **Android integration** only after step 3 passes, using ONNX Runtime with the same model and the same tracker.

## Decisions needed later
- Model hosting:
  - The prototype downloads weights from Hugging Face on first use, a third-party request that must be disclosed.
  - Alternatively, self-host on Firebase Hosting, but this may need the Blaze plan for large files.
- Whether to collect consented test recordings, and how volunteers send them. Nothing is uploaded until that is decided.
