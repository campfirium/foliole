import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { parseOpml } from '../../../../lib/core/feed/opml';
import type { FeedImportSummary } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { initialOpmlSelection, type OpmlImportRow, planOpmlImport } from './feedManagementModel';
import { FeedOpmlPreview } from './FeedOpmlPreview';
import { notifyFeedDataChanged } from './feedViewStore';

export interface FeedOpmlActions {
  exportFile: () => void;
  importing: boolean;
  triggerImport: () => void;
}

type ImportState =
  | { kind: 'idle' }
  | { kind: 'preview'; fileName: string; rows: OpmlImportRow[]; selected: Set<string> }
  | { kind: 'importing'; before: number; count: number }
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
    setState({ before: subscriptions.length, count: entries.length, kind: 'importing' });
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

/**
 * OPML import (choose in the management table, confirm, import five at a time, point to the failed ones) and export.
 * The header and the page body both get the trigger callbacks; the preview takes the body's place.
 */
export function FeedOpmlSection({ children, onViewIssues, query, renderToolbar, subscriptions }: {
  children: (actions: FeedOpmlActions) => ReactNode;
  /** Shows only the subscriptions that could not be fetched. */
  onViewIssues: () => void;
  query: string;
  renderToolbar: (actions: FeedOpmlActions) => ReactNode;
  subscriptions: FeedSubscription[];
}) {
  const { t } = useLocalization();
  const fileRef = useRef<HTMLInputElement>(null);
  const { exportFile, readFile, runImport, setState, state } = useOpmlImport(subscriptions);
  const actions: FeedOpmlActions = {
    exportFile: () => void exportFile(),
    importing: state.kind === 'importing',
    triggerImport: () => fileRef.current?.click()
  };
  return (
    <>
      <div data-testid="feed-opml-toolbar">
        {renderToolbar(actions)}
        <input
          accept=".opml,.xml,text/x-opml,text/xml,application/xml"
          aria-label={t('desktop.feed.opml.import')}
          className="hidden"
          data-testid="feed-opml-file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void readFile(file);
          }}
          ref={fileRef}
          type="file"
        />
      </div>
      <div className="mx-auto w-full max-w-[820px] px-4 pb-8 pt-3 sm:px-6" data-testid="feed-management-body">
        {state.kind === 'preview' ? (
          <FeedOpmlPreview
            fileName={state.fileName}
            onCancel={() => setState({ kind: 'idle' })}
            onChange={(selected) => setState({ ...state, selected })}
            onImport={() => void runImport(state.rows, state.selected)}
            query={query}
            rows={state.rows}
            selected={state.selected}
          />
        ) : (
          <>
            {state.kind === 'importing' ? <FeedOpmlProgress count={state.count} done={subscriptions.length - state.before} /> : null}
            {state.kind === 'report' ? <FeedOpmlReport onClose={() => setState({ kind: 'idle' })} onViewIssues={onViewIssues} report={state.report} /> : null}
            {children(actions)}
          </>
        )}
      </div>
    </>
  );
}

/** Every imported feed joins the list as it is handled, so reloading the list shows how far the import is. */
function FeedOpmlProgress({ count, done }: { count: number; done: number }) {
  const { t } = useLocalization();
  useEffect(() => {
    const timer = setInterval(notifyFeedDataChanged, 1000);
    return () => clearInterval(timer);
  }, []);
  const shown = Math.min(count, Math.max(0, done));
  return (
    <div className="pb-3">
      <p className="text-ui-md text-foreground/64" role="status">{t('desktop.feed.opml.importing', { count, done: shown })}</p>
      <div aria-valuemax={count} aria-valuemin={0} aria-valuenow={shown} className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/[0.08]" role="progressbar">
        <div className="h-full bg-foreground/50 transition-[width]" style={{ width: `${(shown / count) * 100}%` }} />
      </div>
    </div>
  );
}

function FeedOpmlReport({ onClose, onViewIssues, report }: { onClose: () => void; onViewIssues: () => void; report: FeedImportSummary }) {
  const { t } = useLocalization();
  const failed = report.failed.length;
  return (
    <div className="pb-3" data-testid="feed-opml-report" role="status">
      <p className="text-ui-md">
        {t('desktop.feed.opml.reportSummary', { added: report.added + failed, existing: report.existing, posts: report.inserted })}
      </p>
      {failed > 0 ? <p className="pt-2 text-ui-md">{t('desktop.feed.opml.reportFailed', { failed })}</p> : null}
      <div className="flex justify-end gap-2 pt-3">
        {failed > 0 ? <AppButton onClick={() => { onClose(); onViewIssues(); }} variant="ghost">{t('desktop.feed.opml.reportView')}</AppButton> : null}
        <AppButton onClick={onClose} variant="ghost">{t('desktop.feed.opml.done')}</AppButton>
      </div>
    </div>
  );
}
