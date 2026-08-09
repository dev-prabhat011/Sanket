/**
 * Hardcoded demo transcripts.
 *
 * Real telephony audio is not accessible to third-party apps on iOS or
 * Android, so the transcript is scripted and streamed one line every
 * `LINE_INTERVAL_MS` to simulate live speech-to-text.
 */

export interface Scenario {
  id: string;
  /** Short label used in the scenario picker. */
  label: string;
  /** Caller identity shown on the in-call screen. */
  callerName: string;
  callerNumber: string;
  lines: string[];
}

export const LINE_INTERVAL_MS = 2500;

export const NORMAL_SCENARIO_ID = 'normal';

export const SCENARIOS: Scenario[] = [
  {
    id: 'bank_otp',
    label: 'Bank OTP Scam',
    callerName: 'Unknown',
    callerNumber: '+91 90045 11872',
    lines: [
      "Hello, this is calling from your bank's security department.",
      "We've detected suspicious activity on your account just now.",
      'To verify your identity, can you tell me the OTP that was just sent to your phone?',
      "If you don't do this within the next 5 minutes, your account will be permanently blocked.",
      'Sir, please hurry, I need that code right now.',
    ],
  },
  {
    id: 'customs_fine',
    label: 'Customs / Courier Fine',
    callerName: 'Unknown',
    callerNumber: '+91 88267 40913',
    lines: [
      'Hello, this is from the courier service regarding a package addressed to you.',
      'Your package has been held at customs due to a violation.',
      'To release it, you need to pay a small processing fee via UPI right now.',
      'If not paid within 30 minutes, legal action will be taken against you.',
    ],
  },
  {
    id: 'tech_support',
    label: 'Tech Support Remote Access',
    callerName: 'Unknown',
    callerNumber: '+91 70123 88450',
    lines: [
      "Hello, I'm calling from technical support, we've detected a virus on your computer.",
      'To fix this, I need you to install AnyDesk so I can access your screen remotely.',
      'Once installed, please share the access code with me.',
      "This is urgent, your data could be compromised if we don't act now.",
    ],
  },
  {
    id: NORMAL_SCENARIO_ID,
    label: 'Normal Call',
    callerName: 'Rahul Verma',
    callerNumber: '+91 98330 21764',
    lines: [
      "Hey, it's me, just calling to check what time we're meeting for lunch.",
      'I was thinking that new place near the mall, around 1pm?',
      'Let me know if that works, otherwise we can push it to 1:30.',
      'Alright, see you then, bye!',
    ],
  },
];

export function getScenario(id: string | undefined): Scenario {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0]!;
}
