import { requireOptionalNativeModule } from 'expo';

interface AfribitCrashRecorderNative {
  lastCrash(): string | null;
  clearLastCrash(): boolean;
}

const native = requireOptionalNativeModule<AfribitCrashRecorderNative>('AfribitCrashRecorder');

/** The last crash this phone recorded, or null when there is none (or no native module, as in tests). */
export function lastCrash(): string | null {
  try {
    return native?.lastCrash() ?? null;
  } catch {
    return null;
  }
}

export function clearLastCrash(): void {
  try {
    native?.clearLastCrash();
  } catch {
    // Nothing to clear.
  }
}
