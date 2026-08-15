import { useSwitcherStore } from '../store/useSwitcherStore';
import { OVERLAY_THEMES } from '../lib/overlayThemes';

export function ThemePicker() {
  const activeThemeId = useSwitcherStore((s) => s.activeThemeId);
  const setActiveThemeId = useSwitcherStore((s) => s.setActiveThemeId);

  return (
    <div className="theme-picker">
      <span className="theme-picker__label">Theme</span>
      {OVERLAY_THEMES.map((theme) => {
        const isActive = theme.id === activeThemeId;
        return (
          <button
            key={theme.id}
            className={`theme-picker__swatch${isActive ? ' theme-picker__swatch--active' : ''}`}
            style={{ backgroundColor: theme.swatch }}
            title={theme.name}
            onClick={() => setActiveThemeId(theme.id)}
          />
        );
      })}
    </div>
  );
}
