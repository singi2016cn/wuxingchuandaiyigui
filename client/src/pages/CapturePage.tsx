import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { RecognitionResult } from '../types';
import { compressImage, formatBytes } from '../utils';
import { PageHeader } from '../components/PageHeader';

export const PENDING_DRAFTS_KEY = 'wx_pending_drafts';
const MAX_FILES = 9;

type ItemStatus = 'compressing' | 'ready' | 'compress_failed' | 'uploading' | 'done' | 'failed';

interface SelectedItem {
  id: string;
  originalName: string;
  previewUrl: string;
  file: File | null;
  originalSize: number;
  compressedSize: number;
  status: ItemStatus;
  draftId?: string;
  error?: string;
}

const STATUS_TEXT: Record<ItemStatus, string> = {
  compressing: '压缩中',
  ready: '待识别',
  compress_failed: '无法读取',
  uploading: '识别中',
  done: '已识别',
  failed: '识别失败',
};

function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
}

async function runWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const idx = next;
      next += 1;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

export function CapturePage() {
  const navigate = useNavigate();
  const { toast } = useApp();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<SelectedItem[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [dragging, setDragging] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
  }, []);

  const patchItem = useCallback((id: string, patch: Partial<SelectedItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      if (!incoming.length) return;
      const images = incoming.filter(isImageFile);
      if (!images.length) {
        toast('请选择衣服图片（JPG / PNG / WebP）', 'warning');
        return;
      }
      if (images.length < incoming.length) toast('已忽略非图片文件', 'warning');
      const room = MAX_FILES - itemsRef.current.length;
      if (room <= 0) {
        toast(`一次最多识别 ${MAX_FILES} 张，请分批上传`, 'warning');
        return;
      }
      const accepted = images.slice(0, room);
      if (accepted.length < images.length) toast(`一次最多 ${MAX_FILES} 张，已保留前 ${room} 张`, 'warning');
      const now = Date.now();
      const newItems: SelectedItem[] = accepted.map((file, i) => ({
        id: `sel_${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        originalName: file.name || '衣服照片',
        previewUrl: '',
        file: null,
        originalSize: file.size,
        compressedSize: 0,
        status: 'compressing',
      }));
      setItems((prev) => [...prev, ...newItems]);

      accepted.forEach((file, i) => {
        const local = newItems[i];
        compressImage(file)
          .then((res) => {
            patchItem(local.id, {
              previewUrl: res.previewUrl,
              file: res.file,
              originalSize: res.originalSize,
              compressedSize: res.compressedSize,
              status: 'ready',
              error: undefined,
            });
          })
          .catch(() => {
            patchItem(local.id, {
              status: 'compress_failed',
              error: '无法读取或压缩这张图片，请换一张 JPG / PNG 图片',
            });
          });
      });
    },
    [patchItem, toast],
  );

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addFiles(e.target.files);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (processing) return;
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  const removeItem = (id: string) => {
    if (processing) return;
    const target = itemsRef.current.find((it) => it.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const clearAll = () => {
    if (processing) return;
    itemsRef.current.forEach((it) => {
      if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    });
    setItems([]);
  };

  const uploadOne = useCallback(
    async (entry: SelectedItem, mode: 'auto' | 'manual' = 'auto'): Promise<RecognitionResult | null> => {
      if (!entry.file) {
        patchItem(entry.id, { status: 'compress_failed', error: '图片未能读取，请重新选择' });
        return null;
      }
      patchItem(entry.id, { status: 'uploading', error: undefined });
      try {
        const result = await api.upload<RecognitionResult>(
          `/api/clothing/recognize${mode === 'manual' ? '?mode=manual' : ''}`,
          entry.file,
        );
        patchItem(entry.id, { status: 'done', draftId: result.draft_id, error: undefined });
        return result;
      } catch (err) {
        patchItem(entry.id, { status: 'failed', error: errorMessage(err) });
        return null;
      }
    },
    [patchItem],
  );

  const goConfirm = (draftIds: string[]) => {
    if (!draftIds.length) return;
    sessionStorage.setItem(PENDING_DRAFTS_KEY, JSON.stringify(draftIds.slice(1)));
    navigate(`/confirm/${draftIds[0]}`);
  };

  const startRecognition = async () => {
    if (processing) return;
    const targets = itemsRef.current.filter((it) => it.file && (it.status === 'ready' || it.status === 'failed'));
    if (!targets.length) {
      toast('请先添加待识别的衣服图片', 'warning');
      return;
    }
    setProcessing(true);
    setProgress({ done: 0, total: targets.length });
    let finished = 0;
    const results = await runWithConcurrency(targets, 2, async (entry) => {
      const res = await uploadOne(entry, 'auto');
      finished += 1;
      setProgress({ done: finished, total: targets.length });
      return res;
    });
    const draftIds = results.filter((r): r is RecognitionResult => Boolean(r)).map((r) => r.draft_id);
    if (draftIds.length) {
      goConfirm(draftIds);
    } else {
      setProcessing(false);
      toast('识别没有成功，请检查网络后重试，或点击单张图片的「手动填写」', 'error');
    }
  };

  const handleSingle = async (entry: SelectedItem, mode: 'auto' | 'manual') => {
    if (processing) return;
    const res = await uploadOne(entry, mode);
    if (res) {
      sessionStorage.removeItem(PENDING_DRAFTS_KEY);
      navigate(`/confirm/${res.draft_id}`);
    } else {
      toast(mode === 'manual' ? '上传失败，请检查网络后重试' : '重新识别失败，可尝试「手动填写」', 'error');
    }
  };

  const readyCount = items.filter((it) => it.file && (it.status === 'ready' || it.status === 'failed')).length;
  const compressing = items.some((it) => it.status === 'compressing');
  const uploading = items.some((it) => it.status === 'uploading');
  const busy = processing || uploading;

  return (
    <div className="page capture-page">
      <PageHeader title="拍照录入" subtitle="拍下或上传衣服，自动识别颜色与品类" backTo="/" />

      <div
        className={`upload-zone ${dragging ? 'is-dragging' : ''}`}
        onClick={() => galleryRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!processing) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') galleryRef.current?.click();
        }}
      >
        <div className="upload-zone__art" aria-hidden="true">
          <span className="upload-zone__ring upload-zone__ring--outer" />
          <span className="upload-zone__ring upload-zone__ring--inner" />
          <span className="upload-zone__icon">
            <Camera size={28} strokeWidth={1.7} />
          </span>
          <span className="upload-zone__badge upload-zone__badge--1">色</span>
          <span className="upload-zone__badge upload-zone__badge--2">形</span>
        </div>
        <h2>拍照或从相册选择</h2>
        <p>一次可上传多张，自动压缩至 1600px 以内</p>
        <span className="upload-zone__link">点击此处从相册选择</span>
      </div>

      <div className="capture-buttons">
        <button type="button" className="btn btn--primary btn--lg" onClick={() => cameraRef.current?.click()} disabled={processing || items.length >= MAX_FILES}>
          <Camera size={18} />
          拍照
        </button>
        <button type="button" className="btn btn--outline btn--lg" onClick={() => galleryRef.current?.click()} disabled={processing || items.length >= MAX_FILES}>
          <ImagePlus size={18} />
          从相册选择
        </button>
      </div>

      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onInputChange} />
      <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={onInputChange} />

      {items.length > 0 && (
        <section className="capture-list-section">
          <div className="section-head section-head--compact">
            <div>
              <h2 className="section-heading">待识别单品</h2>
              <p className="section-sub">
                已选 {items.length} 张{compressing ? ' · 正在压缩图片…' : ''}
              </p>
            </div>
            {!busy && (
              <button type="button" className="text-btn" onClick={clearAll}>
                <Trash2 size={14} />
                清空
              </button>
            )}
          </div>

          <div className="capture-list">
            {items.map((it) => {
              const spinning = it.status === 'compressing' || it.status === 'uploading';
              const failed = it.status === 'failed' || it.status === 'compress_failed';
              return (
                <article key={it.id} className={`capture-item capture-item--${it.status}`}>
                  <div className="capture-item__thumb">
                    {it.previewUrl ? (
                      <img src={it.previewUrl} alt={it.originalName} />
                    ) : (
                      <div className="capture-item__thumb-empty">
                        {it.status === 'compress_failed' ? <AlertCircle size={22} /> : <LoaderCircle size={22} className="spin" />}
                      </div>
                    )}
                  </div>
                  <div className="capture-item__info">
                    <p className="capture-item__name">{it.originalName}</p>
                    <p className="capture-item__size">
                      {it.status === 'compress_failed'
                        ? '读取失败'
                        : it.file
                          ? `${formatBytes(it.originalSize)} → ${formatBytes(it.compressedSize)}`
                          : formatBytes(it.originalSize)}
                    </p>
                    <span className={`status-pill status-pill--${it.status}`}>
                      {spinning && <LoaderCircle size={12} className="spin" />}
                      {it.status === 'done' && <CheckCircle2 size={12} />}
                      {failed && <AlertCircle size={12} />}
                      {STATUS_TEXT[it.status]}
                    </span>
                    {failed && it.error && <p className="capture-item__error">{it.error}</p>}
                    {it.status === 'failed' && it.file && !busy && (
                      <div className="capture-item__retry">
                        <button type="button" className="mini-btn" onClick={() => void handleSingle(it, 'auto')}>
                          <RefreshCw size={12} />
                          重试识别
                        </button>
                        <button type="button" className="mini-btn mini-btn--ghost" onClick={() => void handleSingle(it, 'manual')}>
                          手动填写
                        </button>
                      </div>
                    )}
                  </div>
                  {!busy && !spinning && (
                    <button type="button" className="capture-item__remove" aria-label={`移除 ${it.originalName}`} onClick={() => removeItem(it.id)}>
                      <X size={15} />
                    </button>
                  )}
                </article>
              );
            })}
          </div>

          {busy && (
            <div className="capture-progress" role="status">
              <LoaderCircle size={15} className="spin" />
              <span>
                正在识别 {progress.done} / {progress.total || items.length} 张，请稍候…
              </span>
            </div>
          )}

          <button
            type="button"
            className="btn btn--primary btn--lg btn--block capture-start"
            onClick={() => void startRecognition()}
            disabled={busy || compressing || readyCount === 0}
          >
            <Sparkles size={18} />
            {busy ? '识别中…' : `开始智能识别${readyCount ? `（${readyCount} 张）` : ''}`}
          </button>
          <p className="capture-note">识别结果仅作建议，下一步可以逐项核对、修改全部信息后再保存。</p>
        </section>
      )}

      <section className="tips-card">
        <div className="tips-card__title">
          <Sparkles size={15} />
          <h3>拍得准的小贴士</h3>
        </div>
        <ul>
          <li>把衣服平铺或挂在干净背景前，避免褶皱和遮挡。</li>
          <li>光线尽量均匀，减少强烈阴影和偏色。</li>
          <li>系统会先看主色、再看品类线索；品类与五行都可在下一步手动修改。</li>
        </ul>
      </section>
    </div>
  );
}
