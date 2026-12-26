import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import app from "./app";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"] || "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const server = http.createServer(app);

// Real-Time STT WebSocket Server attached to the HTTP server
const wss = new WebSocketServer({ server, path: "/api/stt" });

const SARVAM_WS_URL = "wss://api.sarvam.ai/speech-to-text-realtime/ws";

function buildSarvamWsUrl(): string {
  const params = new URLSearchParams({
    model: "saaras:v4",
    language_code: "auto", // Auto-detect across 22 Indian languages + English
    mode: "codemix", // Preserve Hinglish / Tanglish code-switched speech
    encoding: "linear16",
    sample_rate: "16000",
    endpointing: "vad",
  });
  return `${SARVAM_WS_URL}?${params.toString()}`;
}

function getSarvamApiKey(): string {
  return process.env.SARVAM_API_KEY || process.env.SARVAM_SUBSCRIPTION_KEY || "";
}

wss.on("connection", (clientWs, req) => {
  const clientIp = req.socket.remoteAddress;
  logger.info({ clientIp }, "Mobile client connected to STT WebSocket pipeline");

  let sarvamWs: WebSocket | null = null;
  const audioBufferQueue: Buffer[] = [];
  let isSarvamReady = false;
  let latestChunkSentTimestamp = 0;

  const sarvamApiKey = getSarvamApiKey();
  if (sarvamApiKey) {
    try {
      sarvamWs = new WebSocket(buildSarvamWsUrl(), {
        headers: {
          "Api-Subscription-Key": sarvamApiKey,
        },
      });

      sarvamWs.on("open", () => {
        logger.info({ model: "saaras:v4" }, "Connected to Sarvam AI Realtime STT WebSocket");
        isSarvamReady = true;

        // Flush buffered audio chunks
        while (audioBufferQueue.length > 0) {
          const chunk = audioBufferQueue.shift();
          if (chunk && sarvamWs?.readyState === WebSocket.OPEN) {
            sarvamWs.send(chunk);
          }
        }
      });

      sarvamWs.on("message", (data: Buffer | string) => {
        try {
          const payload = JSON.parse(data.toString());
          const eventType = payload.type || payload.event || "";
          logger.debug({ eventType, payload }, "Received message from Sarvam AI STT");

          if (eventType === "error") {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: "error",
                  message: payload.message || "STT Engine Error",
                  details: payload.code || payload.error,
                })
              );
            }
            return;
          }

          // Extract transcription details across saaras:v4 realtime events
          const text = payload.transcript || payload.text || payload.results?.[0]?.transcript || "";
          const languageCode =
            payload.language_code || payload.detected_language || payload.results?.[0]?.language_code || "hi-IN";
          const isFinal = eventType !== "transcript.partial";

          if (text && clientWs.readyState === WebSocket.OPEN) {
            const now = Date.now();
            const chunkSent = latestChunkSentTimestamp || now;
            const sttLatencyMs = Math.max(0, now - chunkSent);

            clientWs.send(
              JSON.stringify({
                type: "transcript",
                event: eventType || (isFinal ? "transcript.final" : "transcript.partial"),
                is_final: isFinal,
                text,
                language_code: languageCode,
                timestamp: now,
                speaker: payload.speaker || "caller",
                confidence: payload.confidence || 0.95,
                t_chunk_sent: chunkSent,
                t_stt_received: now,
                stt_latency_ms: sttLatencyMs,
              })
            );
          }
        } catch (err) {
          logger.error({ err, data: data.toString() }, "Failed to parse Sarvam STT payload");
        }
      });

      sarvamWs.on("error", (err) => {
        logger.error({ err }, "Sarvam AI WebSocket error");
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(
            JSON.stringify({
              type: "error",
              message: "STT Engine Connection Error",
              details: err.message,
            })
          );
        }
      });

      sarvamWs.on("close", (code, reason) => {
        logger.info({ code, reason: reason.toString() }, "Sarvam AI WebSocket closed");
        isSarvamReady = false;
      });
    } catch (err) {
      logger.error({ err }, "Error instantiating Sarvam WebSocket connection");
    }
  } else {
    logger.warn("SARVAM_API_KEY environment variable is missing. Operating in passthrough / demo mode.");
  }

  // Handle incoming messages / audio chunks from mobile client
  clientWs.on("message", (message: Buffer | string, isBinary: boolean) => {
    if (isBinary || Buffer.isBuffer(message)) {
      latestChunkSentTimestamp = Date.now();
      const audioChunk = Buffer.isBuffer(message)
        ? message
        : typeof message === "string"
          ? Buffer.from(message, "utf-8")
          : Buffer.from(message as unknown as ArrayBuffer);
      if (sarvamWs && isSarvamReady && sarvamWs.readyState === WebSocket.OPEN) {
        sarvamWs.send(audioChunk);
      } else if (sarvamWs) {
        audioBufferQueue.push(audioChunk);
      }
    } else {
      // Handle control JSON text messages from mobile client
      try {
        const textMsg = message.toString();
        const json = JSON.parse(textMsg);
        if (json.type === "ping" && clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(JSON.stringify({ type: "pong", timestamp: Date.now() }));
        } else if (json.type === "audio_base64" && json.data) {
          latestChunkSentTimestamp = json.t_chunk_sent || Date.now();
          const audioChunk = Buffer.from(json.data, "base64");
          if (sarvamWs && isSarvamReady && sarvamWs.readyState === WebSocket.OPEN) {
            sarvamWs.send(audioChunk);
          } else if (sarvamWs) {
            audioBufferQueue.push(audioChunk);
          }
        }
      } catch (e) {
        logger.debug({ msg: message.toString() }, "Non-JSON text message received from mobile client");
      }
    }
  });

  clientWs.on("close", () => {
    logger.info("Mobile client disconnected from STT WebSocket pipeline");
    if (sarvamWs && sarvamWs.readyState === WebSocket.OPEN) {
      try {
        sarvamWs.send(JSON.stringify({ event: "end" }));
      } catch {
        // Ignore send errors while closing
      }
      sarvamWs.close();
    }
    sarvamWs = null;
  });

  clientWs.on("error", (err) => {
    logger.error({ err }, "Mobile client WebSocket error");
  });
});

server.listen(port, () => {
  logger.info({ port }, `Server & STT WebSocket Pipeline listening on port ${port}`);
});
