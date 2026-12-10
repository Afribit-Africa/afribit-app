import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import AiMark from '../assets/apps/ai.svg';
import ChatMark from '../assets/apps/chat.svg';
import DiagnosticsMark from '../assets/apps/diagnostics.svg';
import FundMark from '../assets/apps/fund.svg';
import MeshMark from '../assets/apps/mesh.svg';
import ProfileMark from '../assets/apps/profile.svg';
import TasksMark from '../assets/apps/tasks.svg';
import WalletMark from '../assets/apps/wallet.svg';
import { appIconColor, appIconSize, type AppIconId } from './tokens';

const marks = {
  ai: AiMark,
  chat: ChatMark,
  diagnostics: DiagnosticsMark,
  fund: FundMark,
  mesh: MeshMark,
  profile: ProfileMark,
  tasks: TasksMark,
  wallet: WalletMark,
} satisfies Record<AppIconId, typeof AiMark>;

function isAppIconId(id: string): id is AppIconId {
  return Object.prototype.hasOwnProperty.call(marks, id);
}

/** Decorative mark. The parent action supplies the localized app name. */
export function AppIcon({ id, size = appIconSize.regular, muted = false }: {
  id: string;
  size?: number;
  muted?: boolean;
}) {
  const known = isAppIconId(id);
  const palette = muted ? appIconColor.muted : known ? appIconColor[id] : appIconColor.fallback;
  const Mark = known ? marks[id] : null;

  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.tile, { width: size, height: size, borderRadius: size * appIconSize.cornerRatio, backgroundColor: palette.tile }]}
    >
      {Mark
        ? <Mark width={size} height={size} color={palette.mark} />
        : <Ionicons name="apps" size={size * appIconSize.fallbackRatio} color={palette.mark} />}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center' },
});
