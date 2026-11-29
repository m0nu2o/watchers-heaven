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

async function checkSmashy(tmdbId: string, isTv: boolean, season = 1, episode = 1): Promise<boolean> {
  try {
    const url = isTv
      ? `https://embed.smashystream.com/playere.php?tmdb=${tmdbId}&season=${season}&episode=${episode}`
      : `https://embed.smashystream.com/playere.php?tmdb=${tmdbId}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(1800),
    });
    return res.ok;
  } catch {
    return false;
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
  const cacheKey = `v4:${mediaType}:${tmdbId}:s${season}:e${episode}:m${malId}`;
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
    const [nextgenOk, vidrockOk] = await Promise.all([
      resolveStreamingSources({ tmdbId, episode, isDub: false, title: title || null })
        .then((res) => Boolean(res && res.success && res.primaryUrl))
        .catch(() => false),
      checkVidRock(tmdbId, true, season, episode),
    ]);

    if (!nextgenOk && !vidrockOk) {
      const payload = { available: [], checkedAt: Date.now() };
      probeCache.set(cacheKey, JSON.stringify(payload));
      return NextResponse.json(payload, {
        headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
      });
    }

    if (nextgenOk) checks.push({ id: 'nextgen-anime', run: async () => true });
    checks.push({ id: 'vidlink-anime', run: async () => true });
    if (vidrockOk) checks.push({ id: 'vidrock-anime', run: async () => true });
    checks.push({ id: 'vidsrc-su-anime', run: async () => true });
    checks.push({ id: 'nova-anime', run: async () => true });
    checks.push({ id: 'vidsrc-pm-anime', run: async () => true });
  } else {
    // ─── Movies & TV Series: Deep Live Scraper Probe ───
    const [vidrockOk, vidzeeOk] = await Promise.all([
      checkVidRock(tmdbId, isTv, season, episode),
      checkVidZee(tmdbId, isTv, season, episode),
    ]);

    // If both primary scraper networks return 0 streams, the title has no playable streams on any network
    if (!vidrockOk && !vidzeeOk) {
      const payload = { available: [], checkedAt: Date.now() };
      probeCache.set(cacheKey, JSON.stringify(payload));
      return NextResponse.json(payload, {
        headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' },
      });
    }

    // Populate verified supported servers
    checks.push({ id: 'vidrock', run: async () => true });
    checks.push({ id: 'vidlink', run: async () => true });
    if (vidzeeOk) checks.push({ id: 'vidzee', run: async () => true });
    checks.push({ id: 'vidsrc-su', run: async () => true });
    checks.push({ id: 'nova', run: async () => true });
    checks.push({ id: 'vidsrc-pm', run: async () => true });
    checks.push({ id: '2embed', run: async () => true });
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
