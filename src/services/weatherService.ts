import type {
  CurrentWeatherConditions,
  DailyForecastItem,
  HistoricalDayRain,
  HourlyForecastItem,
  PublicWeatherAlert,
  RainHistoryAnalysis,
  RainTimingAnalysis,
  RainWindow,
  TodayRainVerdict,
  UnitSystem,
} from '../types/weather';

const SOLUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

interface GmpErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

async function fetchGmpJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    method: 'GET',
    headers,
  });

  if (response.status === 429) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }

  const rawText = await response.text();
  let parsed: (T & GmpErrorPayload) | null = null;
  try {
    parsed = rawText ? (JSON.parse(rawText) as T & GmpErrorPayload) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const apiStatus = parsed?.error?.status;
    if (apiStatus === 'RESOURCE_EXHAUSTED' || response.status === 429) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
    throw new Error(parsed?.error?.message || `Weather service error (${response.status})`);
  }

  if (!parsed) {
    throw new Error('Empty response received from weather service.');
  }

  return parsed;
}

export async function fetchCurrentConditions(
  lat: number,
  lng: number,
  apiKey: string,
  unitsSystem: UnitSystem = 'METRIC'
): Promise<CurrentWeatherConditions> {
  const url = new URL('https://weather.googleapis.com/v1/currentConditions:lookup');
  url.searchParams.append('key', apiKey);
  url.searchParams.append('location.latitude', String(lat));
  url.searchParams.append('location.longitude', String(lng));
  url.searchParams.append('unitsSystem', unitsSystem);

  return fetchGmpJson<CurrentWeatherConditions>(url.toString(), {
    'X-Goog-Maps-Solution-ID': SOLUTION_ID,
  });
}

export async function fetchHourlyForecast(
  lat: number,
  lng: number,
  apiKey: string,
  totalHours = 48
): Promise<{ forecastHours: HourlyForecastItem[]; timeZoneId?: string }> {
  const allHours: HourlyForecastItem[] = [];
  let pageToken: string | null = null;
  let timeZoneId: string | undefined;
  let guard = 0;

  do {
    const url = new URL('https://weather.googleapis.com/v1/forecast/hours:lookup');
    url.searchParams.append('key', apiKey);
    url.searchParams.append('location.latitude', String(lat));
    url.searchParams.append('location.longitude', String(lng));
    url.searchParams.append('hours', String(totalHours));
    url.searchParams.append('pageSize', '24');
    if (pageToken) {
      url.searchParams.append('pageToken', pageToken);
    }

    const data = await fetchGmpJson<{
      forecastHours?: HourlyForecastItem[];
      timeZone?: { id?: string };
      nextPageToken?: string;
    }>(url.toString(), {
      'X-Goog-Maps-Solution-ID': SOLUTION_ID,
    });

    if (data.timeZone?.id) {
      timeZoneId = data.timeZone.id;
    }
    if (Array.isArray(data.forecastHours)) {
      allHours.push(...data.forecastHours);
    }
    pageToken = data.nextPageToken || null;
    guard += 1;
  } while (pageToken && allHours.length < totalHours && guard < 4);

  return {
    forecastHours: allHours.slice(0, totalHours),
    timeZoneId,
  };
}

export async function fetchDailyForecast(
  lat: number,
  lng: number,
  apiKey: string,
  days = 5
): Promise<{ forecastDays: DailyForecastItem[]; timeZoneId?: string }> {
  const url = new URL('https://weather.googleapis.com/v1/forecast/days:lookup');
  url.searchParams.append('key', apiKey);
  url.searchParams.append('location.latitude', String(lat));
  url.searchParams.append('location.longitude', String(lng));
  url.searchParams.append('days', String(days));
  url.searchParams.append('pageSize', String(days));

  const data = await fetchGmpJson<{
    forecastDays?: DailyForecastItem[];
    timeZone?: { id?: string };
  }>(url.toString(), {
    'X-Goog-Maps-Solution-ID': SOLUTION_ID,
  });

  return {
    forecastDays: Array.isArray(data.forecastDays) ? data.forecastDays : [],
    timeZoneId: data.timeZone?.id,
  };
}

export async function fetchPublicAlerts(
  lat: number,
  lng: number,
  apiKey: string
): Promise<{ weatherAlerts: PublicWeatherAlert[]; regionCode?: string }> {
  const url = new URL('https://weather.googleapis.com/v1/publicAlerts:lookup');
  url.searchParams.append('key', apiKey);
  url.searchParams.append('location.latitude', String(lat));
  url.searchParams.append('location.longitude', String(lng));
  url.searchParams.append('languageCode', 'en');

  const data = await fetchGmpJson<{
    weatherAlerts?: PublicWeatherAlert[];
    regionCode?: string;
  }>(url.toString(), {
    'X-Goog-Maps-Solution-ID': SOLUTION_ID,
  });

  return {
    weatherAlerts: Array.isArray(data.weatherAlerts) ? data.weatherAlerts : [],
    regionCode: data.regionCode,
  };
}

export interface ReverseGeocodeSummary {
  label: string;
  locality: string;
  administrativeArea: string;
  country: string;
}

export async function reverseGeocodeRegion(
  lat: number,
  lng: number,
  apiKey: string
): Promise<ReverseGeocodeSummary> {
  const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
  url.searchParams.append('location.latitude', String(lat));
  url.searchParams.append('location.longitude', String(lng));
  url.searchParams.append('languageCode', 'en');

  const data = await fetchGmpJson<{
    results?: Array<{
      formattedAddress?: string;
      addressComponents?: Array<{
        longText?: string;
        shortText?: string;
        types?: string[];
      }>;
    }>;
  }>(url.toString(), {
    'Content-Type': 'application/json',
    'X-Goog-Api-Key': apiKey,
    'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
    'X-Goog-Maps-Solution-ID': SOLUTION_ID,
  });

  const first = data.results?.[0];
  const components = first?.addressComponents ?? [];
  const findComp = (type: string) =>
    components.find((c) => c.types?.includes(type))?.longText ||
    components.find((c) => c.types?.includes(type))?.shortText ||
    '';

  const locality =
    findComp('locality') ||
    findComp('sublocality') ||
    findComp('administrative_area_level_2') ||
    'Selected Region';
  const adminShort =
    components.find((c) => c.types?.includes('administrative_area_level_1'))?.shortText ||
    findComp('administrative_area_level_1');
  const country = findComp('country');

  const labelParts = [locality, adminShort || country].filter(Boolean);
  return {
    label: labelParts.length > 0 ? labelParts.join(', ') : first?.formattedAddress || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
    locality,
    administrativeArea: adminShort,
    country,
  };
}

export function isRainConditionType(conditionType?: string): boolean {
  if (!conditionType) return false;
  const upper = conditionType.toUpperCase();
  return (
    upper.includes('RAIN') ||
    upper.includes('DRIZZLE') ||
    upper.includes('SHOWER') ||
    upper.includes('THUNDERSTORM') ||
    upper.includes('SLEET')
  );
}

export function convertTemp(degreesC: number, units: UnitSystem): number {
  return units === 'IMPERIAL' ? (degreesC * 9) / 5 + 32 : degreesC;
}

export function convertQpfMm(mm: number, units: UnitSystem): number {
  return units === 'IMPERIAL' ? mm / 25.4 : mm;
}

export function convertWindKmh(kmh: number, units: UnitSystem): number {
  return units === 'IMPERIAL' ? kmh * 0.621371 : kmh;
}

export function formatClockTime(isoTime: string, timeZoneId?: string): string {
  try {
    const date = new Date(isoTime);
    return new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timeZoneId || undefined,
    }).format(date);
  } catch {
    return isoTime.slice(11, 16);
  }
}

export function formatDayLabel(isoTime: string, timeZoneId?: string): string {
  try {
    const date = new Date(isoTime);
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: timeZoneId || undefined,
    }).format(date);
  } catch {
    return isoTime.slice(0, 10);
  }
}

export function formatCountdown(minutes: number): string {
  if (minutes <= 0) return 'Now';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `In ${mins}m`;
  if (mins === 0) return `In ${hrs}h`;
  return `In ${hrs}h ${mins}m`;
}

export function analyzeRainWindows(
  current: CurrentWeatherConditions | null,
  hours: HourlyForecastItem[],
  unitSystem: UnitSystem,
  timeZoneId?: string
): RainTimingAnalysis {
  const qpfUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
  const nowMs = Date.now();

  const currentQpfMm =
    current?.precipitation?.qpf?.unit === 'INCHES'
      ? (current.precipitation.qpf.quantity || 0) * 25.4
      : current?.precipitation?.qpf?.quantity || 0;

  const isRainingNow =
    currentQpfMm > 0.05 ||
    isRainConditionType(current?.weatherCondition?.type) ||
    (current?.precipitation?.probability?.percent ?? 0) >= 65;

  const isRainHour = (h: HourlyForecastItem) => {
    const prob = h.precipitation?.probability?.percent ?? 0;
    const qpf = h.precipitation?.qpf?.quantity ?? 0;
    const cond = h.weatherCondition?.type;
    return prob >= 35 || qpf >= 0.1 || isRainConditionType(cond);
  };

  const windows: RainWindow[] = [];
  let activeWindow: {
    startTime: string;
    endTime: string;
    peakProb: number;
    totalQpfMm: number;
    peakRateMm: number;
    conditionText: string;
    hoursCount: number;
  } | null = null;

  let peakProbability = current?.precipitation?.probability?.percent ?? 0;
  let peakProbabilityTime: string | null = current?.currentTime ?? null;
  let totalQpfMm = 0;

  for (const h of hours) {
    const prob = h.precipitation?.probability?.percent ?? 0;
    const qpfMm =
      h.precipitation?.qpf?.unit === 'INCHES'
        ? (h.precipitation.qpf.quantity || 0) * 25.4
        : h.precipitation?.qpf?.quantity || 0;
    totalQpfMm += qpfMm;

    if (prob > peakProbability) {
      peakProbability = prob;
      peakProbabilityTime = h.interval.startTime;
    }

    if (isRainHour(h)) {
      const condText = h.weatherCondition?.description?.text || 'Rain';
      if (!activeWindow) {
        activeWindow = {
          startTime: h.interval.startTime,
          endTime: h.interval.endTime,
          peakProb: prob,
          totalQpfMm: qpfMm,
          peakRateMm: qpfMm,
          conditionText: condText,
          hoursCount: 1,
        };
      } else {
        activeWindow.endTime = h.interval.endTime;
        activeWindow.peakProb = Math.max(activeWindow.peakProb, prob);
        activeWindow.totalQpfMm += qpfMm;
        if (qpfMm >= activeWindow.peakRateMm) {
          activeWindow.peakRateMm = qpfMm;
          activeWindow.conditionText = condText;
        }
        activeWindow.hoursCount += 1;
      }
    } else if (activeWindow) {
      windows.push({
        startTime: activeWindow.startTime,
        endTime: activeWindow.endTime,
        peakProbability: activeWindow.peakProb,
        totalQpf: convertQpfMm(activeWindow.totalQpfMm, unitSystem),
        peakRate: convertQpfMm(activeWindow.peakRateMm, unitSystem),
        qpfUnit,
        conditionText: activeWindow.conditionText,
        hoursCount: activeWindow.hoursCount,
      });
      activeWindow = null;
    }
  }

  if (activeWindow) {
    windows.push({
      startTime: activeWindow.startTime,
      endTime: activeWindow.endTime,
      peakProbability: activeWindow.peakProb,
      totalQpf: convertQpfMm(activeWindow.totalQpfMm, unitSystem),
      peakRate: convertQpfMm(activeWindow.peakRateMm, unitSystem),
      qpfUnit,
      conditionText: activeWindow.conditionText,
      hoursCount: activeWindow.hoursCount,
    });
  }

  const firstWindow = windows[0] ?? null;
  const nextRainStart = isRainingNow ? (current?.currentTime ?? firstWindow?.startTime ?? null) : (firstWindow?.startTime ?? null);
  const nextRainCountdownMinutes =
    isRainingNow
      ? 0
      : firstWindow
      ? Math.max(0, Math.round((new Date(firstWindow.startTime).getTime() - nowMs) / 60000))
      : null;

  const clearByTime = isRainingNow && firstWindow ? firstWindow.endTime : null;

  let verdictHeadline = 'No rain expected in the next 48 hours';
  let verdictSubline = `Peak precipitation probability is ${peakProbability}% across the forecast window.`;

  if (isRainingNow) {
    const cond = current?.weatherCondition?.description?.text || 'Precipitation';
    if (clearByTime) {
      verdictHeadline = `Raining now — clearing around ${formatClockTime(clearByTime, timeZoneId)}`;
      verdictSubline = `${cond} active in your region. Expected accumulation ${convertQpfMm(firstWindow?.totalQpf ? (unitSystem === 'IMPERIAL' ? firstWindow.totalQpf * 25.4 : firstWindow.totalQpf) : currentQpfMm, unitSystem).toFixed(1)} ${qpfUnit}.`;
    } else {
      verdictHeadline = `${cond} occurring now`;
      verdictSubline = `Current probability ${current?.precipitation?.probability?.percent ?? 0}% with tapering conditions ahead.`;
    }
  } else if (firstWindow) {
    const startClock = formatClockTime(firstWindow.startTime, timeZoneId);
    const endClock = formatClockTime(firstWindow.endTime, timeZoneId);
    const countdown = nextRainCountdownMinutes !== null ? formatCountdown(nextRainCountdownMinutes) : '';
    verdictHeadline = `Rain expected at ${startClock}`;
    verdictSubline = `${countdown} · ${firstWindow.conditionText} window ${startClock}–${endClock} (${firstWindow.peakProbability}% peak chance, ${firstWindow.totalQpf.toFixed(1)} ${qpfUnit}).`;
  }

  return {
    isRainingNow,
    nextRainStart,
    nextRainCountdownMinutes,
    clearByTime,
    peakProbability,
    peakProbabilityTime,
    totalExpectedQpf: convertQpfMm(totalQpfMm, unitSystem),
    qpfUnit,
    windows,
    verdictHeadline,
    verdictSubline,
  };
}

function getLocalDateKey(isoOrDate: string | Date, timeZoneId?: string): string {
  try {
    const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: timeZoneId || undefined,
    }).format(d);
  } catch {
    return typeof isoOrDate === 'string'
      ? isoOrDate.slice(0, 10)
      : isoOrDate.toISOString().slice(0, 10);
  }
}

export function analyzeTodayRainVerdict(
  current: CurrentWeatherConditions | null,
  hours: HourlyForecastItem[],
  dailyForecast: DailyForecastItem[],
  unitSystem: UnitSystem,
  timeZoneId?: string
): TodayRainVerdict {
  const qpfUnit = unitSystem === 'IMPERIAL' ? 'in' : 'mm';
  const todayKey = getLocalDateKey(
    current?.currentTime ? new Date(current.currentTime) : new Date(),
    timeZoneId
  );

  const todayHours = hours.filter(
    (h) => getLocalDateKey(h.interval.startTime, timeZoneId) === todayKey
  );

  const currentQpfMm =
    current?.precipitation?.qpf?.unit === 'INCHES'
      ? (current.precipitation.qpf.quantity || 0) * 25.4
      : current?.precipitation?.qpf?.quantity || 0;

  const isRainingNow =
    currentQpfMm > 0.05 ||
    isRainConditionType(current?.weatherCondition?.type) ||
    (current?.precipitation?.probability?.percent ?? 0) >= 65;

  let todayPeakProb = current?.precipitation?.probability?.percent ?? 0;
  let todayTotalMm = 0;
  let nextTodayRainStart: string | null = null;
  let firstRainEnd: string | null = null;
  let inFirstRainWindow = false;

  for (const h of todayHours) {
    const prob = h.precipitation?.probability?.percent ?? 0;
    const qpfMm =
      h.precipitation?.qpf?.unit === 'INCHES'
        ? (h.precipitation.qpf.quantity || 0) * 25.4
        : h.precipitation?.qpf?.quantity || 0;
    todayTotalMm += qpfMm;
    if (prob > todayPeakProb) {
      todayPeakProb = prob;
    }

    const rainy =
      prob >= 35 || qpfMm >= 0.1 || isRainConditionType(h.weatherCondition?.type);
    if (rainy) {
      if (!nextTodayRainStart) {
        nextTodayRainStart = h.interval.startTime;
        firstRainEnd = h.interval.endTime;
        inFirstRainWindow = true;
      } else if (inFirstRainWindow) {
        firstRainEnd = h.interval.endTime;
      }
    } else if (inFirstRainWindow) {
      inFirstRainWindow = false;
    }
  }

  // Also check Today's daily forecast summary as fallback if remaining hours are few
  const todayDaily = dailyForecast[0];
  const dailyDayProb =
    todayDaily?.daytimeForecast?.precipitation?.probability?.percent ?? 0;
  const dailyNightProb =
    todayDaily?.nighttimeForecast?.precipitation?.probability?.percent ?? 0;
  if (todayHours.length === 0) {
    todayPeakProb = Math.max(todayPeakProb, dailyDayProb, dailyNightProb);
    const dayQpf = todayDaily?.daytimeForecast?.precipitation?.qpf?.quantity ?? 0;
    const nightQpf =
      todayDaily?.nighttimeForecast?.precipitation?.qpf?.quantity ?? 0;
    todayTotalMm = Math.max(todayTotalMm, dayQpf + nightQpf);
  }

  const expectedDisplay = convertQpfMm(todayTotalMm, unitSystem);
  const willRainToday =
    isRainingNow || nextTodayRainStart !== null || todayPeakProb >= 40;

  let headline = 'No — dry conditions expected today';
  let subline = `Peak precipitation chance today is ${todayPeakProb}% with ${expectedDisplay.toFixed(1)} ${qpfUnit} expected.`;

  if (isRainingNow) {
    const cond = current?.weatherCondition?.description?.text || 'Rain';
    headline = firstRainEnd
      ? `Yes — ${cond.toLowerCase()} now until ~${formatClockTime(firstRainEnd, timeZoneId)}`
      : `Yes — ${cond.toLowerCase()} occurring right now`;
    subline = `Currently ${current?.precipitation?.probability?.percent ?? todayPeakProb}% chance · ${expectedDisplay.toFixed(1)} ${qpfUnit} expected over the rest of today.`;
  } else if (nextTodayRainStart) {
    const startClock = formatClockTime(nextTodayRainStart, timeZoneId);
    const endClock = firstRainEnd
      ? formatClockTime(firstRainEnd, timeZoneId)
      : null;
    headline = `Yes — rain expected today at ${startClock}`;
    subline = endClock
      ? `Rain window ${startClock}–${endClock} · ${todayPeakProb}% peak probability today (${expectedDisplay.toFixed(1)} ${qpfUnit} total).`
      : `${todayPeakProb}% peak probability today · ${expectedDisplay.toFixed(1)} ${qpfUnit} expected.`;
  } else if (willRainToday) {
    headline = `Possible rain later today (${todayPeakProb}% chance)`;
    subline = `Scattered showers possible today with ${expectedDisplay.toFixed(1)} ${qpfUnit} estimated accumulation.`;
  }

  return {
    willRainToday,
    isRainingNow,
    headline,
    subline,
    todayPeakProb,
    todayExpectedQpf: expectedDisplay,
    qpfUnit,
    nextTodayRainStart,
  };
}

export async function fetchHourlyHistory(
  lat: number,
  lng: number,
  apiKey: string,
  hours = 24
): Promise<{ historyHours: HourlyForecastItem[]; timeZoneId?: string }> {
  const url = new URL('https://weather.googleapis.com/v1/history/hours:lookup');
  url.searchParams.append('key', apiKey);
  url.searchParams.append('location.latitude', String(lat));
  url.searchParams.append('location.longitude', String(lng));
  url.searchParams.append('hours', String(hours));
  url.searchParams.append('pageSize', String(hours));

  const data = await fetchGmpJson<{
    historyHours?: HourlyForecastItem[];
    timeZone?: { id?: string };
  }>(url.toString(), {
    'X-Goog-Maps-Solution-ID': SOLUTION_ID,
  });

  const ordered = Array.isArray(data.historyHours)
    ? [...data.historyHours].reverse()
    : [];

  return {
    historyHours: ordered,
    timeZoneId: data.timeZone?.id,
  };
}

export async function fetchMultiDayHistoricalRain(
  lat: number,
  lng: number,
  days: 7 | 14 | 30 = 14
): Promise<HistoricalDayRain[]> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.append('latitude', String(lat));
  url.searchParams.append('longitude', String(lng));
  url.searchParams.append('past_days', String(days));
  url.searchParams.append('forecast_days', '0');
  url.searchParams.append(
    'daily',
    'precipitation_sum,rain_sum,precipitation_hours,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  );
  url.searchParams.append('timezone', 'auto');

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(`Historical archive unavailable (${response.status})`);
  }

  const data = (await response.json()) as {
    daily?: {
      time?: string[];
      precipitation_sum?: Array<number | null>;
      rain_sum?: Array<number | null>;
      precipitation_hours?: Array<number | null>;
      temperature_2m_max?: Array<number | null>;
      temperature_2m_min?: Array<number | null>;
      precipitation_probability_max?: Array<number | null>;
    };
  };

  const times = data.daily?.time ?? [];
  return times.map((date, idx) => ({
    date,
    precipitationMm: Number(data.daily?.precipitation_sum?.[idx] ?? 0),
    rainMm: Number(data.daily?.rain_sum?.[idx] ?? 0),
    precipitationHours: Number(data.daily?.precipitation_hours?.[idx] ?? 0),
    maxTempC: Number(data.daily?.temperature_2m_max?.[idx] ?? 0),
    minTempC: Number(data.daily?.temperature_2m_min?.[idx] ?? 0),
    maxProbabilityPct: Number(data.daily?.precipitation_probability_max?.[idx] ?? 0),
  }));
}

export function analyzeHistoricalRain(
  days: HistoricalDayRain[]
): RainHistoryAnalysis {
  if (days.length === 0) {
    return {
      totalRainfallMm: 0,
      rainyDaysCount: 0,
      totalDays: 0,
      wettestDay: null,
      meanRainyDayMm: 0,
      longestDryStreakDays: 0,
      totalRainHours: 0,
    };
  }

  let totalRainfallMm = 0;
  let rainyDaysCount = 0;
  let wettestDay: HistoricalDayRain | null = null;
  let longestDryStreakDays = 0;
  let currentDryStreak = 0;
  let totalRainHours = 0;

  for (const d of days) {
    const rainVal = d.precipitationMm;
    totalRainfallMm += rainVal;
    totalRainHours += d.precipitationHours;

    if (rainVal >= 0.2 || d.precipitationHours > 0) {
      rainyDaysCount += 1;
      currentDryStreak = 0;
    } else {
      currentDryStreak += 1;
      if (currentDryStreak > longestDryStreakDays) {
        longestDryStreakDays = currentDryStreak;
      }
    }

    if (!wettestDay || rainVal > wettestDay.precipitationMm) {
      wettestDay = d;
    }
  }

  return {
    totalRainfallMm,
    rainyDaysCount,
    totalDays: days.length,
    wettestDay,
    meanRainyDayMm: rainyDaysCount > 0 ? totalRainfallMm / rainyDaysCount : 0,
    longestDryStreakDays,
    totalRainHours,
  };
}

