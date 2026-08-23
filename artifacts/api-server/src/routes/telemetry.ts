import express from "express";
import { db, callThreatTelemetryTable } from "@workspace/db";
import { logger } from "../lib/logger";

const router = express.Router();

router.post("/telemetry", async (req: any, res: any) => {
  try {
    const {
      callId,
      userId,
      threatLevel,
      tacticDetected,
      confidenceScore,
      languageCode,
      sttLatencyMs,
      slmInferenceMs,
      totalE2eLatencyMs,
      monitoringMode,
      detectionWindow,
    } = req.body || {};

    if (!callId || !threatLevel) {
      return res.status(400).json({ error: "Missing required fields: callId, threatLevel" });
    }

    if (process.env.DATABASE_URL) {
      await db.insert(callThreatTelemetryTable).values({
        callId,
        userId: userId || null,
        threatLevel: threatLevel || "SAFE",
        tacticDetected: tacticDetected || "NONE",
        confidenceScore: Number(confidenceScore) || 0.0,
        languageCode: languageCode || "hi-IN",
        sttLatencyMs: sttLatencyMs !== undefined ? Number(sttLatencyMs) : null,
        slmInferenceMs: slmInferenceMs !== undefined ? Number(slmInferenceMs) : null,
        totalE2eLatencyMs: totalE2eLatencyMs !== undefined ? Number(totalE2eLatencyMs) : null,
        monitoringMode: monitoringMode || "CONTINUOUS",
        detectionWindow: detectionWindow || "INITIAL_CONTINUOUS",
      });
      logger.info({ callId, threatLevel, totalE2eLatencyMs, monitoringMode }, "Logged threat telemetry to database");
    } else {
      logger.info({ body: req.body }, "Telemetry received (Database connection offline)");
    }

    return res.status(200).json({ success: true, loggedAt: new Date().toISOString() });
  } catch (error) {
    logger.error({ error }, "Error logging threat telemetry");
    return res.status(500).json({ error: "Failed to persist telemetry" });
  }
});

export default router;
