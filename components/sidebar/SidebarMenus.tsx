import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ContextMenu, ContextMenuTrigger } from '../ui/context-menu';
import { DropdownMenu, DropdownMenuTrigger } from '../ui/dropdown-menu';
import type { RowKey } from './sidebarSelection';

interface SidebarMenusProps {
  /** 树的滚动容器；菜单开关不会让它重绘 */
  children: React.ReactElement;
  renderContextMenu: (key: RowKey) => React.ReactNode;
  renderIconMenu: (groupId: string) => React.ReactNode;
}

interface IconMenuState { groupId: string; left: number; top: number; width: number; height: number }

const closest = (event: { target: EventTarget }, selector: string) => (event.target as Element).closest<HTMLElement>(selector);

/** 整棵树共用一个右键菜单和一个图标菜单，按下时再看点的是哪一行 */
export function SidebarMenus({ children, renderContextMenu, renderIconMenu }: SidebarMenusProps) {
  const [menuKey, setMenuKey] = useState<RowKey | null>(null);
  const [iconMenu, setIconMenu] = useState<IconMenuState | null>(null);
  const isOpen = menuKey !== null || iconMenu !== null;

  // 画布会拦截按下事件，因此在最外层判断是否点到了菜单外面
  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = (event: Event) => {
      if (closest(event, '[role="menu"], [data-icon-menu]')) return;
      setMenuKey(null);
      setIconMenu(null);
    };
    window.addEventListener('pointerdown', closeOutside, true);
    window.addEventListener('wheel', closeOutside, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', closeOutside, true);
      window.removeEventListener('wheel', closeOutside, true);
    };
  }, [isOpen]);

  const trackRow = (event: React.SyntheticEvent) => {
    const key = closest(event, 'input') ? undefined : closest(event, '[data-row-key]')?.dataset.rowKey;
    if (key) setMenuKey(key);
    else event.preventDefault();
  };

  const toggleIconMenu = (event: React.SyntheticEvent) => {
    const button = closest(event, '[data-icon-menu]');
    if (!button) return;
    event.preventDefault();
    const groupId = button.dataset.iconMenu!;
    const { left, top, width, height } = button.getBoundingClientRect();
    setMenuKey(null);
    setIconMenu(current => current?.groupId === groupId ? null : { groupId, left, top, width, height });
  };

  return (
    <>
      <ContextMenu modal={false} onOpenChange={open => { if (!open) setMenuKey(null); }}>
        <ContextMenuTrigger
          asChild
          onContextMenu={trackRow}
          onPointerDown={event => {
            if (event.pointerType === 'touch' || event.pointerType === 'pen') trackRow(event);
            else if (event.button === 0) toggleIconMenu(event);
          }}
          onClickCapture={event => { if (event.detail === 0) toggleIconMenu(event); }}
        >
          {children}
        </ContextMenuTrigger>
        {menuKey && renderContextMenu(menuKey)}
      </ContextMenu>
      {/* 放到 body 下，定位不受左侧文字缩放影响 */}
      {iconMenu && createPortal(
        <DropdownMenu key={iconMenu.groupId} open onOpenChange={open => { if (!open) setIconMenu(null); }}>
          <DropdownMenuTrigger asChild>
            <span
              aria-hidden="true"
              className="pointer-events-none fixed"
              style={{ left: iconMenu.left, top: iconMenu.top, width: iconMenu.width, height: iconMenu.height }}
            />
          </DropdownMenuTrigger>
          {renderIconMenu(iconMenu.groupId)}
        </DropdownMenu>,
        document.body,
      )}
    </>
  );
}
