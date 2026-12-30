import { ArrowDownAZ, ArrowDownWideNarrow, FolderPlus, Group, LayoutGrid, Network, PencilLine, Ungroup } from 'lucide-react';
import React from 'react';
import { BoardActionContext, executeAction } from '../../store/boardActions';
import { CanvasFrame, SecretItem as Card, ProjectGroup } from '../../types';
import { filterArrangeableCardIds } from './mindmapEngine';

export interface RenderFrameMenuOptions {
    frameMenu: { x: number; y: number; frameId?: string; cardIds?: string[]; canvasPoint?: { x: number; y: number; }; };
    group: ProjectGroup;
    setFrameMenu: React.Dispatch<React.SetStateAction<{ x: number; y: number; frameId?: string; cardIds?: string[]; canvasPoint?: { x: number; y: number; }; } | null>>;
    handleArrangeGridForIds: (cardIds: string[], sortBy?: "position" | "name" | "count") => void;
    setRenamingFrameId: React.Dispatch<React.SetStateAction<string | null>>;
    updateFrame: (frameId: string, updates: Partial<CanvasFrame> | null) => void;
    selectFrame: (id: string | null, additive?: boolean) => void;
    createCanvasFrame: (cardIds: string[]) => void;
    canvasItems: Card[];
    handleRelayoutMindmap: (targetNodeId?: string) => void;
    actionContext: BoardActionContext;
}

export function renderFrameMenu({
  frameMenu, group, setFrameMenu, handleArrangeGridForIds, setRenamingFrameId, updateFrame,
  selectFrame, createCanvasFrame, canvasItems, handleRelayoutMindmap, actionContext,
}: RenderFrameMenuOptions) {
    return (
        <div data-frame-menu role="menu" className="fixed z-[11000] panel min-w-48 p-[5px] select-none" style={{ left: frameMenu.x, top: frameMenu.y }}>
          {frameMenu.frameId ? (
            <>
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                const frame = group.canvasFrames?.find(entry => entry.id === frameMenu.frameId);
                setFrameMenu(null);
                if (frame) handleArrangeGridForIds(frame.cardIds, 'position');
              }}><LayoutGrid size={16} />整理组内网格</button>
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                const frame = group.canvasFrames?.find(entry => entry.id === frameMenu.frameId);
                setFrameMenu(null);
                if (frame) handleArrangeGridForIds(frame.cardIds, 'name');
              }}><ArrowDownAZ size={16} />组内按名称排序</button>
              <div className="my-1 h-px bg-border" />
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                const id = frameMenu.frameId!;
                setFrameMenu(null);
                setRenamingFrameId(id);
              }}><PencilLine size={16} />重命名分组</button>
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                const id = frameMenu.frameId!;
                updateFrame(id, null);
                selectFrame(null);
                setFrameMenu(null);
              }}><Ungroup size={16} />取消成组</button>
            </>
          ) : frameMenu.cardIds ? (
            <>
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                createCanvasFrame(frameMenu.cardIds ?? []);
                setFrameMenu(null);
              }}><Group size={16} />成组（新建栅栏）</button>
              <div className="my-1 h-px bg-border" />
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                handleArrangeGridForIds(frameMenu.cardIds ?? [], 'position');
                setFrameMenu(null);
              }}><LayoutGrid size={16} />整理为网格</button>
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                handleArrangeGridForIds(frameMenu.cardIds ?? [], 'name');
                setFrameMenu(null);
              }}><ArrowDownAZ size={16} />按名称排序</button>
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                handleArrangeGridForIds(frameMenu.cardIds ?? [], 'count');
                setFrameMenu(null);
              }}><ArrowDownWideNarrow size={16} />按内容数排序</button>
            </>
          ) : (
            (() => {
              const folderIds = canvasItems.filter(item => item.type === 'board').map(item => item.id);
              const allIds = filterArrangeableCardIds(canvasItems);
              const hasMindmaps = canvasItems.some(item => item.type === 'mindmap');
              return (
                <>
                  {folderIds.length >= 2 && (
                    <>
                      <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                        handleArrangeGridForIds(folderIds, 'position');
                        setFrameMenu(null);
                      }}><LayoutGrid size={16} />整理所有文件夹</button>
                      <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                        handleArrangeGridForIds(folderIds, 'name');
                        setFrameMenu(null);
                      }}><ArrowDownAZ size={16} />按名称排序文件夹</button>
                      <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                        handleArrangeGridForIds(folderIds, 'count');
                        setFrameMenu(null);
                      }}><ArrowDownWideNarrow size={16} />按内容数排序文件夹</button>
                      <div className="my-1 h-px bg-border" />
                    </>
                  )}
                  {hasMindmaps && (
                    <>
                      <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                        handleRelayoutMindmap();
                        setFrameMenu(null);
                      }}><Network size={16} />重新整理思维导图</button>
                      <div className="my-1 h-px bg-border" />
                    </>
                  )}
                  {allIds.length >= 2 && allIds.length !== folderIds.length && (
                    <>
                      <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                        handleArrangeGridForIds(allIds, 'position');
                        setFrameMenu(null);
                      }}><LayoutGrid size={16} />整理全部卡片</button>
                      <div className="my-1 h-px bg-border" />
                    </>
                  )}
                  <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-accent" onClick={() => {
                    const pos = frameMenu.canvasPoint;
                    setFrameMenu(null);
                    executeAction({ type: 'create_card', cardType: 'board', position: pos }, actionContext);
                  }}><FolderPlus size={16} />在此新建子文件夹</button>
                </>
              );
            })()
          )}
        </div>
    );
}
