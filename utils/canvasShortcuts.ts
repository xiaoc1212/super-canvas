/** 画布被四象限、回收站或确认框盖住时，画布快捷键与粘贴都应停用 */
export function isCanvasCovered(root: Pick<ParentNode, 'querySelector'> = document): boolean {
  return root.querySelector('[data-covers-canvas], [role="alertdialog"]') !== null;
}
