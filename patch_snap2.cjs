const fs = require('fs');
let code = fs.readFileSync('components/ItemCard.tsx', 'utf8');

// Find the entire DraggableItem component and replace it
const startMarker = 'export const DraggableItem = (';
const startIdx = code.indexOf(startMarker);
if (startIdx === -1) { console.log('FAIL: cannot find DraggableItem'); process.exit(1); }

// Find the end - look for the closing of the component (last }; before end of file)
const endMarker = '\n};\n';
let endIdx = code.lastIndexOf(endMarker);
if (endIdx === -1) { console.log('FAIL: cannot find end'); process.exit(1); }
endIdx += endMarker.length;

const newComponent = `export const DraggableItem = ({ item, isSelected, onSelect, onUpdate, onAddChild, onAddSibling, group, selectedIds, onUpdateMultiple, handleCopy, onDeleteItem, allItems, onSetGuides, canvasScale = 1, onDragStart }: any) => {
    const x = useMotionValue(item.x || 0);
    const y = useMotionValue(item.y || 0);
    const isDraggingRef = useRef(false);
    const dragStartRef = useRef<{ mx: number; my: number; ix: number; iy: number } | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [snapGlow, setSnapGlow] = useState<'left'|'right'|'top'|'bottom'|null>(null);
    const CARD_WIDTH = item.type === 'mindmap' ? 192 : 256;
    const CARD_H = item.type === 'mindmap' ? 44 : 120;
    const SNAP_GAP = 10;       // minimum gap between cards
    const SNAP_DETECT = 25;    // proximity detection range for glow
    const OVERLAP_LIMIT = 0.3; // if overlap > 30% of card area, don't snap

    useEffect(() => {
        if (!isDraggingRef.current) {
            x.set(item.x || 0);
            y.set(item.y || 0);
        }
    }, [item.x, item.y, x, y]);

    // Compute overlap ratio between two rectangles
    const getOverlapRatio = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) => {
        const ox = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
        const oy = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
        const overlapArea = ox * oy;
        const myArea = aw * ah;
        return myArea > 0 ? overlapArea / myArea : 0;
    };

    // Find best snap target for release
    const findSnapTarget = (cx: number, cy: number) => {
        if (!allItems || (isSelected && selectedIds && selectedIds.size > 1)) return null;
        let bestSnap: { x: number; y: number; side: string } | null = null;
        let bestDist = Infinity;

        for (const other of allItems) {
            if (other.id === item.id) continue;
            const ow = other.type === 'mindmap' ? 192 : 256;
            const oh = other.type === 'mindmap' ? 44 : 120;
            const oL = other.x || 0, oR = oL + ow, oT = other.y || 0, oB = oT + oh;

            // Check overlap - if too much, skip this card for snapping
            const overlap = getOverlapRatio(cx, cy, CARD_WIDTH, CARD_H, oL, oT, ow, oh);
            if (overlap > OVERLAP_LIMIT) continue;

            // Check if vertically overlapping (cards are side by side)
            const vOverlap = Math.min(cy + CARD_H, oB) - Math.max(cy, oT);
            // Check if horizontally overlapping (cards are stacked)
            const hOverlap = Math.min(cx + CARD_WIDTH, oR) - Math.max(cx, oL);

            if (vOverlap > 10) { // cards have vertical overlap => side-by-side snap candidate
                // My right edge near other left edge
                const distRL = Math.abs((cx + CARD_WIDTH) - oL);
                if (distRL < SNAP_DETECT && distRL < bestDist) {
                    bestDist = distRL;
                    bestSnap = { x: oL - SNAP_GAP - CARD_WIDTH, y: cy, side: 'right' };
                }
                // My left edge near other right edge
                const distLR = Math.abs(cx - oR);
                if (distLR < SNAP_DETECT && distLR < bestDist) {
                    bestDist = distLR;
                    bestSnap = { x: oR + SNAP_GAP, y: cy, side: 'left' };
                }
            }

            if (hOverlap > 10) { // cards have horizontal overlap => stacked snap candidate
                // My bottom near other top
                const distBT = Math.abs((cy + CARD_H) - oT);
                if (distBT < SNAP_DETECT && distBT < bestDist) {
                    bestDist = distBT;
                    bestSnap = { x: cx, y: oT - SNAP_GAP - CARD_H, side: 'bottom' };
                }
                // My top near other bottom
                const distTB = Math.abs(cy - oB);
                if (distTB < SNAP_DETECT && distTB < bestDist) {
                    bestDist = distTB;
                    bestSnap = { x: cx, y: oB + SNAP_GAP, side: 'top' };
                }
            }
        }
        return bestSnap;
    };

    const handlePointerDown = useCallback((e: React.PointerEvent) => {
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

        if (!isSelected) {
            onSelect(item.id, e.shiftKey);
        }
        e.stopPropagation();
        e.nativeEvent.stopPropagation();

        isDraggingRef.current = false;
        dragStartRef.current = { mx: e.clientX, my: e.clientY, ix: x.get(), iy: y.get() };
        if (onDragStart) onDragStart();
        document.body.style.userSelect = 'none';

        const onMove = (ev: PointerEvent) => {
            if (!dragStartRef.current) return;
            const { mx, my, ix, iy } = dragStartRef.current;
            const dx = (ev.clientX - mx) / canvasScale;
            const dy = (ev.clientY - my) / canvasScale;

            if (!isDraggingRef.current) {
                if (Math.abs(ev.clientX - mx) > 3 || Math.abs(ev.clientY - my) > 3) {
                    isDraggingRef.current = true;
                    setIsDragging(true);
                } else {
                    return;
                }
            }

            let newX = ix + dx;
            let newY = iy + dy;
            newX = Math.max(0, Math.min(CANVAS_SIZE - CARD_WIDTH, newX));
            newY = Math.max(0, Math.min(CANVAS_SIZE - 200, newY));

            // --- Proximity detection: show guides + glow (no snapping during drag) ---
            const newGuides: {type:'h'|'v'; pos:number}[] = [];
            let glowDir: 'left'|'right'|'top'|'bottom'|null = null;

            if (allItems && !(isSelected && selectedIds && selectedIds.size > 1)) {
                const snap = findSnapTarget(newX, newY);
                if (snap) {
                    glowDir = snap.side as any;
                    if (snap.side === 'right' || snap.side === 'left') {
                        newGuides.push({ type: 'v', pos: snap.side === 'right' ? snap.x + CARD_WIDTH + SNAP_GAP/2 : snap.x - SNAP_GAP/2 });
                    } else {
                        newGuides.push({ type: 'h', pos: snap.side === 'bottom' ? snap.y + CARD_H + SNAP_GAP/2 : snap.y - SNAP_GAP/2 });
                    }
                }
            }

            setSnapGlow(glowDir);
            if (onSetGuides) onSetGuides(newGuides);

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

                // --- Snap on release ---
                if (!(isSelected && selectedIds && selectedIds.size > 1)) {
                    const snap = findSnapTarget(finalX, finalY);
                    if (snap) {
                        finalX = snap.x;
                        finalY = snap.y;
                        x.set(finalX);
                        y.set(finalY);
                    }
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
    }, [item, isSelected, onSelect, x, y, canvasScale, allItems, selectedIds, onUpdate, onUpdateMultiple, onSetGuides, CARD_WIDTH, CARD_H]);

    // Glow style based on snap direction
    const glowStyle: React.CSSProperties = {};
    if (snapGlow && isDragging) {
        const glowColor = 'rgba(59, 130, 246, 0.6)';
        const spread = '0 0 12px 3px';
        if (snapGlow === 'right')  glowStyle.boxShadow = \`\${spread} \${glowColor}, inset -4px 0 8px -4px \${glowColor}\`;
        if (snapGlow === 'left')   glowStyle.boxShadow = \`\${spread} \${glowColor}, inset 4px 0 8px -4px \${glowColor}\`;
        if (snapGlow === 'bottom') glowStyle.boxShadow = \`\${spread} \${glowColor}, inset 0 -4px 8px -4px \${glowColor}\`;
        if (snapGlow === 'top')    glowStyle.boxShadow = \`\${spread} \${glowColor}, inset 0 4px 8px -4px \${glowColor}\`;
    }

    return (
        <motion.div
            style={{ x, y, position: 'absolute', touchAction: 'none', ...glowStyle, borderRadius: snapGlow && isDragging ? '12px' : undefined, transition: snapGlow ? 'box-shadow 0.15s ease' : 'none' }}
            animate={isDragging ? { scale: 1.02 } : { scale: 1 }}
            transition={{ scale: { type: 'spring', stiffness: 400, damping: 25 } }}
            onPointerDown={handlePointerDown}
            onMouseDown={(e) => {
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
            }}
            onTouchStart={(e) => {
                e.stopPropagation();
                e.nativeEvent.stopPropagation();
            }}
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
console.log('SUCCESS: DraggableItem rewritten with smart snap system');
