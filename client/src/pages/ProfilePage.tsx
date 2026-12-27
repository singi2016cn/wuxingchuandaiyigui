import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  CloudSun,
  Database,
  History,
  MapPin,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { BodyPartCode, CorrectionItem, ElementCode, OutfitRecord, Profile } from '../types';
import { formatDateTimeShort, monthDay, toDateStr } from '../utils';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Sheet } from '../components/Sheet';

const FIELD_LABELS: Record<string, string> = {
  category: '品类大类',
  sub_category: '具体品类',
  body_part: '穿搭部位',
  main_color: '主色',
  secondary_colors: '辅色',
  element: '五行',
  material: '材质',
  thickness: '厚薄',
  temperature_min: '最低温',
  temperature_max: '最高温',
  season: '季节',
};

export function ProfilePage() {
  const { config, profile, setProfile, refreshProfile, toast } = useApp();
  const today = toDateStr(new Date());
  const [corrections, setCorrections] = useState<CorrectionItem[]>([]);
  const [records, setRecords] = useState<OutfitRecord[]>([]);
  const [auxLoading, setAuxLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [nickname, setNickname] = useState(profile.nickname);
  const [city, setCity] = useState(profile.city);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const loadAux = useCallback(async () => {
    setAuxLoading(true);
    try {
      const [c, r] = await Promise.all([
        api.get<{ items: CorrectionItem[] }>('/api/corrections?limit=5'),
        api.get<{ items: OutfitRecord[] }>('/api/outfit/records?limit=4'),
      ]);
      setCorrections(c.items);
      setRecords(r.items);
    } catch {
      /* 辅助信息加载失败不阻塞页面 */
    } finally {
      setAuxLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
    void loadAux();
  }, [refreshProfile, loadAux]);

  const openEdit = () => {
    setNickname(profile.nickname);
    setCity(profile.city);
    setProfileError('');
    setEditOpen(true);
  };

  const saveProfile = async () => {
    if (profileSaving) return;
    if (!nickname.trim()) {
      setProfileError('昵称不能为空');
      return;
    }
    if (!city.trim()) {
      setProfileError('城市不能为空');
      return;
    }
    setProfileSaving(true);
    setProfileError('');
    try {
      const updated = await api.put<Profile>('/api/profile', { nickname: nickname.trim(), city: city.trim() });
      setProfile(updated);
      setEditOpen(false);
      toast('个人资料已更新', 'success');
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setProfileSaving(false);
    }
  };

  const loadDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await api.post<{ inserted: number; total: number }>('/api/demo/load');
      toast(res.inserted > 0 ? `已载入 ${res.inserted} 件示例单品` : '示例单品已经在衣柜里了', 'success');
      await refreshProfile();
      await loadAux();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDemoLoading(false);
    }
  };

  const clearWardrobe = async () => {
    setClearing(true);
    try {
      const res = await api.del<{ deleted: number }>('/api/clothing');
      toast(`已清空衣柜（${res.deleted} 件）`, 'success');
      setClearOpen(false);
      await refreshProfile();
      await loadAux();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setClearing(false);
    }
  };

  const cityOptions = useMemo(() => {
    const popular = ['桂林', '南宁', '柳州', '广州', '深圳', '北京', '上海', '杭州', '成都'];
    return [...new Set([profile.city, ...popular])].slice(0, 10);
  }, [profile.city]);

  const formatValue = (field: string, value: unknown): string => {
    if (Array.isArray(value)) return value.length ? value.join('、') : '无';
    if (value === null || value === undefined || value === '') return '空';
    if (field === 'element') return config.elements[value as ElementCode]?.element_name || String(value);
    if (field === 'category') return config.category_groups[String(value)]?.name || String(value);
    if (field === 'body_part') return config.body_parts[value as BodyPartCode]?.name || String(value);
    if (field === 'temperature_min' || field === 'temperature_max') return `${value}℃`;
    return String(value);
  };

  const stats = profile.stats;
  const avatarChar = (profile.nickname || '五').trim().slice(0, 1) || '五';

  return (
    <div className="page profile-page">
      <header className="me-header">
        <p className="eyebrow">PROFILE</p>
        <h1 className="page-title">我的</h1>
      </header>

      <div className="profile-layout">
      <div className="profile-col profile-col--side">
      <section className="profile-card">
        <div className="profile-card__top">
          <div className="profile-avatar" aria-hidden="true">
            {avatarChar}
          </div>
          <div className="profile-card__info">
            <h2>{profile.nickname}</h2>
            <p>
              <MapPin size={13} />
              {profile.city} · 五行穿搭日常
            </p>
          </div>
          <button type="button" className="btn btn--soft btn--sm" onClick={openEdit}>
            <Pencil size={13} />
            编辑
          </button>
        </div>
        <div className="profile-stats">
          <div>
            <strong>{stats.clothing_count}</strong>
            <span>衣柜单品</span>
          </div>
          <div>
            <strong>{stats.correction_count}</strong>
            <span>人工修正</span>
          </div>
          <div>
            <strong>{stats.outfit_record_count}</strong>
            <span>穿搭记录</span>
          </div>
        </div>
      </section>

      <section className="me-menu card">
        <Link to={`/element-dates?date=${today}`} className="me-row">
          <span className="me-row__icon me-row__icon--jade">
            <CalendarDays size={19} />
          </span>
          <span className="me-row__body">
            <strong>日期五行管理</strong>
            <small>官方日期表优先 · 支持手动新增与覆盖</small>
          </span>
          <ChevronRight size={17} className="me-row__chevron" />
        </Link>
        <div className="me-row me-row--static">
          <span className="me-row__icon me-row__icon--sky">
            <CloudSun size={19} />
          </span>
          <span className="me-row__body">
            <strong>天气与城市</strong>
            <small>{profile.city} · 自动获取天气，可在今日穿搭中手动填写覆盖</small>
          </span>
        </div>
      </section>
      </div>

      <div className="profile-col profile-col--main">
      <section className="me-card card">
        <div className="me-card__head">
          <div className="me-card__title">
            <span className="me-card__icon me-card__icon--clay">
              <Sparkles size={17} />
            </span>
            <div>
              <h3>识别优化记录</h3>
              <p>
                共 {stats.correction_count} 条修正
                {stats.learned_rule_count > 0 ? ` · 已学习 ${stats.learned_rule_count} 条颜色→五行规则` : ''}
              </p>
            </div>
          </div>
        </div>
        <p className="me-card__desc">
          每次确认识别结果时，你的修改都会自动记录；如果保持主色不变、只修正了五行，后续同色衣物会参考你的习惯。
        </p>
        {auxLoading ? (
          <div className="mini-skeleton" />
        ) : corrections.length === 0 ? (
          <p className="me-empty">还没有修正记录。在「确认识别结果」页改动任意字段并保存后，这里会出现记录。</p>
        ) : (
          <ul className="correction-list">
            {corrections.map((c) => (
              <li key={c.id}>
                <div className="correction-list__main">
                  <span className="correction-field">{FIELD_LABELS[c.field_name] || c.field_name}</span>
                  <span className="correction-old">{formatValue(c.field_name, c.suggested_value)}</span>
                  <ArrowRight size={12} />
                  <span className="correction-new">{formatValue(c.field_name, c.corrected_value)}</span>
                </div>
                <small>{formatDateTimeShort(c.created_at)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="me-card card">
        <div className="me-card__head">
          <div className="me-card__title">
            <span className="me-card__icon me-card__icon--sky">
              <History size={17} />
            </span>
            <div>
              <h3>最近穿搭记录</h3>
              <p>每天生成推荐时自动留存</p>
            </div>
          </div>
        </div>
        {auxLoading ? (
          <div className="mini-skeleton" />
        ) : records.length === 0 ? (
          <p className="me-empty">还没有穿搭记录。生成一次今日穿搭后，这里会显示当天最高分方案。</p>
        ) : (
          <ul className="record-list">
            {records.map((r) => (
              <li key={r.id}>
                <Link to={`/?date=${r.date}`} className="record-row">
                  <span className="record-date">
                    <b>{monthDay(r.date)}</b>
                    <small>{r.city}</small>
                  </span>
                  <span className="record-body">
                    <strong>
                      {r.top_outfit?.scheme_name || '今日穿搭'}
                      {r.top_outfit?.score != null ? ` · ${r.top_outfit.score} 分` : ''}
                    </strong>
                    <small>{r.top_outfit?.items?.join(' + ') || '—'}</small>
                  </span>
                  <ChevronRight size={15} className="me-row__chevron" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="me-card card">
        <div className="me-card__head">
          <div className="me-card__title">
            <span className="me-card__icon me-card__icon--earth">
              <Database size={17} />
            </span>
            <div>
              <h3>衣柜数据</h3>
              <p>当前共 {stats.clothing_count} 件衣服</p>
            </div>
          </div>
        </div>
        <div className="data-actions">
          <button type="button" className="btn btn--soft" onClick={() => void loadDemo()} disabled={demoLoading || clearing}>
            <RefreshCw size={15} className={demoLoading ? 'spin' : ''} />
            {demoLoading ? '载入中…' : '载入示例衣柜'}
          </button>
          <button type="button" className="btn btn--danger-outline" onClick={() => setClearOpen(true)} disabled={stats.clothing_count === 0 || demoLoading}>
            <Trash2 size={15} />
            清空衣柜
          </button>
        </div>
        <p className="me-card__desc me-card__desc--last">示例衣柜包含 14 件适合演示五行搭配的单品，只会补齐缺少的示例，不会覆盖你已录入或修改过的衣服。</p>
      </section>

      <section className="about-card">
        <div className="about-card__head">
          <span className="brand__seal brand__seal--sm">五</span>
          <div>
            <strong>五色衣橱</strong>
            <small>五行穿搭衣柜 · 第一版 H5 · v1.0</small>
          </div>
          <ShieldCheck size={18} />
        </div>
        <ul>
          <li>五行配色规则与日期五行均保存在后台，可配置、可手动维护。</li>
          <li>日期五行优先使用官方日期表，缺失日期按 12 日循环推算兜底。</li>
          <li>识别结果始终可人工修改，只提示缺少的部位与颜色，不做购买推荐。</li>
        </ul>
      </section>
      </div>
      </div>

      <p className="me-footer">让每天的衣橱，顺着五行的节奏。</p>

      <Sheet
        open={editOpen}
        onClose={() => !profileSaving && setEditOpen(false)}
        title="编辑个人资料"
        subtitle="昵称和城市会用于每日天气与穿搭推荐"
        footer={
          <div className="sheet-actions">
            <button type="button" className="btn btn--ghost" onClick={() => setEditOpen(false)} disabled={profileSaving}>
              取消
            </button>
            <button type="button" className="btn btn--primary btn--grow" onClick={() => void saveProfile()} disabled={profileSaving}>
              {profileSaving ? '保存中…' : '保存资料'}
            </button>
          </div>
        }
      >
        <div className="profile-form">
          <label className="field">
            <span className="field__label">昵称</span>
            <input className="input" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={12} placeholder="怎么称呼你" />
          </label>
          <label className="field">
            <span className="field__label">所在城市</span>
            <input className="input" value={city} onChange={(e) => setCity(e.target.value)} maxLength={20} placeholder="例如：桂林" />
          </label>
          <div className="field">
            <span className="field__label">常用城市</span>
            <div className="chip-wrap">
              {cityOptions.map((c) => (
                <button key={c} type="button" className={`chip chip--sm ${city === c ? 'is-active' : ''}`} onClick={() => setCity(c)}>
                  {c}
                </button>
              ))}
            </div>
            <p className="field-hint">已内置常用城市天气坐标；其他城市会尝试自动匹配，失败时可在今日穿搭里手动填写天气。</p>
          </div>
          {profileError && <p className="field__error">{profileError}</p>}
        </div>
      </Sheet>

      <ConfirmDialog
        open={clearOpen}
        title="清空整个衣柜？"
        description={`将删除全部 ${stats.clothing_count} 件衣服且无法恢复；日期五行配置与识别修正记录会保留。`}
        confirmText="确认清空"
        danger
        loading={clearing}
        onConfirm={() => void clearWardrobe()}
        onClose={() => setClearOpen(false)}
      />
    </div>
  );
}
