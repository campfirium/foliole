import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { StructureAideMessageSection, StructureAideReplaceButton } from './structure-view/StructureAideParts';
import { WorkspaceRightSidebarAssistantImageStrip } from './WorkspaceRightSidebarAssistantImageStrip';
import { WorkspaceRightSidebarAssistantMarkdown } from './WorkspaceRightSidebarAssistantMarkdown';
import { WorkspaceRightSidebarAssistantMessageActions } from './WorkspaceRightSidebarAssistantMessageActions';
import type { AssistantMessage } from './workspaceRightSidebarAssistantPanelModel';
import { WorkspaceRightSidebarAssistantProcess } from './WorkspaceRightSidebarAssistantProcess';

export function WorkspaceRightSidebarAssistantMessageRow(props: {
  message: AssistantMessage;
  onEditMessage?: (message: AssistantMessage) => void;
  pendingLabel: string;
}) {
  const onEditMessage = props.onEditMessage;
  if (props.message.activity === 'thinking') return <AssistantThinking label={props.pendingLabel} />;
  const running = props.message.state === 'pending';
  const process = <WorkspaceRightSidebarAssistantProcess messages={props.message.progress ?? []} running={running} />;
  if (running && !props.message.text && props.message.progress?.length) return (
    <div className="min-w-0 w-full px-1" data-message-role="assistant">
      {process}
      <div aria-live="polite" className="py-1 text-foreground/58" role="status">
        <AssistantThinkingDots label={props.pendingLabel} />
      </div>
    </div>
  );
  if (props.message.role === 'user') {
    return (
      <div className="flex min-w-0 w-full flex-col items-end gap-1" data-message-role="user">
        <StructureAideMessageSection messageId={props.message.id} />
        <WorkspaceRightSidebarAssistantImageStrip images={props.message.images ?? []} />
        <p className="m-0 max-w-[88%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-lg bg-foreground/[0.07] px-3 py-2 text-left text-ui-md leading-6 text-foreground/84">
          {props.message.text}
        </p>
        <WorkspaceRightSidebarAssistantMessageActions
          align="right"
          text={props.message.text}
          {...(onEditMessage
            ? { onEdit: () => onEditMessage(props.message) }
            : {})}
        />
      </div>
    );
  }
  return (
    <div
      className={props.message.state === 'failed' && !props.message.failureText
        ? 'min-w-0 w-full px-1 text-danger'
        : 'min-w-0 w-full px-1'}
      data-message-role="assistant"
    >
      {process}
      <WorkspaceRightSidebarAssistantMarkdown source={props.message.text} />
      <AssistantSkillsUsed names={props.message.skillsUsed} />
      {props.message.failureText ? (
        <p className="mb-0 mt-2 text-ui-sm text-danger">{props.message.failureText}</p>
      ) : null}
      {props.message.state !== 'pending' ? (
        <WorkspaceRightSidebarAssistantMessageActions align="left" text={props.message.text}>
          {props.message.state === 'ready' ? <StructureAideReplaceButton messageId={props.message.id} text={props.message.text} /> : null}
        </WorkspaceRightSidebarAssistantMessageActions>
      ) : null}
      {props.message.state === 'pending' ? (
        <span aria-hidden className="mt-1 inline-block h-4 w-0.5 animate-pulse bg-foreground/55" />
      ) : null}
    </div>
  );
}

function AssistantSkillsUsed(props: { names: string[] | undefined }) {
  const t = useTranslation();
  if (!props.names?.length) return null;
  return (
    <p className="mb-0 mt-2 text-ui-sm text-foreground/50 [overflow-wrap:anywhere]" data-assistant-skills-used>
      {t('desktop.rightPanel.assistant.skillsUsed', { names: props.names.join('、') })}
    </p>
  );
}

function AssistantThinking(props: { label: string }) {
  return (
    <div
      aria-live="polite"
      className="flex items-center px-1 py-1 text-foreground/58"
      data-message-role="assistant"
      role="status"
    >
      <AssistantThinkingDots label={props.label} />
    </div>
  );
}

function AssistantThinkingDots(props: { label: string }) {
  return (
    <>
      <span className="sr-only">{props.label}</span>
      <span aria-hidden className="flex items-center gap-1">
        <span className="size-1.5 rounded-full bg-current motion-safe:animate-pulse" />
        <span className="size-1.5 rounded-full bg-current motion-safe:animate-pulse [animation-delay:150ms]" />
        <span className="size-1.5 rounded-full bg-current motion-safe:animate-pulse [animation-delay:300ms]" />
      </span>
    </>
  );
}
