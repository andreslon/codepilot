/** Opens a pull request with the branch in use. The push, when it is missing, is part of what the person accepts. */
import { useState } from 'react';
import { TextField } from '../affect/text-field';
import { TextArea } from '../affect/text-area';
import { Checkbox } from '../affect/checkbox';
import { useTranslation } from 'react-i18next';
import type { Outputs } from '../../shared/contract';
import { call } from '../api';
import { attempt, notify, openPull, preferredAi, useApp } from '../state';
import { aiName, Button, Dialog, field, H2 } from './ui';

export type Prepared = Outputs['github.prepare'];
export function NewPull({
  path,
  projectId,
  ready,
  onClose,
}: {
  path: string;
  projectId: string;
  ready: Prepared;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(ready.title);
  const [body, setBody] = useState('');
  const [writing, setWriting] = useState(false);
  const ai = useApp((s) => preferredAi(s.projects.find((p) => p.id === projectId) ?? null));
  const write = async (form: HTMLFormElement | null) => {
    if (!ai) return notify(t('session.noAi'), true);
    setWriting(true);
    await attempt(async () => {
      const base = (form ? field(form, 'base') : ready.base).trim() || ready.base;
      const text = await call('git.pullText', { path, base, ai });
      if (text.title) setTitle(text.title);
      setBody(text.body);
    });
    setWriting(false);
  };
  const create = async (form: HTMLFormElement) => {
    setBusy(true);
    const ok = await attempt(async () => {
      if (ready.push) await call('git.sync', { path, action: 'push' });
      const number = await call('github.create', {
        path,
        head: ready.head,
        title: title.trim(),
        body,
        base: field(form, 'base').trim(),
        draft: field(form, 'draft') === 'on',
      });
      onClose();
      openPull({ repo: ready.repo, number, title, folder: path, projectId });
    }, t('newPull.created'));
    if (!ok) setBusy(false);
  };
  return (
    <Dialog label={t('newPull.title')} onClose={onClose} className="wide">
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void create(e.currentTarget);
        }}
      >
        <H2 icon="git-pull-request-create">{t('newPull.title')}</H2>
        <div className="pullhead">
          <p className="mut">{t('newPull.from', { head: ready.head, repo: ready.repo })}</p>
          <Button
            icon="sparkle"
            busy={writing}
            disabled={busy || writing}
            title={ai ? t('git.write', { ai: aiName(ai) }) : t('session.noAi')}
            onClick={(e) => write(e.currentTarget.closest('form'))}
          >
            {t('newPull.write')}
          </Button>
        </div>
        <TextField
          label={t('newPull.name')}
          name="title"
          required
          maxLength={250}
          autoFocus
          value={title}
          disabled={writing}
          onChange={(e) => setTitle(e.target.value)}
        />
        <TextArea
          label={t('newPull.body')}
          name="body"
          minRows={7}
          maxRows={14}
          maxLength={60_000}
          value={body}
          disabled={writing}
          onChange={(e) => setBody(e.target.value)}
        />
        <TextField
          label={t('newPull.base')}
          inputClassName="mono"
          name="base"
          required
          maxLength={200}
          defaultValue={ready.base}
        />
        <Checkbox label={t('newPull.draft')} name="draft" />
        <div className="btns end">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" primary icon="git-pull-request-create" busy={busy}>
            {t(ready.push ? 'newPull.pushCreate' : 'newPull.create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
