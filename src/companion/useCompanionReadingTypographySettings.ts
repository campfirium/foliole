import { useCallback, useEffect, useMemo, useState } from 'react';

import { activateReadingFont } from './companionReadingFonts';
import { readingMarginStyle } from './companionReadingMargins';
import { useCompanionReadingScope } from './companionReadingScope';
import {
  type CompanionReadingTypographySettings,
  loadReadingTypographySettings,
  normalizeReadingTypographySettings,
  saveReadingTypographySettings
} from './companionReadingTypographySettings';

export function useCompanionReadingTypographySettings() {
  const scope = useCompanionReadingScope();
  const [loaded, setLoaded] = useState(() => ({ scope, settings: loadReadingTypographySettings() }));
  // The reader that opens next can render before the previous one has handed its scope back.
  if (loaded.scope !== scope) setLoaded({ scope, settings: loadReadingTypographySettings() });
  const settings = loaded.settings;
  const [saveError, setSaveError] = useState(false);
  const [fontLoadError, setFontLoadError] = useState(false);
  const updateSettings = useCallback((nextSettings: CompanionReadingTypographySettings) => {
    const next = normalizeReadingTypographySettings(nextSettings);
    if (next.fontFamily !== settings.fontFamily) next.fontWeight = 400;
    if (!saveReadingTypographySettings(next)) {
      setSaveError(true);
      return false;
    }
    setLoaded(previous => ({ ...previous, settings: next }));
    setSaveError(false);
    return true;
  }, [settings.fontFamily]);

  useEffect(() => {
    setFontLoadError(false);
    if (!settings.fontFamily.startsWith('custom:')) return;
    let active = true;
    void activateReadingFont(settings.fontFamily.slice(7)).then((found) => {
      if (active && !found) {
        updateSettings({ ...settings, fontFamily: 'sans' });
      }
    }).catch(() => { if (active) setFontLoadError(true); });
    return () => { active = false; };
  }, [settings, updateSettings]);

  const marginStyle = useMemo(() => readingMarginStyle(settings), [settings]);
  return { settings, marginStyle, updateSettings, saveError, fontLoadError };
}
