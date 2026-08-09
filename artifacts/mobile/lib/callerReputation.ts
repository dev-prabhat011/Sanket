/**
 * CallShield — caller reputation layer
 * ====================================
 *
 * The detection engine (`detectionEngine.ts`) scores what is *said* during a
 * call. This module scores *who is calling*, keyed by phone number, and is the
 * single source of truth for:
 *
 *   - the demo caller records (name, category, score, evidence, community data)
 *   - number normalisation, so a lookup is stable regardless of formatting
 *   - the reconciliation rule between a reputation score and a transcript score
 *   - the deterministic assembly of the user-facing explanation
 *
 * Everything here is local, offline and pure: the same number always produces
 * the same score, evidence and explanation. There is no network call, no model
 * and no randomness — this is a reputation *database lookup*, not a prediction.
 */

import type { DetectedFlag } from './detectionEngine';

/* -------------------------------------------------------------------------- */
/* Classification                                                             */
/* -------------------------------------------------------------------------- */

export type RiskClassification = 'SAFE' | 'SUSPICIOUS' | 'LIKELY_FRAUD';

/** Score at or above which a caller stops being "safe". */
export const SUSPICIOUS_THRESHOLD = 25;
/** Score at or above which a caller is called out as likely fraud. */
export const LIKELY_FRAUD_THRESHOLD = 65;

/** Classification is always derived from the displayed score, never stored. */
export function classifyScore(score: number): RiskClassification {
  if (score >= LIKELY_FRAUD_THRESHOLD) return 'LIKELY_FRAUD';
  if (score >= SUSPICIOUS_THRESHOLD) return 'SUSPICIOUS';
  return 'SAFE';
}

export const CLASSIFICATION_LABEL: Record<RiskClassification, string> = {
  SAFE: 'SAFE',
  SUSPICIOUS: 'SUSPICIOUS',
  LIKELY_FRAUD: 'LIKELY FRAUD',
};

/* -------------------------------------------------------------------------- */
/* Shapes                                                                     */
/* -------------------------------------------------------------------------- */

export type SignalTone = 'positive' | 'caution' | 'critical';

/** One piece of weighted evidence behind a score. */
export interface RiskSignal {
  id: string;
  /** Short consumer-facing name, e.g. "Known scam number". */
  label: string;
  /** Plain-English sentence explaining what this means for the user. */
  description: string;
  /** Points this signal contributes. `null` for reassuring signals. */
  weight: number | null;
  tone: SignalTone;
  source: 'reputation' | 'transcript';
}

/** What other CallShield users have said about this number. */
export interface CommunityIntel {
  reports: number;
  /** Human recency string, e.g. "12 minutes ago". Null when never reported. */
  lastReported: string | null;
  /** Most frequent report category, e.g. "Financial scam". */
  dominantCategory: string | null;
}

export interface CallerReputation {
  /** Display formatting of the number, as it appears in the call log. */
  number: string;
  name: string;
  /** One-line identity description shown under the caller name. */
  category: string;
  classification: RiskClassification;
  /** Fixed, deterministic reputation score (0-100). */
  score: number;
  signals: RiskSignal[];
  community: CommunityIntel;
  /** Pre-written closing guidance used as the last line of the explanation. */
  advice: string;
}

/* -------------------------------------------------------------------------- */
/* Demo caller database                                                       */
/* -------------------------------------------------------------------------- */

export const REPUTATIONS: CallerReputation[] = [
  {
    number: '+91 98765 43210',
    name: 'Rahul Sharma',
    category: 'Personal contact · saved in your address book',
    classification: 'SAFE',
    score: 8,
    advice: 'Nothing here needs your attention. Answer as you normally would.',
    community: {
      reports: 0,
      lastReported: null,
      dominantCategory: null,
    },
    signals: [
      {
        id: 'trusted-contact',
        label: 'Trusted contact',
        description:
          'This number is saved in your address book, so CallShield already knows who is calling.',
        weight: null,
        tone: 'positive',
        source: 'reputation',
      },
      {
        id: 'call-history',
        label: 'Long two-way history',
        description:
          'You and this number have called each other regularly over the past year.',
        weight: null,
        tone: 'positive',
        source: 'reputation',
      },
      {
        id: 'no-reports',
        label: 'No community reports',
        description:
          'No CallShield user has ever reported this number for spam or fraud.',
        weight: null,
        tone: 'positive',
        source: 'reputation',
      },
    ],
  },
  {
    number: '+91 91234 56789',
    name: 'Unknown Business',
    category: 'Unverified business number · not in your contacts',
    classification: 'SUSPICIOUS',
    score: 54,
    advice:
      'Treat this as unconfirmed rather than proven. Do not share personal or financial details until you know who is calling, and let it ring out if you are unsure.',
    community: {
      reports: 8,
      lastReported: '3 hours ago',
      dominantCategory: 'Telemarketing',
    },
    signals: [
      {
        id: 'unverified-identity',
        label: 'Caller identity is unverified',
        description:
          'This number is not registered to a verified business and is not in your contacts, so CallShield cannot confirm who it belongs to.',
        weight: 20,
        tone: 'caution',
        source: 'reputation',
      },
      {
        id: 'few-reports',
        label: 'A small number of community reports',
        description:
          '8 CallShield users have flagged this number. That is a warning sign, not proof of a scam.',
        weight: 15,
        tone: 'caution',
        source: 'reputation',
      },
      {
        id: 'recent-activation',
        label: 'Recently activated number',
        description:
          'This number first appeared on the network 9 days ago. New numbers are often used briefly by scammers, though plenty of legitimate businesses are new too.',
        weight: 12,
        tone: 'caution',
        source: 'reputation',
      },
      {
        id: 'burst-calling',
        label: 'High volume of short calls',
        description:
          'It places many very short calls in a row — a pattern seen in cold sales as well as in fraud.',
        weight: 7,
        tone: 'caution',
        source: 'reputation',
      },
    ],
  },
  {
    number: '+91 99887 77665',
    name: 'QuickLoan Services',
    category: 'Instant loan offer · unregistered lender',
    classification: 'LIKELY_FRAUD',
    score: 91,
    advice:
      'Do not share OTPs, passwords, bank details or payment information with this caller. A genuine lender never asks for an upfront fee or a one-time password over the phone.',
    community: {
      reports: 47,
      lastReported: '12 minutes ago',
      dominantCategory: 'Financial scam',
    },
    signals: [
      {
        id: 'known-scam-number',
        label: 'Known scam number',
        description:
          'This exact number appears on CallShield’s on-device list of numbers confirmed to run loan and advance-fee scams.',
        weight: 40,
        tone: 'critical',
        source: 'reputation',
      },
      {
        id: 'community-reports',
        label: 'Reported by the community',
        description:
          '47 CallShield users have reported this number, and the reports keep arriving.',
        weight: 20,
        tone: 'critical',
        source: 'reputation',
      },
      {
        id: 'loan-scam-pattern',
        label: 'Matches a loan scam pattern',
        description:
          'Callers on this number offer an instant pre-approved loan, then ask for a processing fee or an OTP before releasing it.',
        weight: 15,
        tone: 'critical',
        source: 'reputation',
      },
      {
        id: 'caller-profile',
        label: 'Suspicious caller profile',
        description:
          'The number is unregistered, was activated recently and calls hundreds of people a day.',
        weight: 10,
        tone: 'critical',
        source: 'reputation',
      },
    ],
  },
];

/* -------------------------------------------------------------------------- */
/* Lookup                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Strip everything that is not a digit so "+91 98765 43210",
 * "+919876543210" and "91 98765 43210" all resolve to the same key.
 */
export function normalizeNumber(value: string): string {
  return value.replace(/\D/g, '');
}

const BY_NUMBER: Map<string, CallerReputation> = new Map(
  REPUTATIONS.map((entry) => [normalizeNumber(entry.number), entry]),
);

/** Reputation for a number, or `null` when CallShield has never seen it. */
export function lookupReputation(
  number: string | null | undefined,
): CallerReputation | null {
  if (!number) return null;
  return BY_NUMBER.get(normalizeNumber(number)) ?? null;
}

/* -------------------------------------------------------------------------- */
/* Report categories                                                          */
/* -------------------------------------------------------------------------- */

export interface ReportCategory {
  id: string;
  label: string;
  description: string;
}

export const REPORT_CATEGORIES: ReportCategory[] = [
  {
    id: 'financial_scam',
    label: 'Financial Scam',
    description: 'Loan, investment or refund offers that ask for money first',
  },
  {
    id: 'phishing',
    label: 'Phishing / OTP Fraud',
    description: 'Asked for an OTP, PIN, password or card details',
  },
  {
    id: 'robocall',
    label: 'Robocall / Spam',
    description: 'Automated or recorded calls you never asked for',
  },
  {
    id: 'telemarketing',
    label: 'Telemarketing',
    description: 'Unwanted sales calls from a real person',
  },
  {
    id: 'harassment',
    label: 'Harassment / Abuse',
    description: 'Threatening, abusive or repeated unwanted calls',
  },
];

/* -------------------------------------------------------------------------- */
/* Reconciliation: reputation score + transcript score                        */
/* -------------------------------------------------------------------------- */

export interface AssessmentInput {
  number: string;
  /** Contact name from the call log, when the phone knows one. */
  name?: string | null;
  /** True when the call was screened by the transcript engine. */
  analyzed: boolean;
  /** Risk score produced by the transcript engine (0 when not analysed). */
  transcriptScore?: number;
  transcriptFlags?: DetectedFlag[];
  /** Extra reports filed by this user during the session. */
  extraReports?: number;
}

export interface RiskAssessment {
  /** True when at least one of reputation / transcript produced a score. */
  scored: boolean;
  /** True when the number matched the reputation database. */
  knownCaller: boolean;
  displayName: string;
  number: string;
  /** Identity line under the caller name. */
  category: string;
  /** The score shown to the user, or null when nothing could be assessed. */
  score: number | null;
  classification: RiskClassification | null;
  /** One-line verdict summary shown inside the risk card. */
  summary: string;
  /** Union of reputation signals and transcript flags, strongest first. */
  signals: RiskSignal[];
  community: CommunityIntel | null;
  /** Deterministically assembled paragraphs. Empty when unscored. */
  explanation: string[];
}

/**
 * The one place that decides what score the user sees.
 *
 * Rule: the displayed score is the HIGHER of the caller's reputation score and
 * the transcript score, the evidence is the union of both sets of signals, and
 * the classification is derived from the displayed score. Taking the maximum
 * keeps a known-bad number pinned to its reputation score during and after a
 * live call, while a call from an unknown number behaves exactly as it did
 * before this layer existed.
 */
export function assessCall(input: AssessmentInput): RiskAssessment {
  const reputation = lookupReputation(input.number);
  const transcriptFlags = input.transcriptFlags ?? [];
  const transcriptScore = input.analyzed ? (input.transcriptScore ?? 0) : 0;

  const displayName = reputation?.name ?? input.name ?? input.number;

  // Nothing known about the number and the call was never screened: refuse to
  // invent a score, a reason or a report count.
  if (!reputation && !input.analyzed) {
    return {
      scored: false,
      knownCaller: false,
      displayName,
      number: input.number,
      category: 'Unable to verify caller',
      score: null,
      classification: null,
      summary:
        'This number is not in CallShield’s reputation data and the call was never screened, so there is nothing to score.',
      signals: [],
      community: null,
      explanation: [],
    };
  }

  const score = Math.max(reputation?.score ?? 0, transcriptScore);
  const classification = classifyScore(score);

  const signals: RiskSignal[] = [
    ...(reputation?.signals ?? []),
    ...transcriptFlags.map<RiskSignal>((flag) => ({
      id: `transcript-${flag.category}`,
      label: flag.label,
      description: flag.action,
      weight: flag.weight,
      tone: 'critical',
      source: 'transcript',
    })),
  ].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));

  const community = resolveCommunity(reputation, input.extraReports ?? 0);

  const assessment: RiskAssessment = {
    scored: true,
    knownCaller: reputation !== null,
    displayName,
    number: input.number,
    category:
      reputation?.category ??
      (input.name
        ? 'Screened call · caller not in reputation data'
        : 'Unknown number · screened during the call'),
    score,
    classification,
    summary: summaryFor(classification, reputation !== null),
    signals,
    community,
    explanation: [],
  };

  assessment.explanation = buildExplanation(assessment, reputation?.advice);
  return assessment;
}

function resolveCommunity(
  reputation: CallerReputation | null,
  extraReports: number,
): CommunityIntel | null {
  if (!reputation) return null;
  if (extraReports <= 0) return reputation.community;
  return {
    reports: reputation.community.reports + extraReports,
    lastReported: 'just now',
    dominantCategory: reputation.community.dominantCategory,
  };
}

function summaryFor(
  classification: RiskClassification,
  knownCaller: boolean,
): string {
  if (classification === 'LIKELY_FRAUD') {
    return 'Strong evidence that this caller is running a scam.';
  }
  if (classification === 'SUSPICIOUS') {
    return knownCaller
      ? 'Warning signs, but nothing confirmed. Stay careful.'
      : 'This call raised warning signs while it was screened.';
  }
  return 'No warning signs found for this caller.';
}

/** Community report volume, expressed as a confidence in that volume. */
export type Credibility = 'none' | 'low' | 'moderate' | 'high';

export function credibilityOf(reports: number): Credibility {
  if (reports >= 25) return 'high';
  if (reports >= 5) return 'moderate';
  if (reports > 0) return 'low';
  return 'none';
}

export const CREDIBILITY_LABEL: Record<Credibility, string> = {
  none: 'No reports yet',
  low: 'Low confidence',
  moderate: 'Moderate confidence',
  high: 'High confidence',
};

/* -------------------------------------------------------------------------- */
/* Explanation assembly                                                       */
/* -------------------------------------------------------------------------- */

function joinSignalNames(signals: RiskSignal[]): string {
  const names = signals.map((signal) =>
    signal.weight === null
      ? signal.label.toLowerCase()
      : `${signal.label.toLowerCase()} (+${signal.weight})`,
  );
  if (names.length === 1) return names[0]!;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Build the user-facing explanation strictly from the structured assessment.
 *
 * Every clause below is generated from a field that exists on the assessment,
 * so the copy can never claim something the evidence does not contain. There
 * is no free-text generation and no model involved.
 */
export function buildExplanation(
  assessment: RiskAssessment,
  advice?: string,
): string[] {
  if (!assessment.scored || assessment.score === null) return [];

  const lines: string[] = [];
  const { score, classification, signals, community } = assessment;

  if (classification === 'LIKELY_FRAUD') {
    lines.push(
      `CallShield scored this caller ${score} out of 100, which falls in the likely-fraud range.`,
    );
  } else if (classification === 'SUSPICIOUS') {
    lines.push(
      `CallShield scored this caller ${score} out of 100, which falls in the suspicious range. None of these signals is confirmed on its own.`,
    );
  } else {
    lines.push(
      `CallShield scored this caller ${score} out of 100, which falls in the safe range.`,
    );
  }

  const topSignals = signals.slice(0, 2);
  if (topSignals.length > 0) {
    const weighted = topSignals.some((signal) => signal.weight !== null);
    lines.push(
      weighted
        ? `The strongest factors are ${joinSignalNames(topSignals)}.`
        : `That is based on ${joinSignalNames(topSignals)}.`,
    );
  }

  if (community && community.reports > 0) {
    const people = community.reports === 1 ? 'person has' : 'people have';
    const category = community.dominantCategory
      ? `, most often for ${community.dominantCategory.toLowerCase()}`
      : '';
    const recency = community.lastReported
      ? `, and the most recent report came in ${community.lastReported}`
      : '';
    lines.push(
      `${community.reports} ${people} reported this number${category}${recency}.`,
    );
  } else if (community) {
    lines.push('No CallShield user has reported this number.');
  }

  if (advice) lines.push(advice);

  return lines;
}
