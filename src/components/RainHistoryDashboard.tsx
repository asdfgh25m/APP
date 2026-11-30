import { useMemo, useState } from 'react';
import {
  BarChart3,
  Bluetooth,
  BookmarkPlus,
  Calendar,
  CloudRain,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  analyzeHistoricalRain,
  convertQpfMm,
  convertTemp,
  formatClockTime,
} from '../services/weatherService';
import type {
  CurrentWeatherConditions,
  HistoricalDayRain,
  HourlyForecastItem,
  RegionInfo,
  SavedRainRecord,
  SensorTelemetrySnapshot,
  UnitSystem,
  UserProfile,
} from '../types/weather';

interface RainHistoryDashboardProps {
  region: RegionInfo;
  unitSystem: UnitSystem;
  timeZoneId?: string;
  historyDays: HistoricalDayRain[];
  historyHours: HourlyForecastItem[];
  historyRange: 7 | 14 | 30;
  onChangeHistoryRange: (days: 7 | 14 | 30) => void;
  historyLoading: boolean;
  historyError: string | null;
  userProfile: UserProfile | null;
  savedRecords: SavedRainRecord[];
  recordsLoading: boolean;
  currentWeather: CurrentWeatherConditions | null;
  latestSensor: SensorTelemetrySnapshot | null;
  sensorDeviceName: string | null;
  onSaveRecord: (notes: string) => Promise<void>;
  onDeleteRecord: (recordId: string) => Promise<void>;
  onOpenAuth: () => void;
}

export function RainHistoryDashboard({
  region,
  unitSystem,
  timeZoneId,
  historyDays,
  historyHours,
  historyRange,
  onChangeHistoryRange,
  historyLoading,
  historyError,
  userProfile,
  savedRecords,
  recordsLoading,
  currentWeather,
  latestSensor,
  sensorDeviceName,
  onSaveRecord,
  onDeleteRecord,
  onOpenAuth,
}: RainHistoryDashboardProps) {
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [recordFilter, setRecordFilter] = useState<'all' | 'sensor' | 'regional'>('all');

  const analysis = useMemo(() => analyzeHistoricalRain(historyDays), [historyDays]);

  const qpfUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
  const tempUnit = unitSystem === 'IMPERIAL' ? '°F' : '°C';

  // SVG Chart Geometry for Multi-Day Historical Rainfall + Cumulative Accumulation
  const svgWidth = 880;
  const svgHeight = 230;
  const padLeft = 44;
  const padRight = 44;
  const padTop = 20;
  const padBottom = 34;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const chartBars = useMemo(() => {
    if (historyDays.length === 0) return [];
    const maxDaily = Math.max(
      5,
      ...historyDays.map((d) => d.precipitationMm)
    ) * 1.15;

    let runningSum = 0;
    const totals = historyDays.map((d) => {
      runningSum += d.precipitationMm;
      return runningSum;
    });
    const maxCum = Math.max(5, runningSum * 1.12);

    const stepX = plotW / historyDays.length;
    return historyDays.map((d, idx) => {
      const x = padLeft + idx * stepX + stepX / 2;
      const barH = (d.precipitationMm / maxDaily) * plotH;
      const yBar = padTop + plotH - barH;
      const yCum = padTop + plotH - (totals[idx] / maxCum) * plotH;
      return {
        idx,
        x,
        stepX,
        yBar,
        barH,
        yCum,
        cumMm: totals[idx],
        day: d,
        maxDaily,
        maxCum,
      };
    });
  }, [historyDays, plotW, plotH]);

  const cumLinePath = useMemo(() => {
    if (chartBars.length === 0) return '';
    return chartBars
      .map((b, i) => `${i === 0 ? 'M' : 'L'} ${b.x.toFixed(1)} ${b.yCum.toFixed(1)}`)
      .join(' ');
  }, [chartBars]);

  const activeBar =
    hoveredDayIdx !== null && chartBars[hoveredDayIdx]
      ? chartBars[hoveredDayIdx]
      : chartBars[chartBars.length - 1] ?? null;

  const filteredRecords = useMemo(() => {
    if (recordFilter === 'sensor') {
      return savedRecords.filter(
        (r) => r.sourceType === 'bluetooth-sensor' || r.sourceType === 'combined'
      );
    }
    if (recordFilter === 'regional') {
      return savedRecords.filter((r) => r.sourceType === 'regional-api');
    }
    return savedRecords;
  }, [savedRecords, recordFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) {
      onOpenAuth();
      return;
    }
    setSaving(true);
    setSaveFeedback(null);
    try {
      await onSaveRecord(noteInput);
      setNoteInput('');
      setSaveFeedback('Observation archived to your account.');
      window.setTimeout(() => setSaveFeedback(null), 3500);
    } catch (err) {
      setSaveFeedback(
        err instanceof Error ? err.message : 'Unable to save observation.'
      );
    } finally {
      setSaving(false);
    }
  };

  const past24hTotalMm = useMemo(() => {
    return historyHours.reduce((acc, h) => {
      const q = h.precipitation?.qpf?.quantity ?? 0;
      return acc + q;
    }, 0);
  }, [historyHours]);

  return (
    <section
      id="history"
      aria-labelledby="history-dashboard-heading"
      className="space-y-6"
    >
      {/* Historical Analysis Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2
              id="history-dashboard-heading"
              className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tracking-tight"
            >
              Previous Days Rain Analysis &amp; History
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Daily rainfall accumulation, rainy-day frequency, and cumulative trend for {region.label}
            </p>
          </div>

          <div
            role="group"
            aria-label="Historical analysis window"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto"
          >
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => {
                  setHoveredDayIdx(null);
                  onChangeHistoryRange(days);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  historyRange === days
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {days} Days
              </button>
            ))}
          </div>
        </div>

        {/* 4-Metric Statistical Summary */}
        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {historyRange}-Day Cumulative Rain
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {convertQpfMm(analysis.totalRainfallMm, unitSystem).toFixed(1)}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">
                {qpfUnit}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {analysis.totalRainHours.toFixed(0)}h total precipitation
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Rainy Days Frequency
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {analysis.rainyDaysCount}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">
                / {analysis.totalDays || historyRange} days
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {analysis.totalDays > 0
                ? `${Math.round((analysis.rainyDaysCount / analysis.totalDays) * 100)}% wet-day ratio`
                : 'Calculating'}
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Wettest Single Day
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {analysis.wettestDay
                  ? convertQpfMm(analysis.wettestDay.precipitationMm, unitSystem).toFixed(1)
                  : '0.0'}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">
                {qpfUnit}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {analysis.wettestDay ? analysis.wettestDay.date : '—'}
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Mean Rain Intensity &amp; Dry Spell
            </div>
            <div className="mt-1.5 flex items-baseline">
              <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {convertQpfMm(analysis.meanRainyDayMm, unitSystem).toFixed(1)}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">
                {qpfUnit}/wet day
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Max dry streak: {analysis.longestDryStreakDays}d
            </div>
          </div>
        </div>

        {/* Active Day Inspection HUD */}
        {activeBar && !historyLoading && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-lg text-xs">
            <div className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300">
              <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {activeBar.day.date}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span>
                {activeBar.day.precipitationHours > 0
                  ? `${activeBar.day.precipitationHours}h rainfall`
                  : 'Dry day'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
              <span className="text-sky-700 dark:text-sky-400 font-semibold">
                Day: {convertQpfMm(activeBar.day.precipitationMm, unitSystem).toFixed(1)} {qpfUnit}
              </span>
              <span className="text-amber-700 dark:text-amber-400">
                Cumulative: {convertQpfMm(activeBar.cumMm, unitSystem).toFixed(1)} {qpfUnit}
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {convertTemp(activeBar.day.minTempC, unitSystem).toFixed(0)}° /{' '}
                {convertTemp(activeBar.day.maxTempC, unitSystem).toFixed(0)} {tempUnit}
              </span>
            </div>
          </div>
        )}

        {/* Historical Daily Bar + Cumulative Trend SVG Graph */}
        <div className="mt-4">
          {historyError ? (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-800 dark:text-rose-200">
              {historyError}
            </div>
          ) : historyLoading ? (
            <div className="h-[230px] w-full bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-lg animate-pulse flex items-center justify-center text-xs text-slate-400">
              Loading historical rainfall archive...
            </div>
          ) : chartBars.length === 0 ? (
            <div className="h-[230px] w-full bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-lg flex items-center justify-center text-sm text-slate-500">
              Historical rainfall records unavailable.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full min-w-[600px] h-auto select-none cursor-crosshair"
                role="img"
                aria-label="Multi-day historical daily rainfall bars and cumulative accumulation line"
                onMouseLeave={() => setHoveredDayIdx(null)}
              >
                {/* Horizontal gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = padTop + plotH - ratio * plotH;
                  const maxD = chartBars[0]?.maxDaily ?? 10;
                  const maxC = chartBars[0]?.maxCum ?? 10;
                  const leftVal = convertQpfMm(maxD * ratio, unitSystem).toFixed(1);
                  const rightVal = convertQpfMm(maxC * ratio, unitSystem).toFixed(0);
                  return (
                    <g key={ratio}>
                      <line
                        x1={padLeft}
                        x2={svgWidth - padRight}
                        y1={y}
                        y2={y}
                        className="stroke-slate-200 dark:stroke-slate-800"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        strokeWidth="1"
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                      >
                        {leftVal}
                      </text>
                      <text
                        x={svgWidth - padRight + 8}
                        y={y + 3.5}
                        textAnchor="start"
                        className="fill-amber-600 dark:fill-amber-400 text-[10px] font-mono"
                      >
                        {rightVal}
                      </text>
                    </g>
                  );
                })}

                {/* Daily Rainfall Bars */}
                {chartBars.map((b) => {
                  const barW = Math.max(6, Math.min(26, b.stepX * 0.62));
                  const isActive = hoveredDayIdx === b.idx;
                  return (
                    <rect
                      key={`hist-bar-${b.day.date}`}
                      x={b.x - barW / 2}
                      y={b.yBar}
                      width={barW}
                      height={Math.max(1, b.barH)}
                      rx="2"
                      className={
                        isActive
                          ? 'fill-sky-600 dark:fill-sky-400'
                          : 'fill-sky-600/65 dark:fill-sky-500/65'
                      }
                    />
                  );
                })}

                {/* Cumulative Rainfall Line */}
                <path
                  d={cumLinePath}
                  fill="none"
                  className="stroke-amber-600 dark:stroke-amber-400"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />

                {/* X-axis dates */}
                {chartBars.map((b) => {
                  const step = historyRange === 7 ? 1 : historyRange === 14 ? 2 : 5;
                  if (b.idx % step !== 0 && b.idx !== chartBars.length - 1) return null;
                  return (
                    <text
                      key={`hist-lbl-${b.day.date}`}
                      x={b.x}
                      y={svgHeight - 10}
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                    >
                      {b.day.date.slice(5)}
                    </text>
                  );
                })}

                {/* Crosshair */}
                {activeBar && hoveredDayIdx !== null && (
                  <g pointerEvents="none">
                    <line
                      x1={activeBar.x}
                      x2={activeBar.x}
                      y1={padTop}
                      y2={padTop + plotH}
                      className="stroke-slate-900 dark:stroke-slate-200"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={activeBar.x}
                      cy={activeBar.yCum}
                      r="4"
                      className="fill-amber-500 stroke-white dark:stroke-slate-900"
                      strokeWidth="2"
                    />
                  </g>
                )}

                {/* Hit targets */}
                {chartBars.map((b) => (
                  <rect
                    key={`hist-hit-${b.day.date}`}
                    x={b.x - b.stepX / 2}
                    y={padTop}
                    width={b.stepX}
                    height={plotH}
                    fill="transparent"
                    onMouseEnter={() => setHoveredDayIdx(b.idx)}
                    onClick={() => setHoveredDayIdx(b.idx)}
                  />
                ))}
              </svg>
            </div>
          )}

          {/* Legend & Past 24h Google Weather History Strip */}
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-600/75 dark:bg-sky-500/75" />
                <span>Daily Rain ({qpfUnit})</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-600 dark:bg-amber-400" />
                <span>Cumulative Total ({qpfUnit})</span>
              </span>
            </div>
            {historyHours.length > 0 && (
              <span className="font-mono tabular-nums">
                Last 24h observed ({formatClockTime(historyHours[0].interval.startTime, timeZoneId)}–Now):{' '}
                {convertQpfMm(past24hTotalMm, unitSystem).toFixed(1)} {qpfUnit}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Personal Saved Rain & Bluetooth Sensor Records (Firestore) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
              <BarChart3 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Personal Cloud Archive</span>
              <span aria-hidden="true">·</span>
              <span>
                {userProfile
                  ? `${userProfile.displayName} (${userProfile.authProvider === 'phone' ? 'Mobile' : 'Google'})`
                  : 'Sign in to persist across sessions'}
              </span>
            </div>
            <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              Saved Rain &amp; Sensor Records
            </h3>
          </div>

          <div
            role="group"
            aria-label="Filter saved records"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start lg:self-auto"
          >
            {(
              [
                { key: 'all', label: 'All Logs' },
                { key: 'sensor', label: 'Bluetooth Sensor' },
                { key: 'regional', label: 'Regional Forecast' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRecordFilter(opt.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  recordFilter === opt.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Save Observation Form */}
        <form
          onSubmit={handleSave}
          className="mt-4 p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col md:flex-row items-stretch md:items-center gap-3"
        >
          <div className="flex-1 min-w-0">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              maxLength={280}
              placeholder={
                latestSensor
                  ? `Log ${region.label} + ${sensorDeviceName || 'Bluetooth sensor'} reading (optional note)...`
                  : `Add optional field note for ${region.label} snapshot...`
              }
              aria-label="Observation note"
              className="w-full h-10 px-3.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600/20 focus:border-sky-600"
            />
          </div>
          <button
            type="submit"
            disabled={saving || (!currentWeather && !latestSensor)}
            className="h-10 px-4 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>
              {!userProfile
                ? 'Sign In to Save Record'
                : saving
                ? 'Saving...'
                : 'Save Current Observation'}
            </span>
          </button>
        </form>

        {saveFeedback && (
          <div className="mt-3 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
            {saveFeedback}
          </div>
        )}

        {/* Records Table or Sign-In / Empty State */}
        <div className="mt-4">
          {!userProfile ? (
            <div className="p-6 bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <UserCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Create an account to store personal rain &amp; sensor records
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Sign in with Google or your Mobile Number to save regional precipitation snapshots and external Bluetooth rain gauge logs.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="h-10 px-4 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In / Create Account
              </button>
            </div>
          ) : recordsLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-11 bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded animate-pulse"
                />
              ))}
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="p-6 bg-slate-50 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 rounded-lg text-sm text-slate-500 dark:text-slate-400 flex items-center gap-3">
              <CloudRain className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                No saved rain records yet. Click &ldquo;Save Current Observation&rdquo; above to log regional or Bluetooth sensor conditions.
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Timestamp</th>
                    <th className="py-2.5 px-3">Region &amp; Source</th>
                    <th className="py-2.5 px-3 text-right">Rain</th>
                    <th className="py-2.5 px-3 text-right">Temp / RH</th>
                    <th className="py-2.5 px-3 text-right">Pressure</th>
                    <th className="py-2.5 px-3">Note</th>
                    <th className="py-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {filteredRecords.map((rec) => (
                    <tr
                      key={rec.id}
                      className="h-11 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 pr-4 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {new Date(rec.createdAtMs).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                          {rec.regionLabel}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          {rec.sourceType !== 'regional-api' && (
                            <Bluetooth className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                          )}
                          <span>
                            {rec.sourceType === 'combined'
                              ? `Sensor (${rec.sensorDeviceName || 'BLE'}) + Forecast`
                              : rec.sourceType === 'bluetooth-sensor'
                              ? `Sensor (${rec.sensorDeviceName || 'BLE'})`
                              : rec.conditionText}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-sky-700 dark:text-sky-400">
                          {convertQpfMm(rec.rainfallMm, unitSystem).toFixed(2)} {qpfUnit}
                        </span>
                        <div className="text-[11px] text-slate-400">
                          {rec.rainProbabilityPct}% prob
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {convertTemp(rec.temperatureC, unitSystem).toFixed(1)} {tempUnit} · {rec.humidityPct.toFixed(0)}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {rec.pressureHpa.toFixed(0)} hPa
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-600 dark:text-slate-400 max-w-[200px] truncate">
                        {rec.notes || '—'}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => void onDeleteRecord(rec.id)}
                          aria-label={`Delete record from ${rec.regionLabel}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
