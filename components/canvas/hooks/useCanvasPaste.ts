import React, { useEffect } from 'react';
import { type CanvasPlacementOptions, CANVAS_SIZE, getDefaultCardSize, GRID_STEP } from '../../../boardLayout';
import { SecretItem as Card, ItemType, normalizeSecretItem, ProjectGroup } from '../../../types';
import { isCanvasCovered } from '../../../utils/canvasShortcuts';
import { type DrawingShape, type DrawingStroke } from '../../DrawingCanvas';
import { dedupeClipboardDrafts, extractCardsFromPlainText, extractImageCardsFromHtml, extractLinkTitleFromHtml, htmlToMarkdown, looksLikeMarkdown, measureMarkdownTableCard, normalizePastedText, positionPastedCards } from '../clipboardUtils';
import { shouldAutoOpenBrushSettings } from '../canvasUtils';
import { EMPTY_SHAPES, EMPTY_STROKES } from '../contentShared';
import { positionPastedDrawingElements } from '../strokeGeometry';

export interface UseCanvasPasteOptions {
    groupRef: React.RefObject<ProjectGroup>;
    viewMode: "grid" | "canvas";
    canvasPointerRef: React.RefObject<{ x: number; y: number; }>;
    outerScrollRef: React.RefObject<HTMLDivElement>;
    screenToCanvasPoint: (clientX: number, clientY: number) => { x: number; y: number; };
    getViewportCenterCanvasPoint: () => { x: number; y: number; };
    latestPasteRef: React.MutableRefObject<number>;
    selectedIdsRef: React.MutableRefObject<Set<string>>;
    selectedShapeIdsRef: React.MutableRefObject<Set<string>>;
    selectedStrokeIdsRef: React.MutableRefObject<Set<string>>;
    selectedFrameIdsRef: React.MutableRefObject<Set<string>>;
    onAddItems: (items: Card[], options?: CanvasPlacementOptions) => void;
    onAddItem: (item: Card, options?: CanvasPlacementOptions) => void;
    viewModeRef: React.RefObject<"grid" | "canvas">;
    setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setSelectedShapeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setSelectedStrokeIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setSelectedFrameIds: React.Dispatch<React.SetStateAction<Set<string>>>;
    setShowBrushSettings: React.Dispatch<React.SetStateAction<boolean>>;
    setDrawingData: (updates: { strokes?: DrawingStroke[]; shapes?: DrawingShape[]; }) => void;
    cardVisualGapRef: React.RefObject<number>;
}

export function useCanvasPaste({
  groupRef, viewMode, canvasPointerRef, outerScrollRef, screenToCanvasPoint, getViewportCenterCanvasPoint,
  latestPasteRef, selectedIdsRef, selectedShapeIdsRef, selectedStrokeIdsRef, selectedFrameIdsRef,
  onAddItems, onAddItem, viewModeRef, setSelectedIds, setSelectedShapeIds, setSelectedStrokeIds,
  setSelectedFrameIds, setShowBrushSettings, setDrawingData, cardVisualGapRef,
}: UseCanvasPasteOptions) {
    useEffect(() => {
      const handlePaste = (e: ClipboardEvent) => {
        const groupId = groupRef.current?.id;
        if (!groupId || viewMode !== 'canvas' || e.defaultPrevented || isCanvasCovered()) return;
        if (e.target instanceof HTMLElement && (e.target.closest('input, textarea, select, [role="dialog"]') || e.target.isContentEditable)) return;

        const pointer = canvasPointerRef.current;
        const viewport = outerScrollRef.current?.getBoundingClientRect();
        const point = pointer && viewport &&
          pointer.x >= viewport.left && pointer.x < viewport.right &&
          pointer.y >= viewport.top && pointer.y < viewport.bottom
          ? screenToCanvasPoint(pointer.x, pointer.y)
          : getViewportCenterCanvasPoint();
        const anchor = {
          x: Math.max(0, Math.min(CANVAS_SIZE - 1, Math.round(point.x))),
          y: Math.max(0, Math.min(CANVAS_SIZE - 1, Math.round(point.y))),
        };
        const pasteId = ++latestPasteRef.current;
        const previousCards = selectedIdsRef.current;
        const previousShapes = selectedShapeIdsRef.current;
        const previousStrokes = selectedStrokeIdsRef.current;
        const commitPaste = (items: Card[]) => {
          if (items.length === 0) return;
          const options = { preservePosition: true };
          const positioned = positionPastedCards(items, anchor);
          if (onAddItems) onAddItems(positioned, options);
          else positioned.forEach(item => onAddItem(item, options));

          if (latestPasteRef.current !== pasteId || groupRef.current?.id !== groupId || viewModeRef.current !== 'canvas' ||
            previousCards !== selectedIdsRef.current || previousShapes !== selectedShapeIdsRef.current || previousStrokes !== selectedStrokeIdsRef.current) return;
          const nextCards = new Set(positioned.map(item => item.id));
          const nextShapes = new Set<string>();
          const nextStrokes = new Set<string>();
          const nextFrames = new Set<string>();
          selectedIdsRef.current = nextCards;
          selectedShapeIdsRef.current = nextShapes;
          selectedStrokeIdsRef.current = nextStrokes;
          selectedFrameIdsRef.current = nextFrames;
          setSelectedIds(nextCards);
          setSelectedShapeIds(nextShapes);
          setSelectedStrokeIds(nextStrokes);
          setSelectedFrameIds(nextFrames);
          setShowBrushSettings(false);
        };

        const text = e.clipboardData?.getData('text/plain') || '';
        if (text) {
          try {
            const data = JSON.parse(text);
            const hasSuperItems = Array.isArray(data?.items) && data.items.length > 0;
            const hasSuperShapes = Array.isArray(data?.shapes) && data.shapes.length > 0;
            const hasSuperStrokes = Array.isArray(data?.strokes) && data.strokes.length > 0;
            if (data && data.source === 'super-canvas' && (hasSuperItems || hasSuperShapes || hasSuperStrokes)) {
              e.preventDefault();
              const copiedItems = hasSuperItems
                ? (data.items as Card[]).filter(item => item && !item.sidebarTodoList)
                : [];
              const copiedShapes = hasSuperShapes ? (data.shapes as DrawingShape[]) : [];
              const copiedStrokes = hasSuperStrokes ? (data.strokes as DrawingStroke[]) : [];

              let nextCardIds = new Set<string>();
              if (copiedItems.length > 0) {
                const idMap = new Map<string, string>();
                copiedItems.forEach(item => {
                  idMap.set(item.id, crypto.randomUUID());
                });
                const newItems = copiedItems.map(item => normalizeSecretItem({
                  ...item,
                  id: idMap.get(item.id)!,
                  parentId: item.parentId ? idMap.get(item.parentId) : undefined,
                }));
                const positionedCards = positionPastedCards(newItems, anchor);
                const options = { preservePosition: true };
                if (onAddItems) onAddItems(positionedCards, options);
                else positionedCards.forEach(item => onAddItem(item, options));
                nextCardIds = new Set(positionedCards.map(item => item.id));
              }

              let nextShapeIds = new Set<string>();
              let nextStrokeIds = new Set<string>();
              if (copiedShapes.length > 0 || copiedStrokes.length > 0) {
                const { newShapes, newStrokes } = positionPastedDrawingElements(
                  copiedShapes,
                  copiedStrokes,
                  anchor,
                  () => `draw-${crypto.randomUUID()}`,
                  copiedItems
                );
                const updates: { shapes?: DrawingShape[]; strokes?: DrawingStroke[] } = {};
                if (newShapes.length > 0) {
                  updates.shapes = [...(groupRef.current?.shapes || EMPTY_SHAPES), ...newShapes];
                  nextShapeIds = new Set(newShapes.map(s => s.id));
                }
                if (newStrokes.length > 0) {
                  updates.strokes = [...(groupRef.current?.strokes || EMPTY_STROKES), ...newStrokes];
                  nextStrokeIds = new Set(newStrokes.map(st => st.id));
                }
                if (updates.shapes !== undefined || updates.strokes !== undefined) {
                  setDrawingData(updates);
                }
              }

              const nextFrames = new Set<string>();
              selectedIdsRef.current = nextCardIds;
              selectedShapeIdsRef.current = nextShapeIds;
              selectedStrokeIdsRef.current = nextStrokeIds;
              selectedFrameIdsRef.current = nextFrames;
              setSelectedIds(nextCardIds);
              setSelectedShapeIds(nextShapeIds);
              setSelectedStrokeIds(nextStrokeIds);
              setSelectedFrameIds(nextFrames);
              setShowBrushSettings(shouldAutoOpenBrushSettings('paste', {
                cardCount: nextCardIds.size,
                frameCount: 0,
                drawingCount: nextShapeIds.size + nextStrokeIds.size,
              }));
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
          const fitted = measureMarkdownTableCard(markdownContent, { gap: cardVisualGapRef.current });
          const newItem = normalizeSecretItem({
            id: crypto.randomUUID(),
            label: '',
            value: markdownContent,
            type: 'text' as ItemType,
            isNew: false,
            width: fitted?.width ?? Math.max(dim.w, 480),
            height: fitted?.height ?? dim.h,
          });
          commitPaste([newItem]);
          return;
        }

        const items = e.clipboardData?.items;
        const fileImages = Array.from(items || [])
          .filter(item => item.type.startsWith('image/'))
          .map(item => item.getAsFile())
          .filter((file): file is File => Boolean(file));

        const htmlImages = extractImageCardsFromHtml(html);
        const plainCards = extractCardsFromPlainText(text).map(draft => (
          draft.cardType === 'link' && !draft.title && html
            ? { ...draft, title: extractLinkTitleFromHtml(html, draft.content) }
            : draft
        ));
        const draftCards = dedupeClipboardDrafts([
          ...htmlImages,
          ...plainCards,
        ]);

        if (draftCards.length === 0 && fileImages.length === 0) return;

        e.preventDefault();

        const readFileAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });

        // 加载图片获取实际宽高，截图粘贴后保持原始尺寸（类似 PixPin）
        const getImageNaturalSize = (src: string) => new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
          img.onerror = () => resolve(getDefaultCardSize('image'));
          img.src = src;
        });

        Promise.all(fileImages.map(readFileAsDataUrl))
          .then(async (rawImageDataUrls) => {
            const imageDataUrls = window.electronAPI?.saveImageAsset
              ? await Promise.all(rawImageDataUrls.map(url => window.electronAPI!.saveImageAsset!(url).catch(() => url)))
              : rawImageDataUrls;
            const relatedDrafts = imageDataUrls.length === 1
              ? draftCards.filter(draft => {
                if (htmlImages.length === 1) return draft.cardType === 'text' || draft.content !== htmlImages[0].content;
                return draft.cardType !== 'image' || draft.content !== text.trim();
              })
              : draftCards;
            const allDrafts = dedupeClipboardDrafts([
              ...imageDataUrls.map(content => ({ cardType: 'image' as const, content, title: htmlImages.length === 1 ? htmlImages[0].title : undefined })),
              ...relatedDrafts,
            ]);

            if (allDrafts.length === 0) return;

            // 对 image 类型的 draft 预先获取实际图片尺寸
            const sizes = await Promise.all(
              allDrafts.map(draft =>
                draft.cardType === 'image' && draft.content
                  ? getImageNaturalSize(draft.content)
                  : Promise.resolve(getDefaultCardSize(draft.cardType))
              )
            );

            const newItems = allDrafts.map((draft, index) => {
              const dim = sizes[index];
              return normalizeSecretItem({
                id: crypto.randomUUID(),
                label: draft.title || '',
                value: draft.content,
                type: draft.cardType,
                x: index * GRID_STEP,
                y: index * GRID_STEP,
                isNew: false,
                width: dim.w,
                // link 卡片不存固定高度，让内容自适应紧密包裹
                height: draft.cardType === 'link' ? undefined : dim.h,
              });
            });

            commitPaste(newItems);
          })
          .catch(err => {
            console.warn('Failed to paste clipboard content:', err);
          });
      };
      window.addEventListener('paste', handlePaste);
      return () => window.removeEventListener('paste', handlePaste);
    }, [viewMode, onAddItem, onAddItems, setDrawingData, getViewportCenterCanvasPoint, screenToCanvasPoint]);
}
