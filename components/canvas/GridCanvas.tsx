/**
 * GridCanvas.tsx
 * 画布背景点阵网格渲染组件（Canvas 2D）
 * 提取自 ContentArea.tsx — 事件驱动重绘，不再使用无限 rAF 循环
 *
 * 性能优化：
 *  - 使用 fillRect 代替 arc（快 3-5 倍）
 *  - 缓存 getComputedStyle 颜色值，避免每帧触发 style recalc
 *  - 合并多个 MotionValue change 到同一 rAF
 */
import React, { useEffect, useRef } from 'react';

interface GridCanvasProps {
  cameraX: any;   // framer-motion MotionValue<number>
  cameraY: any;
  canvasScaleMV: any;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export const GridCanvas: React.FC<GridCanvasProps> = React.memo(({ cameraX, cameraY, canvasScaleMV, containerRef }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let animationFrameId = 0;
    let dirty = false;
    let lastW = -1;
    let lastH = -1;
    let lastTheme = '';
    let cachedDotColor = '';

    const drawGrid = () => {
      dirty = false;
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const scale = canvasScaleMV.get();
      const translateX = cameraX.get();
      const translateY = cameraY.get();

      const width = container.clientWidth;
      const height = container.clientHeight;
      const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';

      if (width !== lastW || height !== lastH) {
        canvas.width = width;
        canvas.height = height;
        lastW = width;
        lastH = height;
      }
      if (theme !== lastTheme || !cachedDotColor) {
        // 仅在主题变化时读取 CSS 变量，避免尺寸调节时每帧触发 getComputedStyle 强制样式重算
        const style = getComputedStyle(document.body);
        cachedDotColor = style.getPropertyValue('--color-canvas-dot').trim() || (theme === 'dark' ? '#ffffff' : '#000000');
        lastTheme = theme;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, width, height);

      const BASE_GRID_SIZE = 20;
      const worldLeft = -translateX / scale;
      const worldTop = -translateY / scale;
      const worldRight = (width - translateX) / scale;
      const worldBottom = (height - translateY) / scale;

      const log2Scale = Math.log2(scale);
      const level = Math.floor(log2Scale);
      const fraction = log2Scale - level;

      const mainSpacing = BASE_GRID_SIZE / Math.pow(2, level);
      const subSpacing = mainSpacing / 2;
      const MAX_ALPHA = 0.32;
      const fadeAlpha = fraction * MAX_ALPHA;

      // 使用 fillRect 代替 arc 画点（无需 beginPath/fill/arc，性能提升显著）
      const drawDots = (spacing: number, alpha: number, skipSpacing?: number) => {
        if (alpha <= 0.01) return;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = cachedDotColor;

        const dotSize = 1.35;
        const halfDot = dotSize / 2;

        const startX = Math.floor(worldLeft / spacing) * spacing;
        const endX = Math.ceil(worldRight / spacing) * spacing;
        const startY = Math.floor(worldTop / spacing) * spacing;
        const endY = Math.ceil(worldBottom / spacing) * spacing;

        for (let x = startX; x <= endX; x += spacing) {
          for (let y = startY; y <= endY; y += spacing) {
            if (skipSpacing && Math.abs(x % skipSpacing) < 0.1 && Math.abs(y % skipSpacing) < 0.1) {
              continue;
            }
            const screenX = x * scale + translateX;
            const screenY = y * scale + translateY;
            ctx.fillRect(screenX - halfDot, screenY - halfDot, dotSize, dotSize);
          }
        }
        ctx.globalAlpha = 1.0;
      };

      drawDots(mainSpacing, MAX_ALPHA);
      drawDots(subSpacing, fadeAlpha, mainSpacing);

      // 每隔五格画一个小十字，像切割垫上的刻度
      const crossSpacing = mainSpacing * 5;
      ctx.globalAlpha = 0.5;
      for (let x = Math.floor(worldLeft / crossSpacing) * crossSpacing; x <= worldRight; x += crossSpacing) {
        for (let y = Math.floor(worldTop / crossSpacing) * crossSpacing; y <= worldBottom; y += crossSpacing) {
          const screenX = Math.round(x * scale + translateX);
          const screenY = Math.round(y * scale + translateY);
          ctx.fillRect(screenX - 5, screenY, 11, 1);
          ctx.fillRect(screenX, screenY - 5, 1, 11);
        }
      }
      ctx.globalAlpha = 1;
    };

    // 合并多个 MotionValue change 到同一个 rAF，避免 x/y 各触发一次重绘
    const scheduleDraw = () => {
      if (dirty) return; // 已经有 pending rAF，跳过
      dirty = true;
      animationFrameId = requestAnimationFrame(drawGrid);
    };

    scheduleDraw();

    const resizeObserver = new ResizeObserver(scheduleDraw);
    if (containerRef.current) resizeObserver.observe(containerRef.current);

    const unsubX = cameraX.on('change', scheduleDraw);
    const unsubY = cameraY.on('change', scheduleDraw);
    const unsubScale = canvasScaleMV.on('change', scheduleDraw);

    const themeObserver = new MutationObserver(scheduleDraw);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      cancelAnimationFrame(animationFrameId);
      resizeObserver.disconnect();
      unsubX();
      unsubY();
      unsubScale();
      themeObserver.disconnect();
    };
  }, [cameraX, cameraY, canvasScaleMV, containerRef]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute left-0 top-0 pointer-events-none w-full h-full"
      style={{ zIndex: 0 }}
    />
  );
});
