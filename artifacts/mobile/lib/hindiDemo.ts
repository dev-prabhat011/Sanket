/**
 * Sanket — the Hindi conversation demo
 * ====================================
 *
 * A single scripted call that demonstrates the product thesis: Sanket
 * understands what a caller is *saying* in the user's own language, not just
 * which number they are calling from.
 *
 * The caller is deliberately NOT in `callerReputation.ts`. A number with a
 * reputation entry is pinned to its reputation score the moment the call
 * connects (see `assessCall`), which would show the final verdict before the
 * scammer has said a word. An unknown number forces the score to come from the
 * conversation alone — which is the entire point of this screen.
 *
 * All copy is authored Hindi, not machine translation of an English original.
 */

export const HINDI_DEMO_CALLER = {
  name: 'QuickLoan Services',
  number: '+91 90781 44236',
  /** English identity line shown under the caller name. */
  category: 'Unknown number · never seen by Sanket before',
  languageLabel: 'हिन्दी',
  languageEnglish: 'Hindi',
  languageFlag: '🇮🇳',
} as const;

/** Gap between transcript lines. Slower than the English demo: Devanagari
 *  takes longer to read, and the score change needs a beat to land. */
export const HINDI_DEMO_LINE_INTERVAL_MS = 3200;
export const HINDI_DEMO_FIRST_DELAY_MS = 1400;

/**
 * The scripted conversation.
 *
 * Each line is written to trigger exactly one new fraud signal, in escalating
 * order, so the risk score climbs visibly one step at a time. See the weight
 * table in `conversationAnalysis.ts` before changing any line.
 */
export const HINDI_DEMO_LINES: string[] = [
  'नमस्ते मैडम, मैं बैंक से बोल रहा हूँ।',
  'आपका KYC अपडेट नहीं हुआ है।',
  'अगर आपने आज KYC अपडेट नहीं किया तो आपका अकाउंट ब्लॉक हो जाएगा।',
  'अपना OTP बता दीजिए, मैं अभी आपका KYC अपडेट कर देता हूँ।',
];

/** Optional English rendering, shown only when the user asks for it. */
export const HINDI_DEMO_TRANSLATIONS: string[] = [
  "Hello ma'am, I'm calling from the bank.",
  'Your KYC has not been updated.',
  "If you don't update your KYC today, your account will be blocked.",
  'Tell me your OTP and I will update your KYC right now.',
];

/**
 * The warning Sanket shows once the conversation reaches the likely-fraud
 * range. Pre-written Hindi — assembled from the structured signals rather than
 * generated at runtime, so it can never claim something the evidence lacks.
 */
export const HINDI_DEMO_WARNING = {
  title: 'Sanket की चेतावनी',
  body: 'यह कॉल धोखाधड़ी वाली हो सकती है। कॉल करने वाला KYC अपडेट और अकाउंट ब्लॉक होने की बात करके आपसे OTP मांग रहा है।',
  actionTitle: 'क्या करें?',
  actionBody:
    'OTP, UPI PIN, Password या बैंक की संवेदनशील जानकारी किसी के साथ साझा न करें।',
  signalsTitle: 'जोखिम के संकेत',
} as const;

/** Fraud category, kept separate from the numeric score. */
export const HINDI_DEMO_FRAUD_TYPE = {
  icon: '💰',
  label: 'Banking / KYC Scam',
  intent: 'Bank impersonation to obtain an OTP',
} as const;

/** Hindi labels for the on-screen call actions. */
export const HINDI_DEMO_ACTIONS = {
  end: 'कॉल समाप्त करें',
  endEnglish: 'End call',
} as const;
