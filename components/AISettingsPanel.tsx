/**
 * AISettingsPanel.tsx — AI 配置面板
 *
 * 从"智能对话"面板中打开的浮窗，支持配置 Provider / API Key / Model。
 * 点击"获取模型"按钮后，从 API 拉取模型列表并自动填充下拉选择。
 */

import React, { useState } from 'react';
import { X, Check, AlertCircle, Loader2, Zap, Settings2 } from 'lucide-react';
import {
  hasAIConnectionConfig,
  isApiKeyRequired,
  loadAIConfig,
  saveAIConfig,
  switchProvider,
  PROVIDERS,
  type AIConfig,
} from '../store/aiConfig';
import { testConnection, type ModelInfo } from '../store/aiService';

interface AISettingsPanelProps {
  onClose: () => void;
}

export function AISettingsPanel({ onClose }: AISettingsPanelProps) {
  const [config, setConfig] = useState<AIConfig>(loadAIConfig);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [saved, setSaved] = useState(false);
  /** 从 API 获取到的远程模型列表 */
  const [remoteModels, setRemoteModels] = useState<ModelInfo[]>([]);

  const handleProviderChange = (providerId: string) => {
    const newConfig = switchProvider(providerId, config);
    setConfig(newConfig);
    setTestResult(null);
    setRemoteModels([]); // 切换 provider 清空远程模型列表
  };

  const handleSave = () => {
    const nextConfig = saveAIConfig(config);
    setConfig(nextConfig);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleTest = async () => {
    // 先保存再测试
    const savedConfig = saveAIConfig(config, { reason: 'manual-test' });
    setConfig(savedConfig);
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testConnection();
      setTestResult(result);
      // 成功获取到模型列表 → 回填
      if (result.ok && result.models && result.models.length > 0) {
        setRemoteModels(result.models);
        // 如果当前选择的 model 不在新列表中，自动选第一个
        const ids = result.models.map(m => m.id);
        if (!ids.includes(savedConfig.model)) {
          const newModel = ids[0];
          const nextConfig = { ...savedConfig, model: newModel };
          setConfig(nextConfig);
          saveAIConfig(nextConfig, { reason: 'auto-model-selection' });
        }
      }
    } catch (err: any) {
      setTestResult({ ok: false, message: err.message });
    } finally {
      setTesting(false);
    }
  };

  const currentPreset = PROVIDERS[config.provider] || PROVIDERS.custom;
  const apiKeyRequired = isApiKeyRequired(config);
  const canTestConnection = hasAIConnectionConfig(config);

  // 模型列表优先用远程获取的，否则用预设的
  const modelOptions = remoteModels.length > 0
    ? remoteModels.map(m => m.id)
    : currentPreset.models;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)',
    }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        background: 'var(--th-surface, #fff)',
        borderRadius: '16px',
        width: '440px',
        maxHeight: '80vh',
        overflow: 'auto',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        border: '1px solid var(--th-border, #e0e0e0)',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '20px 24px 16px',
          borderBottom: '1px solid var(--th-border, #e8e8e8)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Settings2 size={20} style={{ color: 'var(--th-accent, #3b82f6)' }} />
            <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 600, color: 'var(--th-text, #1a1a1a)' }}>AI 设置</h2>
          </div>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', cursor: 'pointer', padding: '4px',
            color: 'var(--th-muted, #999)', borderRadius: '6px',
          }}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>

          {/* Provider 选择 */}
          <div>
            <label style={labelStyle}>Provider</label>
            <select
              value={config.provider}
              onChange={(e) => handleProviderChange(e.target.value)}
              style={selectStyle}
            >
              {Object.entries(PROVIDERS).map(([id, preset]) => (
                <option key={id} value={id}>{preset.name}</option>
              ))}
            </select>
          </div>

          {/* API Key */}
          <div>
            <label style={labelStyle}>
              API Key
              {!apiKeyRequired && (
                <span style={{ fontWeight: 400, color: 'var(--th-muted, #999)', marginLeft: '8px', fontSize: '12px' }}>
                  (当前地址可留空)
                </span>
              )}
            </label>
            <input
              type="password"
              autoComplete="new-password"
              value={config.apiKey}
              onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
              placeholder={apiKeyRequired ? 'sk-...' : '本地兼容服务可留空'}
              style={inputStyle}
            />
          </div>

          {/* Base URL */}
          <div>
            <label style={labelStyle}>
              Base URL
              {config.provider !== 'custom' && (
                <span style={{ fontWeight: 400, color: 'var(--th-muted, #999)', marginLeft: '8px', fontSize: '12px' }}>
                  (已预填)
                </span>
              )}
            </label>
            <input
              type="text"
              value={config.baseUrl}
              onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
              placeholder="https://api.openai.com/v1"
              style={inputStyle}
            />
          </div>

          {/* Model 选择 */}
          <div>
            <label style={labelStyle}>
              Model
              {remoteModels.length > 0 && (
                <span style={{ fontWeight: 400, color: '#16a34a', marginLeft: '8px', fontSize: '12px' }}>
                  ✓ 已从 API 获取 {remoteModels.length} 个模型
                </span>
              )}
            </label>
            {modelOptions.length > 0 ? (
              <select
                value={config.model}
                onChange={(e) => setConfig({ ...config, model: e.target.value })}
                style={selectStyle}
              >
                {modelOptions.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={config.model}
                onChange={(e) => setConfig({ ...config, model: e.target.value })}
                placeholder="模型名称，如 gpt-4o-mini"
                style={inputStyle}
              />
            )}
          </div>

          {/* 测试结果 */}
          {testResult && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              display: 'flex', alignItems: 'center', gap: '8px',
              background: testResult.ok ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
              color: testResult.ok ? '#16a34a' : '#dc2626',
              border: `1px solid ${testResult.ok ? 'rgba(34,197,94,0.2)' : 'rgba(239,68,68,0.2)'}`,
            }}>
              {testResult.ok ? <Check size={16} /> : <AlertCircle size={16} />}
              <span>{testResult.ok ? `✅ ${testResult.message}` : `❌ ${testResult.message}`}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px',
          padding: '16px 24px 20px',
          borderTop: '1px solid var(--th-border, #e8e8e8)',
        }}>
          <button onClick={handleTest} disabled={!canTestConnection || testing} style={{
            ...buttonStyle,
            background: 'transparent',
            color: 'var(--th-accent, #3b82f6)',
            border: '1px solid var(--th-accent, #3b82f6)',
            opacity: (!canTestConnection || testing) ? 0.5 : 1,
          }}>
            {testing ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Zap size={14} />}
            {testing ? '获取中...' : '获取模型'}
          </button>
          <button onClick={handleSave} style={{
            ...buttonStyle,
            background: 'var(--th-accent, #3b82f6)',
            color: '#fff',
          }}>
            {saved ? <Check size={14} /> : null}
            {saved ? '已保存' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── 样式 ───

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '13px',
  fontWeight: 500,
  color: 'var(--th-secondary, #666)',
  marginBottom: '6px',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  fontSize: '14px',
  borderRadius: '8px',
  border: '1px solid var(--th-border, #ddd)',
  background: 'var(--th-background, #fafafa)',
  color: 'var(--th-text, #1a1a1a)',
  outline: 'none',
  boxSizing: 'border-box',
  transition: 'border-color 0.2s',
};

const selectStyle: React.CSSProperties = {
  ...inputStyle,
  cursor: 'pointer',
  appearance: 'auto' as any,
};

const buttonStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  padding: '8px 16px',
  fontSize: '13px',
  fontWeight: 500,
  borderRadius: '8px',
  border: 'none',
  cursor: 'pointer',
  transition: 'all 0.2s',
};
