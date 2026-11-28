/**
 * Centralized Language Discovery & Normalization Service.
 *
 * Provides accurate language normalization, ISO code mapping, and verification
 * rules across metadata (TMDB), anime engines (AniList/MAL), and stream providers.
 */

export interface LanguageInfo {
  code: string;
  label: string;
  nativeLabel: string;
  flag: string;
  kind: 'original' | 'dub' | 'multi' | 'sub';
  isVerified: boolean;
}

export interface AvailableLanguagesResult {
  originalLanguage?: LanguageInfo;
  audioLanguages: LanguageInfo[];
  subtitleLanguages: LanguageInfo[];
  hasHindiAudio: boolean;
  hasHindiDub: boolean;
  hasHindiSubtitles: boolean;
  summaryLabel: string;
}

const LANGUAGE_MAP: Record<
  string,
  { label: string; nativeLabel: string; flag: string; code: string }
> = {
  hi: { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', flag: '🇮🇳' },
  hin: { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', flag: '🇮🇳' },
  hindi: { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', flag: '🇮🇳' },

  en: { code: 'en', label: 'English', nativeLabel: 'English', flag: '🇺🇸' },
  eng: { code: 'en', label: 'English', nativeLabel: 'English', flag: '🇺🇸' },
  english: { code: 'en', label: 'English', nativeLabel: 'English', flag: '🇺🇸' },

  ja: { code: 'ja', label: 'Japanese', nativeLabel: '日本語', flag: '🇯🇵' },
  jpn: { code: 'ja', label: 'Japanese', nativeLabel: '日本語', flag: '🇯🇵' },
  japanese: { code: 'ja', label: 'Japanese', nativeLabel: '日本語', flag: '🇯🇵' },

  ta: { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', flag: '🇮🇳' },
  tam: { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', flag: '🇮🇳' },
  tamil: { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', flag: '🇮🇳' },

  te: { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', flag: '🇮🇳' },
  tel: { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', flag: '🇮🇳' },
  telugu: { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', flag: '🇮🇳' },

  bn: { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', flag: '🇮🇳' },
  ben: { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', flag: '🇮🇳' },
  bengali: { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', flag: '🇮🇳' },

  ko: { code: 'ko', label: 'Korean', nativeLabel: '한국어', flag: '🇰🇷' },
  kor: { code: 'ko', label: 'Korean', nativeLabel: '한국어', flag: '🇰🇷' },
  korean: { code: 'ko', label: 'Korean', nativeLabel: '한국어', flag: '🇰🇷' },

  es: { code: 'es', label: 'Spanish', nativeLabel: 'Español', flag: '🇪🇸' },
  spa: { code: 'es', label: 'Spanish', nativeLabel: 'Español', flag: '🇪🇸' },
  spanish: { code: 'es', label: 'Spanish', nativeLabel: 'Español', flag: '🇪🇸' },

  fr: { code: 'fr', label: 'French', nativeLabel: 'Français', flag: '🇫🇷' },
  fra: { code: 'fr', label: 'French', nativeLabel: 'Français', flag: '🇫🇷' },
  french: { code: 'fr', label: 'French', nativeLabel: 'Français', flag: '🇫🇷' },

  de: { code: 'de', label: 'German', nativeLabel: 'Deutsch', flag: '🇩🇪' },
  deu: { code: 'de', label: 'German', nativeLabel: 'Deutsch', flag: '🇩🇪' },
  german: { code: 'de', label: 'German', nativeLabel: 'Deutsch', flag: '🇩🇪' },

  it: { code: 'it', label: 'Italian', nativeLabel: 'Italiano', flag: '🇮🇹' },
  ita: { code: 'it', label: 'Italian', nativeLabel: 'Italiano', flag: '🇮🇹' },
  italian: { code: 'it', label: 'Italian', nativeLabel: 'Italiano', flag: '🇮🇹' },

  pt: { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', flag: '🇵🇹' },
  por: { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', flag: '🇵🇹' },
  portuguese: { code: 'pt', label: 'Portuguese', nativeLabel: 'Português', flag: '🇵🇹' },

  ru: { code: 'ru', label: 'Russian', nativeLabel: 'Русский', flag: '🇷🇺' },
  rus: { code: 'ru', label: 'Russian', nativeLabel: 'Русский', flag: '🇷🇺' },
  russian: { code: 'ru', label: 'Russian', nativeLabel: 'Русский', flag: '🇷🇺' },

  ml: { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', flag: '🇮🇳' },
  mal: { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', flag: '🇮🇳' },
  malayalam: { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', flag: '🇮🇳' },

  kn: { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', flag: '🇮🇳' },
  kan: { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', flag: '🇮🇳' },
  kannada: { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', flag: '🇮🇳' },

  mr: { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी', flag: '🇮🇳' },
  mar: { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी', flag: '🇮🇳' },
  marathi: { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी', flag: '🇮🇳' },

  pa: { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', flag: '🇮🇳' },
  pan: { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', flag: '🇮🇳' },
  punjabi: { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', flag: '🇮🇳' },

  tr: { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', flag: '🇹🇷' },
  tur: { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', flag: '🇹🇷' },
  turkish: { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', flag: '🇹🇷' },

  th: { code: 'th', label: 'Thai', nativeLabel: 'ไทย', flag: '🇹🇭' },
  tha: { code: 'th', label: 'Thai', nativeLabel: 'ไทย', flag: '🇹🇭' },
  thai: { code: 'th', label: 'Thai', nativeLabel: 'ไทย', flag: '🇹🇭' },

  zh: { code: 'zh', label: 'Chinese', nativeLabel: '中文', flag: '🇨🇳' },
  zho: { code: 'zh', label: 'Chinese', nativeLabel: '中文', flag: '🇨🇳' },
  chinese: { code: 'zh', label: 'Chinese', nativeLabel: '中文', flag: '🇨🇳' },
  mandarin: { code: 'zh', label: 'Chinese', nativeLabel: '中文', flag: '🇨🇳' },

  ar: { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', flag: '🇸🇦' },
  ara: { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', flag: '🇸🇦' },
  arabic: { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', flag: '🇸🇦' },

  ur: { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', flag: '🇵🇰' },
  urd: { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', flag: '🇵🇰' },
  urdu: { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', flag: '🇵🇰' },

  id: { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', flag: '🇮🇩' },
  ind: { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', flag: '🇮🇩' },
  indonesian: { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', flag: '🇮🇩' },

  nl: { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands', flag: '🇳🇱' },
  nld: { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands', flag: '🇳🇱' },
  dutch: { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands', flag: '🇳🇱' },
};

export function normalizeLanguage(input?: string | null): LanguageInfo | null {
  if (!input) return null;
  const cleaned = input.trim().toLowerCase();
  const match = LANGUAGE_MAP[cleaned];
  if (match) {
    return {
      code: match.code,
      label: match.label,
      nativeLabel: match.nativeLabel,
      flag: match.flag,
      kind: 'multi',
      isVerified: true,
    };
  }

  if (cleaned.includes('hindi') || cleaned.includes('dual')) {
    return {
      code: 'hi',
      label: 'Hindi',
      nativeLabel: 'हिन्दी',
      flag: '🇮🇳',
      kind: 'dub',
      isVerified: true,
    };
  }

  return {
    code: cleaned.slice(0, 3),
    label: input.trim(),
    nativeLabel: input.trim(),
    flag: '🌐',
    kind: 'multi',
    isVerified: false,
  };
}
