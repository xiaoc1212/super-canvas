import type { Project } from './types';

export const SHOWCASE_DEMO_PROJECT: Project = {
  "id": "proj-showcase-demo-v1",
  "name": "超级画板 · 产品演示",
  "icon": "Palette",
  "checked": false,
  "groups": [
    {
      "id": "grp-product-intro-main",
      "name": "认识超级画板 · 产品与功能演示",
      "icon": "Rocket",
      "favorite": true,
      "groupType": "project",
      "nodeType": "canvas",
      "checked": false,
      "description": "",
      "items": [
        {
          "id": "pd-intro-note",
          "type": "text",
          "label": "旅行笔记",
          "value": "## 周末去山里\n搭第一班缆车，沿湖走到松林。给每一站拍一张照片，做成寄给朋友的明信片。\n\n> 想拍下雾刚散开的那一刻。\n\n**随身带上**　相机、备用电池、邮票。",
          "x": 6690,
          "y": 7257,
          "width": 400,
          "height": 261
        },
        {
          "id": "pd-checklist",
          "type": "todo",
          "label": "动手试试",
          "value": "- [ ] 双击左边的笔记，补一件行李\n- [ ] 拖动一张链接卡片\n- [ ] 按 T，在空白处写标题\n- [ ] 展开下方导图的隐藏分支\n- [ ] 双击文件夹，打开专题",
          "x": 7108,
          "y": 7257,
          "width": 400,
          "height": 261
        },
        {
          "id": "board-card-grp-product-sub-markdown",
          "type": "board",
          "label": "富文本与代码",
          "value": "",
          "linkedGroupId": "grp-product-sub-markdown",
          "x": 7560,
          "y": 7066,
          "width": 104,
          "height": 96
        },
        {
          "id": "board-card-grp-product-sub-media",
          "type": "board",
          "label": "图库与书签墙",
          "value": "",
          "linkedGroupId": "grp-product-sub-media",
          "x": 7684,
          "y": 7066,
          "width": 104,
          "height": 96
        },
        {
          "id": "board-card-grp-product-sub-safety",
          "type": "board",
          "label": "快捷键与安全",
          "value": "",
          "linkedGroupId": "grp-product-sub-safety",
          "x": 7808,
          "y": 7066,
          "width": 104,
          "height": 96
        },
        {
          "id": "mm-prod-1",
          "type": "mindmap",
          "label": "",
          "value": "山野来信",
          "x": 7116,
          "y": 7705,
          "isNew": false
        },
        {
          "id": "mm-prod-2",
          "type": "mindmap",
          "label": "",
          "value": "收集灵感",
          "parentId": "mm-prod-1",
          "x": 6912,
          "y": 7630,
          "isNew": false,
          "mindmapSide": "left"
        },
        {
          "id": "mm-prod-3",
          "type": "mindmap",
          "label": "",
          "value": "拖入照片",
          "parentId": "mm-prod-2",
          "x": 6708,
          "y": 7590,
          "isNew": false
        },
        {
          "id": "mm-prod-4",
          "type": "mindmap",
          "label": "",
          "value": "粘贴网址",
          "parentId": "mm-prod-2",
          "x": 6708,
          "y": 7669,
          "isNew": false
        },
        {
          "id": "mm-prod-5",
          "type": "mindmap",
          "label": "",
          "value": "构思内容",
          "parentId": "mm-prod-1",
          "x": 6912,
          "y": 7788,
          "isNew": false,
          "mindmapSide": "left"
        },
        {
          "id": "mm-prod-6",
          "type": "mindmap",
          "label": "",
          "value": "撰写笔记",
          "parentId": "mm-prod-5",
          "x": 6708,
          "y": 7749,
          "isNew": false
        },
        {
          "id": "mm-prod-7",
          "type": "mindmap",
          "label": "",
          "value": "列出清单",
          "parentId": "mm-prod-5",
          "x": 6708,
          "y": 7828,
          "isNew": false
        },
        {
          "id": "mm-prod-8",
          "type": "mindmap",
          "label": "",
          "value": "整理素材",
          "parentId": "mm-prod-1",
          "x": 7340,
          "y": 7630,
          "isNew": false,
          "mindmapSide": "right"
        },
        {
          "id": "mm-prod-9",
          "type": "mindmap",
          "label": "",
          "value": "框选分组",
          "parentId": "mm-prod-8",
          "x": 7544,
          "y": 7590,
          "isNew": false
        },
        {
          "id": "mm-prod-10",
          "type": "mindmap",
          "label": "",
          "value": "拖入文件夹",
          "parentId": "mm-prod-8",
          "x": 7544,
          "y": 7650,
          "isNew": false
        },
        {
          "id": "mm-prod-11",
          "type": "mindmap",
          "label": "",
          "value": "发布前检查",
          "parentId": "mm-prod-1",
          "x": 7340,
          "y": 7788,
          "isNew": false,
          "mindmapSide": "right",
          "mindmapCollapsed": true
        },
        {
          "id": "mm-prod-12",
          "type": "mindmap",
          "label": "",
          "value": "复制大纲",
          "parentId": "mm-prod-11",
          "x": 7544,
          "y": 7710,
          "isNew": false
        },
        {
          "id": "mm-prod-13",
          "type": "mindmap",
          "label": "",
          "value": "核对署名",
          "parentId": "mm-prod-11",
          "x": 7544,
          "y": 7769,
          "isNew": false
        },
        {
          "id": "mm-prod-14",
          "type": "mindmap",
          "label": "",
          "value": "归档素材",
          "parentId": "mm-prod-11",
          "x": 7544,
          "y": 7828,
          "isNew": false
        },
        {
          "id": "sidebar-todos-grp-product-intro-main",
          "type": "todo",
          "label": "待办事项",
          "value": "",
          "sidebarTodoList": true,
          "x": 7548,
          "y": 7182,
          "width": 484,
          "height": 176
        },
        {
          "id": "board-card-107e77d7-a36c-4e2b-b24b-6ad68cae141b",
          "type": "board",
          "label": "排版练习",
          "value": "",
          "linkedGroupId": "107e77d7-a36c-4e2b-b24b-6ad68cae141b",
          "x": 7932,
          "y": 7066,
          "width": 104,
          "height": 96
        },
        {
          "id": "demo-1",
          "type": "caption",
          "label": "",
          "x": 6685,
          "y": 7010,
          "width": 470,
          "value": "SUPER CANVAS     /     01    画板与卡片",
          "fontSize": 16,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-2",
          "type": "caption",
          "label": "",
          "x": 6680,
          "y": 7049,
          "width": 469,
          "value": "超级画板",
          "fontSize": 80,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 112
        },
        {
          "id": "demo-3",
          "type": "caption",
          "label": "",
          "x": 6685,
          "y": 7163,
          "width": 480,
          "value": "把笔记、清单和资料放在一起。",
          "fontSize": 24,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 39
        },
        {
          "id": "demo-4",
          "type": "caption",
          "label": "",
          "x": 6685,
          "y": 7207,
          "width": 480,
          "value": "试试拖动卡片，或双击标题改字。",
          "fontSize": 16,
          "textTone": "blue",
          "textBold": false,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-5",
          "type": "link",
          "label": "查路线",
          "description": "沿湖步道和缆车站在哪里？",
          "value": "https://www.openstreetmap.org/",
          "compactLink": true,
          "x": 7173,
          "y": 7017,
          "width": 335,
          "height": 98
        },
        {
          "id": "demo-6",
          "type": "link",
          "label": "看天气",
          "description": "出发前确认日出时间和云量。",
          "value": "https://www.windy.com/",
          "compactLink": true,
          "x": 7173,
          "y": 7132,
          "width": 335,
          "height": 98
        },
        {
          "id": "demo-7",
          "type": "caption",
          "label": "",
          "x": 7548,
          "y": 7392,
          "width": 484,
          "value": "文字快捷键",
          "fontSize": 20,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-8",
          "type": "caption",
          "label": "",
          "x": 7548,
          "y": 7434,
          "width": 484,
          "value": "Enter 完成　 Shift + Enter 换行\nEsc 取消编辑　 Ctrl + Z 撤销",
          "fontSize": 16,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 50
        },
        {
          "id": "demo-9",
          "type": "caption",
          "label": "",
          "x": 7730,
          "y": 7546,
          "width": 320,
          "value": "集合提醒",
          "fontSize": 24,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 39
        },
        {
          "id": "demo-10",
          "type": "caption",
          "label": "",
          "x": 7730,
          "y": 7610,
          "width": 320,
          "value": "周六    06:40",
          "fontSize": 32,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 50
        },
        {
          "id": "demo-12",
          "type": "caption",
          "label": "",
          "x": 7730,
          "y": 7683,
          "width": 314,
          "value": "北门缆车站见。\n记得带上相机和车票。",
          "fontSize": 20,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 60
        },
        {
          "id": "demo-13",
          "type": "caption",
          "label": "",
          "x": 7730,
          "y": 7792,
          "width": 322,
          "value": "按 B 圈出重点，按 V 继续整理。",
          "fontSize": 16,
          "textTone": "teal",
          "textBold": false,
          "textAlign": "left",
          "height": 29
        }
      ],
      "canvasFrames": [
        {
          "id": "frame-pd-cards",
          "title": "专题画板    /    双击文件夹打开",
          "x": 7530,
          "y": 7017,
          "width": 520,
          "height": 501,
          "cardIds": [
            "board-card-grp-product-sub-markdown",
            "board-card-grp-product-sub-media",
            "board-card-grp-product-sub-safety",
            "sidebar-todos-grp-product-intro-main",
            "board-card-107e77d7-a36c-4e2b-b24b-6ad68cae141b",
            "demo-7",
            "demo-8"
          ]
        },
        {
          "id": "frame-pd-mind",
          "title": "思维导图    /    Tab 添加子节点，Enter 添加同级，点击 +3 展开",
          "x": 6690,
          "y": 7540,
          "width": 1012,
          "height": 358,
          "cardIds": [
            "mm-prod-1",
            "mm-prod-2",
            "mm-prod-3",
            "mm-prod-4",
            "mm-prod-5",
            "mm-prod-6",
            "mm-prod-7",
            "mm-prod-8",
            "mm-prod-9",
            "mm-prod-10",
            "mm-prod-11",
            "mm-prod-12",
            "mm-prod-13",
            "mm-prod-14"
          ]
        }
      ],
      "strokes": [
        {
          "id": "demo-11",
          "tool": "pen",
          "points": [
            {
              "x": 7912,
              "y": 7613,
              "pressure": 0.55
            },
            {
              "x": 7876,
              "y": 7609,
              "pressure": 0.55
            },
            {
              "x": 7832,
              "y": 7613,
              "pressure": 0.55
            },
            {
              "x": 7810,
              "y": 7624,
              "pressure": 0.55
            },
            {
              "x": 7806,
              "y": 7639,
              "pressure": 0.55
            },
            {
              "x": 7819,
              "y": 7655,
              "pressure": 0.55
            },
            {
              "x": 7853,
              "y": 7662,
              "pressure": 0.55
            },
            {
              "x": 7902,
              "y": 7662,
              "pressure": 0.55
            },
            {
              "x": 7942,
              "y": 7654,
              "pressure": 0.55
            },
            {
              "x": 7965,
              "y": 7642,
              "pressure": 0.55
            },
            {
              "x": 7969,
              "y": 7626,
              "pressure": 0.55
            },
            {
              "x": 7952,
              "y": 7615,
              "pressure": 0.55
            },
            {
              "x": 7915,
              "y": 7610,
              "pressure": 0.55
            },
            {
              "x": 7875,
              "y": 7609,
              "pressure": 0.55
            },
            {
              "x": 7859,
              "y": 7614,
              "pressure": 0.55
            }
          ],
          "color": "#ea580c",
          "size": 4,
          "layer": "front",
          "simulatePressure": false,
          "opacity": 1
        }
      ],
      "shapes": []
    },
    {
      "id": "grp-product-sub-markdown",
      "name": "富文本与代码",
      "parentId": "grp-product-intro-main",
      "color": "#6366F1",
      "groupType": "project",
      "nodeType": "canvas",
      "checked": false,
      "items": [
        {
          "id": "submd-typo",
          "type": "text",
          "label": "",
          "value": "## 06:40　第一班缆车\n\n山脚还在雾里。车厢钻出云层的那一刻，**整片松林都亮了**。我把相机搁在膝上，多看了一会儿。\n\n> 今天想收集三种声音。风过松针、索道轻响，还有踩在碎石上的脚步。\n\n*拍摄备注*　~~正午出发~~　改乘 `06:40` 首班车。",
          "x": 6860,
          "y": 7252,
          "width": 490,
          "height": 252
        },
        {
          "id": "submd-code",
          "type": "text",
          "label": "代码块  ·  统计当前画板的图片",
          "value": "用内置接口读取画板快照。悬停代码块，试试右上角的复制按钮。\n\n```javascript\nconst canvas = window.superCanvasHarness\nconst board = canvas.getSnapshot().activeBoard\n\nif (board) {\n  const count = board.stats.byType.image ?? 0\n  console.log(board.groupName, count)\n}\n```",
          "x": 7368,
          "y": 7252,
          "width": 552,
          "height": 274
        },
        {
          "id": "submd-table",
          "type": "text",
          "label": "分镜表  ·  拍摄清单",
          "value": "| 时间 | 景别 | 画面与声音 |\n| --- | --- | --- |\n| 06:40 | 远景 | 缆车穿过晨雾 |\n| 14:20 | 特写 | 湖畔小径上的脚步 |\n| 20:35 | 近景 | 月光下的松涛 |",
          "x": 6860,
          "y": 7522,
          "width": 490,
          "height": 226
        },
        {
          "id": "pd-rich-note",
          "type": "text",
          "label": "右键这张笔记  ·  选择「转为思维导图」",
          "value": "- 山野来信\n  - 第一幕　乘缆车上山\n  - 第二幕　沿着湖畔散步\n  - 第三幕　在松林里露营\n  - 尾声　寄出三张明信片",
          "x": 7368,
          "y": 7544,
          "width": 552,
          "height": 204
        },
        {
          "id": "demo-14",
          "type": "caption",
          "label": "",
          "x": 6854,
          "y": 7056,
          "width": 500,
          "value": "SUPER CANVAS     /     02",
          "fontSize": 16,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-15",
          "type": "caption",
          "label": "",
          "x": 6852,
          "y": 7092,
          "width": 1060,
          "value": "山野来信",
          "fontSize": 52,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 76
        },
        {
          "id": "demo-16",
          "type": "caption",
          "label": "",
          "x": 6854,
          "y": 7182,
          "width": 1060,
          "value": "双击笔记修改原文。文字、表格、代码和大纲都可以单独拖动。",
          "fontSize": 20,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 34
        }
      ],
      "shapes": [],
      "strokes": [],
      "canvasFrames": [],
      "description": ""
    },
    {
      "id": "grp-product-sub-media",
      "name": "图库与书签墙",
      "parentId": "grp-product-intro-main",
      "color": "#F97316",
      "groupType": "project",
      "nodeType": "canvas",
      "checked": false,
      "items": [
        {
          "id": "submedia-intro",
          "type": "text",
          "label": "",
          "value": "## 从素材到灵感板\n\n**图片**　拖动边角缩放图片，双击查看大图。\n\n**书签**　下方是链接卡片。打开网页需要联网。",
          "x": 6814,
          "y": 7200,
          "width": 320,
          "height": 244
        },
        {
          "id": "submedia-link-1",
          "type": "link",
          "label": "Figma  ·  版式设计",
          "value": "https://www.figma.com",
          "description": "把照片排成一组明信片。",
          "x": 6814,
          "y": 7532,
          "width": 265,
          "height": 160
        },
        {
          "id": "submedia-link-2",
          "type": "link",
          "label": "Are.na  ·  灵感搜集",
          "value": "https://www.are.na",
          "description": "收集纸张、配色与字体参考。",
          "x": 7097,
          "y": 7532,
          "width": 265,
          "height": 160
        },
        {
          "id": "submedia-link-3",
          "type": "link",
          "label": "YouTube  ·  Figma 频道",
          "value": "https://www.youtube.com/@Figma",
          "description": "找一段原型制作教程。",
          "x": 7380,
          "y": 7532,
          "width": 265,
          "height": 160
        },
        {
          "id": "pd-link-card",
          "type": "link",
          "label": "Electron  ·  桌面",
          "value": "https://www.electronjs.org",
          "description": "探索桌面框架。",
          "x": 7663,
          "y": 7532,
          "width": 265,
          "height": 160
        },
        {
          "id": "demo-17",
          "type": "caption",
          "label": "",
          "x": 6808,
          "y": 6980,
          "width": 500,
          "value": "SUPER CANVAS     /     03",
          "fontSize": 16,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-18",
          "type": "caption",
          "label": "",
          "x": 6806,
          "y": 7016,
          "width": 1114,
          "value": "图片与书签",
          "fontSize": 52,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 76
        },
        {
          "id": "demo-19",
          "type": "caption",
          "label": "",
          "x": 6808,
          "y": 7106,
          "width": 1114,
          "value": "这里的图片是画布示例截图。试试把自己的照片从文件夹拖进来。",
          "fontSize": 20,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-20",
          "type": "image",
          "label": "",
          "value": "/demo/home.jpg",
          "x": 7152,
          "y": 7200,
          "width": 379,
          "height": 244
        },
        {
          "id": "demo-21",
          "type": "image",
          "label": "",
          "value": "/demo/lab.jpg",
          "x": 7549,
          "y": 7200,
          "width": 379,
          "height": 244
        },
        {
          "id": "demo-22",
          "type": "caption",
          "label": "",
          "x": 6809,
          "y": 7470,
          "width": 600,
          "value": "收藏夹   /   常用设计网站",
          "fontSize": 24,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 39
        }
      ],
      "shapes": [],
      "strokes": [],
      "canvasFrames": [],
      "description": ""
    },
    {
      "id": "grp-product-sub-safety",
      "name": "快捷键与安全",
      "parentId": "grp-product-intro-main",
      "color": "#14B8A6",
      "groupType": "project",
      "nodeType": "canvas",
      "checked": false,
      "items": [
        {
          "id": "subsafe-keys",
          "type": "text",
          "label": "常用快捷键",
          "value": "| 操作 | 按键 |\n| --- | --- |\n| 平移画布 | 右键拖动 |\n| 缩放画布 | 空白处滚轮 |\n| 撤销 / 重做 | Ctrl + Z / Y |\n| 导图子节点 / 同级 | Tab / Enter |\n| 选择 / 画笔 | V / B |\n| 荧光笔 / 橡皮擦 | H / E |",
          "x": 6860,
          "y": 7250,
          "width": 372,
          "height": 344
        },
        {
          "id": "subsafe-backup",
          "type": "text",
          "label": "删错了，怎么找回？",
          "value": "**单张卡片**　按 `Ctrl + Z` 撤销删除。\n\n**文件夹或项目**　打开左下角回收站，选择要恢复的项目。最多保留 50 项，期限为 30 天。\n\n**整个工作区**　从「备份与恢复」选择快照。恢复会替换当前全部内容。",
          "x": 7250,
          "y": 7250,
          "width": 372,
          "height": 226
        },
        {
          "id": "subsafe-todo",
          "type": "todo",
          "label": "检查清单  ·  本地资料",
          "value": "- [x] 找到左下角的回收站\n- [x] 知道单张卡片可以撤销删除\n- [x] 了解恢复备份的影响范围\n- [ ] 切换左下角的明暗主题",
          "x": 7640,
          "y": 7402,
          "width": 360,
          "height": 222
        },
        {
          "id": "pd-password",
          "type": "password",
          "description": "账号卡  ·  仅供演示",
          "label": "demo@supercanvas.local",
          "value": "LocalFirst#2026",
          "x": 7250,
          "y": 7626,
          "width": 372,
          "height": 122
        },
        {
          "id": "pd-shortcut-2",
          "type": "text",
          "label": "形状练习  ·  给重点画个圈",
          "value": "`R` 矩形　`D` 虚线　`C` 圆形　`L` 直线　`A` 箭头",
          "x": 6860,
          "y": 7612,
          "width": 372,
          "height": 136
        },
        {
          "id": "pd-safety-note",
          "type": "text",
          "label": "",
          "value": "**桌面版自动保存**\n\n每天最多备份一次，保留最近 14 份日备份。重要项目请另做异地备份。",
          "x": 7250,
          "y": 7494,
          "width": 372,
          "height": 114
        },
        {
          "id": "demo-23",
          "type": "caption",
          "label": "",
          "x": 6854,
          "y": 7056,
          "width": 500,
          "value": "SUPER CANVAS     /     04",
          "fontSize": 16,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-24",
          "type": "caption",
          "label": "",
          "x": 6852,
          "y": 7092,
          "width": 1140,
          "value": "操作与资料管理",
          "fontSize": 52,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 76
        },
        {
          "id": "demo-25",
          "type": "caption",
          "label": "",
          "x": 6854,
          "y": 7182,
          "width": 1140,
          "value": "在这里练习常用快捷键、回收站恢复与本地自动备份说明。",
          "fontSize": 20,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-26",
          "type": "caption",
          "label": "",
          "x": 7635,
          "y": 7250,
          "width": 375,
          "value": "T    新建文字",
          "fontSize": 32,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 50
        },
        {
          "id": "demo-27",
          "type": "caption",
          "label": "",
          "x": 7635,
          "y": 7316,
          "width": 370,
          "value": "选中文字后，双击或按 F2 编辑。",
          "fontSize": 16,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-28",
          "type": "caption",
          "label": "",
          "x": 7635,
          "y": 7668,
          "width": 379,
          "value": "左侧为虚构账号，请勿填入真实密码。",
          "fontSize": 16,
          "textTone": "orange",
          "textBold": false,
          "textAlign": "left",
          "height": 29
        }
      ],
      "strokes": [],
      "shapes": [],
      "canvasFrames": [],
      "description": ""
    },
    {
      "id": "grp-product-todo-1",
      "name": "滚轮缩放，右键拖动画布",
      "parentId": "grp-product-intro-main",
      "groupType": "todo",
      "nodeType": "canvas",
      "checked": true,
      "items": [],
      "shapes": [],
      "strokes": [],
      "canvasFrames": [],
      "description": ""
    },
    {
      "id": "grp-product-todo-2",
      "name": "双击彩色文件夹，打开专题",
      "parentId": "grp-product-intro-main",
      "groupType": "todo",
      "nodeType": "canvas",
      "checked": false,
      "items": [],
      "shapes": [],
      "strokes": [],
      "canvasFrames": [],
      "description": ""
    },
    {
      "id": "grp-product-sub-todo-folder",
      "name": "进阶玩法：待办转为子画板",
      "parentId": "grp-product-intro-main",
      "color": "#0EA5E9",
      "groupType": "project",
      "keepInTodoList": true,
      "nodeType": "canvas",
      "checked": false,
      "items": [
        {
          "id": "subadv-note",
          "type": "text",
          "label": "",
          "value": "## 一条待办，怎么变成画板？\n\n1. 回到上一级，在「待办事项」里找到一条普通任务。\n2. 鼠标停在任务上，点右侧的 **转换为文件夹**。\n3. 点文件夹图标进入，放入笔记、图片和链接。\n\n原来的入口会留在待办列表里，方便随时回来。",
          "x": 7020,
          "y": 7290,
          "width": 502,
          "height": 222
        },
        {
          "id": "subadv-todo",
          "type": "todo",
          "label": "山野来信  ·  出片进度",
          "value": "- [x] 定下主题，选出缆车、湖畔和松林三张照片\n- [x] 把拍摄计划整理成独立画板\n- [ ] 为每张明信片写一句寄语\n- [ ] 核对印刷尺寸，导出样稿",
          "x": 7020,
          "y": 7530,
          "width": 502,
          "height": 224
        },
        {
          "id": "838e955d-0007-4f78-b597-98f6961dcaee",
          "label": "明信片背面  ·  写给远方",
          "value": "> 缆车越过树梢，日出也搭了个便车。\n\n双击正文，给第二张「湖畔小径」写一句寄语。\n\n**湖畔**　________________________",
          "type": "text",
          "x": 7540,
          "y": 7560,
          "isNew": false,
          "width": 500,
          "height": 194
        },
        {
          "id": "demo-29",
          "type": "caption",
          "label": "",
          "x": 7014,
          "y": 7090,
          "width": 500,
          "value": "SUPER CANVAS     /     06",
          "fontSize": 16,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-30",
          "type": "caption",
          "label": "",
          "x": 7012,
          "y": 7126,
          "width": 1020,
          "value": "从待办到独立画板",
          "fontSize": 52,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 76
        },
        {
          "id": "demo-31",
          "type": "caption",
          "label": "",
          "x": 7014,
          "y": 7216,
          "width": 1020,
          "value": "这张画板保留在上一级的待办清单里。双击笔记试着补全计划。",
          "fontSize": 20,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-32",
          "type": "text",
          "label": "第一张明信片",
          "value": "## 晨雾里的缆车\n**正面**　用山脚向上看的远景，给天空多留一点空间。\n\n**背面**　写一句在缆车上想到的话。",
          "x": 7540,
          "y": 7290,
          "width": 500,
          "height": 190
        },
        {
          "id": "demo-33",
          "type": "caption",
          "label": "",
          "x": 7538,
          "y": 7500,
          "width": 490,
          "value": "明信片   /   山野来信",
          "fontSize": 24,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 39
        }
      ],
      "shapes": [],
      "strokes": [],
      "canvasFrames": [],
      "description": ""
    },
    {
      "id": "107e77d7-a36c-4e2b-b24b-6ad68cae141b",
      "name": "排版练习",
      "parentId": "grp-product-intro-main",
      "nodeType": "canvas",
      "groupType": "project",
      "checked": false,
      "items": [
        {
          "id": "demo-34",
          "type": "caption",
          "label": "",
          "x": 6844,
          "y": 7100,
          "width": 500,
          "value": "SUPER CANVAS     /     05",
          "fontSize": 16,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 29
        },
        {
          "id": "demo-35",
          "type": "caption",
          "label": "",
          "x": 6842,
          "y": 7136,
          "width": 1190,
          "value": "把想法排成一页",
          "fontSize": 52,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 76
        },
        {
          "id": "demo-36",
          "type": "caption",
          "label": "",
          "x": 6844,
          "y": 7226,
          "width": 1190,
          "value": "用文字写标题，用笔记展开内容，再用清单跟进。框选这些对象，可以一起移动。",
          "fontSize": 20,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-37",
          "type": "caption",
          "label": "",
          "x": 6844,
          "y": 7330,
          "width": 340,
          "value": "01    写标题",
          "fontSize": 20,
          "textTone": "blue",
          "textBold": true,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-38",
          "type": "caption",
          "label": "",
          "x": 7260,
          "y": 7330,
          "width": 355,
          "value": "02    补充笔记",
          "fontSize": 20,
          "textTone": "teal",
          "textBold": true,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-39",
          "type": "caption",
          "label": "",
          "x": 7664,
          "y": 7330,
          "width": 355,
          "value": "03    拆成任务",
          "fontSize": 20,
          "textTone": "orange",
          "textBold": true,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-40",
          "type": "caption",
          "label": "",
          "x": 6854,
          "y": 7448,
          "width": 315,
          "value": "山野来信",
          "fontSize": 64,
          "textTone": "ink",
          "textBold": true,
          "textAlign": "left",
          "height": 91
        },
        {
          "id": "demo-41",
          "type": "caption",
          "label": "",
          "x": 6858,
          "y": 7549,
          "width": 309,
          "value": "第 01 期   /   湖边的周末",
          "fontSize": 20,
          "textTone": "blue",
          "textBold": false,
          "textAlign": "left",
          "height": 34
        },
        {
          "id": "demo-44",
          "type": "text",
          "label": "拍摄提纲",
          "value": "## 湖畔小径\n从一片落叶开始，沿着栈道慢慢走向湖心。\n\n> 等风停下来，再拍水里的倒影。\n\n**下一站**　松林营地",
          "x": 7265,
          "y": 7402,
          "width": 380,
          "height": 238
        },
        {
          "id": "demo-45",
          "type": "todo",
          "label": "出片进度",
          "value": "- [x] 确认拍摄地点\n- [x] 选出封面照片\n- [ ] 写一句寄语\n- [ ] 打印样稿",
          "x": 7670,
          "y": 7402,
          "width": 370,
          "height": 238
        },
        {
          "id": "demo-46",
          "type": "caption",
          "label": "",
          "x": 6845,
          "y": 7700,
          "width": 1188,
          "value": "双击「山野来信」改字。想标出重点时，按 R 画框，按 A 添加箭头。",
          "fontSize": 16,
          "textTone": "ink",
          "textBold": false,
          "textAlign": "left",
          "height": 29
        }
      ],
      "shapes": [
        {
          "id": "demo-42",
          "type": "rectangle",
          "startX": 6835,
          "startY": 7413,
          "endX": 7178,
          "endY": 7625,
          "color": "#0891b2",
          "strokeWidth": 2,
          "filled": false,
          "layer": "back"
        },
        {
          "id": "demo-43",
          "type": "arrow",
          "startX": 7191,
          "startY": 7518,
          "endX": 7252,
          "endY": 7518,
          "color": "#0891b2",
          "strokeWidth": 2,
          "filled": false,
          "layer": "back"
        }
      ],
      "strokes": [],
      "canvasFrames": [],
      "description": ""
    }
  ]
};

export const INITIAL_DATA: Project[] = [SHOWCASE_DEMO_PROJECT];
