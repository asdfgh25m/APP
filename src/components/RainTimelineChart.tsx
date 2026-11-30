import { useMemo, useState } from 'react';
import { CloudRain, Clock } from 'lucide-react';
import {
  convertQpfMm,
  convertTemp,
  formatClockTime,
  formatDayLabel,
} from '../services/weatherService';
import type {
  HourlyForecastItem,
  RainTimingAnalysis,
  UnitSystem,
} from '../types/weather';

interface RainTimelineChartProps {
  hours: HourlyForecastItem[];
  analysis: RainTimingAnalysis;
  unitSystem: UnitSystem;
  timeZoneId?: string;
  loading: boolean;
}

export function RainTimelineChart({
  hours,
  analysis,
  unitSystem,
  timeZoneId,
  loading,
}: RainTimelineChartProps) {
  const [horizon, setHorizon] = useState<24 | 48>(24);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const visibleHours = useMemo(() => hours.slice(0, horizon), [hours, horizon]);

  const chartData = useMemo(() => {
    return visibleHours.map((h, idx) => {
      const prob = h.precipitation?.probability?.percent ?? 0;
      const qpfMm =
        h.precipitation?.qpf?.unit === 'INCHES'
          ? (h.precipitation.qpf.quantity || 0) * 25.4
          : h.precipitation?.qpf?.quantity || 0;
      const qpfDisplay = convertQpfMm(qpfMm, unitSystem);
      const tempC = h.temperature?.degrees ?? 0;
      const tempDisplay = convertTemp(tempC, unitSystem);
      return {
        idx,
        timeLabel: formatClockTime(h.interval.startTime, timeZoneId),
        dayLabel: formatDayLabel(h.interval.startTime, timeZoneId),
        prob,
        qpfMm,
        qpfDisplay,
        tempDisplay,
        humidity: h.relativeHumidity ?? 0,
        condition: h.weatherCondition?.description?.text || 'Clear',
      };
    });
  }, [visibleHours, unitSystem, timeZoneId]);

  const maxQpfMm = useMemo(() => {
    const peak = chartData.reduce((acc, d) => Math.max(acc, d.qpfMm), 0);
    return Math.max(2, peak * 1.2);
  }, [chartData]);

  const svgWidth = 880;
  const svgHeight = 220;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const points = useMemo(() => {
    if (chartData.length === 0) return [];
    const stepX = plotW / Math.max(1, chartData.length);
    return chartData.map((d, i) => {
      const x = padLeft + i * stepX + stepX / 2;
      const yProb = padTop + plotH - (d.prob / 100) * plotH;
      const barH = (d.qpfMm / maxQpfMm) * plotH;
      const yBar = padTop + plotH - barH;
      return { x, yProb, yBar, barH, stepX, data: d };
    });
  }, [chartData, plotW, plotH, maxQpfMm]);

  const probPath = useMemo(() => {
    if (points.length === 0) return '';
    return points
      .map(
        (p, i) =>
          `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yProb.toFixed(1)}`
      )
      .join(' ');
  }, [points]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const first = points[0];
    const last = points[points.length - 1];
    return `${probPath} L ${last.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${first.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;
  }, [points, probPath, plotH]);

  const activePoint =
    hoveredIndex !== null && points[hoveredIndex]
      ? points[hoveredIndex]
      : points[0] ?? null;

  const qpfUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
  const tempUnit = unitSystem === 'IMPERIAL' ? '°F' : '°C';

  return (
    <section
      id="forecast"
      aria-labelledby="rain-timeline-heading"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2
            id="rain-timeline-heading"
            className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tracking-tight"
          >
            Hourly Rain Timing &amp; Intensity
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Probability (%) curve paired with expected rainfall accumulation ({qpfUnit}/hr)
          </p>
        </div>

        {/* Interactive Horizon Switcher */}
        <div
          role="group"
          aria-label="Forecast horizon"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => {
              setHorizon(24);
              setHoveredIndex(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              horizon === 24
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Next 24 Hours
          </button>
          <button
            type="button"
            onClick={() => {
              setHorizon(48);
              setHoveredIndex(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              horizon === 48
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Next 48 Hours
          </button>
        </div>
      </div>

      {/* Inspect HUD */}
      {activePoint && !loading && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-lg text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700 dark:text-slate-300">
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {activePoint.data.dayLabel} · {activePoint.data.timeLabel}
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
            <span>{activePoint.data.condition}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            <span className="text-sky-700 dark:text-sky-400 font-semibold">
              {activePoint.data.prob}% chance
            </span>
            <span className="text-slate-700 dark:text-slate-300">
              {activePoint.data.qpfDisplay.toFixed(2)} {qpfUnit}
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {activePoint.data.tempDisplay.toFixed(1)} {tempUnit}
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {activePoint.data.humidity}% RH
            </span>
          </div>
        </div>
      )}

      {/* Chart Body */}
      <div className="mt-4">
        {loading ? (
          <div className="h-[220px] w-full bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-lg animate-pulse flex items-center justify-center text-xs text-slate-400">
            Loading hourly precipitation model...
          </div>
        ) : points.length === 0 ? (
          <div className="h-[220px] w-full bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-lg flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Hourly precipitation data is unavailable for this coordinate.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full min-w-[600px] h-auto select-none cursor-crosshair"
              role="img"
              aria-label="Hourly precipitation probability and rainfall accumulation chart"
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <defs>
                <linearGradient id="rainProbFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines */}
              {[0, 25, 50, 75, 100].map((pct) => {
                const y = padTop + plotH - (pct / 100) * plotH;
                return (
                  <g key={pct}>
                    <line
                      x1={padLeft}
                      x2={svgWidth - padRight}
                      y1={y}
                      y2={y}
                      className="stroke-slate-200 dark:stroke-slate-800"
                      strokeDasharray={pct === 0 ? undefined : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                    >
                      {pct}%
                    </text>
                  </g>
                );
              })}

              {/* 35% Rain Threshold Guide */}
              <line
                x1={padLeft}
                x2={svgWidth - padRight}
                y1={padTop + plotH - 0.35 * plotH}
                y2={padTop + plotH - 0.35 * plotH}
                className="stroke-sky-300 dark:stroke-sky-800"
                strokeDasharray="4 4"
                strokeWidth="1"
              />

              {/* Probability Area + Line */}
              <path d={areaPath} fill="url(#rainProbFill)" />
              <path
                d={probPath}
                fill="none"
                className="stroke-sky-600 dark:stroke-sky-400"
                strokeWidth="2"
                strokeLinejoin="round"
              />

              {/* QPF Rainfall Bars */}
              {points.map((p) => {
                const barWidth = Math.max(4, p.stepX * 0.56);
                return (
                  <rect
                    key={`bar-${p.data.idx}`}
                    x={p.x - barWidth / 2}
                    y={p.yBar}
                    width={barWidth}
                    height={Math.max(0, p.barH)}
                    rx="2"
                    className="fill-sky-700 dark:fill-sky-400"
                    fillOpacity={hoveredIndex === p.data.idx ? 0.85 : 0.45}
                  />
                );
              })}

              {/* X-Axis Hour Labels */}
              {points.map((p) => {
                const interval = horizon === 24 ? 3 : 6;
                if (p.data.idx % interval !== 0) return null;
                return (
                  <text
                    key={`lbl-${p.data.idx}`}
                    x={p.x}
                    y={svgHeight - 8}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                  >
                    {p.data.timeLabel}
                  </text>
                );
              })}

              {/* Active Crosshair */}
              {activePoint && hoveredIndex !== null && (
                <g pointerEvents="none">
                  <line
                    x1={activePoint.x}
                    x2={activePoint.x}
                    y1={padTop}
                    y2={padTop + plotH}
                    className="stroke-slate-900 dark:stroke-slate-200"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.yProb}
                    r="4"
                    className="fill-sky-500 stroke-white dark:stroke-slate-900"
                    strokeWidth="2"
                  />
                </g>
              )}

              {/* Invisible Hit Columns */}
              {points.map((p) => (
                <rect
                  key={`hit-${p.data.idx}`}
                  x={p.x - p.stepX / 2}
                  y={padTop}
                  width={p.stepX}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIndex(p.data.idx)}
                  onClick={() => setHoveredIndex(p.data.idx)}
                />
              ))}
            </svg>
          </div>
        )}
      </div>

      {/* Detected Rain Windows Summary */}
      <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Detected Rain Windows
          </h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Total 48h QPF: {analysis.totalExpectedQpf.toFixed(1)} {analysis.qpfUnit}
          </span>
        </div>

        {analysis.windows.length === 0 ? (
          <div className="py-3 px-4 bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800 rounded-lg text-sm text-slate-600 dark:text-slate-400 flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              No contiguous rain windows (≥35% probability or measurable accumulation) detected over the next 48 hours.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {analysis.windows.slice(0, 6).map((win, idx) => (
              <div
                key={`${win.startTime}-${idx}`}
                className="p-3.5 bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {formatDayLabel(win.startTime, timeZoneId)}
                  </span>
                  <span className="text-xs font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400">
                    {win.peakProbability}% peak
                  </span>
                </div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                  <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>
                    {formatClockTime(win.startTime, timeZoneId)} –{' '}
                    {formatClockTime(win.endTime, timeZoneId)}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                  <span>{win.conditionText}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {win.totalQpf.toFixed(1)} {win.qpfUnit}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {win.hoursCount}h
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
