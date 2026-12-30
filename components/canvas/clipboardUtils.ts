/**
 * clipboardUtils.ts
 * 剪贴板/粘贴内容处理工具，无 React 依赖
 * 提取自 ContentArea.tsx
 */
import MarkdownIt from 'markdown-it';
import type { ItemType } from '../../types';

export function positionPastedCards<T extends { x?: number; y?: number }>(
  cards: T[],
  anchor: { x: number; y: number }
): T[] {
  let minX = Infinity;
  let minY = Infinity;
  for (const card of cards) {
    if (Number.isFinite(card.x)) minX = Math.min(minX, card.x!);
    if (Number.isFinite(card.y)) minY = Math.min(minY, card.y!);
  }
  return cards.map(card => ({
    ...card,
    x: anchor.x + (Number.isFinite(card.x) ? card.x! - minX : 0),
    y: anchor.y + (Number.isFinite(card.y) ? card.y! - minY : 0),
  }));
}

// ---- 类型定义 ----
export interface ParsedItem {
  label: string;
  value: string;
  type: ItemType;
}

export type ClipboardCardDraft = {
  cardType: Extract<ItemType, 'text' | 'image' | 'link'>;
  content: string;
  title?: string;
};

// ---- 正则常量 ----
export const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;
export const URL_ONLY_REGEX = /^https?:\/\/[^\s<>"{}|\\^`[\]]+$/i;
export const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|gif|webp|svg|bmp|ico)(\?.*)?$/i;
const markdownParser = new MarkdownIt({ html: true });
const tableMeasureParser = new MarkdownIt({ html: false });

// ---- 工具函数 ----

export function inferStructuredItemType(label: string, value: string): ItemType {
  const lowerLabel = label.toLowerCase();
  const trimmedValue = value.trim();

  if (
    lowerLabel.includes('key') ||
    lowerLabel.includes('secret') ||
    lowerLabel.includes('password') ||
    lowerLabel.includes('token') ||
    lowerLabel.includes('auth')
  ) {
    return 'password';
  }

  if (URL_ONLY_REGEX.test(trimmedValue)) {
    return IMAGE_EXT_REGEX.test(trimmedValue) ? 'image' : 'link';
  }

  return 'text';
}

export function normalizePastedText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractCardsFromPlainText(text: string): ClipboardCardDraft[] {
  const trimmedText = normalizePastedText(text);
  if (!trimmedText) return [];

  if (URL_ONLY_REGEX.test(trimmedText)) {
    return [{
      cardType: IMAGE_EXT_REGEX.test(trimmedText) ? 'image' : 'link',
      content: trimmedText,
    }];
  }

  const urls = trimmedText.match(URL_REGEX) || [];
  if (urls.length === 0) {
    return [{ cardType: 'text', content: trimmedText }];
  }

  const drafts: ClipboardCardDraft[] = [];
  const seenUrls = new Set<string>();
  let cleanText = trimmedText;

  urls.forEach(url => {
    if (!seenUrls.has(url)) {
      drafts.push({
        cardType: IMAGE_EXT_REGEX.test(url) ? 'image' : 'link',
        content: url,
      });
      seenUrls.add(url);
    }
    cleanText = cleanText.replace(url, ' ');
  });

  const normalizedText = normalizePastedText(cleanText.replace(/[ \t]{2,}/g, ' '));
  if (normalizedText) {
    drafts.push({ cardType: 'text', content: normalizedText });
  }

  return drafts;
}

export function extractLinkTitleFromHtml(html: string, targetUrl: string): string | undefined {
  if (!html.trim() || !targetUrl.trim()) return undefined;
  const normalizedTarget = targetUrl.trim();
  const cleanCandidate = (rawText: string) => {
    const text = rawText.replace(/\s+/g, ' ').trim();
    if (!text || text === normalizedTarget || /^https?:\/\//i.test(text)) return undefined;
    return text.slice(0, 160);
  };

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const anchor of Array.from(doc.querySelectorAll('a[href]'))) {
      const href = anchor.getAttribute('href')?.trim();
      if (href === normalizedTarget) {
        const title = cleanCandidate(anchor.textContent || '');
        if (title) return title;
      }
    }
    return undefined;
  }

  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRegex.exec(html)) !== null) {
    if (match[1].trim() === normalizedTarget) {
      const stripped = match[2].replace(/<[^>]+>/g, '');
      const title = cleanCandidate(stripped);
      if (title) return title;
    }
  }
  return undefined;
}

export function extractImageCardsFromHtml(html: string): ClipboardCardDraft[] {
  if (!html.trim()) return [];

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const seen = new Set<string>();
  const drafts: ClipboardCardDraft[] = [];

  doc.querySelectorAll('img').forEach(img => {
    const src = img.getAttribute('src')?.trim();
    if (!src || seen.has(src)) return;
    drafts.push({ cardType: 'image', content: src, title: img.getAttribute('alt')?.trim() || undefined });
    seen.add(src);
  });

  return drafts;
}

export function dedupeClipboardDrafts(drafts: ClipboardCardDraft[]): ClipboardCardDraft[] {
  const seen = new Set<string>();
  return drafts.filter(draft => {
    const key = `${draft.cardType}:${draft.content}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * 检测文本是否包含 Markdown 格式特征。
 * 完整的表格可以单独识别，其他内容需匹配至少两种 Markdown 语法。
 */
export function looksLikeMarkdown(text: string): boolean {
  if (text.includes('|') && markdownParser.parse(text, {}).some(token => token.type === 'table_open')) {
    return true;
  }

  const patterns: RegExp[] = [
    /^#{1,6}\s/m,
    /```[\s\S]*?```/,
    /^\s*[-*+]\s/m,
    /^\s*\d+\.\s/m,
    /\*\*[^*]+\*\*/,
    /`[^`]+`/,
    /^\s*>/m,
    /^---$/m,
    /!\[.*\]\(.*\)/,
    /\[.+\]\(.+\)/,
  ];
  let matches = 0;
  for (const p of patterns) {
    if (p.test(text)) matches++;
  }
  return matches >= 2;
}

export function measureMarkdownTableCard(
  markdown: string,
  { width = 400, height = 180, gap = 0, toolbar = 0 } = {},
): { width: number; height: number } | undefined {
  if (!markdown.includes('|')) return;
  const env = {};
  const tokens = tableMeasureParser.parse(markdown, env);
  if (!tokens.some(token => token.type === 'table_open')) return;

  // Match the note's body padding, border and header. The visible shell excludes the card gap.
  const horizontalChrome = 26 + gap;
  const verticalChrome = 64 + gap + toolbar;
  const probe = document.createElement('div');
  probe.className = 'markdown-prose';
  probe.setAttribute('aria-hidden', 'true');
  Object.assign(probe.style, {
    position: 'fixed', left: '0', top: '0', visibility: 'hidden',
    pointerEvents: 'none', width: 'max-content', maxWidth: 'none',
    display: 'flow-root',
  });

  const content = document.createElement('template');
  content.innerHTML = tableMeasureParser.renderer.render(tokens, tableMeasureParser.options, env);
  for (const img of content.content.querySelectorAll('img')) img.replaceWith(img.alt);
  probe.append(content.content);
  document.body.append(probe);
  try {
    const naturalWidth = Math.max(...Array.from(probe.querySelectorAll('table'), table => table.offsetWidth));
    const fittedWidth = Math.max(width, Math.min(1280, Math.ceil(naturalWidth + horizontalChrome)));
    probe.style.width = `${fittedWidth - horizontalChrome}px`;
    return {
      width: fittedWidth,
      height: Math.max(height, Math.min(1000, Math.ceil(probe.offsetHeight + verticalChrome))),
    };
  } finally {
    probe.remove();
  }
}

/**
 * 将 HTML 转换为 Markdown。
 * 处理从 ChatGPT / Claude 等对话界面复制时剪贴板中的 text/html 内容。
 */
export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const children = Array.from(el.childNodes).map(walk).join('');

    switch (tag) {
      case 'h1': return `# ${children.trim()}\n\n`;
      case 'h2': return `## ${children.trim()}\n\n`;
      case 'h3': return `### ${children.trim()}\n\n`;
      case 'h4': return `#### ${children.trim()}\n\n`;
      case 'h5': return `##### ${children.trim()}\n\n`;
      case 'h6': return `###### ${children.trim()}\n\n`;
      case 'p': return `${children.trim()}\n\n`;
      case 'br': return '\n';
      case 'strong': case 'b': return `**${children}**`;
      case 'em': case 'i': return `*${children}*`;
      case 'code': {
        if (el.parentElement?.tagName.toLowerCase() === 'pre') return children;
        return `\`${children}\``;
      }
      case 'pre': {
        const codeEl = el.querySelector('code');
        const lang = codeEl?.className?.match(/language-(\w+)/)?.[1] || '';
        const code = codeEl ? (codeEl.textContent || '') : children;
        return `\`\`\`${lang}\n${code.trimEnd()}\n\`\`\`\n\n`;
      }
      case 'a': {
        const href = el.getAttribute('href') || '';
        if (!href || href === children.trim()) return children;
        return `[${children}](${href})`;
      }
      case 'ul': case 'ol': return `${children}\n`;
      case 'li': {
        const parent = el.parentElement?.tagName.toLowerCase();
        const prefix = parent === 'ol'
          ? `${Array.from(el.parentElement!.children).indexOf(el) + 1}. `
          : '- ';
        return `${prefix}${children.trim()}\n`;
      }
      case 'blockquote': {
        return children.trim().split('\n').map(l => `> ${l}`).join('\n') + '\n\n';
      }
      case 'hr': return '---\n\n';
      case 'div': return children.endsWith('\n') ? children : `${children}\n`;
      case 'span': return children;
      case 'img': {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || '';
        return src ? `![${alt}](${src})` : '';
      }
      default: return children;
    }
  }

  const result = walk(doc.body);
  return result.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * 解析结构化文本（JSON / .env / key=value），返回卡片草稿列表。
 */
export const parseBlobToItems = (text: string): ParsedItem[] => {
  const results: ParsedItem[] = [];
  const seen = new Set<string>();

  try {
    const json = JSON.parse(text);
    if (typeof json === 'object' && json !== null) {
      Object.entries(json).forEach(([key, val]) => {
        if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
          results.push({
            label: key,
            value: String(val),
            type: inferStructuredItemType(key, String(val)),
          });
          seen.add(key);
        }
      });
      return results;
    }
  } catch (e) {
    // 非 JSON，继续尝试 key=value 格式
  }

  const lines = text.split('\n');
  const keyValRegex = /^\s*(?:export\s+)?(?:["']?)([^=:]+?)(?:["']?)\s*[:=]\s*(.*)$/;

  for (let line of lines) {
    line = line.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    const match = line.match(keyValRegex);
    if (match) {
      let label = match[1].trim();
      let value = match[2].trim();

      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (value.endsWith(',')) {
        value = value.slice(0, -1);
      }

      if (label && value && !seen.has(label)) {
        results.push({ label, value, type: inferStructuredItemType(label, value) });
        seen.add(label);
      }
    }
  }

  return results;
};
