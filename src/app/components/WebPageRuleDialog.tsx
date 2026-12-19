import { type FormEvent, type ReactNode, useId, useState } from 'react';

import type { WebPageRule } from '../../../lib/core/import/webPageRule';
import type { WebPageRuleDraft, WebPageRuleField, WebPageRuleSaveResult } from '../../../lib/platform/nativeWebPageRuleContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppInput
} from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

type RuleProblem = Exclude<WebPageRuleSaveResult, { status: 'saved' }>;

function draftOf(rule: WebPageRule | null): WebPageRuleDraft {
  return { content: rule?.content ?? '', remove: rule?.remove ?? '', scope: rule?.scope ?? '', title: rule?.title ?? '' };
}

function problemField(problem: RuleProblem): WebPageRuleField {
  return problem.status === 'scope_taken' ? 'scope' : problem.field;
}

function RuleFieldRow({ error, id, input, label }: { error: string | null; id: string; input: ReactNode; label: string }) {
  return (
    <div className="flex items-start justify-between gap-4 text-ui-sm text-foreground/80">
      <label className="shrink-0 pt-2" htmlFor={id}>{label}</label>
      <div className="w-72 min-w-0">
        {input}
        {error ? <p className="m-0 mt-1 text-error" id={`${id}-error`} role="alert">{error}</p> : null}
      </div>
    </div>
  );
}

function RuleFields({ draft, problem, update }: {
  draft: WebPageRuleDraft;
  problem: RuleProblem | null;
  update: (patch: Partial<WebPageRuleDraft>) => void;
}) {
  const t = useTranslation();
  const id = useId();
  const errorOf = (field: WebPageRuleField) => {
    if (!problem || problemField(problem) !== field) return null;
    if (problem.status === 'scope_taken') return t('settings.import.webRules.error.scopeTaken');
    return t(field === 'scope' ? 'settings.import.webRules.error.scope' : 'settings.import.webRules.error.selector');
  };
  const row = (field: WebPageRuleField, label: string, placeholder: string) => {
    const error = errorOf(field);
    const inputId = `${id}-${field}`;
    return (
      <RuleFieldRow
        error={error}
        id={inputId}
        input={(
          <AppInput
            aria-describedby={error ? `${inputId}-error` : undefined}
            aria-invalid={error ? true : undefined}
            autoCapitalize="off"
            autoCorrect="off"
            className="w-full font-mono"
            id={inputId}
            onChange={(event) => update({ [field]: event.target.value })}
            placeholder={placeholder}
            spellCheck={false}
            value={draft[field]}
          />
        )}
        label={label}
      />
    );
  };
  return (
    <>
      {row('scope', t('settings.import.webRules.dialog.scope'), 'example.com/blog')}
      {row('content', t('settings.import.webRules.dialog.content'), 'article .entry')}
      {row('title', t('settings.import.webRules.dialog.titleField'), t('settings.import.webRules.dialog.titlePlaceholder'))}
      {row('remove', t('settings.import.webRules.dialog.remove'), t('settings.import.webRules.dialog.removePlaceholder'))}
    </>
  );
}

/** Adds a rule, or edits the one given. Stays open, with what was typed, until the rule is saved. */
export function WebPageRuleDialog({ onClose, onSave, rule }: {
  onClose: () => void;
  onSave: (draft: WebPageRuleDraft, editing: string | null) => Promise<WebPageRuleSaveResult>;
  rule: WebPageRule | null;
}) {
  const t = useTranslation();
  const formId = useId();
  const [draft, setDraft] = useState(() => draftOf(rule));
  const [problem, setProblem] = useState<RuleProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const canSave = Boolean(draft.scope.trim() && draft.content.trim()) && !saving;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    try {
      const result = await onSave(draft, rule?.scope ?? null);
      if (result.status === 'saved') onClose();
      else setProblem(result);
    } catch {
      showAppRuntimeNotice(t('settings.import.webRules.failed'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <AppDialog onOpenChange={(open) => (!open ? onClose() : undefined)} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="w-[min(480px,calc(100vw-32px))]" data-testid="web-page-rule-dialog" layout="task">
          <div className="shrink-0 px-6 pt-5">
            <AppDialogTitle className="text-ui-lg font-medium">
              {t(rule ? 'settings.import.webRules.dialog.editTitle' : 'settings.import.webRules.dialog.addTitle')}
            </AppDialogTitle>
            <AppDialogDescription className="mt-2 text-ui-sm leading-5 text-foreground/60">
              {t('settings.import.webRules.dialog.description')}
            </AppDialogDescription>
          </div>
          <AppDialogBody className="!pt-4">
            <form className="flex flex-col gap-3" id={formId} noValidate onSubmit={(event) => void submit(event)}>
              <RuleFields
                draft={draft}
                problem={problem}
                update={(patch) => {
                  setDraft({ ...draft, ...patch });
                  if (problem && problemField(problem) in patch) setProblem(null);
                }}
              />
            </form>
          </AppDialogBody>
          <AppDialogActions>
            <AppDialogClose asChild><AppButton type="button" variant="ghost">{t('common.cancel')}</AppButton></AppDialogClose>
            <AppButton disabled={!canSave} form={formId} type="submit" variant="emphasis">{t('settings.import.webRules.dialog.save')}</AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
