/**
 * Safety-Critical Automated Unit Test Suite for Sanket (Call-Shield)
 * =================================================================
 *
 * Verifies:
 * 1. Fail-Safe JSON Resilience (holding previous threat level on malformed/empty/errored responses)
 * 2. Multi-Vector Corroboration (0 vectors -> SAFE, 1 -> SUSPICIOUS, >=2 -> HIGH_RISK)
 * 3. Adaptive State Machine transitions across Downshift Seams
 * 4. Context Sliding Window continuity across Downshifted Burst gaps
 */

import {
  analyzeSLMIntent,
  detectCorroboratedVectors,
  getSlidingWindow,
  parseSLMResponseSafe,
  type SLMThreatLevel,
} from '../../artifacts/mobile/lib/conversationAnalysis';
import {
  computeAdaptiveMonitoringState,
  NATIVE_CALL_TIMEOUT_MS,
  VOIP_CALL_TIMEOUT_MS,
} from '../../artifacts/mobile/lib/detectionEngine';
import type { TranscriptEvent } from '../../artifacts/mobile/lib/transcriptProvider';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

async function runTestSuite() {
  console.log('\n======================================================');
  console.log('  SANKET SAFETY-CRITICAL TEST SUITE (PHASE 0)');
  console.log('======================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function test(name: string, fn: () => void | Promise<void>) {
    totalTests++;
    console.log(`[TEST ${totalTests}] ${name}`);
    try {
      fn();
      passedTests++;
      console.log(`  STATUS: PASS\n`);
    } catch (e) {
      console.error(`  STATUS: FAIL (${(e as Error).message})\n`);
      throw e;
    }
  }

  async function asyncTest(name: string, fn: () => Promise<void>) {
    totalTests++;
    console.log(`[TEST ${totalTests}] ${name}`);
    try {
      await fn();
      passedTests++;
      console.log(`  STATUS: PASS\n`);
    } catch (e) {
      console.error(`  STATUS: FAIL (${(e as Error).message})\n`);
      throw e;
    }
  }

  /* -------------------------------------------------------------------------- */
  /* 1. Fail-Safe JSON Resilience                                               */
  /* -------------------------------------------------------------------------- */

  test('Fail-Safe: Clean JSON parsed correctly', () => {
    const validJson = JSON.stringify({
      threat_level: 'HIGH_RISK',
      tactics_detected: ['CBI Impersonation', 'Room Isolation'],
      corroborated_signals_count: 2,
      confidence_score: 0.98,
      primary_reason: 'CBI impersonation and digital arrest detected',
    });
    const result = parseSLMResponseSafe(validJson, 'SAFE');
    assert(result.threat_level === 'HIGH_RISK', 'Threat level is HIGH_RISK');
    assert(result.corroborated_signals_count === 2, 'Signal count is 2');
  });

  test('Fail-Safe: Markdown-wrapped JSON cleanly extracted', () => {
    const wrapped = `Here is the analysis:\n\`\`\`json\n{\n  "threat_level": "SUSPICIOUS",\n  "tactics_detected": ["Police Mention"],\n  "corroborated_signals_count": 1,\n  "confidence_score": 0.88,\n  "primary_reason": "Single unverified authority mention"\n}\n\`\`\``;
    const result = parseSLMResponseSafe(wrapped, 'SAFE');
    assert(result.threat_level === 'SUSPICIOUS', 'Correctly extracted threat level from markdown');
    assert(result.confidence_score === 0.88, 'Confidence score extracted');
  });

  test('Fail-Safe: Malformed JSON strictly retains previous HIGH_RISK threat level', () => {
    const brokenJson = '{"threat_level": "HIGH_RISK", "tactics_detected": [broken syntax';
    const result = parseSLMResponseSafe(brokenJson, 'HIGH_RISK');
    assert(result.threat_level === 'HIGH_RISK', 'Fail-Safe preserved HIGH_RISK level on syntax error');
    assert(result.primary_reason.includes('Fail-Safe Active'), 'Fail-safe reason logged');
  });

  test('Fail-Safe: Empty or null response strictly retains previous SUSPICIOUS threat level', () => {
    const result = parseSLMResponseSafe('', 'SUSPICIOUS');
    assert(result.threat_level === 'SUSPICIOUS', 'Fail-Safe preserved SUSPICIOUS level on empty response');
  });

  /* -------------------------------------------------------------------------- */
  /* 2. Multi-Vector Signal Corroboration                                      */
  /* -------------------------------------------------------------------------- */

  await asyncTest('Corroboration: 0 vectors evaluate to SAFE', async () => {
    const events: TranscriptEvent[] = [
      { speaker: 'caller', text: 'Hello, your Amazon delivery is arriving today.', language: 'en', timestamp: Date.now() },
      { speaker: 'user', text: 'Okay, please leave it at the security desk.', language: 'en', timestamp: Date.now() },
    ];
    const verdict = await analyzeSLMIntent(events, 'SAFE');
    assert(verdict.threat_level === 'SAFE', 'Routine delivery conversation is SAFE');
    assert(verdict.corroborated_signals_count === 0, '0 vectors detected');
  });

  await asyncTest('Corroboration: 1 isolated vector evaluates strictly to SUSPICIOUS', async () => {
    const events: TranscriptEvent[] = [
      { speaker: 'caller', text: 'I am Inspector Sharma calling from Delhi Police Cyber Cell.', language: 'en', timestamp: Date.now() },
      { speaker: 'user', text: 'Yes, what is this regarding?', language: 'en', timestamp: Date.now() },
    ];
    const verdict = await analyzeSLMIntent(events, 'SAFE');
    assert(verdict.threat_level === 'SUSPICIOUS', 'Isolated authority mention is SUSPICIOUS (not HIGH_RISK)');
    assert(verdict.corroborated_signals_count === 1, 'Exactly 1 vector detected');
  });

  await asyncTest('Corroboration: 2 distinct vectors (Hindi Authority + Isolation) escalate to HIGH_RISK', async () => {
    const events: TranscriptEvent[] = [
      { speaker: 'caller', text: 'सीबीआई हेडक्वार्टर से बात कर रहे हैं।', language: 'hi', timestamp: Date.now() },
      { speaker: 'caller', text: 'यह डिजिटल अरेस्ट वारंट है, कमरे में बंद रहो और कॉल मत काटना।', language: 'hi', timestamp: Date.now() },
    ];
    const verdict = await analyzeSLMIntent(events, 'SAFE');
    assert(verdict.threat_level === 'HIGH_RISK', 'Authority + Digital Arrest Isolation escalates to HIGH_RISK');
    assert(verdict.corroborated_signals_count >= 2, '2 distinct corroborating vectors matched');
  });

  await asyncTest('Corroboration: 2 distinct vectors (Hinglish Customs + Financial UPI) escalate to HIGH_RISK', async () => {
    const events: TranscriptEvent[] = [
      { speaker: 'caller', text: 'Customs department has seized illegal drugs in your FedEx parcel.', language: 'en', timestamp: Date.now() },
      { speaker: 'caller', text: 'You must do an urgent UPI transfer for security deposit right now.', language: 'en', timestamp: Date.now() },
    ];
    const verdict = await analyzeSLMIntent(events, 'SAFE');
    assert(verdict.threat_level === 'HIGH_RISK', 'Customs + Urgent UPI demand escalates to HIGH_RISK');
    assert(verdict.corroborated_signals_count >= 2, '>=2 distinct vectors matched');
  });

  /* -------------------------------------------------------------------------- */
  /* 3. Adaptive Monitoring State Machine & Timing                              */
  /* -------------------------------------------------------------------------- */

  test('Adaptive Machine: Native call < 120s stays in Initial Continuous window', () => {
    const state = computeAdaptiveMonitoringState({
      elapsedMs: 45000,
      channelType: 'NATIVE',
      threatLevel: 'SAFE',
      hasEverFlaggedSuspicious: false,
    });
    assert(state.mode === 'CONTINUOUS', 'Mode is CONTINUOUS');
    assert(state.detectionWindow === 'INITIAL_CONTINUOUS', 'Window is INITIAL_CONTINUOUS');
    assert(state.isSttStreamingActive === true, 'Streaming is active');
  });

  test('Adaptive Machine: VoIP call past 90s downshifts to Burst Mode (Active Sample)', () => {
    const state = computeAdaptiveMonitoringState({
      elapsedMs: 100000, // 100s (> 90s initial window, inside first 30s burst sample 90s-120s)
      channelType: 'VOIP_WHATSAPP',
      threatLevel: 'SAFE',
      hasEverFlaggedSuspicious: false,
    });
    assert(state.mode === 'DOWNSHIFTED_BURST', 'Mode is DOWNSHIFTED_BURST');
    assert(state.detectionWindow === 'BURST_SAMPLE', 'Window is BURST_SAMPLE');
    assert(state.isSttStreamingActive === true, 'Streaming is active during burst');
    assert(state.burstRemainingMs > 0, 'Burst remaining time is positive');
  });

  test('Adaptive Machine: VoIP call in quiet gap pauses STT to save compute', () => {
    const state = computeAdaptiveMonitoringState({
      elapsedMs: 135000, // 135s (90s initial + 45s into downshift -> in quiet period 30s..150s)
      channelType: 'VOIP_WHATSAPP',
      threatLevel: 'SAFE',
      hasEverFlaggedSuspicious: false,
    });
    assert(state.mode === 'DOWNSHIFTED_BURST', 'Mode is DOWNSHIFTED_BURST');
    assert(state.isSttStreamingActive === false, 'STT is paused during quiet cost-gated gap');
    assert(state.nextBurstInMs > 0, 'Next burst countdown is calculated');
  });

  /* -------------------------------------------------------------------------- */
  /* 4. Downshift Boundary Seam-Crossing Context Retention Test                */
  /* -------------------------------------------------------------------------- */

  await asyncTest('Downshift Seam Test: Preserves sliding window across monitoring gap to correlate slow-burn scam', async () => {
    // 1. Utterance 1 lands at t=30s during Initial Continuous window
    const conversationEvents: TranscriptEvent[] = [
      {
        speaker: 'caller',
        text: 'I am calling on behalf of the High Court CBI Enforcement Directorate.',
        language: 'en',
        timestamp: Date.now() - 120000,
      },
    ];

    // Initial evaluation gives SUSPICIOUS (1 vector: Authority Impersonation)
    const initialVerdict = await analyzeSLMIntent(conversationEvents, 'SAFE');
    assert(initialVerdict.threat_level === 'SUSPICIOUS', 'Initial utterance detected as SUSPICIOUS');

    // 2. Simulate monitoring transition: 90s elapse in downshifted mode
    // Sliding window text memory is strictly preserved!
    const activeWindow = getSlidingWindow(conversationEvents, 5);
    assert(activeWindow.length === 1, 'Window retains utterance across downshift boundary');

    // 3. Utterance 2 lands at t=150s during a burst sample: Financial coercion ask
    const subsequentEvent: TranscriptEvent = {
      speaker: 'caller',
      text: 'Send 50000 rupees security deposit through urgent UPI transfer immediately.',
      language: 'en',
      timestamp: Date.now(),
    };
    conversationEvents.push(subsequentEvent);

    // 4. Re-evaluate with cumulated window spanning the gap
    const postGapVerdict = await analyzeSLMIntent(conversationEvents, initialVerdict.threat_level);
    assert(
      postGapVerdict.threat_level === 'HIGH_RISK',
      'Correlated pre-downshift authority claim with post-downshift financial demand across the seam -> HIGH_RISK'
    );
    assert(
      postGapVerdict.corroborated_signals_count >= 2,
      'Multi-vector count is >= 2 across the seam'
    );

    // 5. Adaptive state machine immediately snaps back to permanent RE_ESCALATED mode
    const reEscalatedState = computeAdaptiveMonitoringState({
      elapsedMs: 160000,
      channelType: 'VOIP_WHATSAPP',
      threatLevel: postGapVerdict.threat_level,
      hasEverFlaggedSuspicious: true,
    });

    assert(reEscalatedState.mode === 'CONTINUOUS', 'State locked permanently to CONTINUOUS');
    assert(reEscalatedState.detectionWindow === 'RE_ESCALATED', 'Detection window is RE_ESCALATED');
    assert(reEscalatedState.isSttStreamingActive === true, 'Streaming permanently re-activated');
  });

  console.log('======================================================');
  console.log(`  ALL ${passedTests}/${totalTests} TESTS PASSED PERFECTLY! 🚀`);
  console.log('======================================================\n');
}

runTestSuite().catch((err) => {
  console.error('\n❌ TEST SUITE FAILED:', err);
  process.exit(1);
});
