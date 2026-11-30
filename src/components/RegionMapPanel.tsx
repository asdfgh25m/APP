import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  ColorScheme,
  Map as GoogleMapView,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, MapPin, Search, X } from 'lucide-react';
import type {
  CurrentWeatherConditions,
  RegionInfo,
  ThemeMode,
} from '../types/weather';

interface RegionMapPanelProps {
  region: RegionInfo;
  currentWeather: CurrentWeatherConditions | null;
  peakProbability: number;
  isRainingNow: boolean;
  theme: ThemeMode;
  onSelectLocation: (lat: number, lng: number, label?: string) => void;
  onRequestDeviceGps: () => void;
  gpsLoading: boolean;
}

function MapViewportSync({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
  }, [map, lat, lng]);

  return null;
}

export function RegionMapPanel({
  region,
  currentWeather,
  peakProbability,
  isRainingNow,
  theme,
  onSelectLocation,
  onRequestDeviceGps,
  gpsLoading,
}: RegionMapPanelProps) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!placesLib || query.trim().length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        setSearching(true);
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query.trim(),
          sessionToken: sessionTokenRef.current,
        });
        setSuggestions(res.suggestions || []);
        setDropdownOpen(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [placesLib, query]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const loc = place.location;
        if (loc) {
          const label =
            place.displayName ||
            place.formattedAddress ||
            suggestion.placePrediction.text.text;
          onSelectLocation(loc.lat(), loc.lng(), label);
        }
        setQuery('');
        setSuggestions([]);
        setDropdownOpen(false);
        sessionTokenRef.current = null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      }
    },
    [placesLib, onSelectLocation]
  );

  const probNow = currentWeather?.precipitation?.probability?.percent ?? 0;

  return (
    <div
      id="region-map"
      className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
    >
      {/* Map Search & GPS Bar */}
      <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div ref={containerRef} className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              if (suggestions.length > 0) setDropdownOpen(true);
            }}
            placeholder="Search city, district, or region..."
            aria-label="Search region"
            className="w-full h-10 pl-9 pr-8 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSuggestions([]);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {dropdownOpen && (suggestions.length > 0 || searching) && (
            <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-30 max-h-60 overflow-y-auto">
              {searching && suggestions.length === 0 ? (
                <div className="px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                  Searching regions...
                </div>
              ) : (
                <ul role="listbox">
                  {suggestions.map((s, idx) => (
                    <li key={idx}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(s)}
                        className="w-full text-left px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                      >
                        <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                        <span className="truncate">
                          {s.placePrediction?.text.text}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onRequestDeviceGps}
          disabled={gpsLoading}
          className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Crosshair className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          <span>{gpsLoading ? 'Locating...' : 'Device GPS'}</span>
        </button>
      </div>

      {/* Interactive Google Map Canvas */}
      <div className="relative flex-1 min-h-[300px] lg:min-h-[360px] w-full bg-slate-100 dark:bg-slate-950">
        <GoogleMapView
          mapId="DEMO_MAP_ID"
          colorScheme={theme === 'dark' ? ColorScheme.DARK : ColorScheme.LIGHT}
          defaultCenter={{ lat: region.lat, lng: region.lng }}
          defaultZoom={11}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(ev) => {
            const latLng = ev.detail.latLng;
            if (latLng) {
              onSelectLocation(latLng.lat, latLng.lng);
            }
          }}
          style={{ width: '100%', height: '100%' }}
        >
          <MapViewportSync lat={region.lat} lng={region.lng} />
          <AdvancedMarker position={{ lat: region.lat, lng: region.lng }}>
            <div className="flex flex-col items-center">
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white shadow-md border border-slate-700 flex items-center gap-2 text-xs font-mono tabular-nums whitespace-nowrap">
                <span
                  className={
                    isRainingNow
                      ? 'w-2 h-2 rounded-full bg-sky-400'
                      : peakProbability >= 40
                      ? 'w-2 h-2 rounded-full bg-amber-400'
                      : 'w-2 h-2 rounded-full bg-emerald-400'
                  }
                />
                <span>{region.locality || 'Target'}</span>
                <span className="text-slate-400">·</span>
                <span>
                  {isRainingNow ? `${probNow}% now` : `${peakProbability}% peak`}
                </span>
              </div>
              <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-slate-900" />
            </div>
          </AdvancedMarker>
        </GoogleMapView>

        {/* Bottom Map Coordinate Strip */}
        <div className="absolute bottom-3 left-3 right-3 pointer-events-none flex items-center justify-between gap-3">
          <div className="pointer-events-auto bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2 shadow-sm">
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-100">
              {region.lat.toFixed(4)}°, {region.lng.toFixed(4)}°
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              /
            </span>
            <span className="truncate max-w-[200px] sm:max-w-none">
              Click map to sample another point
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
