# GridCanvas 点阵网格性能优化

## 问题

右键拖拽平移画布时感觉不跟手（卡顿/延迟），仅 4-5 张卡片即可复现。

## 根因分析

**GridCanvas.tsx** 是画布背景的点阵网格，使用 Canvas 2D 每帧重绘。平移时 `cameraX`/`cameraY` 的 MotionValue 变化触发重绘。三个性能瓶颈叠加导致不跟手：

### 1. 每帧调用 `getComputedStyle`（最严重）

```js
// ❌ 旧代码：每帧都读 CSS 变量
const style = getComputedStyle(document.body);
const dotColorStr = style.getPropertyValue('--color-canvas-dot').trim();
```

`getComputedStyle()` 会**强制浏览器执行 style recalculation**，即使没有任何 CSS 变化。在 60fps 下每帧都调用，会挤占主线程时间。

### 2. 使用 `arc()` 画圆形点（CPU 密集）

```js
// ❌ 旧代码：每个点都做三角函数运算
ctx.beginPath();
for (...) {
    ctx.moveTo(screenX, screenY);
    ctx.arc(screenX, screenY, 1.0, 0, Math.PI * 2);
}
ctx.fill();
```

默认缩放下可视区域约有 **10,000+ 个点**（`(1920/20) × (1080/20) × 2 层`），每个 `arc()` 都需要三角函数计算构建路径段。

### 3. rAF 重复调度

```js
// ❌ 旧代码：cameraX 和 cameraY 各触发一次
const scheduleDraw = () => {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = requestAnimationFrame(drawGrid);
};
```

`cameraX.on('change')` 和 `cameraY.on('change')` 在同一帧内先后触发，导致 `cancelAnimationFrame` → `requestAnimationFrame` 执行两次，虽然最终只画一次，但 cancel+request 的开销在高频场景下不可忽视。

## 修复方案

### 1. 缓存 CSS 变量值

仅在主题或视口尺寸变化时读取 `getComputedStyle`：

```js
// ✅ 新代码：按需读取
if (width !== lastW || height !== lastH || theme !== lastTheme) {
    const style = getComputedStyle(document.body);
    cachedDotColor = style.getPropertyValue('--color-canvas-dot').trim() || '...';
    lastTheme = theme;
}
```

### 2. `fillRect` 替代 `arc`

`fillRect` 是 Canvas 2D 最快的绘制原语，硬件加速直接填充，无需路径构建：

```js
// ✅ 新代码：方形点，视觉几乎无差异
const dotSize = 1.5;
const halfDot = dotSize / 2;
ctx.fillRect(screenX - halfDot, screenY - halfDot, dotSize, dotSize);
```

性能提升约 **3-5 倍**。

### 3. dirty flag 合并 rAF

用布尔标记替代 cancel+request：

```js
// ✅ 新代码：dirty flag 防重复
const scheduleDraw = () => {
    if (dirty) return;
    dirty = true;
    animationFrameId = requestAnimationFrame(drawGrid);
};
```

## 通用规则

> **高频 Canvas 重绘场景的性能清单：**
>
> 1. **禁止在绘制循环中调用 `getComputedStyle`** — 会强制 style recalc
> 2. **优先使用 `fillRect` 而非 `arc/stroke`** — 尤其是大量小圆点场景
> 3. **使用 dirty flag 合并 rAF** — 多个信号源触发同一个绘制时
> 4. **缓存不变数据** — 颜色、字体等在 resize/theme 变化时更新即可
