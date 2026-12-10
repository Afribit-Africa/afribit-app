import { Button, Card, Screen, Text, color, radius, space, touchTarget, type as typography } from '@afribit/design';
import type { FeatureProps } from '@afribit/feature-sdk';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, TextInput } from 'react-native';
import { createTasksApi, readDrafts, syncWalletDestination, taskView, TaskError, uploadDraft, type Draft, type Earnings, type Task } from './api';
import { copy } from './copy';

type Page = 'boot' | 'consent' | 'invite' | 'tasks' | 'task' | 'payout';
type Payout = 'unchecked' | 'unavailable' | 'needs-consent' | 'saved';
type Message = keyof typeof copy;

export default function Tasks({ ctx }: FeatureProps) {
  const context = useRef(ctx);
  context.current = ctx;
  const t = (key: Message) => copy[key][ctx.locale];
  const online = ctx.connectivity.state === 'INTERNET' || ctx.connectivity.state === 'DEGRADED';
  const [page, setPage] = useState<Page>('boot');
  const [list, setList] = useState<Task[] | null>(null);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [photoId, setPhotoId] = useState<string>();
  const [editingSaved, setEditingSaved] = useState(false);
  const [pending, setPending] = useState<Draft[]>([]);
  const [payout, setPayout] = useState<Payout>('unchecked');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const active = useRef(false);
  const editing = useRef(false);

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      if (active.current) setError(err instanceof TaskError ? err.code : 'service_error');
    } finally {
      running.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function syncPayout(approve = false) {
    const current = context.current;
    setPayout(await syncWalletDestination(current, createTasksApi(current), approve));
  }

  async function refresh(sendSaved = true) {
    const current = context.current;
    const api = createTasksApi(current);
    let snapshot;
    try {
      snapshot = await api.tasks();
    } catch (err) {
      if (!(err instanceof TaskError) || !['session_expired', 'signed_out'].includes(err.code)) throw err;
      try {
        await api.signIn();
      } catch (signInError) {
        if (signInError instanceof TaskError && signInError.code === 'invite_required') {
          setPage('invite');
          return;
        }
        throw signInError;
      }
      snapshot = await api.tasks();
    }
    if (!active.current) return;
    setList(snapshot.tasks);
    setEarnings(snapshot.earnings);
    const drafts = await readDrafts(current.storage);
    setPending(drafts);
    if (sendSaved && drafts.length && !editing.current) {
      setUploading(true);
      try {
        for (const draft of drafts) {
          await uploadDraft(current, api, draft);
          setPending(await readDrafts(current.storage));
        }
      } finally {
        setUploading(false);
      }
      const updated = await api.tasks();
      setList(updated.tasks);
      setEarnings(updated.earnings);
    }
    await syncPayout();
  }

  async function begin() {
    const current = context.current;
    setPending(await readDrafts(current.storage));
    const consent = await current.storage.getItem('identity-consent');
    if (!active.current) return;
    if (consent !== 'yes') {
      setPage('consent');
      return;
    }
    setPage('tasks');
    if (online) await refresh();
  }

  async function signIn(invite?: string) {
    const current = context.current;
    try {
      await createTasksApi(current).signIn(invite);
    } catch (err) {
      if (err instanceof TaskError && err.code === 'invite_required') {
        setPage('invite');
        return;
      }
      throw err;
    }
    setCode('');
    setPage('tasks');
    await refresh();
  }

  useEffect(() => {
    active.current = true;
    void run(begin);
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (online && page === 'tasks') void run(refresh);
  }, [online]);

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && online && page === 'tasks') void run(refresh);
    });
    return () => listener.remove();
  }, [online, page]);

  async function openTask(item: Task) {
    editing.current = true;
    const draft = pending.find((entry) => entry.taskId === item.id);
    setEditingSaved(false);
    setTask(item);
    setResponses(draft?.responses ?? {});
    setPhotoId(draft?.photoId);
    setPage('task');
    if (online) setTask(await createTasksApi(context.current).task(item.id));
  }

  async function takePhoto() {
    const result = await context.current.request({ kind: 'media.taskPhoto', action: 'capture' });
    if (result.status === 'cancelled') return;
    if (result.status !== 'completed' || result.data?.kind !== 'media.photo') throw new TaskError(result.status === 'unavailable' ? 'camera_permission' : 'photo_missing');
    if (photoId && !pending.some((draft) => draft.photoId === photoId)) {
      await context.current.request({ kind: 'media.taskPhoto', action: 'remove', id: photoId });
    }
    setPhotoId(result.data.id);
  }

  async function save(task: Task) {
    const current = context.current;
    if (task.fields.some((field) => field.required && !responses[field.name]?.trim())
      || (task.evidence_modes.includes('camera') && !photoId)) throw new TaskError('missing');
    const drafts = await readDrafts(current.storage);
    const prior = drafts.find((draft) => draft.taskId === task.id);
    const draft = { taskId: task.id, responses, photoId };
    const next = [...drafts.filter((entry) => entry.taskId !== task.id), draft];
    await current.storage.setItem('pending-evidence', JSON.stringify(next));
    if (prior?.photoId && prior.photoId !== photoId) {
      await current.request({ kind: 'media.taskPhoto', action: 'remove', id: prior.photoId });
    }
    setPending(next);
    editing.current = false;
    setPage('tasks');
    if (online) await refresh();
  }

  async function end() {
    await createTasksApi(context.current).signOut();
    await context.current.storage.removeItem('identity-consent');
    await context.current.storage.removeItem('payout-address');
    setList(null);
    setEarnings(null);
    setTask(null);
    setPayout('unchecked');
    setPage('consent');
  }

  const errorCopy: Partial<Record<string, Message>> = {
    invalid_invite: 'inviteError', link_conflict: 'linkConflict', invalid_evidence: 'rejectedEvidence',
    task_unavailable: 'expired', camera_permission: 'photoPermission', photo_missing: 'rejectedEvidence', missing: 'missing',
  };
  const displayError = error && error !== 'offline' ? errorCopy[error] ?? 'error' : null;
  const view = taskView(online, busy, list?.length ?? null, error);
  const input = (label: string, value: string, change: (value: string) => void, maxLength?: number, multiline?: boolean) => (
    <>
      <Text variant="supporting">{label}</Text>
      <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} value={value}
        onChangeText={change} maxLength={maxLength} multiline={multiline}
        editable={!busy} style={[styles.input, multiline && styles.multiline]} />
    </>
  );
  const taskText = (en: string, sw?: string) => ctx.locale === 'sw' ? sw || en : en;
  const queued = pending.find((draft) => draft.taskId === task?.id);

  return (
    <Screen edges={['bottom']}>
      {(!online || error === 'offline') && <Text tone="warning" accessibilityLiveRegion="polite">{t('offline')}</Text>}
      {displayError && <Text tone="error" accessibilityLiveRegion="polite">{t(displayError)}</Text>}
      {page === 'boot' && <Text accessibilityLiveRegion="polite">{t('loading')}</Text>}
      {page === 'consent' && <>
        <Text variant="screen">{t('consent')}</Text>
        <Text>{t('consentBody')}</Text>
        <Button label={t('continue')} disabled={!online} busy={busy} onPress={() => void run(async () => {
          await context.current.storage.setItem('identity-consent', 'yes');
          await signIn();
        })} />
      </>}
      {page === 'invite' && <>
        <Text variant="screen">{t('invite')}</Text>
        <Text>{t('inviteBody')}</Text>
        {input(t('code'), code, setCode, 160)}
        <Button label={t('continue')} disabled={!online || !code.trim()} busy={busy} onPress={() => void run(() => signIn(code.trim()))} />
      </>}
      {page === 'tasks' && <>
        <Text variant="screen">{t('tasks')}</Text>
        {view === 'loading' && <Text accessibilityLiveRegion="polite">{t('loading')}</Text>}
        {view === 'empty' && <Text>{t('empty')}</Text>}
        {pending.length > 0 && <Card>
          <Text accessibilityLiveRegion="polite">{t(uploading ? 'uploading' : 'queued')} ({pending.length})</Text>
          <Button label={t('retryUpload')} kind="secondary" disabled={!online || busy} onPress={() => void run(refresh)} />
        </Card>}
        {list?.map((item) => <Card key={item.id}>
          <Text variant="section">{taskText(item.title, item.title_sw)}</Text>
          {item.review && <Text tone="muted">{t(item.review)}</Text>}
          <Button label={t('openTask')} kind="secondary" disabled={busy} onPress={() => void run(() => openTask(item))} />
        </Card>)}
        {earnings && <Card>
          <Text variant="section">{t('earnings')}</Text>
          <Text>{t('earned')} · {earnings.earned_sats} sats</Text>
          <Text>{t('paid')} · {earnings.paid_sats} sats · {earnings.paid_kes} KES</Text>
        </Card>}
        {payout !== 'unchecked' && <Card>
          <Text variant="section">{t('payout')}</Text>
          <Text>{t(payout === 'unavailable' ? 'noWallet' : payout === 'saved' ? 'payoutSaved' : 'payoutBody')}</Text>
          {payout === 'unavailable' && <Button label={t('openWallet')} kind="secondary" onPress={() => void run(async () => {
            await context.current.request({ kind: 'app.openService', serviceId: 'wallet' });
          })} />}
          {payout === 'needs-consent' && <Button label={t('continue')} kind="secondary" onPress={() => setPage('payout')} />}
        </Card>}
        <Button label={t(error ? 'retry' : 'refresh')} kind="secondary" disabled={!online} busy={busy} onPress={() => void run(refresh)} />
        <Button label={t('signOut')} kind="quiet" disabled={!online || busy || !list} onPress={() => void run(end)} />
      </>}
      {page === 'task' && task && <>
        <Button label={t('back')} kind="quiet" disabled={busy} onPress={() => {
          editing.current = false;
          setError(null);
          setPage('tasks');
          if (photoId && queued?.photoId !== photoId) {
            void run(async () => { await context.current.request({ kind: 'media.taskPhoto', action: 'remove', id: photoId }); });
          }
        }} />
        <Text variant="screen">{taskText(task.title, task.title_sw)}</Text>
        <Text>{taskText(task.prompt, task.prompt_sw)}</Text>
        {task.help_text && <Text tone="muted">{task.help_text}</Text>}
        {task.source_text && <Card><Text>{task.source_text}</Text></Card>}
        {task.review ? <Text>{t(task.review)}</Text> : queued && !editingSaved ? <>
          <Text>{t('queued')}</Text>
          <Button label={t('editSaved')} onPress={() => setEditingSaved(true)} />
        </> : task.evidence_modes.some((kind) => kind !== 'camera') ? <Text>{t('unsupported')}</Text> : <>
          {task.fields.map((field) => {
            const label = taskText(field.label, field.label_sw);
            return <Card key={field.name}>
              {field.type === 'choice' ? <>
                <Text>{label}</Text>
                {field.options?.map((option) => <Button key={option.value} label={taskText(option.label, option.label_sw)}
                  disabled={busy} kind={responses[field.name] === option.value ? 'primary' : 'secondary'}
                  onPress={() => setResponses({ ...responses, [field.name]: option.value })} />)}
              </> : input(label, responses[field.name] ?? '', (value) => setResponses({ ...responses, [field.name]: value }), field.max_length ?? 1000, field.type === 'textarea')}
            </Card>;
          })}
          {task.evidence_modes.includes('camera') && <>
            {photoId && <Text accessibilityLiveRegion="polite">{t('photoSaved')}</Text>}
            <Button label={t(photoId ? 'retakePhoto' : 'takePhoto')} kind="secondary" disabled={busy} onPress={() => void run(takePhoto)} />
          </>}
          <Button label={t('send')} busy={busy} onPress={() => void run(() => save(task))} />
        </>}
      </>}
      {page === 'payout' && <>
        <Text variant="screen">{t('payout')}</Text>
        <Text>{t('payoutBody')}</Text>
        <Button label={t('payoutYes')} disabled={!online} busy={busy} onPress={() => void run(async () => {
          await syncPayout(true);
          setPage('tasks');
        })} />
        <Button label={t('back')} kind="quiet" disabled={busy} onPress={() => setPage('tasks')} />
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
