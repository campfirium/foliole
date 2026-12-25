import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton,
  SETTINGS_ACTION_BUTTON_WIDTH_CLASS_NAME,
  SettingsControlSlot,
  SettingsRow,
  SettingsSection
} from '../../shared/ui';

import type { ReadwiseEnableOwnershipStatus } from './useReadwiseEnableOwnership';

const OWNERSHIP_MESSAGES = {
  failed: { className: 'text-error', key: 'desktop.readwise.host.retry' },
  ready: { className: 'text-foreground', key: 'desktop.readwise.host.enableReady' },
  settling: { className: 'text-foreground', key: 'desktop.readwise.host.enableSettling' },
  waiting: { className: 'text-foreground', key: 'desktop.readwise.host.enableWaiting' }
} as const;

export function ReadwiseApiMigrationAction(props: {
  connected: boolean;
  onCancel: () => void;
  onMigrate: () => void;
  ownership?: ReadwiseEnableOwnershipStatus | null;
}) {
  const t = useTranslation();
  const checking = props.ownership === 'checking';
  const message = props.ownership && props.ownership !== 'checking' ? OWNERSHIP_MESSAGES[props.ownership] : null;
  return (
    <SettingsSection ariaLabel={t('desktop.readwise.api.activate.title')}>
      <SettingsRow
        description={(
          <>
            {t('desktop.readwise.api.activate.description')}
            {!props.connected ? <span className="mt-1 block text-error">{t('desktop.readwise.api.activate.connectionRequired')}</span> : null}
            {message ? <span className={`mt-1 block ${message.className}`} role="status">{t(message.key)}</span> : null}
          </>
        )}
        title={t('desktop.readwise.api.activate.title')}
      >
        <SettingsControlSlot>
          <AppButton onClick={props.onCancel} size="sm" variant="ghost">
            {t('shared.confirm.cancel')}
          </AppButton>
          <AppButton
            className={SETTINGS_ACTION_BUTTON_WIDTH_CLASS_NAME}
            disabled={!props.connected || checking}
            loading={checking}
            onClick={props.onMigrate}
            size="sm"
            variant="emphasis"
          >
            {t('desktop.readwise.api.activate.action')}
          </AppButton>
        </SettingsControlSlot>
      </SettingsRow>
    </SettingsSection>
  );
}
