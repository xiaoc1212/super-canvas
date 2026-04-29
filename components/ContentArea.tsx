import { ItemCard, DraggableItem } from './ItemCard';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { ProjectGroup, SecretItem as Card, ItemType, normalizeSecretItem } from '../types';
import { Copy, Eye, EyeOff, Plus, Trash2, Check, Terminal, Key, Type, Save, LayoutGrid, List, X, ArrowRight, Image as ImageIcon, StickyNote, MousePointer2, Network, Palette, GripVertical, GripHorizontal, Link2, ExternalLink, Crosshair, Maximize, Magnet, AlignStartVertical, AlignEndVertical, AlignStartHorizontal, AlignEndHorizontal, Columns3, Rows3, ListTodo, Calendar, Circle, CheckCircle2, Send, MessageSquare, Sparkles, Settings2, Loader2, Inbox, PanelLeft, PanelRight, PanelBottom } from 'lucide-react';
import { motion, useMotionValue, useTransform, useMotionTemplate, AnimatePresence } from 'motion/react';
import TextareaAutosize from 'react-textarea-autosize';
import { executeAction, BoardActionContext } from '../store/boardActions';
import { SuperTodoBoard } from './SuperTodoBoard';
import { AISettingsPanel } from './AISettingsPanel';
import { processAICommand, testConnection } from '../store/aiService';
import type { AIAttachment, ChatHistoryEntry } from '../store/aiService';
import { AI_CONFIG_UPDATED_EVENT, hasAIConnectionConfig, loadAIConfig, saveAIConfig, type AIConfigSaveReason } from '../store/aiConfig';
import { playThock } from '../utils/audio';
import {
  CARD_FRAME_MARGIN_TOTAL,
  GRID_STEP,
  MINDMAP_NODE_COLLISION_X,
  MINDMAP_NODE_GAP_Y,
  MINDMAP_NODE_SIZE,
  MINDMAP_NODE_SPACING_X,
  getDefaultCardSize,
  getMindmapNodeSize,
  snapToGrid,
} from '../boardLayout';

// ---- Canvas constants ----
const CANVAS_SIZE = 6400;
const MIN_SCALE = 0.15;
const MAX_SCALE = 3.0;
// Visual soft limits (user-facing), actual clamp is at MIN/MAX_SCALE
const SOFT_MIN_SCALE = 0.2;
const SOFT_MAX_SCALE = 2.5;

// tldraw-style discrete zoom steps for button controls
const ZOOM_STEPS = [0.15, 0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

function getNextZoomStep(current: number): number {
  for (const step of ZOOM_STEPS) {
    if (step > current + 0.005) return step;
  }
  return ZOOM_STEPS[ZOOM_STEPS.length - 1];
}

function getPrevZoomStep(current: number): number {
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
    if (ZOOM_STEPS[i] < current - 0.005) return ZOOM_STEPS[i];
  }
  return ZOOM_STEPS[0];
}

/**
 * Soft-clamp with exponential damping (inspired by tldraw / Figma).
 * Between SOFT and HARD limits the zoom decelerates exponentially,
 * giving a "rubber-band" feel instead of a hard stop.
 */
function dampedZoom(rawScale: number): number {
  if (rawScale >= SOFT_MIN_SCALE && rawScale <= SOFT_MAX_SCALE) return rawScale;

  if (rawScale < SOFT_MIN_SCALE) {
    // How far past the soft limit (0..1 range)
    const overshoot = (SOFT_MIN_SCALE - rawScale) / (SOFT_MIN_SCALE - MIN_SCALE);
    // Exponential damping: the further past, the harder it pushes back
    const damped = SOFT_MIN_SCALE - (SOFT_MIN_SCALE - MIN_SCALE) * (1 - Math.exp(-2 * Math.max(0, overshoot)));
    return Math.max(MIN_SCALE, damped);
  }

  // rawScale > SOFT_MAX_SCALE
  const overshoot = (rawScale - SOFT_MAX_SCALE) / (MAX_SCALE - SOFT_MAX_SCALE);
  const damped = SOFT_MAX_SCALE + (MAX_SCALE - SOFT_MAX_SCALE) * (1 - Math.exp(-2 * Math.max(0, overshoot)));
  return Math.min(MAX_SCALE, damped);
}

/**
 * Pan clamping — "visible margin" approach (Figma / tldraw style).
 *
 * Instead of strict containment, we only require that at least
 * MIN_VISIBLE_EDGE pixels of the canvas remain visible in the viewport
 * on each axis. This gives the user full freedom to pan without the
 * "stuck" feeling that strict containment causes at low zoom levels.
 *
 * At any zoom level the user can freely drag in all directions — the
 * canvas only stops when it would be scrolled entirely out of sight.
 */
function clampPan(px: number, py: number, scale: number, vw: number, vh: number) {
  const cw = CANVAS_SIZE * scale;
  const ch = CANVAS_SIZE * scale;

  // At least this many screen-px of canvas must stay visible on each edge.
  // Using a percentage of the viewport ensures it scales naturally.
  const MIN_VISIBLE_EDGE = 200;

  // Horizontal: canvas left edge can go as far right as (vw - MIN_VISIBLE_EDGE)
  //             canvas right edge can go as far left as MIN_VISIBLE_EDGE
  //   → px ranges from (MIN_VISIBLE_EDGE - cw)  to  (vw - MIN_VISIBLE_EDGE)
  const xMin = MIN_VISIBLE_EDGE - cw;
  const xMax = vw - MIN_VISIBLE_EDGE;
  const x = Math.max(xMin, Math.min(xMax, px));

  // Vertical: same logic
  const yMin = MIN_VISIBLE_EDGE - ch;
  const yMax = vh - MIN_VISIBLE_EDGE;
  const y = Math.max(yMin, Math.min(yMax, py));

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
  { type: 'text', icon: StickyNote, label: 'Markdown', color: '#3b82f6' },
  { type: 'password', icon: Key, label: '密码', color: '#ef4444' },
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

type ChatDock = 'left' | 'right' | 'bottom';

// --- Smart Import Logic ---
interface ParsedItem {
  label: string;
  value: string;
  type: ItemType;
}

type ClipboardCardDraft = {
  cardType: Extract<ItemType, 'text' | 'image' | 'link'>;
  content: string;
  title?: string;
};

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/g;
const URL_ONLY_REGEX = /^https?:\/\/[^\s<>"{}|\\^`\[\]]+$/i;
const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|svg|bmp|ico)(\?.*)?$/i;

function inferStructuredItemType(label: string, value: string): ItemType {
  const lowerLabel = label.toLowerCase();
  const trimmedValue = value.trim();

  if (
    lowerLabel.includes('key') ||
    lowerLabel.includes('secret') ||
    lowerLabel.includes('password') ||
    lowerLabel.includes('token') ||
    lowerLabel.includes('auth')
  ) {
    return 'password';
  }

  if (URL_ONLY_REGEX.test(trimmedValue)) {
    return IMAGE_EXT_REGEX.test(trimmedValue) ? 'image' : 'link';
  }

  return 'text';
}

function normalizePastedText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractCardsFromPlainText(text: string): ClipboardCardDraft[] {
  const trimmedText = normalizePastedText(text);
  if (!trimmedText) return [];

  if (URL_ONLY_REGEX.test(trimmedText)) {
    return [{
      cardType: IMAGE_EXT_REGEX.test(trimmedText) ? 'image' : 'link',
      content: trimmedText,
    }];
  }

  const urls = trimmedText.match(URL_REGEX) || [];
  if (urls.length === 0) {
    return [{ cardType: 'text', content: trimmedText }];
  }

  const drafts: ClipboardCardDraft[] = [];
  const seenUrls = new Set<string>();
  let cleanText = trimmedText;

  urls.forEach(url => {
    if (!seenUrls.has(url)) {
      drafts.push({
        cardType: IMAGE_EXT_REGEX.test(url) ? 'image' : 'link',
        content: url,
      });
      seenUrls.add(url);
    }
    cleanText = cleanText.replace(url, ' ');
  });

  const normalizedText = normalizePastedText(cleanText.replace(/[ \t]{2,}/g, ' '));
  if (normalizedText) {
    drafts.push({ cardType: 'text', content: normalizedText });
  }

  return drafts;
}

function extractImageCardsFromHtml(html: string): ClipboardCardDraft[] {
  if (!html.trim()) return [];

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const seen = new Set<string>();
  const drafts: ClipboardCardDraft[] = [];

  doc.querySelectorAll('img').forEach(img => {
    const src = img.getAttribute('src')?.trim();
    if (!src || seen.has(src)) return;
    drafts.push({ cardType: 'image', content: src, title: img.getAttribute('alt')?.trim() || undefined });
    seen.add(src);
  });

  return drafts;
}

function dedupeClipboardDrafts(drafts: ClipboardCardDraft[]): ClipboardCardDraft[] {
  const seen = new Set<string>();
  return drafts.filter(draft => {
    const key = `${draft.cardType}:${draft.content}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * 检测文本是否包含 Markdown 格式特征。
 * 当匹配到 ≥2 种不同的 Markdown 语法时返回 true。
 */
function looksLikeMarkdown(text: string): boolean {
  const patterns: RegExp[] = [
    /^#{1,6}\s/m,             // 标题
    /```[\s\S]*?```/,         // 围栏代码块
    /^\s*[-*+]\s/m,           // 无序列表
    /^\s*\d+\.\s/m,           // 有序列表
    /\*\*[^*]+\*\*/,          // 粗体
    /`[^`]+`/,                // 行内代码
    /^\s*>/m,                 // 引用块
    /^---$/m,                 // 分隔线
    /!\[.*\]\(.*\)/,          // 图片语法
    /\[.+\]\(.+\)/,           // 链接语法
  ];
  let matches = 0;
  for (const p of patterns) {
    if (p.test(text)) matches++;
  }
  return matches >= 2;
}

/**
 * 将 HTML 转换为 Markdown。
 * 处理从 ChatGPT / Claude 等对话界面复制时剪贴板中的 text/html 内容。
 */
function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const children = Array.from(el.childNodes).map(walk).join('');

    switch (tag) {
      case 'h1': return `# ${children.trim()}\n\n`;
      case 'h2': return `## ${children.trim()}\n\n`;
      case 'h3': return `### ${children.trim()}\n\n`;
      case 'h4': return `#### ${children.trim()}\n\n`;
      case 'h5': return `##### ${children.trim()}\n\n`;
      case 'h6': return `###### ${children.trim()}\n\n`;
      case 'p': return `${children.trim()}\n\n`;
      case 'br': return '\n';
      case 'strong': case 'b': return `**${children}**`;
      case 'em': case 'i': return `*${children}*`;
      case 'code': {
        // 如果在 <pre> 内部，由 pre 处理
        if (el.parentElement?.tagName.toLowerCase() === 'pre') return children;
        return `\`${children}\``;
      }
      case 'pre': {
        const codeEl = el.querySelector('code');
        const lang = codeEl?.className?.match(/language-(\w+)/)?.[1] || '';
        const code = codeEl ? (codeEl.textContent || '') : children;
        return `\`\`\`${lang}\n${code.trimEnd()}\n\`\`\`\n\n`;
      }
      case 'a': {
        const href = el.getAttribute('href') || '';
        if (!href || href === children.trim()) return children;
        return `[${children}](${href})`;
      }
      case 'ul': case 'ol': return `${children}\n`;
      case 'li': {
        const parent = el.parentElement?.tagName.toLowerCase();
        const prefix = parent === 'ol'
          ? `${Array.from(el.parentElement!.children).indexOf(el) + 1}. `
          : '- ';
        return `${prefix}${children.trim()}\n`;
      }
      case 'blockquote': {
        return children.trim().split('\n').map(l => `> ${l}`).join('\n') + '\n\n';
      }
      case 'hr': return '---\n\n';
      case 'div': return children.endsWith('\n') ? children : `${children}\n`;
      case 'span': return children;
      case 'img': {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || '';
        return src ? `![${alt}](${src})` : '';
      }
      default: return children;
    }
  }

  const result = walk(doc.body);
  return result.replace(/\n{3,}/g, '\n\n').trim();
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
            type: inferStructuredItemType(key, String(val)),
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
        results.push({ label, value, type: inferStructuredItemType(label, value) });
        seen.add(label);
      }
    }
  }

  return results;
};

// --- Sub Components ---

// Smart Chat Input — AI 对话框将在底部渲染

function getCanvasFootprint(item: Card): { w: number; h: number } {
  if (item.type === 'mindmap') {
    return getMindmapNodeSize(item);
  }

  const dim = getDefaultCardSize(item.type);
  return {
    w: item.width || dim.w,
    h: item.height || dim.h,
  };
}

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

      const { w: parentW, h: parentH } = getCanvasFootprint(parentNode);
      const { h: childH } = getCanvasFootprint(childNode);

      const startX = pPos.x + parentW;
      const startY = pPos.y + parentH / 2;
      const endX = cPos.x;
      const endY = cPos.y + childH / 2;

      const dx = Math.max(1, endX - startX);
      const dy = endY - startY;
      const absDy = Math.abs(dy);
      const dirY = dy > 0 ? 1 : -1;
      const spineX = startX + Math.min(24, dx * 0.5);
      const r = Math.min(16, absDy / 2, spineX - startX);

      let d = '';
      if (absDy < 4) {
        d = `M ${startX} ${startY} L ${endX} ${endY}`;
      } else {
        d = `M ${startX} ${startY} Q ${spineX} ${startY}, ${spineX} ${startY + dirY * r} L ${spineX} ${endY - dirY * r} Q ${spineX} ${endY}, ${spineX + r} ${endY} L ${endX} ${endY}`;
      }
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

        const { w: parentW, h: parentH } = getCanvasFootprint(parent);
        const { h: childH } = getCanvasFootprint(child);

        const startX = pPos.x + parentW;
        const startY = pPos.y + parentH / 2;
        const endX = cPos.x;
        const endY = cPos.y + childH / 2;

        const dx = Math.max(1, endX - startX);
        const dy = endY - startY;
        const absDy = Math.abs(dy);
        const dirY = dy > 0 ? 1 : -1;
        const spineX = startX + Math.min(24, dx * 0.5);
        const r = Math.min(16, absDy / 2, spineX - startX);

        let d = '';
        if (absDy < 4) {
          d = `M ${startX} ${startY} L ${endX} ${endY}`;
        } else {
          d = `M ${startX} ${startY} Q ${spineX} ${startY}, ${spineX} ${startY + dirY * r} L ${spineX} ${endY - dirY * r} Q ${spineX} ${endY}, ${spineX + r} ${endY} L ${endX} ${endY}`;
        }

        return (
          <path
            key={`link-${parent.id}-${child.id}`}
            data-canvas-link="true"
            ref={el => { pathsRef.current[`${parent.id}-${child.id}`] = el; }}
            d={d}
            fill="none"
            stroke="var(--color-text-muted)"
            strokeWidth="2.5"
            style={{ filter: 'drop-shadow(0px 1px 1px var(--color-shadow-hover))' }}
          />
        );
      })}
    </svg>
  );
};

export const ContentArea: React.FC<ContentAreaProps> = ({
  group,
  onAddItem,
  onAddItems,
  onDeleteItem,
  onUpdateItem,
  onUpdateItems
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'grid' | 'canvas'>('canvas');
  const [snapMode, setSnapMode] = useState(true);
  const [autoLayout, setAutoLayout] = useState(true);

  // ── 碰撞高亮线状态 ──
  const [snapGuides, setSnapGuides] = useState<{ x1: number; y1: number; x2: number; y2: number }[]>([]);
  useEffect(() => {
    const handler = (e: Event) => {
      setSnapGuides((e as CustomEvent).detail || []);
    };
    window.addEventListener('snap-guides', handler);
    return () => window.removeEventListener('snap-guides', handler);
  }, []);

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

    const X_SPACING = MINDMAP_NODE_SPACING_X;
    const NODE_HEIGHT = MINDMAP_NODE_SIZE.h;
    const Y_GAP = MINDMAP_NODE_GAP_Y;
    const X_COLLISION_THRESHOLD = MINDMAP_NODE_COLLISION_X; // X轴多近算作“撞车”需避让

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
      const newY = snapMode ? snapToGrid(rootY + layoutInfo.relY) : rootY + layoutInfo.relY;
      const newX = snapMode ? snapToGrid(layoutInfo.x) : layoutInfo.x;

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
  }, [onAddItem, onAddItems, onUpdateItem, onUpdateItems, snapMode]);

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
  const [isTodoMatrixOpen, setIsTodoMatrixOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatDock, setChatDock] = useState<ChatDock>(() => {
    if (typeof window === 'undefined') return 'right';
    const saved = window.localStorage.getItem('supercanvas_chat_dock');
    return saved === 'left' || saved === 'bottom' || saved === 'right' ? saved : 'right';
  });
  const [chatPaneSize, setChatPaneSize] = useState(() => {
    if (typeof window === 'undefined') return { width: 360, height: 280 };
    try {
      const saved = JSON.parse(window.localStorage.getItem('supercanvas_chat_size') || '{}');
      return {
        width: typeof saved.width === 'number' ? saved.width : 360,
        height: typeof saved.height === 'number' ? saved.height : 280,
      };
    } catch {
      return { width: 360, height: 280 };
    }
  });
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'system', text: string }[]>([]);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [cachedModels, setCachedModels] = useState<string[]>([]);
  const modelsFetched = useRef(false);
  const [aiConfigVersion, setAiConfigVersion] = useState(0);

  useEffect(() => {
    localStorage.setItem('supercanvas_chat_dock', chatDock);
  }, [chatDock]);

  useEffect(() => {
    localStorage.setItem('supercanvas_chat_size', JSON.stringify(chatPaneSize));
  }, [chatPaneSize]);

  const setChatDockAndFocus = useCallback((dock: ChatDock) => {
    setChatDock(dock);
    setTimeout(() => chatInputRef.current?.focus(), 80);
  }, []);

  const handleChatPaneDrag = useCallback((e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, select, input, textarea')) return;
    e.preventDefault();
    const workspace = outerScrollRef.current?.parentElement;
    document.body.style.cursor = 'grabbing';

    const updateDock = (clientX: number, clientY: number) => {
      const rect = workspace?.getBoundingClientRect();
      if (!rect) return;
      const relX = (clientX - rect.left) / rect.width;
      const relY = (clientY - rect.top) / rect.height;
      if (relY > 0.68) setChatDock('bottom');
      else if (relX < 0.38) setChatDock('left');
      else setChatDock('right');
    };

    const onMove = (ev: PointerEvent) => {
      updateDock(ev.clientX, ev.clientY);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      updateDock(ev.clientX, ev.clientY);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, []);

  const handleChatPaneResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const start = chatPaneSize;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = chatDock === 'bottom' ? 'row-resize' : 'col-resize';

    const onMove = (ev: PointerEvent) => {
      if (chatDock === 'bottom') {
        const nextHeight = Math.max(180, Math.min(520, start.height - (ev.clientY - startY)));
        setChatPaneSize(prev => ({ ...prev, height: nextHeight }));
      } else if (chatDock === 'left') {
        const nextWidth = Math.max(260, Math.min(560, start.width + (ev.clientX - startX)));
        setChatPaneSize(prev => ({ ...prev, width: nextWidth }));
      } else {
        const nextWidth = Math.max(260, Math.min(560, start.width - (ev.clientX - startX)));
        setChatPaneSize(prev => ({ ...prev, width: nextWidth }));
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }, [chatDock, chatPaneSize]);

  useEffect(() => {
    const handleAIConfigUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ reason?: AIConfigSaveReason }>;
      if (customEvent.detail?.reason === 'auto-model-selection') return;
      modelsFetched.current = false;
      setCachedModels([]);
      setAiConfigVersion(version => version + 1);
    };

    window.addEventListener(AI_CONFIG_UPDATED_EVENT, handleAIConfigUpdated);
    return () => window.removeEventListener(AI_CONFIG_UPDATED_EVENT, handleAIConfigUpdated);
  }, []);

  // 自动获取模型列表（首次打开聊天时触发）
  useEffect(() => {
    if (!isChatOpen || modelsFetched.current) return;
    const cfg = loadAIConfig();
    if (!hasAIConnectionConfig(cfg)) {
      modelsFetched.current = false;
      setCachedModels([]);
      return;
    }
    modelsFetched.current = true;
    let cancelled = false;

    testConnection().then(result => {
      if (cancelled) return;
      if (result.ok && result.models && result.models.length > 0) {
        const ids = result.models.map(m => m.id);
        setCachedModels(ids);
        // 如果当前没有选模型，自动选第一个
        if (!cfg.model) {
          saveAIConfig({ ...cfg, model: ids[0] }, { reason: 'auto-model-selection' });
        }
      } else {
        modelsFetched.current = false;
      }
    }).catch(() => {
      if (!cancelled) {
        modelsFetched.current = false;
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isChatOpen, aiConfigVersion]);
  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemValue, setNewItemValue] = useState('');
  const [newItemType, setNewItemType] = useState<ItemType>('text');

  const outerScrollRef = useRef<HTMLDivElement>(null);
  const [canvasScale, setCanvasScale] = useState(1);
  const canvasScaleRef = useRef(1); // Store latest scale to avoid stale closure in native event listeners
  const canvasScaleMV = useMotionValue(1); // Motion value for flicker-free canvas transform
  const cameraX = useMotionValue(0);
  const cameraY = useMotionValue(0);
  const bgPosStr = useMotionTemplate`${cameraX}px ${cameraY}px`;

  // === 点阵网格 (基于 tldraw DefaultGrid.tsx 源码的做法) ===
  // tldraw 使用多层 SVG pattern，每层有 {min, mid, step} 配置:
  //   - step: 网格间距的倍数
  //   - min/mid: 控制 opacity 过渡的缩放范围
  //   - 当 zoom < mid 时, opacity = modulate(zoom, [min, mid], [0, 1])
  //   - 当 zoom >= mid 时, opacity = 1
  // 我们用 CSS radial-gradient 复现同样的逻辑。
  // 参考: https://github.com/tldraw/tldraw/blob/main/packages/editor/src/lib/components/default-components/DefaultGrid.tsx
  const GRID_BASE = GRID_STEP; // 基础世界坐标间距 (20px)
  const GRID_STEPS = [
    { min: -1,   mid: 0.15,  step: 4  },  // 最粗层: 80px 间距
    { min: 0.05, mid: 0.375, step: 2  },  // 中层: 40px 间距
    { min: 0.15, mid: 1,     step: 1  },  // 基础层: 20px 间距
  ];

  // modulate: tldraw 的线性范围映射函数
  // modulate(value, [fromMin, fromMax], [toMin, toMax])
  const modulate = (value: number, rangeA: [number, number], rangeB: [number, number]) => {
    const [fromMin, fromMax] = rangeA;
    const [toMin, toMax] = rangeB;
    const result = toMin + ((value - fromMin) / (fromMax - fromMin)) * (toMax - toMin);
    return Math.min(Math.max(result, Math.min(toMin, toMax)), Math.max(toMin, toMax));
  };

  const gridBgComputed = useTransform(canvasScaleMV, (zoom) => {
    const gradients: string[] = [];
    const sizes: string[] = [];

    for (const { min, mid, step } of GRID_STEPS) {
      const screenStep = step * GRID_BASE * zoom;

      // 太小了看不见，跳过
      if (screenStep < 2.5) continue;

      // 计算 opacity: 和 tldraw 一样的逻辑
      const opacity = zoom < mid ? modulate(zoom, [min, mid], [0, 1]) : 1;
      if (opacity <= 0) continue;

      const alphaPercent = Math.round(opacity * 100);
      const dotColor = alphaPercent >= 100
        ? 'var(--color-canvas-dot)'
        : `color-mix(in srgb, var(--color-canvas-dot) ${alphaPercent}%, transparent)`;

      // 硬边缘 1px 直径圆点 (和 tldraw 的 r=1 circle 一致)
      gradients.push(`radial-gradient(circle, ${dotColor} 0.5px, transparent 0.5px)`);
      sizes.push(`${screenStep}px ${screenStep}px`);
    }

    if (gradients.length === 0) {
      return 'none|||auto';
    }

    return `${gradients.join(', ')}|||${sizes.join(', ')}`;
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
    // Apply soft damping near boundaries — no more hard clamp jumps
    const newScale = dampedZoom(nextScale);
    const metrics = getViewportMetrics();
    if (!metrics) {
      canvasScaleRef.current = newScale;
      canvasScaleMV.set(newScale);
      if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
      zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(newScale), 250);
      return;
    }

    const oldScale = canvasScaleRef.current;
    // Skip update if scale didn't change (e.g. at hard boundary)
    if (Math.abs(newScale - oldScale) < 1e-6) return;

    const focusX = (clientX - metrics.rect.left - cameraXRef.current) / oldScale;
    const focusY = (clientY - metrics.rect.top - cameraYRef.current) / oldScale;
    const nextX = clientX - metrics.rect.left - focusX * newScale;
    const nextY = clientY - metrics.rect.top - focusY * newScale;

    canvasScaleRef.current = newScale;
    canvasScaleMV.set(newScale);

    // Debounce React state update (tldraw "efficient zoom" pattern):
    // MotionValue drives the visual transform instantly, but React state
    // only updates after 250ms of inactivity — avoids re-rendering the
    // entire component tree during every frame of a zoom gesture.
    if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
    zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(newScale), 250);

    // Bypass clampPan during zoom — let the focal-point math position
    // the canvas freely (industry standard: Figma / Miro behaviour).
    // Clamping is only applied during manual pan-drag.
    setCameraPosition(nextX, nextY);
  }, [getViewportMetrics, setCameraPosition, canvasScaleMV]);

  const handleZoomCenter = useCallback((newScale: number) => {
    const metrics = getViewportMetrics();
    if (!metrics) {
      const clampedScale = dampedZoom(newScale);
      canvasScaleRef.current = clampedScale;
      canvasScaleMV.set(clampedScale);
      if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
      zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(clampedScale), 250);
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

  const handleZoomToFit = useCallback(() => {
    if (!groupRef.current?.items || groupRef.current.items.length === 0) return;
    const metrics = getViewportMetrics();
    if (!metrics) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    groupRef.current.items.forEach((item: Card) => {
      const size = getCanvasFootprint(item);
      let w = size.w;
      let h = size.h;
      const el = document.querySelector(`[data-item-id="${item.id}"]`) as HTMLElement;
      if (el) {
        w = item.width || el.offsetWidth;
        h = item.height || el.offsetHeight;
      }

      const x = item.x || 0;
      const y = item.y || 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x + w > maxX) maxX = x + w;
      if (y + h > maxY) maxY = y + h;
    });

    if (minX === Infinity) return;

    const contentW = maxX - minX;
    const contentH = maxY - minY;

    const padding = 100;
    const targetW = contentW + padding * 2;
    const targetH = contentH + padding * 2;

    const scaleX = metrics.width / targetW;
    const scaleY = metrics.height / targetH;
    let newScale = Math.min(scaleX, scaleY);

    newScale = Math.max(SOFT_MIN_SCALE, Math.min(SOFT_MAX_SCALE, newScale));

    const centerX = minX + contentW / 2;
    const centerY = minY + contentH / 2;

    const camX = metrics.width / 2 - centerX * newScale;
    const camY = metrics.height / 2 - centerY * newScale;

    canvasScaleRef.current = newScale;
    canvasScaleMV.set(newScale);
    if (zoomDebounceTimerRef.current) clearTimeout(zoomDebounceTimerRef.current);
    zoomDebounceTimerRef.current = setTimeout(() => setCanvasScale(newScale), 250);

    setCameraTransform(camX, camY, newScale);
  }, [getViewportMetrics, setCameraTransform, canvasScaleMV]);
  const selectionBoxRef = useRef<{ startX: number, startY: number, endX: number, endY: number } | null>(null);
  const selectionBoxElRef = useRef<HTMLDivElement>(null);
  const guideVElRef = useRef<HTMLDivElement>(null);
  const guideHElRef = useRef<HTMLDivElement>(null);
  const layoutCacheRef = useRef<Record<string, { w: number, h: number }>>({});
  const boxSelectFrameRef = useRef<number | null>(null); // rAF throttle for box-select hit-test
  const selectedIdsRef = useRef<Set<string>>(new Set()); // mirror for dirty-check without re-render

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [textEditRequest, setTextEditRequest] = useState<{ id: string; token: number } | null>(null);

  // Keep ref in sync with state
  useEffect(() => { selectedIdsRef.current = selectedIds; }, [selectedIds]);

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
  const [ghostDrag, setGhostDrag] = useState<{ type: ItemType; x: number; y: number; startX: number; startY: number } | null>(null);
  const ghostDragTypeRef = useRef<ItemType | null>(null);
  const ghostDragStartRef = useRef<{ x: number; y: number } | null>(null);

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

      if (viewMode === 'canvas' && selectedIds.size === 1 && (e.key === 'Enter' || e.key === 'F2')) {
        const selectedId = Array.from(selectedIds)[0];
        const selectedItem = groupRef.current?.items.find((item: Card) => item.id === selectedId);

        if (selectedItem?.type === 'text') {
          e.preventDefault();
          setTextEditRequest({ id: selectedId, token: Date.now() });
          return;
        }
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
    setTextEditRequest(null);
  }, [group?.id]);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (viewMode !== 'canvas') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement).isContentEditable) return;

      const center = getViewportCenterCanvasPoint();
      const x = center.x - 128;
      const y = center.y - 50;

      const text = e.clipboardData?.getData('text/plain') || '';
      if (text) {
        try {
          const data = JSON.parse(text);
          if (data && data.source === 'super-canvas' && Array.isArray(data.items)) {
            // 建立 oldId → newId 映射表，用于重写 parentId
            const idMap = new Map<string, string>();
            data.items.forEach((item: Card) => {
              idMap.set(item.id, crypto.randomUUID());
            });
            const newItems = data.items.map((item: Card) => normalizeSecretItem({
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
            e.preventDefault();
            setTimeout(() => {
              setSelectedIds(new Set(newItems.map((i: Card) => i.id)));
            }, 50);
            return;
          }
        } catch (err) { }
      }

      // ── Markdown 格式检测：如果粘贴内容包含 Markdown，整块保留为单张文本卡片 ──
      const html = e.clipboardData?.getData('text/html') || '';
      let markdownContent: string | null = null;

      if (text && looksLikeMarkdown(text)) {
        // text/plain 本身就是 Markdown（ChatGPT / Claude 等常见情况）
        markdownContent = normalizePastedText(text);
      } else if (html) {
        // text/plain 没有 Markdown，尝试从 HTML 转换
        const converted = htmlToMarkdown(html);
        if (converted && looksLikeMarkdown(converted)) {
          markdownContent = converted;
        }
      }

      if (markdownContent) {
        e.preventDefault();
        const dim = getDefaultCardSize('text');
        const finalX = snapMode ? snapToGrid(x) : Math.round(x);
        const finalY = snapMode ? snapToGrid(y) : Math.round(y);
        const newItem = normalizeSecretItem({
          id: crypto.randomUUID(),
          label: '',
          value: markdownContent,
          type: 'text' as ItemType,
          x: finalX,
          y: finalY,
          isNew: false,
          width: Math.max(dim.w, 480),
          height: dim.h,
        });
        onAddItem(newItem);
        setTimeout(() => setSelectedIds(new Set([newItem.id])), 50);
        return;
      }

      const items = e.clipboardData?.items;
      const fileImages = Array.from(items || [])
        .filter(item => item.type.startsWith('image/'))
        .map(item => item.getAsFile())
        .filter((file): file is File => Boolean(file));

      const draftCards = dedupeClipboardDrafts([
        ...extractImageCardsFromHtml(html),
        ...extractCardsFromPlainText(text),
      ]);

      if (draftCards.length === 0 && fileImages.length === 0) return;

      e.preventDefault();

      const readFileAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });

      Promise.all(fileImages.map(readFileAsDataUrl))
        .then(imageDataUrls => {
          const allDrafts = dedupeClipboardDrafts([
            ...draftCards,
            ...imageDataUrls.map(content => ({ cardType: 'image' as const, content })),
          ]);

          if (allDrafts.length === 0) return;

          const newItems = allDrafts.map((draft, index) => {
            const dim = getDefaultCardSize(draft.cardType);
            return normalizeSecretItem({
              id: crypto.randomUUID(),
              label: draft.title || '',
              value: draft.content,
              type: draft.cardType,
              x: x + index * 20,
              y: y + index * 20,
              isNew: false,
              width: dim.w,
              height: dim.h,
            });
          });

          if (onAddItems) {
            onAddItems(newItems);
          } else {
            newItems.forEach(item => onAddItem(item));
          }

          setTimeout(() => setSelectedIds(new Set(newItems.map(item => item.id))), 50);
        })
        .catch(err => {
          console.warn('Failed to paste clipboard content:', err);
        });
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [viewMode, onAddItem, onAddItems, getViewportCenterCanvasPoint]);

  // 当开启强迫症模式时，自动对齐所有卡片到网格
  const prevSnapModeRef = useRef(snapMode);
  useEffect(() => {
    if (snapMode && group?.items) {
      const normalizeAllCards = !prevSnapModeRef.current;
      const updates: { id: string; updates: Partial<Card> }[] = [];
      group.items.forEach(item => {
        if (!normalizeAllCards && item.type !== 'mindmap') {
          return;
        }

        let needsUpdate = false;
        const updatePayload: Partial<Card> = {};
        const minSize = item.type === 'mindmap' ? getMindmapNodeSize(item) : { w: 40, h: 40 };

        if (item.x !== undefined) {
          const snappedX = snapToGrid(item.x);
          if (snappedX !== item.x) {
            updatePayload.x = snappedX;
            needsUpdate = true;
          }
        }
        if (item.y !== undefined) {
          const snappedY = snapToGrid(item.y);
          if (snappedY !== item.y) {
            updatePayload.y = snappedY;
            needsUpdate = true;
          }
        }
        if (item.width !== undefined || item.type === 'mindmap') {
          const snappedW = Math.max(minSize.w, snapToGrid(item.width ?? minSize.w));
          if (snappedW !== item.width) {
            updatePayload.width = snappedW;
            needsUpdate = true;
          }
        }
        if (item.height !== undefined || item.type === 'mindmap') {
          const snappedH = Math.max(minSize.h, snapToGrid(item.height ?? minSize.h));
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

      const startedOnCard = isOnCard(e.target);
      if (e.button === 0 && startedOnCard) return;

      // Space + Left Click OR Middle Click = Pan.
      if (e.button === 1 || (e.button === 0 && spaceHeldRef.current)) {
        e.preventDefault();
        isPanningRef.current = true;
        setViewportPanningActive(true);
        panStartRef.current = { mx: e.clientX, my: e.clientY, px: cameraXRef.current, py: cameraYRef.current };
        container.style.cursor = 'grabbing';
        return;
      }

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
              if (!w) w = getCanvasFootprint(item).w;
              if (!h) h = getCanvasFootprint(item).h;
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
          // Throttle hit-test to one per animation frame
          if (boxSelectFrameRef.current === null) {
            const capturedSx = sx, capturedSy = sy, capturedX = x, capturedY = y;
            boxSelectFrameRef.current = requestAnimationFrame(() => {
              boxSelectFrameRef.current = null;
              const minX = Math.min(capturedSx, capturedX), maxX = Math.max(capturedSx, capturedX);
              const minY = Math.min(capturedSy, capturedY), maxY = Math.max(capturedSy, capturedY);
              const ns = new Set<string>();
              groupRef.current?.items.forEach(item => {
                const elX = item.x || 0;
                const elY = item.y || 0;
                const size = layoutCacheRef.current[item.id];
                if (size) {
                  if (elX < maxX && elX + size.w > minX && elY < maxY && elY + size.h > minY) ns.add(item.id);
                }
              });
              // Dirty-check: only trigger React re-render if selection actually changed
              const prev = selectedIdsRef.current;
              if (ns.size !== prev.size || [...ns].some(id => !prev.has(id))) {
                setSelectedIds(ns);
              }
            });
          }
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (ghostDragTypeRef.current) {
        const rect = container.getBoundingClientRect();
        const startPos = ghostDragStartRef.current;
        const dist = startPos ? Math.hypot(e.clientX - startPos.x, e.clientY - startPos.y) : 100;

        // 距离大于 60 且在画布范围内才生成
        if (dist > 60 && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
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
            if (type === 'mindmap') { offsetX = MINDMAP_NODE_SIZE.w / 2; offsetY = MINDMAP_NODE_SIZE.h / 2; }
            else if (type === 'text') { offsetX = 140; offsetY = 65; }
            else if (type === 'password') { offsetX = 140; offsetY = 70; }
            else if (type === 'image') { offsetX = 140; offsetY = 60; }
            else if (type === 'link') { offsetX = 140; offsetY = 90; }
            targetX -= offsetX;
            targetY -= offsetY;
          }

          if (snapMode) {
            targetX = snapToGrid(targetX);
            targetY = snapToGrid(targetY);
          } else {
            targetX = Math.round(targetX);
            targetY = Math.round(targetY);
          }

          // 通过 Action Layer 创建卡片
          executeAction({
            type: 'create_card',
            cardType: type,
            position: { x: targetX, y: targetY },
          }, actionContext);

          playThock('up');
        }
        ghostDragTypeRef.current = null;
        ghostDragStartRef.current = null;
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
        // Cancel any pending box-select hit-test frame
        if (boxSelectFrameRef.current !== null) {
          cancelAnimationFrame(boxSelectFrameRef.current);
          boxSelectFrameRef.current = null;
        }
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
      // 编辑中的卡片内部：滚轮控制内容滚动，不缩放画板
      const target = e.target as HTMLElement;
      if (target.closest('[data-editing-card="true"]')) {
        return; // 不 preventDefault，让浏览器处理滚动
      }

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

        // Improved zoom speed curve (inspired by tldraw):
        // - 0.998^dy gives smoother, more controllable zoom than 0.9995^dy
        // - At typical dy≈100 (one scroll tick): factor ≈ 0.818 → ≈18% zoom per tick
        // - Clamp accumulated deltaY to prevent wild jumps from trackpad inertia
        const clampedDelta = Math.max(-600, Math.min(600, pending.deltaY));
        const factor = Math.pow(0.998, clampedDelta);
        zoomAtClientPoint(pending.clientX, pending.clientY, canvasScaleRef.current * factor);
      });
    };

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', cancelPan);
    container.addEventListener('wheel', onWheel, { passive: false });

    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const isInput = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable;

      if (e.code === 'Space') {
        if (isInput) return;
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
        finalW = Math.ceil((el.offsetWidth + CARD_FRAME_MARGIN_TOTAL) / GRID_STEP) * GRID_STEP;
      }
      if (!item.height) {
        finalH = Math.ceil((el.offsetHeight + CARD_FRAME_MARGIN_TOTAL) / GRID_STEP) * GRID_STEP;
      }
    }

    return { w: finalW, h: finalH };
  };

  // ── Action Layer 上下文（必须在条件 return 之前声明，保证 Hook 顺序）──
  const actionContext: BoardActionContext = useMemo(() => ({
    addItem: onAddItem,
    addItems: onAddItems,
    deleteItem: onDeleteItem,
    updateItem: onUpdateItem,
    updateItems: onUpdateItems,
    getItems: () => group?.items || [],
    getViewportCenter: getViewportCenterCanvasPoint,
    getSnapMode: () => snapMode,
    getCardSize,
  }), [onAddItem, onAddItems, onDeleteItem, onUpdateItem, onUpdateItems, group?.items, getViewportCenterCanvasPoint, snapMode]);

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
    executeAction({ type: 'create_card', cardType: type }, actionContext);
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
        x = snapToGrid(x);
        y = snapToGrid(y);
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

  const extractAttachments = (text: string): { attachments: AIAttachment[]; cleanText: string } => {
    const urls = text.match(URL_REGEX) || [];
    if (urls.length === 0) return { attachments: [], cleanText: text };

    const attachments: AIAttachment[] = urls.map(url => ({
      type: IMAGE_EXT_REGEX.test(url) ? 'image' as const : 'url' as const,
      value: url,
    }));

    // 从原文中移除 URL，保留用户的指令部分
    let cleanText = text;
    urls.forEach(url => { cleanText = cleanText.replace(url, ''); });
    cleanText = cleanText.replace(/\s+/g, ' ').trim();

    return { attachments, cleanText };
  };

  const wantsBoardMutationFromChat = (text: string) => {
    return /(?:创建|新建|生成|添加|加入|放到|放进|整理到|写到|存到|变成|转成|拆成).*(?:画板|卡片|待办|清单|节点|脑图)|(?:画板|卡片|待办|清单|节点|脑图).*(?:创建|新建|生成|添加|加入|整理|拆成|转成)|create\s+(?:card|cards|todo)|add\s+(?:card|cards|todo)/i.test(text);
  };

  const handleChatSubmit = async () => {
    const text = chatInput.trim();
    if (!text) return;

    // 记录用户消息
    setChatMessages(prev => [...prev, { role: 'user', text }]);
    setChatInput('');

    // ── 预处理：检测 URL / 图片链接 ──
    const { attachments, cleanText } = extractAttachments(text);
    const hasAttachments = attachments.length > 0;
    const wantsBoardMutation = wantsBoardMutationFromChat(text);

    // ── 优先走 AI 模型（如果已配置）──
    const aiConfig = loadAIConfig();
    if (aiConfig.enabled && group) {
      if (!aiConfig.model) {
        setChatMessages(prev => [...prev, { role: 'system', text: '⚠️ 请先在 AI 设置里获取模型，或手动填写模型名称。' }]);
        return;
      }
      setIsAiThinking(true);
      setChatMessages(prev => [...prev, { role: 'system', text: hasAttachments ? '🔗 检测到链接/图片，AI 正在分析...' : '🤔 AI 正在思考...' }]);
      try {
        const actions = await processAICommand(text, group, selectedIds, attachments.length > 0 ? attachments : undefined, chatMessages as ChatHistoryEntry[]);
        // 移除 "正在思考" 消息
        setChatMessages(prev => prev.slice(0, -1));
        let totalOps = 0;
        for (const action of actions) {
          if (action.type === 'chat_response') {
            setChatMessages(prev => [...prev, { role: 'system', text: action.content }]);
            continue;
          }
          const result = executeAction(action, actionContext);
          if (result.success) totalOps++;
        }
        if (totalOps > 0) {
          setChatMessages(prev => [...prev, { role: 'system', text: `✨ AI 已执行 ${totalOps} 个操作` }]);
        }
      } catch (err: any) {
        setChatMessages(prev => prev.slice(0, -1));
        setChatMessages(prev => [...prev, { role: 'system', text: `❌ ${err.message}` }]);
      } finally {
        setIsAiThinking(false);
      }
      return;
    }

    // ── Fallback：本地解析引擎（无 AI 配置）──

    if (!wantsBoardMutation) {
      setChatMessages(prev => [...prev, {
        role: 'system',
        text: hasAttachments
          ? '已收到链接/图片。当前未配置 AI，我不会自动把对话写进画板；如果要创建卡片，请明确说“添加到画板”或“创建卡片”。'
          : '已收到。当前未配置 AI，我不会自动把普通对话变成卡片；如果要写入画板，请明确说“创建卡片”或“整理到画板”。'
      }]);
      return;
    }

    // 明确要求写入画板时，URL/图片附件 → 创建链接/图片卡片
    if (hasAttachments) {
      let localOps = 0;
      for (const att of attachments) {
        if (att.type === 'image') {
          const result = executeAction({ type: 'create_card', cardType: 'image', content: att.value }, actionContext);
          if (result.success) localOps++;
        } else {
          const result = executeAction({ type: 'create_card', cardType: 'link', content: att.value }, actionContext);
          if (result.success) localOps++;
        }
      }
      // 如果还有非 URL 的文字，创建文本卡片
      if (cleanText) {
        const result = executeAction({ type: 'create_card', cardType: 'text', content: cleanText }, actionContext);
        if (result.success) localOps++;
      }
      setChatMessages(prev => [...prev, { role: 'system', text: `🔗 已创建 ${localOps} 张卡片（配置 AI 可获得智能总结）` }]);
      return;
    }

    // 尝试用已有解析引擎解析结构化数据
    const parsed = parseBlobToItems(text);

    if (parsed.length > 0) {
      // 结构化数据：批量生成卡片（通过 Action Layer）
      const result = executeAction({
        type: 'create_cards',
        cards: parsed.map(item => ({
          cardType: item.type,
          title: item.label,
          content: item.value,
        })),
      }, actionContext);
      setChatMessages(prev => [...prev, { role: 'system', text: `✨ ${result.message}` }]);
    } else {
      // 判断是否是待办事项
      const isTodo = /待办|任务|todo|清单|计划/.test(text.toLowerCase());
      if (isTodo) {
        const lines = text.split(/[,，、;；\n]/).map(s => s.trim()).filter(Boolean);
        const result = executeAction({
          type: 'create_todo',
          items: lines,
        }, actionContext);
        setChatMessages(prev => [...prev, { role: 'system', text: `✅ ${result.message}` }]);
      } else {
        // 明确要求写入画板的自然语言：创建一张文本卡片
        const result = executeAction({
          type: 'create_card',
          cardType: 'text',
          content: text,
        }, actionContext);
        setChatMessages(prev => [...prev, { role: 'system', text: `📝 ${result.message}` }]);
      }
    }
  };


  const handleUpdateMultipleItems = (dx: number, dy: number) => {
    if (!group) return;

    const dragOrigins = draggedOriginsRef.current;
    const draggedIds = Object.keys(dragOrigins);
    const itemMap = new Map(group.items.map((item: Card) => [item.id, item]));
    const targetIds = draggedIds.length > 0 ? draggedIds : Array.from(selectedIdsRef.current);

    const updates: { id: string; updates: Partial<Card> }[] = [];

    targetIds.forEach(id => {
      const item = itemMap.get(id);
      if (!item) return;

      const origin = dragOrigins[id] || { x: item.x || 0, y: item.y || 0 };
      updates.push({
        id,
        updates: {
          x: origin.x + dx,
          y: origin.y + dy
        }
      });
    });

    if (updates.length === 0) return;

    if (onUpdateItems) {
      onUpdateItems(updates);
    } else {
      updates.forEach(update => {
        onUpdateItem(update.id, update.updates);
      });
    }

    draggedOriginsRef.current = {};
  };

  // ---- Alignment handlers (via Action Layer) ----
  const getSelectedCardIds = () => Array.from(selectedIds);

  const handleAlignLeft = () => {
    executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'left' }, actionContext);
  };
  const handleAlignRight = () => {
    executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'right' }, actionContext);
  };
  const handleAlignTop = () => {
    executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'top' }, actionContext);
  };
  const handleAlignBottom = () => {
    executeAction({ type: 'align_cards', cardIds: getSelectedCardIds(), direction: 'bottom' }, actionContext);
  };
  const handleArrangeHorizontal = () => {
    executeAction({ type: 'arrange_cards', cardIds: getSelectedCardIds(), direction: 'horizontal' }, actionContext);
  };
  const handleArrangeVertical = () => {
    executeAction({ type: 'arrange_cards', cardIds: getSelectedCardIds(), direction: 'vertical' }, actionContext);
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
      {/* AI Chat bar rendered at the bottom of the workspace */}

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



        <div className="flex items-center gap-2 flex-shrink-0">
          {/* View Toggle */}
          <div className="border rounded-lg p-1 flex items-center hidden sm:flex" style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>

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

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border transition-colors cursor-pointer hover:bg-th-surface2"
            style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}
            onClick={() => setSnapMode(prev => !prev)}
            title={snapMode ? '强迫症模式已开启 (强制网格对齐)' : '强迫症模式已关闭 (自由缩放排版)'}
          >
            <span className="text-sm text-th-secondary font-medium select-none pl-1">强迫症模式</span>
            <div className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out ${snapMode ? 'bg-primary' : 'bg-th-muted'}`}>
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${snapMode ? 'translate-x-6' : 'translate-x-1'}`} />
            </div>
          </div>

          <button
            onClick={() => setIsTodoMatrixOpen(prev => !prev)}
            className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium border transition-all ${isTodoMatrixOpen ? 'bg-primary/20 text-primary border-primary/30 shadow-inner' : 'bg-th-surface hover:bg-th-surface2 text-primary border-primary/10 hover:border-primary/30'}`}
            title="超级待办 (四象限)"
          >
            <Inbox size={18} />
            <span className="hidden sm:inline">四象限待办</span>
          </button>

          <button
            onClick={() => { setIsChatOpen(prev => !prev); setTimeout(() => chatInputRef.current?.focus(), 100); }}
            className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium border transition-all ${isChatOpen ? 'bg-primary/10 text-primary border-primary/20' : 'bg-th-surface hover:bg-th-surface2 text-primary border-primary/20'}`}
            title="智能对话"
          >
            <MessageSquare size={18} />
            <span className="hidden sm:inline">智能对话</span>
          </button>
        </div>
      </div>

      {/* Workspace Wrapper for Fixed UIs */}
      <div className={`flex-1 min-h-0 relative flex overflow-hidden ${chatDock === 'bottom' ? 'flex-col' : 'flex-row'}`}>
        {/* Super Todo Board UI Overlay */}
        <AnimatePresence>
          {isTodoMatrixOpen && (
            <SuperTodoBoard
              items={group.items.filter((item: Card) => item.quadrant !== undefined)}
              onUpdateItem={onUpdateItem}
              onClose={() => setIsTodoMatrixOpen(false)}
            />
          )}
        </AnimatePresence>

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
                      const rect = e.currentTarget.getBoundingClientRect();
                      const cx = rect.left + rect.width / 2;
                      const cy = rect.top + rect.height / 2;
                      ghostDragTypeRef.current = type;
                      ghostDragStartRef.current = { x: cx, y: cy };
                      setGhostDrag({ type, x: e.clientX, y: e.clientY, startX: cx, startY: cy });
                      playThock('down');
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
                  onClick={() => { setIsChatOpen(prev => !prev); setTimeout(() => chatInputRef.current?.focus(), 100); }}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors duration-150 hover:bg-th-surface2 hover:shadow-sm ${isChatOpen ? 'text-primary bg-primary/10' : 'text-primary'}`}
                  title="智能对话"
                >
                  <MessageSquare size={18} />
                </button>
                <div className="absolute left-[calc(100%+16px)] top-1/2 -translate-y-1/2 bg-th-surface border border-th text-th text-xs px-3 py-1.5 rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-lg z-50">
                  智能对话
                </div>
              </div>
            </div>

            {/* Ghost drag line and card overlay */}
            {ghostDrag && (
              <>
                <svg className="fixed left-0 top-0 w-screen h-screen pointer-events-none z-[9998] text-primary">
                  <defs>
                    <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                      <polygon points="0 0, 10 3.5, 0 7" fill="currentColor" />
                    </marker>
                  </defs>
                  <path
                    d={`M ${ghostDrag.startX} ${ghostDrag.startY} C ${ghostDrag.startX + Math.max(Math.abs(ghostDrag.x - ghostDrag.startX) * 0.5, 50)} ${ghostDrag.startY}, ${ghostDrag.x - Math.max(Math.abs(ghostDrag.x - ghostDrag.startX) * 0.5, 50)} ${ghostDrag.y}, ${ghostDrag.x} ${ghostDrag.y}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeDasharray="8 6"
                    markerEnd="url(#arrowhead)"
                  />
                </svg>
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
              </>
            )}

            {/* Zoom Controls */}
            <div className="absolute right-6 top-6 z-50 flex items-center gap-1 border p-1.5 rounded-xl select-none" style={{ backgroundColor: 'var(--color-toolbar-bg)', borderColor: 'var(--color-toolbar-border)', boxShadow: 'var(--shadow-card)' }}>
              <button
                onClick={() => handleZoomCenter(getPrevZoomStep(canvasScaleRef.current))}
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
                onClick={() => handleZoomCenter(getNextZoomStep(canvasScaleRef.current))}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors text-lg"
                title="放大"
              >+</button>
              <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
              <button
                onClick={() => { handleZoomCenter(1); requestAnimationFrame(() => scrollToCenter()); }}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors"
                title="回到中心"
              ><Crosshair size={16} /></button>
              <button
                onClick={() => handleZoomToFit()}
                className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors"
                title="适应屏幕"
              ><Maximize size={16} /></button>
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
          className={`min-w-0 min-h-0 flex-1 relative ${viewMode === 'canvas' ? 'overflow-hidden custom-scrollbar-mac' : 'overflow-y-auto p-6 custom-scrollbar-mac'}`}
          ref={outerScrollRef}
          data-viewport-panning={isViewportPanning ? 'true' : 'false'}
          onPointerDown={(e) => {
            if (viewMode !== 'canvas' && e.target === e.currentTarget) {
              setIsAdding(false);
            }
          }}
        >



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

                {/* 碰撞高亮线 */}
                {snapGuides.length > 0 && (
                  <svg className="absolute left-0 top-0" style={{ width: CANVAS_SIZE, height: CANVAS_SIZE, zIndex: 999, pointerEvents: 'none' }}>
                    {snapGuides.map((g, i) => (
                      <line
                        key={i}
                        x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}
                        stroke="#3b82f6"
                        strokeWidth="3"
                        strokeLinecap="round"
                        style={{ filter: 'drop-shadow(0 0 6px #3b82f6) drop-shadow(0 0 12px #3b82f680)' }}
                      />
                    ))}
                  </svg>
                )}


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

                {/* Alignment Toolbar positioned at selection bounding box top-right */}
                {viewMode === 'canvas' && selectedIds.size >= 2 && (() => {
                  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                  group.items.forEach((item: any) => {
                    if (selectedIds.has(item.id)) {
                      const dim = getCardSize(item);
                      if (item.x < minX) minX = item.x;
                      if (item.y < minY) minY = item.y;
                      if (item.x + dim.w > maxX) maxX = item.x + dim.w;
                      if (item.y + dim.h > maxY) maxY = item.y + dim.h;
                    }
                  });
                  if (minX === Infinity) return null;

                  return (
                    <div
                      className="absolute pointer-events-none"
                      style={{
                        left: maxX,
                        top: minY - 10,
                        zIndex: 90
                      }}
                    >
                      <div
                        className="absolute flex items-center gap-0.5 border rounded-xl p-1 shadow-lg animate-in fade-in zoom-in-95 duration-200 pointer-events-auto"
                        style={{
                          right: 0,
                          bottom: 0,
                          transform: `scale(${1 / canvasScale})`,
                          transformOrigin: 'bottom right',
                          backgroundColor: 'var(--color-toolbar-bg)',
                          borderColor: 'var(--color-toolbar-border)'
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onPointerMove={(e) => e.stopPropagation()}
                      >
                        <span className="text-[10px] text-th-muted px-1.5 font-medium select-none whitespace-nowrap">{selectedIds.size} 选中</span>
                        <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
                        <button onPointerDown={(e) => { e.stopPropagation(); handleAlignLeft(); }} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="左对齐"><AlignStartVertical size={15} /></button>
                        <button onPointerDown={(e) => { e.stopPropagation(); handleAlignRight(); }} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="右对齐"><AlignEndVertical size={15} /></button>
                        <button onPointerDown={(e) => { e.stopPropagation(); handleAlignTop(); }} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="顶对齐"><AlignStartHorizontal size={15} /></button>
                        <button onPointerDown={(e) => { e.stopPropagation(); handleAlignBottom(); }} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="底对齐"><AlignEndHorizontal size={15} /></button>
                        <div className="w-px h-5 mx-0.5" style={{ backgroundColor: 'var(--color-toolbar-border)' }} />
                        <button onPointerDown={(e) => { e.stopPropagation(); handleArrangeHorizontal(); }} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="横排排列"><Columns3 size={15} /></button>
                        <button onPointerDown={(e) => { e.stopPropagation(); handleArrangeVertical(); }} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors" title="竖排排列"><Rows3 size={15} /></button>
                      </div>
                    </div>
                  );
                })()}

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
                          x: (item.x || 0) + MINDMAP_NODE_SPACING_X,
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
                        const idsToTrack = isSelected && selectedIdsRef.current.size > 1
                          ? Array.from(selectedIdsRef.current)
                          : [item.id];

                        // Find all descendants of tracked nodes so they are updated together
                        const allTrackedIds = new Set(idsToTrack);
                        let addedNew = true;
                        while (addedNew) {
                          addedNew = false;
                          group.items.forEach(i => {
                            if (i.parentId && allTrackedIds.has(i.parentId) && !allTrackedIds.has(i.id)) {
                              allTrackedIds.add(i.id);
                              addedNew = true;
                            }
                          });
                        }

                        const origins: Record<string, { x: number, y: number }> = {};
                        allTrackedIds.forEach(id => {
                          const trackedItem = group.items.find(i => i.id === id);
                          if (trackedItem) origins[id] = { x: trackedItem.x || 0, y: trackedItem.y || 0 };
                        });

                        draggedOriginsRef.current = origins;
                      }}
                      handleCopy={handleCopy}
                      onDeleteItem={onDeleteItem}
                      onUpdateMultiple={handleUpdateMultipleItems}
                      allItems={group.items}
                      selectedIds={selectedIds}
                      onSetGuides={setGuidesManually}
                      canvasScale={canvasScale}
                      snapMode={snapMode}
                      editRequestToken={textEditRequest?.id === item.id ? textEditRequest.token : undefined}
                    />
                  );
                })}
              </motion.div>
            </motion.div>
          ) : (
            /* List / Grid View */
            <div className={viewMode === 'grid' ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4" : "space-y-2"}>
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

        {/* ===== AI 智能对话栏 (右侧竖栏) ===== */}
        <AnimatePresence>
          {isChatOpen && (
            <motion.div
              layout
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 34 }}
              className="relative z-40 flex shrink-0 flex-col"
              style={{
                order: chatDock === 'left' ? -1 : 2,
                width: chatDock === 'bottom' ? '100%' : chatPaneSize.width,
                height: chatDock === 'bottom' ? chatPaneSize.height : '100%',
              }}
            >
              <div
                className={`absolute z-50 ${chatDock === 'bottom'
                  ? 'left-0 right-0 top-0 h-1.5 cursor-row-resize'
                  : chatDock === 'left'
                    ? 'right-0 top-0 bottom-0 w-1.5 cursor-col-resize'
                    : 'left-0 top-0 bottom-0 w-1.5 cursor-col-resize'
                  }`}
                onPointerDown={handleChatPaneResize}
                title="调整面板大小"
              />
              <div
                className={`flex flex-col h-full backdrop-blur-xl ${chatDock === 'bottom' ? 'border-t' : chatDock === 'left' ? 'border-r' : 'border-l'}`}
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--color-surface) 92%, transparent)',
                  borderColor: 'var(--color-border)',
                  boxShadow: chatDock === 'bottom' ? '0 -4px 24px rgba(0,0,0,0.15)' : chatDock === 'left' ? '4px 0 24px rgba(0,0,0,0.15)' : '-4px 0 24px rgba(0,0,0,0.15)'
                }}
              >
                {/* 面板顶栏 */}
                <div
                  className="group flex items-center justify-between px-4 py-3 border-b select-none cursor-move transition-colors hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ borderColor: 'var(--color-border)' }}
                  onPointerDown={handleChatPaneDrag}
                  title="按住此处拖动以停靠面板"
                >
                  <div className="flex items-center gap-2">
                    <GripHorizontal size={15} className="opacity-40 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--color-text-muted)' }} />
                    <Sparkles size={16} className="text-primary" />
                    <span className="text-[13px] font-semibold" style={{ color: 'var(--color-text)' }}>智能助手</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setChatDockAndFocus('left')}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${chatDock === 'left' ? 'bg-primary/10 text-primary' : 'hover:bg-th-surface2'}`}
                      style={chatDock === 'left' ? undefined : { color: 'var(--color-text-muted)' }}
                      title="停靠到左侧"
                    >
                      <PanelLeft size={14} />
                    </button>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setChatDockAndFocus('bottom')}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${chatDock === 'bottom' ? 'bg-primary/10 text-primary' : 'hover:bg-th-surface2'}`}
                      style={chatDock === 'bottom' ? undefined : { color: 'var(--color-text-muted)' }}
                      title="停靠到底部"
                    >
                      <PanelBottom size={14} />
                    </button>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setChatDockAndFocus('right')}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${chatDock === 'right' ? 'bg-primary/10 text-primary' : 'hover:bg-th-surface2'}`}
                      style={chatDock === 'right' ? undefined : { color: 'var(--color-text-muted)' }}
                      title="停靠到右侧"
                    >
                      <PanelRight size={14} />
                    </button>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setShowAiSettings(true)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-th-surface2 transition-colors"
                      style={{ color: 'var(--color-text-muted)' }}
                      title="AI 设置"
                    >
                      <Settings2 size={14} />
                    </button>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setIsChatOpen(false)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-th-surface2 transition-colors"
                      style={{ color: 'var(--color-text-muted)' }}
                      title="关闭"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                {/* 模型选择栏 */}
                <div className="px-4 py-2 border-b flex items-center gap-2" style={{ borderColor: 'var(--color-border)' }}>
                  {loadAIConfig().enabled && cachedModels.length > 0 ? (
                    <select
                      value={loadAIConfig().model}
                      onChange={(e) => {
                        const cfg = loadAIConfig();
                        saveAIConfig({ ...cfg, model: e.target.value });
                        setChatMessages(prev => [...prev, { role: 'system', text: `🔄 已切换模型: ${e.target.value}` }]);
                      }}
                      className="flex-1 text-[12px] bg-transparent border rounded-lg px-2.5 py-1.5 outline-none cursor-pointer"
                      style={{ color: 'var(--color-text)', borderColor: 'var(--color-card-border)', backgroundColor: 'var(--color-input-bg)' }}
                      title="切换 AI 模型"
                    >
                      {cachedModels.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[11px] flex-1" style={{ color: 'var(--color-text-muted)' }}>
                      {loadAIConfig().enabled ? `模型: ${loadAIConfig().model || '未选择'}` : '未配置 AI — 点击设置'}
                    </span>
                  )}
                </div>

                {/* 消息区域（可滚动，占满剩余空间） */}
                <div className="flex-1 overflow-y-auto custom-scrollbar px-4 py-3 space-y-3">
                  {chatMessages.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-full text-center px-6 gap-3 opacity-50">
                      <Sparkles size={32} className="text-primary/30" />
                      <p className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>
                        输入任何内容，AI 将自动整理到画板
                      </p>
                      <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        支持自然语言 · JSON · .env · 链接
                      </p>
                    </div>
                  )}
                  {chatMessages.map((msg, i) => (
                    <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] px-3 py-2 rounded-xl text-[13px] leading-relaxed ${msg.role === 'user'
                          ? 'bg-primary text-white rounded-br-md'
                          : 'bg-th-surface2 text-th rounded-bl-md'
                          }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 输入区域（底部固定） */}
                <div className="border-t p-3" style={{ borderColor: 'var(--color-border)' }}>
                  <div className="flex items-end gap-2 rounded-xl border px-3 py-2" style={{ borderColor: 'var(--color-card-border)', backgroundColor: 'var(--color-input-bg)' }}>
                    <textarea
                      ref={chatInputRef}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleChatSubmit();
                        }
                      }}
                      placeholder="输入指令或粘贴内容…"
                      rows={1}
                      className="flex-1 bg-transparent text-[13px] resize-none focus:outline-none placeholder:text-th-muted/50"
                      style={{ color: 'var(--color-text)', maxHeight: '100px' }}
                    />
                    <button
                      onClick={handleChatSubmit}
                      disabled={!chatInput.trim() || isAiThinking}
                      className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center bg-primary text-white disabled:opacity-30 disabled:cursor-not-allowed hover:bg-blue-600 transition-all"
                    >
                      {isAiThinking ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    </button>
                  </div>
                  <div className="flex items-center justify-between mt-1.5 px-1">
                    <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>Enter 发送 · Shift+Enter 换行</span>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* AI 设置面板 */}
        {showAiSettings && <AISettingsPanel onClose={() => setShowAiSettings(false)} />}
      </div>
    </div>
  );
};
