/**
 * harnessBridge.ts — 无头外部操控桥（Headless Harness Bridge）
 *
 * 将画板的只读快照（WorkspaceSnapshot）与结构化动作执行器（BoardAction[]）
 * 暴露给：
 *   1. `window.superCanvasHarness`（浏览器扩展、自动化脚本、MCP 注入）
 *   2. Electron 本地回环服务 `http://127.0.0.1:<port>/api/harness/*`（外部 CLI / AI Harness 口语控制）
 */

import { useEffect, useRef } from 'react';
import { Project, ActionResult } from '../types';
import { BoardAction, BoardActionContext, executeAction } from './boardActions';
import { createWorkspaceSnapshot, WorkspaceSnapshot } from './boardContext';

export interface SuperCanvasHarnessAPI {
  version: string;
  getSnapshot: (groupId?: string) => WorkspaceSnapshot;
  dispatchActions: (actions: BoardAction | BoardAction[]) => ActionResult[];
  openBoard: (boardId: string) => ActionResult;
}

declare global {
  interface Window {
    superCanvasHarness?: SuperCanvasHarnessAPI;
  }
}

interface UseHarnessBridgeOptions {
  projects: Project[];
  activeProjectId: string | null;
  activeGroupId: string | null;
  actionContextRef: React.MutableRefObject<BoardActionContext | null>;
}

export function useHarnessBridge({
  projects,
  activeProjectId,
  activeGroupId,
  actionContextRef,
}: UseHarnessBridgeOptions): void {
  const stateRef = useRef({ projects, activeProjectId, activeGroupId });
  stateRef.current = { projects, activeProjectId, activeGroupId };

  useEffect(() => {
    const api: SuperCanvasHarnessAPI = {
      version: '1.0.0',
      getSnapshot: (groupId?: string) => {
        const { projects: p, activeProjectId: pid, activeGroupId: gid } = stateRef.current;
        return createWorkspaceSnapshot(p, pid, gid, groupId);
      },
      dispatchActions: (input: BoardAction | BoardAction[]) => {
        const ctx = actionContextRef.current;
        if (!ctx) {
          return [{ success: false, message: '当前没有激活的画板上下文', error: 'NO_ACTIVE_BOARD' }];
        }
        const list = Array.isArray(input) ? input : [input];
        return list.map(action => executeAction(action, ctx));
      },
      openBoard: (boardId: string) => {
        const ctx = actionContextRef.current;
        if (!ctx) {
          return { success: false, message: '当前没有激活的画板上下文', error: 'NO_ACTIVE_BOARD' };
        }
        return executeAction({ type: 'open_board', boardId }, ctx);
      },
    };

    window.superCanvasHarness = api;

    const unsubscribeIPC = window.electronAPI?.onHarnessRequest?.(({ requestId, command, payload }) => {
      try {
        if (command === 'snapshot') {
          const snapshot = api.getSnapshot(payload?.groupId);
          window.electronAPI?.sendHarnessResponse?.({ requestId, result: snapshot });
          return;
        }
        if (command === 'actions') {
          const actions = Array.isArray(payload) ? payload : payload?.actions ?? payload;
          const results = api.dispatchActions(actions);
          window.electronAPI?.sendHarnessResponse?.({ requestId, result: results });
          return;
        }
        window.electronAPI?.sendHarnessResponse?.({
          requestId,
          error: `Unknown harness command: ${command}`,
        });
      } catch (err: any) {
        window.electronAPI?.sendHarnessResponse?.({
          requestId,
          error: err?.message || String(err),
        });
      }
    });

    return () => {
      unsubscribeIPC?.();
      if (window.superCanvasHarness === api) {
        delete window.superCanvasHarness;
      }
    };
  }, [actionContextRef]);
}
