'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Minimize, Smartphone, Zap, AlertTriangle } from 'lucide-react';
import { ProviderTelemetry } from '@/lib/providers';
import type { ProviderAdapter } from '@/types/media';
import './EmbedStage.css';

export interface BakaEmbedStageProps {
  embedUrl: string;
  activeServerId: string;
  activeServer?: ProviderAdapter;
  onServerErrorFallback: () => void;
  sandboxPolicy?: string;
}

export default function BakaEmbedStage({
  embedUrl,
  activeServerId,
  activeServer,
  onServerErrorFallback,
  sandboxPolicy = 'allow-scripts allow-same-origin allow-forms allow-presentation allow-downloads',
}: BakaEmbedStageProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPseudoLandscape, setIsPseudoLandscape] = useState(false);
  const [hud, setHud] = useState<{ text: string; holding?: boolean } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hudTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHoldingRef = useRef<boolean>(false);
  const holdKeyRef = useRef<string | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showHud = useCallback((text: string, duration = 1200, holding = false) => {
    if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
    setHud({ text, holding });
    if (!holding) {
      hudTimeoutRef.current = setTimeout(() => {
        setHud(null);
      }, duration);
    }
  }, []);

  useEffect(() => {
    setLoadFailed(false);
  }, [embedUrl, activeServerId]);

  // Listen for LUMINA_EMBED_UNAVAILABLE from shielded iframe when upstream shows 404 / "We Couldn't Find This Content"
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object' && e.data.type === 'LUMINA_EMBED_UNAVAILABLE') {
        ProviderTelemetry.recordFailure(activeServerId);
        setLoadFailed(true);
        onServerErrorFallback();
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [activeServerId, onServerErrorFallback]);

  // Native & pseudo-landscape fullscreen tracking
  useEffect(() => {
    const handleFsChange = () => {
      const fs = Boolean(
        document.fullscreenElement ||
          (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
      );
      setIsFullscreen(fs);
      if (!fs && !isPseudoLandscape) {
        document.body.style.overflow = '';
      }
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.body.style.overflow = '';
    };
  }, [isPseudoLandscape]);

  const toggleLandscapeFullscreen = useCallback(async () => {
    const stage = stageRef.current;
    if (!stage) return;

    const currentlyActive = isFullscreen || isPseudoLandscape;

    if (currentlyActive) {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      try {
        if (screen.orientation && 'unlock' in screen.orientation) {
          screen.orientation.unlock();
        }
      } catch {}
      setIsPseudoLandscape(false);
      setIsFullscreen(false);
      document.body.style.overflow = '';
      showHud('Exit Fullscreen');
    } else {
      let fsSuccess = false;
      try {
        if (stage.requestFullscreen) {
          await stage.requestFullscreen();
          fsSuccess = true;
        }
      } catch {}

      try {
        const orientation = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
        if (orientation?.lock) {
          await orientation.lock('landscape').catch(() => {});
        }
      } catch {}

      const isMobilePortrait =
        typeof window !== 'undefined' &&
        window.innerWidth < window.innerHeight &&
        window.innerWidth <= 768;

      if (!fsSuccess || isMobilePortrait) {
        setIsPseudoLandscape(true);
        document.body.style.overflow = 'hidden';
        showHud('Landscape Mode');
      } else {
        showHud('Fullscreen');
      }
    }
  }, [isFullscreen, isPseudoLandscape, showHud]);

  const broadcastToIframe = useCallback((command: string, value?: unknown) => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;

    const messages = [
      { type: command, value },
      { event: command, value },
      { action: command, value },
      { method: command, arg: value },
      JSON.stringify({ method: command, value }),
      JSON.stringify({ event: command, data: value }),
    ];

    messages.forEach(msg => {
      try {
        iframe.contentWindow?.postMessage(msg, '*');
      } catch {}
    });
  }, []);

  // Keyboard shortcuts + Hold-2X fast forward + Focus Guard
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName?.match(/INPUT|TEXTAREA|SELECT/)) return;
      const key = e.key.toLowerCase();

      if (isHoldingRef.current && holdKeyRef.current === key) {
        if (key === ' ' || key === 'arrowright') e.preventDefault();
        return;
      }

      if (key === ' ' || key === 'k' || key === 'arrowright' || key === 'l') {
        e.preventDefault();
        holdKeyRef.current = key;
        if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
        holdTimerRef.current = setTimeout(() => {
          isHoldingRef.current = true;
          broadcastToIframe('setSpeed', 2);
          broadcastToIframe('speed', 2);
          showHud('▶▶ 2X Speed (Holding)', 0, true);
        }, 220);
        return;
      }

      if (key === 'arrowleft' || key === 'j') {
        e.preventDefault();
        broadcastToIframe('seek', -10);
        broadcastToIframe('seekTo', -10);
        showHud('◀◀ -10s');
      } else if (key === 'f') {
        e.preventDefault();
        toggleLandscapeFullscreen();
      } else if (key === 'm') {
        e.preventDefault();
        broadcastToIframe('toggleMute');
        showHud('🔇 Mute / Unmute');
      } else if (key === 'escape' && (isFullscreen || isPseudoLandscape)) {
        toggleLandscapeFullscreen();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName?.match(/INPUT|TEXTAREA|SELECT/)) return;
      const key = e.key.toLowerCase();
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      if (holdKeyRef.current === key) {
        if (isHoldingRef.current) {
          isHoldingRef.current = false;
          broadcastToIframe('setSpeed', 1);
          broadcastToIframe('speed', 1);
          showHud('1X Speed', 800, false);
        } else if (key === ' ' || key === 'k') {
          broadcastToIframe('toggle');
          broadcastToIframe('play');
          showHud('⏯ Play / Pause');
        } else if (key === 'arrowright' || key === 'l') {
          broadcastToIframe('seek', 10);
          broadcastToIframe('seekTo', 10);
          showHud('▶▶ +10s');
        }
        holdKeyRef.current = null;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
    };
  }, [broadcastToIframe, showHud, toggleLandscapeFullscreen, isFullscreen, isPseudoLandscape]);

  const handleLoad = useCallback(() => {
    ProviderTelemetry.recordSuccess(activeServerId, 240);
  }, [activeServerId]);

  const handleError = useCallback(() => {
    ProviderTelemetry.recordFailure(activeServerId);
    setLoadFailed(true);
    onServerErrorFallback();
  }, [activeServerId, onServerErrorFallback]);

  return (
    <div
      ref={stageRef}
      data-testid="baka-embed-stage"
      className={`watch__stage ${isFullscreen ? 'watch__stage--fullscreen' : ''} ${isPseudoLandscape ? 'watch__stage--pseudo-landscape' : ''}`}
    >
      {(isFullscreen || isPseudoLandscape) && (
        <button
          type="button"
          onClick={toggleLandscapeFullscreen}
          className="watch__exit-landscape-btn"
          aria-label="Exit Landscape Mode"
        >
          <RotateCcw size={15} />
          <span>Exit Landscape</span>
        </button>
      )}

      {hud && (
        <div className={`player-hud-toast ${hud.holding ? 'player-hud-toast--holding' : ''}`}>
          <span>{hud.text}</span>
        </div>
      )}

      <div className="watch__toolbar">
        <div className="watch__active-server-pill">
          <span className="watch__server-dot" />
          <span>
            Streaming on: <strong>{activeServer?.name ?? activeServerId}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={toggleLandscapeFullscreen}
          className="watch__landscape-btn"
          title="Toggle Landscape & Fullscreen mode"
          aria-label="Toggle Landscape & Fullscreen mode"
        >
          {isFullscreen || isPseudoLandscape ? (
            <>
              <Minimize size={14} />
              <span>Exit Landscape</span>
            </>
          ) : (
            <>
              <Smartphone size={14} />
              <span>Landscape / Fullscreen</span>
            </>
          )}
        </button>
      </div>

      {loadFailed ? (
        <div className="watch__iframe flex flex-col items-center justify-center gap-3 text-slate-300 p-6 text-center">
          <AlertTriangle className="w-9 h-9 text-amber-400" />
          <p className="text-sm font-bold">Server did not respond in time</p>
          <button
            type="button"
            onClick={onServerErrorFallback}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Switch Server</span>
          </button>
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          key={`${embedUrl}-${sandboxPolicy}`}
          src={embedUrl}
          title="Stream player"
          className="watch__iframe"
          sandbox={sandboxPolicy}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="origin"
          onLoad={handleLoad}
          onError={handleError}
        />
      )}
    </div>
  );
}
