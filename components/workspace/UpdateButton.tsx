import { Download, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { flushWorkspace } from '../../store/flushWorkspace';
import type { UpdateStatus } from '../../store/useProjectWorkspace';
import { rememberUpdate, takeUpdateNotice } from './updatedNotice';

/** 有新版本时出现在右上角；先存好内容，再刷新或重启 */
export function UpdateButton() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [phase, setPhase] = useState<'idle' | 'working' | 'failed'>('idle');

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.getUpdateStatus || !api.onUpdateStatus) return;
    let isCurrent = true;
    api.getUpdateStatus().then(next => { if (isCurrent) setStatus(next); }).catch(() => {});
    const unsubscribe = api.onUpdateStatus(next => { setStatus(next); setPhase('idle'); });
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, []);

  if (!status) return null;

  const update = async () => {
    setPhase('working');
    const isSaved = await flushWorkspace().catch(() => false);
    if (isSaved) rememberUpdate(status); // 开始更新后页面随时会消失，因此先记下
    const isStarted = isSaved && await window.electronAPI!.applyUpdate!().catch(() => false);
    if (isStarted) return;
    takeUpdateNotice();
    setPhase('failed');
  };
  const label = phase === 'working' ? '正在保存并更新' : phase === 'failed' ? '内容没存好，点击重试'
    : status.restart ? '有新版本，点这里重启更新' : '有新版本，点这里更新';

  return (
    <button
      type="button"
      onClick={update}
      disabled={phase === 'working'}
      title={[`新版本 ${status.version}`, ...status.notes, status.restart ? '会先保存，再自动关闭并重新打开' : '会先保存，再刷新界面'].join('\n')}
      className="flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
    >
      {phase === 'working' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      <span>{label}</span>
    </button>
  );
}
