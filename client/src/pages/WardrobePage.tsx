import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Camera,
  Check,
  Plus,
  RotateCcw,
  Search,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { BodyPartCode, Clothing, ElementCode, Season, WardrobeStats } from '../types';
import { formatBytes, swatchStyle } from '../utils';
import { ClothingImage } from '../components/ClothingImage';
import { ColorDot, elementVars } from '../components/ElementSeal';
import { Sheet } from '../components/Sheet';

interface Filters {
  q: string;
  body_part: string;
  element: string;
  category: string;
  sub_category: string;
  color: string;
  season: string;
  temp: string;
  status: string;
}

const EMPTY_FILTERS: Filters = {
  q: '',
  body_part: '',
  element: '',
  category: '',
  sub_category: '',
  color: '',
  season: '',
  temp: '',
  status: '',
};

function readFilters(params: URLSearchParams): Filters {
  const read = (key: string) => params.get(key) || '';
  return {
    q: read('q'),
    body_part: read('body_part'),
    element: read('element'),
    category: read('category'),
    sub_category: read('sub_category'),
    color: read('color'),
    season: read('season'),
    temp: read('temp'),
    status: read('status'),
  };
}

interface FilterDraft {
  element: string;
  body_part: string;
  category: string;
  sub_category: string;
  color: string;
  season: string;
  status: string;
  tempOn: boolean;
  tempVal: number;
}

interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  filters: Filters;
  onApply: (next: Filters) => void;
  onResetAll: () => void;
}

function FilterSheet({ open, onClose, filters, onApply, onResetAll }: FilterSheetProps) {
  const { config } = useApp();
  const [draft, setDraft] = useState<FilterDraft>({
    element: '',
    body_part: '',
    category: '',
    sub_category: '',
    color: '',
    season: '',
    status: '',
    tempOn: false,
    tempVal: 15,
  });
  const [catGroup, setCatGroup] = useState<string>('all');

  useEffect(() => {
    if (!open) return;
    const initial: FilterDraft = {
      element: filters.element,
      body_part: filters.body_part,
      category: filters.category,
      sub_category: filters.sub_category,
      color: filters.color,
      season: filters.season,
      status: filters.status,
      tempOn: filters.temp !== '',
      tempVal: filters.temp !== '' ? Number(filters.temp) : 15,
    };
    setDraft(initial);
    if (filters.sub_category && config.sub_categories[filters.sub_category]) {
      setCatGroup(config.sub_categories[filters.sub_category].group);
    } else {
      setCatGroup(filters.category || 'all');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = <K extends keyof FilterDraft>(key: K, value: FilterDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: prev[key] === value ? ('' as FilterDraft[K]) : value }));
  };

  const chooseGroup = (group: string) => {
    setCatGroup(group);
    setDraft((prev) => ({ ...prev, category: group === 'all' ? '' : group, sub_category: '' }));
  };

  const chooseSub = (sub: string) => {
    if (!sub) {
      setDraft((prev) => ({ ...prev, sub_category: '' }));
      return;
    }
    const info = config.sub_categories[sub];
    setDraft((prev) => ({
      ...prev,
      sub_category: prev.sub_category === sub ? '' : sub,
      category: prev.sub_category === sub ? prev.category : info?.group || prev.category,
    }));
  };

  const groupsToShow = catGroup === 'all' ? config.category_order : [catGroup];

  const apply = () => {
    onApply({
      ...filters,
      element: draft.element,
      body_part: draft.body_part,
      category: draft.category,
      sub_category: draft.sub_category,
      color: draft.color,
      season: draft.season,
      status: draft.status,
      temp: draft.tempOn ? String(draft.tempVal) : '',
    });
    onClose();
  };

  const reset = () => {
    onResetAll();
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="筛选衣柜"
      subtitle="多个条件可同时生效，找到今天想穿的那一件"
      tall
      footer={
        <div className="sheet-actions">
          <button type="button" className="btn btn--ghost" onClick={reset}>
            <RotateCcw size={15} />
            重置全部
          </button>
          <button type="button" className="btn btn--primary btn--grow" onClick={apply}>
            查看筛选结果
          </button>
        </div>
      }
    >
      <div className="filter-sheet">
        <section className="filter-group">
          <h3>五行</h3>
          <div className="chip-wrap">
            <button type="button" className={`chip chip--sm ${draft.element === '' ? 'is-active' : ''}`} onClick={() => setDraft((p) => ({ ...p, element: '' }))}>
              不限
            </button>
            {config.element_order.map((el) => (
              <button
                key={el}
                type="button"
                className={`chip chip--sm chip--element ${draft.element === el ? 'is-active' : ''}`}
                style={elementVars(config, el)}
                onClick={() => toggle('element', el)}
              >
                <ColorDot color={config.element_colors[el].colors[0]} size={10} />
                {config.elements[el].element_name}
              </button>
            ))}
          </div>
        </section>

        <section className="filter-group">
          <h3>穿搭部位</h3>
          <div className="chip-wrap">
            <button type="button" className={`chip chip--sm ${draft.body_part === '' ? 'is-active' : ''}`} onClick={() => setDraft((p) => ({ ...p, body_part: '' }))}>
              不限
            </button>
            {config.body_part_order.map((bp) => (
              <button key={bp} type="button" className={`chip chip--sm ${draft.body_part === bp ? 'is-active' : ''}`} onClick={() => toggle('body_part', bp)}>
                {config.body_parts[bp].name}
              </button>
            ))}
          </div>
        </section>

        <section className="filter-group">
          <h3>品类</h3>
          <div className="chip-wrap filter-group__sub">
            <button type="button" className={`chip chip--xs ${catGroup === 'all' ? 'is-active' : ''}`} onClick={() => chooseGroup('all')}>
              全部大类
            </button>
            {config.category_order.map((g) => (
              <button key={g} type="button" className={`chip chip--xs ${catGroup === g ? 'is-active' : ''}`} onClick={() => chooseGroup(g)}>
                {config.category_groups[g].name}
              </button>
            ))}
          </div>
          <div className="chip-wrap filter-group__sub">
            {groupsToShow.map((g) =>
              config.categories[g].map((sub) => (
                <button
                  key={sub}
                  type="button"
                  className={`chip chip--sm chip--outline ${draft.sub_category === sub ? 'is-active' : ''}`}
                  onClick={() => chooseSub(sub)}
                >
                  {sub}
                </button>
              )),
            )}
          </div>
        </section>

        <section className="filter-group">
          <h3>颜色</h3>
          <div className="filter-colors">
            {config.element_order.map((el) => (
              <div key={el} className="filter-colors__group">
                <span className="filter-colors__label" style={elementVars(config, el)}>
                  {config.elements[el].element_name}系
                </span>
                <div className="chip-wrap">
                  {config.element_colors[el].color_items.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      className={`color-chip ${draft.color === c.name ? 'is-active' : ''}`}
                      onClick={() => setDraft((p) => ({ ...p, color: p.color === c.name ? '' : c.name }))}
                    >
                      <i style={swatchStyle(c.name, config)} />
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="filter-group filter-group--inline">
          <div>
            <h3>季节</h3>
            <div className="chip-wrap">
              {config.seasons.map((s) => (
                <button key={s} type="button" className={`chip chip--sm ${draft.season === s ? 'is-active' : ''}`} onClick={() => toggle('season', s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3>状态</h3>
            <div className="chip-wrap">
              {['可用', '已穿', '停用'].map((s) => (
                <button key={s} type="button" className={`chip chip--sm ${draft.status === s ? 'is-active' : ''}`} onClick={() => toggle('status', s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="filter-group">
          <div className="filter-temp-head">
            <h3>适穿温度</h3>
            <button
              type="button"
              className={`chip chip--xs ${!draft.tempOn ? 'is-active' : ''}`}
              onClick={() => setDraft((p) => ({ ...p, tempOn: false }))}
            >
              不限
            </button>
          </div>
          <p className="filter-temp-desc">
            {draft.tempOn ? `只看适合 ${draft.tempVal}℃ 穿着的单品` : '拖动滑块，按某一天的气温筛选'}
          </p>
          <div className={`filter-temp-slider ${!draft.tempOn ? 'is-off' : ''}`}>
            <span>-15℃</span>
            <input
              type="range"
              min={-15}
              max={40}
              step={1}
              value={draft.tempVal}
              onChange={(e) => setDraft((p) => ({ ...p, tempOn: true, tempVal: Number(e.target.value) }))}
              aria-label="适穿温度"
            />
            <span>40℃</span>
          </div>
        </section>
      </div>
    </Sheet>
  );
}

export function WardrobePage() {
  const { config, refreshProfile, toast } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialFilters = useMemo(() => readFilters(searchParams), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [searchText, setSearchText] = useState(initialFilters.q);
  const [items, setItems] = useState<Clothing[]>([]);
  const [stats, setStats] = useState<WardrobeStats | null>(null);
  const [itemsLoading, setItemsLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [error, setError] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [version, setVersion] = useState(0);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const itemSeq = useRef(0);

  // 搜索防抖：输入停止 300ms 后写入筛选条件
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = searchText.trim();
      setFilters((prev) => (prev.q === q ? prev : { ...prev, q }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  // 筛选条件同步到地址栏，返回列表时可恢复
  useEffect(() => {
    const params = new URLSearchParams();
    (Object.keys(filters) as (keyof Filters)[]).forEach((k) => {
      if (filters[k]) params.set(k, filters[k]);
    });
    setSearchParams(params, { replace: true });
  }, [filters, setSearchParams]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    (Object.keys(filters) as (keyof Filters)[]).forEach((k) => {
      if (filters[k]) params.set(k, filters[k]);
    });
    return params.toString();
  }, [filters]);

  const fetchItems = useCallback(async () => {
    const seq = ++itemSeq.current;
    setItemsLoading(true);
    setError('');
    try {
      const res = await api.get<{ items: Clothing[]; total: number }>(`/api/clothing${queryString ? `?${queryString}` : ''}`);
      if (seq === itemSeq.current) setItems(res.items);
    } catch (err) {
      if (seq === itemSeq.current) setError(errorMessage(err));
    } finally {
      if (seq === itemSeq.current) setItemsLoading(false);
    }
  }, [queryString]);

  const fetchStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const res = await api.get<WardrobeStats>('/api/clothing/stats');
      setStats(res);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setStatsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems, version]);

  useEffect(() => {
    void fetchStats();
  }, [fetchStats, version]);

  const updateFilter = (patch: Partial<Filters>) => setFilters((prev) => ({ ...prev, ...patch }));

  const toggleQuick = (key: 'body_part' | 'element', value: string) => {
    updateFilter({ [key]: filters[key] === value ? '' : value } as Partial<Filters>);
  };

  const resetAll = () => {
    setFilters(EMPTY_FILTERS);
    setSearchText('');
  };

  const advancedCount = useMemo(
    () => [filters.category, filters.sub_category, filters.color, filters.season, filters.temp, filters.status].filter(Boolean).length,
    [filters],
  );
  const totalActive = useMemo(() => Object.values(filters).filter(Boolean).length, [filters]);

  const advancedChips = useMemo(() => {
    const list: { key: keyof Filters; label: string }[] = [];
    if (filters.category) list.push({ key: 'category', label: `大类：${config.category_groups[filters.category]?.name || filters.category}` });
    if (filters.sub_category) list.push({ key: 'sub_category', label: `品类：${filters.sub_category}` });
    if (filters.color) list.push({ key: 'color', label: `颜色：${filters.color}` });
    if (filters.season) list.push({ key: 'season', label: `季节：${filters.season}` });
    if (filters.temp) list.push({ key: 'temp', label: `适穿：${filters.temp}℃` });
    if (filters.status) list.push({ key: 'status', label: `状态：${filters.status}` });
    return list;
  }, [filters, config]);

  const markWorn = async (item: Clothing, e: ReactMouseEvent) => {
    e.stopPropagation();
    if (markingId) return;
    const nextStatus = item.status === '已穿' ? '可用' : '已穿';
    setMarkingId(item.id);
    try {
      await api.put(`/api/clothing/${encodeURIComponent(item.id)}`, { status: nextStatus });
      toast(nextStatus === '已穿' ? `「${item.name}」已标记为已穿` : `「${item.name}」已恢复为可用`, 'success');
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, status: nextStatus } : it)));
      setVersion((v) => v + 1);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setMarkingId(null);
    }
  };

  const loadDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await api.post<{ inserted: number; total: number }>('/api/demo/load');
      toast(res.inserted > 0 ? `已载入 ${res.inserted} 件示例单品` : '示例单品已经在衣柜里了', 'success');
      await refreshProfile();
      setVersion((v) => v + 1);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDemoLoading(false);
    }
  };

  const statsTotal = stats?.total ?? 0;
  const showFirstEmpty = !statsLoading && statsTotal === 0 && totalActive === 0;
  const summaryParts = [
    { key: 'top', label: '上衣', value: stats?.by_body_part.top ?? 0 },
    { key: 'bottom', label: '下装', value: stats?.by_body_part.bottom ?? 0 },
    { key: 'outerwear', label: '外套', value: stats?.by_body_part.outerwear ?? 0 },
    { key: 'inner', label: '内搭', value: stats?.by_body_part.inner ?? 0 },
    { key: 'shoes_bag', label: '鞋包', value: stats?.by_body_part.shoes_bag ?? 0 },
  ];

  return (
    <div className="page wardrobe-page">
      <header className="home-topbar">
        <div>
          <p className="eyebrow">MY WARDROBE</p>
          <h1 className="page-title">我的衣柜</h1>
          <p className="page-subtitle">
            {statsLoading ? '正在清点衣物…' : `共 ${statsTotal} 件 · 金木水火土，各有位置`}
          </p>
        </div>
        <Link to="/capture" className="btn btn--primary btn--sm">
          <Camera size={15} />
          拍照录入
        </Link>
      </header>

      <div className="search-row">
        <div className="search-box">
          <Search size={17} />
          <input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="搜索名称、颜色、材质、标签"
            aria-label="搜索衣服"
          />
          {searchText && (
            <button type="button" aria-label="清空搜索" onClick={() => setSearchText('')}>
              <X size={14} />
            </button>
          )}
        </div>
        <button type="button" className={`filter-btn ${advancedCount > 0 ? 'is-active' : ''}`} onClick={() => setSheetOpen(true)}>
          <SlidersHorizontal size={17} />
          筛选
          {advancedCount > 0 && <i>{advancedCount}</i>}
        </button>
      </div>

      {statsLoading && !stats ? (
        <div className="skeleton skeleton--summary" />
      ) : (
        <section className="wardrobe-summary card">
          <div className="summary-parts">
            {summaryParts.map((p) => (
              <div key={p.key} className="summary-part">
                <strong>{p.value}</strong>
                <span>{p.label}</span>
              </div>
            ))}
          </div>
          <div className="summary-elements">
            <div className="summary-elements__head">
              <span>五行分布</span>
              <small>点击可筛选</small>
            </div>
            <div className="element-bar" aria-label="五行分布比例">
              {stats && statsTotal > 0 ? (
                config.element_order
                  .filter((el) => (stats.by_element[el] || 0) > 0)
                  .map((el) => (
                    <i
                      key={el}
                      style={{ flexGrow: stats.by_element[el], background: config.elements[el].color }}
                      title={`${config.elements[el].element_name} ${stats.by_element[el]} 件`}
                    />
                  ))
              ) : (
                <i className="element-bar__empty" />
              )}
            </div>
            <div className="element-legend">
              {config.element_order.map((el) => {
                const active = filters.element === el;
                const count = stats?.by_element[el] ?? 0;
                return (
                  <button
                    key={el}
                    type="button"
                    className={`element-legend__item ${active ? 'is-active' : ''}`}
                    style={elementVars(config, el)}
                    onClick={() => toggleQuick('element', el)}
                    aria-pressed={active}
                    title={`筛选${config.elements[el].element_name}系衣物`}
                  >
                    <span className="element-legend__dot" />
                    <span className="element-legend__name">{config.elements[el].element_name}</span>
                    <b>{count}</b>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <div className="quick-chips" role="tablist" aria-label="按穿搭部位筛选">
        <button
          type="button"
          role="tab"
          aria-selected={filters.body_part === ''}
          className={`chip chip--tab ${filters.body_part === '' ? 'is-active' : ''}`}
          onClick={() => updateFilter({ body_part: '' })}
        >
          全部
        </button>
        {config.body_part_order.map((bp) => (
          <button
            key={bp}
            type="button"
            role="tab"
            aria-selected={filters.body_part === bp}
            className={`chip chip--tab ${filters.body_part === bp ? 'is-active' : ''}`}
            onClick={() => toggleQuick('body_part', bp)}
          >
            {config.body_parts[bp].name}
          </button>
        ))}
      </div>

      {advancedChips.length > 0 && (
        <div className="active-filters">
          {advancedChips.map((c) => (
            <button key={c.key} type="button" className="active-filter" onClick={() => updateFilter({ [c.key]: '' } as Partial<Filters>)}>
              {c.label}
              <X size={12} />
            </button>
          ))}
          <button type="button" className="text-btn" onClick={resetAll}>
            清除全部
          </button>
        </div>
      )}

      {itemsLoading && items.length === 0 && !error && (
        <div className="closet-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton skeleton--card" />
          ))}
        </div>
      )}

      {error && items.length === 0 && (
        <section className="state-card state-card--compact">
          <p>{error}</p>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => void fetchItems()}>
            重新加载
          </button>
        </section>
      )}

      {!itemsLoading && !error && items.length === 0 && (
        showFirstEmpty ? (
          <section className="empty-look-card empty-look-card--wardrobe">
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
            <h3>衣柜里还没有衣服</h3>
            <p>拍下第一件衣服，系统会识别品类、主色与五行；也可以先载入示例衣柜体验完整流程。</p>
            <div className="empty-look-card__actions">
              <Link to="/capture" className="btn btn--primary">
                <Camera size={16} />
                拍照录入第一件
              </Link>
              <button type="button" className="btn btn--ghost" onClick={() => void loadDemo()} disabled={demoLoading}>
                {demoLoading ? '载入中…' : '载入示例衣柜'}
              </button>
            </div>
          </section>
        ) : (
          <section className="state-card state-card--compact">
            <div className="state-card__icon state-card__icon--warm">
              <Search size={22} />
            </div>
            <h3>没有找到符合条件的衣服</h3>
            <p>试试减少筛选条件，或换一个关键词。</p>
            <button type="button" className="btn btn--primary btn--sm" onClick={resetAll}>
              <RotateCcw size={14} />
              清除筛选
            </button>
          </section>
        )
      )}

      {items.length > 0 && (
        <>
          <div className="result-head">
            <span>{itemsLoading ? '正在更新…' : `找到 ${items.length} 件`}</span>
            {totalActive > 0 && (
              <button type="button" className="text-btn" onClick={resetAll}>
                <RotateCcw size={13} />
                重置筛选
              </button>
            )}
          </div>
          <div className={`closet-grid ${itemsLoading ? 'is-refreshing' : ''}`}>
            {items.map((item) => (
              <article
                key={item.id}
                className="closet-card"
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/wardrobe/${item.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/wardrobe/${item.id}`);
                  }
                }}
              >
                <div className="closet-card__img" style={elementVars(config, item.element)}>
                  <ClothingImage
                    src={item.image_url}
                    alt={item.name}
                    subCategory={item.sub_category}
                    mainColor={item.main_color}
                    colorHex={item.main_color_hex}
                    element={item.element}
                  />
                  <span className="closet-card__element">{item.element_name}</span>
                  {item.status !== '可用' && (
                    <span className={`closet-card__status closet-card__status--${item.status === '已穿' ? 'worn' : 'paused'}`}>
                      {item.status}
                    </span>
                  )}
                  <button
                    type="button"
                    className={`wear-toggle ${item.status === '已穿' ? 'is-worn' : ''}`}
                    aria-label={item.status === '已穿' ? `取消已穿标记：${item.name}` : `标记已穿：${item.name}`}
                    aria-pressed={item.status === '已穿'}
                    disabled={markingId === item.id}
                    onClick={(e) => void markWorn(item, e)}
                  >
                    <Check size={14} strokeWidth={2.8} />
                  </button>
                </div>
                <div className="closet-card__body">
                  <h3>{item.name}</h3>
                  <p className="closet-card__meta">
                    <span>{item.sub_category}</span>
                    <i />
                    <span>{item.main_color}</span>
                  </p>
                  <p className="closet-card__temp">
                    {item.temperature_min}—{item.temperature_max}℃ · {item.thickness}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <FilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        onApply={(next) => setFilters(next)}
        onResetAll={resetAll}
      />
    </div>
  );
}
