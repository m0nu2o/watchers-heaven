import { NextRequest, NextResponse } from 'next/server';
import { MemoryCache } from '@/lib/cache';
import { NovaProvider } from '@/lib/providers/nova';
import { resolveStreamingSources } from '@/lib/anime/streamResolver';

const probeCache = new MemoryCache(10 * 60 * 1000, 500);
const novaProvider = new NovaProvider();

async function checkEmbedUrl(url: string, timeoutMs = 1900): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return false;
    const text = (await res.text()).slice(0, 6000);
    if (
      /we couldn'?t find this content|media not found|video not found|content not found|no streams found|this video is unavailable/i.test(
        text
      )
    ) {
      return false;
    }
    return text.length > 150;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const tmdbId = (sp.get('tmdbId') || '').trim();
  const imdbId = (sp.get('imdbId') || '').trim();
  const malId = Number(sp.get('malId') || '0') || 0;
  const mediaType = (sp.get('mediaType') || 'movie') as 'movie' | 'tv' | 'anime';
  const season = Number(sp.get('s') || '1') || 1;
  const episode = Number(sp.get('e') || '1') || 1;
  const title = (sp.get('title') || '').trim();

  if (!tmdbId) {
    return NextResponse.json({ available: [] }, { status: 400 });
  }

  const isTv = mediaType === 'tv' || mediaType === 'anime';
  const cacheKey = `${mediaType}:${tmdbId}:s${season}:e${episode}:m${malId}`;
  const cached = probeCache.get(cacheKey);
  if (cached) {
    try {
      return NextResponse.json(JSON.parse(cached), {
        headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
      });
    } catch {}
  }

  const checks: Array<{ id: string; run: () => Promise<boolean> }> = [];

  if (mediaType === 'anime') {
    checks.push({
      id: 'nextgen-anime',
      run: async () => {
        try {
          const res = await Promise.race([
            resolveStreamingSources({
              tmdbId,
              episode,
              isDub: false,
              title: title || null,
            }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200)),
          ]);
          return Boolean(res && res.success && res.primaryUrl);
        } catch {
          return false;
        }
      },
    });
    checks.push({
      id: 'vidlink-anime',
      run: () =>
        checkEmbedUrl(
          malId > 0
            ? `https://vidlink.pro/anime/${malId}/${episode}/sub?fallback=true`
            : `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}`
        ),
    });
    checks.push({
      id: 'vidsrc-pm-anime',
      run: () => checkEmbedUrl(`https://vidsrc.pm/embed/tv/${tmdbId}/${season}/${episode}`),
    });
    checks.push({
      id: 'vidsrc-su-anime',
      run: () => checkEmbedUrl(`https://vidsrc.su/embed/tv/${tmdbId}/${season}/${episode}`),
    });
    checks.push({
      id: 'nova-anime',
      run: async () => {
        try {
          const res = await Promise.race([
            novaProvider.resolve({
              type: 'anime',
              id: tmdbId,
              imdbId: imdbId || undefined,
              season,
              episode,
              title,
              isAnime: true,
            }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
          ]);
          return Boolean(res && res.status === 'ok' && res.playback.kind === 'native');
        } catch {
          return false;
        }
      },
    });
  } else {
    checks.push({
      id: 'nova',
      run: async () => {
        try {
          const res = await Promise.race([
            novaProvider.resolve({
              type: isTv ? 'tv' : 'movie',
              id: tmdbId,
              imdbId: imdbId || undefined,
              season: isTv ? season : undefined,
              episode: isTv ? episode : undefined,
              title,
            }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
          ]);
          return Boolean(res && res.status === 'ok' && res.playback.kind === 'native');
        } catch {
          return false;
        }
      },
    });
    checks.push({
      id: 'vidsrc-pm',
      run: () =>
        checkEmbedUrl(
          isTv
            ? `https://vidsrc.pm/embed/tv/${tmdbId}/${season}/${episode}`
            : `https://vidsrc.pm/embed/movie/${tmdbId}`
        ),
    });
    checks.push({
      id: 'vidlink',
      run: () =>
        checkEmbedUrl(
          isTv
            ? `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}`
            : `https://vidlink.pro/movie/${tmdbId}`
        ),
    });
    checks.push({
      id: 'vidzee',
      run: () =>
        checkEmbedUrl(
          isTv
            ? `https://player.vidzee.wtf/embed/tv/${tmdbId}/${season}/${episode}`
            : `https://player.vidzee.wtf/embed/movie/${tmdbId}`
        ),
    });
    checks.push({
      id: 'vidsrc-su',
      run: () =>
        checkEmbedUrl(
          isTv
            ? `https://vidsrc.su/embed/tv/${tmdbId}/${season}/${episode}`
            : `https://vidsrc.su/embed/movie/${tmdbId}`
        ),
    });
    checks.push({
      id: '2embed',
      run: () =>
        checkEmbedUrl(
          isTv
            ? `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`
            : `https://www.2embed.cc/embed/${tmdbId}`
        ),
    });
  }

  const settled = await Promise.all(
    checks.map(async (c) => ({ id: c.id, ok: await c.run().catch(() => false) }))
  );

  const available = settled.filter((s) => s.ok).map((s) => s.id);
  const payload = { available, checkedAt: Date.now() };
  probeCache.set(cacheKey, JSON.stringify(payload));

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  });
}
