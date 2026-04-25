import React, { useState, useMemo } from 'react';
import { SecretItem as Card } from '../types';
import { X, CheckCircle2, Circle, Clock, Inbox, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';

interface SuperTodoBoardProps {
  onClose: () => void;
  items: Card[];
  onUpdateItem: (id: string, updates: Partial<Card>) => void;
}

const QUADRANT_CONFIG = {
  1: { title: '重要 · 紧急', desc: '立即去做 Do First', color: '#ef4444', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.25)', headerBg: 'rgba(239,68,68,0.15)', emoji: '🔥' },
  2: { title: '重要 · 不紧急', desc: '计划执行 Schedule', color: '#3b82f6', bg: 'rgba(59,130,246,0.08)', border: 'rgba(59,130,246,0.25)', headerBg: 'rgba(59,130,246,0.15)', emoji: '📋' },
  3: { title: '不重要 · 紧急', desc: '委托他人 Delegate', color: '#f59e0b', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.25)', headerBg: 'rgba(245,158,11,0.15)', emoji: '⚡' },
  4: { title: '不重要 · 不紧急', desc: '尽量删减 Eliminate', color: '#6b7280', bg: 'rgba(107,114,128,0.08)', border: 'rgba(107,114,128,0.25)', headerBg: 'rgba(107,114,128,0.15)', emoji: '🗑️' },
} as const;

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  todo: { label: '待办', color: '#9ca3af' },
  doing: { label: '进行中', color: '#3b82f6' },
  done: { label: '已完成', color: '#22c55e' },
};

export const SuperTodoBoard: React.FC<SuperTodoBoardProps> = ({
  onClose,
  items,
  onUpdateItem
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | 'todo' | 'doing' | 'done'>('all');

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

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      className="absolute inset-0 z-[100] flex flex-col backdrop-blur-2xl"
      style={{ backgroundColor: 'color-mix(in srgb, var(--color-background) 92%, transparent)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
        <div className="flex items-center gap-4">
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2.5" style={{ color: 'var(--color-text)' }}>
            <div className="w-8 h-8 rounded-xl bg-primary/15 flex items-center justify-center">
              <Inbox size={18} className="text-primary" />
            </div>
            四象限控制台
            <span className="text-sm font-normal opacity-50 ml-1">Eisenhower Matrix</span>
          </h2>

          {/* Status Filter Tabs */}
          <div className="flex items-center border rounded-xl p-1 ml-2" style={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)' }}>
            {(['all', 'todo', 'doing', 'done'] as const).map(status => (
              <button
                key={status}
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterStatus === status
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-th-secondary hover:text-th hover:bg-th-surface2'
                }`}
              >
                {status === 'all' ? `全部 (${totalCounts.all})` : status === 'todo' ? `待办 (${totalCounts.todo})` : status === 'doing' ? `进行中 (${totalCounts.doing})` : `已完成 (${totalCounts.done})`}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-th-surface2 text-th-secondary hover:text-th transition-colors border"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <X size={18} />
        </button>
      </div>

      {/* 2x2 Matrix Grid */}
      <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-3 p-4 overflow-hidden">
        {([1, 2, 3, 4] as const).map((q) => {
          const config = QUADRANT_CONFIG[q];
          const qItems = matrixItems.filter(
            i => i.quadrant === q && (filterStatus === 'all' || (i.todoStatus || 'todo') === filterStatus)
          );

          return (
            <div
              key={q}
              className="flex flex-col rounded-2xl border overflow-hidden transition-all"
              style={{ backgroundColor: config.bg, borderColor: config.border }}
            >
              {/* Quadrant Header */}
              <div
                className="px-4 py-2.5 border-b flex justify-between items-center"
                style={{ backgroundColor: config.headerBg, borderColor: config.border }}
              >
                <h3 className="font-bold text-sm flex items-center gap-2" style={{ color: config.color }}>
                  <span className="text-base">{config.emoji}</span>
                  {config.title}
                </h3>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full" style={{ color: config.color, backgroundColor: `${config.color}15` }}>
                  {config.desc} · {qItems.length}
                </span>
              </div>

              {/* Item List */}
              <div className="flex-1 overflow-y-auto p-3 custom-scrollbar space-y-2">
                {qItems.length === 0 ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                    <span className="text-3xl opacity-20">{config.emoji}</span>
                    <span className="text-xs font-medium opacity-30" style={{ color: 'var(--color-text)' }}>
                      {filterStatus !== 'all' ? `没有"${STATUS_LABELS[filterStatus].label}"的任务` : '从画板拖入卡片，或选中后点击"待办"按钮'}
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
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className={`group relative flex items-start gap-2.5 p-3 rounded-xl border transition-all hover:shadow-md ${status === 'done' ? 'opacity-50' : ''}`}
                        style={{
                          backgroundColor: 'var(--color-surface)',
                          borderColor: 'var(--color-card-border)',
                        }}
                      >
                        {/* Status Toggle */}
                        <button
                          onClick={() => toggleStatus(item)}
                          className="mt-0.5 shrink-0 hover:scale-125 transition-all"
                          style={{ color: statusInfo.color }}
                          title={`切换状态: ${statusInfo.label}`}
                        >
                          <StatusIcon size={18} className={status === 'doing' ? 'animate-pulse' : ''} />
                        </button>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          {item.label && (
                            <div className="text-[11px] font-bold uppercase tracking-wider mb-0.5" style={{ color: 'var(--color-text-muted)' }}>
                              {item.label}
                            </div>
                          )}
                          <div
                            className={`text-sm font-medium leading-snug break-words ${status === 'done' ? 'line-through' : ''}`}
                            style={{ color: 'var(--color-text)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
                          >
                            {item.value || (item.type === 'image' ? '📷 [图片]' : item.type === 'link' ? '🔗 [链接]' : '[无内容]')}
                          </div>
                          {/* Status Badge */}
                          <div className="flex items-center gap-2 mt-1.5">
                            <span
                              className="text-[10px] font-bold px-1.5 py-0.5 rounded-md"
                              style={{ backgroundColor: `${statusInfo.color}20`, color: statusInfo.color }}
                            >
                              {statusInfo.label}
                            </span>
                            <span className="text-[10px] opacity-30" style={{ color: 'var(--color-text)' }}>
                              {item.type}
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
                              className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold transition-colors hover:scale-110"
                              style={{ backgroundColor: `${QUADRANT_CONFIG[targetQ].color}20`, color: QUADRANT_CONFIG[targetQ].color }}
                              title={`移到 ${QUADRANT_CONFIG[targetQ].title}`}
                            >
                              {targetQ}
                            </button>
                          ))}
                          {/* Remove from matrix */}
                          <button
                            onClick={() => removeQuadrant(item.id)}
                            className="w-5 h-5 rounded flex items-center justify-center hover:bg-red-500/20 text-th-secondary hover:text-red-500 transition-colors"
                            title="移出象限"
                          >
                            <X size={12} />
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
