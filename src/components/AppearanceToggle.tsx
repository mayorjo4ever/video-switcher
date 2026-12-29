import { useAppearance } from '../lib/appearance';

export function AppearanceToggle() {
  const appearance = useAppearance((s) => s.appearance);
  const setAppearance = useAppearance((s) => s.setAppearance);
  const next = appearance === 'dark' ? 'light' : 'dark';

  return (
    <button
      className="livestream-controls__toggle"
      title={`Switch to ${next} mode`}
      onClick={() => setAppearance(next)}
    >
      {next === 'light' ? '☀ Light mode' : '☾ Dark mode'}
    </button>
  );
}
