'use client';
import React, { useId } from 'react';
import Link from 'next/link';

export interface LuminaLogoProps {
  variant?: 'full' | 'icon' | 'compact';
  size?: 'sm' | 'md' | 'lg';
  href?: string;
  className?: string;
}

export function LuminaLogo({
  variant = 'full',
  size = 'md',
  href,
  className = '',
}: LuminaLogoProps) {
  const uid = useId().replace(/:/g, '');

  const iconDimensions = {
    sm: 'w-7 h-7 sm:w-8 sm:h-8',
    md: 'w-9 h-9 sm:w-10 sm:h-10',
    lg: 'w-12 h-12 sm:w-14 sm:h-14',
  }[size];

  const textStyles = {
    sm: {
      title: 'text-xs sm:text-sm tracking-[0.22em]',
      badge: 'text-[9px] px-1.5 py-0.5 tracking-wider',
      subtitle: 'text-[8px] tracking-[0.3em]',
    },
    md: {
      title: 'text-sm sm:text-base tracking-[0.24em]',
      badge: 'text-[10px] px-2 py-0.5 tracking-wider',
      subtitle: 'text-[9px] tracking-[0.32em]',
    },
    lg: {
      title: 'text-xl sm:text-2xl tracking-[0.26em]',
      badge: 'text-xs px-2.5 py-1 tracking-wider',
      subtitle: 'text-[11px] tracking-[0.35em]',
    },
  }[size];

  const LogoIcon = (
    <div
      className={`relative flex items-center justify-center shrink-0 ${iconDimensions} rounded-2xl p-0.5 transition-all duration-300 ease-out group-hover:scale-105 group-hover:filter group-hover:drop-shadow-[0_0_16px_rgba(56,189,248,0.5)]`}
    >
      <svg
        viewBox="0 0 96 96"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full aspect-square select-none filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.4)]"
      >
        <defs>
          {/* Deep Space Obsidian Glass Container */}
          <linearGradient id={`bg-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0b1120" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>

          {/* Precision Specular Metallic Rim */}
          <linearGradient id={`rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.85" />
            <stop offset="50%" stopColor="#6366f1" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.8" />
          </linearGradient>

          <linearGradient id={`cyan-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>

          <linearGradient id={`blue-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>

          <linearGradient id={`indigo-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#6366f1" />
          </linearGradient>

          <radialGradient id={`glow-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 1. Tactile Glass Squircle Container */}
        <rect
          x="3"
          y="3"
          width="90"
          height="90"
          rx="24"
          fill={`url(#bg-${uid})`}
          stroke={`url(#rim-${uid})`}
          strokeWidth="2"
        />

        {/* 2. Ambient Core Glow */}
        <circle cx="48" cy="48" r="32" fill={`url(#glow-${uid})`} />

        {/* 3. LostInPixels Pixel-Grid Cinema Mark */}
        {/* Row 1 */}
        <rect x="22" y="22" width="14" height="14" rx="4" fill={`url(#cyan-${uid})`} />
        <rect x="41" y="22" width="14" height="14" rx="4" fill={`url(#blue-${uid})`} />
        <rect x="60" y="22" width="14" height="14" rx="4" fill={`url(#indigo-${uid})`} />

        {/* Row 2 */}
        <rect x="22" y="41" width="14" height="14" rx="4" fill={`url(#cyan-${uid})`} />
        <path d="M44 41L56 48L44 55V41Z" fill="#ffffff" filter="drop-shadow(0 0 6px rgba(56,189,248,0.8))" />
        <rect x="60" y="41" width="14" height="14" rx="4" fill={`url(#blue-${uid})`} />

        {/* Row 3 */}
        <rect x="22" y="60" width="14" height="14" rx="4" fill={`url(#indigo-${uid})`} />
        <rect x="41" y="60" width="14" height="14" rx="4" fill={`url(#cyan-${uid})`} />
        <rect x="60" y="60" width="14" height="14" rx="4" fill={`url(#cyan-${uid})`} />
      </svg>
    </div>
  );

  const content = (
    <div className={`group inline-flex items-center gap-2.5 select-none shrink-0 whitespace-nowrap ${className}`}>
      {LogoIcon}

      {variant !== 'icon' && (
        <div className="flex flex-col leading-none shrink-0">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span
              className={`font-black uppercase text-slate-900 dark:text-white ${textStyles.title} transition-colors group-hover:text-blue-500 dark:group-hover:text-blue-400`}
            >
              LostIn
            </span>
            <span
              className={`font-black uppercase rounded-lg bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-500 text-white shadow-[0_0_14px_rgba(59,130,246,0.4)] ${textStyles.badge}`}
            >
              Pixels
            </span>
          </div>
          {variant === 'full' && (
            <span
              className={`font-medium uppercase text-slate-500 dark:text-slate-400 mt-1 whitespace-nowrap ${textStyles.subtitle}`}
            >
              Movies &bull; Series &bull; Anime
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex items-center shrink-0">
        {content}
      </Link>
    );
  }

  return content;
}

export default LuminaLogo;
