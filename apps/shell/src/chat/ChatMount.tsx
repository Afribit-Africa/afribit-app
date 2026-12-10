import ChatApp, { chatStrings, createChatRuntime } from '@afribit/feature-chat';
import type { FeatureProps } from '@afribit/feature-sdk';
import Constants from 'expo-constants';
import { getRandomBytes } from 'expo-crypto';
import { deleteAsync } from 'expo-file-system/legacy';
import { useMemo, useRef } from 'react';
import type { FeatureContext } from '@afribit/feature-sdk';
import { createChatHost } from '../shell/chatHost';
import { createChatDeps, type ChatNatives } from './chatDeps';
import { createNativeMatrixPort } from './nativeMatrix';
import { pickImage } from './pickImage';

const APP_VERSION = Constants.expoConfig?.version;

/**
 * Mounts the real Chat app (C1) with the shell host and the native Matrix engine,
 * replacing the locked placeholder. ChatApp starts and disposes the runtime itself,
 * so this only wires the dependencies and renders.
 *
 * The runtime is rebuilt only for a new feature, data directory or language. The shell
 * hands over a new `ctx` every time connectivity is probed (every minute and on each
 * network change); rebuilding then dropped the Matrix connection and showed "Opening
 * your secure chat" again. Chat reads the current context through a ref instead, and
 * ChatApp passes connectivity changes to the running runtime.
 */
export default function ChatMount({ ctx }: FeatureProps) {
  const locale = ctx.locale;
  const strings = useMemo(() => chatStrings(locale), [locale]);
  const latest = useRef(ctx);
  latest.current = ctx;
  const featureId = ctx.featureId;
  const dataDir = ctx.paths.dataDir;
  const runtime = useMemo(() => {
    const live = new Proxy({} as FeatureContext, { get: (_target, key) => latest.current[key as keyof FeatureContext] });
    const natives: ChatNatives = {
      loadSdk: () => import('@unomed/react-native-matrix-sdk'),
      randomBytes: getRandomBytes,
      deleteAsync: (path, options) => deleteAsync(path, options),
      appVersion: APP_VERSION,
      pickImage,
    };
    const { host, engine } = createChatDeps(live, natives);
    return createChatRuntime(live, createChatHost(host), createNativeMatrixPort(engine), strings);
  }, [featureId, dataDir, strings]);
  return <ChatApp ctx={ctx} runtime={runtime} strings={strings} />;
}
