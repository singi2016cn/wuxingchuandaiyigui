import { useEffect, useMemo, useState } from 'react';
import { Shirt } from 'lucide-react';
import { useApp } from '../context';
import { IS_DEMO } from '../env';
import { garmentSvg } from '../../../server/lib/garmentSvg.js';
import type { ElementCode } from '../types';

interface ClothingImageProps {
  src?: string;
  alt: string;
  subCategory?: string;
  mainColor?: string;
  colorHex?: string;
  element?: ElementCode;
  className?: string;
  eager?: boolean;
}

export function ClothingImage({ src, alt, subCategory, mainColor, colorHex, element, className = '', eager = false }: ClothingImageProps) {
  const { config } = useApp();
  const [stage, setStage] = useState<'primary' | 'fallback' | 'failed'>('primary');

  useEffect(() => {
    setStage('primary');
  }, [src]);

  const fallbackUrl = useMemo(() => {
    const preview = (subCategory && config.sub_categories[subCategory]?.preview) || 'tshirt';
    const resolvedHex = (
      colorHex ||
      (mainColor && config.colors_by_name[mainColor]?.hex) ||
      (element && config.elements[element]?.soft) ||
      '#EFE7D7'
    ).replace('#', '');
    const accent = (element ? config.elements[element]?.color : '')?.replace('#', '') || 'C9B79A';
    if (IS_DEMO) {
      // 静态演示模式没有服务端接口，直接在浏览器生成衣物插画
      const svg = garmentSvg({ type: preview, color: resolvedHex, accent });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    }
    return `/api/garment-preview?type=${encodeURIComponent(preview)}&color=${resolvedHex}&accent=${accent}`;
  }, [config, subCategory, mainColor, colorHex, element]);

  if (stage === 'failed' || (!src && !subCategory)) {
    return (
      <div className={`clothing-img clothing-img--placeholder ${className}`} aria-label={alt} role="img">
        <Shirt size={28} strokeWidth={1.5} />
      </div>
    );
  }

  const currentSrc = stage === 'primary' && src ? src : fallbackUrl;
  return (
    <img
      className={`clothing-img ${className}`}
      src={currentSrc}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      onError={() => {
        if (stage === 'primary' && fallbackUrl !== src) setStage('fallback');
        else setStage('failed');
      }}
    />
  );
}
