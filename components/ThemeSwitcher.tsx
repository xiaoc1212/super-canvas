import React from 'react';
import { useTheme, ThemeName } from '../ThemeContext';
import { Sun, Moon, Crown, Sparkles } from 'lucide-react';

const themes: { key: ThemeName; label: string; icon: React.FC<any>; preview: string }[] = [
  { key: 'light', label: '白色系', icon: Sun, preview: '#f4f5f8' },
  { key: 'dark', label: '黑色系', icon: Moon, preview: '#18181b' },
  { key: 'hermes-light', label: 'Hermes 亮', icon: Sparkles, preview: '#FEFCF7' },
  { key: 'hermes-dark', label: 'Hermes 暗', icon: Crown, preview: '#0D0D1A' },
];

export const ThemeSwitcher: React.FC = () => {
  const { theme, setTheme } = useTheme();

  return (
    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--color-surface)' }}>
      {themes.map(({ key, label, icon: Icon, preview }) => (
        <button
          key={key}
          onClick={() => setTheme(key)}
          className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all duration-200 ${
            theme === key
              ? 'shadow-sm'
              : 'opacity-60 hover:opacity-100'
          }`}
          style={{
            backgroundColor: theme === key ? 'var(--color-primary)' : 'transparent',
            color: theme === key ? 'var(--color-primary-content, #fff)' : 'var(--color-text-secondary)',
          }}
          title={label}
        >
          <Icon size={13} />
          <span className="hidden sm:inline whitespace-nowrap">{label}</span>
        </button>
      ))}
    </div>
  );
};
