import { useCallback, useEffect, useState } from 'react';

import type { NativeAssistantSkillSummary } from '../../../../lib/platform/nativeAssistantModelSettingsContract';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { listAssistantSkills, manageAssistantSkill, readAssistantSkill } from '../../../shared/platform/assistantSkillsRuntime';
import { AppButton, AppInput, AppSwitch, AppTextarea, SettingsRow, SettingsSection } from '../../../shared/ui';

import { AideSettingsPaneFrame } from './AideSettingsPaneFrame';

type LoadState = 'failed' | 'loaded' | 'loading';

export function AideSettingsSkillsPane() {
  const t = useTranslation();
  const [skills, setSkills] = useState<NativeAssistantSkillSummary[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    const next = await listAssistantSkills().catch(() => null);
    if (next) setSkills(next);
    setState(next ? 'loaded' : 'failed');
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const act = async (args: Parameters<typeof manageAssistantSkill>[0]) => {
    const result = await manageAssistantSkill(args).catch(() => null);
    const ok = result?.state === 'enabledChanged' || result?.state === 'deleted';
    setError(!ok);
    await reload();
  };

  return (
    <AideSettingsPaneFrame description={t('settings.aideDialog.skills.description')}>
      <SettingsSection ariaLabel={t('settings.aideDialog.skills.section')} title={t('settings.aideDialog.skills.section')}>
        {state === 'failed' ? <p className="px-settings-panel-x text-destructive">{t('settings.aideDialog.skills.loadFailed')}</p> : null}
        {state === 'loaded' && !skills.length ? (
          <p className="px-settings-panel-x text-foreground/64">{t('settings.aideDialog.skills.empty')}</p>
        ) : null}
        {error ? <p className="px-settings-panel-x text-destructive" role="alert">{t('settings.aideDialog.skills.actionFailed')}</p> : null}
        {skills.map((skill) => (
          <SkillRow
            editing={editing === skill.name}
            key={skill.name}
            onAct={(args) => { void act(args); }}
            onEdit={(open) => setEditing(open ? skill.name : null)}
            onSaved={() => { setEditing(null); void reload(); }}
            skill={skill}
          />
        ))}
      </SettingsSection>
    </AideSettingsPaneFrame>
  );
}

function SkillDescription(props: { skill: NativeAssistantSkillSummary }) {
  const t = useTranslation();
  return (
    <>
      <span className="block [overflow-wrap:anywhere]">{props.skill.description}</span>
      {props.skill.hasOtherFiles ? (
        <span className="mt-1 block text-ui-sm text-foreground/56">{t('settings.aideDialog.skills.otherFiles')}</span>
      ) : null}
    </>
  );
}

function SkillEditor(props: { name: string; onClose: () => void; onSaved: () => void }) {
  const t = useTranslation();
  const [draft, setDraft] = useState<{ body: string; description: string; hash: string } | null>(null);
  const [message, setMessage] = useState<'changed' | 'failed' | null>(null);

  useEffect(() => {
    let active = true;
    void readAssistantSkill(props.name).then((skill) => {
      if (!active) return;
      if (skill) setDraft({ body: skill.body, description: skill.description, hash: skill.hash });
      else setMessage('failed');
    }, () => { if (active) setMessage('failed'); });
    return () => { active = false; };
  }, [props.name]);

  const save = async () => {
    if (!draft) return;
    const result = await manageAssistantSkill({
      action: 'save', body: draft.body, description: draft.description, expectedHash: draft.hash, name: props.name
    }).catch(() => null);
    if (result?.state === 'saved') props.onSaved();
    else setMessage(result?.state === 'changed' ? 'changed' : 'failed');
  };

  return (
    <div className="flex flex-col gap-2 px-settings-panel-x pb-3">
      {draft ? (
        <>
          <label className="text-ui-sm text-foreground/64">
            {t('settings.aideDialog.skills.description.label')}
            <AppInput onChange={(event) => setDraft({ ...draft, description: event.target.value })} value={draft.description} />
          </label>
          <label className="text-ui-sm text-foreground/64">
            {t('settings.aideDialog.skills.body.label')}
            <AppTextarea
              className="min-h-40"
              onChange={(event) => setDraft({ ...draft, body: event.target.value })}
              rows={8}
              value={draft.body}
            />
          </label>
        </>
      ) : null}
      {message ? (
        <p className="text-destructive" role="alert">
          {t(message === 'changed' ? 'settings.aideDialog.skills.changed' : 'settings.aideDialog.skills.saveFailed')}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <AppButton onClick={props.onClose} variant="ghost">{t('settings.aideDialog.skills.cancel')}</AppButton>
        <AppButton disabled={!draft} onClick={() => { void save(); }}>{t('settings.aideDialog.skills.save')}</AppButton>
      </div>
    </div>
  );
}

function SkillRow(props: {
  editing: boolean;
  onAct: (args: Parameters<typeof manageAssistantSkill>[0]) => void;
  onEdit: (open: boolean) => void;
  onSaved: () => void;
  skill: NativeAssistantSkillSummary;
}) {
  const t = useTranslation();
  const { skill } = props;
  return (
    <div>
      <SettingsRow controlLayout="inline" description={<SkillDescription skill={skill} />} title={skill.name}>
        <div className="flex items-center gap-2">
          <AppButton
            aria-label={t('settings.aideDialog.skills.edit.aria', { name: skill.name })}
            onClick={() => props.onEdit(!props.editing)}
            variant="ghost"
          >
            {t('settings.aideDialog.skills.edit')}
          </AppButton>
          <AppButton
            aria-label={t('settings.aideDialog.skills.delete.aria', { name: skill.name })}
            onClick={() => { props.onEdit(false); props.onAct({ action: 'delete', name: skill.name }); }}
            variant="ghost"
          >
            {t('settings.aideDialog.skills.delete')}
          </AppButton>
          <AppSwitch
            aria-label={t('settings.aideDialog.skills.toggle.aria', { name: skill.name })}
            checked={skill.enabled}
            onCheckedChange={(enabled) => props.onAct({ action: 'setEnabled', enabled, name: skill.name })}
          />
        </div>
      </SettingsRow>
      {props.editing ? <SkillEditor name={skill.name} onClose={() => props.onEdit(false)} onSaved={props.onSaved} /> : null}
    </div>
  );
}
