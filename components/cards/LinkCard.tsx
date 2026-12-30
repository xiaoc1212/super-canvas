import { Edit2, ExternalLink, Globe, Link2, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import React, { JSX } from 'react';
import { SecretItem as Card } from '../../types';
import { openExternalUrl } from '../../utils/openExternalUrl';
import { isStaticWebDemo } from '../../utils/publicAsset';
import { CARD_STYLES, CardTitle } from './cardShared';
import { PreviewImage } from './PreviewImage';
import { SiteIcon } from './SiteIcon';

export interface RenderLinkCardOptions {
    item: Card;
    inlineValue: string;
    linkRefreshCount: number;
    setInlineValue: React.Dispatch<React.SetStateAction<string>>;
    onUpdate: (updates: Partial<Card>) => void;
    setIsEditingContent: React.Dispatch<React.SetStateAction<boolean>>;
    isCanvasView: boolean;
    isGridView: boolean;
    surfaceBorderColor: string;
    cssGapVar: string;
    cssInsetVar: string;
    isEditingContent: boolean;
    accentColor: string;
    handleRefreshLinkMeta: () => void;
    linkMetaStatus: "idle" | "loading" | "blocked" | "error";
    onDelete: () => void;
    isSelected: boolean;
    isEditingLabel: boolean;
    renderLabelEditor: (className: string) => JSX.Element;
}

export function renderLinkCard({
  item, inlineValue, linkRefreshCount, setInlineValue, onUpdate, setIsEditingContent,
  isCanvasView, isGridView, surfaceBorderColor, cssGapVar, cssInsetVar,
  isEditingContent, accentColor, handleRefreshLinkMeta, linkMetaStatus, onDelete, isSelected, isEditingLabel,
  renderLabelEditor,
}: RenderLinkCardOptions) {
    let urlHost = '未知链接';
    let isYoutube = false;
    let youtubeId = '';
    const staticDemo = isStaticWebDemo();
    let extractedThumbnailUrl = item.thumbnailUrl || '';

    try {
        if (item.value && item.value.startsWith('http')) {
            const urlObj = new URL(item.value);
            urlHost = urlObj.hostname;

            if (urlHost.includes('youtube.com') || urlHost.includes('youtu.be')) {
                isYoutube = true;
                const match = item.value.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/);
                if (match && match[1]) {
                    youtubeId = match[1];
                    if (!extractedThumbnailUrl) {
                        extractedThumbnailUrl = `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`;
                    }
                }
            }
        }
    } catch (e) {
        urlHost = item.value;
    }

    const handleSaveLink = () => {
        const rawUrl = inlineValue.trim();
        const normalizedUrl = rawUrl && !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl;
        const urlChanged = normalizedUrl !== item.value;
        const updates: Partial<Card> = { value: normalizedUrl };
        if (urlChanged) {
            updates.label = '';
            updates.thumbnailUrl = undefined;
            updates.description = undefined;
            updates.compactLink = undefined;
        }
        setInlineValue(normalizedUrl);
        onUpdate(updates);
        setIsEditingContent(false);
        if (!urlChanged && normalizedUrl && (!item.label || !item.thumbnailUrl)) {
            handleRefreshLinkMeta();
        }
    };

    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.15 }}
            className={`canvas-card-surface group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} relative flex flex-col overflow-hidden`}
            style={{ borderRadius: CARD_STYLES.borderRadius, borderWidth: CARD_STYLES.borderWidth, borderStyle: 'solid', backgroundColor: CARD_STYLES.bg, borderColor: surfaceBorderColor, ...(isCanvasView ? { width: `calc(${item.width || 280}px - ${cssGapVar})`, margin: cssInsetVar } : {}) } as any}
            onDoubleClick={(e) => {
                e.stopPropagation();
                if ((e.target as Element).closest('[data-card-title]')) return;
                setInlineValue(item.value);
                setIsEditingContent(true);
            }}
        >
            {isEditingContent ? (
                <div
                    className="flex flex-col gap-2.5 p-3.5 rounded-md bg-card z-20"
                    onPointerDownCapture={e => e.stopPropagation()}
                >
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <Link2 size={14} style={{ color: accentColor }} />
                        <span>编辑网页链接</span>
                    </div>
                    <input
                        autoFocus
                        value={inlineValue}
                        onChange={e => setInlineValue(e.target.value)}
                        placeholder="输入或粘贴链接 URL (如 https://...)"
                        className="w-full text-xs font-mono focus:outline-none px-2.5 py-1.5 border rounded-md bg-background border-border text-foreground"
                        onKeyDown={e => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveLink();
                            } else if (e.key === 'Escape') {
                                setInlineValue(item.value);
                                setIsEditingContent(false);
                            }
                        }}
                    />
                    <div className="flex items-center gap-2 mt-0.5">
                        <button
                            onClick={handleSaveLink}
                            className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground text-xs py-1.5 rounded-md font-medium transition-colors"
                        >
                            确定
                        </button>
                        <button
                            onClick={() => {
                                setInlineValue(item.value);
                                setIsEditingContent(false);
                            }}
                            className="px-3 bg-muted hover:bg-accent text-muted-foreground text-xs py-1.5 rounded-md transition-colors"
                        >
                            取消
                        </button>
                    </div>
                </div>
            ) : (
                <>
                    {/* 悬浮操作按钮 */}
                    {(item.value || !isCanvasView) && (
                        <div className="absolute top-2 right-2 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            {item.value && (
                                <>
                                    {!staticDemo && (
                                    <button
                                        onPointerDown={e => e.stopPropagation()}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleRefreshLinkMeta();
                                        }}
                                        className="w-6 h-6 rounded-md border border-border bg-popover text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors"
                                        title="刷新网页预览"
                                    >
                                        <RefreshCw size={14} className={linkMetaStatus === 'loading' ? 'animate-spin' : ''} />
                                    </button>
                                    )}
                                    <button
                                        onPointerDown={e => e.stopPropagation()}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setInlineValue(item.value);
                                            setIsEditingContent(true);
                                        }}
                                        className="w-6 h-6 rounded-md border border-border bg-popover text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors"
                                        title="编辑链接"
                                    >
                                        <Edit2 size={14} />
                                    </button>
                                    <button
                                        onPointerDown={e => e.stopPropagation()}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            openExternalUrl(item.value);
                                        }}
                                        className="w-6 h-6 rounded-md border border-border bg-popover text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors"
                                        title="在浏览器中打开"
                                    >
                                        <ExternalLink size={14} />
                                    </button>
                                </>
                            )}
                            {!isCanvasView && (
                                <button
                                    onPointerDown={e => e.stopPropagation()}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onDelete();
                                    }}
                                    className="w-6 h-6 rounded-md border border-border bg-popover text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                                    title="删除卡片"
                                >
                                    <Trash2 size={14} />
                                </button>
                            )}
                        </div>
                    )}

                    {/* 预览图 */}
                    {!(item.value && (item.compactLink || staticDemo) && !extractedThumbnailUrl && linkMetaStatus === 'idle') && (
                    <div className="shrink-0">
                        {extractedThumbnailUrl ? (
                            <div className="relative w-full aspect-[1.6/1] bg-muted overflow-hidden">
                                <PreviewImage imageUrl={extractedThumbnailUrl} pageUrl={item.value} refreshCount={linkRefreshCount} />
                                {isYoutube && (
                                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                        <div className="w-14 h-10 bg-black/70 rounded-md flex items-center justify-center group-hover:bg-destructive transition-colors duration-300">
                                            <div className="w-0 h-0 border-y-[6px] border-y-transparent border-l-[12px] border-l-white ml-1"></div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div
                                onClick={() => {
                                    if (!item.value && isSelected) {
                                        setIsEditingContent(true);
                                    }
                                }}
                                className={`relative w-full aspect-[1.6/1] flex items-center justify-center bg-muted ${!item.value ? 'cursor-pointer hover:text-foreground' : ''}`}
                            >
                                {item.value ? (
                                    linkMetaStatus === 'loading' ? (
                                        <div className="flex flex-col items-center gap-1.5 text-th-muted">
                                            <Loader2 size={24} className="animate-spin opacity-70" />
                                            <span className="text-xs opacity-80">正在获取网页预览...</span>
                                        </div>
                                    ) : linkMetaStatus === 'blocked' || linkMetaStatus === 'error' ? (
                                        <button
                                            type="button"
                                            onPointerDown={e => e.stopPropagation()}
                                            onClick={e => { e.stopPropagation(); handleRefreshLinkMeta(); }}
                                            className="flex flex-col items-center gap-1.5 text-th-muted hover:text-foreground transition-colors cursor-pointer"
                                        >
                                            <RefreshCw size={24} className="opacity-65" />
                                            <span className="text-xs opacity-80">{linkMetaStatus === 'blocked' ? '网站没有提供预览图，点击重试' : '预览加载失败，点击重试'}</span>
                                        </button>
                                    ) : (
                                        <Globe size={24} className="text-th-muted opacity-50" />
                                    )
                                ) : (
                                    <div className="flex flex-col items-center gap-1.5 text-th-muted opacity-80">
                                        <Link2 size={24} className="opacity-50" />
                                        <span className="text-xs">点击选中, 再次点击添加链接</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    )}

                    <div className="flex flex-1 flex-col gap-1.5 px-[15px] pb-3.5 pt-[11px]">
                        {(item.value || isEditingLabel) && (
                            <CardTitle kind="link">
                                <div data-card-title>
                                    {isEditingLabel ? renderLabelEditor('') : (
                                        <button
                                            type="button"
                                            className="line-clamp-2 cursor-pointer text-left hover:text-primary"
                                            title="在浏览器中打开"
                                            onClick={(e) => { e.stopPropagation(); openExternalUrl(item.value); }}>
                                            {item.label || urlHost}
                                        </button>
                                    )}
                                </div>
                            </CardTitle>
                        )}
                        {item.value && item.description && (
                            <p className="line-clamp-3 text-sm text-muted-foreground" title={item.description}>{item.description}</p>
                        )}
                        {item.value && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <SiteIcon url={item.value} />
                                <span className="truncate" title={item.value}>{urlHost}</span>
                            </div>
                        )}
                    </div>
                </>
            )}
        </motion.div>
    );
}
