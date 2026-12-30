import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '../ui/alert-dialog';

const SECTIONS: { title: string; items: [keys: string[], label: string][] }[] = [
  {
    title: '通用',
    items: [
      [['Ctrl', 'Z'], '撤销'],
      [['Ctrl', 'Y'], '重做'],
      [['Ctrl', 'A'], '全选'],
      [['Ctrl', 'C'], '复制'],
      [['Ctrl', 'X'], '剪切'],
      [['Ctrl', 'V'], '粘贴文字、图片或卡片'],
      [['Ctrl', 'D'], '创建副本'],
      [['Delete'], '删除选中'],
      [['Esc'], '取消选择或关闭面板'],
      [['?'], '打开本面板'],
    ],
  },
  {
    title: '画布',
    items: [
      [['滚轮'], '缩放'],
      [['空格', '拖动'], '平移'],
      [['右键', '拖动'], '平移'],
      [['Shift', '点击'], '多选'],
      [['Alt', '拖动'], '临时关闭磁吸'],
      [['Enter'], '编辑选中卡片'],
    ],
  },
  {
    title: '左侧栏',
    items: [
      [['Ctrl', '点击'], '加选或取消一项'],
      [['Shift', '点击'], '连续选择'],
      [['拖动'], '移动全部选中项'],
      [['Delete'], '删除全部选中项'],
    ],
  },
  {
    title: '绘制',
    items: [
      [['V'], '选择'],
      [['T'], '文字 · 点击输入，拖动定宽'],
      [['B'], '画笔'],
      [['H'], '荧光笔'],
      [['E'], '橡皮擦'],
      [['R'], '矩形'],
      [['C'], '圆形'],
      [['L'], '直线'],
      [['D'], '虚线'],
      [['A'], '箭头'],
    ],
  },
  {
    title: '思维导图',
    items: [
      [['Tab'], '添加子节点'],
      [['Enter'], '添加同级节点'],
      [['F2'], '编辑节点'],
      [['方向键'], '在节点间移动'],
    ],
  },
];

interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="sm:max-w-2xl!">
        <AlertDialogHeader>
          <AlertDialogTitle>快捷键</AlertDialogTitle>
          <AlertDialogDescription>输入文字时，单个字母的快捷键不会生效。</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid max-h-[70vh] gap-x-10 gap-y-6 overflow-y-auto custom-scrollbar-mac sm:grid-cols-2">
          {SECTIONS.map(section => (
            <section key={section.title}>
              <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{section.title}</h3>
              <dl>
                {section.items.map(([keys, label]) => (
                  <div key={label + keys.join()} className="flex items-center justify-between gap-4 py-0.5 text-sm">
                    <dt className="text-foreground">{label}</dt>
                    <dd className="flex shrink-0 gap-1">
                      {keys.map(key => <kbd key={key} className="key-cap">{key}</kbd>)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <AlertDialogFooter><AlertDialogCancel>关闭</AlertDialogCancel></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
