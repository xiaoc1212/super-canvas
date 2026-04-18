import { ItemCard, DraggableItem } from './ItemCard';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { ProjectGroup, SecretItem as Card, ItemType } from '../types';
import { Copy, Eye, EyeOff, Plus, Trash2, Check, Terminal, Key, Type, Save, LayoutGrid, List, Sparkles, X, ArrowRight, Image as ImageIcon, StickyNote, MousePointer2, Network, Palette, GripVertical, Link2, ExternalLink, Crosshair, Magnet, AlignStartVertical, AlignEndVertical, AlignStartHorizontal, AlignEndHorizontal, Columns3, Rows3, ListTodo, Calendar, Circle, CheckCircle2 } from 'lucide-react';
import { motion, useMotionValue, useTransform, useMotionTemplate, AnimatePresence } from 'motion/react';
import TextareaAutosize from 'react-textarea-autosize';

// ---- Canvas constants ----
const CANVAS_SIZE = 6400;
const MIN_SCALE = 0.5;
const MAX_SCALE = 3.0;

/**
 * Milanote-style pan clamping.
 *
 * Rules:
 *  - When the scaled canvas is LARGER than the viewport on an axis,
 *    don't let the user drag past the edge (no blank space visible).
 *  - When the scaled canvas is SMALLER than the viewport on an axis,
 *    lock it to the center (no free panning on that axis).
 */
function clampPan(px: number, py: number, scale: number, vw: number, vh: number) {
  const cw = CANVAS_SIZE * scale;
  const ch = CANVAS_SIZE * scale;

  let x: number, y: number;

  if (cw <= vw) {
    // Canvas fits inside viewport → center it
    x = (vw - cw) / 2;
  } else {
    // Canvas is bigger → allow panning but never reveal blank space
    // position 0 = left edge aligned, position (vw - cw) = right edge aligned
    x = Math.min(0, Math.max(vw - cw, px));
  }

  if (ch <= vh) {
    y = (vh - ch) / 2;
  } else {
    y = Math.min(0, Math.max(vh - ch, py));
  }

  return { x, y };
}

function getCenteredPan(scale: number, vw: number, vh: number) {
  return {
    x: vw / 2 - (CANVAS_SIZE * scale) / 2,
    y: vh / 2 - (CANVAS_SIZE * scale) / 2,
  };
}



const TOOL_ITEMS: { type: ItemType; icon: any; label: string; color: string }[] = [
  { type: 'todo', icon: ListTodo, label: '代办', color: '#eab308' },
  { type: 'text', icon: Type, label: '文本', color: '#3b82f6' },
  { type: 'password', icon: Key, label: '密码', color: '#ef4444' },
  { type: 'code', icon: Terminal, label: '代码', color: '#22c55e' },
  { type: 'image', icon: ImageIcon, label: '图片', color: '#a855f7' },
  { type: 'link', icon: Link2, label: '链接', color: '#06b6d4' },
  { type: 'mindmap', icon: Network, label: '思维图', color: '#14b8a6' },
];

interface ContentAreaProps {
  group: ProjectGroup | null;
  onAddItem: (item: Card) => void;
  onAddItems?: (items: Card[]) => void;
  onUpdateItem: (itemId: string, updates: Partial<Card>) => void;
  onUpdateItems?: (updates: { id: string, updates: Partial<Card> }[]) => void;
  onDeleteItem: (itemId: string) => void;
}

// --- Smart Import Logic ---
interface ParsedItem {
  label: string;
  value: string;
  type: ItemType;
}

const parseBlobToItems = (text: string): ParsedItem[] => {
  const results: ParsedItem[] = [];
  const seen = new Set<string>();

  try {
    const json = JSON.parse(text);
    if (typeof json === 'object' && json !== null) {
      Object.entries(json).forEach(([key, val]) => {
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
          results.push({
            label: key,
            value: String(val),
            type: key.toLowerCase().includes('key') || key.toLowerCase().includes('secret') || key.toLowerCase().includes('password') ? 'password' : 'text'
          });
          seen.add(key);
        }
      });
      return results;
    }
  } catch (e) {
  }

  const lines = text.split('\n');
  const keyValRegex = /^\s*(?:export\s+)?(?:["']?)([^=:]+?)(?:["']?)\s*[:=]\s*(.*)$/;

  for (let line of lines) {
    line = line.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    const match = line.match(keyValRegex);
    if (match) {
      let label = match[1].trim();
      let value = match[2].trim();

      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (value.endsWith(',')) {
        value = value.slice(0, -1);
      }

      if (label && value && !seen.has(label)) {
        let type: ItemType = 'text';
        const lowerLabel = label.toLowerCase();
        if (lowerLabel.includes('key') || lowerLabel.includes('secret') || lowerLabel.includes('password') || lowerLabel.includes('token') || lowerLabel.includes('auth')) {
          type = 'password';
        } else if (value.includes(' ') || value.length > 50 || value.includes('\n')) {
          type = value.startsWith('http') ? 'text' : 'code';
        }

        results.push({ label, value, type });
        seen.add(label);
      }
    }
  }

  return results;
};

// --- Sub Components ---

const ImportModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onImport: (items: ParsedItem[]) => void;
}> = ({ isOpen, onClose, onImport }) => {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<ParsedItem[]>([]);

  useEffect(() => {
    if (text) {
      setPreview(parseBlobToItems(text));
    } else {
      setPreview([]);
    }
  }, [text]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    onImport(preview);
    setText('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-th-surface border border-th rounded-xl shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-th">
          <div className="flex items-center gap-2 text-primary">
            <Sparkles size={20} />
            <h2 className="font-bold text-th">智能批量导入</h2>
          </div>
          <button onClick={onClose} className="text-th-muted hover:text-th p-1 rounded-md hover:bg-th-surface2">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-hidden flex flex-col md:flex-row gap-4">
          <div className="flex-1 flex flex-col min-h-[200px]">
            <label className="text-xs text-th-muted mb-2 block">粘贴原始文本 (支持 .env, JSON, Key=Value)</label>
            <textarea
              autoFocus
              className="flex-1 w-full bg-th-input border border-th rounded-lg p-3 text-sm font-mono text-th-secondary focus:outline-none focus:border-primary resize-none"
              placeholder={`示例:\nDB_HOST=localhost\nAPI_KEY=sk-123456\n# 或者 JSON\n{"APP_ID": "xyz"}`}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>

          {text && (
            <div className="md:w-1/2 flex flex-col border-l border-th md:pl-4 mt-4 md:mt-0">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs text-th-muted">识别预览 ({preview.length})</label>
              </div>
              <div className="flex-1 overflow-y-auto bg-th-background rounded-lg border border-th p-2 space-y-2 max-h-[300px] custom-scrollbar">
                {preview.length === 0 ? (
                  <div className="text-th-muted text-xs text-center py-10">无法识别有效键值对</div>
                ) : (
                  preview.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2 bg-th-surface p-2 rounded border border-th">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-th truncate">{item.label}</div>
                        <div className="text-xs text-th-secondary truncate">{item.type === 'password' ? '••••••' : item.value}</div>
                      </div>
                      <span className="text-[10px] uppercase bg-primary/10 text-primary px-1.5 py-0.5 font-semibold rounded">{item.type}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-th flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-th-secondary hover:text-th hover:bg-th-surface2 rounded transition-colors">取消</button>
          <button
            onClick={handleConfirm}
            disabled={preview.length === 0}
            className="flex items-center gap-2 bg-primary hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2 rounded-md text-sm font-medium transition-colors shadow-md"
          >
            <span>确认导入</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};

const ConnectionLines: React.FC<{ items: Card[] }> = ({ items }) => {
  const pathsRef = useRef<Record<string, SVGPathElement | null>>({});
  const posRef = useRef<Record<string, { x: number; y: number }>>({});

  // O(1) 查找缓存
  const itemMap = useMemo(() => {
    const map = new Map<string, Card>();
    items.forEach(i => map.set(i.id, i));
    return map;
  }, [items]);

  // 子节点 → 父节点的反向索引
  const childrenOfMap = useMemo(() => {
    const map = new Map<string, string[]>();
    items.forEach(i => {
      if (i.parentId) {
        const arr = map.get(i.parentId) || [];
        arr.push(i.id);
        map.set(i.parentId, arr);
      }
    });
    return map;
  }, [items]);

  useEffect(() => {
    items.forEach(i => { posRef.current[i.id] = { x: i.x || 0, y: i.y || 0 }; });
  }, [items]);

  useEffect(() => {
    const updateLine = (childId: string, parentId: string) => {
      const childNode = itemMap.get(childId);
      const parentNode = itemMap.get(parentId);
      if (!childNode || !parentNode) return;

      const pPos = posRef.current[parentId];
      const cPos = posRef.current[childId];
      if (!pPos || !cPos) return;

      const parentW = parentNode.type === 'mindmap' ? 165 : 256;
      const parentH = parentNode.type === 'mindmap' ? 40 : 80;
      const childH = childNode.type === 'mindmap' ? 40 : 80;

      const startX = pPos.x + parentW;
      const startY = pPos.y + parentH / 2;
      const endX = cPos.x;
      const endY = cPos.y + childH / 2;

      const distance = Math.abs(endX - startX);
      const cpXOff = Math.max(distance * 0.5, 40);
      const cpStartX = startX + cpXOff;
      const cpEndX = endX - cpXOff;

      const d = `M ${startX} ${startY} C ${cpStartX} ${startY}, ${cpEndX} ${endY}, ${endX} ${endY}`;
      const pathEl = pathsRef.current[`${parentId}-${childId}`];
      if (pathEl) {
        pathEl.setAttribute('d', d);
      }
    };

    const handleNodeMoved = (e: Event) => {
      const { id, x, y } = (e as CustomEvent).detail;
      posRef.current[id] = { x, y };
      // 更新当前节点作为父节点的所有子线
      const children = childrenOfMap.get(id);
      if (children) children.forEach(cid => updateLine(cid, id));
      // 更新当前节点作为子节点的父线
      const node = itemMap.get(id);
      if (node?.parentId) updateLine(id, node.parentId);
    };

    window.addEventListener('node-moved', handleNodeMoved);
    return () => window.removeEventListener('node-moved', handleNodeMoved);
  }, [itemMap, childrenOfMap]);

  return (
    <svg className="absolute left-0 top-0 pointer-events-none" style={{ width: CANVAS_SIZE, height: CANVAS_SIZE, zIndex: 0 }}>
      {items.filter(i => i.parentId && i.type === 'mindmap').map(child => {
        const parent = itemMap.get(child.parentId!);
        if (!parent) return null;

        const pPos = posRef.current[parent.id] || { x: parent.x || 0, y: parent.y || 0 };
        const cPos = posRef.current[child.id] || { x: child.x || 0, y: child.y || 0 };

        const parentW = parent.type === 'mindmap' ? 165 : 256;
        const childW = child.type === 'mindmap' ? 165 : 256;
        const parentH = parent.type === 'mindmap' ? 40 : 80;
        const childH = child.type === 'mindmap' ? 40 : 80;

        const startX = pPos.x + parentW;
        const startY = pPos.y + parentH / 2;
        const endX = cPos.x;
        const endY = cPos.y + childH / 2;

        const distance = Math.abs(endX - startX);
        const cpXOff = Math.max(distance * 0.5, 40);
        const cpStartX = startX + cpXOff;
        const cpEndX = endX - cpXOff;

        return (
          <path
            key={`link-${parent.id}-${child.id}`}
            data-canvas-link="true"
            ref={el => { pathsRef.current[`${parent.id}-${child.id}`] = el; }}
            d={`M ${startX} ${startY} C ${cpStartX} ${startY}, ${cpEndX} ${endY}, ${endX} ${endY}`}
            fill="none"
            stroke="var(--color-text-muted)"
            strokeWidth="2"
            strokeDasharray="6 4"
            style={{ filter: 'drop-shadow(0px 1px 1px var(--color-shadow-hover))' }}
          />
        );
      })}
    </svg>
  );
};

export const getDefaultCardSize = (type: string) => {
  let defaultW: number, defaultH: number;
  switch (type) {
    case 'mindmap': defaultW = 160; defaultH = 60; break;
    case 'code': defaultW = 400; defaultH = 120; break;
    case 'todo': defaultW = 260; defaultH = 160; break;
    case 'text': defaultW = 400; defaultH = 400; break;
    case 'image': defaultW = 280; defaultH = 200; break;
    case 'password': defaultW = 280; defaultH = 140; break;
    case 'link': defaultW = 280; defaultH = 180; break;
    default: defaultW = 280; defaultH = 140; break;
  }
  return { w: defaultW, h: defaultH };
};

export const ContentArea: React.FC<ContentAreaProps> = ({
  group,
  onAddItem,
  onAddItems,
  onDeleteItem,
  onUpdateItem,
  onUpdateItems
}) => {
  // ---- 思维导图自动排版算法 ----
  const layoutMindmapTree = useCallback((rootId: string, allItems: Card[], newNode?: Card) => {
    const nodes = [...allItems];
    if (newNode) nodes.push(newNode);

    const childrenMap: Record<string, Card[]> = {};
    nodes.forEach(n => {
      if (n.parentId) {
        if (!childrenMap[n.parentId]) childrenMap[n.parentId] = [];
        childrenMap[n.parentId].push(n);
      }
    });

    // 按照 y 坐标对子节点进行排序，这样能够在使用 onAddSibling 时控制新元素的插入顺序
    for (const parentId in childrenMap) {
      childrenMap[parentId].sort((a, b) => (a.y || 0) - (b.y || 0));
    }

    const X_SPACING = 210;
    const NODE_HEIGHT = 40;
    const Y_GAP = 16;
    const X_COLLISION_THRESHOLD = 180; // X轴多近算作“撞车”需避让

    const rootNode = nodes.find(n => n.id === rootId);
    if (!rootNode) return;

    // 1. 预计算所有节点的真实渲染绝对 X
    const absXMap = new Map<string, number>();
    function calcAbsX(nodeId: string, parentX: number) {
      const node = nodes.find(n => n.id === nodeId);
      if (!node) return;
      const isNew = node.id === newNode?.id;
      let myX = node.x;
      if (isNew) myX = node.x;

      const effectiveX = myX !== undefined ? myX : parentX + X_SPACING;
      absXMap.set(nodeId, effectiveX);

      const children = childrenMap[nodeId] || [];
      children.forEach(c => calcAbsX(c.id, effectiveX));
    }
    calcAbsX(rootId, (rootNode.x || 0) - X_SPACING);

    type LayoutNode = { id: string; x: number; relY: number };

    // 2. 深度包裹排版：根据真实的子树物理边界碰撞去分配 Y
    function computeSubtreeLayout(nodeId: string): LayoutNode[] {
      const children = childrenMap[nodeId] || [];
      const myX = absXMap.get(nodeId) || 0;

      if (children.length === 0) {
        return [{ id: nodeId, x: myX, relY: 0 }];
      }

      const childLayouts = children.map(c => computeSubtreeLayout(c.id));
      const accumulated: LayoutNode[] = [...childLayouts[0]];

      for (let i = 1; i < childLayouts.length; i++) {
        const currentChildLayout = childLayouts[i];
        let pushY = 0;

        // 保证直接兄弟节点的根一定是有间隙下排的（大括号基础）
        const prevRoot = accumulated.find(n => n.id === children[i - 1].id);
        const currRoot = currentChildLayout.find(n => n.id === children[i].id);
        if (prevRoot && currRoot) {
          pushY = Math.max(pushY, prevRoot.relY - currRoot.relY + NODE_HEIGHT + Y_GAP);
        }

        // O(M*N) 逐点扫描两堆子树，如果X逼近重叠，就产生将下面一堆下推的挤压力
        for (const a of accumulated) {
          for (const b of currentChildLayout) {
            if (Math.abs(a.x - b.x) < X_COLLISION_THRESHOLD) {
              const neededPush = a.relY - b.relY + NODE_HEIGHT + Y_GAP;
              if (neededPush > pushY) {
                pushY = neededPush;
              }
            }
          }
        }

        // 全族下移就位
        for (const n of currentChildLayout) {
          n.relY += pushY;
        }
        accumulated.push(...currentChildLayout);
      }

      // 最后，把自己的大括号中心“提”来到相对于整团子节点的绝对居中点
      const firstRoot = childLayouts[0].find(n => n.id === children[0].id);
      const lastRoot = childLayouts[childLayouts.length - 1].find(n => n.id === children[children.length - 1].id);
      let centerRelY = 0;
      if (firstRoot && lastRoot) {
        centerRelY = (firstRoot.relY + lastRoot.relY) / 2;
      }

      // 所有子节点全体往上平移 centerRelY，让此时父节点呆在 0 位置作为新的相对坐标系起点
      for (const n of accumulated) {
        n.relY -= centerRelY;
      }

      accumulated.push({ id: nodeId, x: myX, relY: 0 });
      return accumulated;
    }

    const finalLayout = computeSubtreeLayout(rootId);
    const rootY = rootNode.y || 0; // 绝对原点！只以根节点用户放置的位置为准
    const updates: { id: string, updates: Partial<Card> }[] = [];
    const addNode = newNode;

    finalLayout.forEach(layoutInfo => {
      const node = nodes.find(n => n.id === layoutInfo.id);
      if (!node) return;
      const newY = rootY + layoutInfo.relY;
      const newX = layoutInfo.x;

      if (node.id === newNode?.id) {
        newNode.x = newX;
        newNode.y = newY;
      } else {
        if (node.x !== newX || Math.abs((node.y || 0) - newY) > 0.1) {
          updates.push({ id: node.id, updates: { x: newX, y: newY } });
        }
      }
    });

    if (addNode) {
      if (onAddItems) onAddItems([addNode]);
      else onAddItem(addNode);
    }
    if (updates.length > 0) {
      if (onUpdateItems) onUpdateItems(updates);
      else updates.forEach(u => onUpdateItem(u.id, u.updates));
    }
  }, [onAddItem, onAddItems, onUpdateItem, onUpdateItems]);

  const findRootId = useCallback((startId: string, allItems: Card[]) => {
    let currentId = startId;
    while (true) {
      const current = allItems.find(i => i.id === currentId);
      if (!current || !current.parentId) break;
      // check loop: usually impossible, but if so just return
      currentId = current.parentId;
    }
    return currentId;
  }, []);
  const [isAdding, setIsAdding] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemValue, setNewItemValue] = useState('');
  const [newItemType, setNewItemType] = useState<ItemType>('text');
  const [viewMode, setViewMode] = useState<'list' | 'grid' | 'canvas'>('canvas');
  const [snapMode, setSnapMode] = useState(true);
  const [autoLayout, setAutoLayout] = useState(true);

  const outerScrollRef = useRef<HTMLDivElement>(null);
  const [canvasScale, setCanvasScale] = useState(1);
  const canvasScaleRef = useRef(1); // Store latest scale to avoid stale closure in native event listeners
  const canvasScaleMV = useMotionValue(1); // Motion value for flicker-free canvas transform
  const cameraX = useMotionValue(0);
  const cameraY = useMotionValue(0);
  const bgPosStr = useMotionTemplate`${cameraX}px ${cameraY}px`;

  // === Blender view2d_dot_grid_draw 算法精确移植 ===
  // 源码: source/blender/editors/interface/view2d/view2d.cc:1262
  // 核心思路: 点大小 clamp 在固定范围, 用 alpha 补偿亮度, 最后一层用 fade 过渡
  const GRID_MIN_STEP = 20;        // NODE_GRID_STEP_SIZE (世界坐标基础步长)
  const GRID_SUBDIVISIONS = 3;     // TH_NODE_GRID_LEVELS (显示多少层)
  const SUBDIVISION_SCALE = 5;     // 每层是上一层的5倍
  const MIN_DOT_SIZE = 1.5;        // 最小点半径 (CSS px, 对应 Blender 的 min_point_size)
  const MAX_DOT_SIZE = 2.2;        // 最大点半径 (CSS px, 对应 Blender 的 max_point_size)

  // 合并网格背景计算：一次 useTransform 同时生成 image 和 size 字符串
  const gridBgComputed = useTransform(canvasScaleMV, (zoom) => {
    const viewLevel = Math.log(GRID_MIN_STEP / (1 / zoom)) / Math.log(SUBDIVISION_SCALE);
    const largestVisibleLevel = Math.floor(viewLevel);
    const gradients: string[] = [];
    const sizes: string[] = [];

    for (let offset = 0; offset <= GRID_SUBDIVISIONS; offset++) {
      const level = largestVisibleLevel - offset;
      if (level < 0) break;

      const levelScale = Math.pow(SUBDIVISION_SCALE, level);
      const pointSizePrecise = MIN_DOT_SIZE * levelScale * zoom;
      const pointSizeDraw = Math.ceil(Math.max(MIN_DOT_SIZE, Math.min(MAX_DOT_SIZE, pointSizePrecise)));
      const alpha = Math.pow(pointSizePrecise / pointSizeDraw, 2);
      if (alpha < 0.01) break;
      const alphaClamped = Math.max(0, Math.min(1, (1 + 0.01) * alpha - 0.01));

      const isLastLevel = offset === GRID_SUBDIVISIONS;
      const subdivisionFade = isLastLevel ? (1 - (viewLevel - Math.floor(viewLevel))) : 1;
      const finalAlpha = Math.round(alphaClamped * subdivisionFade * 100);
      if (finalAlpha < 1) continue;

      const r = (pointSizeDraw / 2).toFixed(1);
      gradients.push(`radial-gradient(circle, color-mix(in srgb, var(--color-canvas-dot) ${finalAlpha}%, transparent) ${r}px, transparent ${r}px)`);
      const screenStep = GRID_MIN_STEP * levelScale * zoom;
      sizes.push(`${screenStep}px ${screenStep}px`);
    }
    // 用分隔符编码成一个字符串，渲染时拆分
    return `${gradients.join(', ') || 'none'}|||${sizes.join(', ') || 'auto'}`;
  });
  const bgImageStr = useTransform(gridBgComputed, (v) => v.split('|||')[0]);
  const bgSizeStr = useTransform(gridBgComputed, (v) => v.split('|||')[1]);
  const cameraXRef = useRef(0);
  const cameraYRef = useRef(0);
  const [isViewportPanning, setIsViewportPanning] = useState(false);
  const isViewportPanningRef = useRef(false);
  const pendingCameraPanRef = useRef<{ x: number; y: number; scale: number } | null>(null);
  const cameraPanFrameRef = useRef<number | null>(null);
  // Wheel zoom batching: coalesce rapid wheel events into one zoom per frame
  const pendingWheelRef = useRef<{ deltaY: number; clientX: number; clientY: number } | null>(null);
  const wheelFrameRef = useRef<number | null>(null);
  const zoomDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    canvasScaleRef.current = canvasScale;
  }, [canvasScale]);

  const setViewportPanningActive = useCallback((active: boolean) => {
    if (isViewportPanningRef.current === active) return;
    isViewportPanningRef.current = active;
    setIsViewportPanning(active);
  }, []);

  const setCameraPosition = useCallback((x: number, y: number) => {
    cameraXRef.current = x;
    cameraYRef.current = y;
    cameraX.set(x);
    cameraY.set(y);
  }, [cameraX, cameraY]);

  const getViewportMetrics = useCallback(() => {
    const container = outerScrollRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    return { container, rect, width: rect.width, height: rect.height };
  }, []);

  const setCameraTransform = useCallback((x: number, y: number, scale = canvasScaleRef.current) => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      setCameraPosition(x, y);
      return { x, y };
    }

    const clamped = clampPan(x, y, scale, metrics.width, metrics.height);
    setCameraPosition(clamped.x, clamped.y);
    return clamped;
  }, [getViewportMetrics, setCameraPosition]);

  const scheduleCameraTransform = useCallback((x: number, y: number, scale = canvasScaleRef.current) => {
    pendingCameraPanRef.current = { x, y, scale };
    if (cameraPanFrameRef.current !== null) return;

    cameraPanFrameRef.current = requestAnimationFrame(() => {
      cameraPanFrameRef.current = null;
      const pending = pendingCameraPanRef.current;
      if (!pending) return;
      pendingCameraPanRef.current = null;
      setCameraTransform(pending.x, pending.y, pending.scale);
    });
  }, [setCameraTransform]);

  const screenToCanvasPoint = useCallback((clientX: number, clientY: number) => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      return { x: CANVAS_SIZE / 2, y: CANVAS_SIZE / 2 };
    }

    return {
      x: (clientX - metrics.rect.left - cameraXRef.current) / canvasScaleRef.current,
      y: (clientY - metrics.rect.top - cameraYRef.current) / canvasScaleRef.current,
    };
  }, [getViewportMetrics]);

  const getViewportCenterCanvasPoint = useCallback(() => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      return { x: CANVAS_SIZE / 2, y: CANVAS_SIZE / 2 };
    }

    return {
      x: (metrics.width / 2 - cameraXRef.current) / canvasScaleRef.current,
      y: (metrics.height / 2 - cameraYRef.current) / canvasScaleRef.current,
    };
  }, [getViewportMetrics]);

  const zoomAtClientPoint = useCallback((clientX: number, clientY: number, nextScale: number) => {
    const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
    const metrics = getViewportMetrics();
    if (!metrics) {
      canvasScaleRef.current = newScale;
      canvasScaleMV.set(newScale);
      if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
      zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(newScale), 60);
      return;
    }

    const oldScale = canvasScaleRef.current;
    const focusX = (clientX - metrics.rect.left - cameraXRef.current) / oldScale;
    const focusY = (clientY - metrics.rect.top - cameraYRef.current) / oldScale;
    const nextX = clientX - metrics.rect.left - focusX * newScale;
    const nextY = clientY - metrics.rect.top - focusY * newScale;

    canvasScaleRef.current = newScale;
    canvasScaleMV.set(newScale);
    
    if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
    zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(newScale), 60);

    // Bypass clampPan during zoom — let the focal-point math position
    // the canvas freely (industry standard: Figma / Miro behaviour).
    // Clamping is only applied during manual pan-drag.
    setCameraPosition(nextX, nextY);
  }, [getViewportMetrics, setCameraPosition, canvasScaleMV]);

  const handleZoomCenter = useCallback((newScale: number) => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      const clampedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, newScale));
      canvasScaleRef.current = clampedScale;
      canvasScaleMV.set(clampedScale);
      if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
      zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(clampedScale), 60);
      return;
    }

    zoomAtClientPoint(
      metrics.rect.left + metrics.width / 2,
      metrics.rect.top + metrics.height / 2,
      newScale
    );
  }, [getViewportMetrics, zoomAtClientPoint, canvasScaleMV]);

  const scrollToCenter = useCallback((scale = canvasScaleRef.current) => {
    const metrics = getViewportMetrics();
    if (!metrics) return;

    const centered = getCenteredPan(scale, metrics.width, metrics.height);
    setCameraTransform(centered.x, centered.y, scale);
  }, [getViewportMetrics, setCameraTransform]);
  const selectionBoxRef = useRef<{ startX: number, startY: number, endX: number, endY: number } | null>(null);
  const selectionBoxElRef = useRef<HTMLDivElement>(null);
  const guideVElRef = useRef<HTMLDivElement>(null);
  const guideHElRef = useRef<HTMLDivElement>(null);
  const layoutCacheRef = useRef<Record<string, { w: number, h: number }>>({});
  
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const updateSelectionBoxStyle = (box: { startX: number, startY: number, endX: number, endY: number } | null) => {
    if (!selectionBoxElRef.current) return;
    if (!box) {
        selectionBoxElRef.current.style.display = 'none';
    } else {
        selectionBoxElRef.current.style.display = 'block';
        selectionBoxElRef.current.style.left = `${Math.min(box.startX, box.endX)}px`;
        selectionBoxElRef.current.style.top = `${Math.min(box.startY, box.endY)}px`;
        selectionBoxElRef.current.style.width = `${Math.abs(box.endX - box.startX)}px`;
        selectionBoxElRef.current.style.height = `${Math.abs(box.endY - box.startY)}px`;
    }
  };

  const setGuidesManually = useCallback((newGuides: { type: 'h' | 'v', pos: number }[]) => {
      let hasV = false;
      let hasH = false;
      newGuides.forEach(g => {
          if (g.type === 'v') {
              hasV = true;
              if (guideVElRef.current) {
                  guideVElRef.current.style.display = 'block';
                  guideVElRef.current.style.left = `${g.pos}px`;
              }
          }
          if (g.type === 'h') {
              hasH = true;
              if (guideHElRef.current) {
                  guideHElRef.current.style.display = 'block';
                  guideHElRef.current.style.top = `${g.pos}px`;
              }
          }
      });
      if (!hasV && guideVElRef.current) guideVElRef.current.style.display = 'none';
      if (!hasH && guideHElRef.current) guideHElRef.current.style.display = 'none';
  }, []);

  // Ghost drag (sidebar drag-to-create)
  const [ghostDrag, setGhostDrag] = useState<{ type: ItemType; x: number; y: number } | null>(null);
  const ghostDragTypeRef = useRef<ItemType | null>(null);

  // Canvas interaction refs
  const draggedOriginsRef = useRef<Record<string, { x: number, y: number }>>({});
  const pointerDownOnCanvasRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const isBoxSelectingRef = useRef(false);

  // Pan state
  const isPanningRef = useRef(false);
  const panStartRef = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
  const spaceHeldRef = useRef(false);

  // Keep group in a ref for access in native event listeners (avoid stale closures)
  const groupRef = useRef(group);
  useEffect(() => { groupRef.current = group; }, [group]);

  // ---- 画布视图状态记忆（按 group.id 保存 camera x / y / scale）----
  const canvasViewStateMap = useRef<Record<string, { x?: number; y?: number; scrollLeft?: number; scrollTop?: number; scale: number }>>({});
  const prevGroupIdRef = useRef<string | null>(null);

  // 初始化从 localStorage 恢复
  useEffect(() => {
    try {
      const stored = localStorage.getItem('canvasViewStateMap');
      if (stored) canvasViewStateMap.current = JSON.parse(stored);
    } catch (e) {
      console.warn('Failed to parse canvasViewStateMap from local storage:', e);
    }
  }, []);

  // 当卸载/离开页面时确保能保存最新的状态
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (prevGroupIdRef.current) {
        canvasViewStateMap.current[prevGroupIdRef.current] = {
          x: cameraXRef.current,
          y: cameraYRef.current,
          scale: canvasScaleRef.current,
        };
        localStorage.setItem('canvasViewStateMap', JSON.stringify(canvasViewStateMap.current));
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    if (viewMode !== 'canvas') return;

    // ① 离开旧 group：把当前相机和缩放保存到 map并持久化
    if (prevGroupIdRef.current) {
      canvasViewStateMap.current[prevGroupIdRef.current] = {
        x: cameraXRef.current,
        y: cameraYRef.current,
        scale: canvasScaleRef.current,
      };
      localStorage.setItem('canvasViewStateMap', JSON.stringify(canvasViewStateMap.current));
    }

    // ② 进入新 group：尝试恢复，否则使用默认中心位
    const saved = group?.id ? canvasViewStateMap.current[group.id] : undefined;

    if (saved) {
      const savedScale = saved.scale || 1;
      const timer = setTimeout(() => {
        const metrics = getViewportMetrics();
        if (!metrics) return;

        const fallback = getCenteredPan(savedScale, metrics.width, metrics.height);
        const restoredX = typeof saved.x === 'number'
          ? saved.x
          : typeof saved.scrollLeft === 'number'
            ? -saved.scrollLeft
            : fallback.x;
        const restoredY = typeof saved.y === 'number'
          ? saved.y
          : typeof saved.scrollTop === 'number'
            ? -saved.scrollTop
            : fallback.y;

        canvasScaleRef.current = savedScale;
        canvasScaleMV.set(savedScale);
        setCanvasScale(savedScale);
        setCameraTransform(restoredX, restoredY, savedScale);
      }, 0);
      prevGroupIdRef.current = group?.id ?? null;
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => {
        canvasScaleRef.current = 1;
        canvasScaleMV.set(1);
        setCanvasScale(1);
        scrollToCenter(1);
      }, 0);
      prevGroupIdRef.current = group?.id ?? null;
      return () => clearTimeout(timer);
    }
  }, [viewMode, group?.id, getViewportMetrics, scrollToCenter, setCameraTransform]);

  useEffect(() => {
    const handleResize = () => {
      setCameraTransform(cameraXRef.current, cameraYRef.current, canvasScaleRef.current);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [setCameraTransform]);

  useEffect(() => {
    return () => {
      if (cameraPanFrameRef.current !== null) {
        cancelAnimationFrame(cameraPanFrameRef.current);
      }
    };
  }, []);

  // Global delete & copy shortcut for selected items
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable) {
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.size > 0 && viewMode === 'canvas') {
          selectedIds.forEach(id => onDeleteItem(id));
          setSelectedIds(new Set());
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (selectedIds.size > 0 && groupRef.current) {
          const items = groupRef.current.items.filter((i: Card) => selectedIds.has(i.id));
          if (items.length > 0) {
            navigator.clipboard.writeText(JSON.stringify({ source: 'super-canvas', items }));
          }
        }
      }
      // Ctrl+X: cut = copy + delete
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        if (selectedIds.size > 0 && groupRef.current && viewMode === 'canvas') {
          const items = groupRef.current.items.filter((i: Card) => selectedIds.has(i.id));
          if (items.length > 0) {
            navigator.clipboard.writeText(JSON.stringify({ source: 'super-canvas', items }));
            selectedIds.forEach(id => onDeleteItem(id));
            setSelectedIds(new Set());
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIds, viewMode, onDeleteItem]);


  useEffect(() => {
    setIsAdding(false);
    setNewItemLabel('');
    setNewItemValue('');
    setSelectedIds(new Set());
  }, [group?.id]);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (viewMode !== 'canvas') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement).isContentEditable) return;

      const center = getViewportCenterCanvasPoint();
      let x = center.x - 128;
      let y = center.y - 50;

      const text = e.clipboardData?.getData('text/plain');
      if (text) {
        try {
          const data = JSON.parse(text);
          if (data && data.source === 'super-canvas' && Array.isArray(data.items)) {
            // 建立 oldId → newId 映射表，用于重写 parentId
            const idMap = new Map<string, string>();
            data.items.forEach((item: Card) => {
              idMap.set(item.id, crypto.randomUUID());
            });
            const newItems = data.items.map((item: Card) => ({
              ...item,
              id: idMap.get(item.id)!,
              parentId: item.parentId ? (idMap.get(item.parentId) || undefined) : undefined,
              x: (item.x || x) + 30,
              y: (item.y || y) + 30
            }));
            if (onAddItems) {
              onAddItems(newItems);
            } else {
              newItems.forEach((i: Card) => onAddItem(i));
            }
            setTimeout(() => {
              setSelectedIds(new Set(newItems.map((i: Card) => i.id)));
            }, 50);
            return;
          }
        } catch (err) { }

        // 检测粘贴的文本是否为 URL，自动创建链接卡片
        const trimmed = text.trim();
        if (/^https?:\/\//i.test(trimmed)) {
          e.preventDefault();
          const newId = crypto.randomUUID();
          const dim = getDefaultCardSize('link');
          onAddItem({ id: newId, label: '', value: trimmed, type: 'link', x, y, isNew: true, width: dim.w, height: dim.h });
          setTimeout(() => setSelectedIds(new Set([newId])), 50);
          return;
        }
      }

      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const blob = items[i].getAsFile();
          if (blob) {
            const reader = new FileReader();
            reader.onload = (ev) => {
              const base64 = ev.target?.result as string;
              const dim = getDefaultCardSize('image');
              onAddItem({ id: crypto.randomUUID(), label: '', value: base64, type: 'image', x, y, width: dim.w, height: dim.h });
            };
            reader.readAsDataURL(blob);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [viewMode, onAddItem, onAddItems, getViewportCenterCanvasPoint]);

  // 当开启强迫症模式时，自动对齐所有卡片到网格
  const prevSnapModeRef = useRef(snapMode);
  useEffect(() => {
    if (snapMode && !prevSnapModeRef.current && group?.items) {
      const updates: { id: string; updates: Partial<Card> }[] = [];
      group.items.forEach(item => {
        let needsUpdate = false;
        const updatePayload: Partial<Card> = {};

        if (item.x !== undefined) {
          const snappedX = Math.round(item.x / 20) * 20;
          if (snappedX !== item.x) {
            updatePayload.x = snappedX;
            needsUpdate = true;
          }
        }
        if (item.y !== undefined) {
          const snappedY = Math.round(item.y / 20) * 20;
          if (snappedY !== item.y) {
            updatePayload.y = snappedY;
            needsUpdate = true;
          }
        }
        if (item.width !== undefined) {
          const snappedW = Math.max(40, Math.round(item.width / 20) * 20);
          if (snappedW !== item.width) {
            updatePayload.width = snappedW;
            needsUpdate = true;
          }
        }
        if (item.height !== undefined) {
          const snappedH = Math.max(40, Math.round(item.height / 20) * 20);
          if (snappedH !== item.height) {
            updatePayload.height = snappedH;
            needsUpdate = true;
          }
        }

        if (needsUpdate) {
          updates.push({ id: item.id, updates: updatePayload });
        }
      });

      if (updates.length > 0) {
        if (onUpdateItems) {
          onUpdateItems(updates);
        } else {
          updates.forEach(u => onUpdateItem(u.id, u.updates));
        }
      }
    }
    prevSnapModeRef.current = snapMode;
  }, [snapMode, group, onUpdateItems, onUpdateItem]);



  // Global mouse: pan + ghost drag drop + box select
  useEffect(() => {
    if (viewMode !== 'canvas') return;
    const container = outerScrollRef.current;
    if (!container) return;

    const isOnCard = (target: EventTarget | null) => {
      if (!target || !(target instanceof HTMLElement)) return false;
      return !!target.closest('.nodrag');
    };

    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as Element).closest('.toolbar-container')) return;
      if (ghostDragTypeRef.current) return;
      if (e.button !== 0 && e.button !== 1) return;

      // Space + Left Click OR Middle Click = Pan, even when starting over a card.
      if (e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
        e.preventDefault();
        isPanningRef.current = true;
        setViewportPanningActive(true);
        panStartRef.current = { mx: e.clientX, my: e.clientY, px: cameraXRef.current, py: cameraYRef.current };
        container.style.cursor = 'grabbing';
        return;
      }

      if (isOnCard(e.target)) return;

      // Default Left Click = Box Select
      if (e.button === 0) {
        if (!e.shiftKey) {
          setSelectedIds(new Set());
        }
        setIsAdding(false);
        const { x, y } = screenToCanvasPoint(e.clientX, e.clientY);
        pointerDownPosRef.current = { x, y };
        pointerDownOnCanvasRef.current = true;

        // Prevent accidental text selection everywhere while initiating a potential drag
        window.getSelection()?.removeAllRanges();
        document.body.style.userSelect = 'none';
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (ghostDragTypeRef.current) {
        setGhostDrag(prev => prev ? { ...prev, x: e.clientX, y: e.clientY } : null);
      }

      // Camera panning via a GPU-friendly transform layer
      if (isPanningRef.current && panStartRef.current) {
        const dx = e.clientX - panStartRef.current.mx;
        const dy = e.clientY - panStartRef.current.my;
        scheduleCameraTransform(
          panStartRef.current.px + dx,
          panStartRef.current.py + dy,
          canvasScaleRef.current
        );
        return;
      }

      // Box select
      if (pointerDownOnCanvasRef.current && pointerDownPosRef.current) {
        const { x, y } = screenToCanvasPoint(e.clientX, e.clientY);
        const { x: sx, y: sy } = pointerDownPosRef.current;
        if (!isBoxSelectingRef.current) {
          if (Math.hypot(x - sx, y - sy) > 5) {
            isBoxSelectingRef.current = true;
            selectionBoxRef.current = { startX: sx, startY: sy, endX: x, endY: y };
            updateSelectionBoxStyle(selectionBoxRef.current);
            document.body.style.userSelect = 'none';

            // Cache dimensions once at the start of selection
            const lc: Record<string, { w: number, h: number }> = {};
            groupRef.current?.items.forEach(item => {
                let w = item.width, h = item.height;
                if (!w || !h) {
                    const el = document.querySelector(`[data-item-id="${item.id}"]`) as HTMLElement;
                    if (el) { w = w || el.offsetWidth; h = h || el.offsetHeight; }
                }
                if (!w) w = item.type === 'mindmap' ? 200 : (item.type === 'code' ? 400 : 260);
                if (!h) h = item.type === 'mindmap' ? 50 : (item.type === 'image' ? 200 : 180);
                lc[item.id] = { w, h };
            });
            layoutCacheRef.current = lc;
          }
        } else {
          if (selectionBoxRef.current) {
            selectionBoxRef.current.endX = x;
            selectionBoxRef.current.endY = y;
            updateSelectionBoxStyle(selectionBoxRef.current);
          }
          const minX = Math.min(sx, x), maxX = Math.max(sx, x), minY = Math.min(sy, y), maxY = Math.max(sy, y);
          const ns = new Set<string>();
          groupRef.current?.items.forEach(item => {
            const elX = item.x || 0;
            const elY = item.y || 0;
            const size = layoutCacheRef.current[item.id];
            if (size) {
              if (elX < maxX && elX + size.w > minX && elY < maxY && elY + size.h > minY) ns.add(item.id);
            }
          });
          setSelectedIds(ns);
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (ghostDragTypeRef.current) {
        const rect = container.getBoundingClientRect();
        if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
          const type = ghostDragTypeRef.current!;

          let { x: targetX, y: targetY } = screenToCanvasPoint(e.clientX, e.clientY);

          const ghostEl = document.getElementById('ghost-drag-card');
          if (ghostEl) {
            const ghostRect = ghostEl.getBoundingClientRect();
            const ghostWorld = screenToCanvasPoint(ghostRect.left, ghostRect.top);
            targetX = ghostWorld.x;
            targetY = ghostWorld.y;
          } else {
            let offsetX = 140;
            let offsetY = 50;
            if (type === 'mindmap') { offsetX = 100; offsetY = 22; }
            else if (type === 'text') { offsetX = 140; offsetY = 65; }
            else if (type === 'password') { offsetX = 140; offsetY = 70; }
            else if (type === 'code') { offsetX = 150; offsetY = 50; }
            else if (type === 'image') { offsetX = 140; offsetY = 60; }
            else if (type === 'link') { offsetX = 140; offsetY = 90; }
            targetX -= offsetX;
            targetY -= offsetY;
          }

          if (snapMode) {
            targetX = Math.round(targetX / 20) * 20;
            targetY = Math.round(targetY / 20) * 20;
          } else {
            targetX = Math.round(targetX);
            targetY = Math.round(targetY);
          }

          const dim = getDefaultCardSize(type);
          let initialValue = '';
          if (type === 'todo') initialValue = '- [ ] ';
          onAddItem({ id: crypto.randomUUID(), label: type === 'mindmap' ? '中心主题' : '', value: initialValue, type, x: targetX, y: targetY, isNew: true, width: dim.w, height: dim.h });
        }
        ghostDragTypeRef.current = null;
        setGhostDrag(null);
      }

      if (isPanningRef.current) {
        isPanningRef.current = false;
        setViewportPanningActive(false);
        panStartRef.current = null;
        container.style.cursor = '';
      }

      if (pointerDownOnCanvasRef.current) {
        if (!isBoxSelectingRef.current) setSelectedIds(new Set());
        pointerDownOnCanvasRef.current = false;
        pointerDownPosRef.current = null;
        isBoxSelectingRef.current = false;
        selectionBoxRef.current = null;
        updateSelectionBoxStyle(null);
        document.body.style.userSelect = '';
      }
    };

    const cancelPan = () => {
      if (!isPanningRef.current) return;
      isPanningRef.current = false;
      setViewportPanningActive(false);
      panStartRef.current = null;
      container.style.cursor = '';
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();

      // Normalize deltaY across different deltaMode (pixel / line / page)
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 33;   // lines → px
      else if (e.deltaMode === 2) dy *= 400; // pages → px

      // Accumulate delta; keep the FIRST focal point in this batch
      // so the zoom target stays consistent within a single frame.
      if (!pendingWheelRef.current) {
        pendingWheelRef.current = { deltaY: dy, clientX: e.clientX, clientY: e.clientY };
      } else {
        pendingWheelRef.current.deltaY += dy;
      }

      if (wheelFrameRef.current !== null) return; // already scheduled

      wheelFrameRef.current = requestAnimationFrame(() => {
        wheelFrameRef.current = null;
        const pending = pendingWheelRef.current;
        if (!pending) return;
        pendingWheelRef.current = null;

        // Gentle exponential factor: 0.9995^100 ≈ 0.951 (≈5% per scroll tick)
        const factor = Math.pow(0.9995, pending.deltaY);
        zoomAtClientPoint(pending.clientX, pending.clientY, canvasScaleRef.current * factor);
      });
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', cancelPan);
    container.addEventListener('wheel', onWheel, { passive: false });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const t = e.target as HTMLElement;
        // ignore if typing in input
        if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable) return;
        if (!spaceHeldRef.current) {
          spaceHeldRef.current = true;
          container.style.cursor = 'grab';
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        container.style.cursor = '';
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      container.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', cancelPan);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (wheelFrameRef.current !== null) {
        cancelAnimationFrame(wheelFrameRef.current);
        wheelFrameRef.current = null;
      }
    };
  }, [viewMode, onAddItem, scheduleCameraTransform, screenToCanvasPoint, setViewportPanningActive, zoomAtClientPoint]);

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    // Handled by native event listener above
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    // Handled by native event listener above
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    // Handled by native event listener above
  };

  if (!group) {
    return (
      <div className="flex-1 h-full bg-th-background flex items-center justify-center p-8">
        <div className="text-center max-w-md">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-th-surface mb-6 shadow-sm">
            <Terminal size={32} className="text-th-muted" />
          </div>
          <h1 className="text-2xl font-bold text-th mb-2">欢迎使用 ConfigVault</h1>
          <p className="text-th-secondary mb-8">请从左侧选择一个项目和分组，以查看或管理您的配置及卡片。</p>
        </div>
      </div>
    );
  }

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const handleQuickAdd = (type: ItemType) => {
    const center = getViewportCenterCanvasPoint();
    let x = center.x - 128;
    let y = center.y - 50;
    if (snapMode) {
      x = Math.round(x / 20) * 20;
      y = Math.round(y / 20) * 20;
    } else {
      x = Math.round(x);
      y = Math.round(y);
    }
    const dim = getDefaultCardSize(type);
    let initialValue = '';
    if (type === 'todo') initialValue = '- [ ] ';

    onAddItem({ id: crypto.randomUUID(), label: type === 'mindmap' ? '中心主题' : '', value: initialValue, type, x, y, isNew: true, width: dim.w, height: dim.h });
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (newItemType !== 'image' || newItemValue) {
      const center = getViewportCenterCanvasPoint();
      let x = CANVAS_SIZE / 2 - 128, y = CANVAS_SIZE / 2 - 50;
      if (viewMode === 'canvas') {
        x = center.x - 128;
        y = center.y - 50;
      }
      if (snapMode) {
        x = Math.round(x / 20) * 20;
        y = Math.round(y / 20) * 20;
      } else {
        x = Math.round(x);
        y = Math.round(y);
      }
      const dim = getDefaultCardSize(newItemType);
      let val = newItemValue;
      if (newItemType === 'todo' && !val) val = '- [ ] ';

      onAddItem({ id: crypto.randomUUID(), label: newItemLabel, value: val, type: newItemType, x, y, width: dim.w, height: dim.h });
      setNewItemLabel('');
      setNewItemValue('');
      setIsAdding(false);
    }
  };

  const handleSmartImport = (items: ParsedItem[]) => {
    const center = getViewportCenterCanvasPoint();
    items.forEach((item, idx) => {
      let x = center.x - 128 + (idx * 20);
      let y = center.y - 50 + (idx * 20);
      if (snapMode) {
        x = Math.round(x / 20) * 20;
        y = Math.round(y / 20) * 20;
      } else {
        x = Math.round(x);
        y = Math.round(y);
      }

      const dim = getDefaultCardSize(item.type);
      onAddItem({
        id: crypto.randomUUID(),
        label: item.label,
        value: item.value,
        type: item.type,
        x,
        y,
        width: dim.w,
        height: dim.h
      });
    });
  };

  const getCardSize = (item: Card) => {
    const dim = getDefaultCardSize(item.type);
    let finalW = item.width || dim.w;
    let finalH = item.height || dim.h;

    // 如果卡片没有被强制设定宽高（比如文本或列表是自适应内容撑开的）
    // 必须要从真实的 DOM 中去获取它实际撑开了多大，否则排列时会互相重叠
    const el = document.querySelector(`[data-item-id="${item.id}"]`) as HTMLElement;
    if (el) {
      if (!item.width) {
        // offsetWidth 是扣除了 6px 的物理尺寸，补回 6px 并向上取整到 20 的倍数
        finalW = Math.ceil((el.offsetWidth + 6) / 20) * 20;
      }
      if (!item.height) {
        finalH = Math.ceil((el.offsetHeight + 6) / 20) * 20;
      }
    }

    return { w: finalW, h: finalH };
  };

  const handleUpdateMultipleItems = (dx: number, dy: number) => {
    if (!group) return;
    const itemsToUpdate = group.items.filter((i: Card) => selectedIds.has(i.id));
    if (itemsToUpdate.length === 0) return;

    if (onUpdateItems) {
      onUpdateItems(
        itemsToUpdate.map((item: Card) => ({
          id: item.id,
          updates: {
            x: Math.max(0, Math.min(CANVAS_SIZE - 200, (item.x || 0) + dx)),
            y: Math.max(0, Math.min(CANVAS_SIZE - 200, (item.y || 0) + dy))
          }
        }))
      );
    } else {
      itemsToUpdate.forEach((item: Card) => {
        onUpdateItem(item.id, {
          x: Math.max(0, Math.min(CANVAS_SIZE - 200, (item.x || 0) + dx)),
          y: Math.max(0, Math.min(CANVAS_SIZE - 200, (item.y || 0) + dy))
        });
      });
    }
  };

  // ---- Alignment handlers (atomic batch updates) ----
  const batchUpdate = (updates: { id: string, updates: Partial<Card> }[]) => {
    if (updates.length === 0) return;
    if (onUpdateItems) {
      onUpdateItems(updates);
    } else {
      updates.forEach(u => onUpdateItem(u.id, u.updates));
    }
  };

  const handleAlignLeft = () => {
    if (selectedIds.size < 2 || !group) return;
    const items = group.items.filter((i: Card) => selectedIds.has(i.id));
    const minX = Math.min(...items.map((i: Card) => i.x || 0));
    batchUpdate(items.map((i: Card) => ({ id: i.id, updates: { x: minX } })));
  };
  const handleAlignRight = () => {
    if (selectedIds.size < 2 || !group) return;
    const items = group.items.filter((i: Card) => selectedIds.has(i.id));
    const maxR = Math.max(...items.map((i: Card) => (i.x || 0) + getCardSize(i).w));
    batchUpdate(items.map((i: Card) => ({ id: i.id, updates: { x: maxR - getCardSize(i).w } })));
  };
  const handleAlignTop = () => {
    if (selectedIds.size < 2 || !group) return;
    const items = group.items.filter((i: Card) => selectedIds.has(i.id));
    const minY = Math.min(...items.map((i: Card) => i.y || 0));
    batchUpdate(items.map((i: Card) => ({ id: i.id, updates: { y: minY } })));
  };
  const handleAlignBottom = () => {
    if (selectedIds.size < 2 || !group) return;
    const items = group.items.filter((i: Card) => selectedIds.has(i.id));
    const maxB = Math.max(...items.map((i: Card) => (i.y || 0) + getCardSize(i).h));
    batchUpdate(items.map((i: Card) => ({ id: i.id, updates: { y: maxB - getCardSize(i).h } })));
  };
  const handleArrangeHorizontal = () => {
    if (selectedIds.size < 2 || !group) return;
    const items = group.items.filter((i: Card) => selectedIds.has(i.id));
    items.sort((a: Card, b: Card) => (a.x || 0) - (b.x || 0));
    const GAP = 0;
    const baseY = Math.min(...items.map((i: Card) => i.y || 0));
    let cx = items[0].x || 0;
    const updates = items.map((item: Card) => {
      const u = { id: item.id, updates: { x: cx, y: baseY } };
      cx += getCardSize(item).w + GAP;
      return u;
    });
    batchUpdate(updates);
  };
  const handleArrangeVertical = () => {
    if (selectedIds.size < 2 || !group) return;
    const items = group.items.filter((i: Card) => selectedIds.has(i.id));
    items.sort((a: Card, b: Card) => (a.y || 0) - (b.y || 0));
    const GAP = 0;
    const baseX = Math.min(...items.map((i: Card) => i.x || 0));
    let cy = items[0].y || 0;
    const updates = items.map((item: Card) => {
      const u = { id: item.id, updates: { x: baseX, y: cy } };
      cy += getCardSize(item).h + GAP;
      return u;
    });
    batchUpdate(updates);
  };


  const handleGenerateDemo = () => {
    const center = getViewportCenterCanvasPoint();
    const startX = Math.round((center.x - 400) / 20) * 20;
    const startY = Math.round((center.y - 200) / 20) * 20;

    const demoItems = [
      { type: 'text', value: '这是一段普通的文本记录，\n可以调整大小，自动适应内容。', x: startX, y: startY, width: 280, height: undefined },
      { type: 'todo', value: '- [ ] 购买服务器\n- [x] 部署环境\n- [ ] 编写接口文档', x: startX + 300, y: startY, width: 280, height: undefined },
      { type: 'mindmap', value: '核心需求', x: startX + 600, y: startY, width: 160, height: undefined },
      { type: 'mindmap', value: '模块A', x: startX + 780, y: startY - 40, width: 160, height: undefined },
      { type: 'mindmap', value: '模块B', x: startX + 780, y: startY + 40, width: 160, height: undefined },
      { type: 'password', label: '数据库', value: 'root\n123456', x: startX, y: startY + 160, width: 280, height: undefined },
      { type: 'code', label: 'Python', value: 'def hello_world():\n    print("Hello, Canvas!")', x: startX + 300, y: startY + 160, width: 440, height: 160 },
      { type: 'image', value: 'https://images.unsplash.com/photo-1707343843437-caacff5cfa74', x: startX, y: startY + 340, width: 280, height: 200 },
    ];

    demoItems.forEach(item => {
      onAddItem({
        id: crypto.randomUUID(),
        isNew: false,
        ...item
      } as Card);
    });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setNewItemValue(ev.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col relative" style={{ backgroundColor: 'var(--color-background)' }}>
      <ImportModal
        isOpen={isImporting}
        onClose={() => setIsImporting(false)}
        onImport={handleSmartImport}
      />

      {/* Header */}
      <div className="p-6 pb-4 border-b flex items-center justify-between sticky top-0 backdrop-blur z-10 gap-4 select-none" style={{ borderColor: 'var(--color-border)', backgroundColor: 'color-mix(in srgb, var(--color-background) 95%, transparent)' }}>
        <div className="flex-1 overflow-hidden">
          <div className="flex items-center gap-2 text-xs text-th-muted uppercase tracking-widest mb-1">
            <span>配置列表</span>
            <span>/</span>
            <span className="text-primary truncate">{group.name}</span>
          </div>
          <h1 className="text-xl font-bold truncate" style={{ color: 'var(--color-text)' }}>{group.name}</h1>
        </div>

        {/* Alignment Toolbar - when multiple items selected in canvas */}
        {viewMode === 'canvas' && selectedIds.size >= 2 && (
          <div className="flex items-center gap-0.5 border rounded-xl p-1 shadow-lg animate-in fade-in slide-in-from-top-2 duration-200" style={{ backgroundColor: 'var(--color-toolbar-bg)', borderColor: 'var(--color-toolbar-border)' }}>
            <span className="text-[10px] text-th-muted px-1.5 font-medium select-none whitespace-nowrap">{selectedIds.size} 选中</span>
            <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
            <button onClick={handleAlignLeft} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="左对齐"><AlignStartVertical size={15} /></button>
            <button onClick={handleAlignRight} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="右对齐"><AlignEndVertical size={15} /></button>
            <button onClick={handleAlignTop} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="顶对齐"><AlignStartHorizontal size={15} /></button>
            <button onClick={handleAlignBottom} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="底对齐"><AlignEndHorizontal size={15} /></button>
            <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
            <button onClick={handleArrangeHorizontal} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="横排排列"><Columns3 size={15} /></button>
            <button onClick={handleArrangeVertical} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="竖排排列"><Rows3 size={15} /></button>

          </div>
        )}

        <div className="flex items-center gap-2 flex-shrink-0">
          {/* View Toggle */}
          <div className="border rounded-lg p-1 flex items-center hidden sm:flex" style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded transition-colors ${viewMode === 'list' ? 'bg-primary text-white shadow' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`}
              title="列表视图"
            >
              <List size={18} />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded transition-colors ${viewMode === 'grid' ? 'bg-primary text-white shadow' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`}
              title="网格视图"
            >
              <LayoutGrid size={18} />
            </button>
            <button
              onClick={() => setViewMode('canvas')}
              className={`p-1.5 rounded transition-colors ${viewMode === 'canvas' ? 'bg-primary text-white shadow' : 'text-th-secondary hover:text-th hover:bg-th-surface2'}`}
              title="画板视图"
            >
              <MousePointer2 size={18} />
            </button>
          </div>

          <button
            onClick={() => setSnapMode(prev => !prev)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium border transition-all ${snapMode ? 'bg-primary/10 text-primary border-primary/20 snap-active-shadow' : 'bg-th-surface text-th-secondary hover:bg-th-surface2 border-transparent'}`}
            title={snapMode ? '强迫症模式已开启 (强制网格对齐)' : '强迫症模式已关闭 (自由缩放排版)'}
          >
            <Magnet size={16} className={snapMode ? 'text-primary' : 'opacity-70'} />
            <span className="hidden sm:inline">强迫症模式</span>
          </button>

          <button
            onClick={() => setIsImporting(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium bg-th-surface hover:bg-th-surface2 text-primary border border-primary/20 transition-all"
            title="智能导入"
          >
            <Sparkles size={18} />
            <span className="hidden sm:inline">智能导入</span>
          </button>

          <button
            onClick={() => setIsAdding(!isAdding)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all ${isAdding
              ? 'bg-th-surface2 text-th hover:bg-th-surface border border-th'
              : 'bg-primary text-white hover:bg-blue-600 shadow-md'
              }`}
          >
            {isAdding ? '取消' : (
              <>
                <Plus size={18} />
                <span className="hidden sm:inline">新建</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Workspace Wrapper for Fixed UIs */}
      <div className="flex-1 relative flex flex-col overflow-hidden">
        {/* Left-side Milanote-style drag-to-create toolbar */}
        {viewMode === 'canvas' && (
          <>
            <div className="toolbar-container absolute left-6 top-1/2 -translate-y-1/2 z-50 flex flex-col items-center gap-1 border p-2 rounded-2xl shadow-xl select-none" style={{ backgroundColor: 'var(--color-toolbar-bg)', borderColor: 'var(--color-toolbar-border)' }}>
              {TOOL_ITEMS.map(({ type, icon: Icon, label, color }) => {
                const keepColor = type === 'todo' || type === 'link';
                return (
                  <div key={type} className="group relative"
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      e.preventDefault();
                      e.stopPropagation();
                      ghostDragTypeRef.current = type;
                      setGhostDrag({ type, x: e.clientX, y: e.clientY });
                    }}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-grab active:cursor-grabbing transition-colors duration-150 hover:bg-th-surface2 hover:shadow-sm ${keepColor ? '' : 'text-th hover:text-primary'}`}
                      style={keepColor ? { color } : undefined}
                    >
                      <Icon size={20} />
                    </div>
                    <div className="absolute left-[calc(100%+16px)] top-1/2 -translate-y-1/2 bg-th-surface border border-th text-th text-xs px-3 py-1.5 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-lg z-50">
                      {label}
                    </div>
                  </div>
                )
              })}
              <div className="w-6 h-px my-1.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
              <div className="group relative">
                <button
                  onClick={() => setIsImporting(true)}
                  className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors duration-150 text-primary hover:bg-th-surface2 hover:shadow-sm"
                  title="智能导入"
                >
                  <Sparkles size={18} />
                </button>
                <div className="absolute left-[calc(100%+16px)] top-1/2 -translate-y-1/2 bg-th-surface border border-th text-th text-xs px-3 py-1.5 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-lg z-50">
                  智能导入
                </div>
              </div>
              <div className="w-6 h-px my-1.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
              <div className="group relative">
                <button
                  onClick={handleGenerateDemo}
                  className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors duration-150 text-purple-500 hover:bg-th-surface2 hover:shadow-sm"
                  title="生成演示页面"
                >
                  <Palette size={18} />
                </button>
                <div className="absolute left-[calc(100%+16px)] top-1/2 -translate-y-1/2 bg-th-surface border border-th text-th text-xs px-3 py-1.5 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-lg z-50">
                  生成演示页面
                </div>
              </div>
            </div>

            {/* Ghost drag card overlay */}
            {ghostDrag && (
              <div className="fixed pointer-events-none z-[9999] -translate-x-1/2 -translate-y-1/2" style={{ left: ghostDrag.x, top: ghostDrag.y }}>
                <motion.div
                  id="ghost-drag-card"
                  initial={{ scale: canvasScale * 0.95, opacity: 0 }}
                  animate={{ scale: canvasScale, opacity: 0.95 }}
                  style={{ originX: 0.5, originY: 0.5 }}
                  transition={{ duration: 0.15 }}
                >
                  <ItemCard
                    item={{ 
                      id: 'ghost', 
                      type: ghostDrag.type || 'todo', 
                      label: ghostDrag.type === 'mindmap' ? '中心主题' : '', 
                      value: '', 
                      x: 0, 
                      y: 0, 
                      isNew: true,
                      width: getDefaultCardSize(ghostDrag.type || 'todo').w,
                      height: getDefaultCardSize(ghostDrag.type || 'todo').h
                    }}
                    onCopy={() => { }}
                    onDelete={() => { }}
                    onUpdate={() => { }}
                    isGridView={false}
                    isCanvasView={true}
                  />
                </motion.div>
              </div>
            )}

            {/* Zoom Controls */}
            <div className="absolute right-6 top-6 z-50 flex items-center gap-1 border p-1.5 rounded-xl select-none" style={{ backgroundColor: 'var(--color-toolbar-bg)', borderColor: 'var(--color-toolbar-border)', boxShadow: 'var(--shadow-card)' }}>
              <button
                onClick={() => handleZoomCenter(Math.max(MIN_SCALE, canvasScale - 0.1))}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors text-lg"
                title="缩小"
              >−</button>
              <div
                className="w-14 text-center text-[13px] font-medium text-th-secondary hover:bg-th-surface2 py-1 rounded-lg cursor-pointer hover:text-th transition-colors"
                onClick={() => handleZoomCenter(1)}
                title="恢复100%"
              >
                {Math.round(canvasScale * 100)}%
              </div>
              <button
                onClick={() => handleZoomCenter(Math.min(MAX_SCALE, canvasScale + 0.1))}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors text-lg"
                title="放大"
              >+</button>
              <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
              <button
                onClick={() => { handleZoomCenter(1); requestAnimationFrame(() => scrollToCenter()); }}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors"
                title="回到中心"
              ><Crosshair size={16} /></button>
              <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
              <button
                onClick={() => setAutoLayout(prev => !prev)}
                className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors ${autoLayout ? 'bg-teal-500/10 text-teal-500 ring-1 ring-teal-500/30' : 'text-th-secondary hover:bg-th-surface2 hover:text-th'}`}
                title={autoLayout ? '关闭智能排版' : '开启智能排版'}
              ><Network size={16} /></button>
            </div>
          </>
        )}



        {/* Content Area */}
        <div
          className={`flex-1 relative ${viewMode === 'canvas' ? 'overflow-hidden custom-scrollbar-mac' : 'overflow-y-auto p-6 custom-scrollbar-mac'}`}
          ref={outerScrollRef}
          data-viewport-panning={isViewportPanning ? 'true' : 'false'}
          onPointerDown={(e) => {
            if (viewMode !== 'canvas' && e.target === e.currentTarget) {
              setIsAdding(false);
            }
          }}
        >

          {/* Add Form (Static otherwise) */}
          {isAdding && viewMode !== 'canvas' && (
            <div className="mb-6">
              <form onSubmit={handleAddItem} className="bg-th-surface border border-primary border-dashed rounded-lg p-4 animate-in slide-in-from-top-4 fade-in duration-300">
                <div className="flex flex-col md:flex-row items-start md:items-center gap-4 mb-3">
                  <div className="flex-1 w-full">
                    <label className="block text-xs text-th-muted mb-1">名称 (可选)</label>
                    <input
                      autoFocus
                      className="w-full bg-th-background border border-th rounded px-3 py-2 text-sm focus:border-primary focus:outline-none text-th"
                      placeholder="例如：DATABASE_URL"
                      value={newItemLabel}
                      onChange={e => setNewItemLabel(e.target.value)}
                    />
                  </div>
                </div>

                <div className="mb-3">
                  <label className="block text-xs text-th-muted mb-1">类型</label>
                  <div className="flex flex-wrap bg-th-background border border-th rounded p-1 gap-1">
                    {(['todo', 'text', 'password', 'code', 'image', 'mindmap'] as ItemType[]).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => { setNewItemType(t); setNewItemValue(''); }}
                        className={`flex-1 min-w-[60px] text-xs py-1.5 rounded capitalize ${newItemType === t ? 'bg-th-surface2 text-th shadow-sm' : 'text-th-secondary hover:text-th'}`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mb-4">
                  <label className="block text-xs text-th-muted mb-1">内容</label>
                  {newItemType === 'image' ? (
                    <div className="flex flex-col gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        className="text-sm text-th-secondary file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-primary/20 file:text-primary hover:file:bg-primary/30"
                      />
                      <div className="text-xs text-th-muted text-center my-1">或</div>
                      <input
                        type="url"
                        className="w-full bg-th-background border border-th rounded px-3 py-2 text-sm focus:border-primary focus:outline-none text-th"
                        placeholder="输入图片 URL"
                        value={newItemValue}
                        onChange={e => setNewItemValue(e.target.value)}
                      />
                      {newItemValue && <img src={newItemValue} alt="Preview" className="h-24 object-contain mt-2 rounded bg-black/5" />}
                    </div>
                  ) : newItemType === 'mindmap' ? (
                    <textarea
                      className="w-full bg-th-background border border-th rounded px-3 py-2 text-sm font-mono h-20 focus:border-primary focus:outline-none resize-none text-th"
                      placeholder="输入节点内容（可选）"
                      value={newItemValue}
                      onChange={e => setNewItemValue(e.target.value)}
                    />
                  ) : (
                    <textarea
                      required
                      className="w-full bg-th-background border border-th rounded px-3 py-2 text-sm font-mono h-20 focus:border-primary focus:outline-none resize-none text-th"
                      placeholder={newItemType === 'todo' ? "在此输入代办内容..." : "在此输入密钥值或代码片段..."}
                      value={newItemValue}
                      onChange={e => setNewItemValue(e.target.value)}
                    />
                  )}
                </div>

                <div className="flex justify-end">
                  <button type="submit" className="bg-primary hover:bg-blue-600 text-white px-4 py-1.5 rounded text-sm font-medium transition-colors shadow-md" disabled={!newItemValue && !['image', 'mindmap'].includes(newItemType)}>
                    添加
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Canvas View */}
          {viewMode === 'canvas' ? (
            <motion.div
              className="absolute left-0 top-0 w-full h-full pointer-events-none"
              style={{
                backgroundColor: 'var(--color-canvas-bg)',
                backgroundImage: bgImageStr,
                backgroundSize: bgSizeStr,
                backgroundPosition: bgPosStr,
                zIndex: 0
              }}
            />
          ) : null}

          {viewMode === 'canvas' ? (
            <motion.div
              className="absolute left-0 top-0"
              style={{
                x: cameraX,
                y: cameraY,
                scale: canvasScaleMV,
                transformOrigin: '0 0',
                willChange: 'transform',
                width: CANVAS_SIZE,
                height: CANVAS_SIZE,
                zIndex: 1
              }}
            >
              <motion.div
                id="canvas-bg"
                className="absolute left-0 top-0 origin-top-left flex-none"
                style={{
                  width: CANVAS_SIZE,
                  height: CANVAS_SIZE,
                  willChange: 'transform'
                }}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
              >
                {/* SVG Connection Lines */}
                <ConnectionLines items={group.items} />


                <div
                    ref={selectionBoxElRef}
                    style={{
                      display: 'none',
                      position: 'absolute',
                      backgroundColor: 'var(--color-selection-bg)',
                      border: '2px dashed var(--color-selection-border)',
                      zIndex: 40,
                      pointerEvents: 'none'
                    }}
                />

                <div ref={guideVElRef} style={{ display: 'none', position: 'absolute', top: 0, width: 1, height: '4000px', backgroundColor: '#3b82f6', zIndex: 50, pointerEvents: 'none' }} />
                <div ref={guideHElRef} style={{ display: 'none', position: 'absolute', left: 0, width: '4000px', height: 1, backgroundColor: '#3b82f6', zIndex: 50, pointerEvents: 'none' }} />

                {group.items.map(item => {
                  const isSelected = selectedIds.has(item.id);

                  return (
                    <DraggableItem
                      key={item.id}
                      item={item}
                      isSelected={isSelected}
                      onSelect={(id: string, shiftKey: boolean) => {
                        if (shiftKey) {
                          setSelectedIds(prev => {
                            const next = new Set(prev);
                            if (next.has(id)) next.delete(id);
                            else next.add(id);
                            return next;
                          });
                        } else {
                          setSelectedIds(new Set([id]));
                        }
                      }}
                      onUpdate={(updates: Partial<Card>) => onUpdateItem(item.id, updates)}
                      onAddChild={() => {
                        const newId = crypto.randomUUID();
                        const rootId = findRootId(item.id, group.items);
                        const newNode: Card = {
                          id: newId,
                          label: "",
                          value: "新节点",
                          type: item.type === 'mindmap' ? 'mindmap' : 'todo',
                          parentId: item.id,
                          x: (item.x || 0) + 250,
                          y: 999999, // 由树状布局重新计算，这里只需要排序在最后
                          isNew: true
                        };

                        if (item.type === 'mindmap' && autoLayout) {
                          layoutMindmapTree(rootId, group.items, newNode);
                        } else {
                          const existingChildren = group.items.filter(i => i.parentId === item.id);
                          newNode.y = (item.y || 0) + existingChildren.length * 60;
                          onAddItem(newNode);
                        }

                        setSelectedIds(new Set([newId]));
                      }}
                      onAddSibling={() => {
                        const newId = crypto.randomUUID();
                        const rootId = item.parentId ? findRootId(item.parentId, group.items) : item.id;
                        const newNode: Card = {
                          id: newId,
                          label: "",
                          value: "新节点",
                          type: item.type === 'mindmap' ? 'mindmap' : 'todo',
                          parentId: item.parentId,
                          x: item.x || 0,
                          y: (item.y || 0) + 1, // 会由树状布局重新计算，这里是为了处于父节点的当前兄弟顺序下方
                          isNew: true
                        };

                        if (item.type === 'mindmap' && autoLayout) {
                          layoutMindmapTree(rootId, group.items, newNode);
                        } else {
                          const siblings = group.items.filter(i => i.parentId === item.parentId);
                          newNode.y = (item.y || 0) + 60 + siblings.length * 60;
                          onAddItem(newNode);
                        }

                        setSelectedIds(new Set([newId]));
                      }}
                      group={group}
                      hasMultipleSelection={selectedIds.size > 1}
                      onDragStart={() => {
                        const origins: Record<string, { x: number, y: number }> = {};
                        selectedIds.forEach(sid => {
                          const it = group.items.find(i => i.id === sid);
                          if (it) origins[sid] = { x: it.x || 0, y: it.y || 0 };
                        });
                        draggedOriginsRef.current = origins;
                      }}
                      handleCopy={handleCopy}
                      onDeleteItem={onDeleteItem}
                      onUpdateMultiple={handleUpdateMultipleItems}
                      allItems={group.items}
                      onSetGuides={setGuidesManually}
                      canvasScale={canvasScale}
                      snapMode={snapMode}
                    />
                  );
                })}
              </motion.div>
            </motion.div>
          ) : (
            /* List / Grid View */
            <div className={viewMode === 'grid' ? "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" : "space-y-2"}>
              {group.items.length === 0 && !isAdding && (
                <div className={`flex flex-col items-center justify-center py-12 text-gray-500 border-2 border-dashed border-border rounded-xl ${viewMode === 'grid' ? 'col-span-full' : ''}`}>
                  <Key size={32} className="mb-3 opacity-20" />
                  <p>此分组暂无内容。</p>
                </div>
              )}

              {group.items.map(item => (
                <ItemCard
                  key={item.id}
                  item={item}
                  onCopy={handleCopy}
                  onDelete={() => onDeleteItem(item.id)}
                  onUpdate={(updates) => onUpdateItem(item.id, updates)}
                  isGridView={viewMode === 'grid'}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
