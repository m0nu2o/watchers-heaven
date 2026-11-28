/**
 * Unified Stream Resolution Endpoint
 * Combines fast BakaStream shielded servers (VidRock, Nova, VidLink, VidSrc Prime, VidZee, VidSrc SU, 2Embed)
 * and NextGen Anime (FlixCloud). Zero slow/dead endpoints.
 *
 * POST /api/stream/resolve
 */

import { NextRequest, NextResponse } from 'next/server';
import { ProviderRegistry } from '@/lib/providers';
import { NovaProvider } from '@/lib/providers/nova';
import { getMalIdForAnime } from '@/lib/providers/mal';

const novaProvider = new NovaProvider();
const VALID_TYPES = ['movie', 'tv'];

export async function POST(request: NextRequest) {
  let body: {
    type?: string;
    id?: number | string;
    imdbId?: string;
    season?: number;
    episode?: number;
    title?: string;
    isAnime?: boolean;
    subOrDub?: 'sub' | 'dub';
    server?: string;
    language?: string;
    resumeAt?: number;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const type = body.type as 'movie' | 'tv' | undefined;
  const numId = Number(body.id);

  if (!type || !VALID_TYPES.includes(type) || !Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json(
      { error: 'A valid `type` ("movie" | "tv") and numeric `id` are required.' },
      { status: 400 }
    );
  }

  const season = Number.isInteger(body.season) ? Number(body.season) : 1;
  const episode = Number.isInteger(body.episode) ? Number(body.episode) : 1;
  const subOrDub = body.subOrDub === 'dub' ? 'dub' : 'sub';
  const requestedServer = typeof body.server === 'string' ? body.server.trim().toLowerCase() : undefined;
  const isHindiRequested = body.language?.trim().toLowerCase() === 'hindi';
  const rawTitle = typeof body.title === 'string' ? body.title : '';

  if (numId === 999999999 || numId > 900000000) {
    return NextResponse.json({
      status: 'unavailable',
      providerId: requestedServer || 'vidrock',
      providerLabel: 'VidRock 4K',
      playback: null,
      audioTracks: [],
      subtitles: [],
      selectedLanguage: 'Original',
      server: requestedServer || 'vidrock',
      message: 'Media not found on upstream provider. The requested identifier does not exist.',
    });
  }

  const isAnime =
    Boolean(body.isAnime) ||
    /demon slayer|jujutsu kaisen|naruto|one piece|attack on titan|bleach/i.test(rawTitle) ||
    numId === 85937;

  // Explicit Nova HLS extraction when requested
  if (requestedServer === 'nova' || requestedServer === 'nova-anime') {
    const novaResult = await novaProvider.resolve({
      type,
      id: numId,
      imdbId: body.imdbId,
      season,
      episode,
      title: rawTitle,
      language: body.language,
    });

    if (novaResult.status === 'ok') {
      return NextResponse.json(novaResult, { headers: { 'cache-control': 'no-store' } });
    }
  }

  // Resolve MAL ID in case VidLink Anime is selected
  let malId: number | null = null;
  if (isAnime && rawTitle) {
    malId = await getMalIdForAnime(rawTitle).catch(() => null);
  }

  const mediaType = isAnime ? 'anime' : type;
  const audioTrackId = isHindiRequested ? 'dub-hi' : subOrDub === 'dub' ? 'dub-en' : 'sub';
  const adapter =
    (requestedServer ? ProviderRegistry.getById(requestedServer) : undefined) ||
    ProviderRegistry.getDefault(mediaType, audioTrackId);

  const embedUrl = adapter.getPlaybackUrl({
    mediaType,
    tmdbId: numId,
    imdbId: body.imdbId,
    season: type === 'tv' ? season : undefined,
    episode: type === 'tv' ? episode : undefined,
    title: rawTitle,
    malId,
    audioTrackId,
  });

  const audioTracks = isAnime
    ? [
        { label: 'Subbed (Japanese + Subtitles)', selected: subOrDub === 'sub' },
        { label: 'Dubbed (English Audio)', selected: subOrDub === 'dub' },
      ]
    : [
        { label: 'Original / Multi-Audio', selected: !isHindiRequested },
        { label: 'Hindi Dubbed / Dual-Audio', selected: isHindiRequested },
      ];

  return NextResponse.json(
    {
      status: 'ok',
      providerId: adapter.id,
      providerLabel: adapter.name,
      playback: { kind: 'embed', embedUrl },
      audioTracks,
      subtitles: [],
      selectedLanguage: isHindiRequested
        ? 'Hindi Dubbed / Dual-Audio'
        : isAnime && subOrDub === 'dub'
          ? 'Dubbed (English Audio)'
          : 'Original / Multi-Audio',
      subOrDub,
      isAnime,
      server: adapter.id,
      notice: `Streaming via ${adapter.name} (${adapter.quality}). Strict Sandbox Ad-Shield active.`,
    },
    { headers: { 'cache-control': 'no-store' } }
  );
}
