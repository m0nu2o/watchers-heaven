/**
 * Universal Cross-API Media Identity & Metadata Resolver.
 * Allows ANY show or film from TMDB, IMDb, AniList, MyAnimeList (Jikan), or TVMaze
 * to be opened and played seamlessly inside Watchers Heaven's single unified player.
 */

import { ApiGateway } from '@/lib/api/gateway';

export interface ResolvedUniversalMedia {
  tmdbId: string;
  imdbId: string | null;
  aniListId: number | null;
  malId: number | null;
  title: string;
  mediaType: 'movie' | 'tv' | 'anime';
  originalLanguage: string;
  isTv: boolean;
  seasons: Array<{ id: number; season_number: number; name?: string; episode_count?: number }>;
  posterPath: string | null;
  overview?: string;
}

export async function resolveUniversalMedia(
  rawId: string,
  options?: {
    preferredType?: 'movie' | 'tv' | 'anime';
    hintTitle?: string | null;
    hintSource?: string | null;
    hintAniListId?: number | null;
    hintMalId?: number | null;
  }
): Promise<ResolvedUniversalMedia | null> {
  const cleanId = String(rawId || '').trim();
  if (!cleanId) return null;

  const isAniListPrefixed = /^al-\d+$/i.test(cleanId) || options?.hintSource === 'anilist';
  const isMalPrefixed = /^mal-\d+$/i.test(cleanId) || options?.hintSource === 'mal';
  const isTvmazePrefixed = /^tvmaze-\d+$/i.test(cleanId) || options?.hintSource === 'tvmaze';
  const isImdbId = /^tt\d+$/i.test(cleanId);

  // 1. Handle AniList or MAL IDs directly (e.g. from Schedule, AniList Discovery, or Jikan Catalog)
  if (isAniListPrefixed || isMalPrefixed) {
    const numericId = cleanId.replace(/^(al-|mal-)/i, '');
    const isMal = isMalPrefixed;

    const query = isMal
      ? `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { id idMal title { english romaji native } format episodes countryOfOrigin description(asHtml: false) coverImage { extraLarge large } bannerImage } }`
      : `query ($id: Int) { Media(id: $id, type: ANIME) { id idMal title { english romaji native } format episodes countryOfOrigin description(asHtml: false) coverImage { extraLarge large } bannerImage } }`;

    try {
      const res = await fetch('/api/anilist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          variables: isMal ? { idMal: Number(numericId) } : { id: Number(numericId) },
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const media = json?.data?.Media;
        if (media?.id) {
          const bestTitle =
            media.title?.english || media.title?.romaji || options?.hintTitle || `Anime #${numericId}`;
          const isMovieFormat = media.format === 'MOVIE';

          // Cross-map to TMDB ID via search so backup servers (VidRock/VidSrc/VidLink) also work!
          let mappedTmdbId = String(media.id);
          let tmdbSeasons: Array<{ id: number; season_number: number; name?: string; episode_count?: number }> = [];
          try {
            const searchRes = await ApiGateway.fetchTmdb<{
              results?: Array<{
                id: number;
                name?: string;
                title?: string;
                original_language?: string;
                genre_ids?: number[];
              }>;
            }>(isMovieFormat ? '/search/movie' : '/search/tv', {
              query: bestTitle,
              include_adult: 'false',
            });
            const match =
              searchRes?.results?.find(
                r => r.original_language === 'ja' || r.genre_ids?.includes(16)
              ) || searchRes?.results?.[0];
            if (match?.id) {
              mappedTmdbId = String(match.id);
              if (!isMovieFormat) {
                const details = await ApiGateway.getTvDetails(mappedTmdbId).catch(() => null);
                if (details && Array.isArray(details.seasons)) {
                  tmdbSeasons = details.seasons as typeof tmdbSeasons;
                }
              }
            }
          } catch {}

          if (tmdbSeasons.length === 0 && !isMovieFormat) {
            tmdbSeasons = [
              {
                id: 1,
                season_number: 1,
                name: 'Episodes',
                episode_count: media.episodes || 24,
              },
            ];
          }

          return {
            tmdbId: mappedTmdbId,
            imdbId: null,
            aniListId: media.id,
            malId: media.idMal ?? (isMal ? Number(numericId) : null),
            title: bestTitle,
            mediaType: 'anime',
            originalLanguage: media.countryOfOrigin === 'CN' ? 'zh' : 'ja',
            isTv: !isMovieFormat,
            seasons: tmdbSeasons,
            posterPath: media.coverImage?.extraLarge || media.coverImage?.large || null,
            overview: media.description,
          };
        }
      }
    } catch {
      // fall through to Jikan / TMDB title fallback below
    }

    // Fallback when AniList is rate-limited: resolve via Jikan (for MAL) or hintTitle -> TMDB
    let fallbackTitle = options?.hintTitle || '';
    let fallbackMalId = isMal ? Number(numericId) : options?.hintMalId || null;
    if (isMal && !fallbackTitle) {
      try {
        const jRes = await fetch(`https://api.jikan.moe/v4/anime/${numericId}`);
        if (jRes.ok) {
          const jData = await jRes.json();
          fallbackTitle = jData?.data?.title_english || jData?.data?.title || '';
        }
      } catch {}
    }

    if (fallbackTitle) {
      try {
        const sRes = await ApiGateway.fetchTmdb<{
          results?: Array<{ id: number; name?: string; original_language?: string; genre_ids?: number[]; poster_path?: string; overview?: string }>;
        }>('/search/tv', { query: fallbackTitle, include_adult: 'false' });
        const match = sRes?.results?.find((r) => r.original_language === 'ja' || r.genre_ids?.includes(16)) || sRes?.results?.[0];
        if (match?.id) {
          const details = await ApiGateway.getTvDetails(match.id).catch(() => null);
          return {
            tmdbId: String(match.id),
            imdbId: null,
            aniListId: isMal ? null : Number(numericId),
            malId: fallbackMalId,
            title: match.name || fallbackTitle,
            mediaType: 'anime',
            originalLanguage: 'ja',
            isTv: true,
            seasons: Array.isArray(details?.seasons) && details.seasons.length > 0
              ? (details.seasons as ResolvedUniversalMedia['seasons'])
              : [{ id: 1, season_number: 1, name: 'Episodes', episode_count: 24 }],
            posterPath: match.poster_path || null,
            overview: match.overview,
          };
        }
      } catch {}
    }
  }

  // 2. Handle TVMaze ID (e.g. from TVMaze live schedule / international shows)
  if (isTvmazePrefixed) {
    const showId = cleanId.replace(/^tvmaze-/i, '');
    try {
      const res = await fetch(`https://api.tvmaze.com/shows/${showId}`);
      if (res.ok) {
        const show = await res.json();
        const imdb = show?.externals?.imdb as string | undefined;
        const name = (show?.name || options?.hintTitle || `Show #${showId}`) as string;

        if (imdb) {
          const found = await ApiGateway.fetchTmdb<{
            tv_results?: Array<{ id: number; name?: string; original_language?: string }>;
          }>(`/find/${imdb}`, { external_source: 'imdb_id' }).catch(() => null);
          const tvMatch = found?.tv_results?.[0];
          if (tvMatch?.id) {
            const details = await ApiGateway.getTvDetails(tvMatch.id).catch(() => null);
            return {
              tmdbId: String(tvMatch.id),
              imdbId: imdb,
              aniListId: null,
              malId: null,
              title: tvMatch.name || name,
              mediaType: 'tv',
              originalLanguage: tvMatch.original_language || 'en',
              isTv: true,
              seasons: (details?.seasons as ResolvedUniversalMedia['seasons']) || [
                { id: 1, season_number: 1, name: 'Season 1', episode_count: 12 },
              ],
              posterPath: show?.image?.original || show?.image?.medium || null,
            };
          }
        }

        // Title search fallback on TMDB
        const searchRes = await ApiGateway.fetchTmdb<{
          results?: Array<{ id: number; name?: string; original_language?: string }>;
        }>('/search/tv', { query: name, include_adult: 'false' }).catch(() => null);
        const tvMatch = searchRes?.results?.[0];
        if (tvMatch?.id) {
          const details = await ApiGateway.getTvDetails(tvMatch.id).catch(() => null);
          return {
            tmdbId: String(tvMatch.id),
            imdbId: imdb || null,
            aniListId: null,
            malId: null,
            title: tvMatch.name || name,
            mediaType: 'tv',
            originalLanguage: tvMatch.original_language || 'en',
            isTv: true,
            seasons: (details?.seasons as ResolvedUniversalMedia['seasons']) || [
              { id: 1, season_number: 1, name: 'Season 1', episode_count: 12 },
            ],
            posterPath: show?.image?.original || show?.image?.medium || null,
          };
        }
      }
    } catch {}
  }

  // 3. Handle IMDb ID (tt...)
  if (isImdbId) {
    try {
      const found = await ApiGateway.fetchTmdb<{
        movie_results?: Array<{ id: number; title?: string; original_language?: string }>;
        tv_results?: Array<{ id: number; name?: string; original_language?: string }>;
      }>(`/find/${cleanId}`, { external_source: 'imdb_id' });
      const m = found?.movie_results?.[0];
      const t = found?.tv_results?.[0];
      if (t?.id) {
        const details = await ApiGateway.getTvDetails(t.id).catch(() => null);
        return {
          tmdbId: String(t.id),
          imdbId: cleanId,
          aniListId: null,
          malId: null,
          title: t.name || options?.hintTitle || cleanId,
          mediaType: 'tv',
          originalLanguage: t.original_language || 'en',
          isTv: true,
          seasons: (details?.seasons as ResolvedUniversalMedia['seasons']) || [],
          posterPath: (details?.poster_path as string) || null,
        };
      }
      if (m?.id) {
        return {
          tmdbId: String(m.id),
          imdbId: cleanId,
          aniListId: null,
          malId: null,
          title: m.title || options?.hintTitle || cleanId,
          mediaType: 'movie',
          originalLanguage: m.original_language || 'en',
          isTv: false,
          seasons: [],
          posterPath: null,
        };
      }
    } catch {}
  }

  // 4. Standard TMDB ID (handled via ApiGateway.getMediaDetails with 404 auto-heal)
  const preferredType = options?.preferredType || 'movie';
  const media = await ApiGateway.getMediaDetails(cleanId, preferredType).catch(() => null);
  if (!media?.data) return null;

  const data = media.data;
  const isTvResult = media.resolvedType === 'tv';
  const origLang = (data.original_language as string) || (preferredType === 'anime' ? 'ja' : 'en');
  const genres = (data.genres as Array<{ id: number }>) || [];
  const countries = (data.origin_country as string[]) || [];
  const isAnimation = genres.some(g => g.id === 16);
  const isAnimeContent =
    preferredType === 'anime' ||
    (isAnimation && (origLang === 'ja' || origLang === 'zh' || countries.includes('JP') || countries.includes('CN')));

  const resolvedTitle =
    (data.name as string) ||
    (data.title as string) ||
    (data.original_name as string) ||
    (data.original_title as string) ||
    options?.hintTitle ||
    `Title #${cleanId}`;

  return {
    tmdbId: String(data.id || cleanId),
    imdbId: (data.imdb_id as string) || null,
    aniListId: options?.hintAniListId || null,
    malId: options?.hintMalId || null,
    title: resolvedTitle,
    mediaType: isAnimeContent ? 'anime' : isTvResult ? 'tv' : 'movie',
    originalLanguage: origLang,
    isTv: isTvResult && !(isAnimeContent && !isTvResult),
    seasons: isTvResult ? ((data.seasons as ResolvedUniversalMedia['seasons']) || []) : [],
    posterPath: (data.poster_path as string) || null,
  };
}
