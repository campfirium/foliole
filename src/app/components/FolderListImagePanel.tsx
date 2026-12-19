import { useState, type ReactNode } from 'react';

import { DEFAULT_FOLDER_LIST_IMAGE_RATIO, FOLDER_LIST_IMAGE_RATIO_MAX, type FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { folderListImageLine, patchFolderListLines, withFolderListField, withoutFolderListField } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

const DEFAULT_RATIO: [number, number] = [4, 3];
const OPTION_CLASS = 'h-6 rounded-[5px] px-[5px] text-[13px] leading-6 transition-colors disabled:opacity-40';
type Change = (patch: Partial<FolderListViewLook>) => void;

/** Everything about the image, always in view while editing. Hiding the image keeps the other settings. */
export function FolderListImagePanel({ look, onChange }: { look: FolderListViewLook; onChange: Change }) {
  const t = useTranslation();
  const at = folderListImageLine(look.lines);
  const shift = (by: -1 | 1) => {
    const to = at + by;
    if (at < 0 || to < 0 || to >= look.lines.length) return;
    const next = [...look.lines];
    [next[at], next[to]] = [next[to]!, next[at]!];
    onChange({ lines: next });
  };
  return (
    <span className="block cursor-grab select-none rounded-lg bg-[rgb(var(--role-ink-rgb)/0.07)] px-2.5 py-2 text-[13px] leading-6 text-foreground">
      <Choices
        label={t('desktop.folderList.field.image')}
        onChoose={(imageShown) => onChange(patchFolderListLines(
          imageShown ? withFolderListField(look.lines, 'image') : withoutFolderListField(look.lines, 'image')
        ))}
        options={[[true, t('desktop.folderList.image.show')], [false, t('desktop.folderList.image.hide')]]}
        strong value={look.imageShown}
      />
      {look.imageShown ? (
        <>
          <Choices
            label={t('desktop.folderList.image.source')} onChoose={(imageSource) => onChange({ imageSource })}
            options={[['body', t('desktop.folderList.image.fromBody')], ['property', 'image_url']]} value={look.imageSource}
          />
          {look.layout === 'list' ? (
            <Choices
              label={t('desktop.folderList.image.position')} onChoose={(imageSide) => onChange({ imageSide })}
              options={[['left', t('desktop.folderList.image.left')], ['right', t('desktop.folderList.image.right')]]}
              value={look.imageSide}
            />
          ) : null}
          {look.layout === 'cards' ? (
            <Row label={t('desktop.folderList.image.position')}>
              <Option disabled={at <= 0} onClick={() => shift(-1)}>{t('desktop.folderList.image.up')}</Option>
              <Option disabled={at >= look.lines.length - 1} onClick={() => shift(1)}>{t('desktop.folderList.image.down')}</Option>
            </Row>
          ) : null}
          {look.layout === 'table' ? null : <RatioRow look={look} onChange={onChange} />}
        </>
      ) : null}
    </span>
  );
}

function Row({ children, label, strong }: { children: ReactNode; label: string; strong?: boolean }) {
  return (
    <span className="my-0.5 flex flex-wrap items-center gap-x-0.5" aria-label={label} role="group">
      <span className={`min-w-[34px] pr-1 ${strong ? 'text-foreground' : 'text-foreground/50'}`}>{label}</span>
      {children}
    </span>
  );
}

function Option({ children, disabled, onClick, pressed }: {
  children: ReactNode; disabled?: boolean; onClick: () => void; pressed?: boolean;
}) {
  return (
    <button
      aria-pressed={pressed}
      className={`${OPTION_CLASS} ${pressed ? 'bg-[rgb(var(--role-ink-rgb)/0.12)] text-foreground' : 'text-foreground/50 hover:text-foreground'}`}
      disabled={disabled} onClick={onClick} type="button"
    >
      {children}
    </button>
  );
}

function Choices<T extends boolean | string>({ label, onChoose, options, strong = false, value }: {
  label: string; onChoose: (value: T) => void; options: [T, string][]; strong?: boolean; value: T;
}) {
  return (
    <Row label={label} strong={strong}>
      {options.map(([option, text]) => (
        <Option key={String(option)} onClick={() => onChoose(option)} pressed={option === value}>{text}</Option>
      ))}
    </Row>
  );
}

function RatioRow({ look, onChange }: { look: FolderListViewLook; onChange: Change }) {
  const t = useTranslation();
  const ratio = look.imageRatio;
  const set = (next: [number, number]) => onChange({ imageRatio: next });
  return (
    <Row label={t('desktop.folderList.image.ratio')}>
      <Option onClick={() => set(DEFAULT_FOLDER_LIST_IMAGE_RATIO)} pressed={ratio[0] === 3 && ratio[1] === 4}>3:4</Option>
      <Option onClick={() => set(DEFAULT_RATIO)} pressed={ratio[0] === 4 && ratio[1] === 3}>4:3</Option>
      <span className="inline-flex items-center gap-0.5">
        <RatioInput label={t('desktop.folderList.image.width')} onChange={(width) => set([width, ratio[1]])} value={ratio[0]} />
        :
        <RatioInput label={t('desktop.folderList.image.height')} onChange={(height) => set([ratio[0], height])} value={ratio[1]} />
      </span>
    </Row>
  );
}

function RatioInput({ label, onChange, value }: { label: string; onChange: (value: number) => void; value: number }) {
  const [text, setText] = useState(String(value));
  const isValid = (next: number) => Number.isFinite(next) && next >= 1 && next <= FOLDER_LIST_IMAGE_RATIO_MAX;
  return (
    <input
      aria-label={label}
      className="h-6 w-8 cursor-text select-text rounded-[5px] border border-[rgb(var(--role-ink-rgb)/0.2)] bg-transparent text-center text-[13px] outline-none focus:border-[rgb(var(--role-accent-rgb))]"
      inputMode="decimal"
      onBlur={() => setText(String(value))}
      onChange={(event) => {
        setText(event.target.value);
        const next = Number(event.target.value);
        if (event.target.value.trim() && isValid(next)) onChange(next);
      }}
      value={text}
    />
  );
}
