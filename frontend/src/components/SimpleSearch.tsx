import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { generateDatesFromPreset } from '@waypop/shared';
import { BudgetSlider } from './BudgetSlider';
import { PassengerStepper } from './PassengerStepper';
import { DatePresets, DatePreset } from './DatePresets';
import { AdvancedOptions } from './AdvancedOptions';
import { DateWithTimes } from './DateWithTimes';
import { FlexibleDatesSelector } from './FlexibleDatesSelector';
import { InspireRequest, EnrichedTripResponse, DateAvecHoraire, Destination } from '../types';
import { Airport } from '../types';
import { LoadingSkeleton } from './LoadingSkeleton';
import { getApiClient } from '../utils/apiClient';
import { getSessionId } from '../utils/session';
import { useI18n } from '../contexts/I18nContext';

function tripScheduleKey(t: EnrichedTripResponse): string {
  const origin = (t.aller?.origin || '').toUpperCase()
  const dest = (t.destination_code || t.aller?.destination || '').toUpperCase()
  const out = (t.aller?.departureTime || '').slice(0, 16)
  const back = (t.retour?.departureTime || '').slice(0, 16)
  return `${origin}|${dest}|${out}|${back}`
}

function providerRank(p?: string | null): number {
  const x = (p || '').toLowerCase()
  if (x === 'ryanair') return 0
  if (x === 'travelpayouts' || x === 'aviasales') return 2
  return 1
}

/** Merge stream batches — prefer Ryanair on same créneau, else cheaper. */
function mergeStreamTrips(
  prev: EnrichedTripResponse[],
  next: EnrichedTripResponse[],
): EnrichedTripResponse[] {
  const map = new Map<string, EnrichedTripResponse>()
  for (const t of prev) map.set(tripScheduleKey(t), t)
  for (const t of next) {
    const k = tripScheduleKey(t)
    const cur = map.get(k)
    if (!cur) {
      map.set(k, t)
      continue
    }
    const ra = providerRank(cur.provider)
    const rb = providerRank(t.provider)
    if (rb < ra || (rb === ra && Number(t.prix_total) < Number(cur.prix_total))) {
      map.set(k, t)
    }
  }
  return [...map.values()].sort(
    (a, b) => Number(a.prix_total) - Number(b.prix_total),
  )
}

function withFullDayHours(dates: {
  dates_depart: DateAvecHoraire[];
  dates_retour: DateAvecHoraire[];
}) {
  return {
    dates_depart: dates.dates_depart.map((d) => ({
      ...d,
      heure_min: d.heure_min || '06:00',
      heure_max: d.heure_max || '23:59',
    })),
    dates_retour: dates.dates_retour.map((d) => ({
      ...d,
      heure_min: d.heure_min || '06:00',
      heure_max: d.heure_max || '23:59',
    })),
  };
}

interface SimpleSearchProps {
  onResults: (results: EnrichedTripResponse[], searchInfo?: {
    datePreset: DatePreset | null
    airport: string
    budget: number
    passengers: number
    datesDepart: DateAvecHoraire[]
    datesRetour: DateAvecHoraire[]
    excludedDestinations: string[]
    direct?: boolean
  }) => void;
  onLoading: (loading: boolean) => void;
  onError: (error: string | null) => void;
  airports: Airport[];
  selectedAirport: string;
  onAirportChange: (code: string) => void;
  AirportAutocomplete: React.ComponentType<{ value: string; onChange: (code: string) => void }>;
  flexibleDates: { dates_depart: DateAvecHoraire[]; dates_retour: DateAvecHoraire[] };
  onFlexibleDatesChange: (dates: { dates_depart: DateAvecHoraire[]; dates_retour: DateAvecHoraire[] }) => void;
  excludedDestinations: string[];
  onExcludedDestinationsChange: (codes: string[]) => void;
  destinations: Record<string, Destination[]>;
  loadingDestinations: boolean;
  onLoadDestinations: () => void;
  limiteAllers: number;
  onLimiteAllersChange: (value: number) => void;
  formatDateFr: (dateStr: string) => string;
  budget?: number;
  onBudgetChange?: (budget: number) => void;
  onSearchEventId?: (id: string) => void;
  initialPassengers?: number;
  /** Incrémenté à chaque Modifier / Relancer pour forcer l’hydratation dates */
  searchLoadToken?: number;
  /** Forcer le preset Flexible (Modifier une alerte avec dates explicites) */
  forceFlexible?: boolean;
  /** Deals Affiner: run inspire once dates+airport are hydrated */
  autoSearchOnHydrate?: boolean;
  /** Appelé une fois l’hydratation Modifier terminée */
  onHydrated?: () => void;
  /** Après une recherche : formulaire replié pour laisser la place aux résultats */
  collapseWhenResults?: boolean;
}

const springConfig = {
  type: "spring" as const,
  stiffness: 300,
  damping: 20,
  mass: 0.5
};

export function SimpleSearch({
  onResults,
  onLoading,
  onError,
  airports,
  selectedAirport,
  onAirportChange,
  AirportAutocomplete,
  flexibleDates,
  onFlexibleDatesChange,
  excludedDestinations,
  onExcludedDestinationsChange,
  destinations,
  loadingDestinations,
  onLoadDestinations,
  limiteAllers,
  onLimiteAllersChange,
  formatDateFr,
  onSearchEventId,
  budget: externalBudget,
  onBudgetChange,
  initialPassengers = 1,
  searchLoadToken = 0,
  forceFlexible = false,
  autoSearchOnHydrate = false,
  onHydrated,
  collapseWhenResults = false,
}: SimpleSearchProps) {
  const { t } = useI18n();
  const hasParentDates =
    flexibleDates.dates_depart.length > 0 || flexibleDates.dates_retour.length > 0;
  const startFlexible = forceFlexible || hasParentDates;

  const [budget, setBudget] = useState(() => {
    if (externalBudget) return externalBudget
    try {
      const raw = localStorage.getItem('fw_last_search')
      if (raw) {
        const parsed = JSON.parse(raw) as { budget?: number }
        if (typeof parsed.budget === 'number' && parsed.budget > 0) return parsed.budget
      }
    } catch {
      /* ignore */
    }
    return 100
  });
  const [directOnly, setDirectOnly] = useState(false);
  const [passengers, setPassengers] = useState(() => {
    if (initialPassengers > 0) return initialPassengers
    try {
      const raw = localStorage.getItem('fw_last_search')
      if (raw) {
        const parsed = JSON.parse(raw) as { passengers?: number }
        if (typeof parsed.passengers === 'number' && parsed.passengers > 0) {
          return parsed.passengers
        }
      }
    } catch {
      /* ignore */
    }
    return 1
  });
  const [datePreset, setDatePreset] = useState<DatePreset | null>(
    startFlexible ? 'flexible' : null,
  );
  const [isSearching, setIsSearching] = useState(false);
  /** Providers still arriving after first paint (Ryanair late, etc.) */
  const [stillStreaming, setStillStreaming] = useState(false);
  const [formOpen, setFormOpen] = useState(!collapseWhenResults);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setFormOpen(!collapseWhenResults)
  }, [collapseWhenResults]);
  const [presetDates, setPresetDates] = useState<{ dates_depart: DateAvecHoraire[]; dates_retour: DateAvecHoraire[] }>({
    dates_depart: flexibleDates.dates_depart,
    dates_retour: flexibleDates.dates_retour,
  });
  const [hasInteractedWithAirport, setHasInteractedWithAirport] = useState(false);
  const [showAirportError, setShowAirportError] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showEmpty, setShowEmpty] = useState(false);
  const airportSectionRef = useRef<HTMLDivElement>(null);
  const datesSectionRef = useRef<HTMLDivElement>(null);
  const budgetSectionRef = useRef<HTMLDivElement>(null);
  const errorTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const syncedSeedRef = useRef(false);
  const autoSearchRanRef = useRef(false);

  // Au mount après Modifier / Affiner dates: hydrater puis éventuellement lancer inspire
  useEffect(() => {
    syncedSeedRef.current = false
    autoSearchRanRef.current = false
  }, [searchLoadToken])

  useEffect(() => {
    if (syncedSeedRef.current) return
    if (!startFlexible || !hasParentDates) {
      if (searchLoadToken > 0) onHydrated?.()
      return
    }
    syncedSeedRef.current = true
    setDatePreset('flexible')
    setPresetDates({
      dates_depart: flexibleDates.dates_depart,
      dates_retour: flexibleDates.dates_retour,
    })
    const tId = window.setTimeout(() => {
      datesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      onHydrated?.()
    }, 120)
    return () => clearTimeout(tId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchLoadToken])

  const effectivePreset: DatePreset | null = datePreset;
  const showFlexibleDates = effectivePreset === 'flexible';
  const showPresetTimes =
    !!effectivePreset && effectivePreset !== 'flexible';

  useEffect(() => {
    if (externalBudget !== undefined && externalBudget !== budget) {
      setBudget(externalBudget);
    }
  }, [externalBudget, budget]);

  useEffect(() => {
    if (initialPassengers > 0 && initialPassengers !== passengers) {
      setPassengers(initialPassengers);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPassengers]);

  const handleBudgetChange = (newBudget: number) => {
    setBudget(newBudget);
    onBudgetChange?.(newBudget);
  };

  const handleFlexibleClick = () => {
    setDatePreset('flexible');
  };

  const isValidAirportCode = (code: string): boolean => {
    if (!code || code.trim() === '') return false;
    // Multi-origin: "CDG,ORY,BVA" — accept when format looks like IATA list
    const parts = code
      .split(/[,;|]/)
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);
    if (!parts.length || parts.some((p) => !/^[A-Z]{3}$/.test(p))) return false;
    if (!airports || airports.length === 0) return true;
    return parts.every((p) => airports.some((a) => a.code === p));
  };

  const resolvePresetDates = (preset: DatePreset) => {
    if (preset === 'flexible') {
      return flexibleDates;
    }
    if (presetDates.dates_depart.length > 0 && presetDates.dates_retour.length > 0) {
      return withFullDayHours(presetDates);
    }
    return withFullDayHours(generateDatesFromPreset(preset));
  };

  const activePreset = (effectivePreset || datePreset) as DatePreset | null;
  const isButtonDisabled = isSearching || !activePreset || !isValidAirportCode(selectedAirport);

  useEffect(() => {
    if (showAirportError) {
      if (errorTimeoutRef.current) {
        clearTimeout(errorTimeoutRef.current);
      }
      errorTimeoutRef.current = setTimeout(() => {
        setShowAirportError(false);
      }, 5000);
    }
    return () => {
      if (errorTimeoutRef.current) {
        clearTimeout(errorTimeoutRef.current);
      }
    };
  }, [showAirportError]);

  const handleButtonClick = () => {
    if (isButtonDisabled) {
      if (!activePreset) {
        const msg = t('search.error.noPeriod');
        setLocalError(msg);
        onError(msg);
        return;
      }
      if (!isValidAirportCode(selectedAirport)) {
        setShowAirportError(true);
        setHasInteractedWithAirport(true);
        const msg = t('search.error.invalidAirport');
        setLocalError(msg);
        onError(msg);
        setTimeout(() => {
          airportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
      }
      return;
    }
    void handleSearch();
  };

  const handleSearch = async () => {
    const presetForSearch: DatePreset = activePreset || 'flexible';

    if (!selectedAirport || selectedAirport.trim() === '') {
      const msg = t('search.error.noAirport');
      setLocalError(msg);
      onError(msg);
      return;
    }

    if (!isValidAirportCode(selectedAirport)) {
      const msg = t('search.error.invalidAirport');
      setLocalError(msg);
      onError(msg);
      return;
    }

    const resolvedDates = resolvePresetDates(presetForSearch);
    if (resolvedDates.dates_depart.length === 0 || resolvedDates.dates_retour.length === 0) {
      const msg =
        presetForSearch === 'flexible' || hasParentDates
          ? t('search.error.noDates')
          : t('search.error.waitDates');
      setLocalError(msg);
      onError(msg);
      return;
    }

    if (presetForSearch !== 'flexible' && !hasParentDates) {
      setPresetDates(resolvedDates);
    }

    setIsSearching(true);
    onLoading(true);
    onError(null);
    setLocalError(null);
    setShowEmpty(false);
    try {
      localStorage.setItem(
        'fw_last_search',
        JSON.stringify({
          budget,
          passengers,
          airport: selectedAirport.trim().toUpperCase(),
          savedAt: Date.now(),
        }),
      )
    } catch {
      /* ignore */
    }

    streamAbortRef.current?.abort();
    const abort = new AbortController();
    streamAbortRef.current = abort;

    try {
      const request: InspireRequest = {
        budget,
        date_preset: presetForSearch === 'flexible' ? 'flexible' : presetForSearch,
        departure: selectedAirport.trim().toUpperCase(),
        passengers,
        direct: directOnly,
        flexible_dates: {
          dates_depart: resolvedDates.dates_depart,
          dates_retour: resolvedDates.dates_retour,
        },
        ...(excludedDestinations.length > 0 && {
          destinations_exclues: excludedDestinations
        }),
        // Vols = uncapped world Search; Séjours/Deals apply their own limits
        limite_allers: 0,
      };

      const searchInfo = {
        datePreset: request.date_preset,
        airport: selectedAirport.trim().toUpperCase(),
        budget,
        passengers,
        datesDepart: resolvedDates.dates_depart,
        datesRetour: resolvedDates.dates_retour,
        excludedDestinations,
        direct: directOnly,
      };

      let accumulated: EnrichedTripResponse[] = [];
      let revealed = false;
      let streamFinished = false;
      let nombreRequetes = 0;
      let streamError: string | null = null;
      /** Hold loading ≥2s so Ryanair can land before first paint. */
      const MIN_LOADING_MS = 2000;
      const startedAt = Date.now();
      setStillStreaming(true);

      const revealResults = () => {
        if (revealed || abort.signal.aborted) return;
        revealed = true;
        onResults([...accumulated], searchInfo);
        setIsSearching(false);
        onLoading(false);
        setFormOpen(false);
        setShowEmpty(accumulated.length === 0);
      };

      /** Never paint empty while providers are still racing — keep the skeleton. */
      const tryReveal = () => {
        if (revealed || abort.signal.aborted) return;
        if (accumulated.length === 0 && !streamFinished) return;
        if (Date.now() - startedAt < MIN_LOADING_MS) return;
        revealResults();
      };

      const revealTimer = window.setTimeout(tryReveal, MIN_LOADING_MS);
      const clearRevealTimer = () => window.clearTimeout(revealTimer);
      abort.signal.addEventListener('abort', clearRevealTimer, { once: true });

      await getApiClient().inspireStream(
        request,
        (ev) => {
          if (ev.type === 'error') {
            streamError = ev.message || t('app.error');
            return;
          }
          if (ev.type === 'batch' && Array.isArray(ev.resultats) && ev.resultats.length) {
            accumulated = mergeStreamTrips(accumulated, ev.resultats);
            if (revealed) {
              onResults([...accumulated], searchInfo);
              setShowEmpty(false);
            } else {
              tryReveal();
            }
          }
          if (ev.type === 'done') {
            nombreRequetes = ev.nombre_requetes || nombreRequetes;
          }
        },
        { signal: abort.signal },
      );

      streamFinished = true;

      if (streamError) {
        clearRevealTimer();
        throw new Error(streamError);
      }

      // Stream finished — wait out the remainder of the 2s floor if needed
      if (!revealed) {
        const wait = Math.max(0, MIN_LOADING_MS - (Date.now() - startedAt));
        if (wait > 0) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, wait);
          });
        }
        clearRevealTimer();
        revealResults();
      } else {
        clearRevealTimer();
      }

      void getApiClient()
        .trackSearchEvent({
          departure_airport: selectedAirport.trim().toUpperCase(),
          date_preset: request.date_preset,
          budget,
          dates_depart: resolvedDates.dates_depart,
          dates_retour: resolvedDates.dates_retour,
          destinations_exclues: excludedDestinations,
          limite_allers: limiteAllers,
          results_count: accumulated.length,
          results: accumulated.slice(0, 10),
          search_duration_ms: Math.max(0, Date.now() - startedAt),
          api_requests_count: nombreRequetes,
          source: 'web',
          user_agent: navigator.userAgent,
          session_id: getSessionId(),
        })
        .then((data: unknown) => {
          const payload = data as { status?: string; id?: string };
          if (payload.status === 'success' && payload.id) {
            onSearchEventId?.(payload.id);
          }
        })
        .catch((err) => {
          console.warn('Erreur enregistrement événement de recherche:', err);
        });
    } catch (err) {
      if (abort.signal.aborted) return;
      const msg = err instanceof Error ? err.message : t('app.error');
      setLocalError(msg);
      onError(msg);
      setShowEmpty(false);
    } finally {
      if (streamAbortRef.current === abort) {
        setIsSearching(false);
        setStillStreaming(false);
        onLoading(false);
      }
    }
  };

  // Affiner dates → inspire automatique une fois hydraté
  useEffect(() => {
    if (!autoSearchOnHydrate || autoSearchRanRef.current) return;
    if (!isValidAirportCode(selectedAirport)) return;
    if (
      flexibleDates.dates_depart.length === 0 ||
      flexibleDates.dates_retour.length === 0
    ) {
      return;
    }
    autoSearchRanRef.current = true;
    setDatePreset('flexible');
    const tId = window.setTimeout(() => {
      void handleSearch();
    }, 280);
    return () => clearTimeout(tId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoSearchOnHydrate,
    searchLoadToken,
    selectedAirport,
    flexibleDates.dates_depart,
    flexibleDates.dates_retour,
  ]);

  if (isSearching) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={springConfig}
        className="min-h-[60vh] flex flex-col items-center justify-center gap-4 px-4"
      >
        <LoadingSkeleton />
      </motion.div>
    );
  }

  const presetLabel =
    datePreset === 'weekend'
      ? t('search.preset.weekend')
      : datePreset === 'next-weekend'
        ? t('search.preset.nextWeekend')
        : datePreset === 'next-week'
          ? t('search.preset.nextWeek')
          : datePreset === 'flexible'
            ? t('search.preset.flexible')
            : null
  const summaryParts = [
    selectedAirport || null,
    `${budget}€/pers`,
    passengers !== 1 ? `${passengers} voy.` : null,
    presetLabel,
  ].filter(Boolean)

  if (collapseWhenResults && !formOpen) {
    return (
      <div className="w-full mb-2 space-y-2">
        {stillStreaming ? (
          <p className="text-xs font-semibold text-primary-600 px-1 animate-pulse">
            Comparaison en cours — d’autres vols arrivent…
          </p>
        ) : null}
        <div className="w-full app-card overflow-hidden">
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            aria-expanded={false}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5 text-left hover:bg-canvas/60 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-sm font-bold text-ink">Modifier la recherche</p>
              <p className="text-xs text-muted truncate mt-0.5">
                {summaryParts.join(' · ') || 'Afficher le formulaire'}
              </p>
            </div>
            <span className="shrink-0 text-muted text-lg leading-none" aria-hidden>
              ▾
            </span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springConfig}
      className="w-full app-card p-4 sm:p-6 md:p-8"
    >
      {collapseWhenResults ? (
        <div className="flex items-center justify-between gap-3 mb-4 sm:mb-5 -mt-1">
          <p className="text-sm font-bold text-ink">Nouvelle recherche</p>
          <button
            type="button"
            onClick={() => setFormOpen(false)}
            className="text-xs sm:text-sm font-semibold text-primary-600 hover:underline"
          >
            Replier
          </button>
        </div>
      ) : null}
      <div ref={budgetSectionRef}>
        <BudgetSlider value={budget} onChange={handleBudgetChange} />
      </div>

      <PassengerStepper value={passengers} onChange={setPassengers} />

      <div ref={airportSectionRef} className="mb-4 sm:mb-5">
        <label className="text-base sm:text-lg font-bold text-slate-900 mb-2 sm:mb-3 block">
          {t('search.departure')}
        </label>
        <AirportAutocomplete
          // Ne pas inclure selectedAirport dans la key : un toggle multi-aéroports
          // remonterait tout le champ et casserait la fluidité du clic.
          key={`airport-${searchLoadToken}`}
          value={selectedAirport}
          onChange={(code) => {
            setHasInteractedWithAirport(true);
            onAirportChange(code);
            if (isValidAirportCode(code)) {
              setShowAirportError(false);
            }
          }}
        />
        {!isValidAirportCode(selectedAirport) && (hasInteractedWithAirport || showAirportError) && (
          <motion.p
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="text-sm text-red-500 mt-2"
          >
            {t('search.departureError')}
          </motion.p>
        )}
      </div>

      <label className="mb-4 sm:mb-6 flex items-center gap-3 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={directOnly}
          onChange={(e) => setDirectOnly(e.target.checked)}
          className="w-5 h-5 rounded border-orange-300 text-[#FF6B35] focus:ring-orange-200"
        />
        <span className="text-sm sm:text-base font-semibold text-slate-800">
          Vols directs uniquement
        </span>
      </label>

      <DatePresets
        selected={effectivePreset}
        onChange={(preset) => {
          setDatePreset(preset);
          setLocalError(null);
          setShowEmpty(false);
          if (preset !== 'flexible') {
            const generated = withFullDayHours(generateDatesFromPreset(preset));
            setPresetDates(generated);
            onFlexibleDatesChange({ dates_depart: [], dates_retour: [] });
          }
        }}
        onFlexibleClick={() => {
          handleFlexibleClick();
        }}
      />

      {showPresetTimes && effectivePreset && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={springConfig}
          className="mb-6 sm:mb-8"
        >
          <label className="text-base sm:text-lg font-bold text-slate-900 mb-3 sm:mb-4 block">
            {t('search.times')}
          </label>
          <DateWithTimes
            preset={effectivePreset}
            onDatesChange={(dates) => {
              setPresetDates(dates)
              onFlexibleDatesChange(dates)
            }}
            formatDateFr={formatDateFr}
          />
        </motion.div>
      )}

      {showFlexibleDates && (
        <motion.div
          ref={datesSectionRef}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={springConfig}
          className="mb-6 sm:mb-8"
        >
          <label className="text-base sm:text-lg font-bold text-slate-900 mb-3 sm:mb-4 block">
            {t('search.times')}
          </label>
          {hasParentDates ? (
            <p className="text-xs sm:text-sm text-slate-500 mb-3">
              {flexibleDates.dates_depart.length} départ
              {flexibleDates.dates_depart.length > 1 ? 's' : ''} ·{' '}
              {flexibleDates.dates_retour.length} retour
              {flexibleDates.dates_retour.length > 1 ? 's' : ''} chargés depuis l’alerte
            </p>
          ) : null}
          <FlexibleDatesSelector
            flexibleDates={flexibleDates}
            onFlexibleDatesChange={onFlexibleDatesChange}
            formatDateFr={formatDateFr}
          />
        </motion.div>
      )}

      <AdvancedOptions
        datePreset={hasParentDates || effectivePreset === 'flexible' ? 'flexible' : effectivePreset}
        flexibleDates={flexibleDates}
        onFlexibleDatesChange={onFlexibleDatesChange}
        excludedDestinations={excludedDestinations}
        onExcludedDestinationsChange={onExcludedDestinationsChange}
        destinations={destinations}
        loadingDestinations={loadingDestinations}
        onLoadDestinations={onLoadDestinations}
        limiteAllers={limiteAllers}
        onLimiteAllersChange={onLimiteAllersChange}
        formatDateFr={formatDateFr}
        hideFlexibleDates
      />

      {localError && (
        <div className="mt-4 mb-2 p-3 sm:p-4 rounded-2xl border bg-red-50 border-red-200 text-red-700 text-sm sm:text-base">
          {localError}
        </div>
      )}

      {showEmpty && !localError && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 mb-2 p-5 sm:p-6 rounded-2xl border border-line bg-primary-50 text-center"
        >
          <p className="text-base sm:text-lg font-extrabold text-ink">{t('results.noResults')}</p>
          <p className="mt-1.5 text-sm text-muted">{t('results.noResultsHint')}</p>
          <button
            type="button"
            onClick={() => {
              setFormOpen(true)
              requestAnimationFrame(() => {
                budgetSectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                })
              })
            }}
            className="mt-4 inline-flex items-center justify-center rounded-full bg-primary-600 hover:bg-primary-700 text-white font-bold text-sm sm:text-base px-5 py-2.5 min-h-[44px]"
          >
            {t('results.editBudget')}
          </button>
        </motion.div>
      )}

      <div
        className={`sticky bottom-0 z-30 -mx-1 px-1 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-white via-white to-white/90 ${
          showFlexibleDates ? 'mt-3' : 'mt-4 sm:mt-6'
        }`}
      >
        <motion.button
          type="button"
          onClick={handleButtonClick}
          disabled={isSearching}
          whileHover={!isButtonDisabled ? { scale: 1.05 } : {}}
          whileTap={!isButtonDisabled ? { scale: 0.95 } : {}}
          transition={springConfig}
          className={`w-full app-btn-primary rounded-full px-4 sm:px-6 md:px-8 py-3.5 sm:py-5 text-[15px] sm:text-lg md:text-xl font-extrabold min-h-[48px] sm:min-h-[60px]
            ${isButtonDisabled
              ? 'opacity-50 cursor-not-allowed hover:scale-100'
              : ''
            }`}
        >
          {isSearching ? (
            <span>{t('search.inProgress')}</span>
          ) : (
            t('search.launch')
          )}
        </motion.button>
      </div>
    </motion.div>
  );
}
