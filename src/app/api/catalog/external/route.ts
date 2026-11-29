import { NextRequest, NextResponse } from 'next/server';
import { MemoryCache } from '@/lib/cache';

export interface ExternalCatalogItem {
  id: string;
  title: string;
  poster_path: string;
  vote_average: number;
  year: string;
  type: 'movie' | 'tv' | 'anime';
  source: 'anilist' | 'mal' | 'tvmaze';
  hrefOverride: string;
  extraBadge?: string;
  country?: string;
}

interface ExternalCatalogResponse {
  results: ExternalCatalogItem[];
  page: number;
  hasNextPage: boolean;
  totalPages: number;
}

const catalogCache = new MemoryCache(10 * 60 * 1000, 300);

async function fetchAniListCatalog(opts: {
  kind: string;
  page: number;
  q?: string;
  format?: string;
  country?: string;
  year?: string;
  genre?: string;
}): Promise<ExternalCatalogResponse> {
  const { kind, page, q, format, country, year, genre } = opts;
  const sort = q
    ? 'SEARCH_MATCH'
    : kind === 'top'
    ? 'SCORE_DESC'
    : kind === 'upcoming'
    ? 'POPULARITY_DESC'
    : kind === 'popular'
    ? 'POPULARITY_DESC'
    : 'TRENDING_DESC';

  const args: string[] = [`type: ANIME`, `sort: ${sort}`, `isAdult: false`];
  const varDefs: string[] = ['$page: Int'];
  const variables: Record<string, unknown> = { page };

  if (q) {
    varDefs.push('$search: String');
    args.push('search: $search');
    variables.search = q;
  }
  if (kind === 'upcoming' && !q) {
    args.push('status: NOT_YET_RELEASED');
  }
  if (format && ['TV', 'MOVIE', 'OVA', 'ONA', 'SPECIAL', 'TV_SHORT'].includes(format.toUpperCase())) {
    varDefs.push('$format: MediaFormat');
    args.push('format: $format');
    variables.format = format.toUpperCase();
  }
  if (country && ['JP', 'CN', 'KR', 'TW'].includes(country.toUpperCase())) {
    varDefs.push('$country: CountryCode');
    args.push('countryOfOrigin: $country');
    variables.country = country.toUpperCase();
  }
  if (year && /^\d{4}$/.test(year)) {
    varDefs.push('$year: Int');
    args.push('seasonYear: $year');
    variables.year = Number(year);
  }
  if (genre && genre !== 'all') {
    varDefs.push('$genre: String');
    args.push('genre: $genre');
    variables.genre = genre;
  }

  const query = `
    query (${varDefs.join(', ')}) {
      Page(page: $page, perPage: 24) {
        pageInfo {
          hasNextPage
          lastPage
        }
        media(${args.join(', ')}) {
          id
          idMal
          title { english romaji }
          coverImage { large extraLarge }
          averageScore
          seasonYear
          format
          countryOfOrigin
        }
      }
    }
  `;

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) return { results: [], page, hasNextPage: false, totalPages: 1 };
  const json = await res.json();
  const pageData = json?.data?.Page;
  const list = pageData?.media || [];

  const results: ExternalCatalogItem[] = list.map((m: any) => {
    const title = m.title?.english || m.title?.romaji || `Anime #${m.id}`;
    const isMovie = m.format === 'MOVIE';
    const badge = m.countryOfOrigin === 'CN' ? 'Donghua' : m.format === 'OVA' ? 'OVA' : isMovie ? 'Anime Film' : 'AniList';
    return {
      id: `al-${m.id}`,
      title,
      poster_path: m.coverImage?.extraLarge || m.coverImage?.large || '',
      vote_average: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 0,
      year: m.seasonYear ? String(m.seasonYear) : '',
      type: isMovie ? 'movie' : 'anime',
      source: 'anilist',
      extraBadge: badge,
      country: m.countryOfOrigin || undefined,
      hrefOverride: `/watch/al-${m.id}?s=1&e=1&type=anime&title=${encodeURIComponent(title)}`,
    };
  });

  return {
    results,
    page,
    hasNextPage: Boolean(pageData?.pageInfo?.hasNextPage),
    totalPages: Math.min(pageData?.pageInfo?.lastPage || 1, 200),
  };
}

async function fetchJikanCatalog(opts: {
  kind: string;
  page: number;
  q?: string;
  format?: string;
}): Promise<ExternalCatalogResponse> {
  const { kind, page, q, format } = opts;
  const params = new URLSearchParams({
    page: String(page),
    limit: '24',
    sfw: 'true',
  });

  let url: string;
  if (q) {
    params.set('q', q);
    if (format && ['tv', 'movie', 'ova', 'special', 'ona'].includes(format.toLowerCase())) {
      params.set('type', format.toLowerCase());
    }
    url = `https://api.jikan.moe/v4/anime?${params.toString()}`;
  } else {
    if (format && ['tv', 'movie', 'ova', 'special', 'ona'].includes(format.toLowerCase())) {
      params.set('type', format.toLowerCase());
    } else if (kind === 'movie') {
      params.set('type', 'movie');
    } else if (kind === 'airing') {
      params.set('filter', 'airing');
    }
    url = `https://api.jikan.moe/v4/top/anime?${params.toString()}`;
  }

  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) return { results: [], page, hasNextPage: false, totalPages: 1 };
  const json = await res.json();
  const list = json?.data || [];

  const results: ExternalCatalogItem[] = list.map((m: any) => {
    const title = m.title_english || m.title || `MAL #${m.mal_id}`;
    const isMovie = m.type === 'Movie';
    return {
      id: `mal-${m.mal_id}`,
      title,
      poster_path: m.images?.jpg?.large_image_url || m.images?.jpg?.image_url || '',
      vote_average: typeof m.score === 'number' ? m.score : 0,
      year: m.year ? String(m.year) : m.aired?.prop?.from?.year ? String(m.aired.prop.from.year) : '',
      type: isMovie ? 'movie' : 'anime',
      source: 'mal',
      extraBadge: m.type && m.type !== 'TV' ? `MAL ${m.type}` : 'MAL',
      hrefOverride: `/watch/mal-${m.mal_id}?s=1&e=1&type=anime&title=${encodeURIComponent(title)}`,
    };
  });

  return {
    results,
    page,
    hasNextPage: Boolean(json?.pagination?.has_next_page),
    totalPages: Math.min(json?.pagination?.last_visible_page || 1, 200),
  };
}

async function fetchTvMazeCatalog(opts: {
  kind: string;
  page: number;
  q?: string;
}): Promise<ExternalCatalogResponse> {
  const { kind, page, q } = opts;

  if (q) {
    const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { results: [], page: 1, hasNextPage: false, totalPages: 1 };
    const list = await res.json();
    const results: ExternalCatalogItem[] = (Array.isArray(list) ? list : [])
      .map((entry: any) => entry?.show)
      .filter((s: any) => s?.id && s?.name)
      .slice(0, 24)
      .map((show: any) => ({
        id: `tvmaze-${show.id}`,
        title: show.name,
        poster_path: show.image?.original || show.image?.medium || '',
        vote_average: show.rating?.average || 0,
        year: (show.premiered || '').slice(0, 4),
        type: 'tv' as const,
        source: 'tvmaze' as const,
        extraBadge: show.type === 'Animation' ? 'Animation' : 'TVMaze',
        country: show.network?.country?.code || show.webChannel?.country?.code || undefined,
        hrefOverride: `/watch/tvmaze-${show.id}?s=1&e=1&type=tv&title=${encodeURIComponent(show.name)}`,
      }));
    return { results, page: 1, hasNextPage: false, totalPages: 1 };
  }

  if (kind === 'schedule') {
    const res = await fetch('https://api.tvmaze.com/schedule/web', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { results: [], page: 1, hasNextPage: false, totalPages: 1 };
    const list = await res.json();
    const seen = new Set<number>();
    const items: ExternalCatalogItem[] = [];
    for (const ep of Array.isArray(list) ? list : []) {
      const show = ep?._embedded?.show || ep?.show;
      if (!show?.id || seen.has(show.id)) continue;
      const img = show.image?.original || show.image?.medium;
      if (!img) continue;
      seen.add(show.id);
      items.push({
        id: `tvmaze-${show.id}`,
        title: show.name || `Show #${show.id}`,
        poster_path: img,
        vote_average: show.rating?.average || 0,
        year: (show.premiered || '').slice(0, 4),
        type: 'tv',
        source: 'tvmaze',
        extraBadge: 'TVMaze',
        hrefOverride: `/watch/tvmaze-${show.id}?s=${ep.season || 1}&e=${ep.number || 1}&type=tv&title=${encodeURIComponent(show.name || '')}`,
      });
      if (items.length >= 24) break;
    }
    return { results: items, page: 1, hasNextPage: false, totalPages: 1 };
  }

  // Paginated TVMaze global shows index (250 shows per TVMaze page -> slice 24 per UI page)
  const tvMazePage = Math.floor((page - 1) / 10);
  const sliceStart = ((page - 1) % 10) * 24;
  const res = await fetch(`https://api.tvmaze.com/shows?page=${tvMazePage}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) return { results: [], page, hasNextPage: false, totalPages: 1 };
  const list = await res.json();
  const valid = (Array.isArray(list) ? list : []).filter((s: any) => s?.image?.medium);
  const sliced = valid.slice(sliceStart, sliceStart + 24);
  const results: ExternalCatalogItem[] = sliced.map((show: any) => ({
    id: `tvmaze-${show.id}`,
    title: show.name || `Show #${show.id}`,
    poster_path: show.image?.original || show.image?.medium || '',
    vote_average: show.rating?.average || 0,
    year: (show.premiered || '').slice(0, 4),
    type: 'tv',
    source: 'tvmaze',
    extraBadge: show.type === 'Animation' ? 'Animation' : 'TVMaze',
    country: show.network?.country?.code || show.webChannel?.country?.code || undefined,
    hrefOverride: `/watch/tvmaze-${show.id}?s=1&e=1&type=tv&title=${encodeURIComponent(show.name || '')}`,
  }));

  return {
    results,
    page,
    hasNextPage: results.length > 0,
    totalPages: 250,
  };
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const source = sp.get('source') || 'anilist';
  const kind = sp.get('kind') || 'trending';
  const page = Math.max(1, Number(sp.get('page') || '1') || 1);
  const q = (sp.get('q') || '').trim();
  const format = (sp.get('format') || '').trim();
  const country = (sp.get('country') || '').trim();
  const year = (sp.get('year') || '').trim();
  const genre = (sp.get('genre') || '').trim();

  const cacheKey = `${source}:${kind}:p${page}:q=${q}:f=${format}:c=${country}:y=${year}:g=${genre}`;

  const cachedRaw = catalogCache.get(cacheKey);
  if (cachedRaw) {
    try {
      const cached = JSON.parse(cachedRaw) as ExternalCatalogResponse;
      return NextResponse.json({ ...cached, cached: true }, {
        headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200' },
      });
    } catch {}
  }

  try {
    let payload: ExternalCatalogResponse = { results: [], page, hasNextPage: false, totalPages: 1 };
    if (source === 'anilist') {
      payload = await fetchAniListCatalog({ kind, page, q, format, country, year, genre });
      if (payload.results.length === 0) {
        payload = await fetchJikanCatalog({ kind, page, q, format });
      }
    } else if (source === 'jikan' || source === 'mal') {
      payload = await fetchJikanCatalog({ kind, page, q, format });
    } else if (source === 'tvmaze') {
      payload = await fetchTvMazeCatalog({ kind, page, q });
    }

    if (payload.results.length > 0) {
      catalogCache.set(cacheKey, JSON.stringify(payload));
    }

    return NextResponse.json({ ...payload, cached: false }, {
      headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200' },
    });
  } catch {
    return NextResponse.json({ results: [], page, hasNextPage: false, totalPages: 1 }, { status: 200 });
  }
}
