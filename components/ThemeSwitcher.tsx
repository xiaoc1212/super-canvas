import React from 'react';
import { useTheme, ThemeName } from '../ThemeContext';
import { Sun, Moon, Waves } from 'lucide-react';

const themes: { key: ThemeName; label: string; icon: React.FC<any>; preview: string }[] = [
  { key: 'light', label: '白色系', icon: Sun, preview: '#f4f5f8' },
  { key: 'dark', label: '黑色系', icon: Moon, preview: '#18181b' },
];

export const ThemeSwitcher: React.FC = () => {
  const { theme, setTheme } = useTheme();

  return (
    <div className="flex items-center gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--color-surface)' }}>
      {themes.map(({ key, label, icon: Icon, preview }) => (
        <button
          key={key}
          onClick={() => setTheme(key)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all duration-200 ${
            theme === key
              ? 'shadow-sm'
              : 'opacity-60 hover:opacity-100'
          }`}
          style={{
            backgroundColor: theme === key ? 'var(--color-primary)' : 'transparent',
            color: theme === key ? '#fff' : 'var(--color-text-secondary)',
          }}
          title={label}
        >
          <Icon size={13} />
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
};
