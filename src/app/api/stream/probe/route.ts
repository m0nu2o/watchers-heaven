import { NextRequest, NextResponse } from 'next/server';
import { MemoryCache } from '@/lib/cache';
import { NovaProvider } from '@/lib/providers/nova';
import { resolveStreamingSources } from '@/lib/anime/streamResolver';

const probeCache = new MemoryCache(10 * 60 * 1000, 500);
const novaProvider = new NovaProvider();

async function checkVidRock(tmdbId: string, isTv: boolean, season = 1, episode = 1): Promise<boolean> {
  try {
    const url = isTv
      ? `https://vidrock.net/api/tv/${tmdbId}/${season}/${episode}`
      : `https://vidrock.net/api/movie/${tmdbId}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return false;
    const json = await res.json();
    return Boolean(
      json &&
        typeof json === 'object' &&
        Object.values(json).some(
          (s: any) =>
            s &&
            typeof s.url === 'string' &&
            s.url.trim().length > 0 &&
            !s.url.includes('vz-61b02ce5') &&
            !s.url.includes('73baff63')
        )
    );
  } catch {
    return false;
  }
}

async function checkVidZee(tmdbId: string, isTv: boolean, season = 1, episode = 1): Promise<boolean> {
  try {
    const url = isTv
      ? `https://core.vidzee.wtf/streams/tv/${tmdbId}/${season}/${episode}?s=peak&e=1`
      : `https://core.vidzee.wtf/streams/movie/${tmdbId}?s=peak&e=1`;
    const res = await fetch(url, {
      headers: {
        Origin: 'https://player.vidzee.wtf',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as { c?: string };
    return Boolean(json && typeof json.c === 'string' && json.c.length > 0);
  } catch {
    return false;
  }
}

async function checkNova(imdbId: string, isTv: boolean, season = 1, episode = 1): Promise<'ok' | 'not_found' | 'blocked'> {
  if (!imdbId || !imdbId.startsWith('tt')) return 'not_found';
  try {
    const url = isTv
      ? `https://wetki450sit.com/play/${encodeURIComponent(imdbId)}?season=${season}&episode=${episode}`
      : `https://wetki450sit.com/play/${encodeURIComponent(imdbId)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(1800),
    });
    const text = (await res.text()).slice(0, 2000);
    if (/video not found/i.test(text)) return 'not_found';
    if (res.ok && text.includes('HDVBPlayer')) return 'ok';
    return 'blocked';
  } catch {
    return 'blocked';
  }
}

async function checkVidSrcPm(tmdbId: string, isTv: boolean, season = 1, episode = 1): Promise<boolean> {
  try {
    const url = isTv
      ? `https://vidprime.top/tv/${tmdbId}/${season}/${episode}`
      : `https://vidprime.top/movie/${tmdbId}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return false;
    const text = (await res.text()).slice(0, 4000);
    return text.includes('vidstack') || text.includes('VidPrime');
  } catch {
    return false;
  }
}

async function checkEmbedUrl(url: string, timeoutMs = 1800): Promise<boolean> {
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
  const cacheKey = `v6:${mediaType}:${tmdbId}:s${season}:e${episode}:m${malId}:i${imdbId}`;
  const cached = probeCache.get(cacheKey);
  if (cached) {
    try {
      return NextResponse.json(JSON.parse(cached), {
        headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
      });
    } catch {}
  }

  const available: string[] = [];

  if (mediaType === 'anime') {
    const [nextgenOk, vidrockOk, vidzeeOk, vidsrcPmOk, novaStatus] = await Promise.all([
      resolveStreamingSources({ tmdbId, episode, isDub: false, title: title || null })
        .then((res) => Boolean(res && res.success && res.primaryUrl))
        .catch(() => false),
      checkVidRock(tmdbId, true, season, episode),
      checkVidZee(tmdbId, true, season, episode),
      checkVidSrcPm(tmdbId, true, season, episode),
      checkNova(imdbId, true, season, episode),
    ]);

    const anyAvailable = nextgenOk || vidrockOk || vidzeeOk || vidsrcPmOk || novaStatus === 'ok';
    if (anyAvailable) {
      if (nextgenOk) available.push('nextgen-anime');
      available.push('vidlink-anime');
      if (vidrockOk || vidzeeOk || nextgenOk) available.push('vidrock-anime');
      available.push('vidsrc-su-anime');
      if (novaStatus === 'ok' || (novaStatus === 'blocked' && imdbId.startsWith('tt'))) available.push('nova-anime');
      if (vidsrcPmOk) available.push('vidsrc-pm-anime');
    }
  } else {
    // ─── Movies & TV Series: True Per-Server Parallel Probe ───
    const [vidrockOk, vidzeeOk, novaStatus] = await Promise.all([
      checkVidRock(tmdbId, isTv, season, episode),
      checkVidZee(tmdbId, isTv, season, episode),
      checkNova(imdbId, isTv, season, episode),
    ]);

    const anyScraperOk = vidrockOk || vidzeeOk || novaStatus === 'ok';

    if (anyScraperOk) {
      available.push('vidrock');
      available.push('vidlink');
      if (vidzeeOk) available.push('vidzee');
      available.push('vidsrc-su');
      if (novaStatus === 'ok' || (novaStatus === 'blocked' && imdbId.startsWith('tt'))) {
        available.push('nova');
      }
      available.push('vidsrc-pm');
      available.push('2embed');
    }
  }

  const payload = { available, checkedAt: Date.now() };
  probeCache.set(cacheKey, JSON.stringify(payload));

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
  });
}
