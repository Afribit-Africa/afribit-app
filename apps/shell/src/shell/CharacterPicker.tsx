import { Avatar, Card, Choice, Text, appIconSize, avatarCharacters, color, radius, space, touchTarget } from '@afribit/design';
import type { Locale } from '@afribit/feature-sdk';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { strings } from '../i18n';

export function CharacterPicker({ id, motion, name, locale, onSelect, onMotion, visible, onLayout }: {
  id: string; motion: boolean; name: string; locale: Locale; onSelect(id: string): void; onMotion(motion: boolean): void;
  visible: boolean; onLayout(event: LayoutChangeEvent): void;
}) {
  const t = strings[locale];
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 320;
  return (
    <>
      <View onLayout={onLayout}>
        <Card>
          <View style={styles.preview}>
            <Avatar id={id} name={name} size={appIconSize.hero} motion={motion} visible={visible} />
            <Text style={styles.name} variant="section">{avatarCharacters.find((item) => item.id === id)?.label[locale]}</Text>
          </View>
        </Card>
      </View>
      <Card>
        {Platform.OS === 'ios' ? <Text variant="supporting" tone="muted">{t.profileAvatarIos}</Text> : null}
        <Choice testID="avatar-moving" label={t.profileAvatarMoving} selected={motion} onPress={() => onMotion(true)} />
        <Choice testID="avatar-still" label={t.profileAvatarStill} selected={!motion} onPress={() => onMotion(false)} />
      </Card>
      <View style={styles.grid}>
        {avatarCharacters.map((character) => (
          <Pressable key={character.id} testID={`avatar-${character.id}`} accessibilityRole="radio"
            accessibilityLabel={character.label[locale]} accessibilityState={{ checked: id === character.id }}
            onPress={() => onSelect(character.id)} style={[styles.choice, narrow ? styles.two : styles.three, id === character.id && styles.selected]}>
            <Avatar id={character.id} name={character.label[locale]} size={appIconSize.tile} />
            <Text variant="supporting" style={styles.choiceText}>{character.label[locale]}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', alignItems: 'center', gap: space.l },
  name: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.s },
  choice: { alignItems: 'center', justifyContent: 'center', gap: space.s, padding: space.s, minHeight: touchTarget,
    backgroundColor: color.surfaceRaised, borderWidth: 1, borderColor: color.divider, borderRadius: radius.card },
  selected: { backgroundColor: color.accentTint, borderColor: color.accent },
  two: { width: '48%' },
  three: { width: '32%' },
  choiceText: { textAlign: 'center' },
});
