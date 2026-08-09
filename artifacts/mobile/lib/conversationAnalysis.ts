/**
 * Sanket — conversation fraud analysis
 * ====================================
 *
 * Transcription and fraud analysis are deliberately separate concerns:
 *
 *   TranscriptProvider  →  TranscriptEvent[]  →  analyzeConversation()  →  ConversationAnalysis
 *
 * `transcriptProvider.ts` decides *what was said*. This module decides *what it
 * means*. Swapping the scripted demo provider for a real speech-to-text backend
 * later changes nothing in here.
 *
 * "AI explains. Rules decide."
 * ----------------------------
 * The score is produced by deterministic keyword rules with fixed weights — no
 * model, no network, no randomness. The same transcript always yields the same
 * score, the same signals and the same classification. A future LLM may be used
 * to *phrase* the explanation, but never to decide the number.
 *
 * Why this engine exists alongside `detectionEngine.ts`
 * ----------------------------------------------------
 * `detectionEngine.ts` matches English keywords with word boundaries. Hindi is
 * written in Devanagari, has no comparable word boundaries and inflects
 * differently, so it needs its own phrase table. Both engines produce the same
 * downstream shape (`DetectedFlag`) so the rest of the app cannot tell them
 * apart.
 */

import {
  classifyScore,
  type RiskClassification,
} from './callerReputation';
import {
  CATEGORY_WEIGHTS,
  type DetectedFlag,
  type FlagCategory,
} from './detectionEngine';
import type { TranscriptEvent, TranscriptLanguage } from './transcriptProvider';

/* -------------------------------------------------------------------------- */
/* Shapes                                                                     */
/* -------------------------------------------------------------------------- */

export type ConversationSignalId =
  | 'BANK_IMPERSONATION'
  | 'KYC_URGENCY'
  | 'ACCOUNT_BLOCK_THREAT'
  | 'OTP_REQUEST';

export type FraudType = 'BANKING_IMPERSONATION' | 'NONE';

export interface ConversationSignal {
  id: ConversationSignalId;
  /** Points contributed, resolved from the shared `CATEGORY_WEIGHTS` table. */
  weight: number;
  tone: 'caution' | 'critical';
  /** Native-language label — the primary label shown to the user. */
  hi: string;
  /** English label, shown as a secondary line and stored on the call record. */
  en: string;
  /** English guidance stored on the call record for the caller report screen. */
  action: string;
  /** Category used when this signal is persisted as a `DetectedFlag`. */
  category: FlagCategory;
  /** Index of the transcript line that triggered it. Set by the analyser. */
  firedAtLine: number;
}

export interface ConversationAnalysis {
  riskScore: number;
  classification: RiskClassification;
  language: TranscriptLanguage;
  fraudType: FraudType;
  /** Signals detected so far, in the order they fired. */
  signals: ConversationSignal[];
  /** Per-line flag state, aligned with the events passed in. */
  flaggedLines: boolean[];
}

/* -------------------------------------------------------------------------- */
/* Rules                                                                      */
/* -------------------------------------------------------------------------- */

/** A rule declares its category; the weight comes from `CATEGORY_WEIGHTS`. */
interface SignalRule
  extends Omit<ConversationSignal, 'firedAtLine' | 'weight'> {
  /** Any one of these substrings triggers the signal. */
  phrases: string[];
}

/**
 * With the shared weights (impersonation 20, kyc_pressure 18,
 * account_threat 26, otp 30) the scripted conversation climbs
 * 20 → 38 → 64 → 94, crossing each classification boundary at the intended
 * moment:
 *
 *   line 1  →  20   SAFE         (a bank claim alone proves nothing)
 *   line 2  →  38   SUSPICIOUS   (crosses SUSPICIOUS_THRESHOLD, 25)
 *   line 3  →  64   SUSPICIOUS   (deliberately one point below
 *                                 LIKELY_FRAUD_THRESHOLD, 65, so the verdict
 *                                 lands on the OTP request and not before)
 *   line 4  →  94   LIKELY_FRAUD (the ask for an OTP is decisive)
 *
 * Editing `CATEGORY_WEIGHTS` moves these numbers. Re-check the running total
 * against the four boundaries above before changing a weight.
 */
const RULES: SignalRule[] = [
  {
    id: 'BANK_IMPERSONATION',
    tone: 'caution',
    hi: 'बैंक कर्मचारी होने का दावा',
    en: 'Claims to be calling from a bank',
    action:
      'Anyone can claim to be your bank. Hang up and call the number printed on your card instead.',
    category: 'impersonation',
    phrases: [
      'बैंक से बोल रहा',
      'बैंक से बात कर रहा',
      'बैंक से कॉल',
      'बैंक अधिकारी',
      'बैंक से',
    ],
  },
  {
    id: 'KYC_URGENCY',
    tone: 'caution',
    hi: 'KYC अपडेट का दबाव',
    en: 'KYC update pressure',
    action:
      'Banks do not complete KYC over a phone call. Visit a branch or use the official app.',
    category: 'kyc_pressure',
    phrases: ['KYC', 'kyc', 'केवाईसी'],
  },
  {
    id: 'ACCOUNT_BLOCK_THREAT',
    tone: 'critical',
    hi: 'अकाउंट ब्लॉक होने की धमकी',
    en: 'Threatens to block your account',
    action:
      'A threat to block your account is pressure, not policy. No genuine bank works this way.',
    category: 'account_threat',
    phrases: [
      'ब्लॉक हो जाएगा',
      'ब्लॉक कर दिया जाएगा',
      'ब्लॉक हो जाएगी',
      'अकाउंट ब्लॉक',
      'बंद हो जाएगा',
    ],
  },
  {
    id: 'OTP_REQUEST',
    tone: 'critical',
    hi: 'OTP मांगा गया',
    en: 'Asked you for an OTP',
    action:
      'No bank ever asks for an OTP. Sharing it hands over your account. End the call now.',
    category: 'otp',
    phrases: ['OTP', 'otp', 'ओटीपी', 'वन टाइम पासवर्ड', 'पासवर्ड बता'],
  },
];

/** Highest score any conversation can reach. */
const MAX_SCORE = 100;

/* -------------------------------------------------------------------------- */
/* Analysis                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Score a conversation from the events recognised so far.
 *
 * Pure and cumulative: call it again with one more event to get the updated
 * verdict. Each signal counts once, on the first line that triggers it, so a
 * scammer repeating "KYC" four times does not inflate the score.
 */
export function analyzeConversation(
  events: TranscriptEvent[],
): ConversationAnalysis {
  const signals: ConversationSignal[] = [];
  const fired = new Set<ConversationSignalId>();
  const flaggedLines: boolean[] = [];

  events.forEach((event, lineIndex) => {
    let flagged = false;

    for (const rule of RULES) {
      if (fired.has(rule.id)) continue;
      if (!rule.phrases.some((phrase) => event.text.includes(phrase))) continue;

      fired.add(rule.id);
      const { phrases: _phrases, ...signal } = rule;
      signals.push({
        ...signal,
        weight: CATEGORY_WEIGHTS[rule.category],
        firedAtLine: lineIndex,
      });
      flagged = true;
    }

    flaggedLines.push(flagged);
  });

  const riskScore = Math.min(
    MAX_SCORE,
    signals.reduce((total, signal) => total + signal.weight, 0),
  );

  return {
    riskScore,
    classification: classifyScore(riskScore),
    language: events[0]?.language ?? 'hi',
    fraudType: fraudTypeFor(fired),
    signals,
    flaggedLines,
  };
}

function fraudTypeFor(fired: Set<ConversationSignalId>): FraudType {
  const banking =
    fired.has('BANK_IMPERSONATION') ||
    fired.has('KYC_URGENCY') ||
    fired.has('OTP_REQUEST');
  return banking ? 'BANKING_IMPERSONATION' : 'NONE';
}

/**
 * Convert conversation signals into the `DetectedFlag` shape the call record,
 * Recents list and caller report already understand.
 *
 * Labels stay in English here on purpose: those screens render with Inter,
 * which has no Devanagari glyphs. The Hindi labels belong to the live call
 * screen, which renders them through `ScriptSafeText`.
 */
export function toDetectedFlags(
  signals: ConversationSignal[],
): DetectedFlag[] {
  return signals.map((signal) => ({
    category: signal.category,
    label: signal.en,
    weight: signal.weight,
    action: signal.action,
    matched: signal.hi,
  }));
}
