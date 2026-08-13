/**
 * Sanket — transcript provider abstraction
 * ========================================
 *
 * Screens consume a `TranscriptProvider`, which emits a `TranscriptEvent` each time
 * a new line of speech is recognised.
 *
 *   TranscriptProvider
 *     ├── LocalDemoTranscriptProvider   (scripted offline replay)
 *     └── SarvamTranscriptProvider      (real-time Sarvam AI WebSocket speech-to-text)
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
  private readonly serverWsUrl: string;
  private readonly fallbackLanguage: TranscriptLanguage;
  private onEventCallback: ((event: TranscriptEvent) => void) | null = null;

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

  sendAudioChunk(chunk: ArrayBuffer | string): void {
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
