import { formatDateTime, isValidDate } from './time.js';

const CITY_COORDS = {
  桂林: [25.2736, 110.29],
  阳朔: [24.7784, 110.4966],
  南宁: [22.817, 108.3665],
  柳州: [24.3264, 109.4281],
  北海: [21.4813, 109.12],
  广州: [23.1291, 113.2644],
  深圳: [22.5431, 114.0579],
  珠海: [22.271, 113.5767],
  北京: [39.9042, 116.4074],
  上海: [31.2304, 121.4737],
  杭州: [30.2741, 120.1551],
  南京: [32.0603, 118.7969],
  苏州: [31.2989, 120.5853],
  成都: [30.5728, 104.0668],
  重庆: [29.563, 106.5516],
  武汉: [30.5928, 114.3055],
  长沙: [28.2282, 112.9388],
  西安: [34.3416, 108.9398],
  郑州: [34.7466, 113.6254],
  天津: [39.0842, 117.2009],
  青岛: [36.0671, 120.3826],
  济南: [36.6512, 117.1201],
  厦门: [24.4798, 118.0894],
  福州: [26.0745, 119.2965],
  昆明: [25.0389, 102.7183],
  贵阳: [26.647, 106.6302],
  海口: [20.044, 110.1999],
  三亚: [18.2528, 109.5119],
  哈尔滨: [45.8038, 126.5349],
  长春: [43.8171, 125.3235],
  沈阳: [41.8057, 123.4315],
  大连: [38.914, 121.6147],
  石家庄: [38.0428, 114.5149],
  太原: [37.8706, 112.5489],
  合肥: [31.8206, 117.2272],
  南昌: [28.682, 115.8579],
  兰州: [36.0611, 103.8343],
  西宁: [36.6171, 101.7782],
  银川: [38.4872, 106.2309],
  乌鲁木齐: [43.8256, 87.6168],
  呼和浩特: [40.8424, 111.749],
  拉萨: [29.6525, 91.1721],
  香港: [22.3193, 114.1694],
  澳门: [22.1987, 113.5439],
  台北: [25.033, 121.5654],
};

export const COMMON_CITIES = Object.keys(CITY_COORDS);

const WEATHER_CODES = {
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

export const WEATHER_SOURCE_LABELS = {
  manual: '手动填写',
  api: '天气 API',
  cache: '天气 API 缓存',
  unavailable: '暂不可用',
};

function windLevel(kmh) {
  const thresholds = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  let level = 0;
  for (const t of thresholds) {
    if (kmh >= t) level += 1;
    else break;
  }
  return Math.max(1, level);
}

function windText(speedKmh, directionDeg) {
  const level = windLevel(Number(speedKmh) || 0);
  if (directionDeg === null || directionDeg === undefined || !Number.isFinite(Number(directionDeg))) return `风力${level}级`;
  const idx = Math.round((((Number(directionDeg) % 360) + 360) % 360) / 45) % 8;
  return `${DIRS[idx]}${level}级`;
}

function normalizeCity(city) {
  const c = String(city || '').trim().replace(/市$/, '');
  return c || '桂林';
}

async function geocode(city) {
  if (CITY_COORDS[city]) return CITY_COORDS[city];
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=8&language=zh&countryCode=CN`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const json = await res.json();
    const results = json?.results || [];
    const exact = results.find((r) => r.name === city || r.name === `${city}市`);
    const target = exact || results.find((r) => r.name?.includes(city));
    if (target) return [target.latitude, target.longitude];
  } catch {
    /* ignore */
  }
  return null;
}

async function fetchForecast(city, date) {
  const coords = await geocode(city);
  if (!coords) return { unavailable: true, message: `暂未找到「${city}」的天气位置，请手动填写天气。` };
  const [lat, lon] = coords;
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
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { signal: AbortSignal.timeout(8000) });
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
    let humidity = null;
    const hourly = json?.hourly;
    if (Array.isArray(hourly?.time) && Array.isArray(hourly?.relative_humidity_2m)) {
      const vals = hourly.relative_humidity_2m.filter((v, i) => typeof v === 'number' && hourly.time[i]?.startsWith(date));
      if (vals.length) humidity = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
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

export function createWeatherService(db) {
  function formatManualRow(row) {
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

  function getManual(city, date) {
    const row = db.prepare('SELECT * FROM weather_manual WHERE city = ? AND date = ?').get(city, date);
    return row ? formatManualRow(row) : null;
  }

  function setManual(payload) {
    const city = normalizeCity(payload.city);
    const date = payload.date;
    if (!isValidDate(date)) throw Object.assign(new Error('日期格式应为 YYYY-MM-DD'), { status: 400 });
    const low = Number(payload.low_temp);
    const high = Number(payload.high_temp);
    if (!Number.isFinite(low) || !Number.isFinite(high)) throw Object.assign(new Error('请填写最低温和最高温'), { status: 400 });
    const lowTemp = Math.round(low);
    const highTemp = Math.round(high);
    if (lowTemp < -50 || lowTemp > 60 || highTemp < -50 || highTemp > 60) throw Object.assign(new Error('温度应在 -50℃ 到 60℃ 之间'), { status: 400 });
    if (lowTemp > highTemp) throw Object.assign(new Error('最低温不能高于最高温'), { status: 400 });
    const weatherText = String(payload.weather_text ?? '').trim().slice(0, 12) || '多云';
    const wind = String(payload.wind ?? '').trim().slice(0, 20);
    let humidity = payload.humidity;
    if (humidity === '' || humidity === undefined || humidity === null) humidity = null;
    else {
      humidity = Math.round(Number(humidity));
      if (!Number.isFinite(humidity) || humidity < 0 || humidity > 100) throw Object.assign(new Error('湿度应在 0 到 100 之间'), { status: 400 });
    }
    db.prepare(
      `INSERT INTO weather_manual (city, date, low_temp, high_temp, weather_text, wind, humidity, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(city, date) DO UPDATE SET low_temp = excluded.low_temp, high_temp = excluded.high_temp, weather_text = excluded.weather_text, wind = excluded.wind, humidity = excluded.humidity, updated_at = excluded.updated_at`,
    ).run(city, date, lowTemp, highTemp, weatherText, wind, humidity, formatDateTime());
    return { weather: getManual(city, date), source: 'manual', message: null };
  }

  function clearManual(city, date) {
    db.prepare('DELETE FROM weather_manual WHERE city = ? AND date = ?').run(normalizeCity(city), date);
    return { ok: true };
  }

  async function resolveWeather(cityInput, date, { refresh = false } = {}) {
    const city = normalizeCity(cityInput);
    if (!isValidDate(date)) throw Object.assign(new Error('日期格式应为 YYYY-MM-DD'), { status: 400 });
    const manual = getManual(city, date);
    if (manual) return { weather: manual, source: 'manual', message: null };

    const cached = db.prepare('SELECT * FROM weather_cache WHERE city = ? AND date = ?').get(city, date);
    let cachedWeather = null;
    if (cached) {
      try {
        cachedWeather = JSON.parse(cached.payload_json);
      } catch {
        cachedWeather = null;
      }
      const ageMs = Date.now() - Date.parse(cached.fetched_at);
      if (!refresh && cachedWeather && Number.isFinite(ageMs) && ageMs < 3 * 3600 * 1000) {
        return { weather: cachedWeather, source: 'cache', message: null };
      }
    }

    const result = await fetchForecast(city, date);
    if (result.weather) {
      db.prepare(
        `INSERT INTO weather_cache (city, date, payload_json, fetched_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(city, date) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at`,
      ).run(city, date, JSON.stringify(result.weather), new Date().toISOString());
      return { weather: result.weather, source: 'api', message: null };
    }
    if (cachedWeather) {
      return { weather: cachedWeather, source: 'cache', message: `天气 API 暂不可用，已使用最近一次获取的天气。` };
    }
    return { weather: null, source: 'unavailable', message: result.message || '天气暂不可用，请手动填写。' };
  }

  return { resolveWeather, setManual, clearManual, getManual };
}

export { normalizeCity };
export { CITY_COORDS };
