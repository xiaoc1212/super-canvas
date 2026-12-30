import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';

const requests = new Map<string, Promise<string | null>>();

function loadSiteIcon(url: string, host: string): Promise<string | null> {
  const existing = requests.get(host);
  if (existing) return existing;
  const request = (window.electronAPI?.getSiteIcon?.(url) ?? Promise.resolve(null)).catch(() => null);
  requests.set(host, request);
  return request;
}

/** 链接所属网站的图标；取不到时显示通用图标 */
export function SiteIcon({ url }: { url: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    try {
      void loadSiteIcon(url, new URL(url).host).then(icon => { if (!cancelled) setSrc(icon); });
    } catch {
      // 地址无效时保留通用图标
    }
    return () => { cancelled = true; };
  }, [url]);

  return src
    ? <img src={src} alt="" draggable={false} className="size-3.5 shrink-0 rounded-md pointer-events-none dark:bg-white/90" onError={() => setSrc(null)} />
    : <Globe size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />;
}
