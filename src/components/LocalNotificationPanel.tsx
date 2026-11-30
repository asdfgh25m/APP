import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { NotificationPermissionState } from '../services/notificationService';
import { convertQpfMm } from '../services/weatherService';
import type {
  BleConnectionStatus,
  RainAlertSettings,
  RainThresholdAlertEvent,
  SensorTelemetrySnapshot,
  UnitSystem,
  UserProfile,
} from '../types/weather';

interface LocalNotificationPanelProps {
  settings: RainAlertSettings;
  onUpdateSettings: (next: RainAlertSettings) => void;
  permissionState: NotificationPermissionState;
  swReady: boolean;
  onRequestPermission: () => Promise<void>;
  onTestImmediateAlert: () => Promise<void>;
  onTriggerSimulatedRainSpike: (rainfallMm: number) => void;
  alertHistory: RainThresholdAlertEvent[];
  onClearHistory: () => void;
  unitSystem: UnitSystem;
  bleStatus: BleConnectionStatus;
  latestSensor: SensorTelemetrySnapshot | null;
  userProfile: UserProfile | null;
  compact?: boolean;
  onOpenAlertsPage?: () => void;
}

const PRESETS_MM = [
  { mm: 0.5, label: 'Light Drizzle' },
  { mm: 1.5, label: 'Moderate Rain' },
  { mm: 4.0, label: 'Heavy Rain' },
  { mm: 10.0, label: 'Downpour' },
] as const;

const BG_TEST_WORKER = `
self.onmessage = function(e) {
  const delayMs = (e.data && e.data.delayMs) || 5000;
  setTimeout(() => {
    self.postMessage({ fired: true });
  }, delayMs);
};
`;

export function LocalNotificationPanel({
  settings,
  onUpdateSettings,
  permissionState,
  swReady,
  onRequestPermission,
  onTestImmediateAlert,
  onTriggerSimulatedRainSpike,
  alertHistory,
  onClearHistory,
  unitSystem,
  bleStatus,
  latestSensor,
  userProfile,
  compact = false,
  onOpenAlertsPage,
}: LocalNotificationPanelProps) {
  const [bgCountdown, setBgCountdown] = useState<number | null>(null);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
      }
    };
  }, []);

  const qpfUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
  const thresholdDisplay = convertQpfMm(settings.thresholdMm, unitSystem);
  const currentSensorRainMm = latestSensor?.rainfallMm;
  const isAboveThreshold =
    currentSensorRainMm !== undefined &&
    currentSensorRainMm >= settings.thresholdMm;

  const handleScheduleBackgroundTest = async () => {
    if (permissionState === 'default') {
      await onRequestPermission();
    }
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    setBgCountdown(5);
    setTestFeedback(
      'Switch to another tab or minimize now — a simulated sensor rain spike will fire in 5s.'
    );

    const spikeMm = Number(
      Math.max(settings.thresholdMm + 0.8, 2.0).toFixed(1)
    );

    intervalRef.current = window.setInterval(() => {
      setBgCountdown((prev) => {
        if (prev === null || prev <= 1) {
          if (intervalRef.current !== null) {
            window.clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    try {
      const blob = new Blob([BG_TEST_WORKER], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      URL.revokeObjectURL(url);
      workerRef.current = worker;
      worker.onmessage = () => {
        setBgCountdown(null);
        onTriggerSimulatedRainSpike(spikeMm);
        setTestFeedback(
          `Dispatched ${convertQpfMm(spikeMm, unitSystem).toFixed(2)} ${qpfUnit} sensor spike notification.`
        );
        worker.terminate();
        workerRef.current = null;
      };
      worker.postMessage({ delayMs: 5000 });
    } catch {
      window.setTimeout(() => {
        setBgCountdown(null);
        onTriggerSimulatedRainSpike(spikeMm);
      }, 5000);
    }
  };

  const handleThresholdInputChange = (rawValue: string) => {
    const parsed = Number.parseFloat(rawValue);
    if (Number.isNaN(parsed)) return;
    const mm = unitSystem === 'IMPERIAL' ? parsed * 25.4 : parsed;
    const clamped = Math.min(50, Math.max(0.1, Number(mm.toFixed(2))));
    onUpdateSettings({ ...settings, thresholdMm: clamped });
  };

  return (
    <section
      id="local-notifications"
      aria-labelledby="local-notif-heading"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>Local Background Notification System</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                permissionState === 'granted'
                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                  : permissionState === 'denied'
                  ? 'text-rose-700 dark:text-rose-400 font-medium'
                  : 'text-amber-700 dark:text-amber-400 font-medium'
              }
            >
              {permissionState === 'granted'
                ? 'Browser Permission Granted'
                : permissionState === 'denied'
                ? 'Notifications Blocked in Browser'
                : permissionState === 'unsupported'
                ? 'Notifications Unsupported'
                : 'Permission Needed'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {swReady
                ? 'Background Service Worker Active'
                : 'Window Notification Mode'}
            </span>
          </div>
          <h2
            id="local-notif-heading"
            className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 tracking-tight"
          >
            Bluetooth Rain Intensity Threshold Alerts
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {permissionState !== 'granted' && permissionState !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void onRequestPermission()}
              className="h-10 px-4 rounded-lg bg-sky-600 text-white text-xs font-medium hover:bg-sky-500 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <BellRing className="w-4 h-4" />
              <span>Enable Browser Notifications</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ...settings, enabled: !settings.enabled })
            }
            className={`h-10 px-4 rounded-lg border text-xs font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
              settings.enabled
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
            }`}
          >
            {settings.enabled ? (
              <>
                <Bell className="w-4 h-4" />
                <span>Alerts Active</span>
              </>
            ) : (
              <>
                <BellOff className="w-4 h-4" />
                <span>Alerts Paused</span>
              </>
            )}
          </button>

          {compact && onOpenAlertsPage && (
            <button
              type="button"
              onClick={onOpenAlertsPage}
              className="h-10 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Alert Log ({alertHistory.length})
            </button>
          )}
        </div>
      </div>

      {/* Browser Permission Warning */}
      {permissionState === 'denied' && (
        <div className="mt-4 p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
          <span>
            Browser notifications are currently blocked for this site. Click the lock/site-settings icon in your browser address bar, allow{' '}
            <strong>Notifications</strong>, and reload so background alerts can appear outside the tab.
          </span>
        </div>
      )}

      {/* Threshold Configuration Grid */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Intensity Presets & Fine Threshold */}
        <div className="lg:col-span-7 p-4 sm:p-5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Rain Intensity Trigger Threshold
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Fires a local OS notification when Bluetooth GATT rainfall reaches or exceeds this level, even while the tab is in the background.
              </p>
            </div>
            <div className="font-mono tabular-nums text-xl font-semibold text-sky-700 dark:text-sky-400">
              ≥ {thresholdDisplay.toFixed(unitSystem === 'IMPERIAL' ? 2 : 1)} {qpfUnit}
            </div>
          </div>

          {/* Preset Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PRESETS_MM.map((preset) => {
              const active = Math.abs(settings.thresholdMm - preset.mm) < 0.05;
              const valDisp = convertQpfMm(preset.mm, unitSystem);
              return (
                <button
                  key={preset.mm}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, thresholdMm: preset.mm })
                  }
                  className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                    active
                      ? 'border-sky-600 dark:border-sky-400 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">
                    {preset.label}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    {valDisp.toFixed(unitSystem === 'IMPERIAL' ? 2 : 1)} {qpfUnit}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Slider + Exact Numeric Input */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            <input
              type="range"
              min={0.1}
              max={20}
              step={0.1}
              value={Math.min(20, settings.thresholdMm)}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  thresholdMm: Number(e.target.value),
                })
              }
              aria-label="Rain threshold slider in millimeters"
              className="flex-1 accent-sky-600 dark:accent-sky-400 cursor-pointer"
            />
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={0.1}
                max={50}
                step={unitSystem === 'IMPERIAL' ? 0.02 : 0.1}
                value={Number(
                  thresholdDisplay.toFixed(unitSystem === 'IMPERIAL' ? 2 : 1)
                )}
                onChange={(e) => handleThresholdInputChange(e.target.value)}
                aria-label={`Rain threshold value in ${qpfUnit}`}
                className="w-24 h-9 px-2.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {qpfUnit}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Cooldown, Sound, Cloud Auto-Log & Test Actions */}
        <div className="lg:col-span-5 p-4 sm:p-5 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Alert Cooldown Window
              </span>
              <div
                role="group"
                aria-label="Alert cooldown duration"
                className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg"
              >
                {[1, 5, 15, 30].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, cooldownMinutes: mins })
                    }
                    className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      settings.cooldownMinutes === mins
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Audible Chime on Alert
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    soundEnabled: !settings.soundEnabled,
                  })
                }
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {settings.soundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Sound On</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    <span>Muted</span>
                  </>
                )}
              </button>
            </div>

            {userProfile && (
              <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Auto-log threshold events to Cloud Records
                </span>
                <input
                  type="checkbox"
                  checked={settings.autoSaveToCloud}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      autoSaveToCloud: e.target.checked,
                    })
                  }
                  className="w-4 h-4 accent-sky-600 rounded cursor-pointer"
                />
              </label>
            )}

            {/* Live Sensor Threshold Monitor Line */}
            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Sensor Monitor Status
              </span>
              <span
                className={`font-mono tabular-nums font-medium ${
                  isAboveThreshold
                    ? 'text-amber-700 dark:text-amber-400'
                    : bleStatus === 'connected' || bleStatus === 'virtual-test'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {currentSensorRainMm !== undefined
                  ? `${convertQpfMm(currentSensorRainMm, unitSystem).toFixed(2)} ${qpfUnit} (${isAboveThreshold ? 'Above Threshold' : 'Nominal'})`
                  : bleStatus === 'connected' || bleStatus === 'virtual-test'
                  ? 'Listening for 0x2A78'
                  : 'Connect sensor to monitor'}
              </span>
            </div>
          </div>

          {/* Notification Verification Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => void onTestImmediateAlert()}
              className="h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
            >
              Send Test Alert Now
            </button>
            <button
              type="button"
              onClick={() => void handleScheduleBackgroundTest()}
              disabled={bgCountdown !== null}
              className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>
                {bgCountdown !== null
                  ? `Firing in ${bgCountdown}s...`
                  : 'Test Background Alert (5s)'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {testFeedback && (
        <div className="mt-3 text-xs text-sky-700 dark:text-sky-400 font-medium flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{testFeedback}</span>
        </div>
      )}

      {/* Triggered Local Alert History (Shown in Full Mode or when alerts exist) */}
      {!compact && (
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Triggered Sensor Threshold Log
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Local record of Bluetooth rain readings that crossed your configured intensity threshold
              </p>
            </div>
            {alertHistory.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Log</span>
              </button>
            )}
          </div>

          {alertHistory.length === 0 ? (
            <div className="p-4 bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 rounded-lg text-xs text-slate-500 dark:text-slate-400">
              No threshold alerts triggered yet. Pair a Bluetooth sensor or run Virtual BLE Sensor Test, or use &ldquo;Test Background Alert (5s)&rdquo; above to verify delivery while backgrounded.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-4">Time</th>
                    <th className="py-2 px-3">Sensor &amp; Region</th>
                    <th className="py-2 px-3 text-right">Measured</th>
                    <th className="py-2 px-3 text-right">Threshold</th>
                    <th className="py-2 pl-3 text-right">Delivery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {alertHistory.map((ev) => (
                    <tr key={ev.id} className="h-10">
                      <td className="py-2 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {new Date(ev.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="py-2 px-3">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {ev.deviceName}
                        </span>
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {ev.regionLabel}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
                        {convertQpfMm(ev.rainfallMm, unitSystem).toFixed(2)} {qpfUnit}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        ≥ {convertQpfMm(ev.thresholdMm, unitSystem).toFixed(2)} {qpfUnit}
                      </td>
                      <td className="py-2 pl-3 text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {ev.wasBackgrounded ? 'Background' : 'Active'} ·{' '}
                        {ev.deliveredVia === 'service-worker'
                          ? 'OS Worker'
                          : ev.deliveredVia === 'window'
                          ? 'Browser'
                          : 'In-App'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
