import React, { useEffect, useState, useMemo, useRef } from 'react';
import { getCardDisplayTitle, getCardSummary } from '../store/workspaceSearch';
import { SecretItem as Card } from '../types';
import { X, CheckCircle2, Circle, Clock, Zap, CalendarDays, Forward, Archive, Download, Upload } from 'lucide-react';
import { motion } from 'motion/react';

interface SuperTodoBoardProps {
  onClose: () => void;
  items: Card[];
  onUpdateItem: (id: string, updates: Partial<Card>) => void;
  onImportItems?: (items: Card[]) => void;
}

const QUADRANT_CONFIG = {
  1: { title: '重要且紧急', desc: '立即执行', color: '#e86572', Icon: Zap },
  2: { title: '重要不紧急', desc: '计划执行', color: '#638cf2', Icon: CalendarDays },
  3: { title: '紧急不重要', desc: '委托他人', color: '#df9e39', Icon: Forward },
  4: { title: '不重要不紧急', desc: '尽量精简', color: '#44ae90', Icon: Archive },
} as const;

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  todo: { label: '待办', color: '#9ca3af' },
  doing: { label: '进行中', color: '#7893ed' },
  done: { label: '已完成', color: '#22c55e' },
};

export const SuperTodoBoard: React.FC<SuperTodoBoardProps> = ({
  onClose,
  items,
  onUpdateItem,
  onImportItems
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | 'todo' | 'doing' | 'done'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const matrixItems = useMemo(() => {
    return items.filter(i => i.quadrant !== undefined && i.quadrant >= 1 && i.quadrant <= 4);
  }, [items]);

  const toggleStatus = (item: Card) => {
    const current = item.todoStatus || 'todo';
    const nextMap: Record<string, 'todo' | 'doing' | 'done'> = {
      'todo': 'doing',
      'doing': 'done',
      'done': 'todo'
    };
    onUpdateItem(item.id, { todoStatus: nextMap[current] });
  };

  const moveQuadrant = (id: string, quadrant: 1 | 2 | 3 | 4) => {
    onUpdateItem(id, { quadrant });
  };

  const removeQuadrant = (id: string) => {
    onUpdateItem(id, { quadrant: undefined, todoStatus: undefined });
  };

  const totalCounts = {
    all: matrixItems.length,
    todo: matrixItems.filter(i => (i.todoStatus || 'todo') === 'todo').length,
    doing: matrixItems.filter(i => i.todoStatus === 'doing').length,
    done: matrixItems.filter(i => i.todoStatus === 'done').length,
  };

  const handleExport = () => {
    const data = JSON.stringify(matrixItems, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supertodo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const importedItems = JSON.parse(content) as Card[];
        if (Array.isArray(importedItems)) {
          // Identify existing items vs new items
          const existingIds = new Set(items.map(i => i.id));
          const newItems = importedItems.filter(i => !existingIds.has(i.id));
          const existingImportedItems = importedItems.filter(i => existingIds.has(i.id));

          // Update existing ones
          existingImportedItems.forEach(item => {
            onUpdateItem(item.id, item);
          });

          // Add new ones
          if (newItems.length > 0 && onImportItems) {
            onImportItems(newItems);
          }
        }
      } catch (err) {
        console.error('Failed to parse imported JSON', err);
        alert('导入失败，JSON 格式不正确');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <motion.div
      initial={false}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.08 }}
      data-covers-canvas
      className="desk-cover absolute inset-0 z-[100] flex flex-col bg-background"
    >
      {/* Header */}
      <div className="matrix-bar flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <div className="contents">
          {/* Status Filter Tabs */}
          <div className="matrix-filter panel flex items-center gap-0.5 p-1">
            {(['all', 'todo', 'doing', 'done'] as const).map(status => (
              <button
                key={status}
                onClick={() => setFilterStatus(status)}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  filterStatus === status
                    ? 'is-selected'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`}
              >
                {status === 'all' ? `全部 (${totalCounts.all})` : status === 'todo' ? `待办 (${totalCounts.todo})` : status === 'doing' ? `进行中 (${totalCounts.doing})` : `已完成 (${totalCounts.done})`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input 
            type="file" 
            accept=".json" 
            ref={fileInputRef} 
            onChange={handleImport} 
            className="hidden" 
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="导入备份"
          >
            <Upload size={14} />
            <span className="hidden sm:inline">导入</span>
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="导出备份"
          >
            <Download size={14} />
            <span className="hidden sm:inline">导出</span>
          </button>
          
          <div className="w-px h-4 bg-border mx-1" />

          <button
            onClick={onClose} title="关闭四象限待办"
            className="flex size-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {totalCounts.all === 0 && (
        <p className="pt-4 px-4 text-list text-muted-foreground">这里还没有任务。回到画板，右键点击卡片并选择 Q1 至 Q4，就会出现在对应象限。</p>
      )}
      {/* 2x2 Matrix Grid */}
      <div className="matrix-grid flex-1 grid grid-cols-2 grid-rows-2 gap-4 p-4 overflow-auto">
        {([1, 2, 3, 4] as const).map((q) => {
          const config = QUADRANT_CONFIG[q];
          const qItems = matrixItems.filter(
            i => i.quadrant === q && (filterStatus === 'all' || (i.todoStatus || 'todo') === filterStatus)
          );

          return (
            <div
              key={q}
              className="matrix-panel panel flex min-h-0 min-w-0 flex-col overflow-hidden"
            >
              {/* Quadrant Header */}
              <div
                className="flex items-center justify-between px-4 py-3"
              >
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <span style={{ color: config.color }}>
                    <config.Icon size={16} />
                  </span>
                  {config.title}
                  <span className="matrix-desc text-xs font-normal text-muted-foreground">{config.desc}</span>
                </h3>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {qItems.length}
                </span>
              </div>

              {/* Item List */}
              <div className="flex-1 overflow-y-auto p-3 custom-scrollbar space-y-2">
                {qItems.length === 0 ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                    <span className="text-list text-muted-foreground">
                      {filterStatus !== 'all' ? `没有"${STATUS_LABELS[filterStatus].label}"的任务` : '暂无待办'}
                    </span>
                  </div>
                ) : (
                  qItems.map(item => {
                    const status = item.todoStatus || 'todo';
                    const statusInfo = STATUS_LABELS[status];
                    let StatusIcon = Circle;
                    if (status === 'doing') StatusIcon = Clock;
                    else if (status === 'done') StatusIcon = CheckCircle2;

                    return (
                      <motion.div
                        key={item.id}
                        layout
                        initial={false}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.12 }}
                        className={`group relative flex items-start gap-2.5 rounded-lg p-3 shadow-[inset_0_0_0_1px_var(--edge),var(--elev-1)] ${status === 'done' ? 'opacity-50' : ''}`}
                        style={{
                          backgroundColor: "var(--card)",
                        }}
                      >
                        {/* Status Toggle */}
                        <button
                          onClick={() => toggleStatus(item)}
                          className="mt-0.5 shrink-0 hover:scale-105 transition-all"
                          style={{ color: statusInfo.color }}
                          title={`切换状态: ${statusInfo.label}`}
                        >
                          <StatusIcon size={16}  />
                        </button>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="mb-0.5 truncate text-sm font-medium text-foreground">{getCardDisplayTitle(item)}</div>
                          <div
                            className={`text-list leading-snug break-words ${status === 'done' ? 'line-through' : ''} text-muted-foreground line-clamp-3`}
                          >
                            {getCardSummary(item) || '没有内容'}
                          </div>
                          {/* Status Badge */}
                          <div className="flex items-center gap-2 mt-1.5">
                            <span
                              className="rounded-md px-1.5 py-0.5 text-xs font-medium"
                              style={{ backgroundColor: `${statusInfo.color}20`, color: statusInfo.color }}
                            >
                              {statusInfo.label}
                            </span>
                          </div>
                        </div>

                        {/* Actions (visible on hover) */}
                        <div className="shrink-0 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          {/* Move to other quadrant */}
                          {([1, 2, 3, 4] as const).filter(qn => qn !== q).map(targetQ => (
                            <button
                              key={targetQ}
                              onClick={() => moveQuadrant(item.id, targetQ)}
                              className="w-5 h-5 rounded-md flex items-center justify-center text-xs font-bold transition-colors hover:scale-110"
                              style={{ backgroundColor: `${QUADRANT_CONFIG[targetQ].color}20`, color: QUADRANT_CONFIG[targetQ].color }}
                              title={`移到 ${QUADRANT_CONFIG[targetQ].title}`}
                            >
                              {targetQ}
                            </button>
                          ))}
                          {/* Remove from matrix */}
                          <button
                            onClick={() => removeQuadrant(item.id)}
                            className="w-5 h-5 rounded-md flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                            title="移出象限"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </motion.div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </motion.div>
  );
};
