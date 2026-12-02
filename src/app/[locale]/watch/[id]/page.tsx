'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Download,
  Users,
  Sparkles,
  Star,
  Calendar,
  Film,
  Tv,
  AlertTriangle,
  Loader2,
  Bookmark,
  Check,
  SkipForward,
  Info,
  Search,
} from 'lucide-react';
import { ApiGateway } from '@/lib/api/gateway';
import { ProviderRegistry, ProviderTelemetry } from '@/lib/providers';
import {
  BakaVideoPlayer,
  BakaEmbedStage,
  BakaServerDeck,
  type AudioLanguageOption,
  type BakaSubtitleTrack,
} from '@/components/player/bakastream';
import {
  extractDirectStreams,
  type DirectStreamOption,
} from '@/lib/player/directExtractor';
import {
  resolveUniversalMedia,
  type ResolvedUniversalMedia,
} from '@/lib/media/resolveUniversalIdentity';
import { EpisodeNavigator, type EpisodeItem, type SeasonSummary } from '@/components/player/EpisodeNavigator';
import { DownloadModal } from '@/components/download/DownloadModal';
import { PosterCard } from '@/components/cards/PosterCard';
import { getCurrentArcForEpisode } from '@/lib/anime/arcs';
import { isInWatchlist, toggleWatchlistItem } from '@/lib/watchlist';
import type { MediaType, MediaPlaybackConfig } from '@/types/media';

interface RecommendedItem {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string | null;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  media_type?: string;
}

export default function WatchPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawId = String(params?.id || '');
  const locale = String(params?.locale || 'en');
  const queryType = searchParams.get('type') as MediaType | null;
  const querySeason = Number(searchParams.get('s') || '1') || 1;
  const queryEpisode = Number(searchParams.get('e') || '1') || 1;
  const queryServer = searchParams.get('server') || '';
  const hintTitle = searchParams.get('title');
  const hintSource = searchParams.get('source');
  const hintAlId = searchParams.get('alId') ? Number(searchParams.get('alId')) : null;
  const hintMalId = searchParams.get('malId') ? Number(searchParams.get('malId')) : null;

  const [inWatchlist, setInWatchlist] = useState(false);

  // Media identity & episodes
  const [media, setMedia] = useState<ResolvedUniversalMedia | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [season, setSeason] = useState<number>(querySeason);
  const [episode, setEpisode] = useState<number>(queryEpisode);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [recommendations, setRecommendations] = useState<RecommendedItem[]>([]);

  // Player & server state
  const [activeServerId, setActiveServerId] = useState<string>(queryServer || '');
  const [selectedAudioKey, setSelectedAudioKey] = useState<string>('original');
  const [autoSwitch, setAutoSwitch] = useState<boolean>(true);
  const [switchBanner, setSwitchBanner] = useState<string | null>(null);

  // Direct stream vs Embed state
  const [playbackMode, setPlaybackMode] = useState<'loading' | 'direct' | 'embed'>('loading');
  const [directStreams, setDirectStreams] = useState<DirectStreamOption[]>([]);
  const [activeDirectStream, setActiveDirectStream] = useState<DirectStreamOption | null>(null);
  const [directSubtitles, setDirectSubtitles] = useState<BakaSubtitleTrack[]>([]);
  const [embedUrl, setEmbedUrl] = useState<string>('');
  const [discoveringAudio, setDiscoveringAudio] = useState<boolean>(false);

  // Modals & UI
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [creatingParty, setCreatingParty] = useState(false);
  const [autoNextEnabled, setAutoNextEnabled] = useState(true);
  const [savedProgress, setSavedProgress] = useState<number>(0);
  const [verifiedServerIds, setVerifiedServerIds] = useState<Set<string> | null>(null);
  const probePromiseRef = useRef<Promise<Set<string>> | null>(null);

  const resolveSeqRef = useRef(0);
  const switchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triedServersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    triedServersRef.current = new Set();
  }, [media?.tmdbId, season, episode]);

  const showBanner = useCallback((msg: string) => {
    setSwitchBanner(msg);
    if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
    switchTimerRef.current = setTimeout(() => setSwitchBanner(null), 4500);
  }, []);

  // Sync URL query params to season/episode
  useEffect(() => {
    setSeason(querySeason);
    setEpisode(queryEpisode);
  }, [querySeason, queryEpisode]);

  // 1. Resolve universal media identity (TMDB, IMDb, AniList, MAL, TVMaze)
  useEffect(() => {
    let cancelled = false;
    setLoadingMedia(true);
    setMediaError(null);

    resolveUniversalMedia(rawId, {
      preferredType: queryType || undefined,
      hintTitle,
      hintSource,
      hintAniListId: hintAlId,
      hintMalId,
    })
      .then((resolved) => {
        if (cancelled) return;
        if (!resolved) {
          setMediaError('Could not locate this title across TMDB, AniList, MAL, or TVMaze.');
          setLoadingMedia(false);
          return;
        }
        setMedia(resolved);
        setLoadingMedia(false);

        // Pick optimal default server if none specified
        if (!queryServer) {
          const defaultServer = ProviderRegistry.getDefault(resolved.mediaType);
          setActiveServerId(defaultServer.id);
        } else {
          const matched = ProviderRegistry.getById(queryServer);
          setActiveServerId(matched ? matched.id : ProviderRegistry.getDefault(resolved.mediaType).id);
        }

        // Default audio key
        setSelectedAudioKey(resolved.mediaType === 'anime' ? 'sub' : 'original');

        // Dynamic browser tab title
        if (typeof document !== 'undefined' && resolved?.title) {
          document.title = `${resolved.title} — LostInPixels`;
        }

        // Fetch recommendations in background
        const recType = resolved.isTv ? 'tv' : 'movie';
        ApiGateway.fetchTmdb<{ results?: RecommendedItem[] }>(`/${recType}/${resolved.tmdbId}/recommendations`)
          .then((res) => {
            if (!cancelled && res?.results) {
              setRecommendations(res.results.slice(0, 12));
            }
          })
          .catch(() => {});
      })
      .catch(() => {
        if (!cancelled) {
          setMediaError('Failed to load title metadata.');
          setLoadingMedia(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [rawId, queryType, hintTitle, hintSource, hintAlId, hintMalId, queryServer]);

  // 2. Load episodes for current season when media is TV or Anime series
  useEffect(() => {
    if (!media || !media.isTv) {
      setEpisodes([]);
      return;
    }

    let cancelled = false;
    setLoadingEpisodes(true);

    ApiGateway.getTvSeasonDetails(media.tmdbId, season)
      .then((data: Record<string, unknown>) => {
        if (cancelled) return;
        const eps = Array.isArray(data?.episodes) ? data.episodes : [];
        if (eps.length > 0) {
          setEpisodes(
            eps.map((ep: any) => ({
              id: ep.id || ep.episode_number,
              episode_number: ep.episode_number,
              name: ep.name || `Episode ${ep.episode_number}`,
              overview: ep.overview || '',
              still_path: ep.still_path || null,
              runtime: ep.runtime || undefined,
              air_date: ep.air_date || undefined,
              vote_average: ep.vote_average || undefined,
            }))
          );
        } else {
          const fallbackCount = media.seasons.find((s) => s.season_number === season)?.episode_count || 12;
          setEpisodes(
            Array.from({ length: Math.min(fallbackCount, 100) }, (_, idx) => ({
              id: idx + 1,
              episode_number: idx + 1,
              name: `Episode ${idx + 1}`,
            }))
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        const fallbackCount = media.seasons.find((s) => s.season_number === season)?.episode_count || 12;
        setEpisodes(
          Array.from({ length: Math.min(fallbackCount, 100) }, (_, idx) => ({
            id: idx + 1,
            episode_number: idx + 1,
            name: `Episode ${idx + 1}`,
          }))
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisodes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [media, season]);

  // 3. Load saved progress for current episode/movie
  useEffect(() => {
    if (!media) return;
    try {
      const key = `wh_progress_${media.mediaType}_${media.tmdbId}_s${season}_e${episode}`;
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.time === 'number' && parsed.time > 5) {
          setSavedProgress(parsed.time);
          return;
        }
      }
    } catch {}
    setSavedProgress(0);
  }, [media, season, episode]);

  // Ranked compatible servers for current mediaType, filtered to only servers verified for this title
  const availableServers = useMemo(() => {
    if (!media) return [];
    const all = ProviderRegistry.getForMediaType(media.mediaType);
    if (verifiedServerIds === null) return all;
    return all.filter((s) => verifiedServerIds.has(s.id));
  }, [media, verifiedServerIds]);

  // Parallel pre-probe all servers for this exact movie/episode so unsupported servers are hidden & switching is instant
  useEffect(() => {
    if (!media) {
      setVerifiedServerIds(null);
      probePromiseRef.current = null;
      return;
    }

    let cancelled = false;
    setVerifiedServerIds(null);

    const qs = new URLSearchParams({
      tmdbId: media.tmdbId,
      mediaType: media.mediaType,
      s: String(season),
      e: String(episode),
      title: media.title,
    });
    if (media.imdbId) qs.set('imdbId', media.imdbId);
    if (media.malId) qs.set('malId', String(media.malId));

    const p = fetch(`/api/stream/probe?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : { available: [] }))
      .then((data) => {
        const set = new Set<string>(Array.isArray(data?.available) ? data.available : []);
        if (!cancelled) {
          setVerifiedServerIds(set);
          if (set.size > 0 && !set.has(activeServerId)) {
            const allCompatible = ProviderRegistry.getRankedForMediaTypeAndAudio(media.mediaType);
            const firstAvailable = allCompatible.find((s) => set.has(s.id));
            if (firstAvailable) {
              setActiveServerId(firstAvailable.id);
            }
          }
        }
        return set;
      })
      .catch(() => new Set<string>());

    probePromiseRef.current = p;
    return () => {
      cancelled = true;
    };
  }, [media, season, episode]);

  const activeServer = useMemo(() => {
    return availableServers.find((s) => s.id === activeServerId) || availableServers[0];
  }, [availableServers, activeServerId]);

  // Helper to build playback config
  const buildConfig = useCallback(
    (audioOverride?: string): MediaPlaybackConfig | null => {
      if (!media) return null;
      const key = audioOverride ?? selectedAudioKey;
      const registryAudio =
        key === 'dub' || key === 'dub-en' || key === 'english'
          ? 'dub-en'
          : key === 'hindi' || key === 'dub-hi'
          ? 'dub-hi'
          : 'sub';

      return {
        tmdbId: media.tmdbId,
        imdbId: media.imdbId || undefined,
        aniListId: media.aniListId || undefined,
        malId: media.malId || undefined,
        mediaType: media.mediaType,
        season: media.isTv ? season : undefined,
        episode: media.isTv ? episode : undefined,
        audioTrackId: registryAudio,
      };
    },
    [media, season, episode, selectedAudioKey]
  );

  // Build dynamic AudioLanguageOption list
  const audioOptions = useMemo<AudioLanguageOption[]>(() => {
    const opts: AudioLanguageOption[] = [];
    const seen = new Set<string>();

    const pushOpt = (opt: AudioLanguageOption) => {
      if (seen.has(opt.key)) return;
      seen.add(opt.key);
      opts.push(opt);
    };

    // Add direct-verified streams first
    for (const s of directStreams) {
      const langKey = (s.language || 'original').toLowerCase().trim();
      pushOpt({
        key: langKey,
        label: s.label || s.language || 'Direct Stream',
        nativeLabel: s.nativeLabel,
        flag: s.flag || '🎬',
        sourceNote: `${activeServer?.name || 'Direct'} Stream`,
        targetServerId: activeServerId,
        isDirectVerified: true,
      });
    }

    if (media?.mediaType === 'anime') {
      pushOpt({
        key: 'sub',
        label: 'Japanese (Sub)',
        nativeLabel: '日本語',
        flag: '🇯🇵',
        sourceNote: 'Subtitled',
        targetServerId: 'nextgen-anime',
      });
      pushOpt({
        key: 'dub-en',
        label: 'English Dub',
        flag: '🇺🇸',
        sourceNote: 'English Audio',
        targetServerId: 'nextgen-anime',
      });
      pushOpt({
        key: 'hindi',
        label: 'Hindi Dub',
        nativeLabel: 'हिन्दी',
        flag: '🇮🇳',
        sourceNote: 'VidLink / VidRock',
        targetServerId: 'vidlink-anime',
      });
    } else {
      pushOpt({
        key: 'original',
        label: 'Original / Auto',
        flag: '🌐',
        sourceNote: 'Default Audio',
      });
      pushOpt({
        key: 'english',
        label: 'English',
        flag: '🇺🇸',
        sourceNote: 'Multi-Server',
      });
      pushOpt({
        key: 'hindi',
        label: 'Hindi',
        nativeLabel: 'हिन्दी',
        flag: '🇮🇳',
        sourceNote: 'VidRock / Nova / VidLink',
        targetServerId: 'vidrock',
      });
    }

    return opts;
  }, [directStreams, media?.mediaType, activeServerId]);

  // 4. Switch to fallback server on error (without infinite loops)
  const handleServerErrorFallback = useCallback(() => {
    if (!media) return;
    triedServersRef.current.add(activeServerId);
    ProviderTelemetry.recordFailure(activeServerId);

    setVerifiedServerIds((prev) => {
      if (!prev) return prev;
      const nextSet = new Set(prev);
      nextSet.delete(activeServerId);
      return nextSet;
    });

    if (!autoSwitch) return;

    const compatible = ProviderRegistry.getRankedForMediaTypeAndAudio(media.mediaType);
    const next = compatible.find(
      (p) => p.id !== activeServerId && !triedServersRef.current.has(p.id) && (verifiedServerIds ? verifiedServerIds.has(p.id) : true)
    );
    if (next) {
      setActiveServerId(next.id);
    }
  }, [media, autoSwitch, activeServerId, activeServer?.name, showBanner, verifiedServerIds]);

  // 5. Resolve stream whenever media, season, episode, activeServerId, or audio changes
  useEffect(() => {
    if (!media || !activeServerId) return;
    const seq = ++resolveSeqRef.current;
    const config = buildConfig();
    if (!config) return;

    const isDirectCapable =
      activeServerId === 'vidrock' ||
      activeServerId === 'vidrock-anime' ||
      activeServerId === 'nova' ||
      activeServerId === 'nova-anime' ||
      activeServerId === 'nextgen-anime';

    if (!isDirectCapable) {
      setDirectStreams([]);
      setActiveDirectStream(null);
      setDirectSubtitles([]);
      setEmbedUrl(ProviderRegistry.resolvePlaybackUrl(activeServerId, config));
      setPlaybackMode('embed');
      return;
    }

    setPlaybackMode('loading');
    setDiscoveringAudio(true);

    const resolveAsync = async () => {
      try {
        // Case A: NextGen Anime (FlixCloud / ReAnime fast 0-ads HLS)
        if (activeServerId === 'nextgen-anime') {
          const isDub = selectedAudioKey === 'dub-en' || selectedAudioKey === 'dub';
          const qs = new URLSearchParams({
            id: media.tmdbId,
            s: String(season),
            e: String(episode),
            title: media.title,
            dub: isDub ? '1' : '0',
          });
          if (media.aniListId) qs.set('alId', String(media.aniListId));
          if (media.malId) qs.set('malId', String(media.malId));

          const res = await fetch(`/api/anime/stream?${qs.toString()}`);
          if (seq !== resolveSeqRef.current) return;

          if (res.ok) {
            const data = await res.json();
            const rawList: any[] = Array.isArray(data?.sources)
              ? data.sources
              : Array.isArray(data?.streams)
              ? data.streams
              : Array.isArray(data?.embedUrls)
              ? data.embedUrls
              : data?.primaryUrl
              ? [{ url: data.primaryUrl, label: 'NextGen HD', type: data.isHls ? 'hls' : 'embed' }]
              : [];
            const hlsStreams = rawList.filter((s: any) => s?.url && (s.type === 'hls' || s.type === 'mp4' || (data?.isHls && s.url === data.primaryUrl)));
            if (data?.isHls && hlsStreams.length > 0) {
              const mapped: DirectStreamOption[] = hlsStreams.map((s: any, idx: number) => ({
                id: `nextgen-${idx}`,
                url: s.url,
                streamType: s.type === 'mp4' ? 'mp4' : 'hls',
                language: s.language || (isDub ? 'English' : 'Japanese'),
                langKey: isDub ? 'dub-en' : 'sub',
                nativeLabel: isDub ? 'English' : '日本語',
                label: s.label || s.serverName || `NextGen HD ${idx + 1}`,
                flag: isDub ? '🇺🇸' : '🇯🇵',
              }));
              const subs: BakaSubtitleTrack[] = Array.isArray(data?.subtitles)
                ? data.subtitles.map((sub: any) => ({
                    url: sub.url,
                    lang: sub.lang || 'en',
                    label: sub.label || sub.lang || 'English',
                  }))
                : [];
              setVerifiedServerIds((prev) => {
                const next = new Set(prev ? Array.from(prev) : []);
                next.add('nextgen-anime');
                return next;
              });
              setDirectStreams(mapped);
              setActiveDirectStream(mapped[0]);
              setDirectSubtitles(subs);
              setPlaybackMode('direct');
              setDiscoveringAudio(false);
              ProviderTelemetry.recordSuccess('nextgen-anime', 400);
              return;
            }
            // If direct HLS wasn't extracted, play shielded embed cleanly in EmbedStage
            if (data?.primaryUrl) {
              setVerifiedServerIds((prev) => {
                const next = new Set(prev ? Array.from(prev) : []);
                next.add('nextgen-anime');
                return next;
              });
              setDirectStreams([]);
              setActiveDirectStream(null);
              setEmbedUrl(data.primaryUrl);
              setPlaybackMode('embed');
              setDiscoveringAudio(false);
              ProviderTelemetry.recordSuccess('nextgen-anime', 500);
              return;
            }
          }

          // NextGen failed -> fallback to shielded VidLink Anime embed
          if (seq !== resolveSeqRef.current) return;
          ProviderTelemetry.recordFailure('nextgen-anime');
          if (autoSwitch) {
            showBanner('NextGen Anime unavailable for this episode — switched to VidLink Anime 4K');
            setActiveServerId('vidlink-anime');
          } else {
            setEmbedUrl(ProviderRegistry.resolvePlaybackUrl('vidlink-anime', config));
            setPlaybackMode('embed');
          }
          setDiscoveringAudio(false);
          return;
        }

        // Case B: VidRock Direct HLS (client-side AES-GCM decryptor)
        if (activeServerId === 'vidrock' || activeServerId === 'vidrock-anime') {
          const result = await extractDirectStreams({
            type: media.isTv ? 'tv' : 'movie',
            id: media.tmdbId,
            season: media.isTv ? season : undefined,
            episode: media.isTv ? episode : undefined,
            preferredLanguage: selectedAudioKey,
            subOrDub: selectedAudioKey === 'dub-en' || selectedAudioKey === 'dub' ? 'dub' : 'sub',
          });
          if (seq !== resolveSeqRef.current) return;

          if (result.streams.length > 0) {
            setVerifiedServerIds((prev) => {
              const next = new Set(prev ? Array.from(prev) : []);
              next.add(activeServerId);
              return next;
            });
            setDirectStreams(result.streams);
            setActiveDirectStream(result.streams[0]);
            setDirectSubtitles(
              result.subtitles.map((s) => ({
                url: s.url,
                lang: s.lang,
                label: s.label,
              }))
            );
            setPlaybackMode('direct');
            setDiscoveringAudio(false);
            ProviderTelemetry.recordSuccess(activeServerId, 500);
            return;
          }

          // VidRock returned 0 streams — silently remove vidrock & jump directly to fastest verified server!
          if (autoSwitch) {
            setVerifiedServerIds((prev) => {
              if (!prev) return prev;
              const nextSet = new Set(prev);
              nextSet.delete(activeServerId);
              return nextSet;
            });
            const probed = probePromiseRef.current
              ? await Promise.race([
                  probePromiseRef.current,
                  new Promise<Set<string>>((r) => setTimeout(() => r(new Set()), 1200)),
                ])
              : new Set<string>();
            if (seq !== resolveSeqRef.current) return;

            const compatible = ProviderRegistry.getRankedForMediaTypeAndAudio(media.mediaType);
            const verifiedNext = compatible.find(
              (p) => p.id !== activeServerId && !triedServersRef.current.has(p.id) && probed.has(p.id)
            );
            if (verifiedNext) {
              triedServersRef.current.add(activeServerId);
              setDiscoveringAudio(false);
              setActiveServerId(verifiedNext.id);
              return;
            }
            if (triedServersRef.current.size < availableServers.length - 1) {
              setDiscoveringAudio(false);
              handleServerErrorFallback();
              return;
            }
          }

          // Otherwise fallback to shielded VidRock embed
          setDirectStreams([]);
          setActiveDirectStream(null);
          setEmbedUrl(ProviderRegistry.resolvePlaybackUrl(activeServerId, config));
          setPlaybackMode('embed');
          setDiscoveringAudio(false);
          return;
        }

        // Case C: NovaAPI (8streamapi multi-audio HLS — POST /api/stream/resolve)
        if (activeServerId === 'nova' || activeServerId === 'nova-anime') {
          const res = await fetch('/api/stream/resolve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              server: activeServerId,
              id: media.tmdbId,
              imdbId: media.imdbId || undefined,
              type: media.isTv ? 'tv' : 'movie',
              isAnime: media.mediaType === 'anime',
              season: media.isTv ? season : undefined,
              episode: media.isTv ? episode : undefined,
              title: media.title,
              language: selectedAudioKey,
            }),
          });
          if (seq !== resolveSeqRef.current) return;

          let resolvedNovaEmbed: string | null = null;
          if (res.ok) {
            const data = await res.json();
            if (data?.status === 'ok' && data?.playback?.kind === 'native' && data?.playback?.url) {
              const streamObj: DirectStreamOption = {
                id: `nova-${selectedAudioKey}`,
                url: data.playback.url,
                streamType: 'hls',
                language: selectedAudioKey,
                langKey: selectedAudioKey,
                nativeLabel: selectedAudioKey === 'hindi' ? 'हिन्दी' : selectedAudioKey,
                label: 'Nova Multi-Audio',
                flag: selectedAudioKey === 'hindi' ? '🇮🇳' : '🌐',
              };
              setDirectStreams([streamObj]);
              setActiveDirectStream(streamObj);
              setDirectSubtitles(
                Array.isArray(data.subtitles)
                  ? data.subtitles.map((s: any) => ({ url: s.url, lang: s.lang || 'en', label: s.label || 'Subtitle' }))
                  : []
              );
              setPlaybackMode('direct');
              setDiscoveringAudio(false);
              ProviderTelemetry.recordSuccess(activeServerId, 600);
              return;
            }
            if (data?.status === 'ok' && data?.playback?.kind === 'embed' && data?.playback?.embedUrl) {
              resolvedNovaEmbed = data.playback.embedUrl;
            }
          }

          // Fallback to shielded Nova green player embed
          setDirectStreams([]);
          setActiveDirectStream(null);
          setEmbedUrl(resolvedNovaEmbed || ProviderRegistry.resolvePlaybackUrl(activeServerId, config));
          setPlaybackMode('embed');
          setDiscoveringAudio(false);
          return;
        }
      } catch {
        if (seq !== resolveSeqRef.current) return;
        setEmbedUrl(ProviderRegistry.resolvePlaybackUrl(activeServerId, config));
        setPlaybackMode('embed');
        setDiscoveringAudio(false);
      }
    };

    resolveAsync();
  }, [media, activeServerId, season, episode, selectedAudioKey, autoSwitch, buildConfig, showBanner]);

  // Handlers
  const handleSelectEpisode = (epNum: number) => {
    setEpisode(epNum);
    const qs = new URLSearchParams(searchParams.toString());
    qs.set('s', String(season));
    qs.set('e', String(epNum));
    router.replace(`/${locale}/watch/${rawId}?${qs.toString()}`, { scroll: false });
  };

  const handleSelectSeason = (seasonNum: number) => {
    setSeason(seasonNum);
    setEpisode(1);
    const qs = new URLSearchParams(searchParams.toString());
    qs.set('s', String(seasonNum));
    qs.set('e', '1');
    router.replace(`/${locale}/watch/${rawId}?${qs.toString()}`, { scroll: false });
  };

  const handleSelectAudioOption = (opt: AudioLanguageOption) => {
    setSelectedAudioKey(opt.key);
    // If user picked a direct stream mirror matching this audio, switch mirror immediately
    const matchingMirror = directStreams.find(
      (s) => (s.language || '').toLowerCase() === opt.key.toLowerCase()
    );
    if (matchingMirror) {
      setActiveDirectStream(matchingMirror);
    } else if (opt.targetServerId && opt.targetServerId !== activeServerId) {
      setActiveServerId(opt.targetServerId);
    }
  };

  const handleProgressSave = useCallback(
    (currentTime: number, duration: number) => {
      if (!media || !Number.isFinite(currentTime) || currentTime < 5) return;
      try {
        const key = `wh_progress_${media.mediaType}_${media.tmdbId}_s${season}_e${episode}`;
        localStorage.setItem(key, JSON.stringify({ time: currentTime, duration, updatedAt: Date.now() }));
      } catch {}
    },
    [media, season, episode]
  );

  const handleCreateWatchParty = async () => {
    if (!media || creatingParty) return;
    setCreatingParty(true);
    try {
      const res = await fetch('/api/party', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tmdbId: Number(media.tmdbId) || 0,
          mediaType: media.mediaType,
          title: media.title,
          season: media.isTv ? season : 1,
          episode: media.isTv ? episode : 1,
          posterPath: media.posterPath,
        }),
      });
      const data = await res.json();
      if (data?.roomCode) {
        router.push(`/${locale}/party/${data.roomCode}`);
      }
    } catch {
    } finally {
      setCreatingParty(false);
    }
  };

  const hasPreviousEpisode = media?.isTv ? episode > 1 : false;
  const hasNextEpisode = media?.isTv
    ? episodes.length > 0
      ? episode < episodes[episodes.length - 1].episode_number
      : true
    : false;

  const currentArc =
    media?.mediaType === 'anime' && media.tmdbId
      ? getCurrentArcForEpisode(Number(media.tmdbId), season, episode)
      : null;

  const numericTmdb = Number(media?.tmdbId) || 0;

  useEffect(() => {
    if (numericTmdb > 0) {
      setInWatchlist(isInWatchlist(numericTmdb));
    }
  }, [numericTmdb]);

  const toggleWatchlist = () => {
    if (!media || !numericTmdb) return;
    const added = toggleWatchlistItem(numericTmdb, media.mediaType);
    setInWatchlist(added);
  };

  if (loadingMedia) {
    return (
      <div className="min-h-screen bg-[#07080d] text-white flex flex-col items-center justify-center gap-4">
        <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
        <p className="text-sm text-zinc-400">Resolving title across TMDB, AniList, MAL &amp; TVMaze...</p>
      </div>
    );
  }

  if (mediaError || !media) {
    return (
      <div className="min-h-screen bg-[#07080d] text-white flex flex-col items-center justify-center gap-4 px-4 text-center">
        <AlertTriangle className="w-12 h-12 text-amber-400" />
        <h1 className="text-xl font-bold">{mediaError || 'Title Not Found'}</h1>
        <Link
          href={`/${locale}`}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold transition"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07080d] text-white pb-20">
      {/* Top Bar */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-20 pb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => router.back()}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 transition shrink-0"
            aria-label="Go back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-xl font-bold truncate">{media.title}</h1>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wider bg-blue-500/15 text-blue-400 border border-blue-500/25">
                {media.mediaType}
              </span>
              {media.isTv && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/5 text-zinc-300 border border-white/10">
                  S{season} • E{episode}
                </span>
              )}
              {currentArc && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-purple-500/15 text-purple-300 border border-purple-500/25">
                  Arc: {currentArc.name}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action Pills */}
        <div className="flex items-center gap-2 flex-wrap">
          {hasNextEpisode && (
            <button
              onClick={() => handleSelectEpisode(episode + 1)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-xs font-semibold transition"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Next Ep
            </button>
          )}
          <button
            onClick={toggleWatchlist}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold transition"
          >
            {inWatchlist ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Bookmark className="w-3.5 h-3.5" />}
            {inWatchlist ? 'In Watchlist' : 'Watchlist'}
          </button>
          <button
            onClick={handleCreateWatchParty}
            disabled={creatingParty}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold transition disabled:opacity-50"
          >
            <Users className="w-3.5 h-3.5 text-indigo-400" />
            {creatingParty ? 'Creating...' : 'Watch Party'}
          </button>
          <button
            onClick={() => setDownloadOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Download
          </button>
        </div>
      </div>

      {/* Main Single Player Stage */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 space-y-4">
        <div
          className={`relative w-full rounded-2xl overflow-hidden bg-black border border-white/10 shadow-2xl ${
            playbackMode === 'loading' || (verifiedServerIds !== null && availableServers.length === 0)
              ? 'aspect-video max-h-[78vh]'
              : ''
          }`}
        >
          {verifiedServerIds !== null && availableServers.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#090b12] text-center p-6">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="text-base font-bold text-white">Title Not Currently Available</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  We checked all partner streaming networks (VidRock, VidLink, VidZee, VidSrc Ultra, Nova, VidPrime, 2Embed), but no playable streams are currently active for this specific title.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Link
                  href={`/${locale}/search`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Discover Other Titles</span>
                </Link>
                <Link
                  href={`/${locale}`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <span>Home</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {playbackMode === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090b12]">
                  <Loader2 className="w-9 h-9 text-blue-500 animate-spin" />
                  <p className="text-xs sm:text-sm text-zinc-400">
                    Connecting to {activeServer?.name || 'high-speed stream'}...
                  </p>
                </div>
              )}

              {playbackMode === 'direct' && activeDirectStream && (
                <BakaVideoPlayer
                  streamUrl={activeDirectStream.url}
                  streamType={activeDirectStream.streamType}
                  title={media.isTv ? `${media.title} — S${season} E${episode}` : media.title}
                  mediaId={media.tmdbId}
                  mediaType={media.mediaType}
                  season={media.isTv ? season : undefined}
                  episode={media.isTv ? episode : undefined}
                  subtitles={directSubtitles}
                  mirrors={directStreams}
                  onSelectMirror={(stream) => setActiveDirectStream(stream)}
                  audioOptions={audioOptions}
                  selectedAudioKey={selectedAudioKey}
                  onSelectAudioOption={handleSelectAudioOption}
                  hasPreviousEpisode={hasPreviousEpisode}
                  hasNextEpisode={hasNextEpisode}
                  onPreviousEpisode={() => hasPreviousEpisode && handleSelectEpisode(episode - 1)}
                  onNextEpisode={() => hasNextEpisode && handleSelectEpisode(episode + 1)}
                  onFallbackToEmbed={() => {
                    const cfg = buildConfig();
                    if (cfg) {
                      setEmbedUrl(ProviderRegistry.resolvePlaybackUrl(activeServerId, cfg));
                      setPlaybackMode('embed');
                    }
                  }}
                  onProgressSave={handleProgressSave}
                  savedProgress={savedProgress}
                />
              )}

              {playbackMode === 'embed' && embedUrl && (
                <BakaEmbedStage
                  embedUrl={embedUrl}
                  activeServerId={activeServerId}
                  activeServer={activeServer}
                  onServerErrorFallback={handleServerErrorFallback}
                  sandboxPolicy="allow-scripts allow-same-origin allow-forms allow-presentation allow-downloads"
                />
              )}
            </>
          )}
        </div>

        {/* Unified BakaStream Server & Audio Deck */}
        {availableServers.length > 0 && (
          <BakaServerDeck
            servers={availableServers}
            activeServerId={activeServerId}
            onSelectServer={(id) => {
              setActiveServerId(id);
              setSwitchBanner(null);
            }}
            audioOptions={audioOptions}
            selectedAudioKey={selectedAudioKey}
            onSelectAudioOption={handleSelectAudioOption}
            discoveringAudio={discoveringAudio}
            autoSwitch={autoSwitch}
            onToggleAutoSwitch={() => setAutoSwitch((v) => !v)}
            switchBanner={switchBanner}
          />
        )}

        {/* Episode Navigator for Series & Anime */}
        {media.isTv && (
          <EpisodeNavigator
            tmdbId={media.tmdbId}
            currentSeason={season}
            currentEpisode={episode}
            seasons={media.seasons as SeasonSummary[]}
            episodes={episodes}
            loadingEpisodes={loadingEpisodes}
            onSelectEpisode={handleSelectEpisode}
            onSelectSeason={handleSelectSeason}
            isFullscreen={false}
            onToggleFullscreen={() => {}}
            isAnime={media.mediaType === 'anime'}
            autoNextEnabled={autoNextEnabled}
            onToggleAutoNext={() => setAutoNextEnabled((v) => !v)}
          />
        )}

        {/* Synopsis Card */}
        {media.overview && (
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Info className="w-4 h-4 text-blue-400" />
              Overview
            </div>
            <p className="text-sm text-zinc-300 leading-relaxed">{media.overview}</p>
          </div>
        )}

        {/* More Like This */}
        {recommendations.length > 0 && (
          <section className="pt-4 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-blue-400" />
              <h2 className="text-lg font-bold">More Like This</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {recommendations.map((rec) => (
                <PosterCard
                  key={rec.id}
                  id={rec.id}
                  title={rec.title || rec.name || 'Untitled'}
                  posterPath={rec.poster_path || ''}
                  rating={rec.vote_average}
                  year={(rec.release_date || rec.first_air_date || '').slice(0, 4)}
                  type={media.mediaType === 'anime' ? 'anime' : media.isTv ? 'tv' : 'movie'}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Download Modal */}
      {downloadOpen && (
        <DownloadModal
          id={media.tmdbId}
          title={media.title}
          type={media.isTv ? 'tv' : 'movie'}
          season={media.isTv ? season : undefined}
          episode={media.isTv ? episode : undefined}
          onClose={() => setDownloadOpen(false)}
        />
      )}
    </div>
  );
}
