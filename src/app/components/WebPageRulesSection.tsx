import { MoreHorizontal, Plus } from 'lucide-react';
import { useState } from 'react';

import type { WebPageRule } from '../../../lib/core/import/webPageRule';
import type { WebPageListRule } from '../../../lib/platform/nativeWebPageRuleContract';
import { SETTINGS_WEB_PAGE_RULES_SEARCH_ROW_ID } from '../../features/settings/model/settingsSearchRowCatalog';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
  requestAppConfirmation,
  settingsActionTableAddButtonClassName,
  settingsActionTableClassName,
  settingsActionTableHeaderClassName,
  settingsActionTableRowClassName,
  settingsButtonClassName,
  SettingsSection
} from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { openFeedManagement } from './feed/feedViewStore';
import { useWebPageRules } from './useWebPageRules';
import { WebPageRuleDialog } from './WebPageRuleDialog';

const COLUMNS = '[grid-template-columns:minmax(0,1fr)_minmax(0,1fr)_auto]';

function RuleActions({ onDelete, onEdit, scope }: { onDelete: () => void; onEdit: () => void; scope: string }) {
  const t = useTranslation();
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <button
          aria-label={t('settings.import.webRules.actions', { scope })}
          className="grid size-8 shrink-0 place-items-center rounded-md text-foreground/55 transition-colors hover:bg-settings-control-hover hover:text-foreground"
          type="button"
        >
          <MoreHorizontal aria-hidden="true" size={18} strokeWidth={1.8} />
        </button>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end" sideOffset={4}>
        <AppDropdownMenuItem onSelect={onEdit}>{t('settings.import.webRules.edit')}</AppDropdownMenuItem>
        <AppDropdownMenuSeparator />
        <AppDropdownMenuItem className="text-destructive focus:text-destructive data-[highlighted]:text-destructive" onSelect={onDelete}>
          {t('settings.import.webRules.delete')}
        </AppDropdownMenuItem>
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

function ArticleRuleRow({ onDelete, onEdit, rule }: { onDelete: () => void; onEdit: () => void; rule: WebPageRule }) {
  const t = useTranslation();
  return (
    <div className={settingsActionTableRowClassName(COLUMNS)} data-web-page-rule={rule.scope} role="row">
      <span className="truncate text-ui-md text-foreground" role="cell" title={rule.scope}>{rule.scope}</span>
      <span className="truncate text-ui-md text-foreground/60" role="cell">{t('settings.import.webRules.purpose.article')}</span>
      <span className="flex justify-end" role="cell"><RuleActions onDelete={onDelete} onEdit={onEdit} scope={rule.scope} /></span>
    </div>
  );
}

function ListRuleRow({ list, onOpen }: { list: WebPageListRule; onOpen: () => void }) {
  const t = useTranslation();
  const purpose = t('settings.import.webRules.purpose.list', { title: list.title });
  return (
    <div className={settingsActionTableRowClassName(COLUMNS)} data-web-page-list-rule={list.subscriptionId} role="row">
      <span className="truncate text-ui-md text-foreground" role="cell" title={list.pageUrl}>{list.pageUrl.replace(/^https?:\/\/(www\.)?|\/$/g, '')}</span>
      <span className="truncate text-ui-md text-foreground/60" role="cell" title={purpose}>{purpose}</span>
      <span className="flex justify-end" role="cell">
        <button className={settingsButtonClassName()} onClick={onOpen} type="button">{t('settings.import.webRules.openSubscription')}</button>
      </span>
    </div>
  );
}

function RuleTable({ lists, onAdd, onCloseSettings, onDelete, onEdit, rules }: {
  lists: WebPageListRule[];
  onAdd: () => void;
  onCloseSettings: () => void;
  onDelete: (rule: WebPageRule) => void;
  onEdit: (rule: WebPageRule) => void;
  rules: WebPageRule[];
}) {
  const t = useTranslation();
  return (
    <div aria-label={t('settings.import.webRules.title')} className={settingsActionTableClassName()} role="table">
      {rules.length || lists.length ? (
        <div className={settingsActionTableHeaderClassName(COLUMNS)} role="row">
          <span role="columnheader">{t('settings.import.webRules.header.site')}</span>
          <span role="columnheader">{t('settings.import.webRules.header.purpose')}</span>
          <span className="w-8" role="presentation" />
        </div>
      ) : null}
      {rules.map((rule) => <ArticleRuleRow key={rule.scope} onDelete={() => onDelete(rule)} onEdit={() => onEdit(rule)} rule={rule} />)}
      {lists.map((list) => (
        <ListRuleRow
          key={list.subscriptionId}
          list={list}
          onOpen={() => {
            openFeedManagement(list.subscriptionId);
            onCloseSettings();
          }}
        />
      ))}
      <div className="px-4 py-3">
        <button className={settingsActionTableAddButtonClassName('w-full')} onClick={onAdd} type="button">
          <Plus aria-hidden="true" size={15} strokeWidth={1.9} />
          {t('settings.import.webRules.add')}
        </button>
      </div>
    </div>
  );
}

/** Settings → Import: the rules that say which parts of a web page are read. A post list is changed in its subscription. */
export function WebPageRulesSection({ onCloseSettings }: { onCloseSettings: () => void }) {
  const t = useTranslation();
  const rules = useWebPageRules();
  const [editing, setEditing] = useState<{ rule: WebPageRule | null } | null>(null);
  if (!rules) return null;
  const { failed, overview, remove, save } = rules;
  // Whoever jumps to this section scrolls to it as it appears, so it appears with its rules.
  if (!overview && !failed) return null;
  const confirmDelete = async ({ scope }: WebPageRule) => {
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('settings.import.webRules.deleteConfirm'),
      description: t('settings.import.webRules.deleteDescription'),
      title: t('settings.import.webRules.deleteTitle', { scope })
    });
    if (confirmed) await remove(scope).catch(() => showAppRuntimeNotice(t('settings.import.webRules.failed')));
  };
  return (
    <SettingsSection
      ariaLabel={t('settings.import.webRules.title')}
      description={t('settings.import.webRules.description')}
      searchRowId={SETTINGS_WEB_PAGE_RULES_SEARCH_ROW_ID}
      title={t('settings.import.webRules.title')}
    >
      {failed ? <p className="m-0 px-settings-panel-x pb-3 text-ui-md text-error" role="alert">{t('settings.import.webRules.loadFailed')}</p> : null}
      {overview ? (
        <RuleTable
          lists={overview.lists}
          onAdd={() => setEditing({ rule: null })}
          onCloseSettings={onCloseSettings}
          onDelete={(rule) => void confirmDelete(rule)}
          onEdit={(rule) => setEditing({ rule })}
          rules={overview.rules}
        />
      ) : null}
      {editing ? <WebPageRuleDialog onClose={() => setEditing(null)} onSave={save} rule={editing.rule} /> : null}
    </SettingsSection>
  );
}
