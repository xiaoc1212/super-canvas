import { motion, type MotionValue, useTransform } from 'motion/react';
/**
 * CanvasToolbar.tsx
 *
 * 画布顶部工具栏 + 右下角缩放控件 + 画笔/形状设置面板。
 * Ghost-drag 的拖拽状态与创建逻辑仍在 ContentArea 中，
 * 工具栏通过 onGhostDragStart 回调通知 ContentArea 开始拖拽。
 *
 * 职责边界：
 *  - 外部受控：isDrawingMode / isEraserMode / isSelectingShape / activeShapeTool / showBrushSettings / brushColor / brushSize / drawingStrokes / drawingShapes
 *  - 通过回调通知父组件状态更新，确保快捷键与工具栏 UI 始终保持同步
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  Plus, Trash2, X,
  Crosshair, Maximize, Map as MapIcon,
  Square, Circle, Minus, MoreHorizontal, ArrowRight,
} from 'lucide-react';
import { type DrawingLayer, type DrawingStroke, type DrawingShape, type ShapeType, type StrokeTool } from '../DrawingCanvas';
import type { EraserMode } from './strokeGeometry';
import type { ItemType } from '../../types';
import { getNextZoomStep, getPrevZoomStep } from './canvasUtils';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { Button } from '../ui/button';
import { CARD_OBJECT, ObjectIcon } from '../ObjectIcon';

// ── 工具栏条目定义 ──────────────────────────────────────────────────────────
const TOOL_ITEMS: { type: ItemType; name: string; label: string }[] = [
  { type: 'text',     name: '笔记',   label: '笔记 (拖拽或点击创建)' },
  { type: 'todo',     name: '清单',   label: '待办清单' },
  { type: 'board',    name: '文件夹', label: '子文件夹 (空间画板)' },
  { type: 'image',    name: '图片',   label: '图片' },
  { type: 'link',     name: '链接',   label: '链接书签' },
  { type: 'mindmap',  name: '导图',   label: '思维导图' },
  { type: 'password', name: '账号',   label: '密钥卡片' },
];

// 形状工具定义
const SHAPE_TOOLS: {
  type: ShapeType;
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  shortcut: string;
}[] = [
  { type: 'rectangle',   icon: Square,          label: '矩形',   shortcut: 'R' },
  { type: 'circle',      icon: Circle,          label: '圆形',   shortcut: 'C' },
  { type: 'line',        icon: Minus,           label: '直线',   shortcut: 'L' },
  { type: 'dashed-line', icon: MoreHorizontal,  label: '虚线',   shortcut: 'D' },
  { type: 'arrow',       icon: ArrowRight,      label: '箭头',   shortcut: 'A' },
];

// 颜色和尺寸预设（兼顾浅色宣纸与深色炭灰画布的可读性）
const BRUSH_PRESET_COLORS = [
  '#1e293b', '#4F55F1', '#e11d48', '#ea580c',
  '#ca8a04', '#16a34a', '#0891b2', '#9333ea',
  '#64748b', '#e2e8f0', '#ffffff',
];
const BRUSH_SIZES = [2, 4, 6, 10, 16, 24];
const HIGHLIGHTER_PRESET_COLORS = [
  '#facc15', '#4ade80', '#38bdf8', '#f472b6',
  '#fb923c', '#c084fc', '#e2e8f0',
];
const HIGHLIGHTER_SIZES = [12, 18, 24, 34, 48];
const ERASER_SIZES = [10, 18, 28, 42, 56];

// ── Props 接口 ───────────────────────────────────────────────────────────────
/** 缩放百分比直接跟随画面，不经过 React 重绘 */
function ZoomPercent({ scale }: { scale: MotionValue<number> }) {
  return <motion.span>{useTransform(scale, value => `${Math.round(value * 100)}%`)}</motion.span>;
}

export interface CanvasToolbarProps {
  placingText: boolean;
  onPlaceText: (active: boolean) => void;
  // 画笔系统（全部受控：值由 ContentArea 持有，确保快捷键与按钮状态一致）
  brushColor: string;
  onBrushColorChange: (color: string) => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  drawingStrokes: DrawingStroke[];
  onClearDrawings: () => void;

  isDrawingMode: boolean;
  onIsDrawingChange: (drawing: boolean) => void;
  isEraserMode: boolean;
  onIsEraserChange: (erasing: boolean) => void;
  eraserSize?: number;
  onEraserSizeChange?: (size: number) => void;
  eraserMode?: EraserMode;
  onEraserModeChange?: (mode: EraserMode) => void;
  drawingLayer?: DrawingLayer;
  onDrawingLayerChange?: (layer: DrawingLayer) => void;
  activeStrokeTool?: StrokeTool;
  onActiveStrokeToolChange?: (tool: StrokeTool) => void;
  screenAdaptiveBrush?: boolean;
  onScreenAdaptiveBrushChange?: (adaptive: boolean) => void;
  showBrushSettings: boolean;
  onShowBrushSettingsChange: (show: boolean) => void;

  // 形状系统
  drawingShapes: DrawingShape[];
  activeShapeTool: ShapeType | null;
  onActiveShapeToolChange: (tool: ShapeType | null) => void;
  shapeFilled?: boolean;
  onShapeFilledChange?: (filled: boolean) => void;
  selectedShapeCount?: number;
  selectedStrokeCount?: number;
  hasSelectedFillableShape?: boolean;
  onDeleteSelectedDrawings?: () => void;

  // 缩放与小地图控制
  canvasScaleMV: MotionValue<number>;
  canvasScaleRef: React.MutableRefObject<number>;
  onZoomAtStep: (step: number) => void;
  onZoomReset: () => void;
  onZoomToFit: () => void;
  showMinimap?: boolean;
  onToggleMinimap?: () => void;

  onQuickAdd: (type: ItemType) => void;
  /**
   * Ghost drag 开始回调：ContentArea 收到后设置自己的 ghostDragTypeRef / ghostDragStartRef
   * 并开始监听 mousemove/mouseup 来更新 ghostDrag 状态和最终创建卡片。
   */
  onGhostDragStart: (type: ItemType, startClientX: number, startClientY: number) => void;
}

// ── 组件主体 ─────────────────────────────────────────────────────────────────
export const CanvasToolbar: React.FC<CanvasToolbarProps> = React.memo(({
  brushColor, onBrushColorChange,
  brushSize, onBrushSizeChange,
  drawingStrokes, onClearDrawings,
  isDrawingMode, onIsDrawingChange,
  isEraserMode, onIsEraserChange,
  eraserSize = 18, onEraserSizeChange,
  eraserMode = 'stroke', onEraserModeChange,
  drawingLayer = 'front', onDrawingLayerChange,
  activeStrokeTool = 'pen', onActiveStrokeToolChange,
  screenAdaptiveBrush = false, onScreenAdaptiveBrushChange,
  showBrushSettings, onShowBrushSettingsChange,
  drawingShapes,
  activeShapeTool, onActiveShapeToolChange,
  shapeFilled = false, onShapeFilledChange,
  selectedShapeCount = 0, selectedStrokeCount = 0, hasSelectedFillableShape = false, onDeleteSelectedDrawings,
  canvasScaleMV, canvasScaleRef, onZoomAtStep, onZoomReset, onZoomToFit,
  showMinimap = true, onToggleMinimap,
  onQuickAdd, onGhostDragStart, placingText, onPlaceText,
}) => {
  const [showShapeTools, setShowShapeTools] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const shapeDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showShapeTools) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (shapeDropdownRef.current && !shapeDropdownRef.current.contains(e.target as Node)) {
        setShowShapeTools(false);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => window.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [showShapeTools]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 2500);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  const setDrawing = useCallback((drawing: boolean, eraser: boolean) => {
    onPlaceText(false);
    onIsDrawingChange(drawing);
    onIsEraserChange(eraser);
    if (!drawing) {
      onActiveShapeToolChange(null);
    }
  }, [onIsDrawingChange, onIsEraserChange, onActiveShapeToolChange, onPlaceText]);

  const selectShapeTool = useCallback((tool: ShapeType) => {
    if (activeShapeTool === tool) {
      onActiveShapeToolChange(null);
      setDrawing(false, false);
      onShowBrushSettingsChange(false);
      setShowShapeTools(false);
    } else {
      onActiveShapeToolChange(tool);
      onIsDrawingChange(true);
      onIsEraserChange(false);
      onShowBrushSettingsChange(true);
      setShowShapeTools(false);
    }
  }, [
    activeShapeTool,
    onActiveShapeToolChange,
    onIsDrawingChange,
    onIsEraserChange,
    onShowBrushSettingsChange,
    setDrawing,
  ]);

  // 当前活跃的工具类型标签
  const selectedDrawingCount = selectedShapeCount + selectedStrokeCount;
  const isEditingSelectedDrawings = !isDrawingMode && selectedDrawingCount > 0;
  const shouldShowSettingsPanel =
    showBrushSettings && (isDrawingMode || isEditingSelectedDrawings);

  const isHighlighterActive =
    isDrawingMode && !isEraserMode && !activeShapeTool && activeStrokeTool === 'highlighter';
  const isPenActive =
    isDrawingMode && !isEraserMode && !activeShapeTool && activeStrokeTool === 'pen';
  const activeColorPresets = isHighlighterActive ? HIGHLIGHTER_PRESET_COLORS : BRUSH_PRESET_COLORS;
  const activeSizePresets = isHighlighterActive ? HIGHLIGHTER_SIZES : BRUSH_SIZES;

  const getActiveToolLabel = (): string => {
    if (isEditingSelectedDrawings) {
      if (selectedShapeCount > 0 && selectedStrokeCount > 0) {
        return `已选 ${selectedDrawingCount} 个涂鸦 · `;
      }
      if (selectedStrokeCount > 0) {
        return selectedStrokeCount > 1 ? `已选 ${selectedStrokeCount} 条笔迹 · ` : '笔迹';
      }
      return selectedShapeCount > 1 ? `已选 ${selectedShapeCount} 个形状 · ` : '形状';
    }
    if (isEraserMode) return '橡皮擦';
    if (activeShapeTool) {
      const found = SHAPE_TOOLS.find(s => s.type === activeShapeTool);
      return found ? found.label : '形状';
    }
    if (isHighlighterActive) return '荧光笔';
    if (isDrawingMode) return '画笔';
    return '选择';
  };

  const totalDrawingElements = drawingStrokes.length + drawingShapes.length;

  const handleClearAll = useCallback(() => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    onClearDrawings();
    setConfirmClear(false);
  }, [confirmClear, onClearDrawings]);

  const stopToolbarEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <>
      {/* ── 顶部拖拽工具栏 ── */}
      <div
        className="toolbar-container tool-dock absolute bottom-3 left-1/2 z-[61] flex -translate-x-1/2 items-center select-none" role="group" aria-label="画板工具"
        onPointerDown={stopToolbarEvent}
        onMouseDown={stopToolbarEvent}
      >
        {/* 统一选择/框选工具（卡片 + 形状通用） */}
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              onClick={() => {
                onActiveShapeToolChange(null);
                setDrawing(false, false);
                if (selectedDrawingCount === 0) {
                  onShowBrushSettingsChange(false);
                }
                setShowShapeTools(false);
              }}
              className="dock-tool" aria-label="选择 / 框选 (V)"
              aria-pressed={!isDrawingMode && !placingText}
            >
              <ObjectIcon kind="select" /><span>选择</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10}>
            选择 / 框选 (V)
          </TooltipContent>
        </Tooltip>

        <div className="dock-divider" />
        <Tooltip delayDuration={250}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              className="dock-tool"
              aria-label="文字 (T)"
              aria-pressed={placingText}
              onClick={() => {
                setDrawing(false, false);
                setShowShapeTools(false);
                onShowBrushSettingsChange(false);
                onPlaceText(!placingText);
              }}
            >
              <ObjectIcon kind="caption" /><span>文字</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10}>
            文字 (T) · 点击画布直接输入，拖出指定宽度
          </TooltipContent>
        </Tooltip>
        {/* 各类型卡片拖拽按钮 */}
        {TOOL_ITEMS.map(({ type, name, label }) => {
          return (
            <Tooltip key={type} delayDuration={300}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  className="dock-tool cursor-grab active:cursor-grabbing"
                  aria-label={label}
                  onClick={event => { if (event.detail === 0) onQuickAdd(type); }}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onPlaceText(false);
                    onGhostDragStart(type, e.clientX, e.clientY);
                  }}
                >
                  <ObjectIcon kind={CARD_OBJECT[type]} /><span>{name}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={10}>
                {label}
              </TooltipContent>
            </Tooltip>
          );
        })}

        <div className="dock-divider" />

        {/* 画笔工具 */}
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              onClick={() => {
                if (isPenActive) {
                  setDrawing(false, false);
                  onShowBrushSettingsChange(false);
                } else {
                  onActiveShapeToolChange(null);
                  onActiveStrokeToolChange?.('pen');
                  setDrawing(true, false);
                  onShowBrushSettingsChange(true);
                }
                setShowShapeTools(false);
              }}
              className="dock-tool" aria-label="画笔 (B)"
              aria-pressed={isPenActive}
            >
              <ObjectIcon kind="pen" /><span>画笔</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10}>
            画笔 (B)
          </TooltipContent>
        </Tooltip>

        {/* 荧光笔工具 */}
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              onClick={() => {
                if (isHighlighterActive) {
                  setDrawing(false, false);
                  onShowBrushSettingsChange(false);
                } else {
                  onActiveShapeToolChange(null);
                  onActiveStrokeToolChange?.('highlighter');
                  setDrawing(true, false);
                  onShowBrushSettingsChange(true);
                }
                setShowShapeTools(false);
              }}
              className="dock-tool" aria-label="荧光笔 (H)"
              aria-pressed={isHighlighterActive}
            >
              <ObjectIcon kind="marker" /><span>荧光笔</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10}>
            荧光笔 (H)
          </TooltipContent>
        </Tooltip>

        {/* 橡皮擦 */}
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              onClick={() => {
                if (isDrawingMode && isEraserMode) {
                  setDrawing(false, false);
                  onShowBrushSettingsChange(false);
                } else {
                  onActiveShapeToolChange(null);
                  setDrawing(true, true);
                  onShowBrushSettingsChange(true);
                }
                setShowShapeTools(false);
              }}
              className="dock-tool" aria-label="橡皮擦 (E)"
              aria-pressed={isDrawingMode && isEraserMode}
            >
              <ObjectIcon kind="eraser" /><span>橡皮</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={10}>
            橡皮擦 (E)
          </TooltipContent>
        </Tooltip>

        {/* 形状工具触发器 */}
        <div className="relative" ref={shapeDropdownRef}>
          <Tooltip delayDuration={300}>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowShapeTools(prev => !prev);
                }}
                className="dock-tool" aria-label="形状工具"
              aria-pressed={!!activeShapeTool || showShapeTools}
              >
                <ObjectIcon kind="shape" /><span>{SHAPE_TOOLS.find(tool => tool.type === activeShapeTool)?.label ?? '图形'}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={10}>
              形状工具
            </TooltipContent>
          </Tooltip>

          {/* 形状工具下拉面板（靠右展开不挤压居中属性面板） */}
          {showShapeTools && (
            <div
              className="toolbar-container shape-palette absolute bottom-full right-0 z-[75] mb-3 flex flex-row items-center gap-0.5 pointer-events-auto"
              onPointerDown={stopToolbarEvent}
              onMouseDown={stopToolbarEvent}
            >
              {SHAPE_TOOLS.map(({ type, icon: Icon, label, shortcut }) => (
                <Tooltip key={type} delayDuration={200}>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      onClick={() => selectShapeTool(type)}
                      className="dock-tool" aria-label={label}
                      aria-pressed={activeShapeTool === type}
                    >
                      <Icon size={16} /><span>{label}</span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={8}>
                    {label} ({shortcut})
                  </TooltipContent>
                </Tooltip>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── 右下角缩放与小地图控件 ── */}
      <div
        className="toolbar-container zoom-tools absolute right-3 bottom-3 z-[60] flex items-center gap-0.5 select-none pointer-events-auto"
        onPointerDown={stopToolbarEvent}
        onMouseDown={stopToolbarEvent}
      >
        <button
          onClick={() => onZoomAtStep(getPrevZoomStep(canvasScaleRef.current))}
          className="flex size-8 items-center justify-center rounded-md text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="缩小"
        >
          <Minus size={16} />
        </button>
        <button
          className="w-12 cursor-pointer rounded-md py-1 text-center text-xs font-medium tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          onClick={() => onZoomAtStep(1)}
          title="恢复 100%"
        >
          <ZoomPercent scale={canvasScaleMV} />
        </button>
        <button
          onClick={() => onZoomAtStep(getNextZoomStep(canvasScaleRef.current))}
          className="flex size-8 items-center justify-center rounded-md text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="放大"
        >
          <Plus size={16} />
        </button>
        <div className="mx-0.5 h-4 w-px bg-border" />
        <button
          onClick={onZoomReset}
          className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="回到画布中心"
        >
          <Crosshair size={16} />
        </button>
        <button
          onClick={onZoomToFit}
          className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          title="适应全部内容"
        >
          <Maximize size={16} />
        </button>
        {onToggleMinimap && (
          <>
            <div className="mx-0.5 h-4 w-px bg-border" />
            <button
              onClick={onToggleMinimap}
              aria-pressed={showMinimap}
              className="flex size-8 items-center justify-center rounded-md"
              title={showMinimap ? '隐藏小地图' : '显示小地图'}
            >
              <MapIcon size={16} />
            </button>
          </>
        )}
      </div>

      {/* ── 画笔/形状属性设置面板 ── */}
      {shouldShowSettingsPanel && (
        <div
          className="toolbar-container panel desk-corner absolute z-[60] p-3 select-none pointer-events-auto"
          style={{ width: 260 }}
          onPointerDown={stopToolbarEvent}
          onMouseDown={stopToolbarEvent}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-foreground">
              {getActiveToolLabel()}属性
            </span>
            <div className="flex items-center gap-1">
              {isEditingSelectedDrawings ? (
                onDeleteSelectedDrawings && (
                  <button
                    type="button"
                    onClick={onDeleteSelectedDrawings}
                    className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    title="删除选中涂鸦 (Delete)"
                  >
                    <Trash2 size={14} />
                  </button>
                )
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleClearAll}
                    disabled={totalDrawingElements === 0}
                    className={`flex h-6 items-center justify-center rounded-md px-1.5 text-xs font-medium transition-colors disabled:opacity-30 cursor-pointer ${
                      confirmClear
                        ? 'bg-destructive text-destructive-foreground'
                        : 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                    }`}
                    title={confirmClear ? '再次点击确认清空涂鸦' : '清空画布涂鸦'}
                  >
                    {confirmClear ? '确认?' : <Trash2 size={14} />}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onShowBrushSettingsChange(false)}
                className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                title="收起属性面板"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {isDrawingMode && isEraserMode ? (
            <>
              {/* 橡皮模式切换：整笔擦 / 分段擦 */}
              {onEraserModeChange && (
                <div className="mb-3">
                  <div className="mb-1.5 text-xs font-medium text-muted-foreground">擦除方式</div>
                  <div className="grid grid-cols-2 gap-1 rounded-md">
                    <button
                      type="button"
                      onClick={() => onEraserModeChange('stroke')}
                      className={`h-8 rounded-md text-list font-medium cursor-pointer hover:bg-accent ${
                        eraserMode === 'stroke'
                          ? 'is-selected'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      整笔擦
                    </button>
                    <button
                      type="button"
                      onClick={() => onEraserModeChange('partial')}
                      className={`h-8 rounded-md text-list font-medium cursor-pointer hover:bg-accent ${
                        eraserMode === 'partial'
                          ? 'is-selected'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      分段擦
                    </button>
                  </div>
                </div>
              )}

              {/* 橡皮尺寸选择 */}
              {onEraserSizeChange && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>橡皮半径</span>
                    <span className="tabular-nums text-foreground">{eraserSize}px</span>
                  </div>
                  <div className="flex items-center gap-1.5 mb-2">
                    {ERASER_SIZES.map((s) => (
                      <button
                        type="button"
                        key={s}
                        onClick={() => onEraserSizeChange(s)}
                        className={`flex items-center justify-center rounded-full transition-all duration-150 hover:scale-110 cursor-pointer ${
                          eraserSize === s ? 'ring-2 ring-primary ring-offset-1' : ''
                        }`}
                        style={{ width: 28, height: 28 }}
                        title={`${s}px`}
                      >
                        <div
                          className="rounded-full border border-rose-500/70 bg-rose-500/15"
                          style={{
                            width: Math.max(6, Math.min(Math.round(s * 0.4), 22)),
                            height: Math.max(6, Math.min(Math.round(s * 0.4), 22)),
                          }}
                        />
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={64}
                    step={2}
                    value={eraserSize}
                    onChange={(e) => onEraserSizeChange(Number(e.target.value))}
                    className="w-full accent-primary cursor-pointer h-1.5"
                    aria-label="橡皮半径滑块"
                  />
                </div>
              )}
            </>
          ) : (
            <>
              {/* 颜色选择 */}
              <div className="mb-3">
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">颜色</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeColorPresets.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => onBrushColorChange(c)}
                      className={`w-6 h-6 rounded-full border transition-all duration-150 hover:scale-110 cursor-pointer ${
                        brushColor === c
                          ? 'ring-2 ring-offset-1 ring-primary border-transparent scale-110'
                          : 'border-border/60'
                      }`}
                      style={{ backgroundColor: c }}
                      title={`选择颜色 ${c}`}
                    />
                  ))}
                </div>
              </div>

              {/* 粗细选择 */}
              <div>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                  {activeShapeTool || (isEditingSelectedDrawings && selectedShapeCount > 0 && selectedStrokeCount === 0) ? '线宽' : '粗细'}
                </div>
                <div className="flex items-center gap-2">
                  {activeSizePresets.map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => onBrushSizeChange(s)}
                      className={`flex items-center justify-center rounded-full transition-all duration-150 hover:scale-110 cursor-pointer ${
                        brushSize === s ? 'ring-2 ring-primary ring-offset-1' : ''
                      }`}
                      style={{ width: 28, height: 28 }}
                      title={`${s}px`}
                    >
                      <div
                        className="rounded-full border border-border/40"
                        style={{
                          width: Math.max(4, Math.min(isHighlighterActive ? Math.round(s * 0.45) : s, 20)),
                          height: Math.max(4, Math.min(isHighlighterActive ? Math.round(s * 0.45) : s, 20)),
                          backgroundColor: brushColor,
                          opacity: isHighlighterActive ? 0.55 : 1,
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* 缩放粗细模式切换（仅绘制态显示） */}
              {isDrawingMode && !isEditingSelectedDrawings && onScreenAdaptiveBrushChange && (
                <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2">
                  <span className="text-xs text-muted-foreground">缩放线宽</span>
                  <button
                    type="button"
                    onClick={() => onScreenAdaptiveBrushChange(!screenAdaptiveBrush)}
                    className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors cursor-pointer ${
                      screenAdaptiveBrush
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                    title={screenAdaptiveBrush ? '当前：固定屏幕视觉粗细（不同缩放下落笔视觉一致）' : '当前：世界像素（与卡片文字等比缩放）'}
                  >
                    {screenAdaptiveBrush ? '固定屏幕粗细' : '世界像素'}
                  </button>
                </div>
              )}

              {/* 图层层级切换：置顶批注（卡片之上） / 置底背景（卡片之下） */}
              {onDrawingLayerChange && (
                <div className="mt-2.5 border-t border-border pt-2">
                  <div className="mb-1.5 text-xs font-medium text-muted-foreground">图层层级</div>
                  <div className="grid grid-cols-2 gap-1 rounded-md">
                    <button
                      type="button"
                      onClick={() => onDrawingLayerChange('front')}
                      className={`h-8 rounded-md text-list font-medium cursor-pointer hover:bg-accent ${
                        drawingLayer === 'front'
                          ? 'is-selected'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      置顶批注
                    </button>
                    <button
                      type="button"
                      onClick={() => onDrawingLayerChange('back')}
                      className={`h-8 rounded-md text-list font-medium cursor-pointer hover:bg-accent ${
                        drawingLayer === 'back'
                          ? 'is-selected'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      置底背景
                    </button>
                  </div>
                </div>
              )}

              {/* 矩形 / 圆形半透明填充开关 */}
              {(activeShapeTool === 'rectangle' || activeShapeTool === 'circle' || hasSelectedFillableShape) && onShapeFilledChange && (
                <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2">
                  <span className="text-xs text-muted-foreground">半透明填充</span>
                  <button
                    type="button"
                    onClick={() => onShapeFilledChange(!shapeFilled)}
                    className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors cursor-pointer ${
                      shapeFilled
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {shapeFilled ? '已开启' : '仅描边'}
                  </button>
                </div>
              )}
            </>
          )}

          {/* Shift 提示（形状模式） */}
          {activeShapeTool && (
            <div className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
              按住 <kbd className="px-1 py-0.5 rounded-md bg-muted text-xs font-mono">Shift</kbd> 约束比例
            </div>
          )}

          {/* 绘制统计 */}
          {totalDrawingElements > 0 && (
            <div
              className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground"
            >
              {drawingStrokes.length > 0 && `${drawingStrokes.length} 笔画`}
              {drawingStrokes.length > 0 && drawingShapes.length > 0 && ' · '}
              {drawingShapes.length > 0 && `${drawingShapes.length} 形状`}
            </div>
          )}
        </div>
      )}
    </>
  );
});
