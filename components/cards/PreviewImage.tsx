import { useState } from 'react';
import { Globe } from 'lucide-react';
import { useCachedImage } from './useLinkPreview';

interface PreviewImageProps {
  imageUrl: string;
  pageUrl: string;
  refreshCount: number;
}

/** 网址卡片的预览图；图片失效时显示占位图标，而不是破损图片 */
export function PreviewImage({ imageUrl, pageUrl, refreshCount }: PreviewImageProps) {
  const src = useCachedImage(imageUrl, pageUrl, refreshCount);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  if (src === undefined) return null;
  if (!src || src === brokenSrc) {
    return <div className="flex size-full items-center justify-center text-muted-foreground"><Globe size={24} /></div>;
  }
  return (
    <img
      src={src}
      alt=""
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setBrokenSrc(src)}
      className="pointer-events-none size-full object-cover"
    />
  );
}
