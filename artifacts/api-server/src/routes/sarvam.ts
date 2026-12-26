import express from "express";
import { logger } from "../lib/logger";
import {
  evaluateThreatWithPrism,
  generatePostCallSummary,
  getSarvamApiKey,
  synthesizeAlertSpeech,
  translateText,
  type ThreatLevel,
  type TranscriptUtterance,
} from "../lib/sarvam";

const router = express.Router();

const VALID_THREAT_LEVELS = new Set<ThreatLevel>(["SAFE", "SUSPICIOUS", "HIGH_RISK"]);

function parsePreviousThreatLevel(value: unknown): ThreatLevel {
  return typeof value === "string" && VALID_THREAT_LEVELS.has(value as ThreatLevel)
    ? (value as ThreatLevel)
    : "SAFE";
}

function normalizeEvents(raw: unknown): TranscriptUtterance[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      text: typeof item.text === "string" ? item.text.trim() : "",
      speaker: typeof item.speaker === "string" ? item.speaker : "caller",
      language: typeof item.language === "string" ? item.language : undefined,
    }))
    .filter((item) => item.text.length > 0);
}

/**
 * POST /api/analyze
 * Evaluates a 5-utterance sliding window with Sarvam Prism (Decisions API).
 * On missing key or upstream failure, returns 503 with failSafe: true and the held threat level.
 */
router.post("/analyze", async (req: any, res: any) => {
  const previousThreatLevel = parsePreviousThreatLevel(req.body?.previousThreatLevel);
  const events = normalizeEvents(req.body?.events);
  const tChunkSent = typeof req.body?.tChunkSent === "number" ? req.body.tChunkSent : undefined;

  if (events.length === 0) {
    return res.status(200).json({
      threat_level: "SAFE",
      tactics_detected: [],
      corroborated_signals_count: 0,
      confidence_score: 1.0,
      primary_reason: "No conversation utterances recorded yet.",
      model: "sarvam-prism",
      latency_ms: { stt_latency_ms: 0, slm_inference_ms: 0, total_e2e_latency_ms: 0 },
    });
  }

  if (!getSarvamApiKey()) {
    logger.warn("SARVAM_API_KEY missing; returning fail-safe hold from /api/analyze");
    return res.status(503).json({
      error: "SARVAM_API_KEY not configured",
      failSafe: true,
      threat_level: previousThreatLevel,
    });
  }

  const tStart = Date.now();
  try {
    const verdict = await evaluateThreatWithPrism(events);
    const sttLatencyMs = tChunkSent ? Math.max(0, tStart - tChunkSent) : 0;
    const totalE2eLatencyMs = tChunkSent
      ? Math.max(0, Date.now() - tChunkSent)
      : verdict.latency_ms.slm_inference_ms;

    return res.status(200).json({
      ...verdict,
      latency_ms: {
        stt_latency_ms: sttLatencyMs,
        slm_inference_ms: verdict.latency_ms.slm_inference_ms,
        total_e2e_latency_ms: totalE2eLatencyMs,
      },
    });
  } catch (error) {
    logger.error({ error }, "Sarvam Prism /api/analyze failed; enforcing fail-safe hold");
    return res.status(503).json({
      error: "Upstream threat evaluation failed",
      failSafe: true,
      threat_level: previousThreatLevel,
    });
  }
});

/**
 * POST /api/translate
 * Translates warning banners or report text into any supported Indian language.
 */
router.post("/translate", async (req: any, res: any) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const targetLanguageCode =
    typeof req.body?.targetLanguageCode === "string" ? req.body.targetLanguageCode : "hi-IN";
  const sourceLanguageCode =
    typeof req.body?.sourceLanguageCode === "string" ? req.body.sourceLanguageCode : "auto";

  if (!text) {
    return res.status(400).json({ error: "Missing required field: text" });
  }
  if (!getSarvamApiKey()) {
    return res.status(503).json({ error: "SARVAM_API_KEY not configured" });
  }

  try {
    const result = await translateText(text, targetLanguageCode, sourceLanguageCode);
    return res.status(200).json(result);
  } catch (error) {
    logger.error({ error }, "Sarvam /api/translate failed");
    return res.status(502).json({ error: "Translation request failed" });
  }
});

/**
 * POST /api/alert-audio
 * Optionally translates a warning message, then synthesizes spoken alert audio via bulbul:v4-flash.
 */
router.post("/alert-audio", async (req: any, res: any) => {
  const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const languageCode = typeof req.body?.languageCode === "string" ? req.body.languageCode : "hi-IN";
  const sourceLanguageCode =
    typeof req.body?.sourceLanguageCode === "string" ? req.body.sourceLanguageCode : "en-IN";
  const shouldTranslate = Boolean(req.body?.translate);
  const speaker = typeof req.body?.speaker === "string" ? req.body.speaker : undefined;

  if (!rawText) {
    return res.status(400).json({ error: "Missing required field: text" });
  }
  if (!getSarvamApiKey()) {
    return res.status(503).json({ error: "SARVAM_API_KEY not configured" });
  }

  try {
    let spokenText = rawText;
    let translationModel: string | undefined;

    if (shouldTranslate && languageCode !== sourceLanguageCode) {
      const translated = await translateText(rawText, languageCode, sourceLanguageCode);
      spokenText = translated.translated_text;
      translationModel = translated.model;
    }

    const audio = await synthesizeAlertSpeech(spokenText, languageCode, speaker);
    return res.status(200).json({
      ...audio,
      spoken_text: spokenText,
      translation_model: translationModel,
    });
  } catch (error) {
    logger.error({ error }, "Sarvam /api/alert-audio failed");
    return res.status(502).json({ error: "Alert audio synthesis failed" });
  }
});

/**
 * POST /api/call-summary
 * Generates a calm post-call safety explanation and draft 1930 / cybercrime.gov.in summary
 * using sarvam-105b-conversations.
 */
router.post("/call-summary", async (req: any, res: any) => {
  const events = normalizeEvents(req.body?.events);
  const threatLevel = parsePreviousThreatLevel(req.body?.threatLevel);
  const tactics = Array.isArray(req.body?.tactics)
    ? req.body.tactics.filter((t: unknown): t is string => typeof t === "string")
    : [];
  const languageCode = typeof req.body?.languageCode === "string" ? req.body.languageCode : "en-IN";

  if (events.length === 0) {
    return res.status(400).json({ error: "Missing required field: events" });
  }
  if (!getSarvamApiKey()) {
    return res.status(503).json({ error: "SARVAM_API_KEY not configured" });
  }

  try {
    const result = await generatePostCallSummary(events, threatLevel, tactics, languageCode);
    return res.status(200).json(result);
  } catch (error) {
    logger.error({ error }, "Sarvam /api/call-summary failed");
    return res.status(502).json({ error: "Post-call summary generation failed" });
  }
});

export default router;
