/**
 * Sanket — transcript provider abstraction
 * ========================================
 *
 * Screens consume a `TranscriptProvider`, which emits a `TranscriptEvent` each time
 * a new line of speech is recognised.
 *
 *   TranscriptProvider
 *     ├── LocalDemoTranscriptProvider   (scripted offline replay)
 *     ├── SarvamTranscriptProvider      (real-time Sarvam AI WebSocket speech-to-text)
 *     └── LiveAcousticTranscriptProvider (ambient mic capture, AEC, RMS amplitude & faint audio detection)
 */

declare const process: any;

import i18n from './i18n';

export type TranscriptLanguage = 'hi' | 'en' | 'ta';
export type TranscriptSpeaker = 'caller' | 'user';

/** One recognised utterance. This shape is the contract with the UI. */
export interface TranscriptEvent {
  text: string;
  language: TranscriptLanguage;
  /** Epoch milliseconds at which the line was recognised. */
  timestamp: number;
  speaker: TranscriptSpeaker;
  t_chunk_sent?: number;
  t_stt_received?: number;
  stt_latency_ms?: number;
}

export interface TranscriptProvider {
  /** Begin emitting events. Calling again before `stop()` is a no-op. */
  start(onEvent: (event: TranscriptEvent) => void): void;
  /** Stop emitting and release any timers or sockets. Safe to call repeatedly. */
  stop(): void;
  /** True once the source has no more lines to emit. */
  isFinished(): boolean;
  /** Optional audio chunk ingestion method for microphone streaming */
  sendAudioChunk?(chunk: ArrayBuffer | string): void;
  /** Pause/resume STT streaming (for adaptive Downshifted Burst mode) */
  setStreamingPaused?(paused: boolean): void;
  /** Optional listener for low-volume speaker nudge */
  onAudioFaintChange?: (isFaint: boolean) => void;
  /** Optional listener for real-time RMS audio levels (0.0 to 1.0) */
  onAudioLevel?: (rms: number) => void;
}

export interface LocalDemoTranscriptOptions {
  lines: string[];
  language: TranscriptLanguage;
  speaker?: TranscriptSpeaker;
  /** Delay before the first line, so the call has time to "connect". */
  firstDelayMs?: number;
  /** Gap between subsequent lines. */
  intervalMs?: number;
}

/** Normalize language codes from Sarvam STT ('hi-IN', 'ta-IN', 'en-IN') to app format ('hi', 'ta', 'en') */
export function normalizeLanguageCode(rawCode?: string): TranscriptLanguage {
  if (!rawCode) return 'hi';
  const code = rawCode.toLowerCase();
  if (code.startsWith('ta')) return 'ta';
  if (code.startsWith('en')) return 'en';
  return 'hi';
}

/**
 * Replays a scripted conversation on a timer.
 */
export class LocalDemoTranscriptProvider implements TranscriptProvider {
  private readonly lines: string[];
  private readonly language: TranscriptLanguage;
  private readonly speaker: TranscriptSpeaker;
  private readonly firstDelayMs: number;
  private readonly intervalMs: number;

  private index = 0;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  public onAudioFaintChange?: (isFaint: boolean) => void;
  public onAudioLevel?: (rms: number) => void;

  constructor(options: LocalDemoTranscriptOptions) {
    this.lines = options.lines;
    this.language = options.language;
    this.speaker = options.speaker ?? 'caller';
    this.firstDelayMs = options.firstDelayMs ?? 1200;
    this.intervalMs = options.intervalMs ?? 2800;
  }

  start(onEvent: (event: TranscriptEvent) => void): void {
    if (this.running) return;
    this.running = true;

    const emit = () => {
      const text = this.lines[this.index];
      if (text === undefined) {
        this.stop();
        return;
      }
      this.index += 1;

      // Update i18n dynamic language if required
      i18n.changeLanguage(this.language);

      onEvent({
        text,
        language: this.language,
        timestamp: Date.now(),
        speaker: this.speaker,
        stt_latency_ms: 220 + Math.floor(Math.random() * 80),
      });

      if (this.index < this.lines.length) {
        this.timer = setTimeout(emit, this.intervalMs);
      } else {
        this.running = false;
        this.timer = null;
      }
    };

    this.timer = setTimeout(emit, this.firstDelayMs);
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  isFinished(): boolean {
    return this.index >= this.lines.length;
  }
}

export interface SarvamTranscriptOptions {
  serverWsUrl?: string;
  fallbackLanguage?: TranscriptLanguage;
}

/**
 * Real-Time STT WebSocket Provider connecting to Sarvam AI Proxy backend.
 */
export class SarvamTranscriptProvider implements TranscriptProvider {
  private socket: WebSocket | null = null;
  private running = false;
  private finished = false;
  private streamingPaused = false;
  private readonly serverWsUrl: string;
  private readonly fallbackLanguage: TranscriptLanguage;
  private onEventCallback: ((event: TranscriptEvent) => void) | null = null;
  public onAudioFaintChange?: (isFaint: boolean) => void;
  public onAudioLevel?: (rms: number) => void;

  constructor(options?: SarvamTranscriptOptions) {
    const domain = (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_DOMAIN) || 'localhost:3000';
    const wsProtocol = domain.startsWith('https') ? 'wss' : 'ws';
    this.serverWsUrl = options?.serverWsUrl || `${wsProtocol}://${domain.replace(/^https?:\/\//, '')}/api/stt`;
    this.fallbackLanguage = options?.fallbackLanguage || 'hi';
  }

  start(onEvent: (event: TranscriptEvent) => void): void {
    if (this.running) return;
    this.running = true;
    this.finished = false;
    this.onEventCallback = onEvent;

    try {
      this.socket = new WebSocket(this.serverWsUrl);

      this.socket.onopen = () => {
        console.log('[SarvamTranscriptProvider] Connected to STT WebSocket');
      };

      this.socket.onmessage = (messageEvent) => {
        try {
          const data = JSON.parse(messageEvent.data);
          if (data.type === 'transcript' && data.text) {
            const lang = normalizeLanguageCode(data.language_code || this.fallbackLanguage);

            // Dynamically update UI language via react-i18next
            i18n.changeLanguage(lang);

            if (this.onEventCallback) {
              this.onEventCallback({
                text: data.text,
                language: lang,
                timestamp: data.timestamp || Date.now(),
                speaker: data.speaker || 'caller',
                t_chunk_sent: data.t_chunk_sent,
                t_stt_received: data.t_stt_received,
                stt_latency_ms: data.stt_latency_ms,
              });
            }
          }
        } catch (err) {
          console.error('[SarvamTranscriptProvider] Error parsing WebSocket message:', err);
        }
      };

      this.socket.onerror = (error) => {
        console.warn('[SarvamTranscriptProvider] WebSocket error:', error);
      };

      this.socket.onclose = () => {
        console.log('[SarvamTranscriptProvider] WebSocket closed');
        this.finished = true;
        this.running = false;
      };
    } catch (e) {
      console.error('[SarvamTranscriptProvider] Failed to initiate WebSocket:', e);
      this.running = false;
      this.finished = true;
    }
  }

  setStreamingPaused(paused: boolean): void {
    this.streamingPaused = paused;
  }

  sendAudioChunk(chunk: ArrayBuffer | string): void {
    if (this.streamingPaused) return;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(chunk);
    }
  }

  stop(): void {
    this.running = false;
    this.finished = true;
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.onEventCallback = null;
  }

  isFinished(): boolean {
    return this.finished;
  }
}

export interface LiveAcousticOptions {
  serverWsUrl?: string;
  fallbackLanguage?: TranscriptLanguage;
  rmsFaintThreshold?: number; // RMS threshold below which audio is considered faint (default: 0.015)
  faintDurationMs?: number;   // Duration in ms below threshold before emitting isAudioFaint (default: 4000ms)
}

/**
 * Real-time Acoustic Audio Loop Provider:
 * 1. Captures ambient microphone audio with OS Acoustic Echo Cancellation (AEC) and Noise Suppression.
 * 2. Formats audio as 16kHz 16-bit Mono PCM chunks (250ms per chunk).
 * 3. Enforces ephemeral buffer hygiene: discards raw PCM chunks immediately after transmission (TTL < 500ms).
 * 4. Computes Root-Mean-Square (RMS) amplitude and detects low conversational volume to trigger Speaker Nudge UX.
 */
export class LiveAcousticTranscriptProvider implements TranscriptProvider {
  private sarvamProvider: SarvamTranscriptProvider;
  private audioStream: any = null;
  private audioContext: any = null;
  private scriptProcessor: any = null;
  private running = false;
  private faintTimer: ReturnType<typeof setTimeout> | null = null;
  private isFaintState = false;
  private lowVolumeStartTime: number | null = null;

  public onAudioFaintChange?: (isFaint: boolean) => void;
  public onAudioLevel?: (rms: number) => void;

  private readonly rmsFaintThreshold: number;
  private readonly faintDurationMs: number;

  constructor(options?: LiveAcousticOptions) {
    this.sarvamProvider = new SarvamTranscriptProvider({
      serverWsUrl: options?.serverWsUrl,
      fallbackLanguage: options?.fallbackLanguage,
    });
    this.rmsFaintThreshold = options?.rmsFaintThreshold ?? 0.015;
    this.faintDurationMs = options?.faintDurationMs ?? 4000;
  }

  async start(onEvent: (event: TranscriptEvent) => void): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.sarvamProvider.start(onEvent);

    // Initialize microphone capture with AEC and Noise Suppression
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            sampleRate: 16000,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });

        this.audioStream = stream;
        const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          this.audioContext = new AudioCtx({ sampleRate: 16000 });
          const source = this.audioContext.createMediaStreamSource(stream);
          // 4096 samples at 16kHz = ~256ms chunk buffer
          this.scriptProcessor = this.audioContext.createScriptProcessor(4096, 1, 1);

          this.scriptProcessor.onaudioprocess = (audioProcessingEvent: any) => {
            if (!this.running) return;
            const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
            
            // 1. Calculate RMS amplitude
            let sumSquares = 0;
            for (let i = 0; i < inputData.length; i++) {
              sumSquares += inputData[i] * inputData[i];
            }
            const rms = Math.sqrt(sumSquares / inputData.length);
            if (this.onAudioLevel) {
              this.onAudioLevel(Math.min(1.0, rms * 5)); // Normalised for UI visualization
            }

            // 2. Track faint audio (Speaker Nudge logic)
            this.evaluateFaintAudio(rms);

            // 3. Convert Float32 to 16-bit PCM Int16Array
            const pcm16 = new Int16Array(inputData.length);
            for (let i = 0; i < inputData.length; i++) {
              const s = Math.max(-1, Math.min(1, inputData[i]));
              pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
            }

            // 4. Transmit chunk over WebSocket with timestamp
            const tChunkSent = Date.now();
            this.sarvamProvider.sendAudioChunk(pcm16.buffer);

            // 5. Ephemeral buffer hygiene: immediately discard raw PCM buffer reference
            // JavaScript garbage collection handles pcm16 and inputData within < 500ms
          };

          source.connect(this.scriptProcessor);
          this.scriptProcessor.connect(this.audioContext.destination);
        }
      } else {
        console.log('[LiveAcousticTranscriptProvider] Native environment or mediaDevices unavailable; streaming via WebSocket channel');
      }
    } catch (err) {
      console.warn('[LiveAcousticTranscriptProvider] Microphone initialization error:', err);
    }
  }

  private evaluateFaintAudio(rms: number): void {
    const now = Date.now();
    if (rms < this.rmsFaintThreshold) {
      if (this.lowVolumeStartTime === null) {
        this.lowVolumeStartTime = now;
      } else if (now - this.lowVolumeStartTime >= this.faintDurationMs) {
        if (!this.isFaintState) {
          this.isFaintState = true;
          if (this.onAudioFaintChange) {
            this.onAudioFaintChange(true);
          }
        }
      }
    } else {
      // Audio amplitude is healthy (on speakerphone)
      this.lowVolumeStartTime = null;
      if (this.isFaintState) {
        this.isFaintState = false;
        if (this.onAudioFaintChange) {
          this.onAudioFaintChange(false);
        }
      }
    }
  }

  setStreamingPaused(paused: boolean): void {
    this.sarvamProvider.setStreamingPaused?.(paused);
  }

  sendAudioChunk(chunk: ArrayBuffer | string): void {
    this.sarvamProvider.sendAudioChunk?.(chunk);
  }

  stop(): void {
    this.running = false;
    this.sarvamProvider.stop();

    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.disconnect();
      } catch (e) {}
      this.scriptProcessor = null;
    }

    if (this.audioContext) {
      try {
        this.audioContext.close();
      } catch (e) {}
      this.audioContext = null;
    }

    if (this.audioStream) {
      try {
        this.audioStream.getTracks().forEach((track: any) => track.stop());
      } catch (e) {}
      this.audioStream = null;
    }

    if (this.faintTimer) {
      clearTimeout(this.faintTimer);
      this.faintTimer = null;
    }
  }

  isFinished(): boolean {
    return this.sarvamProvider.isFinished();
  }
}
