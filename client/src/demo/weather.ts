import {
  CITY_COORDS,
  COMMON_CITIES,
  normalizeCity,
  WEATHER_SOURCE_LABELS,
} from '../../../server/lib/weather.js';
import { formatDateTime, isValidDate } from '../../../server/lib/time.js';
import { getState, persist } from './db';
import type { DemoManualWeatherRow } from './db';

const coords: Record<string, [number, number]> = CITY_COORDS as any;

const WEATHER_CODES: Record<number, string> = {
  0: '晴',
  1: '晴间多云',
  2: '多云',
  3: '阴',
  45: '雾',
  48: '雾凇',
  51: '小毛毛雨',
  53: '毛毛雨',
  55: '密毛毛雨',
  56: '冻毛毛雨',
  57: '强冻毛毛雨',
  61: '小雨',
  63: '中雨',
  65: '大雨',
  66: '冻雨',
  67: '强冻雨',
  71: '小雪',
  73: '中雪',
  75: '大雪',
  77: '雪粒',
  80: '阵雨',
  81: '强阵雨',
  82: '暴雨',
  85: '阵雪',
  86: '强阵雪',
  95: '雷阵雨',
  96: '雷暴伴冰雹',
  99: '强雷暴伴冰雹',
};

const DIRS = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风'];

function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

function timeoutSignal(ms: number): AbortSignal | undefined {
  try {
    return AbortSignal.timeout(ms);
  } catch {
    return undefined;
  }
}

function windLevel(kmh: number): number {
  const thresholds = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  let level = 0;
  for (const t of thresholds) {
    if (kmh >= t) level += 1;
    else break;
  }
  return Math.max(1, level);
}

function windText(speedKmh: unknown, directionDeg: unknown): string {
  const level = windLevel(Number(speedKmh) || 0);
  if (directionDeg === null || directionDeg === undefined || !Number.isFinite(Number(directionDeg))) return `风力${level}级`;
  const idx = Math.round((((Number(directionDeg) % 360) + 360) % 360) / 45) % 8;
  return `${DIRS[idx]}${level}级`;
}

function formatManualRow(row: DemoManualWeatherRow) {
  return {
    city: row.city,
    date: row.date,
    low_temp: row.low_temp,
    high_temp: row.high_temp,
    weather_text: row.weather_text || '',
    wind: row.wind || '',
    humidity: row.humidity ?? null,
  };
}

function getManual(city: string, date: string) {
  const s = getState();
  const row = s.weatherManual.find((r) => r.city === city && r.date === date);
  return row ? formatManualRow(row) : null;
}

function setManual(payload: any) {
  const city = normalizeCity(payload.city);
  const date = payload.date;
  if (!isValidDate(date)) fail(400, '日期格式应为 YYYY-MM-DD');
  const low = Number(payload.low_temp);
  const high = Number(payload.high_temp);
  if (!Number.isFinite(low) || !Number.isFinite(high)) fail(400, '请填写最低温和最高温');
  const lowTemp = Math.round(low);
  const highTemp = Math.round(high);
  if (lowTemp < -50 || lowTemp > 60 || highTemp < -50 || highTemp > 60) fail(400, '温度应在 -50℃ 到 60℃ 之间');
  if (lowTemp > highTemp) fail(400, '最低温不能高于最高温');
  const weatherText = String(payload.weather_text ?? '').trim().slice(0, 12) || '多云';
  const wind = String(payload.wind ?? '').trim().slice(0, 20);
  const rawHumidity = payload.humidity;
  let humidity: number | null;
  if (rawHumidity === '' || rawHumidity === undefined || rawHumidity === null) humidity = null;
  else {
    humidity = Math.round(Number(rawHumidity));
    if (!Number.isFinite(humidity) || humidity < 0 || humidity > 100) fail(400, '湿度应在 0 到 100 之间');
  }
  const s = getState();
  const existing = s.weatherManual.find((r) => r.city === city && r.date === date);
  const now = formatDateTime();
  if (existing) {
    Object.assign(existing, { low_temp: lowTemp, high_temp: highTemp, weather_text: weatherText, wind, humidity, updated_at: now });
  } else {
    s.weatherManual.push({ city, date, low_temp: lowTemp, high_temp: highTemp, weather_text: weatherText, wind, humidity, updated_at: now });
  }
  persist();
  return { weather: getManual(city, date), source: 'manual', message: null };
}

function clearManual(city: string, date: string) {
  const s = getState();
  s.weatherManual = s.weatherManual.filter((r) => !(r.city === normalizeCity(city) && r.date === date));
  persist();
  return { ok: true };
}

async function geocode(city: string): Promise<[number, number] | null> {
  if (coords[city]) return coords[city];
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=8&language=zh&countryCode=CN`;
    const res = await fetch(url, { signal: timeoutSignal(7000) });
    if (!res.ok) return null;
    const json = await res.json();
    const results = json?.results || [];
    const exact = results.find((r: any) => r.name === city || r.name === `${city}市`);
    const target = exact || results.find((r: any) => r.name?.includes(city));
    if (target) return [target.latitude, target.longitude];
  } catch {
    /* ignore */
  }
  return null;
}

async function fetchForecast(city: string, date: string): Promise<{ weather?: any; unavailable?: boolean; message?: string }> {
  const c = await geocode(city);
  if (!c) return { unavailable: true, message: `暂未找到「${city}」的天气位置，请手动填写天气。` };
  const [lat, lon] = c;
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: 'temperature_2m_max,temperature_2m_min,weather_code,wind_speed_10m_max,wind_direction_10m_dominant',
    hourly: 'relative_humidity_2m',
    timezone: 'Asia/Shanghai',
    start_date: date,
    end_date: date,
  });
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { signal: timeoutSignal(8000) });
    if (!res.ok) return { unavailable: true, message: '天气 API 暂时不可用，请手动填写天气。' };
    const json = await res.json();
    const daily = json?.daily;
    const idx = Array.isArray(daily?.time) ? daily.time.indexOf(date) : -1;
    if (idx < 0 || daily.temperature_2m_min?.[idx] == null || daily.temperature_2m_max?.[idx] == null) {
      return { unavailable: true, message: '该日期超出天气预报可获取范围，请手动填写天气。' };
    }
    const low = Math.round(daily.temperature_2m_min[idx]);
    const high = Math.round(daily.temperature_2m_max[idx]);
    const code = daily.weather_code?.[idx];
    let humidity: number | null = null;
    const hourly = json?.hourly;
    if (Array.isArray(hourly?.time) && Array.isArray(hourly?.relative_humidity_2m)) {
      const vals = hourly.relative_humidity_2m.filter((v: unknown, i: number) => typeof v === 'number' && hourly.time[i]?.startsWith(date));
      if (vals.length) humidity = Math.round(vals.reduce((a: number, b: number) => a + b, 0) / vals.length);
    }
    return {
      weather: {
        city,
        date,
        low_temp: Math.min(low, high),
        high_temp: Math.max(low, high),
        weather_text: WEATHER_CODES[code] || '多云',
        wind: windText(daily.wind_speed_10m_max?.[idx], daily.wind_direction_10m_dominant?.[idx]),
        humidity,
      },
    };
  } catch {
    return { unavailable: true, message: '天气 API 连接失败，请手动填写天气。' };
  }
}

async function resolveWeather(cityInput: string, date: string, { refresh = false }: { refresh?: boolean } = {}) {
  const city = normalizeCity(cityInput);
  if (!isValidDate(date)) fail(400, '日期格式应为 YYYY-MM-DD');
  const manual = getManual(city, date);
  if (manual) return { weather: manual, source: 'manual', message: null };

  const s = getState();
  const cacheKey = `${city}|${date}`;
  const cached = s.weatherCache[cacheKey];
  let cachedWeather: any = null;
  if (cached?.weather) {
    cachedWeather = cached.weather;
    const ageMs = Date.now() - Number(cached.fetchedAt || 0);
    if (!refresh && Number.isFinite(ageMs) && ageMs < 3 * 3600 * 1000) {
      return { weather: cachedWeather, source: 'cache', message: null };
    }
  }

  const result = await fetchForecast(city, date);
  if (result.weather) {
    s.weatherCache[cacheKey] = { weather: result.weather, fetchedAt: Date.now() };
    try {
      persist();
    } catch {
      /* 缓存写入失败不影响展示 */
    }
    return { weather: result.weather, source: 'api', message: null };
  }
  if (cachedWeather) {
    return { weather: cachedWeather, source: 'cache', message: '天气 API 暂不可用，已使用最近一次获取的天气。' };
  }
  return { weather: null, source: 'unavailable', message: result.message || '天气暂不可用，请手动填写。' };
}

export const demoWeatherService = { resolveWeather, setManual, clearManual, getManual };
export { COMMON_CITIES, normalizeCity, WEATHER_SOURCE_LABELS };
