import { useEffect, useRef } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { inspectorListInsetPaddingClassName } from '../../shared/ui';

import { toDemoAideRecord } from './demoAideSamples';
import { useDemoAideThreads } from './useDemoAideThreads';
import { WorkspaceRightSidebarAssistantComposer } from './WorkspaceRightSidebarAssistantComposer';
import { AssistantPanelToolbar } from './WorkspaceRightSidebarAssistantHeaders';
import { WorkspaceRightSidebarAssistantMaterialTags } from './WorkspaceRightSidebarAssistantMaterialTags';
import { WorkspaceRightSidebarAssistantMessageRow } from './WorkspaceRightSidebarAssistantMessageRow';
import { WorkspaceRightSidebarAssistantThreadList } from './WorkspaceRightSidebarAssistantThreadList';

export function DemoAidePanel(props: {
  activeNodeId: string | null;
  nodesById: Record<string, Node>;
  onSelectNode: (nodeId: string) => void;
}) {
  const t = useTranslation();
  const demo = useDemoAideThreads();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <AssistantPanelToolbar
        conversationTitle={demo.chatOpen ? demo.title ?? t('desktop.rightPanel.assistant.newConversation') : null}
        historyVisible={!demo.chatOpen}
        onBack={demo.openHistory}
        onNewThread={() => {
          demo.openThread(null);
          inputRef.current?.focus();
        }}
        onShowHistory={demo.openHistory}
      />
      <DemoAideBody
        key={demo.threadKey}
        demo={demo}
        nodesById={props.nodesById}
        onEdit={(text) => {
          demo.setMessageText(text);
          inputRef.current?.focus();
        }}
        onSelectNode={props.onSelectNode}
      />
      <div className={`${inspectorListInsetPaddingClassName} shrink-0 space-y-2 pb-3 pt-2`}>
        {props.activeNodeId ? (
          <WorkspaceRightSidebarAssistantMaterialTags
            activeNodeId={props.activeNodeId}
            linkedMaterialIds={[props.activeNodeId]}
            location={null}
            nodesById={props.nodesById}
            onOpenMaterial={props.onSelectNode}
          />
        ) : null}
        <WorkspaceRightSidebarAssistantComposer
          inputLabel={t('desktop.rightPanel.assistant.input')}
          inputRef={inputRef}
          messageText={demo.messageText}
          onMessageTextChange={demo.setMessageText}
          onSubmit={demo.submit}
          placeholder={t('desktop.rightPanel.assistant.placeholder')}
          sendLabel={t('desktop.rightPanel.assistant.send')}
          sending={false}
        />
      </div>
    </div>
  );
}

function DemoAideBody(props: {
  demo: ReturnType<typeof useDemoAideThreads>;
  nodesById: Record<string, Node>;
  onEdit: (text: string) => void;
  onSelectNode: (nodeId: string) => void;
}) {
  const t = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const openedAtSentCount = useRef(props.demo.threadKey.startsWith('visitor-') ? 0 : props.demo.sentCount);
  const { sentCount } = props.demo;
  useEffect(() => {
    // A sample opens at its first question; only something the visitor just sent is followed to the end.
    const element = scrollRef.current;
    if (element && sentCount !== openedAtSentCount.current) element.scrollTop = element.scrollHeight;
  }, [sentCount]);
  return (
    <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto py-3" ref={scrollRef}>
      {props.demo.chatOpen ? (
        <div className="min-w-0 space-y-5 px-3 pb-1">
          {props.demo.messages.map((message) => (
            <WorkspaceRightSidebarAssistantMessageRow
              key={message.id}
              message={message}
              onEditMessage={(edited) => props.onEdit(edited.text)}
              pendingLabel={t('desktop.rightPanel.assistant.loading')}
            />
          ))}
        </div>
      ) : (
        <WorkspaceRightSidebarAssistantThreadList
          nodesById={props.nodesById}
          onOpenMaterial={props.onSelectNode}
          onRemoveRecord={(record) => props.demo.removeThread(record.providerThreadId)}
          onSelectRecord={(record) => props.demo.openThread(record.providerThreadId)}
          records={props.demo.threads.map((thread) =>
            toDemoAideRecord(thread.id, thread.title, thread.messages[1]?.text ?? ''))}
          removingThreadId={null}
          reserveMaterialLine
          selectedThreadId={null}
        />
      )}
    </div>
  );
}
