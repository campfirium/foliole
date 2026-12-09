import { Download, Upload } from 'lucide-react';
import { type ReactNode, type RefObject, useRef, useState } from 'react';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { parseOpml } from '../../../../lib/core/feed/opml';
import type { FeedImportSummary } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton, AppIconButton, SettingsRow, SettingsSection } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { initialOpmlSelection, type OpmlImportRow, planOpmlImport } from './feedManagementModel';
import { notifyFeedDataChanged } from './feedViewStore';

type ImportState =
  | { kind: 'idle' }
  | { kind: 'preview'; fileName: string; rows: OpmlImportRow[]; selected: Set<string> }
  | { kind: 'importing'; count: number }
  | { kind: 'report'; report: FeedImportSummary };

function useOpmlImport(subscriptions: FeedSubscription[]) {
  const { t } = useLocalization();
  const [state, setState] = useState<ImportState>({ kind: 'idle' });

  const readFile = async (file: File) => {
    try {
      const rows = planOpmlImport(parseOpml(await file.text()), subscriptions);
      if (rows.length === 0) {
        showAppRuntimeNotice(t('desktop.feed.opml.noFeeds'));
        return;
      }
      setState({ fileName: file.name, kind: 'preview', rows, selected: initialOpmlSelection(rows) });
    } catch (error) {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    }
  };

  const runImport = async (rows: OpmlImportRow[], selected: Set<string>) => {
    const entries = rows.filter((row) => selected.has(row.entry.feedUrl)).map((row) => row.entry);
    setState({ count: entries.length, kind: 'importing' });
    try {
      const report = await getFeedRepository()!.importSubscriptions(entries);
      notifyFeedDataChanged();
      setState({ kind: 'report', report });
    } catch (error) {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
      setState({ kind: 'idle' });
    }
  };

  const exportFile = async () => {
    try {
      const result = await getFeedRepository()!.exportSubscriptions();
      if (result) showAppRuntimeNotice(t('desktop.feed.opml.exported', { count: result.count }), 'success');
    } catch (error) {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    }
  };

  return { exportFile, readFile, runImport, setState, state };
}

/** OPML import (preview, choose, import five at a time, report failures) and export. With `renderToolbar`, the import/export icon buttons go into the management page header and only progress is drawn here. */
export function FeedOpmlSection({ renderToolbar, subscriptions }: { renderToolbar?: (buttons: ReactNode) => ReactNode; subscriptions: FeedSubscription[] }) {
  const { t } = useLocalization();
  const fileRef = useRef<HTMLInputElement>(null);
  const { exportFile, readFile, runImport, setState, state } = useOpmlImport(subscriptions);
  const buttons = <FeedOpmlButtons exportFile={exportFile} fileRef={fileRef} icons={renderToolbar !== undefined} importing={state.kind === 'importing'} onFile={readFile} subscriptions={subscriptions} />;
  const progress = (
    <>
      {state.kind === 'preview' ? (
        <FeedOpmlPreview
          fileName={state.fileName}
          onCancel={() => setState({ kind: 'idle' })}
          onChange={(selected) => setState({ ...state, selected })}
          onImport={() => void runImport(state.rows, state.selected)}
          rows={state.rows}
          selected={state.selected}
        />
      ) : null}
      {state.kind === 'importing' ? (
        <p className="px-settings-panel-x pb-3 text-ui-md text-foreground/64" role="status">{t('desktop.feed.opml.importing', { count: state.count })}</p>
      ) : null}
      {state.kind === 'report' ? <FeedOpmlReport onDone={() => setState({ kind: 'idle' })} report={state.report} /> : null}
    </>
  );
  if (renderToolbar !== undefined) {
    return (
      <div data-testid="feed-opml-toolbar">
        {renderToolbar(buttons)}
        {progress}
      </div>
    );
  }
  return (
    <SettingsSection description={t('desktop.feed.opml.description')} title={t('desktop.feed.opml.title')}>
      <SettingsRow controlLayout="inline">{buttons}</SettingsRow>
      {progress}
    </SettingsSection>
  );
}

function FeedOpmlButtons({ exportFile, fileRef, icons, importing, onFile, subscriptions }: {
  exportFile: () => Promise<void>;
  fileRef: RefObject<HTMLInputElement | null>;
  icons: boolean;
  importing: boolean;
  onFile: (file: File) => Promise<void>;
  subscriptions: FeedSubscription[];
}) {
  const { t } = useLocalization();
  const iconClassName = 'size-8 text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground';
  return (
    <div className={icons ? 'contents' : 'flex flex-wrap gap-2'}>
      {icons ? (
        <>
          <AppIconButton className={iconClassName} disabled={importing} icon={<Upload size={16} strokeWidth={1.9} />} label={t('desktop.feed.opml.import')} onClick={() => fileRef.current?.click()} />
          <AppIconButton className={iconClassName} disabled={subscriptions.length === 0} icon={<Download size={16} strokeWidth={1.9} />} label={t('desktop.feed.opml.export')} onClick={() => void exportFile()} />
        </>
      ) : (
        <>
          <AppButton disabled={importing} onClick={() => fileRef.current?.click()} variant="default">
            {t('desktop.feed.opml.import')}
          </AppButton>
          <AppButton disabled={subscriptions.length === 0} onClick={() => void exportFile()} variant="default">
            {t('desktop.feed.opml.export')}
          </AppButton>
        </>
      )}
      <input
        accept=".opml,.xml,text/x-opml,text/xml,application/xml"
        aria-label={t('desktop.feed.opml.import')}
        className="hidden"
        data-testid="feed-opml-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void onFile(file);
        }}
        ref={fileRef}
        type="file"
      />
    </div>
  );
}

function FeedOpmlPreview({ fileName, onCancel, onChange, onImport, rows, selected }: {
  fileName: string;
  onCancel: () => void;
  onChange: (selected: Set<string>) => void;
  onImport: () => void;
  rows: OpmlImportRow[];
  selected: Set<string>;
}) {
  const { t } = useLocalization();
  const selectable = rows.filter((row) => !row.existing);
  const toggle = (feedUrl: string) => {
    const next = new Set(selected);
    if (next.has(feedUrl)) next.delete(feedUrl);
    else next.add(feedUrl);
    onChange(next);
  };
  return (
    <div className="px-settings-panel-x pb-3" data-testid="feed-opml-preview">
      <div className="flex items-center gap-2 pb-2 text-ui-md text-foreground/64">
        <span className="min-w-0 flex-1 truncate">{t('desktop.feed.opml.previewTitle', { count: rows.length, name: fileName })}</span>
        <AppButton onClick={() => onChange(new Set(selectable.map((row) => row.entry.feedUrl)))} size="sm" variant="ghost">{t('desktop.feed.opml.selectAll')}</AppButton>
        <AppButton onClick={() => onChange(new Set())} size="sm" variant="ghost">{t('desktop.feed.opml.selectNone')}</AppButton>
      </div>
      <ul className="max-h-[320px] overflow-y-auto rounded-md border border-foreground/[0.08]">
        {rows.map((row) => (
          <li className="border-t border-foreground/[0.06] first:border-t-0" key={row.entry.feedUrl}>
            <label className="flex items-center gap-3 px-3 py-2 text-ui-md">
              <input
                checked={!row.existing && selected.has(row.entry.feedUrl)}
                disabled={row.existing}
                onChange={() => toggle(row.entry.feedUrl)}
                type="checkbox"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{row.entry.title}</span>
                <span className="block truncate text-ui-xs text-foreground/50">{row.entry.feedUrl}</span>
              </span>
              {row.entry.groupName ? <span className="shrink-0 text-ui-xs text-foreground/50">{row.entry.groupName}</span> : null}
              {row.existing ? <span className="shrink-0 text-ui-xs text-foreground/50">{t('desktop.feed.opml.alreadySubscribed')}</span> : null}
            </label>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2 pt-3">
        <AppButton onClick={onCancel} variant="ghost">{t('desktop.feed.opml.cancel')}</AppButton>
        <AppButton disabled={selected.size === 0} onClick={onImport} variant="emphasis">{t('desktop.feed.opml.importSelected', { count: selected.size })}</AppButton>
      </div>
    </div>
  );
}

function FeedOpmlReport({ onDone, report }: { onDone: () => void; report: FeedImportSummary }) {
  const { t } = useLocalization();
  return (
    <div className="px-settings-panel-x pb-3" data-testid="feed-opml-report" role="status">
      <p className="text-ui-md">
        {t('desktop.feed.opml.reportSummary', { added: report.added, existing: report.existing, failed: report.failed.length, posts: report.inserted })}
      </p>
      {report.failed.length > 0 ? (
        <>
          <p className="pt-2 text-ui-md text-foreground/64">{t('desktop.feed.opml.reportFailedTitle')}</p>
          <ul className="mt-1 max-h-[240px] overflow-y-auto rounded-md border border-foreground/[0.08]">
            {report.failed.map((failure) => (
              <li className="border-t border-foreground/[0.06] px-3 py-2 first:border-t-0" key={failure.feedUrl}>
                <span className="block truncate text-ui-md">{failure.title || failure.feedUrl}</span>
                <span className="block truncate text-ui-xs text-foreground/50">{failure.feedUrl}</span>
                <span className="block text-ui-xs text-destructive">{failure.error}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className="flex justify-end pt-3">
        <AppButton onClick={onDone} variant="ghost">{t('desktop.feed.opml.done')}</AppButton>
      </div>
    </div>
  );
}
