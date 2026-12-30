import React from 'react';
import { useTheme, ThemeName } from '../ThemeContext';
import { Sun, Moon } from 'lucide-react';
import { Button } from './ui/button';

const themes: { key: ThemeName; label: string; icon: React.FC<{ className?: string }> }[] = [
  { key: 'light', label: '浅色', icon: Sun },
  { key: 'dark', label: '深色', icon: Moon },
];

export const ThemeSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { theme, setTheme } = useTheme();

  if (compact) {
    const isDark = theme === 'dark';
    const Icon = isDark ? Sun : Moon;
    const label = isDark ? '切换为浅色主题' : '切换为深色主题';
    return (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
        className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-accent hover:text-sidebar-foreground"
        title={label}
        aria-label={label}
      >
        <Icon className="size-4" />
      </Button>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5">
      {themes.map(({ key, label, icon: Icon }) => (
        <Button
          key={key}
          variant="ghost"
          size="sm"
          onClick={() => setTheme(key)}
          className={`h-7 justify-center px-2 text-xs ${
            theme === key
              ? 'bg-background text-foreground shadow-xs hover:bg-accent'
              : 'text-muted-foreground'
          }`}
          title={label}
        >
          <Icon className="size-3.5 opacity-80" />
          <span className="hidden sm:inline">{label}</span>
        </Button>
      ))}
    </div>
  );
};
