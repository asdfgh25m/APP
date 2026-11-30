export type UnitSystem = 'METRIC' | 'IMPERIAL';
export type ThemeMode = 'light' | 'dark';
export type AppPage = 'home' | 'forecast' | 'history' | 'bluetooth' | 'alerts';

export interface RainAlertSettings {
  enabled: boolean;
  thresholdMm: number;
  cooldownMinutes: number;
  soundEnabled: boolean;
  autoSaveToCloud: boolean;
}

export interface RainThresholdAlertEvent {
  id: string;
  timestamp: number;
  rainfallMm: number;
  thresholdMm: number;
  deviceName: string;
  regionLabel: string;
  deliveredVia: 'service-worker' | 'window' | 'in-app';
  wasBackgrounded: boolean;
}

export interface TodayRainVerdict {
  willRainToday: boolean;
  isRainingNow: boolean;
  headline: string;
  subline: string;
  todayPeakProb: number;
  todayExpectedQpf: number;
  qpfUnit: string;
  nextTodayRainStart: string | null;
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface RegionInfo {
  lat: number;
  lng: number;
  label: string;
  locality: string;
  administrativeArea: string;
  country: string;
  source: 'gps' | 'search' | 'map-click' | 'default';
  accuracyMeters?: number;
}

export interface TemperatureReading {
  degrees: number;
  unit: 'CELSIUS' | 'FAHRENHEIT';
}

export interface PrecipitationReading {
  probability: {
    percent: number;
    type?: string;
  };
  qpf: {
    quantity: number;
    unit: 'MILLIMETERS' | 'INCHES';
  };
}

export interface WeatherCondition {
  iconBaseUri?: string;
  description?: {
    text: string;
    languageCode?: string;
  };
  type?: string;
}

export interface WindReading {
  direction?: {
    degrees?: number;
    cardinal?: string;
  };
  speed?: {
    value: number;
    unit: string;
  };
  gust?: {
    value: number;
    unit: string;
  };
}

export interface CurrentWeatherConditions {
  currentTime: string;
  timeZone?: { id: string };
  isDaytime?: boolean;
  weatherCondition?: WeatherCondition;
  temperature?: TemperatureReading;
  feelsLikeTemperature?: TemperatureReading;
  dewPoint?: TemperatureReading;
  relativeHumidity?: number;
  uvIndex?: number;
  precipitation?: PrecipitationReading;
  thunderstormProbability?: number;
  airPressure?: {
    meanSeaLevelMillibars?: number;
  };
  wind?: WindReading;
  visibility?: {
    distance?: number;
    unit?: string;
  };
  cloudCover?: number;
  currentConditionsHistory?: {
    qpf?: {
      quantity: number;
      unit: string;
    };
  };
}

export interface HourlyForecastItem {
  interval: {
    startTime: string;
    endTime: string;
  };
  displayDateTime?: {
    year: number;
    month: number;
    day: number;
    hours: number;
    utcOffset?: string;
  };
  isDaytime?: boolean;
  weatherCondition?: WeatherCondition;
  temperature?: TemperatureReading;
  feelsLikeTemperature?: TemperatureReading;
  dewPoint?: TemperatureReading;
  relativeHumidity?: number;
  precipitation?: PrecipitationReading;
  thunderstormProbability?: number;
  airPressure?: {
    meanSeaLevelMillibars?: number;
  };
  wind?: WindReading;
  cloudCover?: number;
}

export interface DayForecastPart {
  weatherCondition?: WeatherCondition;
  relativeHumidity?: number;
  precipitation?: PrecipitationReading;
  thunderstormProbability?: number;
  wind?: WindReading;
  cloudCover?: number;
}

export interface DailyForecastItem {
  interval: {
    startTime: string;
    endTime: string;
  };
  displayDate: {
    year: number;
    month: number;
    day: number;
  };
  daytimeForecast?: DayForecastPart;
  nighttimeForecast?: DayForecastPart;
  maxTemperature?: TemperatureReading;
  minTemperature?: TemperatureReading;
  sunEvents?: {
    sunriseTime?: string;
    sunsetTime?: string;
  };
}

export interface PublicWeatherAlert {
  alertId: string;
  alertTitle?: {
    text: string;
    languageCode?: string;
  };
  eventType?: string;
  areaName?: string;
  description?: string;
  severity?: string;
  certainty?: string;
  urgency?: string;
  instruction?: string[];
  safetyRecommendations?: Array<{
    directive?: string;
    subtext?: string;
  }>;
  startTime?: string;
  expirationTime?: string;
  dataSource?: {
    publisher?: string;
    name?: string;
    authorityUri?: string;
  };
}

export interface RainWindow {
  startTime: string;
  endTime: string;
  peakProbability: number;
  totalQpf: number;
  peakRate: number;
  qpfUnit: string;
  conditionText: string;
  hoursCount: number;
}

export interface RainTimingAnalysis {
  isRainingNow: boolean;
  nextRainStart: string | null;
  nextRainCountdownMinutes: number | null;
  clearByTime: string | null;
  peakProbability: number;
  peakProbabilityTime: string | null;
  totalExpectedQpf: number;
  qpfUnit: string;
  windows: RainWindow[];
  verdictHeadline: string;
  verdictSubline: string;
}

export interface HistoricalDayRain {
  date: string; // YYYY-MM-DD
  precipitationMm: number;
  rainMm: number;
  precipitationHours: number;
  maxTempC: number;
  minTempC: number;
  maxProbabilityPct: number;
}

export interface RainHistoryAnalysis {
  totalRainfallMm: number;
  rainyDaysCount: number;
  totalDays: number;
  wettestDay: HistoricalDayRain | null;
  meanRainyDayMm: number;
  longestDryStreakDays: number;
  totalRainHours: number;
}

export type BleScanProfile = 'environmental' | 'uart' | 'all';

export type BleConnectionStatus =
  | 'disconnected'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'virtual-test'
  | 'error';

export interface SensorTelemetrySnapshot {
  timestamp: number;
  temperatureC?: number;
  humidityPct?: number;
  pressureHpa?: number;
  rainfallMm?: number;
  dewPointC?: number;
  windSpeedMs?: number;
  batteryPct?: number;
  rawText?: string;
}

export interface GattCharacteristicSummary {
  serviceUuid: string;
  serviceLabel: string;
  characteristicUuid: string;
  characteristicLabel: string;
  properties: string[];
  lastValueDisplay?: string;
  lastHex?: string;
  subscribed: boolean;
}

export interface BlePacketLogEntry {
  id: string;
  timestamp: number;
  source: string;
  summary: string;
  hex: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  authProvider: 'google' | 'phone';
  preferredUnits: UnitSystem;
  preferredTheme: ThemeMode;
}

export interface SavedRainRecord {
  id: string;
  uid: string;
  regionLabel: string;
  latitude: number;
  longitude: number;
  sourceType: 'regional-api' | 'bluetooth-sensor' | 'combined';
  conditionText: string;
  rainProbabilityPct: number;
  rainfallMm: number;
  temperatureC: number;
  humidityPct: number;
  pressureHpa: number;
  sensorDeviceName: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}
