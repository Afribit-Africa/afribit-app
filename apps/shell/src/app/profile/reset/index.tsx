import { Button, Card, ListRow, Text, color } from '@afribit/design';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, TextInput, ToastAndroid } from 'react-native';
import { strings, type Strings } from '../../../i18n';
import { askDeviceLock, useProfileActions, useResetSummary } from '../../../shell/profileApi';
import { ProfilePage, profileInput } from '../../../shell/ProfilePage';
import { resetNotice } from '../../../shell/resetNotice';
import { useShell } from '../../../shell/ShellProvider';

type Step = 'choose' | 'review' | 'confirm';

export default function Reset() {
  const { setup, updateSetup } = useShell();
  const t = strings[setup.locale];
  const { resetSettings, eraseAccount } = useProfileActions();
  const [step, setStep] = useState<Step>('choose');
  const [typed, setTyped] = useState('');
  const [noLock, setNoLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const working = useRef(false);
  const focused = useRef(false);
  const valid = typed.trim().toUpperCase() === t.profileRemoveWord;

  const back = useCallback(() => {
    if (working.current) return true;
    if (step === 'choose') return false;
    setStep(step === 'confirm' ? 'review' : 'choose');
    setTyped('');
    setNoLock(false);
    setError(undefined);
    return true;
  }, [step]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    return () => {
      focused.current = false;
      subscription.remove();
    };
  }, [back]));

  const resetPreferences = async () => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await resetSettings();
      if (setup.locale !== 'en') await updateSetup({ locale: 'en' });
      if (Platform.OS === 'android') ToastAndroid.show(t.profileResetSaved, ToastAndroid.SHORT);
      else Alert.alert(t.profileResetSaved);
      router.back();
    } catch {
      setError(t.profileSaveFailed);
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!valid || working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      if (!noLock) {
        const result = await askDeviceLock(t.profileRemoveConfirm);
        if (!focused.current) return;
        if (result === 'cancelled') {
          setError(t.profileRemoveCancelled);
          return;
        }
        if (result === 'no-lock') {
          setNoLock(true);
          return;
        }
      }
      await eraseAccount();
      resetNotice.show(setup.locale);
      // Welcome redirects once the root switches to its protected onboarding stack.
    } catch {
      setError(t.profileRemoveFailed);
      if (!focused.current) Alert.alert(t.profileRemoveFailed);
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  if (step === 'choose') {
    return (
      <ProfilePage title={t.profileReset} backDisabled={busy}>
        <Card>
          <Text variant="section">{t.profileResetSettings}</Text>
          <Text>{t.profileResetSettingsBody}</Text>
          <Button testID="profile-reset-settings" label={t.profileResetSettings} kind="secondary" busy={busy}
            onPress={() => void resetPreferences()} />
        </Card>
        <Card>
          <Text variant="section">{t.profileRemove}</Text>
          <Text>{t.profileRemoveBody}</Text>
          <Button testID="profile-remove-review" label={t.continue} kind="secondary" disabled={busy}
            onPress={() => { setError(undefined); setStep('review'); }} />
        </Card>
        {error ? <Text accessibilityRole="alert" tone="error">{error}</Text> : null}
      </ProfilePage>
    );
  }
  if (step === 'review') {
    return (
      <ProfilePage title={t.profileResetReview} onBack={back}
        footer={<Button testID="profile-remove-confirm" label={t.continue} onPress={() => setStep('confirm')} />}>
        <ResetChecklist t={t} />
      </ProfilePage>
    );
  }
  return (
    <ProfilePage title={t.profileRemoveConfirm} onBack={back} backDisabled={busy}
      footer={<Button testID="profile-remove-submit" label={t.profileRemoveButton} disabled={!valid} busy={busy}
        onPress={() => void remove()} />}>
      <Card>
        <Text>{t.profileRemoveType}</Text>
        <Text variant="section">{t.profileRemoveWord}</Text>
        <TextInput testID="profile-remove-word" accessibilityLabel={t.profileRemoveType} value={typed}
          onChangeText={setTyped} autoCorrect={false} spellCheck={false} autoComplete="off" autoCapitalize="characters"
          editable={!busy} maxLength={16} placeholder={t.profileRemoveWord} placeholderTextColor={color.textMuted} style={profileInput} />
      </Card>
      {noLock ? <Text accessibilityRole="alert" tone="warning">{t.profileRemoveNoLock}</Text> : null}
      {error ? <Text accessibilityRole="alert" tone="error">{error}</Text> : null}
    </ProfilePage>
  );
}

function ResetChecklist({ t }: { t: Strings }) {
  const { identityBackedUp, activePasses, loading } = useResetSummary();
  return (
    <>
      {!identityBackedUp ? (
        <Card>
          <Text tone="warning" variant="section">{t.profileResetKey}</Text>
          <Button label={t.profileResetBackup} kind="secondary" onPress={() => router.push('/profile/identity-backup')} />
        </Card>
      ) : null}
      {loading || activePasses === null ? <Card><Text tone="warning">{t.profileResetPassUnknown}</Text></Card>
        : activePasses > 0 ? (
          <Card>
            <ListRow icon="ticket-outline" title={t.profileResetPassCount} detail={String(activePasses)} />
            <Text tone="warning">{t.profileResetPasses}</Text>
          </Card>
        ) : null}
      <Card><Text>{t.profileResetWallet}</Text></Card>
    </>
  );
}
