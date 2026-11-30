import { useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  ChevronDown,
  ChevronUp,
  Play,
  Square,
} from 'lucide-react';
import { convertQpfMm, convertTemp } from '../services/weatherService';
import type {
  BleConnectionStatus,
  BlePacketLogEntry,
  BleScanProfile,
  CurrentWeatherConditions,
  GattCharacteristicSummary,
  RainAlertSettings,
  SensorTelemetrySnapshot,
  UnitSystem,
} from '../types/weather';

interface BluetoothSensorPanelProps {
  currentWeather: CurrentWeatherConditions | null;
  unitSystem: UnitSystem;
  btSupport: { supported: boolean; reason?: string };
  scanProfile: BleScanProfile;
  onChangeScanProfile: (profile: BleScanProfile) => void;
  status: BleConnectionStatus;
  deviceName: string | null;
  errorMsg: string | null;
  latest: SensorTelemetrySnapshot | null;
  history: SensorTelemetrySnapshot[];
  characteristics: GattCharacteristicSummary[];
  packetLog: BlePacketLogEntry[];
  onConnectBluetooth: () => Promise<void>;
  onStartVirtualTest: () => void;
  onDisconnect: () => void;
  alertSettings: RainAlertSettings;
  onToggleAlertEnabled: () => void;
  variant?: 'full' | 'compact';
  onOpenFullConsole?: () => void;
  onOpenAlertsPage?: () => void;
}

export function BluetoothSensorPanel({
  currentWeather,
  unitSystem,
  btSupport,
  scanProfile,
  onChangeScanProfile,
  status,
  deviceName,
  errorMsg,
  latest,
  history,
  characteristics,
  packetLog,
  onConnectBluetooth,
  onStartVirtualTest,
  onDisconnect,
  alertSettings,
  onToggleAlertEnabled,
  variant = 'full',
  onOpenFullConsole,
  onOpenAlertsPage,
}: BluetoothSensorPanelProps) {
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const microclimateInsight = useMemo(() => {
    if (!latest) return null;

    const tempC = latest.temperatureC;
    const hum = latest.humidityPct;
    const pressure = latest.pressureHpa;
    const rainfall = latest.rainfallMm;

    let dewPointC = latest.dewPointC;
    if (
      dewPointC === undefined &&
      tempC !== undefined &&
      hum !== undefined &&
      hum > 0
    ) {
      const a = 17.27;
      const b = 237.7;
      const alpha = (a * tempC) / (b + tempC) + Math.log(hum / 100);
      dewPointC = (b * alpha) / (a - alpha);
    }

    const dewSpread =
      tempC !== undefined && dewPointC !== undefined ? tempC - dewPointC : null;

    const regionalPressure = currentWeather?.airPressure?.meanSeaLevelMillibars;
    const pressureDelta =
      pressure !== undefined && regionalPressure !== undefined
        ? pressure - regionalPressure
        : null;

    let pressureTrend: number | null = null;
    if (history.length >= 3) {
      const firstPres = history[0]?.pressureHpa;
      const lastPres = history[history.length - 1]?.pressureHpa;
      if (firstPres !== undefined && lastPres !== undefined) {
        pressureTrend = lastPres - firstPres;
      }
    }

    let readinessLabel = 'Ambient Nominal';
    if (
      rainfall !== undefined &&
      rainfall >= alertSettings.thresholdMm &&
      alertSettings.enabled
    ) {
      readinessLabel = 'Threshold Exceeded · Alert Triggered';
    } else if (rainfall !== undefined && rainfall > 0.1) {
      readinessLabel = 'Local Rain Detected by Sensor';
    } else if (
      (dewSpread !== null && dewSpread < 2.2) ||
      (pressureTrend !== null && pressureTrend <= -0.6)
    ) {
      readinessLabel = 'High Local Saturation / Rain Front Approaching';
    } else if (hum !== undefined && hum >= 75) {
      readinessLabel = 'Elevated Local Moisture';
    }

    return {
      dewPointC,
      dewSpread,
      pressureDelta,
      pressureTrend,
      readinessLabel,
    };
  }, [latest, currentWeather, history, alertSettings]);

  const sparkPoints = useMemo(() => {
    const vals = history
      .map((h) => h.humidityPct)
      .filter((v): v is number => v !== undefined);
    if (vals.length < 2) return '';
    const min = Math.min(...vals) - 2;
    const max = Math.max(...vals) + 2;
    const span = Math.max(1, max - min);
    return vals
      .map((v, i) => {
        const x = (i / (vals.length - 1)) * 240;
        const y = 44 - ((v - min) / span) * 38;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [history]);

  const isStreaming = status === 'connected' || status === 'virtual-test';
  const tempUnit = unitSystem === 'IMPERIAL' ? '°F' : '°C';
  const rainUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
  const thresholdDisplay = convertQpfMm(alertSettings.thresholdMm, unitSystem);
  const thresholdExceeded =
    latest?.rainfallMm !== undefined &&
    latest.rainfallMm >= alertSettings.thresholdMm;

  return (
    <section
      id="bluetooth-sensor"
      aria-labelledby="bluetooth-heading"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>External Hardware Telemetry</span>
            <span aria-hidden="true">·</span>
            <span>GATT 0x181A &amp; Nordic UART</span>
            <span aria-hidden="true">·</span>
            {isStreaming ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {status === 'virtual-test'
                  ? 'Virtual Test Signal'
                  : 'Streaming Live'}
              </span>
            ) : (
              <span className="text-slate-600 dark:text-slate-400">
                {status === 'scanning' ? 'Scanning BLE...' : 'Disconnected'}
              </span>
            )}
          </div>
          <h2
            id="bluetooth-heading"
            className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tracking-tight"
          >
            {variant === 'compact'
              ? 'Bluetooth Rain Sensor Option'
              : 'Bluetooth Environmental Sensor Console'}
          </h2>
        </div>

        {/* Pairing Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={scanProfile}
            onChange={(e) =>
              onChangeScanProfile(e.target.value as BleScanProfile)
            }
            disabled={isStreaming}
            aria-label="Bluetooth GATT scan profile"
            className="h-10 px-3 text-xs font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600/20 disabled:opacity-60"
          >
            <option value="environmental">Environmental Sensing (0x181A)</option>
            <option value="uart">Nordic UART (ESP32 / Arduino)</option>
            <option value="all">Scan All BLE Devices</option>
          </select>

          {!isStreaming ? (
            <>
              <button
                type="button"
                onClick={() => void onConnectBluetooth()}
                disabled={!btSupport.supported || status === 'scanning'}
                className="h-10 px-4 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Bluetooth className="w-4 h-4" />
                <span>
                  {status === 'scanning' ? 'Pairing...' : 'Pair Bluetooth Sensor'}
                </span>
              </button>

              <button
                type="button"
                onClick={onStartVirtualTest}
                className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Virtual BLE Sensor Test</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onDisconnect}
              className="h-10 px-4 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {status === 'virtual-test' ? (
                <Square className="w-3.5 h-3.5" />
              ) : (
                <BluetoothOff className="w-4 h-4" />
              )}
              <span>
                {status === 'virtual-test'
                  ? 'Stop Virtual Test'
                  : 'Disconnect Sensor'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Capability or Error Banner */}
      {!btSupport.supported && (
        <div className="mt-4 p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-lg text-xs text-amber-900 dark:text-amber-200">
          <span className="font-semibold">Browser Note: </span>
          {btSupport.reason} You can still verify the GATT binary decoder using{' '}
          <span className="font-medium">Virtual BLE Sensor Test</span>.
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-900 dark:text-rose-200">
          <span className="font-semibold">Bluetooth Error: </span>
          {errorMsg}
        </div>
      )}

      {/* Main Sensor Grid */}
      {!latest && !isStreaming ? (
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="lg:col-span-2 p-5 bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 rounded-lg">
            <div className="flex items-start gap-3">
              <BluetoothConnected className="w-5 h-5 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Connect an external rain gauge or atmospheric BLE node
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  Pair any Bluetooth Low Energy weather station broadcasting the standard{' '}
                  <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
                    0x181A
                  </span>{' '}
                  Environmental Sensing service (Temperature, Humidity, Pressure, Rainfall{' '}
                  <span className="font-mono text-xs text-slate-800 dark:text-slate-200">
                    0x2A78
                  </span>
                  ) or a DIY ESP32/Arduino node streaming JSON or CSV over Nordic UART.
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 rounded-lg flex flex-col justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Background Rain Threshold
              </h3>
              <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                Local alerts are{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {alertSettings.enabled ? 'enabled' : 'paused'}
                </strong>{' '}
                at{' '}
                <span className="font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-400">
                  ≥ {thresholdDisplay.toFixed(unitSystem === 'IMPERIAL' ? 2 : 1)}{' '}
                  {rainUnit}
                </span>
                .
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenAlertsPage && (
                <button
                  type="button"
                  onClick={onOpenAlertsPage}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Configure Alerts
                </button>
              )}
              {variant === 'compact' && onOpenFullConsole && (
                <button
                  type="button"
                  onClick={onOpenFullConsole}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Full GATT Console
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {/* Live 4-Metric Sensor Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Sensor Rainfall</span>
                {thresholdExceeded && (
                  <span className="font-mono text-amber-700 dark:text-amber-400 font-semibold">
                    Alert Level
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latest?.rainfallMm !== undefined
                    ? convertQpfMm(latest.rainfallMm, unitSystem).toFixed(2)
                    : '—'}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">
                  {rainUnit}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                {deviceName || 'BLE Sensor'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Local Temperature
              </div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latest?.temperatureC !== undefined
                    ? convertTemp(latest.temperatureC, unitSystem).toFixed(1)
                    : '—'}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">
                  {tempUnit}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {microclimateInsight?.dewPointC !== undefined
                  ? `Dew pt ${convertTemp(microclimateInsight.dewPointC, unitSystem).toFixed(1)} ${tempUnit}`
                  : 'Awaiting reading'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Local Humidity
              </div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latest?.humidityPct !== undefined
                    ? latest.humidityPct.toFixed(1)
                    : '—'}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">
                  %
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {microclimateInsight?.dewSpread !== null &&
                microclimateInsight?.dewSpread !== undefined
                  ? `Spread ΔT ${microclimateInsight.dewSpread.toFixed(1)} °C`
                  : 'Saturation index'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Barometric Pressure
              </div>
              <div className="mt-1.5 flex items-baseline">
                <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {latest?.pressureHpa !== undefined
                    ? latest.pressureHpa.toFixed(1)
                    : '—'}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">
                  hPa
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {microclimateInsight?.pressureTrend !== null &&
                microclimateInsight?.pressureTrend !== undefined
                  ? `Trend ${microclimateInsight.pressureTrend >= 0 ? '+' : ''}${microclimateInsight.pressureTrend.toFixed(2)} hPa`
                  : 'Steady baseline'}
              </div>
            </div>
          </div>

          {/* Background Alert Quick Status Bar (in compact mode) */}
          {variant === 'compact' && (
            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>
                  Background Notification:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {alertSettings.enabled
                      ? `Triggers at ≥ ${thresholdDisplay.toFixed(
                          unitSystem === 'IMPERIAL' ? 2 : 1
                        )} ${rainUnit}`
                      : 'Paused'}
                  </strong>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span>{microclimateInsight?.readinessLabel}</span>
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onToggleAlertEnabled}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {alertSettings.enabled ? 'Pause Alerts' : 'Enable Alerts'}
                </button>
                {onOpenAlertsPage && (
                  <button
                    type="button"
                    onClick={onOpenAlertsPage}
                    className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Alert Rules
                  </button>
                )}
                {onOpenFullConsole && (
                  <button
                    type="button"
                    onClick={onOpenFullConsole}
                    className="h-8 px-3 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-sky-500 whitespace-nowrap shrink-0"
                  >
                    GATT Console
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Full Console Details (Sparkline + GATT Inspector) */}
          {variant === 'full' && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
                <div className="lg:col-span-2 p-4 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>Microclimate Rain Calibration</span>
                    </div>
                    <span className="text-xs font-medium text-sky-700 dark:text-sky-400">
                      {microclimateInsight?.readinessLabel || 'Calibrating...'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    Cross-referencing your external Bluetooth sensor against Google Weather regional telemetry:
                    {microclimateInsight?.pressureDelta !== null &&
                    microclimateInsight?.pressureDelta !== undefined
                      ? ` local pressure is ${microclimateInsight.pressureDelta >= 0 ? '+' : ''}${microclimateInsight.pressureDelta.toFixed(1)} hPa relative to regional sea-level baseline.`
                      : ' awaiting regional pressure baseline.'}
                    {microclimateInsight?.dewSpread !== null &&
                    microclimateInsight?.dewSpread !== undefined
                      ? ` Dew-point spread is ${microclimateInsight.dewSpread.toFixed(1)} °C (condensation & rain likelihood rises sharply below 2.0 °C).`
                      : ''}
                  </p>
                </div>

                <div className="p-4 bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col justify-between">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Humidity Stream</span>
                    <span className="font-mono tabular-nums">
                      {history.length} samples
                    </span>
                  </div>
                  <div className="mt-2 h-11 w-full">
                    {sparkPoints ? (
                      <svg viewBox="0 0 240 46" className="w-full h-full">
                        <path
                          d={sparkPoints}
                          fill="none"
                          className="stroke-sky-600 dark:stroke-sky-400"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                    ) : (
                      <div className="h-full flex items-center text-xs text-slate-400">
                        Collecting samples...
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Expandable GATT Inspector & Packet Log */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setInspectorOpen((v) => !v)}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-950/60 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between"
                >
                  <span>
                    GATT Characteristic Inspector &amp; Packet Log (
                    {characteristics.length} characteristics · {packetLog.length}{' '}
                    packets)
                  </span>
                  {inspectorOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>

                {inspectorOpen && (
                  <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                        Discovered GATT Characteristics
                      </h4>
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
                        {characteristics.length === 0 ? (
                          <div className="p-3 text-xs text-slate-500 dark:text-slate-400">
                            No characteristics discovered.
                          </div>
                        ) : (
                          characteristics.map((c) => (
                            <div
                              key={c.characteristicUuid}
                              className="px-3 py-2 text-xs flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {c.characteristicLabel}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono truncate">
                                  {c.properties.join(' · ')}
                                </div>
                              </div>
                              <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                                {c.lastValueDisplay || '—'}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                        Recent Decoded GATT Frames
                      </h4>
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto font-mono text-[11px]">
                        {packetLog.length === 0 ? (
                          <div className="p-3 text-slate-500 dark:text-slate-400 font-sans">
                            Awaiting incoming GATT notifications...
                          </div>
                        ) : (
                          packetLog.map((entry) => (
                            <div
                              key={entry.id}
                              className="px-3 py-2 flex items-center justify-between gap-3"
                            >
                              <span className="text-slate-600 dark:text-slate-400 truncate">
                                {entry.source}:{' '}
                                <strong className="text-slate-900 dark:text-slate-100">
                                  {entry.summary}
                                </strong>
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {entry.hex}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
