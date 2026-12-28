import { SegmentedControl, type SegmentedOption } from '@/components/SegmentedControl/SegmentedControl';
import { useThemeMode, type ThemeMode } from '@/lib/theme';
import '@/styles/theme-wipe.css';

const THEME_OPTIONS: SegmentedOption<ThemeMode>[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function GeneralPreferences() {
  const [mode, setMode] = useThemeMode();

  return (
    <>
      <h3 className="settings-modal__section-title">General</h3>
      <div className="settings-modal__field">
        <span className="settings-modal__label">Theme</span>
        <div>
          <SegmentedControl ariaLabel="Theme" options={THEME_OPTIONS} value={mode} onChange={setMode} />
        </div>
      </div>
    </>
  );
}
