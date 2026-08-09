import AsyncStorage from '@react-native-async-storage/async-storage';
import { lookupReputation } from './callerReputation';
import { FRAUD_THRESHOLD, type DetectedFlag } from './detectionEngine';

/**
 * On-device call history persistence.
 * =====================================
 *
 * CallShield has NO backend. Everything the app knows about a call lives in
 * AsyncStorage on the phone under a single JSON key. Nothing is ever uploaded.
 *
 * Storage shape: `CALLS_KEY -> JSON.stringify(CallRecord[])`, newest first.
 * `SEED_KEY` records that the demo history was written once, so re-opening the
 * app does not duplicate (or resurrect) seeded rows.
 */

/**
 * Bump BOTH keys whenever the seed set changes — a device that already seeded
 * an older demo history would otherwise never see the new callers.
 */
const CALLS_KEY = 'callshield:calls:v2';
const SEED_KEY = 'callshield:seeded:v2';

export type CallDirection = 'incoming' | 'outgoing' | 'missed';

export interface TranscriptLine {
  text: string;
  /** True when the detection engine raised at least one flag on this line. */
  flagged: boolean;
}

export interface CallRecord {
  id: string;
  /** Contact name when known, otherwise null (number-only caller). */
  name: string | null;
  number: string;
  direction: CallDirection;
  /** Epoch milliseconds. */
  timestamp: number;
  durationSec: number;
  /** True when this call was screened by the detection engine. */
  analyzed: boolean;
  riskScore: number;
  flagged: boolean;
  flags: DetectedFlag[];
  transcript: TranscriptLine[];
}

/** React Native safe id generator (the `uuid` package needs web crypto). */
export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

/** Convert a live risk score into the "fraud" boolean stored on the record. */
export function isFraudScore(riskScore: number): boolean {
  return riskScore >= FRAUD_THRESHOLD;
}

function minutesAgo(minutes: number): number {
  return Date.now() - minutes * 60 * 1000;
}

/**
 * Epoch ms for a wall-clock time earlier today.
 *
 * If that time has not happened yet (the app is opened in the morning) the
 * whole demo set is shifted back so no call is ever timestamped in the future,
 * while the gaps between the three callers are preserved.
 */
function todayAt(hour: number, minute: number, fallbackMinutesAgo: number): number {
  const now = new Date();
  const at = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute,
    0,
    0,
  ).getTime();
  return at <= now.getTime() ? at : minutesAgo(fallbackMinutesAgo);
}

/**
 * The three reputation scenarios that drive the demo. Their name, score and
 * fraud verdict all come from the reputation module so there is exactly one
 * source of truth for a caller's risk.
 */
function buildScenarioCalls(): CallRecord[] {
  const scenarios: Array<{
    number: string;
    direction: CallDirection;
    durationSec: number;
    timestamp: number;
  }> = [
    {
      number: '+91 98765 43210',
      direction: 'incoming',
      durationSec: 246,
      timestamp: todayAt(14, 42, 6),
    },
    {
      number: '+91 91234 56789',
      direction: 'missed',
      durationSec: 0,
      timestamp: todayAt(13, 18, 90),
    },
    {
      number: '+91 99887 77665',
      direction: 'incoming',
      durationSec: 34,
      timestamp: todayAt(12, 4, 164),
    },
  ];

  return scenarios.map((scenario) => {
    const reputation = lookupReputation(scenario.number);
    const riskScore = reputation?.score ?? 0;
    return {
      id: createId(),
      name: reputation?.name ?? null,
      number: scenario.number,
      direction: scenario.direction,
      timestamp: scenario.timestamp,
      durationSec: scenario.durationSec,
      // Never screened live — the risk comes from the caller's reputation.
      analyzed: false,
      riskScore,
      // Only a likely-fraud verdict earns the red "Flagged" badge; a merely
      // suspicious caller must not be presented as confirmed fraud.
      flagged: reputation?.classification === 'LIKELY_FRAUD',
      flags: [],
      transcript: [],
    };
  });
}

/**
 * Realistic starter history so Recents never looks empty during the demo.
 * These are plain call-log rows — they were never screened, so they carry no
 * transcript and no fraud verdict.
 */
function buildSeedCalls(): CallRecord[] {
  const seeds: Array<
    Pick<CallRecord, 'name' | 'number' | 'direction' | 'durationSec'> & {
      minutes: number;
    }
  > = [
    {
      name: 'Rahul Verma',
      number: '+91 98330 21764',
      direction: 'incoming',
      durationSec: 252,
      minutes: 95,
    },
    {
      name: null,
      number: '+91 98214 55190',
      direction: 'missed',
      durationSec: 0,
      minutes: 260,
    },
    {
      name: 'Mom',
      number: '+91 98110 20455',
      direction: 'outgoing',
      durationSec: 723,
      minutes: 1180,
    },
    {
      name: 'Priya Sharma',
      number: '+91 99871 30926',
      direction: 'incoming',
      durationSec: 107,
      minutes: 1325,
    },
    {
      name: null,
      number: '+91 74000 21188',
      direction: 'missed',
      durationSec: 0,
      minutes: 2760,
    },
    {
      name: 'Divya Nair',
      number: '+91 90040 77218',
      direction: 'outgoing',
      durationSec: 502,
      minutes: 4210,
    },
  ];

  const history: CallRecord[] = seeds.map((seed) => ({
    id: createId(),
    name: seed.name,
    number: seed.number,
    direction: seed.direction,
    timestamp: minutesAgo(seed.minutes),
    durationSec: seed.durationSec,
    analyzed: false,
    riskScore: 0,
    flagged: false,
    flags: [],
    transcript: [],
  }));

  return [...buildScenarioCalls(), ...history];
}

/** Read the full call log, seeding demo entries the very first time. */
export async function loadCalls(): Promise<CallRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(CALLS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as CallRecord[];
      return sortNewestFirst(parsed);
    }

    const alreadySeeded = await AsyncStorage.getItem(SEED_KEY);
    if (alreadySeeded === 'true') return [];

    const seeded = sortNewestFirst(buildSeedCalls());
    await AsyncStorage.multiSet([
      [CALLS_KEY, JSON.stringify(seeded)],
      [SEED_KEY, 'true'],
    ]);
    return seeded;
  } catch {
    // A corrupt payload should never brick the dialer — fall back to empty.
    return [];
  }
}

/** Persist the whole list. Callers always pass the complete, ordered array. */
export async function saveCalls(calls: CallRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(CALLS_KEY, JSON.stringify(calls));
  } catch {
    // Writing failed (storage full / unavailable). The in-memory list is still
    // correct for this session, so the UI keeps working.
  }
}

/** Wipe the log and re-seed on next load. Used by the "clear history" action. */
export async function clearCalls(): Promise<void> {
  await AsyncStorage.multiRemove([CALLS_KEY, SEED_KEY]);
}

export function sortNewestFirst(calls: CallRecord[]): CallRecord[] {
  return [...calls].sort((a, b) => b.timestamp - a.timestamp);
}
