'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface GlassSelectOption {
  value: string;
  label: string;
}

export interface GlassSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: GlassSelectOption[];
  placeholder?: string;
  icon?: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}

export function GlassSelect({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  icon,
  className = '',
  ariaLabel,
}: GlassSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className={`w-full flex items-center justify-between gap-2.5 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all duration-200 border cursor-pointer backdrop-blur-xl ${
          open
            ? 'bg-slate-900/95 dark:bg-[#0d1424]/95 border-blue-500/60 text-white ring-2 ring-blue-500/25 shadow-[0_0_20px_rgba(59,130,246,0.2)]'
            : 'bg-white/90 dark:bg-slate-900/80 border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 hover:border-blue-500/40 shadow-sm'
        }`}
      >
        <span className="flex items-center gap-2 truncate">
          {icon && <span className="text-blue-400 shrink-0">{icon}</span>}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-blue-400' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          data-lenis-prevent
          className="absolute left-0 top-full mt-2 z-50 min-w-[180px] w-full max-h-64 overflow-y-auto rounded-2xl bg-white/95 dark:bg-[#0b101d]/95 backdrop-blur-2xl border border-slate-200 dark:border-white/12 shadow-[0_20px_50px_rgba(0,0,0,0.6)] p-1.5 space-y-0.5 animate-fade-in"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/30 font-bold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07] hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-blue-500 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
