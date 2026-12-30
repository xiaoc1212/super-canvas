import { resolvePublicAsset } from '../utils/publicAsset';

interface AppLogoProps {
  size?: number;
  className?: string;
}

/** 应用图标：小尺寸用简化版，保证笔迹清晰 */
export function AppLogo({ size = 24, className = '' }: AppLogoProps) {
  return (
    <img
      src={resolvePublicAsset(size <= 32 ? 'favicon.svg' : 'icon.png')}
      width={size}
      height={size}
      alt=""
      draggable={false}
      className={`shrink-0 select-none ${className}`}
    />
  );
}
