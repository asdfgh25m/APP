import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  BellRing,
  CloudRain,
  Droplets,
  Gauge,
  LogOut,
  MapPin,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  User,
  Wind,
  X,
} from 'lucide-react';
import { AlertsAndOutlook } from './components/AlertsAndOutlook';
import { AuthModal } from './components/AuthModal';
import { BluetoothSensorPanel } from './components/BluetoothSensorPanel';
import { LocalNotificationPanel } from './components/LocalNotificationPanel';
import { RainHistoryDashboard } from './components/RainHistoryDashboard';
import { RainTimelineChart } from './components/RainTimelineChart';
import { RegionMapPanel } from './components/RegionMapPanel';
import { auth } from './firebase';
import { useBluetoothSensor } from './hooks/useBluetoothSensor';
import {
  deleteRainRecord,
  ensureUserProfile,
  saveRainRecord,
  subscribeToRainRecords,
  updateUserPreferences,
} from './services/firestoreService';
import {
  dispatchLocalNotification,
  getNotificationPermission,
  loadAlertHistory,
  loadAlertSettings,
  registerNotificationServiceWorker,
  requestNotificationPermission,
  saveAlertHistory,
  saveAlertSettings,
  type NotificationPermissionState,
} from './services/notificationService';
import {
  analyzeRainWindows,
  analyzeTodayRainVerdict,
  convertQpfMm,
  convertTemp,
  convertWindKmh,
  fetchCurrentConditions,
  fetchDailyForecast,
  fetchHourlyForecast,
  fetchHourlyHistory,
  fetchMultiDayHistoricalRain,
  fetchPublicAlerts,
  formatClockTime,
  formatCountdown,
  reverseGeocodeRegion,
} from './services/weatherService';
import type {
  AppPage,
  CurrentWeatherConditions,
  DailyForecastItem,
  HistoricalDayRain,
  HourlyForecastItem,
  PublicWeatherAlert,
  RainAlertSettings,
  RainThresholdAlertEvent,
  RegionInfo,
  SavedRainRecord,
  ThemeMode,
  UnitSystem,
  UserProfile,
} from './types/weather';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

const DEFAULT_REGION: RegionInfo = {
  lat: 47.6062,
  lng: -122.3321,
  label: 'Seattle, WA',
  locality: 'Seattle',
  administrativeArea: 'WA',
  country: 'United States',
  source: 'default',
};

const NAV_ITEMS: Array<{ id: AppPage; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'forecast', label: 'Forecast' },
  { id: 'history', label: 'Rain History' },
  { id: 'bluetooth', label: 'Bluetooth' },
  { id: 'alerts', label: 'Alerts' },
];

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('rainpulse-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // ignore
  }
  return 'light';
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('METRIC');
  const [region, setRegion] = useState<RegionInfo>(DEFAULT_REGION);
  const [gpsStatusMessage, setGpsStatusMessage] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [currentWeather, setCurrentWeather] =
    useState<CurrentWeatherConditions | null>(null);
  const [hourlyForecast, setHourlyForecast] = useState<HourlyForecastItem[]>([]);
  const [dailyForecast, setDailyForecast] = useState<DailyForecastItem[]>([]);
  const [alerts, setAlerts] = useState<PublicWeatherAlert[]>([]);
  const [timeZoneId, setTimeZoneId] = useState<string | undefined>(undefined);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Historical weather & archive state
  const [historyRange, setHistoryRange] = useState<7 | 14 | 30>(14);
  const [historyDays, setHistoryDays] = useState<HistoricalDayRain[]>([]);
  const [historyHours, setHistoryHours] = useState<HourlyForecastItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Persistent Bluetooth sensor hook (survives menu navigation across pages)
  const ble = useBluetoothSensor(currentWeather?.temperature?.degrees ?? 16.5);

  // Local Background Notification State
  const [alertSettings, setAlertSettings] =
    useState<RainAlertSettings>(loadAlertSettings);
  const [alertHistory, setAlertHistory] =
    useState<RainThresholdAlertEvent[]>(loadAlertHistory);
  const [permissionState, setPermissionState] =
    useState<NotificationPermissionState>(getNotificationPermission);
  const [swReady, setSwReady] = useState(false);
  const [activeAlertBanner, setActiveAlertBanner] =
    useState<RainThresholdAlertEvent | null>(null);

  const lastAlertTimeRef = useRef<number>(0);
  const latchedAboveThresholdRef = useRef<boolean>(false);
  const lastProcessedTimestampRef = useRef<number>(0);

  // Firebase Auth & Firestore state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [savedRecords, setSavedRecords] = useState<SavedRainRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);

  // Register Service Worker for background local notifications & notification click routing
  useEffect(() => {
    void registerNotificationServiceWorker().then((ok) => {
      setSwReady(ok);
    });

    if ('serviceWorker' in navigator) {
      const handleSwMessage = (event: MessageEvent) => {
        if (event.data?.type === 'NAVIGATE_PAGE' && event.data?.page) {
          setActivePage(event.data.page as AppPage);
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      return () => {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      };
    }
    return undefined;
  }, []);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('rainpulse-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Listen for Tier 1 and Tier 2 Google Maps Platform quota exhaustion events
  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () =>
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Firebase Authentication State Listener
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUserProfile(null);
        setSavedRecords([]);
        setRecordsLoading(false);
        return;
      }

      setRecordsLoading(true);
      try {
        const profile = await ensureUserProfile(
          firebaseUser,
          unitSystem,
          theme
        );
        setUserProfile(profile);
        setUnitSystem(profile.preferredUnits);
        setTheme(profile.preferredTheme);
      } catch (err) {
        console.error('Failed to initialize user profile:', err);
        setRecordsLoading(false);
      }
    });

    return () => unsubscribeAuth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Firestore Real-time Rain Records Listener (gated on authenticated userProfile)
  useEffect(() => {
    if (!userProfile?.uid) return;
    setRecordsLoading(true);

    const unsubscribeRecords = subscribeToRainRecords(
      userProfile.uid,
      (records) => {
        setSavedRecords(records);
        setRecordsLoading(false);
      },
      (err) => {
        console.error('Failed to subscribe to rain records:', err);
        setRecordsLoading(false);
      }
    );

    return () => unsubscribeRecords();
  }, [userProfile?.uid]);

  const handleUpdateAlertSettings = useCallback((next: RainAlertSettings) => {
    setAlertSettings(next);
    saveAlertSettings(next);
    // Reset latch when threshold changes so user immediately gets alerted at new threshold
    latchedAboveThresholdRef.current = false;
  }, []);

  const handleRequestNotificationPermission = useCallback(async () => {
    const res = await requestNotificationPermission();
    setPermissionState(res);
  }, []);

  const triggerRainThresholdNotification = useCallback(
    async (rainfallMm: number, sourceDevice: string) => {
      const now = Date.now();
      const wasBackgrounded =
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden';
      const qpfUnitLabel = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
      const measuredVal = convertQpfMm(rainfallMm, unitSystem).toFixed(
        unitSystem === 'IMPERIAL' ? 2 : 1
      );
      const thresholdVal = convertQpfMm(
        alertSettings.thresholdMm,
        unitSystem
      ).toFixed(unitSystem === 'IMPERIAL' ? 2 : 1);

      const delivery = await dispatchLocalNotification({
        title: `RainPulse Sensor Alert: ${measuredVal} ${qpfUnitLabel} detected`,
        body: `${sourceDevice} in ${region.label} crossed your ≥ ${thresholdVal} ${qpfUnitLabel} rain intensity threshold.`,
        tag: 'rainpulse-sensor-threshold',
        page: 'alerts',
        playSound: alertSettings.soundEnabled,
      });

      const eventRecord: RainThresholdAlertEvent = {
        id: `alt_${now}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        rainfallMm,
        thresholdMm: alertSettings.thresholdMm,
        deviceName: sourceDevice,
        regionLabel: region.label,
        deliveredVia: delivery === 'denied' ? 'in-app' : delivery,
        wasBackgrounded,
      };

      setActiveAlertBanner(eventRecord);
      setAlertHistory((prev) => {
        const next = [eventRecord, ...prev].slice(0, 30);
        saveAlertHistory(next);
        return next;
      });

      if (alertSettings.autoSaveToCloud && userProfile?.uid) {
        try {
          await saveRainRecord(userProfile.uid, {
            regionLabel: region.label,
            latitude: region.lat,
            longitude: region.lng,
            sourceType: 'bluetooth-sensor',
            conditionText: 'Threshold Rain Alert',
            rainProbabilityPct:
              currentWeather?.precipitation?.probability?.percent ?? 100,
            rainfallMm,
            temperatureC:
              ble.latest?.temperatureC ??
              currentWeather?.temperature?.degrees ??
              15,
            humidityPct:
              ble.latest?.humidityPct ??
              currentWeather?.relativeHumidity ??
              85,
            pressureHpa:
              ble.latest?.pressureHpa ??
              currentWeather?.airPressure?.meanSeaLevelMillibars ??
              1010,
            sensorDeviceName: sourceDevice,
            notes: `Auto-logged sensor alert (${rainfallMm.toFixed(1)} mm >= ${alertSettings.thresholdMm.toFixed(1)} mm threshold)`,
          });
        } catch (err) {
          console.error('Failed to auto-log threshold alert to cloud:', err);
        }
      }
    },
    [
      unitSystem,
      alertSettings,
      region,
      userProfile?.uid,
      currentWeather,
      ble.latest,
    ]
  );

  // Continuous Bluetooth Rain Intensity Threshold Evaluator (works in foreground and background)
  useEffect(() => {
    const latest = ble.latest;
    if (!latest || latest.rainfallMm === undefined) return;
    if (latest.timestamp === lastProcessedTimestampRef.current) return;
    lastProcessedTimestampRef.current = latest.timestamp;

    if (!alertSettings.enabled) return;

    const rainfall = latest.rainfallMm;
    const threshold = alertSettings.thresholdMm;

    // 20% hysteresis reset when rainfall subsides below threshold
    if (rainfall < threshold * 0.8) {
      latchedAboveThresholdRef.current = false;
      return;
    }

    if (rainfall >= threshold) {
      const now = Date.now();
      const cooldownMs = alertSettings.cooldownMinutes * 60 * 1000;
      const cooldownElapsed = now - lastAlertTimeRef.current >= cooldownMs;

      if (!latchedAboveThresholdRef.current || cooldownElapsed) {
        latchedAboveThresholdRef.current = true;
        lastAlertTimeRef.current = now;
        void triggerRainThresholdNotification(
          rainfall,
          ble.deviceName || 'Bluetooth Rain Sensor'
        );
      }
    }
  }, [
    ble.latest,
    ble.deviceName,
    alertSettings,
    triggerRainThresholdNotification,
  ]);

  const handleTestImmediateAlert = useCallback(async () => {
    if (permissionState === 'default') {
      const res = await requestNotificationPermission();
      setPermissionState(res);
    }
    const testMm = Number(
      Math.max(alertSettings.thresholdMm + 0.6, 2.1).toFixed(1)
    );
    latchedAboveThresholdRef.current = false;
    lastAlertTimeRef.current = 0;
    ble.injectRainIntensityReading(testMm);
  }, [permissionState, alertSettings.thresholdMm, ble]);

  const handleTriggerSimulatedRainSpike = useCallback(
    (rainfallMm: number) => {
      latchedAboveThresholdRef.current = false;
      lastAlertTimeRef.current = 0;
      ble.injectRainIntensityReading(rainfallMm);
    },
    [ble]
  );

  const handleClearAlertHistory = useCallback(() => {
    setAlertHistory([]);
    saveAlertHistory([]);
    setActiveAlertBanner(null);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      if (userProfile?.uid) {
        void updateUserPreferences(userProfile.uid, unitSystem, next).catch(
          console.error
        );
      }
      return next;
    });
  }, [userProfile?.uid, unitSystem]);

  const handleChangeUnits = useCallback(
    (nextUnits: UnitSystem) => {
      setUnitSystem(nextUnits);
      if (userProfile?.uid) {
        void updateUserPreferences(userProfile.uid, nextUnits, theme).catch(
          console.error
        );
      }
    },
    [userProfile?.uid, theme]
  );

  const loadHistoricalArchive = useCallback(
    async (lat: number, lng: number, days: 7 | 14 | 30) => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const [archiveRes, hourlyHistRes] = await Promise.allSettled([
          fetchMultiDayHistoricalRain(lat, lng, days),
          MAPS_API_KEY
            ? fetchHourlyHistory(lat, lng, MAPS_API_KEY, 24)
            : Promise.resolve({ historyHours: [] }),
        ]);

        if (archiveRes.status === 'fulfilled') {
          setHistoryDays(archiveRes.value);
        } else {
          setHistoryDays([]);
          setHistoryError(
            archiveRes.reason instanceof Error
              ? archiveRes.reason.message
              : 'Unable to load historical daily rainfall.'
          );
        }

        if (hourlyHistRes.status === 'fulfilled') {
          setHistoryHours(hourlyHistRes.value.historyHours);
        } else {
          setHistoryHours([]);
        }
      } finally {
        setHistoryLoading(false);
      }
    },
    []
  );

  const loadWeatherForCoords = useCallback(
    async (
      lat: number,
      lng: number,
      source: RegionInfo['source'],
      explicitLabel?: string,
      accuracyMeters?: number
    ) => {
      if (!MAPS_API_KEY) {
        setWeatherError(
          'Google Maps API key is not configured in this environment.'
        );
        setWeatherLoading(false);
        return;
      }

      setWeatherLoading(true);
      setWeatherError(null);

      void loadHistoricalArchive(lat, lng, historyRange);

      try {
        const [currentRes, hourlyRes, dailyRes, alertsRes, geoRes] =
          await Promise.allSettled([
            fetchCurrentConditions(lat, lng, MAPS_API_KEY, 'METRIC'),
            fetchHourlyForecast(lat, lng, MAPS_API_KEY, 48),
            fetchDailyForecast(lat, lng, MAPS_API_KEY, 5),
            fetchPublicAlerts(lat, lng, MAPS_API_KEY),
            explicitLabel
              ? Promise.resolve(null)
              : reverseGeocodeRegion(lat, lng, MAPS_API_KEY),
          ]);

        if (currentRes.status === 'fulfilled') {
          setCurrentWeather(currentRes.value);
          if (currentRes.value.timeZone?.id) {
            setTimeZoneId(currentRes.value.timeZone.id);
          }
        } else {
          setCurrentWeather(null);
        }

        if (hourlyRes.status === 'fulfilled') {
          setHourlyForecast(hourlyRes.value.forecastHours);
          if (hourlyRes.value.timeZoneId) {
            setTimeZoneId(hourlyRes.value.timeZoneId);
          }
        } else {
          setHourlyForecast([]);
        }

        if (dailyRes.status === 'fulfilled') {
          setDailyForecast(dailyRes.value.forecastDays);
        } else {
          setDailyForecast([]);
        }

        if (alertsRes.status === 'fulfilled') {
          setAlerts(alertsRes.value.weatherAlerts);
        } else {
          setAlerts([]);
        }

        if (
          currentRes.status === 'rejected' &&
          hourlyRes.status === 'rejected'
        ) {
          const msg =
            hourlyRes.reason instanceof Error
              ? hourlyRes.reason.message
              : 'Unable to load regional weather data.';
          setWeatherError(msg);
        }

        const geoData =
          geoRes.status === 'fulfilled' && geoRes.value ? geoRes.value : null;

        setRegion({
          lat,
          lng,
          label:
            explicitLabel ||
            geoData?.label ||
            `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
          locality:
            explicitLabel?.split(',')[0]?.trim() ||
            geoData?.locality ||
            'Selected Area',
          administrativeArea: geoData?.administrativeArea || '',
          country: geoData?.country || '',
          source,
          accuracyMeters,
        });

        setLastUpdated(new Date());
      } catch (err) {
        setWeatherError(
          err instanceof Error
            ? err.message
            : 'Unable to fetch regional forecast.'
        );
      } finally {
        setWeatherLoading(false);
      }
    },
    [historyRange, loadHistoricalArchive]
  );

  const handleChangeHistoryRange = useCallback(
    (days: 7 | 14 | 30) => {
      setHistoryRange(days);
      void loadHistoricalArchive(region.lat, region.lng, days);
    },
    [region.lat, region.lng, loadHistoricalArchive]
  );

  const requestDeviceGps = useCallback(
    (isInitial = false) => {
      if (!('geolocation' in navigator)) {
        if (!isInitial) {
          setGpsStatusMessage(
            'Device geolocation is not supported in this browser.'
          );
        }
        return;
      }

      setGpsLoading(true);
      if (!isInitial) {
        setGpsStatusMessage(null);
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsLoading(false);
          setGpsStatusMessage(null);
          void loadWeatherForCoords(
            pos.coords.latitude,
            pos.coords.longitude,
            'gps',
            undefined,
            pos.coords.accuracy
          );
        },
        (err) => {
          setGpsLoading(false);
          if (isInitial) {
            setGpsStatusMessage(
              'Location access unavailable — showing default region. Use search or Device GPS to update.'
            );
            void loadWeatherForCoords(
              DEFAULT_REGION.lat,
              DEFAULT_REGION.lng,
              'default',
              DEFAULT_REGION.label
            );
          } else {
            setGpsStatusMessage(
              err.code === err.PERMISSION_DENIED
                ? 'Location permission denied. Search for your city or allow location access.'
                : 'Unable to acquire device coordinates right now.'
            );
          }
        },
        {
          enableHighAccuracy: false,
          timeout: 6500,
          maximumAge: 120000,
        }
      );
    },
    [loadWeatherForCoords]
  );

  useEffect(() => {
    requestDeviceGps(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectMapOrSearchLocation = useCallback(
    (lat: number, lng: number, label?: string) => {
      setGpsStatusMessage(null);
      void loadWeatherForCoords(
        lat,
        lng,
        label ? 'search' : 'map-click',
        label
      );
    },
    [loadWeatherForCoords]
  );

  const handleSaveObservation = useCallback(
    async (notes: string) => {
      if (!userProfile?.uid) {
        setAuthModalOpen(true);
        return;
      }

      const hasSensor = Boolean(ble.latest);
      const hasWeather = Boolean(currentWeather);
      const sourceType =
        hasSensor && hasWeather
          ? 'combined'
          : hasSensor
          ? 'bluetooth-sensor'
          : 'regional-api';

      await saveRainRecord(userProfile.uid, {
        regionLabel: region.label,
        latitude: region.lat,
        longitude: region.lng,
        sourceType,
        conditionText:
          currentWeather?.weatherCondition?.description?.text ||
          (ble.latest?.rainfallMm && ble.latest.rainfallMm > 0
            ? 'Sensor Rain Detected'
            : 'Observed'),
        rainProbabilityPct:
          currentWeather?.precipitation?.probability?.percent ?? 0,
        rainfallMm:
          ble.latest?.rainfallMm ??
          currentWeather?.precipitation?.qpf?.quantity ??
          0,
        temperatureC:
          ble.latest?.temperatureC ??
          currentWeather?.temperature?.degrees ??
          15,
        humidityPct:
          ble.latest?.humidityPct ?? currentWeather?.relativeHumidity ?? 50,
        pressureHpa:
          ble.latest?.pressureHpa ??
          currentWeather?.airPressure?.meanSeaLevelMillibars ??
          1013,
        sensorDeviceName: ble.deviceName || '',
        notes,
      });
    },
    [userProfile?.uid, ble.latest, ble.deviceName, currentWeather, region]
  );

  const handleDeleteRecord = useCallback(
    async (recordId: string) => {
      if (!userProfile?.uid) return;
      await deleteRainRecord(userProfile.uid, recordId);
    },
    [userProfile?.uid]
  );

  const rainAnalysis = useMemo(
    () =>
      analyzeRainWindows(
        currentWeather,
        hourlyForecast,
        unitSystem,
        timeZoneId
      ),
    [currentWeather, hourlyForecast, unitSystem, timeZoneId]
  );

  const todayVerdict = useMemo(
    () =>
      analyzeTodayRainVerdict(
        currentWeather,
        hourlyForecast,
        dailyForecast,
        unitSystem,
        timeZoneId
      ),
    [currentWeather, hourlyForecast, dailyForecast, unitSystem, timeZoneId]
  );

  const tempUnit = unitSystem === 'IMPERIAL' ? '°F' : '°C';
  const qpfUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
  const windUnit = unitSystem === 'IMPERIAL' ? 'mph' : 'km/h';

  const currentTempDisplay =
    currentWeather?.temperature?.degrees !== undefined
      ? convertTemp(currentWeather.temperature.degrees, unitSystem).toFixed(1)
      : '—';

  const currentDewDisplay =
    currentWeather?.dewPoint?.degrees !== undefined
      ? convertTemp(currentWeather.dewPoint.degrees, unitSystem).toFixed(1)
      : '—';

  const currentQpfDisplay =
    currentWeather?.precipitation?.qpf?.quantity !== undefined
      ? convertQpfMm(
          currentWeather.precipitation.qpf.quantity,
          unitSystem
        ).toFixed(2)
      : '0.00';

  const currentWindDisplay =
    currentWeather?.wind?.speed?.value !== undefined
      ? convertWindKmh(currentWeather.wind.speed.value, unitSystem).toFixed(0)
      : '—';

  const navigateTo = (page: AppPage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="en" region="US">
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
        {/* Case A Demo Key Quota Notice */}
        {quotaExceeded && (
          <div className="bg-amber-50 dark:bg-amber-950 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 dark:text-amber-50 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Strict 3-Zone Top Bar */}
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="text-lg font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 text-left"
            >
              RainPulse
            </button>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                      isActive
                        ? 'text-slate-900 dark:text-white border-sky-600 dark:border-sky-400 font-semibold'
                        : 'border-transparent hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {userProfile ? (
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  title="Sign out"
                  className="px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <User className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span className="max-w-[130px] truncate">
                    {userProfile.displayName}
                  </span>
                  <LogOut className="w-3.5 h-3.5 text-slate-400" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-sky-600 rounded-lg hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
                className="md:hidden h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200"
              >
                {mobileMenuOpen ? (
                  <X className="w-4 h-4" />
                ) : (
                  <Menu className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Responsive Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-col gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}

        <main
          id="top"
          className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6"
        >
          {/* In-App Banner When Bluetooth Threshold Alert Fires */}
          {activeAlertBanner && (
            <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-950 dark:text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BellRing className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  <strong>Bluetooth Rain Threshold Alert:</strong>{' '}
                  {activeAlertBanner.deviceName} detected{' '}
                  <span className="font-mono font-semibold">
                    {convertQpfMm(
                      activeAlertBanner.rainfallMm,
                      unitSystem
                    ).toFixed(2)}{' '}
                    {qpfUnit}
                  </span>{' '}
                  (threshold ≥{' '}
                  {convertQpfMm(
                    activeAlertBanner.thresholdMm,
                    unitSystem
                  ).toFixed(unitSystem === 'IMPERIAL' ? 2 : 1)}{' '}
                  {qpfUnit}).
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => navigateTo('alerts')}
                  className="font-semibold underline whitespace-nowrap"
                >
                  View Alert Log
                </button>
                <button
                  type="button"
                  onClick={() => setActiveAlertBanner(null)}
                  aria-label="Dismiss alert banner"
                  className="text-amber-700 dark:text-amber-300 hover:opacity-80"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Weather / GPS Inline Feedback */}
          {gpsStatusMessage && (
            <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-4">
              <span>{gpsStatusMessage}</span>
              <button
                type="button"
                onClick={() => requestDeviceGps(false)}
                className="text-sky-700 dark:text-sky-400 font-medium hover:underline whitespace-nowrap shrink-0"
              >
                Retry GPS
              </button>
            </div>
          )}

          {weatherError && (
            <div className="px-4 py-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-4">
              <span>{weatherError}</span>
              <button
                type="button"
                onClick={() =>
                  void loadWeatherForCoords(
                    region.lat,
                    region.lng,
                    region.source,
                    region.label
                  )
                }
                className="font-semibold underline whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Secondary View Context Strip (when not on Home) */}
          {activePage !== 'home' && (
            <div className="px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {region.label}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {region.lat.toFixed(4)}°, {region.lng.toFixed(4)}°
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Today: {todayVerdict.willRainToday ? 'Rain Likely' : 'Dry'} (
                  {todayVerdict.todayPeakProb}% peak)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                      <span>Light</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-slate-600" />
                      <span>Dark</span>
                    </>
                  )}
                </button>
                <div
                  role="group"
                  aria-label="Measurement units"
                  className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => handleChangeUnits('METRIC')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      unitSystem === 'METRIC'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    °C / mm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChangeUnits('IMPERIAL')}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      unitSystem === 'IMPERIAL'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    °F / in
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => navigateTo('home')}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Change Region
                </button>
              </div>
            </div>
          )}

          {/* HOME VIEW: Will It Rain Today + Regional Map + Bluetooth Option */}
          {activePage === 'home' && (
            <>
              <section
                aria-label="Will it rain today and regional map"
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
              >
                {/* Left Verdict Panel: Will It Rain Today? */}
                <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between gap-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-sky-700 dark:text-sky-400">
                        Will It Rain Today?
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {region.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {region.lat.toFixed(4)}°, {region.lng.toFixed(4)}°
                      </span>
                      {lastUpdated && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Updated{' '}
                            {lastUpdated.toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="mt-5 flex items-start gap-3.5">
                      <div className="mt-1 p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 text-sky-700 dark:text-sky-400 shrink-0">
                        {todayVerdict.willRainToday ? (
                          <CloudRain className="w-6 h-6" />
                        ) : (
                          <Sun className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-100 tracking-tight text-balance leading-tight">
                          {weatherLoading
                            ? 'Checking if it will rain today...'
                            : todayVerdict.headline}
                        </h1>
                        <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                          {weatherLoading
                            ? 'Querying hourly precipitation probability and local conditions for today.'
                            : todayVerdict.subline}
                        </p>
                      </div>
                    </div>

                    {/* Quick Deep-Links to Detailed Forecast & History */}
                    <div className="mt-5 flex flex-wrap items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => navigateTo('forecast')}
                        className="font-medium text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap"
                      >
                        View 48h Hourly Forecast →
                      </button>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => navigateTo('history')}
                        className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap"
                      >
                        Previous Days Analysis →
                      </button>
                    </div>
                  </div>

                  {/* Workspace Controls + Current Conditions Bar */}
                  <div className="pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {currentTempDisplay}
                        <span className="text-sm font-normal text-slate-500 dark:text-slate-400 ml-1">
                          {tempUnit}
                        </span>
                      </span>
                      <span className="text-sm text-slate-600 dark:text-slate-300">
                        {currentWeather?.weatherCondition?.description?.text ||
                          (weatherLoading ? 'Loading...' : 'Observed')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleTheme}
                        aria-label={
                          theme === 'dark'
                            ? 'Switch to light mode'
                            : 'Switch to dark mode'
                        }
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {theme === 'dark' ? (
                          <>
                            <Sun className="w-3.5 h-3.5 text-amber-400" />
                            <span>Light</span>
                          </>
                        ) : (
                          <>
                            <Moon className="w-3.5 h-3.5 text-slate-600" />
                            <span>Dark</span>
                          </>
                        )}
                      </button>

                      <div
                        role="group"
                        aria-label="Measurement units"
                        className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg"
                      >
                        <button
                          type="button"
                          onClick={() => handleChangeUnits('METRIC')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            unitSystem === 'METRIC'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          °C / mm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChangeUnits('IMPERIAL')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            unitSystem === 'IMPERIAL'
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                        >
                          °F / in
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void loadWeatherForCoords(
                            region.lat,
                            region.lng,
                            region.source,
                            region.label
                          )
                        }
                        disabled={weatherLoading}
                        aria-label="Refresh weather forecast"
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            weatherLoading ? 'animate-spin' : ''
                          }`}
                        />
                        <span>Refresh</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Interactive Map */}
                <div className="lg:col-span-6">
                  <RegionMapPanel
                    region={region}
                    currentWeather={currentWeather}
                    peakProbability={rainAnalysis.peakProbability}
                    isRainingNow={rainAnalysis.isRainingNow}
                    theme={theme}
                    onSelectLocation={handleSelectMapOrSearchLocation}
                    onRequestDeviceGps={() => requestDeviceGps(false)}
                    gpsLoading={gpsLoading}
                  />
                </div>
              </section>

              {/* 4-Column Today & Regional Telemetry Strip */}
              <section
                aria-label="Regional meteorological indicators"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
              >
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Rain Today Summary</span>
                    <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  </div>
                  <div className="mt-2 text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {todayVerdict.willRainToday ? 'Yes' : 'No'}
                    <span className="text-sm font-normal text-slate-500 dark:text-slate-400 ml-2">
                      {todayVerdict.todayPeakProb}% peak
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Today total: {todayVerdict.todayExpectedQpf.toFixed(1)}{' '}
                    {qpfUnit}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Next Rain Window</span>
                    <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  </div>
                  <div className="mt-2 text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {rainAnalysis.isRainingNow
                      ? 'Active Now'
                      : rainAnalysis.nextRainStart
                      ? formatClockTime(rainAnalysis.nextRainStart, timeZoneId)
                      : 'Clear 48h'}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {rainAnalysis.isRainingNow && rainAnalysis.clearByTime
                      ? `Clears around ${formatClockTime(
                          rainAnalysis.clearByTime,
                          timeZoneId
                        )}`
                      : rainAnalysis.nextRainCountdownMinutes !== null
                      ? formatCountdown(rainAnalysis.nextRainCountdownMinutes)
                      : `${currentQpfDisplay} ${qpfUnit}/h current`}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Humidity &amp; Dew Point</span>
                    <Droplets className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 flex items-baseline">
                    <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {currentWeather?.relativeHumidity ?? '—'}
                    </span>
                    <span className="text-xs font-mono text-slate-400 ml-1">
                      %
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Dew point {currentDewDisplay} {tempUnit}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Pressure &amp; Wind</span>
                    <Gauge className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 flex items-baseline">
                    <span className="text-2xl font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {currentWeather?.airPressure?.meanSeaLevelMillibars !==
                      undefined
                        ? currentWeather.airPressure.meanSeaLevelMillibars.toFixed(
                            0
                          )
                        : '—'}
                    </span>
                    <span className="text-xs font-mono text-slate-400 ml-1.5">
                      hPa
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                    <Wind className="w-3 h-3 text-slate-400" />
                    <span>
                      {currentWindDisplay} {windUnit}{' '}
                      {currentWeather?.wind?.direction?.cardinal
                        ? `· ${currentWeather.wind.direction.cardinal.replace(
                            /_/g,
                            ' '
                          )}`
                        : ''}
                    </span>
                  </div>
                </div>
              </section>

              {/* Bluetooth Sensor Option Right on Home Page */}
              <BluetoothSensorPanel
                currentWeather={currentWeather}
                unitSystem={unitSystem}
                btSupport={ble.btSupport}
                scanProfile={ble.scanProfile}
                onChangeScanProfile={ble.setScanProfile}
                status={ble.status}
                deviceName={ble.deviceName}
                errorMsg={ble.errorMsg}
                latest={ble.latest}
                history={ble.history}
                characteristics={ble.characteristics}
                packetLog={ble.packetLog}
                onConnectBluetooth={ble.connectBluetooth}
                onStartVirtualTest={ble.startVirtualTest}
                onDisconnect={ble.disconnect}
                alertSettings={alertSettings}
                onToggleAlertEnabled={() =>
                  handleUpdateAlertSettings({
                    ...alertSettings,
                    enabled: !alertSettings.enabled,
                  })
                }
                variant="compact"
                onOpenFullConsole={() => navigateTo('bluetooth')}
                onOpenAlertsPage={() => navigateTo('alerts')}
              />
            </>
          )}

          {/* FORECAST VIEW */}
          {activePage === 'forecast' && (
            <>
              <RainTimelineChart
                hours={hourlyForecast}
                analysis={rainAnalysis}
                unitSystem={unitSystem}
                timeZoneId={timeZoneId}
                loading={weatherLoading}
              />

              <AlertsAndOutlook
                alerts={alerts}
                dailyForecast={dailyForecast}
                unitSystem={unitSystem}
                timeZoneId={timeZoneId}
                loading={weatherLoading}
                mode="outlook"
              />
            </>
          )}

          {/* RAIN HISTORY VIEW */}
          {activePage === 'history' && (
            <RainHistoryDashboard
              region={region}
              unitSystem={unitSystem}
              timeZoneId={timeZoneId}
              historyDays={historyDays}
              historyHours={historyHours}
              historyRange={historyRange}
              onChangeHistoryRange={handleChangeHistoryRange}
              historyLoading={historyLoading}
              historyError={historyError}
              userProfile={userProfile}
              savedRecords={savedRecords}
              recordsLoading={recordsLoading}
              currentWeather={currentWeather}
              latestSensor={ble.latest}
              sensorDeviceName={ble.deviceName}
              onSaveRecord={handleSaveObservation}
              onDeleteRecord={handleDeleteRecord}
              onOpenAuth={() => setAuthModalOpen(true)}
            />
          )}

          {/* BLUETOOTH CONSOLE VIEW */}
          {activePage === 'bluetooth' && (
            <>
              <BluetoothSensorPanel
                currentWeather={currentWeather}
                unitSystem={unitSystem}
                btSupport={ble.btSupport}
                scanProfile={ble.scanProfile}
                onChangeScanProfile={ble.setScanProfile}
                status={ble.status}
                deviceName={ble.deviceName}
                errorMsg={ble.errorMsg}
                latest={ble.latest}
                history={ble.history}
                characteristics={ble.characteristics}
                packetLog={ble.packetLog}
                onConnectBluetooth={ble.connectBluetooth}
                onStartVirtualTest={ble.startVirtualTest}
                onDisconnect={ble.disconnect}
                alertSettings={alertSettings}
                onToggleAlertEnabled={() =>
                  handleUpdateAlertSettings({
                    ...alertSettings,
                    enabled: !alertSettings.enabled,
                  })
                }
                variant="full"
                onOpenAlertsPage={() => navigateTo('alerts')}
              />

              <LocalNotificationPanel
                settings={alertSettings}
                onUpdateSettings={handleUpdateAlertSettings}
                permissionState={permissionState}
                swReady={swReady}
                onRequestPermission={handleRequestNotificationPermission}
                onTestImmediateAlert={handleTestImmediateAlert}
                onTriggerSimulatedRainSpike={handleTriggerSimulatedRainSpike}
                alertHistory={alertHistory}
                onClearHistory={handleClearAlertHistory}
                unitSystem={unitSystem}
                bleStatus={ble.status}
                latestSensor={ble.latest}
                userProfile={userProfile}
                compact={true}
                onOpenAlertsPage={() => navigateTo('alerts')}
              />
            </>
          )}

          {/* ALERTS VIEW (Local Background Notifications + Regional Weather Alerts) */}
          {activePage === 'alerts' && (
            <>
              <LocalNotificationPanel
                settings={alertSettings}
                onUpdateSettings={handleUpdateAlertSettings}
                permissionState={permissionState}
                swReady={swReady}
                onRequestPermission={handleRequestNotificationPermission}
                onTestImmediateAlert={handleTestImmediateAlert}
                onTriggerSimulatedRainSpike={handleTriggerSimulatedRainSpike}
                alertHistory={alertHistory}
                onClearHistory={handleClearAlertHistory}
                unitSystem={unitSystem}
                bleStatus={ble.status}
                latestSensor={ble.latest}
                userProfile={userProfile}
                compact={false}
              />

              <AlertsAndOutlook
                alerts={alerts}
                dailyForecast={dailyForecast}
                unitSystem={unitSystem}
                timeZoneId={timeZoneId}
                loading={weatherLoading}
                mode="alerts"
              />
            </>
          )}
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-8">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>RainPulse · Regional Rain Timing &amp; BLE Telemetry</span>
            <span>
              Meteorological &amp; mapping services via Google Maps Platform · Historical archive via Open-Meteo · BLE GATT 0x181A
            </span>
          </div>
        </footer>

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
        />
      </div>
    </APIProvider>
  );
}
