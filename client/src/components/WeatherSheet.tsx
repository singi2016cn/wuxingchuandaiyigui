import { useEffect, useState } from 'react';
import { CloudSun, Droplets, RefreshCw, Thermometer, Wind } from 'lucide-react';
import { Sheet } from './Sheet';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { Weather } from '../types';
import { chineseDate } from '../utils';

interface WeatherSheetProps {
  open: boolean;
  onClose: () => void;
  city: string;
  date: string;
  weather: Weather | null;
  weatherSource: string;
  weatherMessage?: string | null;
  onSaved: () => void;
}

const WEATHER_OPTIONS = ['晴', '多云', '阴', '小雨', '中雨', '大雨', '雷阵雨', '小雪', '雾', '大风'];

export function WeatherSheet({ open, onClose, city, date, weather, weatherSource, weatherMessage, onSaved }: WeatherSheetProps) {
  const { toast } = useApp();
  const [low, setLow] = useState('10');
  const [high, setHigh] = useState('20');
  const [text, setText] = useState('多云');
  const [wind, setWind] = useState('');
  const [humidity, setHumidity] = useState('');
  const [saving, setSaving] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setLow(String(weather?.low_temp ?? 10));
    setHigh(String(weather?.high_temp ?? 20));
    setText(weather?.weather_text || '多云');
    setWind(weather?.wind || '');
    setHumidity(weather?.humidity != null ? String(weather.humidity) : '');
    setError('');
  }, [open, weather]);

  const save = async () => {
    const lowN = Number(low);
    const highN = Number(high);
    if (low === '' || high === '' || !Number.isFinite(lowN) || !Number.isFinite(highN)) {
      setError('请填写最低温和最高温');
      return;
    }
    if (lowN > highN) {
      setError('最低温不能高于最高温');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await api.put('/api/weather/manual', {
        city,
        date,
        low_temp: lowN,
        high_temp: highN,
        weather_text: text || '多云',
        wind: wind.trim(),
        humidity: humidity === '' ? null : Number(humidity),
      });
      toast('天气已保存，推荐已更新', 'success');
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const autoFetch = async () => {
    setAutoLoading(true);
    setError('');
    try {
      await api.del(`/api/weather/manual?city=${encodeURIComponent(city)}&date=${encodeURIComponent(date)}`);
      const res = await api.get<{ weather: Weather | null; source: string; message: string | null }>(
        `/api/weather?city=${encodeURIComponent(city)}&date=${encodeURIComponent(date)}&refresh=1`,
      );
      if (!res.weather) {
        setError(res.message || '天气 API 暂时不可用，请手动填写。');
        return;
      }
      toast('已通过天气 API 获取天气', 'success');
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAutoLoading(false);
    }
  };

  const sourceText =
    weatherSource === 'manual'
      ? '当前为手动填写，保存后会覆盖天气 API 数据'
      : weatherSource === 'unavailable' || !weather
        ? '天气 API 暂不可用，可手动填写'
        : '当前来自天气 API，也可以手动覆盖';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="填写今日天气"
      subtitle={`${city} · ${chineseDate(date)}`}
      footer={
        <div className="sheet-actions">
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="button" className="btn btn--primary btn--grow" onClick={() => void save()} disabled={saving || autoLoading}>
            {saving ? '保存中…' : '保存天气'}
          </button>
        </div>
      }
    >
      <div className="weather-form">
        <div className="weather-source-note">
          <CloudSun size={16} />
          <span>{weatherMessage && !weather ? weatherMessage : sourceText}</span>
        </div>

        <button type="button" className="weather-auto-btn" onClick={() => void autoFetch()} disabled={autoLoading || saving}>
          <RefreshCw size={15} className={autoLoading ? 'spin' : ''} />
          {autoLoading ? '正在获取天气…' : '使用天气 API 自动获取'}
        </button>

        <div className="weather-temp-row">
          <label className="weather-field">
            <span>
              <Thermometer size={14} /> 最低温
            </span>
            <div className="temp-input">
              <input type="number" inputMode="numeric" value={low} onChange={(e) => setLow(e.target.value)} aria-label="最低温" />
              <span>℃</span>
            </div>
          </label>
          <span className="weather-temp-dash">—</span>
          <label className="weather-field">
            <span>
              <Thermometer size={14} /> 最高温
            </span>
            <div className="temp-input">
              <input type="number" inputMode="numeric" value={high} onChange={(e) => setHigh(e.target.value)} aria-label="最高温" />
              <span>℃</span>
            </div>
          </label>
        </div>

        <div className="field">
          <span className="field__label">天气</span>
          <div className="chip-wrap">
            {WEATHER_OPTIONS.map((w) => (
              <button key={w} type="button" className={`chip chip--sm ${text === w ? 'is-active' : ''}`} onClick={() => setText(w)}>
                {w}
              </button>
            ))}
          </div>
        </div>

        <div className="weather-fields-grid">
          <label className="weather-field">
            <span>
              <Wind size={14} /> 风力（选填）
            </span>
            <input className="input" value={wind} onChange={(e) => setWind(e.target.value)} placeholder="如：西南风2级" maxLength={20} />
          </label>
          <label className="weather-field">
            <span>
              <Droplets size={14} /> 湿度 %（选填）
            </span>
            <input className="input" type="number" inputMode="numeric" value={humidity} onChange={(e) => setHumidity(e.target.value)} placeholder="如：60" min={0} max={100} />
          </label>
        </div>

        {error && <p className="field__error">{error}</p>}
        <p className="field-hint">温度用于筛选衣服厚薄：低温会自动排除过薄单品，并优先推荐能覆盖低温的外套。</p>
      </div>
    </Sheet>
  );
}
