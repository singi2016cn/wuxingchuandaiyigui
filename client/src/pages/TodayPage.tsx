import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CalendarDays,
  Camera,
  CloudOff,
  CloudSun,
  Pencil,
  RefreshCw,
  Shirt,
  Sparkles,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { ColorLevel, DailyResponse, Weather } from '../types';
import { addDays, chineseDate, isToday, swatchStyle, toDateStr, weekdayOf } from '../utils';
import { elementVars } from '../components/ElementSeal';
import { OutfitCard } from '../components/OutfitCard';
import { WeatherSheet } from '../components/WeatherSheet';

function levelFamily(level?: ColorLevel | null): string {
  if (!level) return '';
  const first = level.color_items?.[0]?.name || level.key_colors?.[0] || level.element_name;
  return `${first}系`;
}

export function TodayPage() {
  const { config, profile, refreshProfile, toast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = toDateStr(new Date());
  const dateParam = searchParams.get('date');
  const date = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today;

  const [data, setData] = useState<DailyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [weatherOpen, setWeatherOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [autoWeatherLoading, setAutoWeatherLoading] = useState(false);
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError('');
    try {
      const res = await api.get<DailyResponse>(
        `/api/outfit/daily?date=${encodeURIComponent(date)}&city=${encodeURIComponent(profile.city)}`,
      );
      if (seq === requestSeq.current) setData(res);
    } catch (err) {
      if (seq === requestSeq.current) setError(errorMessage(err));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [date, profile.city]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectDate = (next: string) => {
    if (!next || next === date) return;
    const params = new URLSearchParams(searchParams);
    params.set('date', next);
    setSearchParams(params, { replace: true });
  };

  const loadDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await api.post<{ inserted: number; total: number }>('/api/demo/load');
      toast(res.inserted > 0 ? `已载入 ${res.inserted} 件示例单品` : '示例单品已经在衣柜里了', 'success');
      await refreshProfile();
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDemoLoading(false);
    }
  };

  const autoFetchWeather = async () => {
    setAutoWeatherLoading(true);
    try {
      const res = await api.get<{ weather: Weather | null; message: string | null }>(
        `/api/weather?city=${encodeURIComponent(profile.city)}&date=${encodeURIComponent(date)}&refresh=1`,
      );
      if (!res.weather) {
        toast(res.message || '天气 API 暂时不可用，请手动填写', 'warning');
        setWeatherOpen(true);
        return;
      }
      toast('已通过天气 API 获取天气', 'success');
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setAutoWeatherLoading(false);
    }
  };

  const weekDates = [-3, -2, -1, 0, 1, 2, 3].map((offset) => addDays(date, offset));

  const bestLevel = data?.color_levels.find((l) => l.key === 'best') || null;
  const secondaryLevel = data?.color_levels.find((l) => l.key === 'secondary') || null;
  const bestFamily = levelFamily(bestLevel);
  const secondaryFamily = levelFamily(secondaryLevel);
  const wardrobeTotal = data?.wardrobe_summary.total_all ?? 0;

  return (
    <div className="page today-page">
      <header className="home-topbar">
        <div className="brand">
          <div className="brand__seal" aria-hidden="true">
            五
          </div>
          <div className="brand__text">
            <strong>五色衣橱</strong>
            <span>{profile.city} · 每日五行穿搭</span>
          </div>
        </div>
        <Link to={`/element-dates?date=${date}`} className="topbar-link">
          <CalendarDays size={15} />
          五行历
        </Link>
      </header>

      <div className="week-strip" role="tablist" aria-label="选择日期">
        {weekDates.map((d) => {
          const active = d === date;
          const todayFlag = isToday(d);
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`${chineseDate(d)} ${weekdayOf(d)}`}
              className={`week-day ${active ? 'is-active' : ''} ${todayFlag ? 'is-today' : ''}`}
              onClick={() => selectDate(d)}
            >
              <span className="week-day__wd">{todayFlag ? '今天' : weekdayOf(d)}</span>
              <span className="week-day__num">{Number(d.slice(8))}</span>
              <i className="week-day__dot" />
            </button>
          );
        })}
      </div>

      {loading && !data && (
        <div className="today-skeleton" aria-label="正在生成今日穿搭">
          <div className="skeleton skeleton--hero" />
          <div className="skeleton skeleton--rules" />
          <div className="skeleton skeleton--outfit" />
          <div className="skeleton skeleton--outfit" />
        </div>
      )}

      {error && !data && (
        <section className="state-card">
          <div className="state-card__icon state-card__icon--warn">
            <AlertCircle size={24} />
          </div>
          <h3>今日穿搭加载失败</h3>
          <p>{error}</p>
          <button type="button" className="btn btn--primary" onClick={() => void load()}>
            重新加载
          </button>
        </section>
      )}

      {data && (
        <div className={`today-content ${loading ? 'is-refreshing' : ''}`}>
          <div className="today-side">
          <section className="day-hero" style={elementVars(config, data.element)} data-element={data.element}>
            <span className="day-hero__watermark" aria-hidden="true">
              {data.element_name}
            </span>
            <div className="day-hero__inner">
              <div className="day-hero__meta">
                <label className="date-trigger">
                  <span>
                    {chineseDate(date)} · {data.weekday}
                  </span>
                  <CalendarDays size={14} />
                  <input type="date" value={date} onChange={(e) => selectDate(e.target.value)} aria-label="选择其他日期" />
                </label>
                {data.lunar_date && <span className="day-hero__lunar">农历{data.lunar_date}</span>}
              </div>

              <div className="day-hero__title-row">
                <span className="day-hero__stamp">{data.element_name}</span>
                <div className="day-hero__titles">
                  <h1>
                    {data.element_name}日
                    <span className="day-hero__slash">/</span>
                    <em>{bestLevel?.element_name || '—'}为贵人</em>
                  </h1>
                  <p>
                    今日{data.element_name}气当令，{bestLevel?.element_name || '—'}为贵人（{bestFamily || '—'}），
                    {secondaryLevel?.element_name || '—'}为次吉（{secondaryFamily || '—'}）。
                  </p>
                </div>
              </div>

              <div className="day-hero__bottom">
                <button type="button" className="weather-pill" onClick={() => setWeatherOpen(true)}>
                  {data.weather ? <CloudSun size={17} /> : <CloudOff size={17} />}
                  {data.weather ? (
                    <>
                      <strong>{data.city}</strong>
                      <span className="weather-pill__temp">
                        {data.weather.low_temp}—{data.weather.high_temp}℃
                      </span>
                      <span>{data.weather.weather_text}</span>
                    </>
                  ) : (
                    <span>天气待填写</span>
                  )}
                  <Pencil size={13} className="weather-pill__edit" />
                </button>
                <Link
                  to={`/element-dates?date=${date}`}
                  className={`source-badge source-badge--${data.element_source}`}
                >
                  {data.element_source === 'calculated' && <AlertCircle size={12} />}
                  {data.element_source_label}
                </Link>
              </div>
            </div>
          </section>

          <section className="card rules-card">
            <div className="card-head">
              <div>
                <h2 className="section-heading">今日五行配色</h2>
                <p className="section-sub">按{data.element_name}日的相生相克关系给出颜色等级</p>
              </div>
              <span className="rules-tag">{data.element_name}日 · 配色</span>
            </div>
            <div className="rule-list">
              {data.color_levels.map((level) => (
                <div
                  key={level.key}
                  className={`rule-row rule-row--${level.key}`}
                  style={level.element ? elementVars(config, level.element) : undefined}
                >
                  <div className="rule-row__lead">
                    <span className="rule-row__mark" />
                    <div>
                      <strong>{level.name}</strong>
                      <small>{level.meaning}</small>
                    </div>
                  </div>
                  <div className="rule-row__colors">
                    {level.color_items.map((c) => (
                      <span key={c.name} className="rule-color">
                        <i style={swatchStyle(c.name, config)} />
                        {c.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {!data.needs_weather && data.missing_parts.length > 0 && !(data.outfits.length === 0 && wardrobeTotal === 0) && (
            <section className="missing-card">
              <div className="missing-card__icon">
                <Sparkles size={18} />
              </div>
              <div className="missing-card__body">
                <h3>今日衣橱还缺</h3>
                <p className="missing-line">
                  今日推荐还缺少：
                  {data.missing_parts.map((p, i) => (
                    <span key={p}>
                      <b>{p}</b>
                      {i < data.missing_parts.length - 1 ? '、' : ''}
                    </span>
                  ))}
                  。
                </p>
                <p className="missing-hint">不急着购买，先用现有单品看看下面的替代方案。</p>
              </div>
            </section>
          )}
          </div>

          <div className="today-main">
          {data.needs_weather ? (
            <section className="state-card weather-state">
              <div className="state-card__icon state-card__icon--sky">
                <CloudOff size={26} />
              </div>
              <h3>还差今天的天气</h3>
              <p>
                {data.weather_message || `填写${data.city} ${chineseDate(date)}的气温，即可按温度筛选衣物并生成三套方案。`}
              </p>
              <div className="state-card__actions">
                <button type="button" className="btn btn--primary" onClick={() => setWeatherOpen(true)}>
                  <Pencil size={15} />
                  手动填写天气
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => void autoFetchWeather()} disabled={autoWeatherLoading}>
                  <RefreshCw size={15} className={autoWeatherLoading ? 'spin' : ''} />
                  {autoWeatherLoading ? '获取中…' : '自动获取'}
                </button>
              </div>
            </section>
          ) : data.outfits.length === 0 ? (
            wardrobeTotal === 0 ? (
              <section className="empty-look-card">
                <div className="empty-look-card__art" aria-hidden="true">
                  <span className="empty-look-card__ring empty-look-card__ring--1">金</span>
                  <span className="empty-look-card__ring empty-look-card__ring--2">木</span>
                  <span className="empty-look-card__ring empty-look-card__ring--3">水</span>
                  <span className="empty-look-card__ring empty-look-card__ring--4">火</span>
                  <span className="empty-look-card__ring empty-look-card__ring--5">土</span>
                  <span className="empty-look-card__center">
                    <Shirt size={30} strokeWidth={1.5} />
                  </span>
                </div>
                <h3>衣柜还是空的</h3>
                <p>拍下第一件衣服，或先载入一组示例单品，立即看到{data.element_name}日的三套穿搭方案。</p>
                <div className="empty-look-card__actions">
                  <Link to="/capture" className="btn btn--primary">
                    <Camera size={16} />
                    拍照录入
                  </Link>
                  <button type="button" className="btn btn--ghost" onClick={() => void loadDemo()} disabled={demoLoading}>
                    {demoLoading ? '载入中…' : '载入示例衣柜'}
                  </button>
                </div>
                <p className="empty-look-card__foot">示例衣柜可随时在「我的」中清空或重新载入</p>
              </section>
            ) : (
              <section className="state-card">
                <div className="state-card__icon state-card__icon--warm">
                  <Shirt size={26} />
                </div>
                <h3>现有单品还凑不出一套</h3>
                <p>根据上面的缺件提示补充上衣、下装或连衣裙，并确认厚薄适合 {data.weather?.low_temp}—{data.weather?.high_temp}℃，即可生成方案。</p>
                <div className="state-card__actions">
                  <Link to="/capture" className="btn btn--primary">
                    <Camera size={16} />
                    去录入
                  </Link>
                  <Link to="/wardrobe" className="btn btn--ghost">
                    打开衣柜
                  </Link>
                </div>
              </section>
            )
          ) : (
            <section className="looks-section">
              <div className="section-head">
                <div>
                  <h2 className="section-heading">今日推荐</h2>
                  <p className="section-sub">
                    {data.weather?.low_temp}—{data.weather?.high_temp}℃ · {data.weather?.weather_text} · 已生成 {data.outfits.length} 套方案
                  </p>
                </div>
                <span className="count-chip">{data.outfits.length} 套</span>
              </div>
              <div className="looks-list">
                {data.outfits.map((outfit, idx) => (
                  <OutfitCard key={outfit.id} outfit={outfit} index={idx} />
                ))}
              </div>
              <p className="looks-footnote">
                评分 = 五行配色 × {config.server.weights.color} + 温度适配 × {config.server.weights.temperature}。推荐结果仅供参考，请按自身体感增减衣物。
              </p>
            </section>
          )}
          </div>
        </div>
      )}

      <WeatherSheet
        open={weatherOpen}
        onClose={() => setWeatherOpen(false)}
        city={data?.city || profile.city}
        date={date}
        weather={data?.weather || null}
        weatherSource={data?.weather_source || 'unavailable'}
        weatherMessage={data?.weather_message}
        onSaved={() => {
          void load();
        }}
      />
    </div>
  );
}
