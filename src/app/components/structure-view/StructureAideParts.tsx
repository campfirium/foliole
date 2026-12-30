import { Check, Link2, Replace, X } from 'lucide-react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppIconButton } from '../../../shared/ui';

import { readAideTurnId, useAideSectionTarget, useAideTargetText, useReferencedSection } from './structureAideSection';
import { setStructureReplacing, unlinkStructureSection } from './structureViewStore';

/** Above the message box: the section that goes along with the next question. */
export function StructureAideSectionTag({ materialIds }: { materialIds: readonly string[] }) {
  const t = useTranslation();
  const section = useReferencedSection(materialIds);
  if (!section) return null;
  const title = section.text || t('desktop.structureView.aide.opening');
  const unlink = t('desktop.structureView.aide.unlink');
  return (
    <span className="structure-aide-section" title={title}>
      <Link2 aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{title}</span>
      <AppIconButton className="size-5 shrink-0" icon={<X className="size-3" />} label={unlink} onClick={unlinkStructureSection} title={unlink} />
    </span>
  );
}

/** Above a question already sent: the section it was about. */
export function StructureAideMessageSection({ messageId }: { messageId: string }) {
  const t = useTranslation();
  const target = useAideSectionTarget(messageId);
  if (!target) return null;
  return (
    <span className="structure-aide-quote">
      <Link2 aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{target.title || t('desktop.structureView.aide.opening')}</span>
    </span>
  );
}

/** Below a reply about a section: opens the reply beside that section's text as it is now. */
export function StructureAideReplaceButton({ messageId, text }: { messageId: string; text: string }) {
  const t = useTranslation();
  const target = useAideSectionTarget(messageId);
  const current = useAideTargetText(target);
  if (!target || current === null || !text.trim()) return null;
  if (current === target.result) {
    return <span className="structure-aide-used" role="status"><Check aria-hidden className="size-3.5" />{t('desktop.structureView.aide.replaced')}</span>;
  }
  return (
    <AppButton
      className="gap-1"
      onClick={() => setStructureReplacing({ draft: text, id: target.id, scope: 'own', turnId: readAideTurnId(messageId) })}
      size="sm"
      variant="ghost"
    >
      <Replace aria-hidden className="size-3.5" />{t('desktop.structureView.replace.confirm')}
    </AppButton>
  );
}
