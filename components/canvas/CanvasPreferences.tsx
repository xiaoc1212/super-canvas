import { SlidersHorizontal } from 'lucide-react';
import type { MutableRefObject, RefObject } from 'react';
import { setSoundEnabled } from '../../utils/audio';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import {
  CARD_GAP_STORAGE_KEY, CARD_VISUAL_GAP_MAX, CARD_VISUAL_GAP_MIN, CARD_VISUAL_GAP_STEP,
  clampCardVisualGap, formatCardVisualGap, safeSetLocalStorage,
} from './contentShared';

interface PreferenceSwitchProps {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function PreferenceSwitch({ label, hint, checked, onChange }: PreferenceSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-md px-2 py-2 text-left hover:bg-accent"
    >
      <span>
        <span className="block text-sm text-foreground">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <span className={`relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-input'}`}>
        <span className={`inline-block size-3.5 rounded-full bg-background transition-transform ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
      </span>
    </button>
  );
}

export interface CanvasPreferencesProps {
  snapMode: boolean;
  setSnapMode: (value: boolean) => void;
  noOverlap: boolean;
  setNoOverlap: (value: boolean) => void;
  autoLayout: boolean;
  setAutoLayout: (value: boolean) => void;
  soundEnabled: boolean;
  setSoundEnabledState: (value: boolean) => void;
  gapValueLabelRef: RefObject<HTMLSpanElement | null>;
  cardVisualGap: number;
  cardVisualGapRef: MutableRefObject<number>;
  canvasBgElRef: RefObject<HTMLDivElement | null>;
  setCardVisualGap: (value: number) => void;
}

export function CanvasPreferences({
  snapMode, setSnapMode, noOverlap, setNoOverlap, autoLayout, setAutoLayout, soundEnabled, setSoundEnabledState,
  gapValueLabelRef, cardVisualGap, cardVisualGapRef, canvasBgElRef, setCardVisualGap,
}: CanvasPreferencesProps) {
  const commitGap = () => {
    const finalGap = cardVisualGapRef.current;
    setCardVisualGap(finalGap);
    safeSetLocalStorage(CARD_GAP_STORAGE_KEY, String(finalGap));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="chrome-action" aria-label="画布偏好" title="画布偏好">
          <SlidersHorizontal size={16} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-1.5">
        <PreferenceSwitch label="智能磁吸对齐" hint="按住 Alt 可临时关闭" checked={snapMode} onChange={setSnapMode} />
        <PreferenceSwitch label="防卡片重叠" hint="拖动时避开邻近卡片" checked={noOverlap} onChange={setNoOverlap} />
        <PreferenceSwitch label="思维导图自动排布" hint="增删节点后自动整理" checked={autoLayout} onChange={setAutoLayout} />
        <PreferenceSwitch
          label="拖拽音效"
          hint="拿起和放下卡片时播放"
          checked={soundEnabled}
          onChange={value => {
            setSoundEnabled(value);
            setSoundEnabledState(value);
          }}
        />
        <div className="mt-1.5 border-t border-border px-2 pb-1.5 pt-3">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="text-foreground">卡片间隙</span>
            <span ref={gapValueLabelRef} className="tabular-nums text-muted-foreground">{formatCardVisualGap(cardVisualGap)}px</span>
          </div>
          <input
            type="range"
            min={CARD_VISUAL_GAP_MIN}
            max={CARD_VISUAL_GAP_MAX}
            step={CARD_VISUAL_GAP_STEP}
            defaultValue={cardVisualGap}
            onInput={event => {
              // 拖动滑块时只改样式变量，松手后再写入状态
              const nextGap = clampCardVisualGap(Number(event.currentTarget.value));
              cardVisualGapRef.current = nextGap;
              canvasBgElRef.current?.style.setProperty('--canvas-card-gap', `${nextGap}px`);
              canvasBgElRef.current?.style.setProperty('--canvas-card-inset', `${nextGap / 2}px`);
              if (gapValueLabelRef.current) gapValueLabelRef.current.textContent = `${formatCardVisualGap(nextGap)}px`;
            }}
            onPointerUp={commitGap}
            onKeyUp={commitGap}
            onBlur={commitGap}
            className="h-1.5 w-full cursor-pointer accent-primary"
            aria-label="卡片间隙"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
