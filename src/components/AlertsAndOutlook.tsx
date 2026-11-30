import { AlertTriangle, CheckCircle2, ExternalLink } from 'lucide-react';
import {
  convertQpfMm,
  convertTemp,
  formatDayLabel,
} from '../services/weatherService';
import type {
  DailyForecastItem,
  PublicWeatherAlert,
  UnitSystem,
} from '../types/weather';

interface AlertsAndOutlookProps {
  alerts: PublicWeatherAlert[];
  dailyForecast: DailyForecastItem[];
  unitSystem: UnitSystem;
  timeZoneId?: string;
  loading: boolean;
  mode?: 'both' | 'alerts' | 'outlook';
}

export function AlertsAndOutlook({
  alerts,
  dailyForecast,
  unitSystem,
  timeZoneId,
  loading,
  mode = 'both',
}: AlertsAndOutlookProps) {
  const tempUnit = unitSystem === 'IMPERIAL' ? '°F' : '°C';
  const qpfUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';

  const showAlerts = mode === 'both' || mode === 'alerts';
  const showOutlook = mode === 'both' || mode === 'outlook';

  return (
    <section
      id="alerts"
      aria-labelledby="alerts-outlook-heading"
      className={
        mode === 'both' ? 'grid grid-cols-1 lg:grid-cols-12 gap-6' : 'space-y-6'
      }
    >
      {/* Active Regional Weather Alerts */}
      {showAlerts && (
      <div
        className={`${
          mode === 'both' ? 'lg:col-span-5' : ''
        } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col`}
      >
        <h2
          id="alerts-outlook-heading"
          className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tracking-tight"
        >
          Regional Weather Alerts
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Official precipitation and severe weather advisories
        </p>

        <div className="mt-4 flex-1">
          {loading ? (
            <div className="h-32 bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded-lg animate-pulse" />
          ) : alerts.length === 0 ? (
            <div className="p-4 bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 rounded-lg flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div className="text-sm text-slate-600 dark:text-slate-300">
                No active severe weather or flood alerts issued for this region.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => (
                <article
                  key={alert.alertId}
                  className="p-4 bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 rounded-lg space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-100">
                      <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                      <span>
                        {alert.alertTitle?.text ||
                          alert.eventType ||
                          'Weather Alert'}
                      </span>
                    </div>
                    {alert.severity && (
                      <span className="text-xs font-mono uppercase text-amber-800 dark:text-amber-300 shrink-0">
                        {alert.severity}
                      </span>
                    )}
                  </div>

                  {alert.areaName && (
                    <div className="text-xs text-amber-900/80 dark:text-amber-200/80">
                      {alert.areaName}
                    </div>
                  )}

                  {alert.description && (
                    <p className="text-xs text-amber-950/90 dark:text-amber-100/90 leading-relaxed line-clamp-4">
                      {alert.description}
                    </p>
                  )}

                  {alert.dataSource?.name && (
                    <div className="pt-1 text-xs text-amber-900 dark:text-amber-200">
                      Source:{' '}
                      {alert.dataSource.authorityUri ? (
                        <a
                          href={alert.dataSource.authorityUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline font-medium inline-flex items-center gap-1 hover:text-amber-950 dark:hover:text-white"
                        >
                          <span>{alert.dataSource.name}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="font-medium">
                          {alert.dataSource.name}
                        </span>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {/* 5-Day Daily Rain Outlook Table */}
      {showOutlook && (
      <div
        className={`${
          mode === 'both' ? 'lg:col-span-7' : ''
        } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6`}
      >
        <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
          5-Day Rain Outlook
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Daytime and overnight precipitation probability and volume
        </p>

        <div className="mt-4 overflow-x-auto">
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-10 bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 rounded animate-pulse"
                />
              ))}
            </div>
          ) : dailyForecast.length === 0 ? (
            <div className="p-4 bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 rounded-lg text-sm text-slate-500 dark:text-slate-400">
              Multi-day forecast unavailable for this location.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Day</th>
                  <th className="py-2.5 px-3">Condition</th>
                  <th className="py-2.5 px-3 text-right">Rain Chance</th>
                  <th className="py-2.5 px-3 text-right">Est. Rain</th>
                  <th className="py-2.5 pl-3 text-right">Low / High</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {dailyForecast.map((day, idx) => {
                  const dayProb =
                    day.daytimeForecast?.precipitation?.probability?.percent ?? 0;
                  const nightProb =
                    day.nighttimeForecast?.precipitation?.probability?.percent ?? 0;
                  const maxProb = Math.max(dayProb, nightProb);

                  const dayQpf =
                    day.daytimeForecast?.precipitation?.qpf?.quantity ?? 0;
                  const nightQpf =
                    day.nighttimeForecast?.precipitation?.qpf?.quantity ?? 0;
                  const totalQpf = convertQpfMm(dayQpf + nightQpf, unitSystem);

                  const minT = convertTemp(
                    day.minTemperature?.degrees ?? 0,
                    unitSystem
                  );
                  const maxT = convertTemp(
                    day.maxTemperature?.degrees ?? 0,
                    unitSystem
                  );

                  const condText =
                    day.daytimeForecast?.weatherCondition?.description?.text ||
                    day.nighttimeForecast?.weatherCondition?.description?.text ||
                    '—';

                  return (
                    <tr
                      key={day.interval.startTime}
                      className="h-11 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {idx === 0
                          ? 'Today'
                          : formatDayLabel(day.interval.startTime, timeZoneId)}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                        {condText}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap">
                        {maxProb}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {totalQpf.toFixed(1)} {qpfUnit}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {minT.toFixed(0)}° / {maxT.toFixed(0)} {tempUnit}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      )}
    </section>
  );
}
