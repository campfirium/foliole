import { useState, type ReactNode } from 'react';

import {
  FOLDER_LIST_FIELD_ALIGNS,
  FOLDER_LIST_FIELD_MAX_LINES,
  FOLDER_LIST_FIELD_STYLES,
  FOLDER_LIST_IMAGE_FITS,
  FOLDER_LIST_IMAGE_RATIO_MAX,
  defaultFolderListFieldPart,
  type FolderListFieldMaxLines,
  type FolderListFieldPart,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { withUpdatedFolderListField } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { folderListFieldLabel } from './folderListFieldLabels';

type Change = (patch: Partial<FolderListViewLook>) => void;

const RATIO_PRESETS: readonly [string, [number, number]][] = [
  ['3:4', [3, 4]],
  ['4:3', [4, 3]],
  ['1:1', [1, 1]],
  ['16:9', [16, 9]]
];

function Section({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="space-y-1">
      <div className="text-[12px] text-foreground/52">{label}</div>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

function Pill({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button
      aria-pressed={active}
      className={`rounded-sm border px-2 py-1 text-[12px] leading-4 transition-colors ${
        active
          ? 'border-transparent bg-[rgb(var(--role-ink-rgb)/0.1)] font-medium text-foreground'
          : 'border-transparent text-foreground/60 hover:bg-[rgb(var(--role-ink-rgb)/0.05)] hover:text-foreground'
      }`}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function RatioCustomInput({ label, onChange, value }: { label: string; onChange: (next: number) => void; value: number }) {
  const [text, setText] = useState(String(value));
  const valid = (next: number) => Number.isFinite(next) && next >= 1 && next <= FOLDER_LIST_IMAGE_RATIO_MAX;
  return (
    <input
      aria-label={label}
      className="h-6 w-9 rounded-md border border-[var(--app-control-border-color)] bg-transparent text-center text-[12px] outline-none focus:border-[rgb(var(--role-accent-rgb))]"
      inputMode="decimal"
      onBlur={() => setText(String(value))}
      onChange={(event) => {
        setText(event.target.value);
        const next = Number(event.target.value);
        if (event.target.value.trim() && valid(next)) onChange(next);
      }}
      onKeyDown={(event) => { if (event.key !== 'Escape') event.stopPropagation(); }}
      value={text}
    />
  );
}

function ImageDetails({ look, onChange }: { look: FolderListViewLook; onChange: Change }) {
  const t = useTranslation();
  const ratio = look.imageRatio;
  const same = (preset: [number, number]) => ratio[0] === preset[0] && ratio[1] === preset[1];
  return (
    <div className="space-y-2.5 p-2">
      <div className="text-[12px] font-medium text-foreground">{t('desktop.folderList.field.image')}</div>
      {look.layout !== 'table' ? (
        <>
          <Section label={t('desktop.folderList.image.ratio')}>
            {RATIO_PRESETS.map(([label, preset]) => (
              <Pill active={same(preset)} key={label} onClick={() => onChange({ imageRatio: preset })}>{label}</Pill>
            ))}
            <span className="inline-flex items-center gap-0.5 text-[12px] text-foreground/52">
              <RatioCustomInput label={t('desktop.folderList.image.width')} onChange={(width) => onChange({ imageRatio: [width, ratio[1]] })} value={ratio[0]} />
              :
              <RatioCustomInput label={t('desktop.folderList.image.height')} onChange={(height) => onChange({ imageRatio: [ratio[0], height] })} value={ratio[1]} />
            </span>
          </Section>
          <Section label={t('desktop.folderList.image.fit')}>
            {FOLDER_LIST_IMAGE_FITS.map((fit) => (
              <Pill active={look.imageFit === fit} key={fit} onClick={() => onChange({ imageFit: fit })}>
                {t(fit === 'contain' ? 'desktop.folderList.image.fit.contain' : 'desktop.folderList.image.fit.cover')}
              </Pill>
            ))}
          </Section>
        </>
      ) : null}
      <Section label={t('desktop.folderList.image.whenEmpty')}>
        <Pill active={look.imageReserveSpace} onClick={() => onChange({ imageReserveSpace: true })}>
          {t('desktop.folderList.image.reserveSpace')}
        </Pill>
        <Pill active={!look.imageReserveSpace} onClick={() => onChange({ imageReserveSpace: false })}>
          {t('desktop.folderList.image.collapseEmpty')}
        </Pill>
      </Section>
      <Section label={t('desktop.folderList.image.source')}>
        <Pill active={look.imageSource === 'body'} onClick={() => onChange({ imageSource: 'body' })}>
          {t('desktop.folderList.image.fromBody')}
        </Pill>
        <Pill active={look.imageSource === 'property'} onClick={() => onChange({ imageSource: 'property' })}>
          image_url
        </Pill>
      </Section>
      {look.layout === 'list' ? (
        <Section label={t('desktop.folderList.image.position')}>
          <Pill active={look.imageSide === 'left'} onClick={() => onChange({ imageSide: 'left' })}>
            {t('desktop.folderList.image.left')}
          </Pill>
          <Pill active={look.imageSide === 'right'} onClick={() => onChange({ imageSide: 'right' })}>
            {t('desktop.folderList.image.right')}
          </Pill>
        </Section>
      ) : null}
    </div>
  );
}

/** Detail controls rendered inside the sliders popover of any atomic field chip. */
export function FolderListFieldDetailPanel({ look, onChange, part }: {
  look: FolderListViewLook;
  onChange: Change;
  part: FolderListFieldPart;
}) {
  const t = useTranslation();
  if (part.field === 'image') return <ImageDetails look={look} onChange={onChange} />;
  const defaults = defaultFolderListFieldPart(part.field);
  const style = part.style ?? defaults.style ?? 'muted';
  const maxLines = part.maxLines ?? defaults.maxLines ?? 1;
  const align = part.align ?? defaults.align ?? 'left';
  const reserveSpace = Boolean(part.reserveSpace);
  const update = (patch: Partial<Omit<FolderListFieldPart, 'field'>>) => (
    onChange({ lines: withUpdatedFolderListField(look.lines, part.field, patch) })
  );
  const maxLinesLabel = (value: FolderListFieldMaxLines) => (
    value === 0 ? t('desktop.folderList.field.lines.unlimited') : t('desktop.folderList.field.lines.count', { count: String(value) })
  );
  return (
    <div className="space-y-2.5 p-2">
      <div className="text-[12px] font-medium text-foreground">{folderListFieldLabel(part.field, t)}</div>
      {look.layout !== 'table' ? (
        <Section label={t('desktop.folderList.field.style')}>
          {FOLDER_LIST_FIELD_STYLES.map((option) => (
            <Pill active={style === option} key={option} onClick={() => update({ style: option })}>
              {t(`desktop.folderList.field.style.${option}`)}
            </Pill>
          ))}
        </Section>
      ) : null}
      <Section label={t('desktop.folderList.field.lines')}>
        {FOLDER_LIST_FIELD_MAX_LINES.map((option) => (
          <Pill active={maxLines === option} key={option} onClick={() => update({ maxLines: option })}>
            {maxLinesLabel(option)}
          </Pill>
        ))}
      </Section>
      {look.layout !== 'table' && maxLines !== 0 ? (
        <Section label={t('desktop.folderList.field.reserveSpace')}>
          <Pill active={reserveSpace} onClick={() => update({ reserveSpace: true })}>
            {t('desktop.folderList.field.reserveSpace.keep')}
          </Pill>
          <Pill active={!reserveSpace} onClick={() => update({ reserveSpace: false })}>
            {t('desktop.folderList.field.reserveSpace.collapse')}
          </Pill>
        </Section>
      ) : null}
      <Section label={t('desktop.folderList.field.align')}>
        {FOLDER_LIST_FIELD_ALIGNS.map((option) => (
          <Pill active={align === option} key={option} onClick={() => update({ align: option })}>
            {t(option === 'left' ? 'desktop.folderList.image.left' : 'desktop.folderList.image.right')}
          </Pill>
        ))}
      </Section>
    </div>
  );
}
