import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

export const resources = {
  en: {
    translation: {
      digital_arrest_warning: '⚠️ Digital Arrest Threat Detected',
      do_not_share_otp: 'Do not share OTP or bank details.',
      risk_classification_safe: 'SAFE',
      risk_classification_suspicious: 'SUSPICIOUS',
      risk_classification_high_risk: 'HIGH RISK / FRAUD',
      action_hang_up: 'Hang up and verify independently',
      action_do_not_transfer: 'Do not transfer money or pay fines via UPI',
      live_transcript: 'LIVE TRANSCRIPT',
      risk_signals: 'RISK SIGNALS',
      language_detected: 'Language Detected',
    },
  },
  hi: {
    translation: {
      digital_arrest_warning: '⚠️ डिजिटल अरेस्ट का खतरा पाया गया',
      do_not_share_otp: 'OTP या बैंक विवरण साझा न करें।',
      risk_classification_safe: 'सुरक्षित',
      risk_classification_suspicious: 'संदिग्ध',
      risk_classification_high_risk: 'उच्च जोखिम / धोखाधड़ी',
      action_hang_up: 'कॉल काटें और स्वयं पुष्टि करें',
      action_do_not_transfer: 'UPI से पैसे ट्रांसफर या जुर्माना न भरें',
      live_transcript: 'लाइव ट्रांसक्रिप्ट',
      risk_signals: 'जोखिम के संकेत',
      language_detected: 'पहचानी गई भाषा',
    },
  },
  ta: {
    translation: {
      digital_arrest_warning: '⚠️ டிஜிட்டல் கைது அச்சுறுத்தல் கண்டறியப்பட்டது',
      do_not_share_otp: 'OTP அல்லது வங்கி விவரங்களைப் பகிர வேண்டாம்.',
      risk_classification_safe: 'பாதுகாப்பானது',
      risk_classification_suspicious: 'சந்தேகத்திற்குரியது',
      risk_classification_high_risk: 'அதிக ஆபத்து / மோசடி',
      action_hang_up: 'அழைப்பைத் துண்டித்து நேரடியாகச் சரிபார்க்கவும்',
      action_do_not_transfer: 'UPI மூலம் பணம் அனுப்பவோ அபராதம் செலுத்தவோ வேண்டாம்',
      live_transcript: 'நேரலை உரைமாற்றம்',
      risk_signals: 'ஆபத்து சமிக்ஞைகள்',
      language_detected: 'கண்டறியப்பட்ட மொழி',
    },
  },
};

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: 'hi', // default to Hindi
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;
