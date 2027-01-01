import type { EditorAdapterConnection } from '../../features/editor/adapters/editorAdapterConnection';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { clearWebPageRepairRequest, useWebPageRepairRequest } from '../../features/webPageRepair/webPageRepairRequest';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { useDemoRuntimeState } from '../../shared/platform/runtime/demoRuntime';
import {
  AppButton,
  inspectorListInsetPaddingClassName
} from '../../shared/ui';

import { DemoAidePanel } from './DemoAidePanel';
import { useFeedAideMaterials, useLinkedFeedPostLookup } from './feed/feedAideMaterials';
import { useFolioleAideCapability } from './useFolioleAideCapability';
import { useWorkspaceRightSidebarAssistantPanelController } from './useWorkspaceRightSidebarAssistantPanelController';
import { WebPageRepairCopy } from './WebPageRepairCopy';
import type { WorkspaceLayoutDocumentProps } from './workspaceLayoutPropGroups';
import { FolioleAideReadyContent } from './WorkspaceRightSidebarAssistantReadyContent';

export function WorkspaceRightSidebarAssistantPanel(props: Parameters<typeof NativeAidePanel>[0]) {
  const { isDemo } = useDemoRuntimeState();
  // The Demo has no AI runtime, so it shows sample conversations instead of the capability gate.
  return isDemo ? <DemoAidePanel {...props} /> : <NativeAidePanel {...props} />;
}

function NativeAidePanel(panel: {
  activeNodeId: string | null;
  editorAdapterRef?: WorkspaceLayoutDocumentProps['editorAdapterRef'] | undefined;
  selectionAdapterRef?: EditorAdapterConnection | undefined;
  nodesById: Record<string, Node>;
  trashedNodeIds?: readonly string[] | undefined;
  onOpenModelSettings?: () => void;
  onSelectNode: (nodeId: string) => void;
}) {
  const t = useTranslation();
  const props = useFeedAideMaterials(panel);
  const capability = useFolioleAideCapability();
  const controller = useWorkspaceRightSidebarAssistantPanelController({
    ...props,
    aideReady: capability.ready,
    byokConfigured: capability.byokSettings?.selected_provider === 'openai-compatible'
      && capability.byokSettings.state === 'configured',
    byokModel: capability.byokSettings?.model ?? '',
    codexReady: capability.codexReady,
    failedText: t('desktop.rightPanel.assistant.failed'),
    outcomeUncertainText: t('desktop.rightPanel.assistant.outcomeUncertain'),
    onCapabilityFailure: capability.markUnavailableFromFailure,
    onSelectProvider: capability.selectProvider,
    selectedProvider: capability.byokSettings?.selected_provider ?? 'codex-app-server',
    topicUnavailableText: t('desktop.rightPanel.assistant.location.topicUnavailable')
  });
  useLinkedFeedPostLookup(controller.records, panel);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {!capability.ready ? (
        <FolioleAideCapabilityGate
          onOpenModelSettings={props.onOpenModelSettings ?? (() => undefined)}
          checking={capability.state === 'checking' || capability.state === 'needsCheck'}
        />
      ) : null}
      {capability.ready ? (
        <FolioleAideReadyContent
          activeNodeId={props.activeNodeId}
          controller={controller}
          nodesById={props.nodesById}
          trashedNodeIds={props.trashedNodeIds}
        />
      ) : null}
    </div>
  );
}

function FolioleAideCapabilityGate(props: {
  checking: boolean;
  onOpenModelSettings: () => void;
}) {
  const t = useTranslation();
  return (
    <section className={`${inspectorListInsetPaddingClassName} flex flex-1 items-center justify-center py-10`}>
      <div className="mx-auto flex max-w-[13.5rem] -translate-y-[4vh] flex-col items-center text-center">
        <h2 className="m-0 text-xl font-semibold text-foreground/62">
          {t('desktop.rightPanel.assistant.title')}
        </h2>
        <p className="m-0 mt-3 text-balance text-ui-sm leading-5 text-foreground/50">
          {t('desktop.rightPanel.assistant.emptyDescription')}
        </p>
        <AppButton
          className="mt-4 px-4"
          disabled={props.checking}
          onClick={props.onOpenModelSettings}
          size="sm"
          type="button"
        >
          {t('desktop.rightPanel.assistant.openModelSettings')}
        </AppButton>
        {props.checking ? null : <PendingWebPageRepairCopy />}
      </div>
    </section>
  );
}

/** Without a model, a page waiting to be fixed goes to an agent outside Foliole. */
function PendingWebPageRepairCopy() {
  const t = useTranslation();
  const pending = useWebPageRepairRequest((state) => state.pending);
  if (!pending) return null;
  return (
    <>
      <p className="m-0 mt-6 text-balance text-ui-sm leading-5 text-foreground/50">{t('desktop.webPageRepair.noModel')}</p>
      <WebPageRepairCopy className="mt-3 px-4" onCopied={clearWebPageRepairRequest} target={pending} />
    </>
  );
}
