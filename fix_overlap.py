import re

with open("components/ItemCard.tsx", "r", encoding="utf-8") as f:
    content = f.read()

# 1. Disable real-time grid snapping during the drag-and-drop movement
pattern_onMove_snap = r"""            if \(snapMode\) \{
                newX = snapToGrid\(newX\);
                newY = snapToGrid\(newY\);
            \}"""

replacement_onMove_snap = """            // if (snapMode) {
            //     newX = snapToGrid(newX);
            //     newY = snapToGrid(newY);
            // }"""

content = re.sub(pattern_onMove_snap, replacement_onMove_snap, content)

# 2. Add overlap detection and snapping on mouse release (onUp)
pattern_onUp = r"""            if \(isDraggingRef\.current && dragStartRef\.current\) \{
                const finalX = x\.get\(\);
                const finalY = y\.get\(\);

                if \(onUpdateMultiple\) \{
                    onUpdateMultiple\(finalX - dragStartRef\.current\.ix, finalY - dragStartRef\.current\.iy\);
                \} else if \(onUpdate\) \{
                    onUpdate\(\{ x: finalX, y: finalY \}\);
                \}"""

replacement_onUp = """            if (isDraggingRef.current && dragStartRef.current) {
                let finalX = x.get();
                let finalY = y.get();

                if (snapMode) {
                    finalX = snapToGrid(finalX);
                    finalY = snapToGrid(finalY);
                }

                if (allItems) {
                    const getCardRect = (i: any, curX: number, curY: number) => {
                        let w = i.width;
                        let h = i.height;
                        if (i.type === 'mindmap') {
                            const s = getMindmapNodeSize(i);
                            w = s.w; h = s.h;
                        } else {
                            if (!w) w = i.type === 'text' ? 400 : i.type === 'password' ? 280 : i.type === 'image' ? 280 : i.type === 'todo' ? 260 : i.type === 'link' ? 280 : 280;
                            if (!h) h = i.type === 'text' ? 400 : i.type === 'password' ? 140 : i.type === 'image' ? 200 : i.type === 'todo' ? 160 : i.type === 'link' ? 180 : 200;
                        }
                        return { x: curX, y: curY, w, h };
                    };

                    const checkOverlap = (r1: any, r2: any) => {
                        return r1.x < r2.x + r2.w &&
                               r1.x + r1.w > r2.x &&
                               r1.y < r2.y + r2.h &&
                               r1.y + r1.h > r2.y;
                    };

                    let draggingIds = new Set([item.id]);
                    const myRect = getCardRect(item, finalX, finalY);

                    const isOccupied = (testRect: any) => {
                        return allItems.some((i: any) => {
                            if (draggingIds.has(i.id)) return false;
                            const iRect = getCardRect(i, i.x || 0, i.y || 0);
                            return checkOverlap(testRect, iRect);
                        });
                    };

                    if (isOccupied(myRect)) {
                        let spiralStep = 20;
                        let layer = 0;
                        let found = false;
                        let bestX = finalX;
                        let bestY = finalY;

                        while (!found && layer < 150) {
                            layer++;
                            for (let dx = -layer; dx <= layer; dx++) {
                                for (let dy = -layer; dy <= layer; dy++) {
                                    if (Math.abs(dx) !== layer && Math.abs(dy) !== layer) continue;
                                    const testX = finalX + dx * spiralStep;
                                    const testY = finalY + dy * spiralStep;
                                    const testRect = { ...myRect, x: testX, y: testY };
                                    if (!isOccupied(testRect)) {
                                        bestX = testX;
                                        bestY = testY;
                                        found = true;
                                        break;
                                    }
                                }
                                if (found) break;
                            }
                        }
                        finalX = bestX;
                        finalY = bestY;
                    }
                }

                x.set(finalX);
                y.set(finalY);

                if (onUpdateMultiple) {
                    onUpdateMultiple(finalX - dragStartRef.current.ix, finalY - dragStartRef.current.iy);
                } else if (onUpdate) {
                    onUpdate({ x: finalX, y: finalY });
                }"""

if re.search(pattern_onUp, content):
    content = re.sub(pattern_onUp, replacement_onUp, content)
    with open("components/ItemCard.tsx", "w", encoding="utf-8") as f:
        f.write(content)
    print("Success")
else:
    print("Failed to match pattern")
