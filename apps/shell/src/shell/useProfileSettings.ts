import { useRef, useState } from 'react';
import { useSettings, type SettingsPatch } from './profileApi';

export function useProfileSettings() {
  const { settings, update } = useSettings();
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async (patch: SettingsPatch) => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await update(patch);
    } catch {
      setFailed(true);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  return { settings, save, busy, failed };
}
