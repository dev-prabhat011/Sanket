/**
 * Server-side Sarvam AI client (zero extra dependencies — uses native Node 22 fetch).
 * Keeps SARVAM_API_KEY strictly on the server; never logs or returns the key.
 */

export type ThreatLevel = "SAFE" | "SUSPICIOUS" | "HIGH_RISK";

export type ScamVectorKey =
  | "authority_impersonation"
  | "digital_arrest_isolation"
  | "financial_otp_pressure"
  | "legal_coercion_asset_seizure";

export interface TranscriptUtterance {
  text: string;
  speaker?: string;
  language?: string;
}

export interface PrismThreatVerdict {
  threat_level: ThreatLevel;
  tactics_detected: string[];
  corroborated_signals_count: number;
  confidence_score: number;
  primary_reason: string;
  vector_probabilities: Record<ScamVectorKey, number>;
  threat_probabilities: Record<ThreatLevel, number>;
  model: "sarvam-prism";
  latency_ms: {
    slm_inference_ms: number;
  };
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
}

const SARVAM_BASE_URL = "https://api.sarvam.ai";

const VECTOR_LABELS: Record<ScamVectorKey, string> = {
  authority_impersonation: "Authority Impersonation",
  digital_arrest_isolation: "Digital Arrest & Room Isolation",
  financial_otp_pressure: "Urgent Financial / OTP Demand",
  legal_coercion_asset_seizure: "Legal Threat & Asset Seizure",
};

const VECTOR_KEYS = Object.keys(VECTOR_LABELS) as ScamVectorKey[];
const VECTOR_THRESHOLD = 0.55;

const MAYURA_SUPPORTED_LANGS = new Set([
  "en-IN",
  "hi-IN",
  "bn-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "od-IN",
  "pa-IN",
  "ta-IN",
  "te-IN",
]);

export function getSarvamApiKey(): string {
  return process.env.SARVAM_API_KEY || process.env.SARVAM_SUBSCRIPTION_KEY || "";
}

function normalizeLanguageCode(code?: string): string {
  if (!code) return "hi-IN";
  if (code.includes("-")) return code;
  const shortMap: Record<string, string> = {
    en: "en-IN",
    hi: "hi-IN",
    ta: "ta-IN",
    te: "te-IN",
    bn: "bn-IN",
    gu: "gu-IN",
    kn: "kn-IN",
    ml: "ml-IN",
    mr: "mr-IN",
    pa: "pa-IN",
    od: "od-IN",
  };
  return shortMap[code.toLowerCase()] || "hi-IN";
}

function authHeaders(apiKey: string): Record<string, string> {
  return {
    "api-subscription-key": apiKey,
    "Content-Type": "application/json",
  };
}

export function formatSlidingWindowState(events: TranscriptUtterance[]): string {
  return events
    .slice(-5)
    .map((e) => {
      const speaker = e.speaker === "user" ? "Victim" : "Caller";
      return `${speaker}: ${e.text.trim()}`;
    })
    .filter((line) => line.length > 0)
    .join("\n");
}

/**
 * Evaluate a 5-utterance sliding window using Sarvam Prism (Decisions API).
 * Returns calibrated probabilities for each scam vector with zero free-form text generation
 * (eliminating JSON parse failures).
 */
export async function evaluateThreatWithPrism(
  events: TranscriptUtterance[],
  timeoutMs = 10000
): Promise<PrismThreatVerdict> {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured on api-server");
  }

  const state = formatSlidingWindowState(events);
  const start = Date.now();

  const response = await fetch(`${SARVAM_BASE_URL}/v2/systemone`, {
    method: "POST",
    headers: authHeaders(apiKey),
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: "sarvam-prism",
      state,
      questions: {
        authority_impersonation: {
          type: "noul",
          instructions:
            "Does the caller claim to be CBI, Police, Customs, FedEx/courier officials, TRAI/Telecom, Court, Enforcement Directorate, RBI, or bank fraud department?",
        },
        digital_arrest_isolation: {
          type: "noul",
          instructions:
            "Does the caller pressure the person to stay alone, lock the door, keep the video call on, not disconnect, or keep the call secret from family?",
        },
        financial_otp_pressure: {
          type: "noul",
          instructions:
            "Does the caller demand an urgent UPI transfer, payment, security deposit, fine, bank transfer, OTP, PIN, or threaten immediate account/electricity cutoff unless paid?",
        },
        legal_coercion_asset_seizure: {
          type: "noul",
          instructions:
            "Does the caller mention an arrest warrant, drugs or illegal contraband in a parcel, money laundering, FIR, passport suspension, or asset seizure?",
        },
        threat_level: {
          type: "choice",
          instructions:
            "Overall phone scam risk level for this conversation snippet based on corroborating Indian scam signals.",
          criteria: {
            SAFE: "Routine conversation, personal chat, standard delivery or bank call without coercion",
            SUSPICIOUS: "One isolated warning sign or unverified authority/payment mention without corroborating coercion",
            HIGH_RISK: "Two or more corroborating coercion signals (e.g., authority impersonation plus isolation, legal threat, or urgent payment/OTP demand)",
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Sarvam Prism API returned ${response.status}: ${body.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    answers?: Record<string, any>;
    usage?: { input_tokens: number; output_tokens: number };
  };
  const answers = data.answers || {};

  const vectorProbabilities: Record<ScamVectorKey, number> = {
    authority_impersonation: Number(answers.authority_impersonation?.noul ?? 0),
    digital_arrest_isolation: Number(answers.digital_arrest_isolation?.noul ?? 0),
    financial_otp_pressure: Number(answers.financial_otp_pressure?.noul ?? 0),
    legal_coercion_asset_seizure: Number(answers.legal_coercion_asset_seizure?.noul ?? 0),
  };

  const tacticsDetected = VECTOR_KEYS.filter(
    (key) => vectorProbabilities[key] >= VECTOR_THRESHOLD
  ).map((key) => VECTOR_LABELS[key]);

  const rawProbs = answers.threat_level?.probabilities || {};
  const threatProbabilities: Record<ThreatLevel, number> = {
    SAFE: Number(rawProbs.SAFE ?? 0),
    SUSPICIOUS: Number(rawProbs.SUSPICIOUS ?? 0),
    HIGH_RISK: Number(rawProbs.HIGH_RISK ?? 0),
  };

  const prismChoice = answers.threat_level?.choice as ThreatLevel | undefined;
  const corroboratedCount = tacticsDetected.length;

  // Safety-first escalation combining calibrated choice & corroborated vectors
  let threatLevel: ThreatLevel = "SAFE";
  if (corroboratedCount >= 2 || prismChoice === "HIGH_RISK") {
    threatLevel = "HIGH_RISK";
  } else if (corroboratedCount === 1 || prismChoice === "SUSPICIOUS") {
    threatLevel = "SUSPICIOUS";
  }

  const primaryReason =
    threatLevel === "HIGH_RISK"
      ? tacticsDetected.length > 0
        ? `Multi-signal corroboration: ${tacticsDetected.join(" + ")}`
        : "High-risk scam coercion pattern detected by Sarvam Prism."
      : threatLevel === "SUSPICIOUS"
        ? tacticsDetected.length > 0
          ? `Single risk vector detected: ${tacticsDetected[0]}`
          : "Isolated suspicious signal detected by Sarvam Prism."
        : "No coercive fraud vectors detected across the sliding window.";

  const confidenceScore = Math.min(
    1,
    Math.max(0, Number(threatProbabilities[threatLevel] || answers.threat_level?.confidence || 0.9))
  );

  return {
    threat_level: threatLevel,
    tactics_detected: tacticsDetected,
    corroborated_signals_count: corroboratedCount,
    confidence_score: Number(confidenceScore.toFixed(4)),
    primary_reason: primaryReason,
    vector_probabilities: vectorProbabilities,
    threat_probabilities: threatProbabilities,
    model: "sarvam-prism",
    latency_ms: {
      slm_inference_ms: Math.max(1, Date.now() - start),
    },
    usage: data.usage,
  };
}

/**
 * Translate a warning or post-call report into any supported Indian language.
 * Uses mayura:v1 (colloquial) for its 11 languages, and sarvam-translate:v1 for the rest.
 */
export async function translateText(
  input: string,
  targetLanguageCode: string,
  sourceLanguageCode = "auto",
  timeoutMs = 10000
): Promise<{ translated_text: string; model: string; source_language_code: string; target_language_code: string }> {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured on api-server");
  }

  const target = normalizeLanguageCode(targetLanguageCode);
  const source = sourceLanguageCode === "auto" ? "auto" : normalizeLanguageCode(sourceLanguageCode);
  const canUseMayura =
    MAYURA_SUPPORTED_LANGS.has(target) && (source === "auto" || MAYURA_SUPPORTED_LANGS.has(source));
  const model = canUseMayura ? "mayura:v1" : "sarvam-translate:v1";

  const body: Record<string, unknown> = {
    input: input.slice(0, model === "mayura:v1" ? 1000 : 2000),
    source_language_code: source === "auto" && !canUseMayura ? "en-IN" : source,
    target_language_code: target,
    model,
    mode: canUseMayura ? "modern-colloquial" : "formal",
  };

  const response = await fetch(`${SARVAM_BASE_URL}/translate`, {
    method: "POST",
    headers: authHeaders(apiKey),
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Sarvam Translate API returned ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    translated_text: string;
    source_language_code?: string;
  };

  return {
    translated_text: data.translated_text,
    model,
    source_language_code: data.source_language_code || source,
    target_language_code: target,
  };
}

/**
 * Synthesize a short spoken alert via Sarvam TTS.
 * Defaults to bulbul:v4-flash; set SARVAM_TTS_MODEL (and optional SARVAM_TTS_SPEAKER)
 * in the server environment to use Sarvam's latest TTS model without exposing preview IDs.
 */
export async function synthesizeAlertSpeech(
  text: string,
  languageCode: string,
  speaker?: string,
  timeoutMs = 90000
): Promise<{ audio_base64: string; model: string; language_code: string; request_id?: string }> {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured on api-server");
  }

  const normalized = normalizeLanguageCode(languageCode);
  const ttsLanguage = MAYURA_SUPPORTED_LANGS.has(normalized) ? normalized : "en-IN";
  const envModel = (process.env.SARVAM_TTS_MODEL || "").trim();
  const ttsModel = envModel || "bulbul:v4-flash";
  const resolvedSpeaker = speaker || (process.env.SARVAM_TTS_SPEAKER || "").trim() || undefined;
  const maxChars = envModel ? 500 : 2500;

  const payload: Record<string, unknown> = {
    text: text.slice(0, maxChars),
    language_code: ttsLanguage,
    model: ttsModel,
  };
  if (resolvedSpeaker) payload.speaker = resolvedSpeaker;

  const response = await fetch(`${SARVAM_BASE_URL}/text-to-speech`, {
    method: "POST",
    headers: authHeaders(apiKey),
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Sarvam TTS API returned ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as { request_id?: string; audios?: string[] };
  const audioBase64 = data.audios?.[0];
  if (!audioBase64) {
    throw new Error("Sarvam TTS API returned empty audio payload");
  }

  return {
    audio_base64: audioBase64,
    model: envModel ? "sarvam-latest-tts" : "bulbul:v4-flash",
    language_code: ttsLanguage,
    request_id: data.request_id,
  };
}

/**
 * Generate a calm post-call explanation and draft cybercrime (1930 / cybercrime.gov.in)
 * incident summary using Sarvam 105B Conversations.
 */
export async function generatePostCallSummary(
  events: TranscriptUtterance[],
  threatLevel: ThreatLevel,
  tactics: string[],
  languageCode = "en-IN",
  timeoutMs = 20000
): Promise<{ summary: string; model: "sarvam-105b-conversations" }> {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured on api-server");
  }

  const transcript = events
    .slice(-30)
    .map((e) => `${e.speaker === "user" ? "Victim" : "Caller"}: ${e.text.trim()}`)
    .join("\n");

  const targetLang = normalizeLanguageCode(languageCode);

  const response = await fetch(`${SARVAM_BASE_URL}/v2/chat/completions`, {
    method: "POST",
    headers: authHeaders(apiKey),
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model: "sarvam-105b-conversations",
      max_tokens: 350,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You are Sanket, an Indian anti-scam call assistant. Write a concise, calm post-call safety summary (under 150 words) explaining what happened, recommended next steps (including calling 1930 or reporting on cybercrime.gov.in if high risk), and a 2-sentence incident description suitable for filing a complaint. Reply in the language requested by the user.",
        },
        {
          role: "user",
          content: `Language: ${targetLang}\nDetected Threat Level: ${threatLevel}\nTactics: ${tactics.join(", ") || "None"}\n\nTranscript:\n${transcript}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Sarvam Chat API returned ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const summary = data.choices?.[0]?.message?.content?.trim();
  if (!summary) {
    throw new Error("Sarvam Chat API returned empty summary");
  }

  return {
    summary,
    model: "sarvam-105b-conversations",
  };
}
