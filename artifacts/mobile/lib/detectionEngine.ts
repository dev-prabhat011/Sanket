/**
 * Sanket — fraud detection engine
 * ===================================
 *
 * This module is deliberately standalone and dependency-free so it can be
 * reasoned about (and unit-tested) in isolation from any UI code.
 *
 * How it works
 * ------------
 * `detectRedFlags(line, priorLines)` inspects a single transcript line and
 * returns every red-flag category that line triggers. Matching is
 * case-insensitive and uses word boundaries, so "shipping" does not match the
 * keyword "pin" and "code" does not match "codes of conduct" style noise.
 *
 * Each category carries a numeric `weight`. A call's risk score is the sum of
 * the weights of the UNIQUE categories triggered across the whole call, capped
 * at 100 (see `scoreFromCategories`). A call is marked as fraud when the score
 * reaches `FRAUD_THRESHOLD` (50).
 *
 * The "impersonation" category is the only stateful one: an impersonation
 * claim ("this is calling from your bank...") is only a red flag when it sits
 * NEAR a money or information request. Scammers rarely put both in the same
 * sentence, so the claim is remembered from earlier lines of the same call via
 * the `priorLines` argument, and the flag fires on the line that actually
 * makes the ask.
 */

/**
 * `kyc_pressure` and `account_threat` are raised only by the Hindi
 * conversation engine (`conversationAnalysis.ts`); the English keyword engine
 * below has no rule for them. They still carry real weights in
 * `CATEGORY_WEIGHTS`, so a flag list from either engine scores identically
 * through `scoreFromCategories`.
 */
export type FlagCategory =
  | 'otp'
  | 'urgency'
  | 'impersonation'
  | 'remote_access'
  | 'payment'
  | 'too_good'
  | 'kyc_pressure'
  | 'account_threat';

import i18n from './i18n';
import { normalizeLanguageCode, type TranscriptLanguage } from './transcriptProvider';

/**
 * Dynamically switches UI language in react-i18next based on detected language_code from STT pipeline.
 */
export function updateDetectedLanguage(languageCode: string): TranscriptLanguage {
  const normalized = normalizeLanguageCode(languageCode);
  i18n.changeLanguage(normalized);
  return normalized;
}

/**
 * The single source of truth for how much each category contributes to a risk
 * score, whatever language the call was in.
 *
 * Both detection engines read their weights from here, so re-scoring a
 * persisted `DetectedFlag[]` through `scoreFromCategories` always reproduces
 * the score the live call showed. Keeping two tables in sync by hand is
 * exactly how those two numbers drift apart.
 *
 * `Record<FlagCategory, number>` is deliberate: adding a category to the union
 * without giving it a weight is a compile error, not a silent zero.
 */
export const CATEGORY_WEIGHTS: Record<FlagCategory, number> = {
  otp: 30,
  urgency: 15,
  impersonation: 20,
  remote_access: 25,
  payment: 20,
  too_good: 15,
  kyc_pressure: 18,
  account_threat: 26,
};

export interface FlagDefinition {
  category: FlagCategory;
  /** Short human label shown in the UI (banner, detail list). */
  label: string;
  /** Contribution to the 0-100 risk score. Counted once per call. */
  weight: number;
  /** Concrete, actionable advice shown to the user while the call is live. */
  action: string;
}

export interface DetectedFlag extends FlagDefinition {
  /** The exact phrase in the transcript that triggered this flag. */
  matched: string;
}

/** A call is treated as fraudulent once its risk score reaches this value. */
export const FRAUD_THRESHOLD = 50;

/* -------------------------------------------------------------------------- */
/* Keyword tables                                                             */
/* -------------------------------------------------------------------------- */

/** Weights live in `CATEGORY_WEIGHTS`, never inline on a rule. */
interface CategoryRule extends Omit<FlagDefinition, 'weight'> {
  keywords: string[];
  patterns?: RegExp[];
}

const RULES: CategoryRule[] = [
  {
    category: 'otp',
    label: 'OTP / PIN request',
    action:
      "No bank or government body will ever ask for your OTP or PIN. Hang up and call your bank's official number directly.",
    keywords: [
      'otp',
      'one time password',
      'one-time password',
      'pin',
      'cvv',
      'verification code',
      'share the code',
    ],
    // Catches "share the access code", "share your verification code", etc.
    patterns: [/\bshare\s+(?:the|your)\s+(?:\w+\s+){0,2}code\b/i],
  },
  {
    category: 'urgency',
    label: 'Urgency & fear pressure',
    action:
      'Scammers create false urgency. No legitimate agency demands instant action by phone.',
    keywords: [
      'arrest',
      'police',
      'legal action',
      'blocked',
      'within',
      'suspended',
      'warrant',
    ],
  },
  {
    category: 'impersonation',
    label: 'Impersonation + request',
    action:
      'Verify independently — call back using the number from their official website, not one given on this call.',
    keywords: [], // handled by the dedicated check below
  },
  {
    category: 'remote_access',
    label: 'Remote access attempt',
    action: 'Never install remote-access software during an unsolicited call.',
    keywords: [
      'anydesk',
      'teamviewer',
      'install this app',
      'screen share',
      'remote access',
      'access your screen',
    ],
  },
  {
    category: 'payment',
    label: 'Payment pressure',
    action:
      'Legitimate refunds are never collected by asking you to pay first. Do not transfer anything.',
    keywords: [
      'transfer to this account',
      'pay a fine',
      'refundable deposit',
      'pay via upi',
      'processing fee',
    ],
  },
  {
    category: 'too_good',
    label: 'Too good to be true',
    action:
      'Unsolicited prize claims asking for payment or details first are a classic scam pattern.',
    keywords: ["you've won", 'you have won', 'lottery', 'prize', 'claim your reward'],
  },
];

/** Phrases that signal the caller is claiming to represent someone. */
const IMPERSONATION_CUES = [
  'calling from',
  'this is from',
  'this is',
  'i am from',
  'on behalf of',
  'representing',
];

/** Organisations scammers routinely claim to be. */
const IMPERSONATED_ORGS = [
  'bank',
  'rbi',
  'reserve bank',
  'income tax',
  'customs',
  'courier',
  'police',
  'technical support',
  'tech support',
  'security department',
  'government',
  'insurance',
];

/** Words that mean the caller is asking for money or information. */
const REQUEST_CUES = [
  'otp',
  'pin',
  'cvv',
  'code',
  'verify',
  'confirm',
  'account number',
  'pay',
  'paid',
  'payment',
  'fee',
  'fine',
  'transfer',
  'upi',
  'deposit',
  'install',
  'share',
  'details',
  'card number',
  'tell me',
  'need you to',
];

/* -------------------------------------------------------------------------- */
/* Matching helpers                                                           */
/* -------------------------------------------------------------------------- */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Word-boundary, case-insensitive phrase match.
 * Uses explicit non-alphanumeric boundaries instead of `\b` so that phrases
 * containing apostrophes (e.g. "you've won") still match correctly.
 */
function containsPhrase(line: string, phrase: string): boolean {
  const re = new RegExp(
    `(^|[^a-z0-9])${escapeRegExp(phrase)}([^a-z0-9]|$)`,
    'i',
  );
  return re.test(line);
}

function firstMatch(line: string, phrases: string[]): string | null {
  for (const phrase of phrases) {
    if (containsPhrase(line, phrase)) return phrase;
  }
  return null;
}

/** True when the line claims to be calling on behalf of a known organisation. */
function hasImpersonationClaim(line: string): boolean {
  return (
    firstMatch(line, IMPERSONATION_CUES) !== null &&
    firstMatch(line, IMPERSONATED_ORGS) !== null
  );
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Analyse a single transcript line.
 *
 * @param line       The line just spoken by the caller.
 * @param priorLines Earlier lines from the same call. Only used to remember an
 *                   impersonation claim made before the actual request.
 * @returns Every flag this line triggers (may be empty).
 */
export function detectRedFlags(
  line: string,
  priorLines: string[] = [],
): DetectedFlag[] {
  const flags: DetectedFlag[] = [];
  if (!line) return flags;

  for (const rule of RULES) {
    if (rule.category === 'impersonation') {
      // An impersonation claim on this line, or on any earlier line of the
      // same call, combined with a money/info request on THIS line.
      const claimed =
        hasImpersonationClaim(line) || priorLines.some(hasImpersonationClaim);
      const request = firstMatch(line, REQUEST_CUES);
      if (claimed && request) {
        flags.push({ ...stripKeywords(rule), matched: request });
      }
      continue;
    }

    const keywordHit = firstMatch(line, rule.keywords);
    if (keywordHit) {
      flags.push({ ...stripKeywords(rule), matched: keywordHit });
      continue;
    }

    const patternHit = rule.patterns?.find((p) => p.test(line));
    if (patternHit) {
      const match = line.match(patternHit);
      flags.push({ ...stripKeywords(rule), matched: match ? match[0] : '' });
    }
  }

  return flags;
}

function stripKeywords(rule: CategoryRule): FlagDefinition {
  return {
    category: rule.category,
    label: rule.label,
    weight: CATEGORY_WEIGHTS[rule.category],
    action: rule.action,
  };
}

/**
 * Risk score for a call = sum of the weights of the unique categories that
 * were triggered, capped at 100.
 */
export function scoreFromCategories(categories: FlagCategory[]): number {
  const unique = Array.from(new Set(categories));
  const total = unique.reduce(
    (sum, category) => sum + CATEGORY_WEIGHTS[category],
    0,
  );
  return Math.min(100, total);
}

/** Convenience: analyse a whole transcript at once. */
export function analyzeTranscript(lines: string[]): {
  flags: DetectedFlag[];
  riskScore: number;
  flaggedLineIndexes: number[];
} {
  const seen = new Set<FlagCategory>();
  const flags: DetectedFlag[] = [];
  const flaggedLineIndexes: number[] = [];

  lines.forEach((line, index) => {
    const detected = detectRedFlags(line, lines.slice(0, index));
    if (detected.length > 0) flaggedLineIndexes.push(index);
    for (const flag of detected) {
      if (!seen.has(flag.category)) {
        seen.add(flag.category);
        flags.push(flag);
      }
    }
  });

  return {
    flags,
    riskScore: scoreFromCategories(Array.from(seen)),
    flaggedLineIndexes,
  };
}

/* -------------------------------------------------------------------------- */
/* Adaptive Monitoring State Machine & Cost Gating                            */
/* -------------------------------------------------------------------------- */

export const NATIVE_CALL_TIMEOUT_MS = 120000; // 120 seconds initial window for native calls
export const VOIP_CALL_TIMEOUT_MS = 90000;   // 90 seconds initial window for VoIP overlay calls
export const BURST_INTERVAL_MS = 120000;     // 2 minutes quiet period between downshifted bursts
export const BURST_DURATION_MS = 30000;      // 30 seconds sampling window during burst

export type MonitoringMode = 'CONTINUOUS' | 'DOWNSHIFTED_BURST';
export type DetectionWindow = 'INITIAL_CONTINUOUS' | 'BURST_SAMPLE' | 'RE_ESCALATED';
export type CallChannelType = 'NATIVE' | 'VOIP_WHATSAPP' | 'VOIP_TELEGRAM' | 'MANUAL';

export interface AdaptiveMonitoringState {
  mode: MonitoringMode;
  detectionWindow: DetectionWindow;
  isSttStreamingActive: boolean;
  burstRemainingMs: number;
  nextBurstInMs: number;
  statusLabel: string;
}

export interface AdaptiveStateParams {
  elapsedMs: number;
  channelType?: CallChannelType;
  threatLevel: 'SAFE' | 'SUSPICIOUS' | 'HIGH_RISK';
  hasEverFlaggedSuspicious: boolean;
}

/**
 * Computes the adaptive sampling state based on elapsed call duration, channel type,
 * and historical/active threat level.
 *
 * Rules:
 * 1. If any suspicious/high-risk vector was EVER detected, stay permanently in CONTINUOUS mode (RE_ESCALATED).
 * 2. If call is within initial budget window (120s native, 90s voip), stay in CONTINUOUS mode (INITIAL_CONTINUOUS).
 * 3. Once budget window expires with strictly SAFE history: downshift to 30s bursts every 2 minutes.
 * 4. Context sliding window is NEVER cleared on state transitions.
 */
export function computeAdaptiveMonitoringState(params: AdaptiveStateParams): AdaptiveMonitoringState {
  const {
    elapsedMs,
    channelType = 'NATIVE',
    threatLevel,
    hasEverFlaggedSuspicious,
  } = params;

  // Rule 1: Instant & permanent re-escalation if any threat vector is/was observed
  if (hasEverFlaggedSuspicious || threatLevel !== 'SAFE') {
    return {
      mode: 'CONTINUOUS',
      detectionWindow: 'RE_ESCALATED',
      isSttStreamingActive: true,
      burstRemainingMs: 0,
      nextBurstInMs: 0,
      statusLabel: 'Continuous Protection (Threat Flagged)',
    };
  }

  const initialTimeoutMs =
    channelType === 'VOIP_WHATSAPP' || channelType === 'VOIP_TELEGRAM'
      ? VOIP_CALL_TIMEOUT_MS
      : NATIVE_CALL_TIMEOUT_MS;

  // Rule 2: Initial continuous verification window
  if (elapsedMs < initialTimeoutMs) {
    const remainingInitSec = Math.ceil((initialTimeoutMs - elapsedMs) / 1000);
    return {
      mode: 'CONTINUOUS',
      detectionWindow: 'INITIAL_CONTINUOUS',
      isSttStreamingActive: true,
      burstRemainingMs: 0,
      nextBurstInMs: 0,
      statusLabel: `Continuous Verification (${remainingInitSec}s initial)`,
    };
  }

  // Rule 3: Downshifted Burst Mode (Cycle: 30s Burst + 120s Quiet = 150s Total)
  const timeInDownshift = elapsedMs - initialTimeoutMs;
  const cycleLengthMs = BURST_DURATION_MS + BURST_INTERVAL_MS;
  const phaseMs = timeInDownshift % cycleLengthMs;

  if (phaseMs < BURST_DURATION_MS) {
    // Inside active 30s burst sample
    const burstRemainingMs = BURST_DURATION_MS - phaseMs;
    return {
      mode: 'DOWNSHIFTED_BURST',
      detectionWindow: 'BURST_SAMPLE',
      isSttStreamingActive: true,
      burstRemainingMs,
      nextBurstInMs: 0,
      statusLabel: `Burst Sample Active (${Math.ceil(burstRemainingMs / 1000)}s left)`,
    };
  } else {
    // Inside 120s quiet cost-gated period
    const nextBurstInMs = cycleLengthMs - phaseMs;
    return {
      mode: 'DOWNSHIFTED_BURST',
      detectionWindow: 'BURST_SAMPLE',
      isSttStreamingActive: false,
      burstRemainingMs: 0,
      nextBurstInMs,
      statusLabel: `Cost-Gated Safe (Next sample in ${Math.ceil(nextBurstInMs / 1000)}s)`,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Call Trigger & Permissions Abstraction                                     */
/* -------------------------------------------------------------------------- */

export interface CallShieldPermissionStatus {
  microphone: boolean;
  overlay: boolean;
  notifications: boolean;
  canShield: boolean;
}

/**
 * Placeholder / platform-safe permission checker for Android Call Shielding.
 */
export async function checkCallShieldPermissions(): Promise<CallShieldPermissionStatus> {
  // In web/dev client, microphone is available via WebRTC / navigator.mediaDevices
  if (typeof navigator !== 'undefined' && navigator.mediaDevices) {
    return {
      microphone: true,
      overlay: true,
      notifications: true,
      canShield: true,
    };
  }
  return {
    microphone: true,
    overlay: true,
    notifications: true,
    canShield: true,
  };
}
