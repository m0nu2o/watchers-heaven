import process from 'node:process';
import { NextRequest, NextResponse } from 'next/server';
import { MemoryCache } from '@/lib/cache';

export interface UnifiedSearchItem {
  id: string | number;
  title: string;
  original_title?: string;
  poster_path: string | null;
  vote_average: number;
  release_date?: string;
  first_air_date?: string;
  media_type: 'movie' | 'tv';
  original_language?: string;
  origin_country?: string[];
  genre_ids?: number[];
  popularity?: number;
  source: 'tmdb' | 'anilist' | 'tvmaze';
  hrefOverride?: string;
  extraBadge?: string;
}

const searchCache = new MemoryCache(5 * 60 * 1000, 400);

async function tmdbFetch(path: string, params: Record<string, string>): Promise<any> {
  const apiKey = process.env.TMDB_API_KEY || '493425cbd908e787bf8746644c42bf66';
  const url = new URL(`https://api.tmdb.org/3${path}`);
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('include_adult', 'false');
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') url.searchParams.set(k, v);
  }

  try {
    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
    if (res.ok) return await res.json();
  } catch {
    const alt = new URL(url.toString());
    alt.hostname = 'api.themoviedb.org';
    try {
      const res = await fetch(alt.toString(), { signal: AbortSignal.timeout(4000) });
      if (res.ok) return await res.json();
    } catch {}
  }
  return { results: [], total_pages: 1, total_results: 0 };
}

function normalizeTitleKey(title: string, year?: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  return year ? `${base}:${year.slice(0, 4)}` : base;
}

function mapTmdbItem(item: any, forcedType?: 'movie' | 'tv'): UnifiedSearchItem | null {
  if (!item?.id) return null;
  const mediaType: 'movie' | 'tv' =
    forcedType || (item.media_type === 'tv' || item.first_air_date ? 'tv' : 'movie');
  const title = item.title || item.name || item.original_title || item.original_name;
  if (!title) return null;

  return {
    id: item.id,
    title,
    original_title: item.original_title || item.original_name,
    poster_path: item.poster_path || null,
    vote_average: typeof item.vote_average === 'number' ? item.vote_average : 0,
    release_date: item.release_date,
    first_air_date: item.first_air_date,
    media_type: mediaType,
    original_language: item.original_language,
    origin_country: Array.isArray(item.origin_country) ? item.origin_country : undefined,
    genre_ids: Array.isArray(item.genre_ids) ? item.genre_ids : undefined,
    popularity: typeof item.popularity === 'number' ? item.popularity : 0,
    source: 'tmdb',
  };
}

async function searchAniListDirect(q: string, page: number, typeFilter: string): Promise<UnifiedSearchItem[]> {
  if (!q || ['movie', 'tv', 'documentary'].includes(typeFilter)) return [];
  const formatFilter =
    typeFilter === 'anime-movie'
      ? ', format: MOVIE'
      : typeFilter === 'anime' || typeFilter === 'donghua'
      ? ', format_in: [TV, OVA, ONA, SPECIAL, TV_SHORT]'
      : '';
  const countryFilter = typeFilter === 'donghua' ? ', countryOfOrigin: CN' : '';

  const query = `
    query ($search: String, $page: Int) {
      Page(page: $page, perPage: 12) {
        media(type: ANIME, search: $search, sort: SEARCH_MATCH, isAdult: false${formatFilter}${countryFilter}) {
          id
          title { english romaji native }
          coverImage { extraLarge large }
          averageScore
          seasonYear
          format
          countryOfOrigin
          popularity
        }
      }
    }
  `;

  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables: { search: q, page } }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json?.data?.Page?.media || []).map((m: any) => {
      const title = m.title?.english || m.title?.romaji || m.title?.native || `Anime #${m.id}`;
      const isMovie = m.format === 'MOVIE';
      return {
        id: `al-${m.id}`,
        title,
        original_title: m.title?.romaji || m.title?.native,
        poster_path: m.coverImage?.extraLarge || m.coverImage?.large || null,
        vote_average: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 0,
        release_date: isMovie && m.seasonYear ? `${m.seasonYear}-01-01` : undefined,
        first_air_date: !isMovie && m.seasonYear ? `${m.seasonYear}-01-01` : undefined,
        media_type: isMovie ? 'movie' : 'tv',
        original_language: m.countryOfOrigin === 'CN' ? 'zh' : m.countryOfOrigin === 'KR' ? 'ko' : 'ja',
        origin_country: m.countryOfOrigin ? [m.countryOfOrigin] : ['JP'],
        genre_ids: [16],
        popularity: m.popularity || 0,
        source: 'anilist',
        extraBadge: m.countryOfOrigin === 'CN' ? 'Donghua' : m.format === 'OVA' ? 'OVA' : 'AniList',
        hrefOverride: `/watch/al-${m.id}?s=1&e=1&type=anime&title=${encodeURIComponent(title)}`,
      };
    });
  } catch {
    return [];
  }
}

async function searchTvMazeDirect(q: string, typeFilter: string): Promise<UnifiedSearchItem[]> {
  if (!q || ['movie', 'anime-movie'].includes(typeFilter) || typeFilter === 'anime') return [];
  try {
    const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const list = await res.json();
    return (Array.isArray(list) ? list : [])
      .map((entry: any) => entry?.show)
      .filter((s: any) => s?.id && s?.name)
      .slice(0, 12)
      .map((show: any) => {
        const isAnim = show.type === 'Animation';
        return {
          id: `tvmaze-${show.id}`,
          title: show.name,
          poster_path: show.image?.original || show.image?.medium || null,
          vote_average: show.rating?.average || 0,
          first_air_date: show.premiered || undefined,
          media_type: 'tv' as const,
          origin_country: show.network?.country?.code
            ? [show.network.country.code]
            : show.webChannel?.country?.code
            ? [show.webChannel.country.code]
            : undefined,
          genre_ids: isAnim ? [16] : undefined,
          popularity: show.weight || 0,
          source: 'tvmaze' as const,
          extraBadge: isAnim ? 'Animation' : 'TVMaze',
          hrefOverride: `/watch/tvmaze-${show.id}?s=1&e=1&type=tv&title=${encodeURIComponent(show.name)}`,
        };
      });
  } catch {
    return [];
  }
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = (sp.get('q') || '').trim();
  const type = (sp.get('type') || 'all').trim();
  const country = (sp.get('country') || '').trim().toUpperCase();
  const language = (sp.get('language') || '').trim().toLowerCase();
  const genre = (sp.get('genre') || 'all').trim();
  const year = (sp.get('year') || '').trim();
  const sort = (sp.get('sort') || (q ? 'relevance' : 'popularity.desc')).trim();
  const page = Math.max(1, Math.min(500, Number(sp.get('page') || '1') || 1));

  const cacheKey = `${q}|${type}|${country}|${language}|${genre}|${year}|${sort}|p${page}`;
  const cachedRaw = searchCache.get(cacheKey);
  if (cachedRaw) {
    try {
      return NextResponse.json(JSON.parse(cachedRaw), {
        headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
      });
    } catch {}
  }

  let rawItems: UnifiedSearchItem[] = [];
  let totalPages = 1;
  let totalResults = 0;

  if (q) {
    // ── GLOBAL MULTI-SOURCE SEARCH (TMDB Movie + TV + Person Filmography + AniList + TVMaze) ──
    const tmdbSearchParams: Record<string, string> = {
      query: q,
      page: String(page),
    };
    if (year && /^\d{4}$/.test(year)) {
      tmdbSearchParams.year = year;
      tmdbSearchParams.first_air_date_year = year;
    }

    const [movieRes, tvRes, personRes, aniListItems, tvMazeItems] = await Promise.all([
      type === 'tv' || type === 'anime' || type === 'donghua'
        ? Promise.resolve({ results: [], total_pages: 1, total_results: 0 })
        : tmdbFetch('/search/movie', tmdbSearchParams),
      type === 'movie' || type === 'anime-movie'
        ? Promise.resolve({ results: [], total_pages: 1, total_results: 0 })
        : tmdbFetch('/search/tv', tmdbSearchParams),
      page === 1 ? tmdbFetch('/search/person', { query: q, page: '1' }) : Promise.resolve({ results: [] }),
      searchAniListDirect(q, page, type),
      page === 1 ? searchTvMazeDirect(q, type) : Promise.resolve([]),
    ]);

    totalPages = Math.min(500, Math.max(movieRes.total_pages || 1, tvRes.total_pages || 1, aniListItems.length > 0 ? page + 1 : 1));
    totalResults = (movieRes.total_results || 0) + (tvRes.total_results || 0);

    for (const m of movieRes.results || []) {
      const mapped = mapTmdbItem(m, 'movie');
      if (mapped) rawItems.push(mapped);
    }
    for (const t of tvRes.results || []) {
      const mapped = mapTmdbItem(t, 'tv');
      if (mapped) rawItems.push(mapped);
    }

    // Include top matched actor/director filmography credits on page 1!
    const topPerson = (personRes.results || [])[0];
    if (topPerson?.id) {
      const credits = await tmdbFetch(`/person/${topPerson.id}/combined_credits`, {});
      const combined = [...(credits.cast || []), ...(credits.crew || []).filter((c: any) => c.job === 'Director')];
      for (const c of combined.slice(0, 24)) {
        const mapped = mapTmdbItem(c);
        if (mapped) {
          mapped.extraBadge = topPerson.name;
          rawItems.push(mapped);
        }
      }
    }

    rawItems.push(...aniListItems, ...tvMazeItems);
  } else {
    // ── FILTERED WORLDWIDE CATALOG DISCOVERY (TMDB Discover Movie + TV) ──
    const baseDiscover: Record<string, string> = {
      page: String(page),
      sort_by: sort === 'relevance' ? 'popularity.desc' : sort,
    };
    if (country) baseDiscover.with_origin_country = country;
    if (language) baseDiscover.with_original_language = language;
    if (genre !== 'all') baseDiscover.with_genres = genre;

    const movieParams = { ...baseDiscover };
    const tvParams = { ...baseDiscover };

    if (year && /^\d{4}$/.test(year)) {
      movieParams.primary_release_year = year;
      tvParams.first_air_date_year = year;
    } else if (year && /^\d{4}s$/.test(year)) {
      const decStart = Number(year.slice(0, 4));
      movieParams['primary_release_date.gte'] = `${decStart}-01-01`;
      movieParams['primary_release_date.lte'] = `${decStart + 9}-12-31`;
      tvParams['first_air_date.gte'] = `${decStart}-01-01`;
      tvParams['first_air_date.lte'] = `${decStart + 9}-12-31`;
    }

    // Apply content type constraints
    let fetchMovie = true;
    let fetchTv = true;

    if (type === 'movie') {
      fetchTv = false;
    } else if (type === 'tv') {
      fetchMovie = false;
    } else if (type === 'anime') {
      fetchMovie = false;
      tvParams.with_genres = genre !== 'all' ? `16,${genre}` : '16';
      tvParams.with_original_language = 'ja';
    } else if (type === 'anime-movie') {
      fetchTv = false;
      movieParams.with_genres = genre !== 'all' ? `16,${genre}` : '16';
      movieParams.with_original_language = 'ja';
    } else if (type === 'donghua') {
      fetchMovie = false;
      tvParams.with_genres = genre !== 'all' ? `16,${genre}` : '16';
      tvParams.with_original_language = 'zh';
    } else if (type === 'korean-animation') {
      tvParams.with_genres = genre !== 'all' ? `16,${genre}` : '16';
      tvParams.with_original_language = 'ko';
      movieParams.with_genres = genre !== 'all' ? `16,${genre}` : '16';
      movieParams.with_original_language = 'ko';
    } else if (type === 'cartoon') {
      movieParams.with_genres = genre !== 'all' ? `16,${genre}` : '16';
      tvParams.with_genres = genre !== 'all' ? `16,${genre}` : '16';
      if (!language) {
        movieParams.without_original_language = 'ja';
        tvParams.without_original_language = 'ja';
      }
    } else if (type === 'documentary') {
      movieParams.with_genres = '99';
      tvParams.with_genres = '99';
    }

    const [movieRes, tvRes] = await Promise.all([
      fetchMovie ? tmdbFetch('/discover/movie', movieParams) : Promise.resolve({ results: [], total_pages: 1, total_results: 0 }),
      fetchTv ? tmdbFetch('/discover/tv', tvParams) : Promise.resolve({ results: [], total_pages: 1, total_results: 0 }),
    ]);

    totalPages = Math.min(500, Math.max(movieRes.total_pages || 1, tvRes.total_pages || 1));
    totalResults = (movieRes.total_results || 0) + (tvRes.total_results || 0);

    for (const m of movieRes.results || []) {
      const mapped = mapTmdbItem(m, 'movie');
      if (mapped) rawItems.push(mapped);
    }
    for (const t of tvRes.results || []) {
      const mapped = mapTmdbItem(t, 'tv');
      if (mapped) rawItems.push(mapped);
    }
  }

  // ── Apply Post-Merge Filters (when in search mode, so country/language/genre/year/type all filter accurately) ──
  if (q) {
    rawItems = rawItems.filter((item) => {
      if (type === 'movie' && item.media_type !== 'movie') return false;
      if (type === 'tv' && item.media_type !== 'tv') return false;
      if (type === 'anime' && !(item.genre_ids?.includes(16) && item.original_language === 'ja' && item.media_type === 'tv')) {
        if (item.source !== 'anilist') return false;
      }
      if (type === 'anime-movie' && !(item.genre_ids?.includes(16) && item.original_language === 'ja' && item.media_type === 'movie')) {
        return false;
      }
      if (type === 'donghua' && !(item.genre_ids?.includes(16) && item.original_language === 'zh')) return false;
      if (type === 'korean-animation' && !(item.genre_ids?.includes(16) && item.original_language === 'ko')) return false;
      if (type === 'cartoon' && !(item.genre_ids?.includes(16) && item.original_language !== 'ja')) return false;
      if (type === 'documentary' && !item.genre_ids?.includes(99)) return false;

      if (language && item.original_language && item.original_language.toLowerCase() !== language) return false;
      if (country && item.origin_country?.length && !item.origin_country.includes(country)) return false;
      if (genre !== 'all' && item.genre_ids?.length && !item.genre_ids.includes(Number(genre))) return false;
      if (year && /^\d{4}$/.test(year)) {
        const itemYear = (item.release_date || item.first_air_date || '').slice(0, 4);
        if (itemYear && itemYear !== year) return false;
      }
      return true;
    });
  }

  // ── Cross-API Deduplication (prefer TMDB > AniList > TVMaze, preserve exact IDs) ──
  const dedupedMap = new Map<string, UnifiedSearchItem>();
  for (const item of rawItems) {
    const itemYear = (item.release_date || item.first_air_date || '').slice(0, 4);
    const idKey = `${item.source}:${item.media_type}:${item.id}`;
    const titleKey = `${item.media_type}:${normalizeTitleKey(item.title, itemYear)}`;

    if (dedupedMap.has(idKey)) continue;
    // If TMDB already has this exact title+year+format, skip external duplicate
    const existingByTitle = Array.from(dedupedMap.values()).find(
      (ex) => `${ex.media_type}:${normalizeTitleKey(ex.title, (ex.release_date || ex.first_air_date || '').slice(0, 4))}` === titleKey
    );
    if (existingByTitle && existingByTitle.source === 'tmdb' && item.source !== 'tmdb') {
      continue;
    }
    dedupedMap.set(idKey, item);
  }

  const results = Array.from(dedupedMap.values()).sort((a, b) => {
    // Keep items with posters prioritized slightly, then sort by chosen order
    const aHasPoster = a.poster_path ? 1 : 0;
    const bHasPoster = b.poster_path ? 1 : 0;
    if (aHasPoster !== bHasPoster) return bHasPoster - aHasPoster;
    if (sort === 'vote_average.desc') return (b.vote_average || 0) - (a.vote_average || 0);
    if (sort === 'release_date.desc') {
      const da = a.release_date || a.first_air_date || '';
      const db = b.release_date || b.first_air_date || '';
      return db.localeCompare(da);
    }
    return (b.popularity || 0) - (a.popularity || 0);
  });

  const payload = {
    results,
    page,
    totalPages,
    totalResults: Math.max(totalResults, results.length),
  };

  searchCache.set(cacheKey, JSON.stringify(payload));
  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  });
}
