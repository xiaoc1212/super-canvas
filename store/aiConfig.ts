/**
 * aiConfig.ts — AI Provider 配置管理
 *
 * 借鉴 openhanako 的 provider-registry.js，
 * 用 localStorage 存储 AI 配置，支持多 Provider 预设。
 */

// ─── Provider 预设 ───

export interface ProviderPreset {
  name: string;
  baseUrl: string;
  defaultModel: string;
  models: string[];
}

export const PROVIDERS: Record<string, ProviderPreset> = {
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1-nano', 'o4-mini'],
  },
  deepseek: {
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  hermes: {
    name: 'Hermes Agent',
    baseUrl: 'http://127.0.0.1:8642/v1',
    defaultModel: 'hermes-agent',
    models: ['hermes-agent'],
  },
  custom: {
    name: '自定义',
    baseUrl: 'http://localhost:8317/v1',
    defaultModel: '',
    models: [],
  },
};

// ─── 配置接口 ───

export interface AIConfig {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
  enabled: boolean;
}

const STORAGE_KEY = 'supercanvas_ai_config';
export const AI_CONFIG_UPDATED_EVENT = 'supercanvas:ai-config-updated';

export type AIConfigSaveReason = 'manual-save' | 'manual-test' | 'auto-model-selection';

const DEFAULT_CONFIG: AIConfig = {
  provider: 'custom',
  apiKey: '',
  baseUrl: 'http://localhost:8317/v1',
  model: '',
  enabled: false,
};

export function isLocalAIBaseUrl(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '0.0.0.0';
  } catch {
    return false;
  }
}

export function isApiKeyRequired(config: Pick<AIConfig, 'provider' | 'baseUrl'>): boolean {
  return !isLocalAIBaseUrl(config.baseUrl) && config.provider !== 'custom' && config.provider !== 'hermes';
}

/**
 * 判断是否使用 Hermes Agent 作为后端。
 * Hermes Agent 自带长期记忆和工具执行能力，前端可相应调整行为。
 */
export function isHermesProvider(config: Pick<AIConfig, 'provider'>): boolean {
  return config.provider === 'hermes';
}

export function hasAIConnectionConfig(config: Pick<AIConfig, 'provider' | 'baseUrl' | 'apiKey'>): boolean {
  const baseUrl = config.baseUrl.trim();
  const apiKey = config.apiKey.trim();
  if (!baseUrl) return false;
  return !isApiKeyRequired({ provider: config.provider, baseUrl }) || Boolean(apiKey);
}

function normalizeAIConfig(config: AIConfig): AIConfig {
  const apiKey = config.apiKey.trim();
  const baseUrl = config.baseUrl.trim();
  const model = config.model.trim();

  return {
    ...config,
    apiKey,
    baseUrl,
    model,
    enabled: hasAIConnectionConfig({
      provider: config.provider,
      baseUrl,
      apiKey,
    }),
  };
}

// ─── 读写 ───

export function loadAIConfig(): AIConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return normalizeAIConfig({ ...DEFAULT_CONFIG });
    const parsed = JSON.parse(raw);
    return normalizeAIConfig({ ...DEFAULT_CONFIG, ...parsed });
  } catch {
    return normalizeAIConfig({ ...DEFAULT_CONFIG });
  }
}

export function saveAIConfig(
  config: AIConfig,
  options: { notify?: boolean; reason?: AIConfigSaveReason } = {},
): AIConfig {
  const nextConfig = normalizeAIConfig(config);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig));

  if (options.notify !== false && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AI_CONFIG_UPDATED_EVENT, {
      detail: { reason: options.reason ?? 'manual-save' },
    }));
  }

  return nextConfig;
}

/**
 * 切换 Provider 时，自动填充默认值
 */
export function switchProvider(providerId: string, current: AIConfig): AIConfig {
  const preset = PROVIDERS[providerId];
  if (!preset) return current;
  return {
    ...current,
    provider: providerId,
    baseUrl: preset.baseUrl,
    model: preset.defaultModel,
  };
}
