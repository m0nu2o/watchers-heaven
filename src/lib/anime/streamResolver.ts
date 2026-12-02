// @ts-nocheck
import { extractFlixcloud } from './extractors/flixcloud';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const DEFAULT_REQUEST_TIMEOUT_MS = 3200;
const DEFAULT_RESOLUTION_TIMEOUT_MS = 7500;
const STREAM_CACHE_TTL = 15 * 60 * 1000;

interface StreamCacheEntry {
  data: any;
  expiresAt: number;
}

const streamCache = new Map<string, StreamCacheEntry>();
const mappingCache = new Map<string, any>();

function normalizeTimeout(value: unknown, fallback = DEFAULT_REQUEST_TIMEOUT_MS): number {
  const timeoutMs = Number(value);
  return Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.max(1, Math.round(timeoutMs)) : fallback;
}

function createDeadline(timeoutMs: number, parentSignal?: AbortSignal | null) {
  const controller = new AbortController();
  const boundedTimeoutMs = normalizeTimeout(timeoutMs);
  let timeoutId: NodeJS.Timeout | null = null;
  let removeAbortListener: (() => void) | null = null;
  const timeoutError = new Error(`Request timed out after ${boundedTimeoutMs}ms`);
  const abortError = new Error('Operation aborted');

  const deadlinePromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort(timeoutError);
      reject(timeoutError);
    }, boundedTimeoutMs);

    if (parentSignal) {
      const abortFromParent = () => {
        const reason = parentSignal.reason || abortError;
        if (!controller.signal.aborted) controller.abort(reason);
        reject(reason);
      };
      if (parentSignal.aborted) {
        abortFromParent();
      } else {
        parentSignal.addEventListener('abort', abortFromParent, { once: true });
        removeAbortListener = () => parentSignal.removeEventListener('abort', abortFromParent);
      }
    }
  });
  deadlinePromise.catch(() => {});

  return {
    signal: controller.signal,
    deadlinePromise,
    abort(reason = abortError) {
      if (!controller.signal.aborted) controller.abort(reason);
    },
    cancel() {
      if (timeoutId) clearTimeout(timeoutId);
      removeAbortListener?.();
    },
  };
}

async function fetchBody(
  fetchImpl: typeof fetch,
  url: string,
  options: RequestInit,
  timeoutMs: number,
  parentSignal?: AbortSignal | null,
  label?: string
) {
  const deadline = createDeadline(timeoutMs, parentSignal);
  try {
    const response = (await Promise.race([
      fetchImpl(url, { ...options, signal: deadline.signal }),
      deadline.deadlinePromise,
    ])) as Response;
    const body = (await Promise.race([response.text(), deadline.deadlinePromise])) as string;
    return { response, body };
  } finally {
    deadline.cancel();
  }
}

async function fetchJson(
  fetchImpl: typeof fetch,
  url: string,
  options: RequestInit,
  timeoutMs: number,
  parentSignal?: AbortSignal | null,
  label?: string
) {
  const { response, body } = await fetchBody(fetchImpl, url, options, timeoutMs, parentSignal, label);
  if (!response.ok) {
    throw new Error(`${label || 'Request'} returned HTTP ${response.status}`);
  }
  return JSON.parse(body);
}

function readStreamCache(key: string, now: number) {
  const cached = streamCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= now) {
    streamCache.delete(key);
    return null;
  }
  return cached.data;
}

function writeStreamCache(key: string, payload: any, now: number) {
  if (streamCache.size >= 100) {
    const oldestKey = streamCache.keys().next().value;
    if (oldestKey) streamCache.delete(oldestKey);
  }
  streamCache.set(key, { data: payload, expiresAt: now + STREAM_CACHE_TTL });
}

async function resolveReanime(
  anilistId: number | string,
  epNum: number,
  isDub: boolean,
  {
    fetchImpl = fetch,
    signal = null,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  }: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal | null;
    timeoutMs?: number;
  } = {}
) {
  const BASE = 'https://reanime.to';
  const cleanAnilistId = String(anilistId).replace(/^anilist-/, '').trim();
  const targetUrl = `${BASE}/api/flix/${encodeURIComponent(cleanAnilistId)}/${encodeURIComponent(epNum)}`;

  let flixData: any = null;

  // Race edge proxy + direct request in parallel for fastest possible NextGen Anime startup
  const workerProxy =
    process.env.CLOUDFLARE_WORKER_URL ||
    process.env.STREAM_PROXY_URL ||
    'https://tblbvrgzoovujszpztvr.supabase.co/functions/v1/anime-proxy';

  const attempts: Promise<any>[] = [];

  // 1. Direct request with browser headers
  attempts.push(
    (async () => {
      const H = {
        'User-Agent': USER_AGENT,
        Accept: 'application/json, */*',
        Referer: `${BASE}/`,
      };
      const { response, body } = await fetchBody(
        fetchImpl,
        targetUrl,
        { headers: H },
        Math.min(timeoutMs, 3500),
        signal,
        'Reanime catalog direct request'
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const parsed = JSON.parse(body);
      if (!parsed?.success || !Array.isArray(parsed?.servers) || parsed.servers.length === 0) {
        throw new Error('Empty direct servers');
      }
      return parsed;
    })()
  );

  // 2. Edge proxy bypasses datacenter IP blocks
  if (workerProxy) {
    attempts.push(
      (async () => {
        const cleanWorker = workerProxy.replace(/\/+$/, '');
        const proxyFetchUrl = cleanWorker.includes('?')
          ? `${cleanWorker}&url=${encodeURIComponent(targetUrl)}`
          : `${cleanWorker}?url=${encodeURIComponent(targetUrl)}`;

        const { response, body } = await fetchBody(
          fetchImpl,
          proxyFetchUrl,
          { headers: { Accept: 'application/json' } },
          Math.min(timeoutMs, 4000),
          signal,
          'Reanime edge proxy request'
        );
        if (!response.ok) throw new Error(`Proxy HTTP ${response.status}`);
        const parsed = JSON.parse(body);
        if (!parsed?.success || !Array.isArray(parsed?.servers) || parsed.servers.length === 0) {
          throw new Error('Empty proxy servers');
        }
        return parsed;
      })()
    );
  }

  try {
    flixData = await Promise.any(attempts);
  } catch {
    if (signal?.aborted) throw signal.reason;
  }

  if (!flixData?.success || !Array.isArray(flixData?.servers) || flixData.servers.length === 0) {
    throw new Error('No servers returned by Reanime');
  }

  const rawServers: any[] = flixData.servers;
  const hasSub = rawServers.some((s: any) => ['sub', 's-sub'].includes(s.dataType?.toLowerCase()));
  const hasDub = rawServers.some((s: any) => ['dub', 's-dub'].includes(s.dataType?.toLowerCase()));

  // Prioritize requested audio (dub or sub)
  const preferredType = isDub ? 'dub' : 'sub';
  const matchingServers = rawServers.filter((s: any) => s.dataType?.toLowerCase() === preferredType);
  const otherServers = rawServers.filter((s: any) => s.dataType?.toLowerCase() !== preferredType);
  const sortedServers = [...matchingServers, ...otherServers];

  // Map to verified embed sources (FlixCloud HD-1 & HD-2 with ?a=1 for Dub)
  const availableSources = sortedServers.map((s: any, idx: number) => {
    const isServerDub = ['dub', 's-dub'].includes(s.dataType?.toLowerCase());
    const finalUrl = isServerDub
      ? `${s.dataLink}${s.dataLink.includes('?') ? '&' : '?'}a=1`
      : s.dataLink;

    const serverDisplayName = s.serverName || `HD-${idx + 1}`;
    const label = `NextGen ${serverDisplayName} (${(s.dataType || 'sub').toUpperCase()})`;

    return {
      label,
      url: finalUrl,
      type: 'embed',
      serverName: label,
      serverId: `nextgen-${serverDisplayName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      isDub: isServerDub,
      headers: { Referer: `${BASE}/` },
    };
  });

  return {
    provider: 'nextgen-anime',
    sources: availableSources,
    subtitles: [],
    hasSub,
    hasDub,
  };
}

async function resolveSenshi(
  malId: number | string,
  epNum: number,
  isDub: boolean,
  {
    fetchImpl = fetch,
    signal = null,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  }: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal | null;
    timeoutMs?: number;
  } = {}
) {
  if (!malId) throw new Error('No MAL ID available for Senshi resolver');

  const BASE = 'https://senshi.to';
  const H = { 'User-Agent': USER_AGENT, Referer: `${BASE}/` };

  const embeds = await fetchJson(
    fetchImpl,
    `${BASE}/episode-embeds/${malId}/${epNum}`,
    { headers: H },
    timeoutMs,
    signal,
    'Senshi embed request'
  );
  if (!Array.isArray(embeds) || embeds.length === 0) {
    throw new Error('Senshi returned empty embeds');
  }

  const targetStatus = isDub ? 'dub' : 'hardsub';
  const matching = embeds.find((embed: any) => (embed.status || '').toLowerCase().includes(targetStatus)) || embeds[0];
  const remoteSourceId = matching?.remote_source_id;

  if (remoteSourceId) {
    try {
      const vidSources = await fetchJson(
        fetchImpl,
        `https://s.vidcloud.se/_v1/sources?id=${encodeURIComponent(remoteSourceId)}`,
        {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/json,*/*',
            Origin: BASE,
            Referer: `${BASE}/`,
          },
        },
        timeoutMs,
        signal,
        'Senshi vidcloud request'
      );
      const primary = vidSources?.[0];
      if (primary?.source?.src) {
        const subtitles = (primary.tracks || [])
          .filter((track: any) => track?.vtt_url && track?.label?.toLowerCase() !== 'chapter')
          .map((track: any) => ({
            url: track.vtt_url,
            language: track.label?.toLowerCase()?.startsWith('eng') ? 'en' : track.label?.toLowerCase(),
            label: track.label,
            default: Boolean(track.default),
            format: 'vtt',
          }));

        return {
          provider: 'senshi',
          sources: [
            {
              url: primary.source.src,
              type: 'hls',
              quality: primary.source.quality || '1080p',
              headers: {
                Referer: `${BASE}/`,
                Origin: BASE,
                'User-Agent': USER_AGENT,
              },
            },
          ],
          subtitles,
        };
      }
    } catch {
      // ignore
    }
  }

  if (matching?.url) {
    return {
      provider: 'senshi',
      sources: [
        {
          url: matching.url,
          type: 'hls',
          headers: { Referer: `${BASE}/` },
        },
      ],
      subtitles: [],
    };
  }

  throw new Error('No playable source resolved from Senshi');
}

export async function getAniZipMappings(
  anilistId: number | string,
  {
    fetchImpl = fetch,
    signal = null,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  }: {
    fetchImpl?: typeof fetch;
    signal?: AbortSignal | null;
    timeoutMs?: number;
  } = {}
) {
  if (!anilistId) return null;
  const key = String(anilistId);
  const cached = mappingCache.get(key);
  if (cached) return cached;

  try {
    const mappings = await fetchJson(
      fetchImpl,
      `https://api.ani.zip/mappings?anilist_id=${encodeURIComponent(anilistId)}`,
      { headers: { 'User-Agent': USER_AGENT } },
      timeoutMs,
      signal,
      'AniZip mapping request'
    );
    if (mappings?.mappings) {
      mappingCache.set(key, mappings.mappings);
      return mappings.mappings;
    }
  } catch {
    // ignore
  }

  try {
    const data = await fetchJson(
      fetchImpl,
      'https://graphql.anilist.co',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
        body: JSON.stringify({
          query:
            'query mediaQuery($id: Int) { Media(id: $id) { id idMal title { romaji english native } countryOfOrigin externalLinks { site url type } streamingEpisodes { title url site } } }',
          variables: { id: Number(anilistId) },
        }),
      },
      timeoutMs,
      signal,
      'AniList mapping request'
    );
    const media = data?.data?.Media;
    if (media) {
      const fallbackMapping = {
        anilist_id: anilistId,
        mal_id: media.idMal,
        title: media.title,
        countryOfOrigin: media.countryOfOrigin,
        externalLinks: media.externalLinks || [],
        streamingEpisodes: media.streamingEpisodes || [],
      };
      mappingCache.set(key, fallbackMapping);
      return fallbackMapping;
    }
  } catch {
    // ignore
  }

  return null;
}

export function buildProxyUrl(url: string, headers: Record<string, string> = {}, pk = '', isDub = false): string {
  if (!url || typeof url !== 'string') return '';
  if (!/^https?:\/\//i.test(url) || url.startsWith('/api/proxy/stream')) return url;

  const params = new URLSearchParams();
  params.set('url', url);
  if (headers && Object.keys(headers).length > 0) {
    params.set('headers', JSON.stringify(headers));
  }
  if (pk) {
    params.set('pk', pk);
  }
  if (isDub) {
    params.set('dub', '1');
  }
  return `/api/proxy/stream?${params.toString()}`;
}

export interface ResolveStreamingParams {
  animeId?: number | string;
  episode?: number | string;
  isDub?: boolean;
  malId?: number | string | null;
  tmdbId?: number | string | null;
  title?: string | null;
  nativeTitle?: string | null;
  country?: string | null;
}

export async function resolveStreamingSources({
  animeId,
  episode = 1,
  isDub = false,
  malId = null,
  tmdbId = null,
  title = null,
  nativeTitle = null,
  country = null,
}: ResolveStreamingParams) {
  const epNum = Number(episode) || 1;
  const isDonghuaInitial = country === 'CN' || (typeof nativeTitle === 'string' && /[\u4e00-\u9fa5]/.test(nativeTitle));
  const cacheKey = `${animeId || tmdbId}:${epNum}:${isDub ? 'dub' : 'sub'}`;
  const cached = readStreamCache(cacheKey, Date.now());
  if (cached) return cached;

  const resolutionDeadline = createDeadline(DEFAULT_RESOLUTION_TIMEOUT_MS, null);
  let discoveredMalId = malId;
  let discoveredTmdbId = tmdbId;
  let isDonghua = isDonghuaInitial;
  let resolvedAnimeId = animeId;

  try {
    // 0. Auto-discover AniList ID if only TMDB ID or title is provided
    if ((!resolvedAnimeId || Number(resolvedAnimeId) <= 0) && (title || tmdbId)) {
      try {
        // Fast path: api.ani.zip mappings by themoviedb_id (reliable on Cloudflare Workers)
        if (tmdbId) {
          const aniZipRes = await fetchJson(
            fetch,
            `https://api.ani.zip/mappings?themoviedb_id=${encodeURIComponent(String(tmdbId))}`,
            {},
            2200,
            resolutionDeadline.signal
          ).catch(() => null);
          if (aniZipRes?.mappings?.anilist_id) {
            resolvedAnimeId = aniZipRes.mappings.anilist_id;
            if (!discoveredMalId && aniZipRes.mappings.mal_id) discoveredMalId = aniZipRes.mappings.mal_id;
          }
        }

        if (!resolvedAnimeId || Number(resolvedAnimeId) <= 0) {
          let searchTitle = title;
          const apiKey = process.env.TMDB_API_KEY || '493425cbd908e787bf8746644c42bf66';
          if (!searchTitle && tmdbId && apiKey) {
            const tmdbRes = await fetchJson(
              fetch,
              `https://api.tmdb.org/3/tv/${tmdbId}?api_key=${apiKey}`,
              {},
              2500,
              resolutionDeadline.signal
            ).catch(() => null);
            if (tmdbRes) searchTitle = tmdbRes.name || tmdbRes.original_name;
          }
          if (searchTitle) {
            const alData = await fetchJson(
              fetch,
              'https://graphql.anilist.co',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
                body: JSON.stringify({
                  query: 'query ($search: String) { Media(search: $search, type: ANIME) { id idMal countryOfOrigin } }',
                  variables: { search: searchTitle },
                }),
              },
              2500,
              resolutionDeadline.signal
            ).catch(() => null);
            if (alData?.data?.Media?.id) {
              resolvedAnimeId = alData.data.Media.id;
              if (!discoveredMalId && alData.data.Media.idMal) discoveredMalId = alData.data.Media.idMal;
              if (alData.data.Media.countryOfOrigin === 'CN') isDonghua = true;
            }
          }
        }
      } catch {}
    }

    // 1. If not Donghua and animeId exists, attempt Reanime direct HLS
    if (!isDonghua && resolvedAnimeId && Number(resolvedAnimeId) > 0) {
      try {
        const reanimeResult = await resolveReanime(resolvedAnimeId, epNum, isDub, {
          signal: resolutionDeadline.signal,
          timeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
        });

        if (reanimeResult?.sources?.length) {
          const primarySource = reanimeResult.sources[0];

          // Extract direct HLS (.m3u8) + subtitles from FlixCloud so BakaVideoPlayer plays natively with zero lag
          let directM3u8Url: string | null = null;
          let extractedSubs: any[] = [];
          let introChapter: any = undefined;
          let outroChapter: any = undefined;

          try {
            const flixRes = await fetchBody(
              fetch,
              primarySource.url,
              {
                headers: {
                  'User-Agent': USER_AGENT,
                  Referer: 'https://reanime.to/',
                },
              },
              3200,
              resolutionDeadline.signal,
              'FlixCloud embed fetch'
            );
            if (flixRes.response.ok && flixRes.body) {
              const extracted = await extractFlixcloud(flixRes.body, {
                referer: 'https://reanime.to/',
                signal: resolutionDeadline.signal,
                timeoutMs: 3000,
              });
              if (extracted?.url) {
                const pkParam = extracted.pk ? `&pk=${encodeURIComponent(extracted.pk)}` : '';
                const flixHeaders = encodeURIComponent(
                  JSON.stringify({ Referer: 'https://flixcloud.cc/', Origin: 'https://flixcloud.cc' })
                );
                directM3u8Url = `/api/proxy/stream?url=${encodeURIComponent(extracted.url)}&headers=${flixHeaders}${pkParam}`;
                extractedSubs = (extracted.subtitles || []).map((sub) => ({
                  url: `/api/proxy/stream?url=${encodeURIComponent(sub.url)}&headers=${flixHeaders}`,
                  lang: sub.language || 'en',
                  label: sub.language || sub.label || 'English',
                }));
                introChapter = extracted.intro_chapter || undefined;
                outroChapter = extracted.outro_chapter || undefined;
              }
            }
          } catch (extractErr) {
            console.warn('[FlixCloud direct extract fallback to shielded embed]', extractErr);
          }

          // Fallback to shielded FlixCloud embed if direct extraction timed out
          const embedShieldUrl = primarySource.url.startsWith('https://flixcloud.cc/')
            ? `/api/embed-shield/flixcloud/${primarySource.url.slice('https://flixcloud.cc/'.length)}`
            : primarySource.url;

          const payload = {
            success: true,
            provider: 'nextgen-anime',
            primaryUrl: directM3u8Url || embedShieldUrl,
            rawUrl: primarySource.url,
            isHls: Boolean(directM3u8Url),
            sources: reanimeResult.sources.map((s: any, idx: number) => ({
              ...s,
              url: idx === 0 && directM3u8Url
                ? directM3u8Url
                : s.url.startsWith('https://flixcloud.cc/')
                  ? `/api/embed-shield/flixcloud/${s.url.slice('https://flixcloud.cc/'.length)}`
                  : s.url,
              type: idx === 0 && directM3u8Url ? 'hls' : 'embed',
            })),
            subtitles: extractedSubs.length > 0 ? extractedSubs : (reanimeResult.subtitles || []),
            skipTimestamps: introChapter || outroChapter ? { intro: introChapter, outro: outroChapter } : undefined,
            hasSub: reanimeResult.hasSub,
            hasDub: reanimeResult.hasDub,
            isDonghua: false,
          };

          writeStreamCache(cacheKey, payload, Date.now());
          return payload;
        }
      } catch (err) {
        console.warn('[DEBUG resolveReanime ERROR]', err);
        // Reanime failed, continue to Senshi or Donghua fallback
      }
    }

    // 2. Discover mappings (AniZip / AniList) for MAL ID and TMDB ID
    if (animeId && Number(animeId) > 0 && (!discoveredMalId || !discoveredTmdbId)) {
      try {
        const mappings = await getAniZipMappings(animeId, {
          signal: resolutionDeadline.signal,
          timeoutMs: 2000,
        });
        if (mappings?.mal_id && !discoveredMalId) discoveredMalId = mappings.mal_id;
        if (mappings?.themoviedb_id && !discoveredTmdbId) discoveredTmdbId = mappings.themoviedb_id;
        if (mappings?.countryOfOrigin === 'CN') isDonghua = true;
      } catch {}
    }

    // 3. Shielded Embed Fallback via TMDB / MAL ID (fast & 0-ad, skipping dead senshi.to 523)
    if (discoveredTmdbId || discoveredMalId) {
      const vidRockUrl = discoveredTmdbId
        ? `/api/embed-shield/vidrock/tv/${discoveredTmdbId}/1/${epNum}`
        : null;
      const vidLinkUrl = discoveredMalId
        ? `/api/embed-shield/vidlink/anime/${discoveredMalId}/${epNum}/${isDub ? 'dub' : 'sub'}?fallback=true&primaryColor=3b82f6`
        : discoveredTmdbId
          ? `/api/embed-shield/vidlink/tv/${discoveredTmdbId}/1/${epNum}?autoplay=true&primaryColor=3b82f6`
          : null;
      const vidSrcPmUrl = discoveredTmdbId
        ? `https://vidsrc.pm/embed/tv/${discoveredTmdbId}/1/${epNum}`
        : null;
      const vidSrcSuUrl = discoveredTmdbId
        ? `/api/embed-shield/vidsrc-su/embed/tv/${discoveredTmdbId}/1/${epNum}${isDub ? '?dub=1' : ''}`
        : null;

      const fallbackSources = [
        ...(vidLinkUrl ? [{ url: vidLinkUrl, type: 'embed', serverName: 'VidLink Anime 4K', serverId: 'vidlink-anime' }] : []),
        ...(vidRockUrl ? [{ url: vidRockUrl, type: 'embed', serverName: 'VidRock Anime', serverId: 'vidrock-anime' }] : []),
        ...(vidSrcPmUrl ? [{ url: vidSrcPmUrl, type: 'embed', serverName: 'VidSrc Prime Anime', serverId: 'vidsrc-pm-anime' }] : []),
        ...(vidSrcSuUrl ? [{ url: vidSrcSuUrl, type: 'embed', serverName: 'VidSrc Anime Ultra', serverId: 'vidsrc-su-anime' }] : []),
      ];

      if (fallbackSources.length > 0) {
        const primary = fallbackSources[0];
        const payload = {
          success: true,
          provider: primary.serverId,
          primaryUrl: primary.url,
          rawUrl: primary.url,
          isHls: false,
          sources: fallbackSources,
          subtitles: [],
          hasSub: true,
          hasDub: isDub,
          isDonghua,
        };

        writeStreamCache(cacheKey, payload, Date.now());
        return payload;
      }
    }

    return {
      success: false,
      error: isDonghua
        ? `Donghua episode ${epNum} source is resolving. Please try another server or episode.`
        : `Unable to resolve playable stream for episode ${epNum}.`,
      sources: [],
      subtitles: [],
      isDonghua,
    };
  } finally {
    resolutionDeadline.cancel();
  }
}
