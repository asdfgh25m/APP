import type {
  AppPage,
  RainAlertSettings,
  RainThresholdAlertEvent,
} from '../types/weather';

const SETTINGS_STORAGE_KEY = 'rainpulse-alert-settings';
const HISTORY_STORAGE_KEY = 'rainpulse-alert-history';

export const DEFAULT_ALERT_SETTINGS: RainAlertSettings = {
  enabled: true,
  thresholdMm: 1.5,
  cooldownMinutes: 5,
  soundEnabled: true,
  autoSaveToCloud: false,
};

export type NotificationPermissionState =
  | NotificationPermission
  | 'unsupported';

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const result = await Notification.requestPermission();
  return result;
}

export async function registerNotificationServiceWorker(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !window.isSecureContext
  ) {
    return false;
  }
  try {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return true;
  } catch (err) {
    console.warn('Service worker registration skipped:', err);
    return false;
  }
}

export function playAlertChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    osc1.frequency.setValueAtTime(880, now + 0.12);
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.44);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Browser autoplay policy may block audio if user hasn't interacted
  }
}

export interface LocalNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  page?: AppPage;
  playSound?: boolean;
}

export async function dispatchLocalNotification(
  payload: LocalNotificationPayload
): Promise<'service-worker' | 'window' | 'denied'> {
  if (payload.playSound) {
    playAlertChime();
  }

  const perm = getNotificationPermission();
  if (perm !== 'granted') {
    return 'denied';
  }

  // Prefer ServiceWorkerRegistration.showNotification so alerts display reliably
  // when the tab is backgrounded, minimized, or on Android Chrome.
  if ('serviceWorker' in navigator && window.isSecureContext) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) =>
          window.setTimeout(() => resolve(null), 1200)
        ),
      ]);

      if (reg) {
        if (reg.active) {
          reg.active.postMessage({
            type: 'SHOW_RAIN_NOTIFICATION',
            payload: {
              title: payload.title,
              body: payload.body,
              tag: payload.tag || 'rainpulse-sensor-threshold',
              data: { page: payload.page || 'alerts' },
            },
          });
          return 'service-worker';
        }

        await reg.showNotification(payload.title, {
          body: payload.body,
          icon: '/icon.svg',
          badge: '/icon.svg',
          tag: payload.tag || 'rainpulse-sensor-threshold',
          data: { page: payload.page || 'alerts' },
        });
        return 'service-worker';
      }
    } catch {
      // Fall through to window Notification fallback
    }
  }

  try {
    const notif = new Notification(payload.title, {
      body: payload.body,
      icon: '/icon.svg',
      tag: payload.tag || 'rainpulse-sensor-threshold',
    });
    notif.onclick = () => {
      window.focus();
      notif.close();
    };
    return 'window';
  } catch {
    return 'denied';
  }
}

export function loadAlertSettings(): RainAlertSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_ALERT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<RainAlertSettings>;
    return {
      enabled:
        typeof parsed.enabled === 'boolean'
          ? parsed.enabled
          : DEFAULT_ALERT_SETTINGS.enabled,
      thresholdMm:
        typeof parsed.thresholdMm === 'number' &&
        Number.isFinite(parsed.thresholdMm) &&
        parsed.thresholdMm >= 0.1 &&
        parsed.thresholdMm <= 100
          ? parsed.thresholdMm
          : DEFAULT_ALERT_SETTINGS.thresholdMm,
      cooldownMinutes:
        typeof parsed.cooldownMinutes === 'number' &&
        [1, 5, 15, 30].includes(parsed.cooldownMinutes)
          ? parsed.cooldownMinutes
          : DEFAULT_ALERT_SETTINGS.cooldownMinutes,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_ALERT_SETTINGS.soundEnabled,
      autoSaveToCloud:
        typeof parsed.autoSaveToCloud === 'boolean'
          ? parsed.autoSaveToCloud
          : DEFAULT_ALERT_SETTINGS.autoSaveToCloud,
    };
  } catch {
    return DEFAULT_ALERT_SETTINGS;
  }
}

export function saveAlertSettings(settings: RainAlertSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function loadAlertHistory(): RainThresholdAlertEvent[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as RainThresholdAlertEvent[]).slice(0, 30)
      : [];
  } catch {
    return [];
  }
}

export function saveAlertHistory(events: RainThresholdAlertEvent[]): void {
  try {
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(events.slice(0, 30))
    );
  } catch {
    // ignore storage errors
  }
}
