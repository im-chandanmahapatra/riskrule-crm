# Voice interaction R&D
Research date: 2026-12-04. P1 optional enhancement, not a dependency of text MVP.

## Objective and findings
Offer deliberate push-to-talk with a complete text equivalent. Current application has no verified voice path, and vercel.json explicitly blocks microphone access. Enabling voice therefore requires a narrowly reviewed header change; no change has been made.

## Technology comparison
| Option | Language / quality evidence | Price | Compatibility / privacy | Decision |
|---|---|---|---|---|
| Groq whisper-large-v3-turbo | Multilingual transcription; Hinglish and Indian accent accuracy unmeasured | $0.04/audio hour | Server-uploaded audio; no assumed live duplex stream | Preferred STT candidate |
| Groq whisper-large-v3 | Multilingual transcription and English translation | $0.111/audio hour | Same server boundary | Evaluate if turbo errors are unacceptable |
| Groq canopylabs/orpheus-v1-english | English; preview catalog entry | $22/million characters | Server-generated WAV; not Hindi production solution | Experimental P3 until stable/approved |
| Groq Arabic Orpheus | Saudi Arabic; preview | $40/million characters | Irrelevant to requested languages | Exclude |
| Browser SpeechRecognition | Language/backend availability varies; limited browser availability | No direct application API charge | May use browser vendor remote recognition; no offline guarantee | Optional explicit opt-in, not primary fallback |
| Browser SpeechSynthesis | Installed/device voices; Hindi may be absent; Hinglish uneven | No direct application API charge | Local or remote voice depends on system | Best-effort optional output; text always available |
| Local browser ASR/TTS model | Potential local privacy | Model download/CPU/memory and maintenance | Adds heavyweight payload; device variance | Reject initially |

Groq STT minimum billed duration is 10 seconds per request; accepted file formats include WebM/WAV. Published aggregate error/speed metrics are not evidence for this workforce. Limit each capture to 60 s and 8 MB (proposed tighter application limits); allow transcript correction before executing any action. Translation endpoint is not a replacement for preserving Hindi answers. No additional paid voice provider is selected without a separate evidence/price/privacy review.

## Interaction flow
~~~mermaid
stateDiagram-v2
 [*] --> TextReady
 TextReady --> Permission: User presses microphone
 Permission --> Recording: Explicit browser consent
 Permission --> TextReady: Denied or unavailable
 Recording --> Transcribing: User stops / 60 second limit
 Recording --> TextReady: Cancel / navigation logout
 Transcribing --> Review: Transcript
 Review --> Thinking: User sends
 Thinking --> Speaking: Voice opted in and available
 Thinking --> TextReady: Text-only / error
 Speaking --> TextReady: End / stop
 Speaking --> Recording: User presses microphone; stop playback first
~~~
Show active recording indicator and elapsed duration. No automatic mic on login, no wake word and no continuous listening. Stop all media tracks on stop/cancel/error/logout/hidden page. If user explicitly starts a new recording during playback, stop old playback immediately and cancel stale generation.

## Mouth synchronization
| Technique | Accuracy | Complexity/cost | Recommendation |
|---|---|---|---|
| Smoothed audio amplitude | Rhythmic mouth opening, not phoneme matching | AnalyserNode + low-cost face control | Default for returned audio |
| Timed visemes | Best phoneme matching if provider returns timing | Alignment pipeline; no verified Groq viseme contract | Defer |
| Morph targets | Accurate shapes but require asset support | Extra vertex data and rig maintenance | Small optional mouth shapes only |
| Procedural digital face | Excellent for stylized screen mouth | Few curves/uniforms; simple clamp | Recommended amplitude-to-mouth mapping |
For browser SpeechSynthesis, do not assume access to waveform or reliable per-phoneme timings. Use modest speaking indication rather than fake precise lip-sync. Audio analysis exists only for requested playback, never ambient emotion analysis.

## Transport and latency targets
Proposed same-origin POST /api/oreo/voice/transcribe multipart audio + requestId returns {text,language?,durationMs}; POST /api/oreo/voice/speak {messageId,voice,speed,requestId} returns audio only for an authorized assistant message. No user-supplied remote audio URL (SSRF avoidance). Server enforces byte/duration/rate limits and MIME inspection.

No current low-latency audio benchmark. Future targets: transcription p95 <=3 s for 10 s utterance, first playable speech p95 <=3 s, stop response <=100 ms; time provider, upload and decode separately. Buffer full short WAV initially; partial transfer is not proof of incremental speech synthesis. Do not promise streaming STT or full-duplex voice.

## Privacy, retention and failure handling
Raw audio transient only; no persistent uploads or backups, bounded memory, discard after response. Provider retention exceptions follow [05](05-GROQ-AI-ARCHITECTURE.md). Save transcript only under chat-history preference; no separate voice surveillance log. Explain transfer before first use. Revoke object URLs, close unused audio contexts, sanitize TTS text and omit confidential material unless user explicitly elects playback. Text fallback handles mic denial, offline state, missing Hindi voice, autoplay restrictions, noise and provider error.

## Acceptance, dependencies and unresolved questions
Test Chrome/Edge/Firefox/Safari and iOS/Android on actual fleet; permission denial/revocation and CSP/Permissions-Policy tests required. Evaluate 60 consented test utterances balanced English/Hindi/Hinglish, accents, office noise, names and times; score task completion and critical-entity accuracy, not only word error rate. No action on an ambiguous transcribed date/name without clarification. Depends on approved voice privacy notice, headers and phase-5 intelligence. Voice naturalness and Hindi output remain unresolved; text-only release remains useful.

## Official references
Accessed 2026-12-04: [Groq STT](https://console.groq.com/docs/speech-to-text), [Groq TTS](https://console.groq.com/docs/text-to-speech/), [Model lifecycle/prices](https://console.groq.com/docs/models), [SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis). Browser-specific quality was not tested.

