import { useCallback, useEffect, useRef, useState } from 'react';
import type { SecretItem } from '../../types';
import { isStaticWebDemo } from '../../utils/publicAsset';

export type LinkPreviewStatus = 'idle' | 'loading' | 'blocked' | 'error';

interface LinkPreview {
  ok: boolean;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  blocked?: boolean;
}

async function requestPreview(url: string, force: boolean): Promise<LinkPreview> {
  const api = window.electronAPI;
  if (api?.getLinkPreview) return api.getLinkPreview(url, force);
  if (api?.fetchLinkMetadata) return api.fetchLinkMetadata(url);
  const response = await fetch(`/api/link-preview?url=${encodeURIComponent(url)}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** 补全网址卡片缺少的标题、描述和预览图。结果保存在本机，再次打开时不会重新联网 */
export function useLinkPreview(item: SecretItem, onUpdate: (updates: Partial<SecretItem>) => void) {
  const [status, setStatus] = useState<LinkPreviewStatus>('idle');
  const [refreshCount, setRefreshCount] = useState(0);
  const handledRefresh = useRef(0);
  // 只有网址变化才重新请求；卡片其他变化不能打断正在进行的请求
  const latest = useRef({ item, onUpdate });
  latest.current = { item, onUpdate };
  const url = item.type === 'link' && /^https?:/i.test(item.value) ? item.value : '';

  useEffect(() => {
    const force = refreshCount > handledRefresh.current;
    const { label, thumbnailUrl, compactLink } = latest.current.item;
    if (isStaticWebDemo() || !url || (!force && (compactLink || (label && thumbnailUrl)))) {
      setStatus('idle');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    requestPreview(url, force)
      .then(preview => {
        if (cancelled) return;
        handledRefresh.current = refreshCount;
        if (!preview.ok) {
          setStatus(preview.blocked ? 'blocked' : 'error');
          return;
        }
        const current = latest.current.item;
        const updates: Partial<SecretItem> = {};
        for (const [field, value] of [['label', preview.title], ['description', preview.description], ['thumbnailUrl', preview.thumbnailUrl]] as const) {
          if (value && value !== current[field] && (force || !current[field])) updates[field] = value;
        }
        if (Object.keys(updates).length > 0) latest.current.onUpdate(updates);
        setStatus('idle');
      })
      .catch(err => {
        if (cancelled) return;
        console.warn('[LinkPreview] 获取失败:', err);
        setStatus('error');
      });
    return () => { cancelled = true; };
  }, [url, refreshCount]);

  const refresh = useCallback(() => setRefreshCount(count => count + 1), []);
  return { status, refresh, refreshCount };
}

const resolvedImages = new Map<string, string | null>();

/** 预览图优先用本机缓存；返回 undefined 表示还在读取，null 表示没有可用图片 */
export function useCachedImage(imageUrl: string, pageUrl: string, refreshCount: number): string | null | undefined {
  const [, rerender] = useState(0);
  const loadImage = window.electronAPI?.getPreviewImage;

  useEffect(() => {
    if (!imageUrl || !loadImage || (resolvedImages.has(imageUrl) && refreshCount === 0)) return;
    let cancelled = false;
    loadImage(imageUrl, pageUrl, refreshCount > 0)
      .catch(() => null)
      .then(asset => {
        resolvedImages.set(imageUrl, asset);
        if (!cancelled) rerender(count => count + 1);
      });
    return () => { cancelled = true; };
  }, [imageUrl, pageUrl, refreshCount, loadImage]);

  if (!imageUrl) return null;
  if (!loadImage) return imageUrl;
  return resolvedImages.get(imageUrl);
}
