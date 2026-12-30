import React from 'react';
import { getDragState, setDragState, useDragMark, useIsDragging } from './sidebarDragStore';

interface TailDropZoneProps {
  lastRootId: string;
  onDragEnter: (event: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (event: React.DragEvent, targetId: string) => void;
}

/** 拖动时出现在列表末尾，松手后排到最后 */
export function TailDropZone({ lastRootId, onDragEnter, onDragLeave, onDrop }: TailDropZoneProps) {
  const isDragging = useIsDragging();
  const isTarget = useDragMark(lastRootId) === 'after';
  if (!isDragging) return null;
  return (
    <div
      className="relative flex min-h-6 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground/50"
      style={{
        borderColor: isTarget ? 'var(--task-row-drop-border)' : 'var(--task-tail-drop-border)',
        backgroundColor: isTarget ? 'var(--task-row-drop-bg)' : 'transparent',
      }}
      onDragOver={event => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const { dragId, targetId, position } = getDragState();
        if (dragId !== lastRootId && (targetId !== lastRootId || position !== 'after')) {
          setDragState({ targetId: lastRootId, position: 'after' });
        }
      }}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDrop={event => onDrop(event, lastRootId)}
    >
      拖放到此处移至末尾
    </div>
  );
}
