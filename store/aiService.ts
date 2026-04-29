/**
 * aiService.ts — 统一 LLM 调用客户端
 *
 * 借鉴 openhanako 的 llm-client.js，适配浏览器环境。
 * - 本地地址（localhost）直接 fetch
 * - 远程地址通过 Vite proxy 转发，避免 CORS 问题
 */

import { hasAIConnectionConfig, isApiKeyRequired, isHermesProvider, isLocalAIBaseUrl, loadAIConfig } from './aiConfig';
import { buildSystemPrompt, parseActionsFromResponse } from './aiPrompt';
import type { AIResponseAction } from './aiPrompt';
import { getBoardContextText } from './boardContext';
import type { BoardAction } from './boardActions';
import type { ProjectGroup } from '../types';

// ─── 工具函数 ───

function getBasePath(baseUrl: string): string {
  try {
    const pathname = new URL(baseUrl).pathname.replace(/\/+$/, '');
    return pathname === '/' ? '' : pathname;
  } catch {
    return '';
  }
}

/**
 * 拼接请求 URL：
 * - 本地直接拼 baseUrl + path
 * - 远程走 /api/llm 代理
 */
function buildUrl(path: string, baseUrl: string): string {
  if (isLocalAIBaseUrl(baseUrl)) {
    // 本地服务直接请求，不走 proxy
    const base = baseUrl.replace(/\/+$/, '');
    return `${base}${path}`;
  }
  // 远程走 Vite proxy
  return `/api/llm${getBasePath(baseUrl)}${path}`;
}

/**
 * 构造 headers
 */
function buildHeaders(apiKey: string, baseUrl: string): Record<string, string> {
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const trimmedApiKey = apiKey.trim();
  if (trimmedApiKey) {
    h['Authorization'] = `Bearer ${trimmedApiKey}`;
  }
  // 远程请求需要通过自定义 header 告诉 proxy 真实目标
  if (!isLocalAIBaseUrl(baseUrl)) {
    h['X-Target-Base'] = baseUrl;
  }
  return h;
}

// ─── LLM 调用 ───

export interface LLMCallOptions {
  systemPrompt: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

/**
 * 统一的非流式 LLM 调用
 * 借鉴 openhanako/core/llm-client.js 的 callText()
 */
export async function callLLM(opts: LLMCallOptions): Promise<string> {
  const config = loadAIConfig();
  if (!hasAIConnectionConfig(config)) {
    throw new Error(
      isApiKeyRequired(config)
        ? '未配置 API Key，请在设置中配置'
        : '未配置 AI 服务地址，请在设置中配置'
    );
  }

  const {
    systemPrompt,
    messages,
    temperature = 0.7,
    maxTokens = 4096,
    timeoutMs = isHermesProvider(config) ? 120000 : 60000,
  } = opts;

  // 构造 OpenAI-compatible 请求
  const allMessages: Array<{ role: string; content: string }> = [];
  if (systemPrompt) {
    allMessages.push({ role: 'system', content: systemPrompt });
  }
  allMessages.push(...messages);

  const url = buildUrl('/chat/completions', config.baseUrl);
  const headers = buildHeaders(config.apiKey, config.baseUrl);

  // ── 使用 SSE 流式请求，手动拼接 content ──
  // 原因：本地代理 (如 localhost:8317) 在非流式模式下可能返回 content:null
  // 流式模式下 delta.content 通常能正确传回
  const body = {
    model: config.model,
    messages: allMessages,
    temperature,
    max_tokens: maxTokens,
    stream: true,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      const errorText = await res.text();
      let errorData: any = null;
      try { errorData = JSON.parse(errorText); } catch {}
      const msg = errorData?.error?.message || `HTTP ${res.status}`;

      if (res.status === 401 || res.status === 403) {
        throw new Error(`API Key 验证失败：${msg}`);
      }
      if (res.status === 429) {
        throw new Error('请求太频繁，请稍后再试');
      }
      throw new Error(`LLM 调用失败：${msg}`);
    }

    // 读取 SSE 流
    const reader = res.body?.getReader();
    if (!reader) {
      throw new Error('无法读取响应流');
    }

    const decoder = new TextDecoder();
    let contentParts: string[] = [];
    let reasoningParts: string[] = [];
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // 按行处理 SSE 事件
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // 保留未完成的最后一行

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === 'data: [DONE]') continue;
        if (!trimmed.startsWith('data: ')) continue;

        const jsonStr = trimmed.slice(6); // 去掉 "data: " 前缀
        try {
          const chunk = JSON.parse(jsonStr);
          const delta = chunk?.choices?.[0]?.delta;
          if (delta?.content) {
            contentParts.push(delta.content);
          }
          if (delta?.reasoning_content) {
            reasoningParts.push(delta.reasoning_content);
          }
        } catch {
          // 忽略无法解析的行
        }
      }
    }

    let text = contentParts.join('').trim();

    // 后备：如果 content 仍为空，尝试 reasoning_content
    if (!text && reasoningParts.length > 0) {
      text = reasoningParts.join('').trim();
    }

    if (!text) {
      throw new Error(
        '模型返回了空内容（流式模式）。\n' +
        `content chunks: ${contentParts.length}, reasoning chunks: ${reasoningParts.length}\n` +
        '请检查本地代理是否正常工作。'
      );
    }

    // 清理 <think> 标签
    return text.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('AI 请求超时，请检查网络连接');
    }
    throw err;
  }
}

// ─── 获取模型列表 ───

export interface ModelInfo {
  id: string;
  owned_by?: string;
}

/**
 * 调用 GET /models 获取可用模型列表
 * 这是 OpenAI-compatible API 的标准端点，比 chat/completions 更适合测试连接
 */
export async function fetchModels(): Promise<ModelInfo[]> {
  const config = loadAIConfig();
  if (!hasAIConnectionConfig(config)) {
    throw new Error(
      isApiKeyRequired(config)
        ? '未配置 API Key'
        : '未配置 AI 服务地址'
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const url = buildUrl('/models', config.baseUrl);
    const res = await fetch(url, {
      method: 'GET',
      headers: buildHeaders(config.apiKey, config.baseUrl),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      const errorData = await res.json().catch(() => null);
      const msg = errorData?.error?.message || `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) {
        throw new Error(`API Key 验证失败：${msg}`);
      }
      throw new Error(`获取模型列表失败：${msg}`);
    }

    const data = await res.json();
    // OpenAI 格式：{ data: [{ id: "gpt-4o", ... }] }
    const models: ModelInfo[] = (data?.data || []).map((m: any) => ({
      id: m.id,
      owned_by: m.owned_by,
    }));

    return models;
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('请求超时，请检查网络连接');
    }
    throw err;
  }
}

// ─── 高层 AI 接口 ───

/**
 * 核心函数：自然语言 → BoardAction[]
 * 将用户输入和当前画板上下文发送给模型，解析返回的操作
 */
export interface AIAttachment {
  type: 'url' | 'image';
  value: string;
}

/** 对话历史条目（从 UI 层传入） */
export interface ChatHistoryEntry {
  role: 'user' | 'system';
  text: string;
}

/**
 * 将 UI 层的 chatMessages 转换为 LLM API 格式的 messages，
 * 过滤掉状态提示（思考中、错误等），只保留有意义的对话轮次。
 * 限制最近 MAX_HISTORY_TURNS 轮以控制 token 用量。
 */
const MAX_HISTORY_TURNS = 20;

function buildHistoryMessages(
  history: ChatHistoryEntry[]
): Array<{ role: string; content: string }> {
  // 过滤掉系统状态消息（表情开头的临时提示），只保留实质内容
  const meaningful = history.filter(msg => {
    if (msg.role === 'system') {
      // 保留 AI 执行结果摘要，过滤掉临时状态
      const text = msg.text;
      if (text.startsWith('🤔') || text.startsWith('🔗 检测到')) return false; // 思考中
      if (text.startsWith('❌')) return false; // 错误
      if (text.startsWith('⚠️')) return false; // 警告/降级
      if (text.startsWith('🔄')) return false; // 模型切换
      return true;
    }
    return true;
  });

  // 取最近 N 条
  const recent = meaningful.slice(-MAX_HISTORY_TURNS);

  return recent.map(msg => ({
    role: msg.role === 'user' ? 'user' : 'assistant',
    content: msg.text,
  }));
}

export async function processAICommand(
  userInput: string,
  group: ProjectGroup,
  selectedIds?: Set<string>,
  attachments?: AIAttachment[],
  chatHistory?: ChatHistoryEntry[],
): Promise<AIResponseAction[]> {
  const boardContext = getBoardContextText(group, selectedIds);
  const systemPrompt = buildSystemPrompt();

  // 构建对话历史（如果有的话）
  const historyMessages = chatHistory && chatHistory.length > 0
    ? buildHistoryMessages(chatHistory)
    : [];

  // 构建当前用户消息，包含附件上下文
  let userMessage = '';

  if (boardContext) {
    userMessage += `当前画板状态:\n${boardContext}\n\n`;
  }

  // 注入附件上下文，引导 AI 使用对应的组合操作
  if (attachments && attachments.length > 0) {
    const urlAttachments = attachments.filter(a => a.type === 'url');
    const imageAttachments = attachments.filter(a => a.type === 'image');

    if (urlAttachments.length > 0) {
      userMessage += `[系统提示: 用户消息中包含以下链接，请使用 create_link_summary 操作类型]\n`;
      urlAttachments.forEach(a => { userMessage += `链接: ${a.value}\n`; });
      userMessage += '\n';
    }

    if (imageAttachments.length > 0) {
      userMessage += `[系统提示: 用户消息中包含以下图片链接，请使用 create_image_analysis 操作类型]\n`;
      imageAttachments.forEach(a => { userMessage += `图片: ${a.value}\n`; });
      userMessage += '\n';
    }
  }

  userMessage += `用户指令: ${userInput}`;

  // 组合：历史消息 + 当前消息
  const allMessages = [
    ...historyMessages,
    { role: 'user', content: userMessage },
  ];

  const config = loadAIConfig();
  const raw = await callLLM({
    systemPrompt,
    messages: allMessages,
    // Hermes Agent 有工具调用循环，给更长超时
    timeoutMs: isHermesProvider(config) ? 120000 : 60000,
  });

  return parseActionsFromResponse(raw);
}

/**
 * 测试连接 — 通过 GET /models 验证 API Key 和连接
 * 成功返回模型列表，失败返回错误信息
 */
export async function testConnection(): Promise<{ ok: boolean; message: string; models?: ModelInfo[] }> {
  try {
    const models = await fetchModels();
    return {
      ok: true,
      message: `获取到 ${models.length} 个模型`,
      models,
    };
  } catch (err: any) {
    return { ok: false, message: err.message };
  }
}
