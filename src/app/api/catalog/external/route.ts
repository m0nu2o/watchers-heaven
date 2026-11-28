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
}

const catalogCache = new MemoryCache(15 * 60 * 1000, 100);

async function fetchAniListCatalog(kind: string): Promise<ExternalCatalogItem[]> {
  const sort = kind === 'top' ? 'SCORE_DESC' : kind === 'upcoming' ? 'POPULARITY_DESC' : 'TRENDING_DESC';
  const statusFilter = kind === 'upcoming' ? ', status: NOT_YET_RELEASED' : '';
  const query = `
    query {
      Page(page: 1, perPage: 20) {
        media(type: ANIME, sort: ${sort}, isAdult: false${statusFilter}) {
          id
          idMal
          title { english romaji }
          coverImage { large extraLarge }
          averageScore
          seasonYear
          format
        }
      }
    }
  `;

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const list = json?.data?.Page?.media || [];

  return list.map((m: any) => {
    const title = m.title?.english || m.title?.romaji || `Anime #${m.id}`;
    const isMovie = m.format === 'MOVIE';
    return {
      id: `al-${m.id}`,
      title,
      poster_path: m.coverImage?.extraLarge || m.coverImage?.large || '',
      vote_average: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 0,
      year: m.seasonYear ? String(m.seasonYear) : '',
      type: isMovie ? 'movie' : 'anime',
      source: 'anilist',
      extraBadge: 'AniList',
      hrefOverride: `/watch/al-${m.id}?s=1&e=1&type=anime&title=${encodeURIComponent(title)}`,
    };
  });
}

async function fetchJikanCatalog(filter: string): Promise<ExternalCatalogItem[]> {
  const url =
    filter === 'movie'
      ? 'https://api.jikan.moe/v4/top/anime?type=movie&limit=20&sfw=true'
      : 'https://api.jikan.moe/v4/top/anime?filter=airing&limit=20&sfw=true';

  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return [];
  const json = await res.json();
  const list = json?.data || [];

  return list.map((m: any) => {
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
      extraBadge: 'MAL',
      hrefOverride: `/watch/mal-${m.mal_id}?s=1&e=1&type=anime&title=${encodeURIComponent(title)}`,
    };
  });
}

async function fetchTvMazeCatalog(mode: string): Promise<ExternalCatalogItem[]> {
  if (mode === 'schedule') {
    const res = await fetch('https://api.tvmaze.com/schedule/web', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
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
      if (items.length >= 20) break;
    }
    return items;
  }

  const res = await fetch('https://api.tvmaze.com/shows?page=0', {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return [];
  const list = await res.json();
  return (Array.isArray(list) ? list : [])
    .filter((s: any) => s?.image?.medium && (s?.rating?.average || 0) >= 7.5)
    .sort((a: any, b: any) => (b.weight || 0) - (a.weight || 0))
    .slice(0, 20)
    .map((show: any) => ({
      id: `tvmaze-${show.id}`,
      title: show.name || `Show #${show.id}`,
      poster_path: show.image?.original || show.image?.medium || '',
      vote_average: show.rating?.average || 0,
      year: (show.premiered || '').slice(0, 4),
      type: 'tv',
      source: 'tvmaze',
      extraBadge: 'TVMaze',
      hrefOverride: `/watch/tvmaze-${show.id}?s=1&e=1&type=tv&title=${encodeURIComponent(show.name || '')}`,
    }));
}

export async function GET(request: NextRequest) {
  const source = request.nextUrl.searchParams.get('source') || 'anilist';
  const kind = request.nextUrl.searchParams.get('kind') || 'trending';
  const cacheKey = `${source}:${kind}`;

  const cachedRaw = catalogCache.get(cacheKey);
  if (cachedRaw) {
    try {
      const cached = JSON.parse(cachedRaw) as ExternalCatalogItem[];
      return NextResponse.json({ results: cached, cached: true }, {
        headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=1800' },
      });
    } catch {}
  }

  try {
    let results: ExternalCatalogItem[] = [];
    if (source === 'anilist') {
      results = await fetchAniListCatalog(kind);
    } else if (source === 'jikan' || source === 'mal') {
      results = await fetchJikanCatalog(kind);
    } else if (source === 'tvmaze') {
      results = await fetchTvMazeCatalog(kind);
    }

    if (results.length > 0) {
      catalogCache.set(cacheKey, JSON.stringify(results));
    }

    return NextResponse.json({ results, cached: false }, {
      headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=1800' },
    });
  } catch {
    return NextResponse.json({ results: [] }, { status: 200 });
  }
}
