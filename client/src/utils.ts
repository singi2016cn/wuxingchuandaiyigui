import type { CSSProperties } from 'react';
import type { AppConfig, Clothing, ClothingFormValue, ElementCode, RecognitionResult, Thickness, BodyPartCode, Season, ClothingStatus } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateUTC(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatUTCDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(dateStr: string, n: number): string {
  const d = parseDateUTC(dateStr);
  d.setUTCDate(d.getUTCDate() + n);
  return formatUTCDate(d);
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function weekdayOf(dateStr: string): string {
  return WEEKDAYS[parseDateUTC(dateStr).getUTCDay()];
}

export function chineseDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

export function monthDay(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}月${d}日`;
}

export function isToday(dateStr: string): boolean {
  return dateStr === toDateStr(new Date());
}

export function formatDateTimeShort(value: string): string {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/.exec(value);
  if (!m) return value;
  return `${Number(m[2])}月${Number(m[3])}日 ${m[4]}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function swatchStyle(name: string, config: AppConfig): CSSProperties {
  if (name === '花色') {
    return {
      background:
        'conic-gradient(from 40deg, #c96a82 0 25%, #e6c243 0 50%, #4d8b58 0 75%, #3e6ca6 0)',
    };
  }
  return { background: config.colors_by_name[name]?.hex || '#CCCCCC' };
}

export function contrastText(hex: string): string {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return '#2A2620';
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 155 ? '#2A2620' : '#FFFFFF';
}

export function formFromClothing(item: Clothing): ClothingFormValue {
  return {
    name: item.name,
    category: item.category,
    sub_category: item.sub_category,
    body_part: item.body_part,
    main_color: item.main_color,
    secondary_colors: [...(item.secondary_colors || [])],
    element: item.element,
    material: item.material,
    thickness: item.thickness,
    temperature_min: item.temperature_min,
    temperature_max: item.temperature_max,
    season: [...(item.season || [])],
    tags: [...(item.tags || [])],
    status: item.status,
  };
}

export function formFromRecognition(result: RecognitionResult, config: AppConfig): ClothingFormValue {
  const subInfo = config.sub_categories[result.sub_category] || config.sub_categories['T恤'];
  const bodyPart = (result.body_part_code || subInfo.body_part) as BodyPartCode;
  return {
    name: result.name || `${result.main_color}${result.sub_category}`,
    category: result.category_group || subInfo.group,
    sub_category: result.sub_category || 'T恤',
    body_part: bodyPart,
    main_color: result.main_color,
    secondary_colors: [...(result.secondary_colors || [])],
    element: (result.element_code || config.colors_by_name[result.main_color]?.element || 'metal') as ElementCode,
    material: result.material || subInfo.material,
    thickness: result.thickness || subInfo.thickness,
    temperature_min: Number(result.temperature_min ?? subInfo.temp[0]),
    temperature_max: Number(result.temperature_max ?? subInfo.temp[1]),
    season: [...(result.season || subInfo.seasons)] as Season[],
    tags: [...(result.tags || subInfo.tags)],
    status: '可用',
  };
}

export function defaultForm(config: AppConfig): ClothingFormValue {
  const info = config.sub_categories['T恤'];
  return {
    name: '白色T恤',
    category: 'top',
    sub_category: 'T恤',
    body_part: info.body_part,
    main_color: '白色',
    secondary_colors: [],
    element: config.colors_by_name['白色']?.element || 'metal',
    material: info.material,
    thickness: info.thickness,
    temperature_min: info.temp[0],
    temperature_max: info.temp[1],
    season: [...info.seasons],
    tags: [...info.tags],
    status: '可用',
  };
}

export function payloadFromForm(value: ClothingFormValue) {
  return {
    name: value.name.trim(),
    category: value.category,
    sub_category: value.sub_category,
    body_part: value.body_part,
    main_color: value.main_color,
    secondary_colors: value.secondary_colors,
    element: value.element,
    material: value.material,
    thickness: value.thickness as Thickness,
    temperature_min: Number(value.temperature_min),
    temperature_max: Number(value.temperature_max),
    season: value.season as Season[],
    tags: value.tags,
    status: value.status as ClothingStatus,
  };
}

export interface CompressedImage {
  file: File;
  previewUrl: string;
  originalSize: number;
  compressedSize: number;
  originalName: string;
}

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = url;
  });
}

export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<CompressedImage> {
  const previewUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(previewUrl);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.fillStyle = '#F7F4EE';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('compress failed');
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'clothing';
    const compressed = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
    return {
      file: compressed,
      previewUrl,
      originalSize: file.size,
      compressedSize: compressed.size,
      originalName: file.name || `${baseName}.jpg`,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}
