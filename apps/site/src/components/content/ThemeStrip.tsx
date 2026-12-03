'use client';
import { setTheme, themes, useTheme } from '@/components/public/ThemeSwitcher';
export function ThemeStrip() {
  const current = useTheme();
  return (
    <div className="theme-strip" aria-label="角色主题">
      {themes.map((theme) => (
        <button key={theme.id} aria-pressed={current === theme.id} data-palette={theme.id} onClick={() => setTheme(theme.id)}>
          <i aria-hidden="true" />
          <span>
            {theme.name}
            <small>{theme.label}</small>
          </span>
        </button>
      ))}
    </div>
  );
}
