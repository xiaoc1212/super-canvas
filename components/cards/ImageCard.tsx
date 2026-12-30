import { motion } from 'motion/react';
import React, { JSX } from 'react';
import { SecretItem as Card } from '../../types';
import { resolvePublicAsset } from '../../utils/publicAsset';
import { ObjectIcon } from '../ObjectIcon';
import { CARD_STYLES, CardTitle } from './cardShared';

export interface RenderImageCardOptions {
    item: Card;
    isCanvasView: boolean;
    isGridView: boolean;
    surfaceBorderColor: string;
    cssGapVar: string;
    cssInsetVar: string;
    setIsEditingContent: React.Dispatch<React.SetStateAction<boolean>>;
    isEditingContent: boolean;
    gridDeleteButton: JSX.Element;
    onUpdate: (updates: Partial<Card>) => void;
    inlineValue: string;
    setInlineValue: React.Dispatch<React.SetStateAction<string>>;
    isSelected: boolean;
    isEditingLabel: boolean;
    renderLabelEditor: (className: string) => JSX.Element;
}

export function renderImageCard({
  item, isCanvasView, isGridView, surfaceBorderColor, cssGapVar, cssInsetVar, setIsEditingContent,
  isEditingContent, gridDeleteButton, onUpdate, inlineValue, setInlineValue, isSelected, isEditingLabel,
  renderLabelEditor,
}: RenderImageCardOptions) {
    const hasImage = !!item.value;
    const imageSrc = item.value.startsWith('/demo/') ? resolvePublicAsset(item.value) : item.value;
    const hasTitle = hasImage && !isEditingContent && (Boolean(item.label) || isEditingLabel);
    return (
        <motion.div
            initial={item.isNew ? { opacity: 0 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            className={`canvas-card-surface group ${isCanvasView ? '' : isGridView ? 'h-full' : 'mb-3'} relative flex flex-col overflow-hidden`}
            style={{ borderRadius: CARD_STYLES.borderRadius, backgroundColor: CARD_STYLES.bg, borderColor: surfaceBorderColor, ...(isCanvasView ? { width: `calc(${item.width || 280}px - ${cssGapVar})`, height: item.height ? `calc(${item.height}px - ${cssGapVar})` : undefined, margin: cssInsetVar } : {}) }}
            onDoubleClick={(e) => {
                e.stopPropagation();
                if (!(e.target as Element).closest('[data-card-title]')) setIsEditingContent(true);
            }}
        >
            <div className={`relative flex min-h-0 items-center justify-center ${hasImage ? 'flex-1' : ''} ${isEditingContent ? 'min-h-[240px]!' : hasImage ? '' : 'min-h-[120px]'}`} onPointerDownCapture={e => { if (isEditingContent) e.stopPropagation(); }}>
                {!isCanvasView && !isEditingContent && (
                    <div className="absolute top-2 right-2 z-20">
                        {gridDeleteButton}
                    </div>
                )}
                {isEditingContent ? (
                    <div className="flex flex-col gap-3 z-20 absolute inset-0 p-4 h-full justify-center rounded-md bg-card" onPointerDownCapture={e => e.stopPropagation()}>
                        {!item.value && (
                            <div className="flex flex-col gap-2 relative w-full flex-1 justify-center items-center rounded-md border border-dashed border-input bg-muted hover:border-primary">
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            const reader = new FileReader();
                                            reader.onloadend = async () => {
                                                const rawDataUrl = reader.result as string;
                                                const storedUrl = window.electronAPI?.saveImageAsset
                                                    ? await window.electronAPI.saveImageAsset(rawDataUrl).catch(() => rawDataUrl)
                                                    : rawDataUrl;
                                                onUpdate({ value: storedUrl });
                                                setIsEditingContent(false);
                                            };
                                            reader.readAsDataURL(file);
                                        }
                                    }}
                                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                                    title="点击上传本地图片"
                                />
                                <ObjectIcon kind="image" className="h-[30px]! w-[36px]!" />
                                <span className="text-list font-medium text-foreground">点击上传本地图片</span>
                            </div>
                        )}

                        {!item.value && <div className="text-center text-xs text-muted-foreground select-none">或使用网络链接</div>}

                        <textarea
                            autoFocus={Boolean(item.value)}
                            value={inlineValue}
                            onChange={e => setInlineValue(e.target.value)}
                            placeholder="输入/粘贴图片 URL 后确定"
                            className={`w-full text-xs font-mono focus:outline-none resize-none px-3 py-2 border rounded-md ${!item.value ? 'flex-shrink-0' : ''} bg-background border-border text-muted-foreground`}
                            rows={item.value ? 2 : 1}
                        />
                        <button onClick={() => {
                            onUpdate({ value: inlineValue });
                            setIsEditingContent(false);
                        }} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground text-list py-2 rounded-md mt-1 font-medium transition-colors">确定</button>
                    </div>
                ) : null}

                {item.value ? (
                    <div className="flex h-full w-full">
                        <img draggable={false} src={imageSrc} alt={item.label} className={`pointer-events-none block w-full select-none object-cover ${isCanvasView && item.height ? 'h-full' : 'h-auto'}`} referrerPolicy="no-referrer" />
                    </div>
                ) : (
                    !isEditingContent && (
                        isEditingLabel ? renderLabelEditor('m-3 min-w-0 rounded-md border border-primary/60 bg-background px-2 py-1 text-sm text-foreground') : (
                        <div onClick={() => { if (isSelected) setIsEditingContent(true); }} className="flex w-full cursor-default flex-col items-center gap-2.5 py-11 text-muted-foreground">
                            <ObjectIcon kind="image" className="h-[30px]! w-[36px]!" />
                            <span className="text-list select-none">双击添加图片</span>
                        </div>)
                    )
                )}
            </div>
            {hasTitle && (
                <CardTitle kind="image" className="px-[15px] py-[9px]" onPointerDownCapture={e => { if (isEditingLabel) e.stopPropagation(); }}>
                    <div data-card-title className="truncate" title={item.label}>{isEditingLabel ? renderLabelEditor('') : item.label}</div>
                </CardTitle>
            )}
        </motion.div>
    );
}
