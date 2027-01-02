import { Scale } from 'lucide-react';

import folioleLeafUrl from '../../../../../assets/brand/foliole-leaf-outline.svg?url';
import { APP_COMMAND_IDS } from '../../../../shared/commands/ids';
import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { openFolioleReleaseLink } from '../../../../shared/platform/releaseLinks';
import {
  SettingsControlSlot,
  SettingsRow,
  SettingsSection
} from '../../../../shared/ui';
import { Github, Youtube } from '../../../../shared/ui/BrandIcons';
import { settingsSearchRowProps } from '../../model/settingsSearch';
import { useLocalizedSettingsSearchRow } from '../useLocalizedSettingsSearchRows';

import { SettingsSupportButton } from './SettingsSupportButton';
import { SettingsVersionBlock } from './SettingsVersionBlock';

interface SettingsSupportSectionProps {
  onRunSupportCommand?: ((commandId: string) => void) | undefined;
}

function QuickLinksBlock({ onRunSupportCommand }: SettingsSupportSectionProps) {
  const t = useTranslation();
  const communityRow = useLocalizedSettingsSearchRow('about-community');
  return (
    <SettingsRow
      {...settingsSearchRowProps(communityRow)}
      className="justify-end"
      description={communityRow.description}
    >
      <SettingsControlSlot className="flex-wrap">
        <SettingsSupportButton onRunAction={() => void openFolioleReleaseLink('homepage')}>
          <span
            aria-hidden="true"
            className="size-4 shrink-0 bg-settings-icon-active"
            style={{ mask: `url("${folioleLeafUrl}") center / contain no-repeat` }}
          />
          Homepage
        </SettingsSupportButton>
        <SettingsSupportButton
          commandId={APP_COMMAND_IDS.openGitHubRepository}
          icon={Github}
          onRunSupportCommand={onRunSupportCommand}
          tooltip={t('settings.about.github.tooltip')}
        >
          GitHub
        </SettingsSupportButton>
        <SettingsSupportButton
          commandId={APP_COMMAND_IDS.openGitHubDiscussions}
          icon={Github}
          onRunSupportCommand={onRunSupportCommand}
          tooltip={t('settings.about.discussions.tooltip')}
        >
          {t('settings.about.discussions')}
        </SettingsSupportButton>
        <SettingsSupportButton
          commandId={APP_COMMAND_IDS.openGitHubIssues}
          icon={Github}
          onRunSupportCommand={onRunSupportCommand}
          tooltip={t('settings.about.issues.tooltip')}
        >
          {t('settings.about.issues')}
        </SettingsSupportButton>
        <SettingsSupportButton
          commandId={APP_COMMAND_IDS.openYouTubePlaylist}
          icon={Youtube}
          onRunSupportCommand={onRunSupportCommand}
          tooltip={t('settings.about.youtube.tooltip')}
        >
          YouTube
        </SettingsSupportButton>
        <SettingsSupportButton
          icon={Scale}
          onRunAction={() => void openFolioleReleaseLink('license')}
        >
          {t('settings.about.license')}
        </SettingsSupportButton>
      </SettingsControlSlot>
    </SettingsRow>
  );
}

export function SettingsAppSection({ onRunSupportCommand }: SettingsSupportSectionProps) {
  const t = useTranslation();
  return (
    <SettingsSection ariaLabel={t('settings.about.app.aria')} title={t('settings.about.app.section')}>
      <SettingsVersionBlock onRunSupportCommand={onRunSupportCommand} />
    </SettingsSection>
  );
}

export function SettingsCommunitySection({ onRunSupportCommand }: SettingsSupportSectionProps) {
  const t = useTranslation();
  return (
    <SettingsSection ariaLabel={t('settings.about.community.aria')} title={t('settings.about.community.section')}>
      <QuickLinksBlock onRunSupportCommand={onRunSupportCommand} />
    </SettingsSection>
  );
}
