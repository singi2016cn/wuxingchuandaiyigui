import type { CSSProperties } from 'react';
import { useApp } from '../context';
import type { ElementCode } from '../types';
import { swatchStyle } from '../utils';

interface ElementSealProps {
  element: ElementCode;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  variant?: 'soft' | 'solid';
  className?: string;
}

export function elementVars(config: ReturnType<typeof useApp>['config'], element: ElementCode): CSSProperties {
  const theme = config.elements[element];
  return {
    ['--el' as string]: theme?.color || '#7A756B',
    ['--el-soft' as string]: theme?.soft || '#EFEAE0',
    ['--el-ink' as string]: theme?.ink || '#4B463D',
  };
}

export function ElementSeal({ element, size = 'md', variant = 'soft', className = '' }: ElementSealProps) {
  const { config } = useApp();
  const info = config.elements[element];
  return (
    <span
      className={`el-seal el-seal--${size} el-seal--${variant} ${className}`}
      style={elementVars(config, element)}
      title={`${info?.element_name || ''} · 五行`}
    >
      {info?.element_name || element}
    </span>
  );
}

interface ColorDotProps {
  color: string;
  size?: number;
  className?: string;
}

export function ColorDot({ color, size = 12, className = '' }: ColorDotProps) {
  const { config } = useApp();
  return (
    <span
      className={`color-dot ${className}`}
      style={{ ...swatchStyle(color, config), width: size, height: size }}
      aria-label={color}
      title={color}
    />
  );
}
