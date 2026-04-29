import re

with open("components/ItemCard.tsx", "r", encoding="utf-8") as f:
    content = f.read()

# 1. 导入 GRID_STEP
if "GRID_STEP" not in content[:1000]:
    content = content.replace(
        "import { CARD_FRAME_MARGIN, getCanvasCardShellSize, getMindmapNodeSize, snapToGrid } from '../boardLayout';",
        "import { CARD_FRAME_MARGIN, getCanvasCardShellSize, getMindmapNodeSize, snapToGrid, GRID_STEP } from '../boardLayout';"
    )

# 2. 修改 MTV 推挤逻辑，将最小距离设为 GRID_STEP
pattern = r"""                    // Minimum Translation Vector \(MTV\) approach
                    let overlaps = allItems\.filter\(\(i: any\) => \{
                        if \(draggingIds\.has\(i\.id\)\) return false;
                        return checkOverlap\(myRect, getCardRect\(i, i\.x \|\| 0, i\.y \|\| 0\)\);
                    \}\);

                    let iterations = 0;
                    while \(overlaps\.length > 0 && iterations < 5\) \{
                        const target = getCardRect\(overlaps\[0\], overlaps\[0\]\.x \|\| 0, overlaps\[0\]\.y \|\| 0\);

                        const gap = snapMode \? 20 : 10;
                        
                        const pushUp = target\.y - myRect\.h - myRect\.y - gap;
                        const pushDown = target\.y \+ target\.h - myRect\.y \+ gap;
                        const pushLeft = target\.x - myRect\.w - myRect\.x - gap;
                        const pushRight = target\.x \+ target\.w - myRect\.x \+ gap;"""

replacement = """                    const MIN_GAP = GRID_STEP; // 竖排和横排的最小距离

                    // 修改重叠检测，把最小距离考虑进去
                    const checkOverlapWithGap = (r1: any, r2: any) => {
                        return r1.x < r2.x + r2.w + MIN_GAP &&
                               r1.x + r1.w + MIN_GAP > r2.x &&
                               r1.y < r2.y + r2.h + MIN_GAP &&
                               r1.y + r1.h + MIN_GAP > r2.y;
                    };

                    // Minimum Translation Vector (MTV) approach
                    let overlaps = allItems.filter((i: any) => {
                        if (draggingIds.has(i.id)) return false;
                        return checkOverlapWithGap(myRect, getCardRect(i, i.x || 0, i.y || 0));
                    });

                    let iterations = 0;
                    while (overlaps.length > 0 && iterations < 5) {
                        const target = getCardRect(overlaps[0], overlaps[0].x || 0, overlaps[0].y || 0);

                        const gap = MIN_GAP;
                        
                        const pushUp = target.y - myRect.h - myRect.y - gap;
                        const pushDown = target.y + target.h - myRect.y + gap;
                        const pushLeft = target.x - myRect.w - myRect.x - gap;
                        const pushRight = target.x + target.w - myRect.x + gap;"""

if re.search(pattern, content):
    content = re.sub(pattern, replacement, content)
    
    # 替换后面的那个 checkOverlap 为 checkOverlapWithGap，以使用相同的逻辑
    content = content.replace(
        "return checkOverlap(myRect, getCardRect(i, i.x || 0, i.y || 0));",
        "return checkOverlapWithGap(myRect, getCardRect(i, i.x || 0, i.y || 0));"
    )
    
    with open("components/ItemCard.tsx", "w", encoding="utf-8") as f:
        f.write(content)
    print("Success")
else:
    print("Failed to match pattern")
