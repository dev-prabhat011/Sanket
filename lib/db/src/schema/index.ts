import { pgTable, text, uuid, timestamp, doublePrecision } from "drizzle-orm/pg-core";

/**
 * Call Threat Telemetry Table (Supabase Drizzle Schema)
 * Configured with Row Level Security (RLS) support for sensitive call metadata.
 */
export const callThreatTelemetryTable = pgTable("call_threat_telemetry", {
  id: uuid("id").defaultRandom().primaryKey(),
  callId: text("call_id").notNull(),
  userId: uuid("user_id"), // Corresponds to auth.users.id in Supabase RLS
  threatLevel: text("threat_level", { enum: ["SAFE", "SUSPICIOUS", "HIGH_RISK"] }).notNull(),
  tacticDetected: text("tactic_detected").notNull(),
  confidenceScore: doublePrecision("confidence_score").notNull(),
  languageCode: text("language_code").notNull().default("hi-IN"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type InsertCallThreatTelemetry = typeof callThreatTelemetryTable.$inferInsert;
export type CallThreatTelemetry = typeof callThreatTelemetryTable.$inferSelect;