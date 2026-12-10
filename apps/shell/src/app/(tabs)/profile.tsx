import { Avatar, Card, Divider, Icon, ListRow, Screen, Text, color, radius, space, touchTarget } from '@afribit/design';
import { router } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { strings } from '../../i18n';
import { DIAGNOSTICS_BUILD } from '../../release-policy';
import { shortNpub } from '../../shell/identity';
import { useAvatarVisibility } from '../../shell/useAvatarVisibility';
import { useShell } from '../../shell/ShellProvider';

export default function Profile() {
  const { setup, npub } = useShell();
  const t = strings[setup.locale];
  const name = setup.nickname || t.profileTitle;
  const avatar = useAvatarVisibility();
  const shortKey = npub ? shortNpub(npub) : undefined;
  const rows = [
    { title: t.profileIdentity, icon: 'key-outline', pathname: '/profile/identity' },
    { title: t.profileSecurity, icon: 'shield-checkmark-outline', pathname: '/profile/security' },
    { title: t.profilePrivacy, icon: 'eye-outline', pathname: '/profile/privacy' },
    { title: t.profileNotifications, icon: 'notifications-outline', pathname: '/profile/notifications' },
    { title: t.profileSounds, icon: 'volume-medium-outline', pathname: '/profile/sounds' },
    { title: t.language, icon: 'language-outline', pathname: '/profile/language' },
    { title: t.help, icon: 'help-circle-outline', pathname: '/profile/help' },
    { title: t.profileAbout, icon: 'information-circle-outline', pathname: '/profile/about' },
    ...(DIAGNOSTICS_BUILD ? [{ title: t.profileDeveloper, icon: 'construct-outline', pathname: '/profile/developer' } as const] : []),
  ] as const;
  return (
    <Screen edges={['top']} onScroll={avatar.onScroll}>
      <Text accessibilityRole="header" variant="screen">{t.profileTitle}</Text>
      <Pressable testID="profile-edit" accessibilityRole="button" accessibilityLabel={[name, shortKey, t.profileEdit].filter(Boolean).join(', ')}
        onLayout={avatar.onLayout} onPress={() => router.push('/profile/edit')} style={styles.header}>
        <Avatar id={setup.avatarId} name={name} size={touchTarget} motion={setup.avatarMotion} visible={avatar.visible} />
        <View style={styles.headerText}>
          <Text variant="section">{name}</Text>
          {shortKey ? <Text variant="supporting" tone="muted">{shortKey}</Text> : null}
        </View>
        <Icon name="chevron-forward" tint={color.textMuted} size={space.l} />
      </Pressable>
      <Card>
        {rows.map(({ icon, title, pathname }, index) => (
          <Fragment key={pathname}>
            {index ? <Divider /> : null}
            <ListRow testID={pathname.slice(1).replace('/', '-')} icon={icon} title={title} onPress={() => router.push(pathname)} />
          </Fragment>
        ))}
      </Card>
      <Card>
        <ListRow testID="profile-reset" icon="refresh-outline" title={t.profileReset} onPress={() => router.push('/profile/reset')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: color.accentTint, borderRadius: radius.card, minHeight: touchTarget, flexDirection: 'row', alignItems: 'center', gap: space.l, padding: space.l },
  headerText: { flex: 1, gap: space.xs },
});
