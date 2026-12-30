import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

const CONFIRMATION = 1300;

export function StructureCopyButton({ readText }: { readText: () => string | null }) {
  const t = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), CONFIRMATION);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    const text = readText();
    try {
      if (text === null) throw new Error('section not found');
      await navigator.clipboard.writeText(`${text.trim()}\n`);
      setCopied(true);
    } catch {
      showAppRuntimeNotice(t('desktop.structureView.copyFailed'));
    }
  };
  const label = t(copied ? 'desktop.structureView.copied' : 'desktop.structureView.copy');
  return (
    <AppIconButton
      className="size-7"
      icon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      label={label}
      onClick={() => void copy()}
      title={label}
    />
  );
}
