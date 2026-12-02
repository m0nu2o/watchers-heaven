import { ApiGateway } from '@/lib/api/gateway';
import { ProviderTelemetry } from './telemetry';
import type { MediaType, MediaPlaybackConfig, ProviderAdapter } from '@/types/media';

export type { MediaType, MediaPlaybackConfig, ProviderAdapter };

/**
 * High-Speed Verified Ad-Free Streaming Providers
 * Combines Watchers Heaven's fast ad-free NextGen Anime (FlixCloud) & VidSrc Prime
 * with BakaStream's direct HLS extraction, Embed-Shield proxy, and strict sandboxing.
 * Slow/dead domains (screenscape.me, senshi.to) are purged.
 */
export const PROVIDER_ADAPTERS: ProviderAdapter[] = [
  // ─── 1. Dedicated Anime Providers (Fast, Sub+Dub, 0 Ads) ───
  {
    id: 'nextgen-anime',
    name: 'NextGen Anime',
    quality: '1080p / FlixCloud HD / 0 Ads',
    badge: '⚡',
    supportsMovie: false,
    supportsTV: false,
    supportsAnime: true,
    supportsEnglishDub: true,
    supportsHindiDub: false,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isDub = cfg.audioTrackId === 'dub-en' || cfg.audioTrackId === 'dub';
      return `/api/proxy/stream?type=anime&id=${cfg.tmdbId}&e=${cfg.episode || 1}${isDub ? '&dub=1' : ''}`;
    },
  },
  {
    id: 'vidlink-anime',
    name: 'VidLink Anime 4K',
    quality: '4K / Shielded / 0 Ads',
    badge: '✨',
    supportsMovie: false,
    supportsTV: false,
    supportsAnime: true,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isDub = cfg.audioTrackId === 'dub-en' || cfg.audioTrackId === 'dub';
      const ep = cfg.episode || 1;
      if (cfg.malId && cfg.malId > 0) {
        return `/api/embed-shield/vidlink/anime/${cfg.malId}/${ep}/${isDub ? 'dub' : 'sub'}?fallback=true&primaryColor=3b82f6&secondaryColor=0b0f17&iconColor=3b82f6&icons=vid`;
      }
      if (cfg.season !== undefined && cfg.episode !== undefined) {
        return `/api/embed-shield/vidlink/tv/${cfg.tmdbId}/${cfg.season || 1}/${ep}?autoplay=true&primaryColor=3b82f6`;
      }
      return `/api/embed-shield/vidlink/movie/${cfg.tmdbId}?autoplay=true&primaryColor=3b82f6`;
    },
  },
  {
    id: 'vidrock-anime',
    name: 'VidRock Anime Direct',
    quality: '1080p / Direct HLS / 0 Ads',
    badge: '🔥',
    supportsMovie: false,
    supportsTV: false,
    supportsAnime: true,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    isDirectHls: true,
    getPlaybackUrl: (cfg) => {
      if (cfg.season !== undefined || cfg.episode !== undefined) {
        return `/api/embed-shield/vidrock/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}`;
      }
      return `/api/embed-shield/vidrock/movie/${cfg.tmdbId}`;
    },
  },
  {
    id: 'vidsrc-su-anime',
    name: 'VidSrc Anime Ultra',
    quality: '1080p / Shielded / Multi-Sub',
    badge: '🎬',
    supportsMovie: false,
    supportsTV: false,
    supportsAnime: true,
    supportsEnglishDub: true,
    supportsHindiDub: false,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isDub = cfg.audioTrackId === 'dub-en' || cfg.audioTrackId === 'dub';
      if (cfg.season !== undefined && cfg.episode !== undefined) {
        return `/api/embed-shield/vidsrc-su/embed/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}${isDub ? '?dub=1' : ''}`;
      }
      return `/api/embed-shield/vidsrc-su/embed/movie/${cfg.tmdbId}${isDub ? '?dub=1' : ''}`;
    },
  },
  {
    id: 'nova-anime',
    name: 'NovaAPI Anime',
    quality: '1080p / Multi-Audio / 0 Ads',
    badge: '🌟',
    supportsMovie: false,
    supportsTV: false,
    supportsAnime: true,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    isDirectHls: true,
    getPlaybackUrl: (cfg) => {
      if (cfg.imdbId && cfg.imdbId.startsWith('tt')) {
        if (cfg.season !== undefined && cfg.episode !== undefined) {
          return `https://wetki450sit.com/play/${encodeURIComponent(cfg.imdbId)}?season=${cfg.season || 1}&episode=${cfg.episode || 1}`;
        }
        return `https://wetki450sit.com/play/${encodeURIComponent(cfg.imdbId)}`;
      }
      if (cfg.season !== undefined && cfg.episode !== undefined) {
        return `/api/embed-shield/smashy/playere.php?tmdb=${cfg.tmdbId}&season=${cfg.season || 1}&episode=${cfg.episode || 1}`;
      }
      return `/api/embed-shield/smashy/playere.php?tmdb=${cfg.tmdbId}`;
    },
  },
  {
    id: 'vidsrc-pm-anime',
    name: 'VidSrc Prime Anime',
    quality: '1080p / Shielded / 0 Ads',
    badge: '🛡️',
    supportsMovie: false,
    supportsTV: false,
    supportsAnime: true,
    supportsEnglishDub: true,
    supportsHindiDub: false,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.season !== undefined && cfg.episode !== undefined;
      if (isTv) {
        return `/api/embed-shield/vidsrc-pm/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}`;
      }
      return `/api/embed-shield/vidsrc-pm/movie/${cfg.tmdbId}`;
    },
  },

  // ─── 2. Movies & TV Series Providers (Direct HLS + Embed-Shield, 0 Ads, Fast) ───
  {
    id: 'vidrock',
    name: 'VidRock 4K',
    quality: '4K / Direct HLS / 0 Ads',
    badge: '🔥',
    supportsMovie: true,
    supportsTV: true,
    supportsAnime: false,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    isDirectHls: true,
    isHindiPriority: true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.mediaType === 'tv' || (cfg.season !== undefined && cfg.episode !== undefined);
      if (isTv) {
        return `/api/embed-shield/vidrock/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}`;
      }
      return `/api/embed-shield/vidrock/movie/${cfg.tmdbId}`;
    },
  },
  {
    id: 'vidlink',
    name: 'VidLink Pro 4K',
    quality: '4K / Shielded / 0 Ads',
    badge: '⚡',
    supportsMovie: true,
    supportsTV: true,
    supportsAnime: false,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.mediaType === 'tv' || (cfg.season !== undefined && cfg.episode !== undefined);
      if (isTv) {
        return `/api/embed-shield/vidlink/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}?autoplay=true&primaryColor=3b82f6&secondaryColor=0b0f17&iconColor=3b82f6&icons=vid`;
      }
      return `/api/embed-shield/vidlink/movie/${cfg.tmdbId}?autoplay=true&primaryColor=3b82f6&secondaryColor=0b0f17&iconColor=3b82f6&icons=vid`;
    },
  },
  {
    id: 'vidzee',
    name: 'VidZee 4K',
    quality: '4K / Fast Mirror / 0 Ads',
    badge: '💎',
    supportsMovie: true,
    supportsTV: true,
    supportsAnime: false,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.mediaType === 'tv' || (cfg.season !== undefined && cfg.episode !== undefined);
      if (isTv) {
        return `/api/embed-shield/vidzee/embed/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}`;
      }
      return `/api/embed-shield/vidzee/embed/movie/${cfg.tmdbId}`;
    },
  },
  {
    id: 'vidsrc-su',
    name: 'VidSrc Ultra',
    quality: '1080p / Shielded / Multi-Sub',
    badge: '🎬',
    supportsMovie: true,
    supportsTV: true,
    supportsAnime: false,
    supportsEnglishDub: true,
    supportsHindiDub: false,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.mediaType === 'tv' || (cfg.season !== undefined && cfg.episode !== undefined);
      if (isTv) {
        return `/api/embed-shield/vidsrc-su/embed/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}`;
      }
      return `/api/embed-shield/vidsrc-su/embed/movie/${cfg.tmdbId}`;
    },
  },
  {
    id: 'nova',
    name: 'NovaAPI Pro',
    quality: '1080p / Multi-Audio / 0 Ads',
    badge: '🌟',
    supportsMovie: true,
    supportsTV: true,
    supportsAnime: false,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    isDirectHls: true,
    isHindiPriority: true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.mediaType === 'tv' || (cfg.season !== undefined && cfg.episode !== undefined);
      if (cfg.imdbId && cfg.imdbId.startsWith('tt')) {
        if (isTv) {
          return `https://wetki450sit.com/play/${encodeURIComponent(cfg.imdbId)}?season=${cfg.season || 1}&episode=${cfg.episode || 1}`;
        }
        return `https://wetki450sit.com/play/${encodeURIComponent(cfg.imdbId)}`;
      }
      if (isTv) {
        return `/api/embed-shield/smashy/playere.php?tmdb=${cfg.tmdbId}&season=${cfg.season || 1}&episode=${cfg.episode || 1}`;
      }
      return `/api/embed-shield/smashy/playere.php?tmdb=${cfg.tmdbId}`;
    },
  },
  {
    id: 'vidsrc-pm',
    name: 'VidSrc Prime HD',
    quality: '1080p / Strict Sandbox / 0 Ads',
    badge: '🛡️',
    supportsMovie: true,
    supportsTV: true,
    supportsAnime: false,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.mediaType === 'tv' || cfg.season !== undefined;
      if (isTv) {
        return `/api/embed-shield/vidsrc-pm/tv/${cfg.tmdbId}/${cfg.season || 1}/${cfg.episode || 1}`;
      }
      return `/api/embed-shield/vidsrc-pm/movie/${cfg.tmdbId}`;
    },
  },
  {
    id: '2embed',
    name: '2Embed HD',
    quality: '1080p / Shielded / Backup',
    badge: '🌐',
    supportsMovie: true,
    supportsTV: true,
    supportsAnime: false,
    supportsEnglishDub: true,
    supportsHindiDub: true,
    requiresApiKey: false,
    isConfigured: () => true,
    getPlaybackUrl: (cfg) => {
      const isTv = cfg.mediaType === 'tv' || (cfg.season !== undefined && cfg.episode !== undefined);
      if (isTv) {
        return `/api/embed-shield/2embed/embedtv/${cfg.tmdbId}&s=${cfg.season || 1}&e=${cfg.episode || 1}`;
      }
      return `/api/embed-shield/2embed/embed/${cfg.tmdbId}`;
    },
  },
];

const PROVIDER_ALIASES: Record<string, string> = {
  'nextgen-anime': 'nextgen-anime',
  nextgen: 'nextgen-anime',
  'direct-hls': 'nextgen-anime',
  hikari: 'nextgen-anime',
  reanime: 'nextgen-anime',

  'vidlink-anime': 'vidlink-anime',
  'vidrock-anime': 'vidrock-anime',
  'vidsrc-pm-anime': 'vidsrc-pm-anime',
  'nova-anime': 'nova-anime',
  'vidsrc-su-anime': 'vidsrc-su-anime',
  'vidfast-anime': 'vidlink-anime',
  'vidzee-anime': 'vidlink-anime',
  'screenscape-anime': 'vidrock-anime',
  'autoembed-co-anime': 'vidlink-anime',
  '2embed-skin-anime': 'vidsrc-pm-anime',
  '2embed-anime': 'vidsrc-pm-anime',
  'nhd-anime': 'vidrock-anime',
  'rivestream-anime': 'vidlink-anime',
  'vidsrc-dev-anime': 'vidsrc-pm-anime',
  '111movies-anime': 'vidlink-anime',
  'videasy-anime': 'vidlink-anime',
  'vidsrc-cc-anime': 'vidsrc-pm-anime',
  'miruro-anime': 'vidlink-anime',
  'kuhi-hls': 'nextgen-anime',
  'anivexa-hls': 'nextgen-anime',

  vidrock: 'vidrock',
  nova: 'nova',
  'vidsrc-pm': 'vidsrc-pm',
  vidlink: 'vidlink',
  vidzee: 'vidzee',
  vidfast: 'vidzee',
  'vidsrc-su': 'vidsrc-su',
  '2embed': '2embed',
  '2embed-skin': '2embed',
  '2embed-cc': '2embed',
  screenscape: 'vidrock',
  autoembed: 'vidlink',
  'autoembed-co': 'vidlink',
  embedsu: 'vidsrc-su',
  'embedsu-cinema': 'vidsrc-su',
  vidsrc: 'vidsrc-pm',
  'vidsrc-me': 'vidsrc-pm',
  'vidsrc-to': 'vidsrc-pm',
  'vidsrc-cc': 'vidsrc-pm',
  'vidsrc-dev': 'vidsrc-pm',
  multiembed: 'vidlink',
  rivestream: 'vidlink',
  '111movies': 'vidlink',
  videasy: 'vidlink',
  'nhd-cinema': 'nova',
};

export const ProviderRegistry = {
  getAll: (): ProviderAdapter[] => PROVIDER_ADAPTERS,

  getForMediaType: (mediaType: MediaType): ProviderAdapter[] => {
    return PROVIDER_ADAPTERS.filter((p) => {
      if (p.requiresApiKey && !p.isConfigured()) return false;
      if (mediaType === 'anime') return p.supportsAnime;
      if (mediaType === 'tv') return p.supportsTV;
      return p.supportsMovie;
    });
  },

  getForMediaTypeAndAudio: (mediaType: MediaType, audioTrackId?: string): ProviderAdapter[] => {
    return PROVIDER_ADAPTERS.filter((p) => {
      if (p.requiresApiKey && !p.isConfigured()) return false;
      const typeMatch =
        mediaType === 'anime' ? p.supportsAnime : mediaType === 'tv' ? p.supportsTV : p.supportsMovie;
      if (!typeMatch) return false;

      if (audioTrackId === 'dub-hi' || audioTrackId === 'hindi') {
        return Boolean(p.supportsHindiDub);
      }
      if (audioTrackId === 'dub-en' || audioTrackId === 'dub') {
        return Boolean(p.supportsEnglishDub);
      }
      return true;
    });
  },

  getRankedForMediaTypeAndAudio: (mediaType: MediaType, audioTrackId?: string): ProviderAdapter[] => {
    const list = ProviderRegistry.getForMediaTypeAndAudio(mediaType, audioTrackId);
    return [...list].sort((a, b) => {
      const aCooldown = ProviderTelemetry.isInCooldown(a.id);
      const bCooldown = ProviderTelemetry.isInCooldown(b.id);
      if (aCooldown && !bCooldown) return 1;
      if (!aCooldown && bCooldown) return -1;

      const aHealth = ProviderTelemetry.getHealth(a.id);
      const bHealth = ProviderTelemetry.getHealth(b.id);

      if (aHealth.failureCount !== bHealth.failureCount) {
        return aHealth.failureCount - bHealth.failureCount;
      }
      return 0;
    });
  },

  getDefault: (mediaType: MediaType, audioTrackId?: string): ProviderAdapter => {
    const list = ProviderRegistry.getRankedForMediaTypeAndAudio(mediaType, audioTrackId);
    const nonCooldown = list.find((p) => !ProviderTelemetry.isInCooldown(p.id));
    if (nonCooldown) return nonCooldown;
    if (list.length > 0) return list[0];
    return ProviderRegistry.getForMediaType(mediaType)[0] || PROVIDER_ADAPTERS[0];
  },

  getById: (id: string): ProviderAdapter | undefined => {
    if (!id) return undefined;
    const cleanId = id.toLowerCase().trim();
    const canonicalId =
      PROVIDER_ALIASES[cleanId] ||
      (cleanId.startsWith('nextgen') || cleanId.startsWith('reanime') || cleanId.startsWith('hikari')
        ? 'nextgen-anime'
        : cleanId);
    return (
      PROVIDER_ADAPTERS.find((p) => p.id === canonicalId) ||
      PROVIDER_ADAPTERS.find((p) => p.id === id)
    );
  },

  resolvePlaybackUrl: (providerId: string, config: MediaPlaybackConfig): string => {
    const adapter = ProviderRegistry.getById(providerId);
    if (adapter) {
      const isCompatible =
        (config.mediaType === 'anime' && adapter.supportsAnime) ||
        (config.mediaType === 'tv' && adapter.supportsTV) ||
        (config.mediaType === 'movie' && adapter.supportsMovie);
      if (isCompatible) {
        return adapter.getPlaybackUrl(config);
      }
    }
    const defaultAdapter = ProviderRegistry.getDefault(config.mediaType, config.audioTrackId);
    return defaultAdapter.getPlaybackUrl(config);
  },

  getFallbackProvider: (
    currentProviderId: string,
    mediaType: MediaType,
    audioTrackId?: string
  ): ProviderAdapter | null => {
    const compatible = ProviderRegistry.getRankedForMediaTypeAndAudio(mediaType, audioTrackId);
    const canonicalId = PROVIDER_ALIASES[currentProviderId] || currentProviderId;

    const nextHealthy = compatible.find((p) => p.id !== canonicalId && !ProviderTelemetry.isInCooldown(p.id));
    if (nextHealthy) return nextHealthy;

    const nextCandidate = compatible.find((p) => p.id !== canonicalId);
    return nextCandidate || null;
  },
};

export { ProviderTelemetry } from './telemetry';
export { NovaProvider } from './nova';
export type { ProviderStatus, ProviderHealthRecord } from './telemetry';
export default ProviderRegistry;
