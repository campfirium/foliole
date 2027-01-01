import { useState } from 'react';

import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { AppButton, AppInput, AppSwitch, SettingsControlSlot, SettingsRow, SettingsSection } from '../../../../shared/ui';
import { SettingsValueRow } from '../../../../shared/ui/SettingsValueRow';
import { requestAttachmentManager } from '../../../attachments/manager/attachmentManagerRequest';
import { SETTINGS_LOCAL_ATTACHMENTS_SEARCH_ROW_ID } from '../../model/settingsSearchRowCatalog';

import { AttachmentCleanupThresholdDialog } from './AttachmentCleanupThresholdDialog';
import { useAttachmentStorageSettings } from './useAttachmentStorageSettings';

export function SettingsAttachmentStorageSection({ unavailable = false, mobile = false }: { unavailable?: boolean; mobile?: boolean }) {
  const t = useTranslation();
  const { status, threshold, setThreshold, busy, error, run } = useAttachmentStorageSettings();
  const [editThreshold, setEditThreshold] = useState(false);
  if (!status && !error && !unavailable) return null;
  return (
    <>
    <SettingsSection
      ariaLabel={t('settings.attachments.title')}
      {...(!mobile ? { searchRowId: SETTINGS_LOCAL_ATTACHMENTS_SEARCH_ROW_ID, title: t('settings.attachments.title') } : {})}
    >
      {error ? <p role="alert">{t('settings.attachments.error')}</p> : null}
      <SettingsRow controlLayout="inline" title={t('settings.attachments.automatic')} description={t('settings.attachments.automaticHint')}>
        <SettingsControlSlot><AppSwitch aria-label={t('settings.attachments.automatic')} checked={status?.automatic ?? false}
          disabled={busy || !status} onCheckedChange={(automatic) => {
            if (status) void run({ action: 'configure', settings: { automatic, observationThreshold: status.observationThreshold } });
          }} /></SettingsControlSlot>
      </SettingsRow>
      {mobile ? <SettingsValueRow title={t('settings.attachments.threshold')} value={status ? t('settings.attachments.thresholdValue', { count: status.observationThreshold }) : '—'} disabled={busy || !status} onClick={() => setEditThreshold(true)} /> : <SettingsRow controlLayout="inline" title={t('settings.attachments.threshold')} {...(!mobile ? { description: t('settings.attachments.thresholdHint') } : {})}>
        <SettingsControlSlot><AppInput aria-label={t('settings.attachments.threshold')} disabled={busy || !status}
          min={1} placeholder="—" type="number" value={unavailable ? '' : threshold} onChange={(event) => setThreshold(event.target.value)}
          onBlur={() => {
            if (status && Number.isSafeInteger(Number(threshold)) && Number(threshold) > 0) {
              void run({ action: 'configure', settings: { automatic: status.automatic, observationThreshold: Number(threshold) } });
            } else setThreshold(String(status?.observationThreshold ?? 30));
          }} /><span className="text-sm text-foreground/65">{t('settings.attachments.daysUnit')}</span></SettingsControlSlot>
      </SettingsRow>}
      <SettingsRow controlLayout="inline" title={t('settings.attachments.used')} {...(!mobile ? { description: status ? bytes(status.usedBytes) : '—' } : {})}>
        {mobile ? <SettingsControlSlot><span data-settings-inline-value>{status ? bytes(status.usedBytes) : '—'}</span></SettingsControlSlot> : <SettingsControlSlot><AppButton disabled={unavailable} onClick={requestAttachmentManager} size="sm">
          {t('settings.attachments.manage')}
        </AppButton></SettingsControlSlot>}
      </SettingsRow>
      <AttachmentCleanupThresholdDialog open={editThreshold} value={status?.observationThreshold ?? 30}
        onOpenChange={setEditThreshold} onSave={observationThreshold => {
          setEditThreshold(false);
          if (status) void run({ action: 'configure', settings: { automatic: status.automatic, observationThreshold } });
        }} />
    </SettingsSection>
    </>
  );
}

function bytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
