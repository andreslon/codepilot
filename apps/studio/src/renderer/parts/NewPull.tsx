/** Opens a pull request with the branch in use. The push, when it is missing, is part of what the person accepts. */
import { useState } from 'react';
import { TextField } from '../affect/text-field';
import { TextArea } from '../affect/text-area';
import { Checkbox } from '../affect/checkbox';
import { useTranslation } from 'react-i18next';
import type { Outputs } from '../../shared/contract';
import { call } from '../api';
import { attempt, openPull } from '../state';
import { Button, Dialog, field, H2 } from './ui';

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
  const create = async (form: HTMLFormElement) => {
    const title = field(form, 'title');
    setBusy(true);
    const ok = await attempt(async () => {
      if (ready.push) await call('git.sync', { path, action: 'push' });
      const number = await call('github.create', {
        path,
        head: ready.head,
        title,
        body: field(form, 'body'),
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
        <p className="mut">{t('newPull.from', { head: ready.head, repo: ready.repo })}</p>
        <TextField
          label={t('newPull.name')}
          name="title"
          required
          maxLength={250}
          autoFocus
          defaultValue={ready.title}
        />
        <TextArea label={t('newPull.body')} name="body" minRows={7} maxRows={14} maxLength={60_000} />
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
