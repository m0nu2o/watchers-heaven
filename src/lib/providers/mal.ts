import { MemoryCache } from '@/lib/cache';

const malIdCache = new MemoryCache(24 * 60 * 60 * 1000, 500);

/**
 * Resolve MyAnimeList (MAL) ID for an anime via AniList GraphQL (cached 24h).
 */
export async function getMalIdForAnime(
  params: string | { aniListId?: number | null; title?: string | null }
): Promise<number | null> {
  const aniListId = typeof params === 'string' ? null : params.aniListId;
  const title = typeof params === 'string' ? params : params.title;
  const cacheKey = aniListId ? `al:${aniListId}` : title ? `title:${title.toLowerCase().trim()}` : '';
  if (!cacheKey) return null;

  const cached = malIdCache.get(cacheKey);
  if (cached !== null) {
    const num = Number(cached);
    return Number.isFinite(num) && num > 0 ? num : null;
  }

  try {
    const query = aniListId
      ? `query ($id: Int) { Media(id: $id, type: ANIME) { idMal } }`
      : `query ($search: String) { Media(search: $search, type: ANIME, sort: POPULARITY_DESC) { idMal } }`;

    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query,
        variables: aniListId ? { id: aniListId } : { search: title },
      }),
      signal: AbortSignal.timeout(3500),
    });

    if (!res.ok) return null;
    const json = await res.json();
    const idMal = Number(json?.data?.Media?.idMal || 0);
    if (idMal > 0) {
      malIdCache.set(cacheKey, String(idMal));
      return idMal;
    }
  } catch {}

  return null;
}
