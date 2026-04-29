import re

with open("components/ItemCard.tsx", "r", encoding="utf-8") as f:
    content = f.read()

pattern = r"""                    if \(isOccupied\(myRect\)\) \{
                        let spiralStep = 20;
                        let layer = 0;
                        let found = false;
                        let bestX = finalX;
                        let bestY = finalY;

                        while \(!found && layer < 150\) \{
                            layer\+\+;
                            for \(let dx = -layer; dx <= layer; dx\+\+\) \{
                                for \(let dy = -layer; dy <= layer; dy\+\+\) \{
                                    if \(Math\.abs\(dx\) !== layer && Math\.abs\(dy\) !== layer\) continue;
                                    const testX = finalX \+ dx \* spiralStep;
                                    const testY = finalY \+ dy \* spiralStep;
                                    const testRect = \{ \.\.\.myRect, x: testX, y: testY \};
                                    if \(!isOccupied\(testRect\)\) \{
                                        bestX = testX;
                                        bestY = testY;
                                        found = true;
                                        break;
                                    \}
                                \}
                                if \(found\) break;
                            \}
                        \}
                        finalX = bestX;
                        finalY = bestY;
                    \}"""

replacement = """                    // Minimum Translation Vector (MTV) approach
                    let overlaps = allItems.filter((i: any) => {
                        if (draggingIds.has(i.id)) return false;
                        return checkOverlap(myRect, getCardRect(i, i.x || 0, i.y || 0));
                    });

                    let iterations = 0;
                    while (overlaps.length > 0 && iterations < 5) {
                        const target = getCardRect(overlaps[0], overlaps[0].x || 0, overlaps[0].y || 0);

                        const gap = snapMode ? 20 : 10;
                        
                        const pushUp = target.y - myRect.h - myRect.y - gap;
                        const pushDown = target.y + target.h - myRect.y + gap;
                        const pushLeft = target.x - myRect.w - myRect.x - gap;
                        const pushRight = target.x + target.w - myRect.x + gap;

                        const moves = [
                            { dx: 0, dy: pushUp },
                            { dx: 0, dy: pushDown },
                            { dx: pushLeft, dy: 0 },
                            { dx: pushRight, dy: 0 }
                        ];

                        moves.sort((a, b) => (Math.abs(a.dx) + Math.abs(a.dy)) - (Math.abs(b.dx) + Math.abs(b.dy)));
                        const bestMove = moves[0];

                        myRect.x += bestMove.dx;
                        myRect.y += bestMove.dy;

                        if (snapMode) {
                            myRect.x = snapToGrid(myRect.x);
                            myRect.y = snapToGrid(myRect.y);
                        }

                        overlaps = allItems.filter((i: any) => {
                            if (draggingIds.has(i.id)) return false;
                            return checkOverlap(myRect, getCardRect(i, i.x || 0, i.y || 0));
                        });
                        iterations++;
                    }

                    // 如果推了5次还是重叠，干脆回到原点，防止乱跑
                    if (overlaps.length > 0) {
                        finalX = dragStartRef.current.ix;
                        finalY = dragStartRef.current.iy;
                    } else {
                        finalX = myRect.x;
                        finalY = myRect.y;
                    }"""

if re.search(pattern, content):
    content = re.sub(pattern, replacement, content)
    with open("components/ItemCard.tsx", "w", encoding="utf-8") as f:
        f.write(content)
    print("Success")
else:
    print("Failed to match pattern")
