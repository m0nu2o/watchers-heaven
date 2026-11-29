'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { Search, Loader, AlertCircle, Sparkles, SlidersHorizontal, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { PosterCard } from '@/components/cards/PosterCard';
import { useTranslations } from 'next-intl';
import { filterContentByDubAsync } from '@/lib/audio';
import { AiChatModal } from '@/components/chat/AiChatModal';
import { classifyContent, resolveFormat, getPlaybackMediaType, type ClassifiableMedia } from '@/lib/classification';
import { WORLD_COUNTRIES, WORLD_LANGUAGES, CATALOG_YEARS, ALL_GENRES } from '@/lib/catalog/filters';

interface SearchResultItem {
  id: string | number;
  title?: string;
  name?: string;
  original_title?: string;
  poster_path?: string | null;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  media_type?: 'movie' | 'tv';
  original_language?: string;
  origin_country?: string[];
  genre_ids?: number[];
  hrefOverride?: string;
  extraBadge?: string;
}

const CONTENT_TYPES = [
  { id: 'all', label: 'All Types' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV Series' },
  { id: 'anime', label: 'Anime Series' },
  { id: 'anime-movie', label: 'Anime Movies' },
  { id: 'cartoon', label: 'Cartoons & Animation' },
  { id: 'donghua', label: 'Donghua' },
  { id: 'korean-animation', label: 'Korean Animation' },
  { id: 'documentary', label: 'Documentaries' },
];

export default function SearchPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('Search');

  const initialQuery = searchParams.get('q') || '';
  const initialAudio = (searchParams.get('audio') as 'all' | 'hindi' | 'english' | 'both') || 'all';
  const initialType = searchParams.get('type') || 'all';
  const initialCountry = searchParams.get('country') || '';
  const initialLanguage = searchParams.get('language') || '';
  const initialGenre = searchParams.get('genre') || 'all';
  const initialYear = searchParams.get('year') || '';

  const [query, setQuery] = useState(initialQuery);
  const [contentType, setContentType] = useState(initialType);
  const [country, setCountry] = useState(initialCountry);
  const [language, setLanguage] = useState(initialLanguage);
  const [genre, setGenre] = useState(initialGenre);
  const [year, setYear] = useState(initialYear);
  const [sortBy, setSortBy] = useState('popularity.desc');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);

  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [filteredResults, setFilteredResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filteringDub, setFilteringDub] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [isAiOpen, setIsAiOpen] = useState(false);

  const [dubFilter, setDubFilterState] = useState<'all' | 'hindi' | 'english' | 'both'>(
    ['all', 'hindi', 'english', 'both'].includes(initialAudio) ? initialAudio : 'all'
  );

  const syncUrl = useCallback(
    (overrides?: Partial<Record<string, string>>) => {
      const params = new URLSearchParams();
      const qVal = overrides?.q ?? query;
      const aVal = overrides?.audio ?? dubFilter;
      const tVal = overrides?.type ?? contentType;
      const cVal = overrides?.country ?? country;
      const lVal = overrides?.language ?? language;
      const gVal = overrides?.genre ?? genre;
      const yVal = overrides?.year ?? year;

      if (qVal.trim()) params.set('q', qVal.trim());
      if (aVal !== 'all') params.set('audio', aVal);
      if (tVal !== 'all') params.set('type', tVal);
      if (cVal) params.set('country', cVal);
      if (lVal) params.set('language', lVal);
      if (gVal !== 'all') params.set('genre', gVal);
      if (yVal) params.set('year', yVal);

      const str = params.toString();
      router.replace(str ? `${pathname}?${str}` : pathname, { scroll: false });
    },
    [query, dubFilter, contentType, country, language, genre, year, pathname, router]
  );

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const sp = new URLSearchParams({
          page: String(page),
          type: contentType,
          genre,
          sort: query.trim() ? 'relevance' : sortBy,
        });
        if (query.trim()) sp.set('q', query.trim());
        if (country) sp.set('country', country);
        if (language) sp.set('language', language);
        if (year) sp.set('year', year);

        const res = await fetch(`/api/search/global?${sp.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (cancelled) return;

        setResults(Array.isArray(data.results) ? data.results : []);
        setTotalPages(data.totalPages || 1);
        setTotalResults(data.totalResults || 0);
      } catch (err) {
        if (!cancelled) {
          console.warn('Global search failed:', err);
          setError('Search timed out or encountered an error. Please try again.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, query.trim() ? 300 : 80);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, contentType, country, language, genre, year, sortBy, page]);

  // Optional audio dub filter
  useEffect(() => {
    let mounted = true;
    if (dubFilter === 'all') {
      setFilteredResults(results);
      setFilteringDub(false);
      return;
    }
    setFilteringDub(true);
    filterContentByDubAsync(results as unknown as Record<string, unknown>[], dubFilter)
      .then((filtered) => {
        if (mounted) {
          setFilteredResults(filtered as unknown as SearchResultItem[]);
          setFilteringDub(false);
        }
      })
      .catch(() => {
        if (mounted) {
          setFilteredResults(results);
          setFilteringDub(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [results, dubFilter]);

  const clearAllFilters = () => {
    setContentType('all');
    setCountry('');
    setLanguage('');
    setGenre('all');
    setYear('');
    setDubFilterState('all');
    setSortBy('popularity.desc');
    setPage(1);
    syncUrl({ type: 'all', country: '', language: '', genre: 'all', year: '', audio: 'all' });
  };

  const hasFilters =
    contentType !== 'all' || Boolean(country) || Boolean(language) || genre !== 'all' || Boolean(year) || dubFilter !== 'all';

  return (
    <div className="min-h-screen py-10 px-4 md:px-8 bg-[var(--color-main)] animate-lumina-fade-in">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-800 dark:text-white">{t('title')}</h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
              Search worldwide movies, TV series, anime, cartoons, donghua, actors &amp; directors across TMDB, AniList &amp; TVMaze.
            </p>
          </div>
          <button
            onClick={() => setIsAiOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-blue-500/25 transition-all w-fit cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Ask LostInPixels AI Copilot</span>
          </button>
        </div>

        {/* Search Input + Filter Toggle */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input
              type="text"
              placeholder="Search any movie, series, anime, cartoon, actor, director..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
                syncUrl({ q: e.target.value });
              }}
              className="w-full pl-12 pr-10 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus:outline-none focus:border-blue-500 text-slate-900 dark:text-slate-100 shadow-sm text-base"
            />
            {query && (
              <button
                onClick={() => {
                  setQuery('');
                  setPage(1);
                  syncUrl({ q: '' });
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border text-xs font-bold transition cursor-pointer ${
              showFilters || hasFilters
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            Worldwide Filters
          </button>
        </div>

        {/* Content Type Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {CONTENT_TYPES.map((ct) => (
            <button
              key={ct.id}
              onClick={() => {
                setContentType(ct.id);
                setPage(1);
                syncUrl({ type: ct.id });
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                contentType === ct.id
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-blue-500/40'
              }`}
            >
              {ct.label}
            </button>
          ))}
        </div>

        {/* Advanced Worldwide Filters Panel */}
        {showFilters && (
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <select
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setPage(1);
                syncUrl({ country: e.target.value });
              }}
              aria-label="Country"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {WORLD_COUNTRIES.map((c) => (
                <option key={c.code || 'all'} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                setPage(1);
                syncUrl({ language: e.target.value });
              }}
              aria-label="Language"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {WORLD_LANGUAGES.map((l) => (
                <option key={l.code || 'all'} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>

            <select
              value={genre}
              onChange={(e) => {
                setGenre(e.target.value);
                setPage(1);
                syncUrl({ genre: e.target.value });
              }}
              aria-label="Genre"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {ALL_GENRES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>

            <select
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                setPage(1);
                syncUrl({ year: e.target.value });
              }}
              aria-label="Year"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="">All Years</option>
              {CATALOG_YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={dubFilter}
              onChange={(e) => {
                const v = e.target.value as 'all' | 'hindi' | 'english' | 'both';
                setDubFilterState(v);
                syncUrl({ audio: v });
              }}
              aria-label="Audio Language"
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Audio</option>
              <option value="hindi">Hindi Audio</option>
              <option value="english">English Audio</option>
              <option value="both">Dual / Both</option>
            </select>

            <div className="flex gap-2">
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setPage(1);
                }}
                aria-label="Sort"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                <option value="popularity.desc">Most Popular</option>
                <option value="vote_average.desc">Highest Rated</option>
                <option value="release_date.desc">Newest</option>
              </select>
              {hasFilters && (
                <button
                  onClick={clearAllFilters}
                  className="px-3 py-2 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-bold hover:bg-rose-500/20"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}

        {/* Status Bar */}
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            {query.trim()
              ? `Showing ${filteredResults.length} results (Page ${page} of ${totalPages}${totalResults > 0 ? ` • ~${totalResults.toLocaleString()} matches` : ''})`
              : `Worldwide Discovery Catalog • Page ${page} of ${totalPages}`}
          </span>
          {filteringDub && (
            <span className="flex items-center gap-1.5 text-blue-400">
              <Loader className="w-3.5 h-3.5 animate-spin" /> Checking audio availability...
            </span>
          )}
        </div>

        {/* Results Grid */}
        {loading ? (
          <div className="flex justify-center py-24">
            <Loader className="w-8 h-8 animate-spin text-blue-500" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-amber-500" />
            <p className="text-sm text-slate-500 dark:text-slate-400">{error}</p>
          </div>
        ) : filteredResults.length > 0 ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {filteredResults.map((item) => {
                const classifiable = item as unknown as ClassifiableMedia;
                const category = classifyContent(classifiable);
                const format = resolveFormat(classifiable);
                const itemType = getPlaybackMediaType(category, format);

                return (
                  <PosterCard
                    key={`${item.media_type}-${item.id}`}
                    id={item.id}
                    title={item.title || item.name || 'Untitled'}
                    posterPath={item.poster_path || ''}
                    rating={item.vote_average}
                    year={(item.release_date || item.first_air_date || '').slice(0, 4)}
                    type={itemType}
                    category={item.hrefOverride ? undefined : category}
                    hrefOverride={item.hrefOverride}
                    extraBadge={item.extraBadge}
                  />
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-6">
                <button
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  disabled={page <= 1}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" /> Previous
                </button>
                <span className="text-xs font-bold text-slate-500">
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => {
                    setPage((p) => Math.min(totalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  disabled={page >= totalPages}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                >
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-20 text-slate-500 dark:text-slate-400">
            No titles found matching your filters. Try broadening your query or clearing filters.
          </div>
        )}
      </div>

      <AiChatModal isOpen={isAiOpen} onClose={() => setIsAiOpen(false)} />
    </div>
  );
}
