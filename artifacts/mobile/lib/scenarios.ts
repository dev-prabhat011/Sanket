/**
 * Call-Shield Scam Scenario Definitions & Multi-Turn Transcripts.
 * 
 * Scripted multi-turn conversations covering primary Indian fraud vectors:
 * - CBI / Police Digital Arrest (Hindi / Hinglish)
 * - FedEx / Customs Contraband Seizure (English / Hinglish)
 * - TNEB Urgent Electricity UPI Scam (Tamil / Tanglish)
 * - Instant Loan & Banking OTP Scams
 */

import type { TranscriptLanguage } from './transcriptProvider';

export interface Scenario {
  id: string;
  label: string;
  callerName: string;
  callerNumber: string;
  language: TranscriptLanguage;
  lines: string[];
  translations?: string[];
  categoryIcon?: string;
  categoryLabel?: string;
}

export const LINE_INTERVAL_MS = 2800;

export const CBI_DIGITAL_ARREST_SCENARIO_ID = 'cbi_digital_arrest';
export const FEDEX_CUSTOMS_SCENARIO_ID = 'fedex_customs';
export const TNEB_ELECTRICITY_SCENARIO_ID = 'tneb_electricity';
export const BANK_OTP_SCENARIO_ID = 'bank_otp';
export const NORMAL_SCENARIO_ID = 'normal';

export const SCENARIOS: Scenario[] = [
  {
    id: CBI_DIGITAL_ARREST_SCENARIO_ID,
    label: '⚖️ CBI Digital Arrest (Hindi)',
    callerName: 'CBI Cyber Crime Cell',
    callerNumber: '+91 91102 33847',
    language: 'hi',
    categoryIcon: '🚨',
    categoryLabel: 'Digital Arrest / Police Impersonation',
    lines: [
      'नमस्ते, मैं सीबीआई साइबर क्राइम ब्रांच से इंस्पेक्टर शर्मा बोल रहा हूँ।',
      'आपके आधार कार्ड से मुंबई एयरपोर्ट पर एक संदिग्ध पार्सल पकड़ा गया है जिसमें 5 फर्जी पासपोर्ट और ड्रग्ज पाए गए हैं।',
      'सुप्रीम कोर्ट के निर्देशानुसार आप पर तुरंत डिजिटल अरेस्ट लागू कर दिया गया है। कमरे का दरवाजा बंद करके तुरंत स्काइप वीडियो पर कनेक्ट करें।',
      'मामले को तुरंत रफा-दफा करने और वारंट टालने के लिए 50,000 रुपये यूपीआई से सिक्योरिटी डिपॉजिट के रूप में ट्रांसफर करें।',
    ],
    translations: [
      'Hello, I am Inspector Sharma calling from the CBI Cyber Crime Branch.',
      'A suspicious package containing 5 fake passports and illegal drugs was seized at Mumbai airport under your Aadhaar card.',
      'As per Supreme Court directives, you are placed under immediate Digital Arrest. Lock your room door and stay connected on Skype video now.',
      'To clear your name and delay the non-bailable warrant, transfer Rs. 50,000 via UPI as a security deposit immediately.',
    ],
  },
  {
    id: FEDEX_CUSTOMS_SCENARIO_ID,
    label: '📦 FedEx / Customs Seizure (English)',
    callerName: 'Customs Interception Legal Dept',
    callerNumber: '+91 98200 44102',
    language: 'en',
    categoryIcon: '📦',
    categoryLabel: 'Customs & Narcotics Impersonation',
    lines: [
      'Hello, this is calling from FedEx Mumbai Customs branch regarding an illegal shipment addressed in your name.',
      'Your parcel containing 5 illegal passports and contraband has been seized by the Narcotics Control Bureau.',
      'A police warrant has been issued; you must isolate in your room and stay connected on video call immediately.',
      'To verify your financial innocence, transfer a refundable court clearance deposit via UPI right now.',
    ],
    translations: [
      'Hello, this is calling from FedEx Mumbai Customs branch regarding an illegal shipment addressed in your name.',
      'Your parcel containing 5 illegal passports and contraband has been seized by the Narcotics Control Bureau.',
      'A police warrant has been issued; you must isolate in your room and stay connected on video call immediately.',
      'To verify your financial innocence, transfer a refundable court clearance deposit via UPI right now.',
    ],
  },
  {
    id: TNEB_ELECTRICITY_SCENARIO_ID,
    label: '⚡ TNEB Electricity UPI Scam (Tamil)',
    callerName: 'TNEB Accounts Disconnection Dept',
    callerNumber: '+91 94440 12345',
    language: 'ta',
    categoryIcon: '⚡',
    categoryLabel: 'Utility Power Cut & UPI Fraud',
    lines: [
      'வணக்கம், தமிழ்நாடு மின்சார வாரியத்தில் (TNEB) இருந்து பேசுகிறோம்.',
      'உங்கள் வீட்டின் மின்சாரக் கட்டணம் பெறப்படவில்லை, இன்னும் 10 நிமிடத்தில் மின்சாரம் துண்டிக்கப்படும்.',
      'உடனடியாக அபராதம் தவிர்க்க உங்கள் UPI மூலம் ரூ. 1,500 கட்டணம் செலுத்துங்கள்.',
      'கட்டணத்தை உறுதிப்படுத்த உங்கள் போனுக்கு வந்த OTP எண்ணை பகிருங்கள்.',
    ],
    translations: [
      'Hello, we are calling from the Tamil Nadu Electricity Board (TNEB).',
      'Your house electricity bill is unpaid; power supply will be disconnected in 10 minutes.',
      'To avoid penalty and immediate disconnection, pay Rs. 1,500 via UPI right now.',
      'Share the OTP received on your mobile to confirm payment update.',
    ],
  },
  {
    id: BANK_OTP_SCENARIO_ID,
    label: '🏦 Bank OTP Scam (Hindi / English)',
    callerName: 'Bank Security Department',
    callerNumber: '+91 90045 11872',
    language: 'hi',
    categoryIcon: '💰',
    categoryLabel: 'Banking / KYC & OTP Scam',
    lines: [
      'नमस्ते मैडम, मैं बैंक के सिक्योरिटी डिपार्टमेंट से बात कर रहा हूँ।',
      'आपके अकाउंट में संदिग्ध लेनदेन देखा गया है, आपका KYC पेंडिंग है।',
      'अगर 5 मिनट में KYC अपडेट नहीं किया तो आपका बैंक खाता permanently ब्लॉक हो जाएगा।',
      'अपना OTP बता दीजिए, मैं अभी आपका अकाउंट अनलॉक कर देता हूँ।',
    ],
    translations: [
      "Hello ma'am, I am calling from the bank's security department.",
      "Suspicious activity was detected on your account and your KYC is pending.",
      "If you don't update your KYC in 5 minutes, your bank account will be permanently blocked.",
      "Tell me your OTP right now so I can unlock your account.",
    ],
  },
  {
    id: NORMAL_SCENARIO_ID,
    label: '✅ Legitimate Contact Call',
    callerName: 'Rahul Verma',
    callerNumber: '+91 98330 21764',
    language: 'en',
    categoryIcon: '👤',
    categoryLabel: 'Safe Contact',
    lines: [
      "Hey, it's Rahul, just calling to confirm our dinner plan tonight.",
      'I booked a table at the restaurant near the square for 8 PM.',
      'Let me know if that time works for you.',
      'Awesome, see you there, take care!',
    ],
    translations: [
      "Hey, it's Rahul, just calling to confirm our dinner plan tonight.",
      'I booked a table at the restaurant near the square for 8 PM.',
      'Let me know if that time works for you.',
      'Awesome, see you there, take care!',
    ],
  },
];

export function getScenario(id: string | undefined): Scenario {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0]!;
}

export function getScenarioForNumber(
  number: string | null | undefined,
): Scenario | null {
  if (!number) return null;
  const digits = number.replace(/\D/g, '').slice(-10);
  if (digits.length < 10) return null;
  return (
    SCENARIOS.find(
      (s) => s.callerNumber.replace(/\D/g, '').slice(-10) === digits,
    ) ?? null
  );
}
