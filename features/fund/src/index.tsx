import { Button, Card, Screen, Text, color, radius, space, touchTarget, type as typography } from '@afribit/design';
import type { FeatureProps } from '@afribit/feature-sdk';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { createFundApi, FundError, fundView, linkCode, openRepayment, repaymentStatus, type Grant, type Home, type Vote } from './api';
import { copy } from './copy';

type View = 'boot' | 'consent' | 'account' | 'link' | 'home' | 'grant' | 'vote' | 'repay';
type Message = keyof typeof copy;
const choices: readonly Vote[] = ['approve', 'reject', 'abstain'];

const grantStatus: Partial<Record<string, Message>> = {
  voting: 'voting', recovered: 'recovered', rejected: 'rejected', cancelled: 'withdrawn',
};

export default function Fund({ ctx }: FeatureProps) {
  const latest = useRef(ctx);
  latest.current = ctx;
  const t = (message: Message) => copy[message][ctx.locale];
  const online = ctx.connectivity.state === 'INTERNET' || ctx.connectivity.state === 'DEGRADED';
  const [page, setPage] = useState<View>('boot');
  const [home, setHome] = useState<Home | null>(null);
  const [selected, setSelected] = useState<Grant>();
  const [code, setCode] = useState('');
  const [accountName, setAccountName] = useState<string>();
  const [purpose, setPurpose] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const working = useRef(false);

  const api = () => createFundApi(latest.current);
  async function act(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof FundError ? err.code : 'service_error');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function session<T>(action: (client: ReturnType<typeof createFundApi>) => Promise<T>): Promise<T> {
    const client = api();
    try {
      return await action(client);
    } catch (err) {
      if (!(err instanceof FundError) || !['session_expired', 'signed_out'].includes(err.code)) throw err;
      await client.signIn();
      return action(client);
    }
  }

  async function refresh() {
    try {
      setHome(await session((client) => client.home()));
      setPage('home');
    } catch (err) {
      if (err instanceof FundError && err.code === 'account_unlinked') setPage('account');
      else throw err;
    }
  }

  useEffect(() => {
    void act(async () => {
      if (await latest.current.storage.getItem('identity-consent') !== 'yes') setPage('consent');
      else {
        setPage('home');
        if (online) await refresh();
      }
    });
  }, []);

  useEffect(() => {
    if (online && page === 'home') void act(refresh);
  }, [online]);

  async function accept() {
    await latest.current.storage.setItem('identity-consent', 'yes');
    setPage('home');
    await refresh();
  }

  async function createAccount() {
    const profile = await latest.current.request({ kind: 'profile.read' });
    if (profile.status !== 'profile' || !profile.profile.npub) throw new FundError('identity_unavailable');
    await api().signIn({ nickname: profile.profile.nickname });
    await refresh();
  }

  async function openWebsite(link = false) {
    const opened = await latest.current.request(link ? { kind: 'fund.openWebsite', page: 'link' } : { kind: 'fund.openWebsite' });
    if (opened.status !== 'opened') throw new FundError('service_error');
  }

  async function requestKey(scope: 'grant' | 'repayment', request: object) {
    const storage = latest.current.storage;
    const serialized = JSON.stringify(request);
    const stored = await storage.getItem(scope + '-request');
    const last = stored ? JSON.parse(stored) as { request: string; key: string } : null;
    if (last?.request === serialized) return last.key;
    const key = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2).padEnd(12, '0');
    await storage.setItem(scope + '-request', JSON.stringify({ request: serialized, key }));
    return key;
  }

  function wholeAmount() {
    const value = Number(amount);
    if (!/^\d+$/.test(amount) || !Number.isSafeInteger(value) || value <= 0) throw new FundError('invalidAmount');
    return value;
  }

  async function requestGrant(clan: string) {
    const value = wholeAmount();
    const reason = purpose.trim();
    if (value > 100_000_000) throw new FundError('invalidAmount');
    if (reason.length < 8) throw new FundError('invalidPurpose');
    const key = await requestKey('grant', { clan, value, reason });
    await session((client) => client.grant(clan, value, reason, key));
    await latest.current.storage.removeItem('grant-request');
    await refresh();
    setNotice('grantSaved');
  }

  async function vote(clan: string, grant: string, choice: Vote) {
    await session((client) => client.vote(clan, grant, choice));
    await refresh();
    setNotice('voteSaved');
  }

  async function showInvoice(clan: string, id: string) {
    const invoice = await session((client) => client.invoice(clan, id));
    await refresh();
    setNotice(await openRepayment(latest.current, invoice));
  }

  async function repay(clan: string, grant: Grant) {
    const value = wholeAmount();
    if (value > grant.remaining_sats || value > 10_000_000) throw new FundError('invalidAmount');
    const key = await requestKey('repayment', { clan, grant: grant.id, value });
    const invoice = await session((client) => client.repay(clan, grant.id, value, key));
    await latest.current.storage.removeItem('repayment-request');
    await showInvoice(clan, invoice.request_id);
  }

  async function linkPasskey() {
    if (!(await api().importPasskey())) return;
    await refresh();
    setNotice('welcomeBack');
  }

  async function signOut() {
    await api().signOut();
    await latest.current.storage.removeItem('identity-consent');
    setHome(null);
    setSelected(undefined);
    setCode('');
    setPage('consent');
  }

  const errors: Partial<Record<string, Message>> = {
    link_conflict: 'linkConflict', passkey_unavailable: 'passkeyUnavailable', link_invalid: 'invalidCode', link_expired: 'codeExpired',
    invalidAmount: 'invalidAmount', invalidPurpose: 'invalidPurpose',
  };
  const view = fundView(online, busy, home, error);
  const input = (label: Message, value: string, change: (value: string) => void, length: number, numeric = false, multiline = false) => (
    <>
      <Text variant="supporting">{t(label)}</Text>
      <TextInput accessibilityLabel={t(label)} value={value} onChangeText={change} editable={!busy}
        keyboardType={numeric ? 'number-pad' : 'default'} maxLength={length} multiline={multiline}
        autoCapitalize={label === 'linkCode' ? 'none' : 'sentences'} autoCorrect={label !== 'linkCode'}
        style={[styles.input, multiline && styles.multiline]} />
    </>
  );
  const { clan, grants, repayments } = home ?? { clan: null, grants: [], repayments: [] };
  const back = <Button label={t('back')} kind="quiet" disabled={busy} onPress={() => {
    setError(null);
    setPage(page === 'link' ? 'account' : 'home');
  }} />;

  return (
    <Screen edges={['bottom']}>
      {view === 'offline' && <Text tone="warning" accessibilityLiveRegion="polite">{t('offline')}</Text>}
      {error && error !== 'offline' && <Text tone="error" accessibilityLiveRegion="polite">{t(errors[error] ?? 'error')}</Text>}
      {notice && <Text tone={notice === 'failed' ? 'error' : 'forest'} accessibilityLiveRegion="polite">{t(notice)}</Text>}
      {(page === 'boot' || (page === 'home' && view === 'loading')) && <Text accessibilityLiveRegion="polite">{t('loading')}</Text>}
      {page === 'consent' && <>
        <Text variant="screen">{t('consent')}</Text>
        <Text>{t('consentBody')}</Text>
        <Button label={t('continue')} disabled={!online} busy={busy} onPress={() => void act(accept)} />
      </>}
      {page === 'account' && <>
        <Text variant="screen">{t('existing')}</Text>
        <Text>{t('existingBody')}</Text>
        <Button label={t('haveCode')} onPress={() => { setError(null); setPage('link'); }} />
        <Button label={t('passkey')} kind="secondary" disabled={!online} busy={busy} onPress={() => void act(linkPasskey)} />
        <Text tone="muted">{t('passkeyNext')}</Text>
        <Button label={t('newAccount')} kind="quiet" disabled={!online || busy} onPress={() => void act(createAccount)} />
      </>}
      {page === 'link' && <>
        {back}
        <Text variant="screen">{t('haveCode')}</Text>
        <Text>{t('haveCodeBody')}</Text>
        {input('linkCode', code, setCode, 13)}
        <Text variant="supporting" tone="muted">{t('codeHint')}</Text>
        <Button label={t('useCode')} disabled={!online || busy || !linkCode(code)}
          onPress={() => void act(async () => {
            await api().signIn({ code: linkCode(code) ?? '' });
            setCode('');
            await refresh();
            setNotice('welcomeBack');
          })} />
        <Text tone="muted">{t('steward')}</Text>
        <Button label={t('websiteCode')} kind="quiet" disabled={!online || busy} onPress={() => void act(() => openWebsite(true))} />
        <Button label={t('accountName')} kind="quiet" disabled={busy} onPress={() => void act(async () => {
          const profile = await latest.current.request({ kind: 'profile.read' });
          if (profile.status !== 'profile' || !profile.profile.npub) throw new FundError('identity_unavailable');
          setAccountName(profile.profile.npub);
        })} />
        {accountName && <Text selectable>{accountName}</Text>}
      </>}
      {page === 'home' && <>
        {view === 'empty' && <Text>{t('empty')}</Text>}
        {clan && <>
          <Text variant="label" tone="muted">{t('clan')}</Text>
          <Text variant="screen">{clan.name}</Text>
          <Button label={t('request')} disabled={!online || busy} onPress={() => { setAmount(''); setPurpose(''); setPage('grant'); }} />
          <Text variant="section">{t('grants')}</Text>
          {grants.length === 0 && <Text>{t('noGrants')}</Text>}
          {grants.map((grant) => <Card key={grant.id}>
            <Text variant="section">{grant.purpose}</Text>
            <Text>{grant.amount_sats} sats · {t(grantStatus[grant.status] ?? (grant.remaining_sats ? 'repaying' : 'processing'))}</Text>
            {grant.my_vote && <Text>{t('voteSaved')} {t(grant.my_vote)}</Text>}
            {grant.can_vote && <Button label={t('chooseVote')} kind="secondary" disabled={!online || busy} onPress={() => { setSelected(grant); setPage('vote'); }} />}
            {grant.mine && grant.remaining_sats > 0 && <>
              <Text>{t('remaining')} · {grant.remaining_sats} sats</Text>
              <Button label={t('repay')} kind="secondary" disabled={!online || busy} onPress={() => {
                setSelected(grant);
                setAmount(String(grant.remaining_sats));
                setPage('repay');
              }} />
            </>}
          </Card>)}
          <Text variant="section">{t('repayments')}</Text>
          {repayments.length === 0 && <Text>{t('noRepayments')}</Text>}
          {repayments.map((payment) => <Card key={payment.id}>
            <Text variant="section">{payment.amount_sats} sats</Text>
            <Text>{t(repaymentStatus(payment.status))}</Text>
            {repaymentStatus(payment.status) === 'waiting' && <Button label={t('openPayment')} kind="secondary"
              disabled={!online || busy} onPress={() => void act(() => showInvoice(clan.id, payment.id))} />}
          </Card>)}
        </>}
        <Button label={t('refresh')} kind="secondary" disabled={!online} busy={busy} onPress={() => void act(refresh)} />
        <Button label={t('website')} kind="secondary" disabled={!online || busy} onPress={() => void act(() => openWebsite())} />
        {home && <Button label={t('signOut')} kind="quiet" disabled={!online || busy} onPress={() => void act(signOut)} />}
      </>}
      {page === 'grant' && clan && <>
        {back}
        <Text variant="screen">{t('request')}</Text>
        {input('amount', amount, setAmount, 9, true)}
        {input('purpose', purpose, setPurpose, 1000, false, true)}
        <Button label={t('send')} disabled={!online} busy={busy} onPress={() => void act(() => requestGrant(clan.id))} />
      </>}
      {page === 'vote' && clan && selected && <>
        {back}
        <Text variant="screen">{t('chooseVote')}</Text>
        <Text>{selected.purpose}</Text>
        <Text>{selected.amount_sats} sats</Text>
        {choices.map((choice) => <Button key={choice} label={t(choice)} kind="secondary" disabled={!online || busy}
          onPress={() => void act(() => vote(clan.id, selected.id, choice))} />)}
      </>}
      {page === 'repay' && clan && selected && <>
        {back}
        <Text variant="screen">{t('repay')}</Text>
        <Text>{t('remaining')} · {selected.remaining_sats} sats</Text>
        {input('amount', amount, setAmount, 8, true)}
        <Button label={t('openPayment')} disabled={!online} busy={busy} onPress={() => void act(() => repay(clan.id, selected))} />
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    ...typography.body, minHeight: touchTarget, borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.inputBoundary, backgroundColor: color.white, color: color.ink,
    padding: space.m, borderRadius: radius.control,
  },
  multiline: { minHeight: space.x4, textAlignVertical: 'top' },
});
