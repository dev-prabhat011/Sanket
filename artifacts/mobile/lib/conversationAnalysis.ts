/**
 * Sanket — conversation fraud analysis & SLM intent pipeline
 * ==========================================================
 *
 * Handles deterministic rule analysis, SLM sliding window context optimization,
 * Indian scam vector classification, and Drizzle/Supabase telemetry logging.
 */

declare const process: any;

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

export type FraudType = 'BANKING_IMPERSONATION' | 'DIGITAL_ARREST' | 'NONE';

export interface ConversationSignal {
  id: ConversationSignalId;
  weight: number;
  tone: 'caution' | 'critical';
  hi: string;
  en: string;
  action: string;
  category: FlagCategory;
  firedAtLine: number;
}

export interface ConversationAnalysis {
  riskScore: number;
  classification: RiskClassification;
  language: TranscriptLanguage;
  fraudType: FraudType;
  signals: ConversationSignal[];
  flaggedLines: boolean[];
}

export type SLMThreatLevel = 'SAFE' | 'SUSPICIOUS' | 'HIGH_RISK';

export interface SLMIntentResult {
  threat_level: SLMThreatLevel;
  tactics_detected: string[];
  corroborated_signals_count: number;
  confidence_score: number;
  primary_reason: string;
  model?: 'sarvam-prism' | 'heuristic-fallback';
  vector_probabilities?: Record<string, number>;
  threat_probabilities?: Record<SLMThreatLevel, number>;
  latency_ms?: {
    stt_latency_ms: number;
    slm_inference_ms: number;
    total_e2e_latency_ms: number;
  };
}

export interface TelemetryPayload {
  callId: string;
  userId?: string;
  threatLevel: SLMThreatLevel;
  tacticDetected: string;
  confidenceScore: number;
  languageCode: string;
  sttLatencyMs?: number;
  slmInferenceMs?: number;
  totalE2eLatencyMs?: number;
  monitoringMode?: 'CONTINUOUS' | 'DOWNSHIFTED_BURST';
  detectionWindow?: 'INITIAL_CONTINUOUS' | 'BURST_SAMPLE' | 'RE_ESCALATED';
}

/* -------------------------------------------------------------------------- */
/* Rules                                                                      */
/* -------------------------------------------------------------------------- */

interface SignalRule
  extends Omit<ConversationSignal, 'firedAtLine' | 'weight'> {
  phrases: string[];
}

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

const MAX_SCORE = 100;

/* -------------------------------------------------------------------------- */
/* Filler Word Filtering & Sliding Window                                     */
/* -------------------------------------------------------------------------- */

const FILLER_WORDS = new Set([
  'uh',
  'um',
  'ah',
  'er',
  'hmm',
  'like',
  'you know',
  'हाइ',
  'अं',
  'अरे',
  'मतलब',
]);

/**
 * Filter non-semantic filler words from a transcript string to conserve SLM context window.
 */
export function removeFillerWords(text: string): string {
  if (!text) return '';
  const words = text.split(/\s+/);
  const filtered = words.filter(
    (w) => !FILLER_WORDS.has(w.toLowerCase().replace(/[^a-zA-Z\u0900-\u097F]/g, ''))
  );
  return filtered.length > 0 ? filtered.join(' ') : text;
}

/**
 * Sliding Window Function:
 * Extracts the last N (default 5) meaningful utterances for the SLM,
 * stripping filler words to optimize token context window.
 */
export function getSlidingWindow(
  events: TranscriptEvent[],
  windowSize = 5
): TranscriptEvent[] {
  const cleanedEvents = events
    .map((event) => ({
      ...event,
      text: removeFillerWords(event.text),
    }))
    .filter((event) => event.text.trim().length > 0);

  return cleanedEvents.slice(-windowSize);
}

/* -------------------------------------------------------------------------- */
/* Multi-Vector Signal Corroboration & SLM Intent                             */
/* -------------------------------------------------------------------------- */

export const SLM_SYSTEM_PROMPT = `
You are an ultra-fast, security-focused Small Language Model (SLM) guarding Indian citizens against phone scams and Digital Arrest coercion.
Analyze the provided 5-utterance sliding window and output ONLY a valid, strict JSON object matching this exact schema:
{
  "threat_level": "SAFE" | "SUSPICIOUS" | "HIGH_RISK",
  "tactics_detected": ["<tactic 1>", "<tactic 2>"],
  "corroborated_signals_count": <integer>,
  "confidence_score": <number between 0.00 and 1.00>,
  "primary_reason": "<one concise sentence explaining verdict>"
}

CRITICAL SCAM VECTORS TO CORROBORATE:
1. AUTHORITY_IMPERSONATION: Claims of CBI, Police, Customs, TRAI/Telecom, Court, or RBI.
2. DIGITAL_ARREST_ISOLATION: Coercion to lock room doors, stay on Skype/WhatsApp video, or keep secret.
3. FINANCIAL_OTP_PRESSURE: Demands for urgent UPI transfers, security deposits, OTP/PIN, or bank freeze.
4. LEGAL_COERCION_ASSET_SEIZURE: Claims of illegal contraband/drugs in parcels, arrest warrants, or passport suspension.

CORROBORATION ESCALATION RULES:
- SAFE: Routine conversation, personal chat, delivery logistics, or standard bank verification without pressure (0 vectors).
- SUSPICIOUS: Presence of exactly 1 isolated vector (e.g. unverified authority mention OR mild payment mention without coercion).
- HIGH_RISK: At least 2 distinct corroborating vectors across the sliding window (e.g. Authority Impersonation + Digital Arrest isolation, or Authority Impersonation + Urgent UPI transfer demand).

FAIL-SAFE DIRECTIVE:
Output ONLY strict JSON. No markdown backticks, prose, or commentary.
`;

export interface VectorMatch {
  vector: 'AUTHORITY_IMPERSONATION' | 'DIGITAL_ARREST_ISOLATION' | 'FINANCIAL_OTP_PRESSURE' | 'LEGAL_COERCION_ASSET_SEIZURE';
  label: string;
  matchedText: string;
}

const VECTOR_KEYWORDS = {
  AUTHORITY_IMPERSONATION: [
    'cbi', 'police', 'customs', 'fedex', 'narcotics', 'telecom', 'trai', 'rbi',
    'cyber crime', 'cyber cell', 'high court', 'supreme court', 'enforcement directorate',
    'सीबीआई', 'पुलिस', 'कस्टम्स', 'कूरियर', 'अधिकारी', 'वारंट', 'साइबर सेल', 'आरबीआई', 'हाई कोर्ट',
  ],
  DIGITAL_ARREST_ISOLATION: [
    'digital arrest', 'isolate', 'stay in room', 'lock the door', "don't tell anyone",
    'skype video', 'whatsapp video', 'keep camera on', 'do not disconnect', 'secret investigation',
    'डिजिटल अरेस्ट', 'कमरे में बंद', 'दरवाजा बंद', 'किसी को मत बताना', 'कैमरा चालू रखो', 'वीडियो कॉल', 'कॉल मत काटना', 'सीक्रेट जांच',
  ],
  FINANCIAL_OTP_PRESSURE: [
    'urgent upi', 'send money', 'security deposit', 'refund verification', 'bank transfer',
    'rtgs', 'otp', 'pin', 'cvv', 'account freeze', 'bank account blocked', 'pay now',
    'यूपीआई', 'पैसे भेजो', 'सिक्योरिटी डिपॉजिट', 'खाता ब्लॉक', 'खाता सीज', 'ओटीपी', 'पिन', 'ट्रांसफर करो', 'तुरंत भुगतान',
  ],
  LEGAL_COERCION_ASSET_SEIZURE: [
    'arrest warrant', 'drugs found', 'illegal parcel', 'passport cancelled', 'money laundering',
    'sim blocked', 'fir registered', 'case registered', 'contraband',
    'गिरफ्तारी वारंट', 'ड्रग्स मिला', 'अवैध पार्सल', 'पासपोर्ट कैंसिल', 'मनी लॉन्ड्रिंग', 'एफआईआर', 'केस दर्ज',
  ],
};

/**
 * Deterministic multi-vector corroboration detector for low-latency & fallback parsing.
 */
export function detectCorroboratedVectors(windowEvents: TranscriptEvent[]): VectorMatch[] {
  const fullText = windowEvents.map((e) => e.text.toLowerCase()).join(' ');
  const matches: VectorMatch[] = [];

  for (const [vectorKey, keywords] of Object.entries(VECTOR_KEYWORDS)) {
    const matchedKeyword = keywords.find((kw) => fullText.includes(kw.toLowerCase()));
    if (matchedKeyword) {
      let label = 'Authority Impersonation';
      if (vectorKey === 'DIGITAL_ARREST_ISOLATION') label = 'Digital Arrest & Room Isolation';
      else if (vectorKey === 'FINANCIAL_OTP_PRESSURE') label = 'Urgent Financial / OTP Demand';
      else if (vectorKey === 'LEGAL_COERCION_ASSET_SEIZURE') label = 'Legal Threat & Asset Seizure';

      matches.push({
        vector: vectorKey as VectorMatch['vector'],
        label,
        matchedText: matchedKeyword,
      });
    }
  }

  return matches;
}

/**
 * Fail-Safe JSON parser for SLM responses:
 * Extracts JSON blocks using regex and holds prior threat level on parsing or network failure.
 */
export function parseSLMResponseSafe(
  rawResponse: string,
  previousThreatLevel: SLMThreatLevel = 'SAFE'
): SLMIntentResult {
  try {
    if (!rawResponse || typeof rawResponse !== 'string') {
      throw new Error('Empty or invalid raw response');
    }

    // Extract JSON block using regex if wrapped in markdown or conversational text
    const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON object found in SLM response');
    }

    const parsed = JSON.parse(jsonMatch[0]);

    const validLevels: SLMThreatLevel[] = ['SAFE', 'SUSPICIOUS', 'HIGH_RISK'];
    const threat_level: SLMThreatLevel = validLevels.includes(parsed.threat_level)
      ? parsed.threat_level
      : previousThreatLevel;

    const tactics_detected: string[] = Array.isArray(parsed.tactics_detected)
      ? parsed.tactics_detected
      : typeof parsed.tactic_detected === 'string' && parsed.tactic_detected !== 'NONE'
        ? [parsed.tactic_detected]
        : [];

    const corroborated_signals_count: number =
      typeof parsed.corroborated_signals_count === 'number'
        ? parsed.corroborated_signals_count
        : tactics_detected.length;

    const confidence_score: number =
      typeof parsed.confidence_score === 'number'
        ? Math.min(1.0, Math.max(0.0, parsed.confidence_score))
        : 0.9;

    const primary_reason: string =
      typeof parsed.primary_reason === 'string' && parsed.primary_reason.length > 0
        ? parsed.primary_reason
        : threat_level === 'HIGH_RISK'
          ? 'Multiple corroborating fraud vectors detected'
          : threat_level === 'SUSPICIOUS'
            ? 'Single unverified risk vector detected'
            : 'No coercive fraud patterns detected';

    return {
      threat_level,
      tactics_detected,
      corroborated_signals_count,
      confidence_score,
      primary_reason,
    };
  } catch (error) {
    console.warn('[parseSLMResponseSafe] JSON parsing error, applying Fail-Safe hold:', error);
    // FAIL-SAFE RULE: Hold the previous threat level; never fail open to SAFE
    return {
      threat_level: previousThreatLevel,
      tactics_detected: previousThreatLevel !== 'SAFE' ? ['Held from previous evaluation'] : [],
      corroborated_signals_count: previousThreatLevel === 'HIGH_RISK' ? 2 : previousThreatLevel === 'SUSPICIOUS' ? 1 : 0,
      confidence_score: 0.85,
      primary_reason: `Fail-Safe Active: Maintained ${previousThreatLevel} state due to transient response parsing fault.`,
    };
  }
}

const THREAT_RANK: Record<SLMThreatLevel, number> = {
  SAFE: 0,
  SUSPICIOUS: 1,
  HIGH_RISK: 2,
};

function getApiDomain(): string {
  return (
    (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_DOMAIN) ||
    'http://localhost:3000'
  );
}

function evaluateDeterministicFallback(
  windowEvents: TranscriptEvent[],
  previousThreatLevel: SLMThreatLevel,
  tSlmStart: number,
  tChunkSent?: number,
  reasonPrefix?: string
): SLMIntentResult {
  const detectedVectors = detectCorroboratedVectors(windowEvents);
  const uniqueVectorTypes = Array.from(new Set(detectedVectors.map((v) => v.vector)));
  const tacticsList = detectedVectors.map((v) => v.label);

  let threatLevel: SLMThreatLevel = 'SAFE';
  let primaryReason = 'Routine conversation / standard communication.';
  let confidenceScore = 0.95;

  if (uniqueVectorTypes.length >= 2) {
    threatLevel = 'HIGH_RISK';
    primaryReason = `Multi-signal corroboration: ${detectedVectors.map((v) => v.label).join(' + ')}`;
    confidenceScore = 0.98;
  } else if (uniqueVectorTypes.length === 1) {
    threatLevel = 'SUSPICIOUS';
    primaryReason = `Single isolated risk vector: ${detectedVectors[0]?.label}`;
    confidenceScore = 0.88;
  } else {
    threatLevel = 'SAFE';
    primaryReason = 'No coercive fraud vectors detected across the sliding window.';
    confidenceScore = 0.9;
  }

  // FAIL-SAFE RULE: On fallback, never auto-downgrade below the previous threat level
  if (THREAT_RANK[threatLevel] < THREAT_RANK[previousThreatLevel]) {
    threatLevel = previousThreatLevel;
    primaryReason = `Fail-Safe Active: Preserved ${previousThreatLevel} state while offline.`;
    confidenceScore = 0.85;
  } else if (reasonPrefix) {
    primaryReason = `${reasonPrefix} ${primaryReason}`;
  }

  const tVerdictEmitted = Date.now();
  const slmInferenceMs = Math.max(1, tVerdictEmitted - tSlmStart);
  const sttLatencyMs = tChunkSent ? Math.max(0, tSlmStart - tChunkSent) : 0;
  const totalE2eLatencyMs = tChunkSent ? Math.max(0, tVerdictEmitted - tChunkSent) : slmInferenceMs;

  return {
    threat_level: threatLevel,
    tactics_detected: tacticsList,
    corroborated_signals_count: uniqueVectorTypes.length,
    confidence_score: confidenceScore,
    primary_reason: primaryReason,
    model: 'heuristic-fallback',
    latency_ms: {
      stt_latency_ms: sttLatencyMs,
      slm_inference_ms: slmInferenceMs,
      total_e2e_latency_ms: totalE2eLatencyMs,
    },
  };
}

/**
 * Threat Analysis Function backed by Sarvam Prism (Decisions API) via api-server /api/analyze.
 * Keeps SARVAM_API_KEY strictly server-side and preserves the Fail-Safe hold rule:
 * if api-server or Sarvam Prism fails/times out, never auto-downgrades below previousThreatLevel.
 */
export async function analyzeSLMIntent(
  events: TranscriptEvent[],
  previousThreatLevel: SLMThreatLevel = 'SAFE',
  tChunkSent?: number
): Promise<SLMIntentResult> {
  const tSlmStart = Date.now();
  const windowEvents = getSlidingWindow(events, 5);

  if (windowEvents.length === 0) {
    const tVerdictEmitted = Date.now();
    return {
      threat_level: 'SAFE',
      tactics_detected: [],
      corroborated_signals_count: 0,
      confidence_score: 1.0,
      primary_reason: 'No conversation utterances recorded yet.',
      model: 'sarvam-prism',
      latency_ms: {
        stt_latency_ms: 0,
        slm_inference_ms: tVerdictEmitted - tSlmStart,
        total_e2e_latency_ms: tChunkSent ? tVerdictEmitted - tChunkSent : tVerdictEmitted - tSlmStart,
      },
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`${getApiDomain()}/api/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        events: windowEvents.map((e) => ({
          text: e.text,
          speaker: e.speaker,
          language: e.language,
        })),
        previousThreatLevel,
        tChunkSent,
      }),
    });

    if (!response.ok) {
      throw new Error(`/api/analyze returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as Partial<SLMIntentResult>;
    const validLevels: SLMThreatLevel[] = ['SAFE', 'SUSPICIOUS', 'HIGH_RISK'];
    const threat_level: SLMThreatLevel =
      data.threat_level && validLevels.includes(data.threat_level)
        ? data.threat_level
        : previousThreatLevel;

    const tVerdictEmitted = Date.now();
    const slmInferenceMs = data.latency_ms?.slm_inference_ms ?? Math.max(1, tVerdictEmitted - tSlmStart);
    const sttLatencyMs = data.latency_ms?.stt_latency_ms ?? (tChunkSent ? Math.max(0, tSlmStart - tChunkSent) : 0);
    const totalE2eLatencyMs =
      data.latency_ms?.total_e2e_latency_ms ??
      (tChunkSent ? Math.max(0, tVerdictEmitted - tChunkSent) : slmInferenceMs);

    return {
      threat_level,
      tactics_detected: Array.isArray(data.tactics_detected) ? data.tactics_detected : [],
      corroborated_signals_count:
        typeof data.corroborated_signals_count === 'number' ? data.corroborated_signals_count : 0,
      confidence_score:
        typeof data.confidence_score === 'number' ? Math.min(1.0, Math.max(0.0, data.confidence_score)) : 0.9,
      primary_reason:
        typeof data.primary_reason === 'string' && data.primary_reason.length > 0
          ? data.primary_reason
          : 'Evaluated by Sarvam Prism.',
      model: 'sarvam-prism',
      vector_probabilities: data.vector_probabilities,
      threat_probabilities: data.threat_probabilities,
      latency_ms: {
        stt_latency_ms: sttLatencyMs,
        slm_inference_ms: slmInferenceMs,
        total_e2e_latency_ms: totalE2eLatencyMs,
      },
    };
  } catch (err) {
    console.warn('[analyzeSLMIntent] Sarvam Prism unavailable, applying Fail-Safe fallback:', err);
    return evaluateDeterministicFallback(
      windowEvents,
      previousThreatLevel,
      tSlmStart,
      tChunkSent,
      '(Offline fallback)'
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

/* -------------------------------------------------------------------------- */
/* Server-Side Sarvam Helpers (Translate, Bulbul TTS, 105B Post-Call Summary) */
/* -------------------------------------------------------------------------- */

export async function translateWarningText(
  text: string,
  targetLanguageCode: string,
  sourceLanguageCode = 'auto'
): Promise<{ translated_text: string; model: string } | null> {
  try {
    const response = await fetch(`${getApiDomain()}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, targetLanguageCode, sourceLanguageCode }),
    });
    if (!response.ok) return null;
    return (await response.json()) as { translated_text: string; model: string };
  } catch (error) {
    console.warn('[translateWarningText] deferred:', error);
    return null;
  }
}

export async function fetchAlertAudio(
  text: string,
  languageCode: string,
  options?: { translate?: boolean; sourceLanguageCode?: string; speaker?: string }
): Promise<{ audio_base64: string; spoken_text: string; model: string } | null> {
  try {
    const response = await fetch(`${getApiDomain()}/api/alert-audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        languageCode,
        translate: options?.translate ?? true,
        sourceLanguageCode: options?.sourceLanguageCode ?? 'en-IN',
        speaker: options?.speaker,
      }),
    });
    if (!response.ok) return null;
    return (await response.json()) as { audio_base64: string; spoken_text: string; model: string };
  } catch (error) {
    console.warn('[fetchAlertAudio] deferred:', error);
    return null;
  }
}

export async function fetchPostCallSummary(
  events: TranscriptEvent[],
  threatLevel: SLMThreatLevel,
  tactics: string[],
  languageCode = 'en-IN'
): Promise<{ summary: string; model: string } | null> {
  try {
    const response = await fetch(`${getApiDomain()}/api/call-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: events.map((e) => ({
          text: e.text,
          speaker: e.speaker,
          language: e.language,
        })),
        threatLevel,
        tactics,
        languageCode,
      }),
    });
    if (!response.ok) return null;
    return (await response.json()) as { summary: string; model: string };
  } catch (error) {
    console.warn('[fetchPostCallSummary] deferred:', error);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Database Telemetry (Drizzle ORM & Supabase RLS)                             */
/* -------------------------------------------------------------------------- */

/**
 * Pushes threat telemetry data at call completion.
 * Adheres strictly to Drizzle ORM schema and Supabase RLS row isolation.
 */
export async function logThreatTelemetry(payload: TelemetryPayload): Promise<boolean> {
  try {
    const response = await fetch(`${getApiDomain()}/api/telemetry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        callId: payload.callId,
        userId: payload.userId,
        threatLevel: payload.threatLevel,
        tacticDetected: payload.tacticDetected,
        confidenceScore: payload.confidenceScore,
        languageCode: payload.languageCode || 'hi-IN',
        sttLatencyMs: payload.sttLatencyMs,
        slmInferenceMs: payload.slmInferenceMs,
        totalE2eLatencyMs: payload.totalE2eLatencyMs,
        monitoringMode: payload.monitoringMode || 'CONTINUOUS',
        detectionWindow: payload.detectionWindow || 'INITIAL_CONTINUOUS',
      }),
    });

    return response.ok;
  } catch (error) {
    console.warn('Threat telemetry logging deferred:', error);
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Existing Rule-based Analysis                                               */
/* -------------------------------------------------------------------------- */

export function analyzeConversation(
  events: TranscriptEvent[]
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
    signals.reduce((total, signal) => total + signal.weight, 0)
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

export function toDetectedFlags(
  signals: ConversationSignal[]
): DetectedFlag[] {
  return signals.map((signal) => ({
    category: signal.category,
    label: signal.en,
    weight: signal.weight,
    action: signal.action,
    matched: signal.hi,
  }));
}
