import { AssistantPanelToolbar } from '../../../src/app/components/WorkspaceRightSidebarAssistantHeaders';
import { createAssistantPanelNode, createAssistantPanelThread } from '../../../src/app/components/WorkspaceRightSidebarAssistantPanel.testUtils';
import { WorkspaceRightSidebarAssistantThreadList } from '../../../src/app/components/WorkspaceRightSidebarAssistantThreadList';
import { LocalizationProvider } from '../../../src/shared/localization/LocalizationProvider';

const nodesById = Object.fromEntries(
  [
    ['node-1', '间隔重复的原理'],
    ['node-2', '渐进阅读入门']
  ].map(([id, title]) => [id!, createAssistantPanelNode({ id: id!, title: title! })])
);

const samples = [
  ['帮我总结一下这篇关于间隔重复的文章', '帮我总结一下这篇关于间隔重复的文章', 'node-1'],
  ['这段话里的“可取回性”是什么意思？', '那它和“稳定性”之间是什么关系？能举个例子吗？', 'node-1'],
  ['根据这一章给我出五道复习题', '第三题太简单了，换一道考理解的', 'node-2'],
  [
    '请对比渐进阅读和传统笔记法在长期记忆上的差别，并说明各自适合什么样的材料和...',
    '请对比渐进阅读和传统笔记法在长期记忆上的差别，并说明各自适合什么样的材料和阅读目标',
    'node-2'
  ],
  ['翻译这一段', '语气再自然一点', 'node-1']
] as const;

const records = samples.map(([title, preview, nodeId], index) =>
  createAssistantPanelThread({
    location: { nodeId, type: 'node' },
    preview,
    providerThreadId: `thread-${index}`,
    title
  })
);

export function HistoryList() {
  return (
    <LocalizationProvider initialLanguagePreference="zh-Hans">
      <div className="flex flex-col bg-bg text-foreground" style={{ margin: '0 auto', minHeight: '100dvh', width: 340 }}>
        <AssistantPanelToolbar
          conversationTitle={null}
          historyVisible
          onBack={() => {}}
          onNewThread={() => {}}
          onShowHistory={() => {}}
        />
        <div className="py-3">
          <WorkspaceRightSidebarAssistantThreadList
            nodesById={nodesById}
            onOpenMaterial={() => {}}
            onRemoveRecord={() => {}}
            onSelectRecord={() => {}}
            records={records}
            removingThreadId={null}
            selectedThreadId="thread-1"
          />
        </div>
      </div>
    </LocalizationProvider>
  );
}
