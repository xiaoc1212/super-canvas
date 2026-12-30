import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react-dom';
import { AlignCenter, AlignLeft, AlignRight, Bold } from 'lucide-react';
import type { SecretItem } from '../../types';

type Patch = (p: Partial<SecretItem>) => void;
type Props = {
  item: SecretItem; value: string; editing: boolean; canvas: boolean; selected: boolean;
  gap: string; inset: string; gridDelete: React.ReactNode;
  setValue: (v: string) => void; edit: () => void; save: () => void;
  cancel: () => void; remove: () => void; update: Patch; measure?: Patch;
};
const tones = { ink: '默认', blue: '蓝色', teal: '青色', orange: '橙色', red: '红色' } as const;
const sizes = [14, 16, 20, 24, 32, 40, 52, 64, 80];

function Formatting({ item, anchor, update, onLeave }: {
  onLeave: () => void; item: SecretItem; anchor: React.RefObject<HTMLDivElement | null>; update: Patch;
}) {
  const { refs, floatingStyles } = useFloating({
    strategy: 'fixed',
    placement: 'top-start',
    middleware: [offset(9), flip({ padding: 12 }), shift({ padding: 12 })],
    whileElementsMounted: (ref, el, reposition) => autoUpdate(ref, el, reposition, { animationFrame: true }),
  });
  useLayoutEffect(() => { refs.setReference(anchor.current); }, [refs, anchor]);
  const align = item.textAlign ?? 'left';
  const Icon = align === 'left' ? AlignLeft : align === 'right' ? AlignRight : AlignCenter;
  const size = item.fontSize ?? 32;
  return createPortal(
    <div ref={refs.setFloating} style={floatingStyles} role="toolbar" aria-label="文字格式"
      className="panel caption-tools toolbar-container flex items-center gap-1 p-1"
      onPointerDown={e => e.stopPropagation()}
      onMouseDown={e => {
        e.stopPropagation();
        if (!(e.target instanceof HTMLSelectElement)) e.preventDefault();
      }}
      onDoubleClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}>
      <select aria-label="字号" className="h-7 rounded-sm bg-card px-1 text-list"
        value={size}
        onBlur={e => {
          if (!anchor.current?.contains(e.relatedTarget) && !e.relatedTarget?.closest('.caption-tools')) onLeave();
        }}
        onChange={e => {
          update({ fontSize: Number(e.target.value) });
          anchor.current?.querySelector('textarea')?.focus({ preventScroll: true });
        }}>
        {sizes.map(s => <option key={s} value={s}>{s} · {s >= 52 ? '大标题' : s >= 24 ? '标题' : s >= 16 ? '正文' : '标注'}</option>)}
      </select>
      <button type="button" className="chrome-action" title="加粗" aria-pressed={item.textBold ?? true}
        onClick={() => update({ textBold: !(item.textBold ?? true) })}><Bold size={15} /></button>
      <button type="button" className="chrome-action" title="切换对齐方式"
        onClick={() => update({ textAlign: align === 'left' ? 'center' : align === 'center' ? 'right' : 'left' })}><Icon size={15} /></button>
      <div className="dock-divider" />
      {(Object.keys(tones) as Array<keyof typeof tones>).map(k =>
        <button key={k} type="button" title={tones[k]} className="caption-color"
          aria-pressed={(item.textTone ?? 'ink') === k} data-tone={k} onClick={() => update({ textTone: k })} />)}
    </div>, document.body);
}

export function CanvasText({
  item, value, editing, selected, canvas, inset, gap, gridDelete,
  edit, save, cancel, remove, setValue, update, measure,
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const finished = useRef(false);
  useLayoutEffect(() => {
    if (!editing) return;
    finished.current = false;
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [editing]);
  useLayoutEffect(() => {
    if (!canvas || !box.current || !measure || editing) return;
    const height = box.current.parentElement?.offsetHeight;
    if (height && height !== item.height) measure({ height });
  }, [canvas, item, editing, measure]);

  function finish(revert = false) {
    if (finished.current) return;
    finished.current = true;
    if (!item.value.trim() && (revert || !value.trim())) { cancel(); remove(); return; }
    if (revert || !value.trim()) cancel();
    else save();
  }

  const style: React.CSSProperties = canvas ? {
    width: `calc(${item.width || 320}px - ${gap})`,
    margin: inset,
    fontSize: item.fontSize ?? 32,
    fontWeight: (item.textBold ?? true) ? 750 : 450,
    textAlign: item.textAlign ?? 'left',
  } : { fontSize: 20, fontWeight: 650 };

  return <div ref={box} data-canvas-text="" data-tone={item.textTone ?? 'ink'}
    className={`canvas-text ${canvas ? '' : 'canvas-card-surface group rounded-lg bg-card p-3 h-full overflow-auto'}`}
    style={style}
    onDoubleClick={e => { e.stopPropagation(); if (!editing) edit(); }}>
    <div className="relative">
      <div aria-hidden={editing} style={{ visibility: editing ? 'hidden' : 'visible' }}>{(editing ? value : item.value) + '\u200b'}</div>
      {editing && <textarea ref={input} aria-label="画布文字" placeholder="输入文字" value={value} rows={1}
        onChange={e => setValue(e.target.value)}
        onBlur={e => { if (!(e.relatedTarget as Element)?.closest?.('.caption-tools')) finish(); }}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
            e.preventDefault();
            finish(e.key === 'Escape');
          }
        }}
        onPointerDown={e => e.stopPropagation()}
        onContextMenu={e => e.stopPropagation()} />}
    </div>
    {canvas && selected && <Formatting item={item} anchor={box} update={!item.value && measure ? measure : update}
      onLeave={() => { if (editing) finish(); }} />}
    {!canvas && <div className="absolute top-1 right-1">{gridDelete}</div>}
  </div>;
}
