const fs = require('fs');
let code = fs.readFileSync('components/ItemCard.tsx', 'utf8');

const startMarker = 'export const DraggableItem = (';
const startIdx = code.indexOf(startMarker);
if (startIdx === -1) { console.log('FAIL: cannot find DraggableItem'); process.exit(1); }

const endMarker = '\n};\n';
let endIdx = code.lastIndexOf(endMarker);
if (endIdx === -1) { console.log('FAIL: cannot find end'); process.exit(1); }
endIdx += endMarker.length;

const newComponent = `export const DraggableItem = ({ item, isSelected, onSelect, onUpdate, onAddChild, onAddSibling, group, selectedIds, onUpdateMultiple, handleCopy, onDeleteItem, allItems, onSetGuides, canvasScale = 1, onDragStart, snapMode = false }: any) => {
    const x = useMotionValue(item.x || 0);
    const y = useMotionValue(item.y || 0);
    const isDraggingRef = useRef(false);
    const dragStartRef = useRef<{ mx: number; my: number; ix: number; iy: number } | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [snapGlow, setSnapGlow] = useState<'left'|'right'|'top'|'bottom'|null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const SNAP_GAP = 10;
    const SNAP_DETECT = 30;

    useEffect(() => {
        if (!isDraggingRef.current) {
            x.set(item.x || 0);
            y.set(item.y || 0);
        }
    }, [item.x, item.y, x, y]);

    // Get real DOM dimensions of this card
    const getMySize = () => {
        if (containerRef.current) {
            return { w: containerRef.current.offsetWidth, h: containerRef.current.offsetHeight };
        }
        // fallback estimates per type
        const w = item.type === 'mindmap' ? 200 : item.type === 'code' ? 320 : 280;
        const h = item.type === 'mindmap' ? 50 : 130;
        return { w, h };
    };

    // Get size for another card (we don't have its ref, use type-based estimates)
    const getOtherSize = (other: any) => {
        switch (other.type) {
            case 'mindmap':   return { w: 200, h: 50 };
            case 'code':      return { w: 320, h: 120 };
            case 'note':      return { w: 260, h: 180 };
            case 'image':     return { w: 280, h: 200 };
            case 'password':  return { w: 280, h: 140 };
            case 'link':      return { w: 280, h: 100 };
            default:          return { w: 280, h: 110 }; // text
        }
    };

    // Compute snap target from current position
    const computeSnap = (cx: number, cy: number) => {
        if (!allItems || !snapMode) return { snapX: cx, snapY: cy, glow: null as string | null, guides: [] as any[] };
        if (isSelected && selectedIds && selectedIds.size > 1) return { snapX: cx, snapY: cy, glow: null, guides: [] };

        const { w: myW, h: myH } = getMySize();
        let snapX = cx, snapY = cy;
        let bestDistH = Infinity, bestDistV = Infinity;
        let glow: string | null = null;
        const guides: {type:'h'|'v'; pos:number}[] = [];
        const myR = cx + myW, myB = cy + myH;

        for (const other of allItems) {
            if (other.id === item.id) continue;
            const { w: ow, h: oh } = getOtherSize(other);
            const oL = other.x || 0, oR = oL + ow, oT = other.y || 0, oB = oT + oh;

            // Vertical overlap => side-by-side candidates
            const vOverlap = Math.min(cy + myH, oB) - Math.max(cy, oT);
            if (vOverlap > 5) {
                const d1 = Math.abs(myR - oL);
                if (d1 < SNAP_DETECT && d1 < bestDistH) {
                    bestDistH = d1;
                    snapX = oL - SNAP_GAP - myW;
                    glow = 'right';
                    guides.push({ type: 'v', pos: oL - SNAP_GAP / 2 });
                }
                const d2 = Math.abs(cx - oR);
                if (d2 < SNAP_DETECT && d2 < bestDistH) {
                    bestDistH = d2;
                    snapX = oR + SNAP_GAP;
                    glow = 'left';
                    guides.push({ type: 'v', pos: oR + SNAP_GAP / 2 });
                }
                // Left-edge alignment
                if (Math.abs(cx - oL) < 8) { snapX = oL; guides.push({ type: 'v', pos: oL }); }
            }

            // Horizontal overlap => stacked candidates
            const hOverlap = Math.min(cx + myW, oR) - Math.max(cx, oL);
            if (hOverlap > 5) {
                const d3 = Math.abs(myB - oT);
                if (d3 < SNAP_DETECT && d3 < bestDistV) {
                    bestDistV = d3;
                    snapY = oT - SNAP_GAP - myH;
                    glow = 'bottom';
                    guides.push({ type: 'h', pos: oT - SNAP_GAP / 2 });
                }
                const d4 = Math.abs(cy - oB);
                if (d4 < SNAP_DETECT && d4 < bestDistV) {
                    bestDistV = d4;
                    snapY = oB + SNAP_GAP;
                    glow = 'top';
                    guides.push({ type: 'h', pos: oB + SNAP_GAP / 2 });
                }
                // Top-edge alignment
                if (Math.abs(cy - oT) < 8) { snapY = oT; guides.push({ type: 'h', pos: oT }); }
            }
        }
        return { snapX, snapY, glow, guides };
    };

    // Prevent overlap: push card out of all other cards
    const preventOverlap = (cx: number, cy: number): { x: number; y: number } => {
        if (!allItems || !snapMode) return { x: cx, y: cy };
        const { w: myW, h: myH } = getMySize();
        let px = cx, py = cy;
        for (const other of allItems) {
            if (other.id === item.id) continue;
            const { w: ow, h: oh } = getOtherSize(other);
            const oL = other.x || 0, oT = other.y || 0;
            const oR = oL + ow, oB = oT + oh;
            const overlapX = Math.min(px + myW, oR) - Math.max(px, oL);
            const overlapY = Math.min(py + myH, oB) - Math.max(py, oT);
            if (overlapX > 0 && overlapY > 0) {
                const pushLeft  = (px + myW) - oL + SNAP_GAP;
                const pushRight = oR - px + SNAP_GAP;
                const pushUp    = (py + myH) - oT + SNAP_GAP;
                const pushDown  = oB - py + SNAP_GAP;
                const minPush   = Math.min(pushLeft, pushRight, pushUp, pushDown);
                if      (minPush === pushLeft)  px -= pushLeft;
                else if (minPush === pushRight) px += pushRight;
                else if (minPush === pushUp)    py -= pushUp;
                else                            py += pushDown;
            }
        }
        return { x: px, y: py };
    };

    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

        if (!isSelected) onSelect(item.id, e.shiftKey);
        e.stopPropagation();
        e.nativeEvent.stopPropagation();

        isDraggingRef.current = false;
        dragStartRef.current = { mx: e.clientX, my: e.clientY, ix: x.get(), iy: y.get() };
        if (onDragStart) onDragStart();
        document.body.style.userSelect = 'none';

        const { w: myW } = getMySize();

        const onMove = (ev: PointerEvent) => {
            if (!dragStartRef.current) return;
            const { mx, my, ix, iy } = dragStartRef.current;
            const dx = (ev.clientX - mx) / canvasScale;
            const dy = (ev.clientY - my) / canvasScale;

            if (!isDraggingRef.current) {
                if (Math.abs(ev.clientX - mx) > 3 || Math.abs(ev.clientY - my) > 3) {
                    isDraggingRef.current = true;
                    setIsDragging(true);
                } else return;
            }

            let newX = Math.max(0, Math.min(CANVAS_SIZE - myW, ix + dx));
            let newY = Math.max(0, Math.min(CANVAS_SIZE - 200, iy + dy));

            if (snapMode) {
                const { glow, guides } = computeSnap(newX, newY);
                setSnapGlow(glow as any);
                if (onSetGuides) onSetGuides(guides);
            } else {
                setSnapGlow(null);
                if (onSetGuides) onSetGuides([]);
            }

            x.set(newX);
            y.set(newY);

            if (isDraggingRef.current) {
                if (isSelected && selectedIds && selectedIds.size > 1 && onUpdateMultiple) {
                    onUpdateMultiple(newX - dragStartRef.current.ix, newY - dragStartRef.current.iy);
                } else if (onUpdate) {
                    onUpdate({ x: newX, y: newY });
                }
            }
        };

        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);

            if (isDraggingRef.current && dragStartRef.current) {
                let finalX = x.get();
                let finalY = y.get();

                if (snapMode && !(isSelected && selectedIds && selectedIds.size > 1)) {
                    const { snapX, snapY } = computeSnap(finalX, finalY);
                    finalX = snapX;
                    finalY = snapY;
                    const pushed = preventOverlap(finalX, finalY);
                    finalX = pushed.x;
                    finalY = pushed.y;
                    x.set(finalX);
                    y.set(finalY);
                }

                if (isSelected && selectedIds && selectedIds.size > 1 && onUpdateMultiple) {
                    onUpdateMultiple(finalX - dragStartRef.current.ix, finalY - dragStartRef.current.iy);
                } else if (onUpdate) {
                    onUpdate({ x: finalX, y: finalY });
                }
            }

            isDraggingRef.current = false;
            dragStartRef.current = null;
            setIsDragging(false);
            setSnapGlow(null);
            if (onSetGuides) onSetGuides([]);
            document.body.style.userSelect = '';
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [item, isSelected, onSelect, x, y, canvasScale, allItems, selectedIds, onUpdate, onUpdateMultiple, onSetGuides, snapMode]);

    const glowStyle: React.CSSProperties = {};
    if (snapGlow && isDragging) {
        const c = 'rgba(59, 130, 246, 0.65)';
        if (snapGlow === 'right')  glowStyle.boxShadow = \`0 0 16px 4px \${c}, inset -5px 0 12px -5px \${c}\`;
        if (snapGlow === 'left')   glowStyle.boxShadow = \`0 0 16px 4px \${c}, inset 5px 0 12px -5px \${c}\`;
        if (snapGlow === 'bottom') glowStyle.boxShadow = \`0 0 16px 4px \${c}, inset 0 -5px 12px -5px \${c}\`;
        if (snapGlow === 'top')    glowStyle.boxShadow = \`0 0 16px 4px \${c}, inset 0 5px 12px -5px \${c}\`;
    }

    return (
        <motion.div
            ref={containerRef}
            style={{ x, y, position: 'absolute', touchAction: 'none', ...glowStyle, borderRadius: snapGlow && isDragging ? '14px' : undefined, transition: snapGlow ? 'box-shadow 0.12s ease' : 'none' }}
            animate={isDragging ? { scale: 1.02 } : { scale: 1 }}
            transition={{ scale: { type: 'spring', stiffness: 400, damping: 25 } }}
            onPointerDown={handlePointerDown}
            onMouseDown={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
            onTouchStart={(e) => { e.stopPropagation(); e.nativeEvent.stopPropagation(); }}
            className={\` \${isDragging ? 'z-30' : 'z-10'} hover:z-20 nodrag \${isSelected ? 'ring-2 ring-primary ring-offset-1 ring-offset-background rounded-xl' : ''}\`}
        >
            <ItemCard 
                item={item} 
                onCopy={handleCopy} 
                onDelete={() => onDeleteItem(item.id)}
                onUpdate={(updates) => onUpdate(updates)}
                isGridView={true}
                isCanvasView={true}
                onAddChild={onAddChild}
                onAddSibling={onAddSibling}
            />
        </motion.div>
    );
};
`;

code = code.substring(0, startIdx) + newComponent + '\n';
fs.writeFileSync('components/ItemCard.tsx', code);
console.log('SUCCESS');
