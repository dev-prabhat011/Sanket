/**
 * Sanket — transcript provider abstraction
 * ========================================
 *
 * No screen ever talks to a speech-to-text vendor directly. Screens consume a
 * `TranscriptProvider`, which emits a `TranscriptEvent` each time a new line of
 * speech is recognised.
 *
 *   TranscriptProvider
 *     ├── LocalDemoTranscriptProvider   (today — scripted, offline, no network)
 *     └── SarvamTranscriptProvider      (future — real speech-to-text)
 *
 * A future provider only has to emit the same `TranscriptEvent` shape on the
 * same callback, and the UI keeps working unchanged. That is the whole point of
 * this indirection: the demo is swappable, the interface is not.
 */

export type TranscriptLanguage = 'hi' | 'en';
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
  /** Stop emitting and release any timers. Safe to call repeatedly. */
  stop(): void;
  /** True once the source has no more lines to emit. */
  isFinished(): boolean;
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

/**
 * Replays a scripted conversation on a timer.
 *
 * Deterministic by construction: the same script always produces the same
 * events in the same order, which is what lets the risk engine downstream be
 * reproducible for a live demo.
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
