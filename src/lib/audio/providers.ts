/**
 * Provider Audio Capability Matrix
 * Defines authentic audio and dub capabilities across BakaStream + Watchers Heaven engines.
 */

export interface ProviderAudioCapability {
  id: string;
  name: string;
  mediaTypes: ('movie' | 'tv' | 'anime')[];
  supportsSub: boolean;
  supportsOriginalAudio: boolean;
  supportedDubLanguages: string[];
  notes?: string;
}

export const PROVIDER_AUDIO_CAPABILITIES: Record<string, ProviderAudioCapability> = {
  // ─── 1. Dedicated Anime Providers ───
  'nextgen-anime': {
    id: 'nextgen-anime',
    name: 'NextGen Anime',
    mediaTypes: ['anime'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en'],
    notes: 'FlixCloud HD-1 & HD-2 anime player supporting Japanese SUB and English DUB (?a=1).',
  },
  'vidlink-anime': {
    id: 'vidlink-anime',
    name: 'VidLink Anime 4K',
    mediaTypes: ['anime'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'Shielded MAL-mapped anime player with Sub/Dub switching.',
  },
  'vidrock-anime': {
    id: 'vidrock-anime',
    name: 'VidRock Anime Direct',
    mediaTypes: ['anime'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'Direct HLS stream extraction + shielded mirror with multi-audio.',
  },
  'vidsrc-pm-anime': {
    id: 'vidsrc-pm-anime',
    name: 'VidSrc Prime Anime',
    mediaTypes: ['anime'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en'],
    notes: 'High-speed strict-sandbox anime mirror.',
  },
  'nova-anime': {
    id: 'nova-anime',
    name: 'NovaAPI Anime',
    mediaTypes: ['anime'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'Multi-audio anime stream.',
  },
  'vidsrc-su-anime': {
    id: 'vidsrc-su-anime',
    name: 'VidSrc Anime Ultra',
    mediaTypes: ['anime'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en'],
    notes: 'Shielded global anime mirror.',
  },

  // ─── 2. Movies & TV Series Providers ───
  vidrock: {
    id: 'vidrock',
    name: 'VidRock 4K',
    mediaTypes: ['movie', 'tv'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi', 'ta', 'te', 'ml'],
    notes: 'Direct HLS extraction + shielded embed with multi-audio support.',
  },
  nova: {
    id: 'nova',
    name: 'NovaAPI Pro',
    mediaTypes: ['movie', 'tv'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'NovaAPI multi-audio HLS + shielded backup.',
  },
  'vidsrc-pm': {
    id: 'vidsrc-pm',
    name: 'VidSrc Prime HD',
    mediaTypes: ['movie', 'tv'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'Strict-sandbox verified CDN with zero popups.',
  },
  vidlink: {
    id: 'vidlink',
    name: 'VidLink Pro 4K',
    mediaTypes: ['movie', 'tv'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'Shielded 4K player with multi-audio and subtitles.',
  },
  vidzee: {
    id: 'vidzee',
    name: 'VidZee 4K',
    mediaTypes: ['movie', 'tv'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'Shielded fast multi-server player.',
  },
  'vidsrc-su': {
    id: 'vidsrc-su',
    name: 'VidSrc Ultra',
    mediaTypes: ['movie', 'tv'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en'],
    notes: 'Shielded global relay.',
  },
  '2embed': {
    id: '2embed',
    name: '2Embed HD',
    mediaTypes: ['movie', 'tv'],
    supportsSub: true,
    supportsOriginalAudio: true,
    supportedDubLanguages: ['en', 'hi'],
    notes: 'Shielded backup server.',
  },
};

export function getProvidersForDubLanguage(
  languageCode: string,
  mediaType: 'movie' | 'tv' | 'anime' = 'movie'
): string[] {
  const normLang = languageCode.toLowerCase().trim();
  const matched: string[] = [];

  for (const [providerId, cap] of Object.entries(PROVIDER_AUDIO_CAPABILITIES)) {
    if (cap.mediaTypes.includes(mediaType) && cap.supportedDubLanguages.includes(normLang)) {
      matched.push(providerId);
    }
  }

  return matched;
}

export function isDubLanguageSupportedByProviders(
  languageCode: string,
  mediaType: 'movie' | 'tv' | 'anime' = 'movie'
): boolean {
  return getProvidersForDubLanguage(languageCode, mediaType).length > 0;
}
