import { ChevronRight } from 'lucide-react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';

/** What the model wrote while working. Shown in full during the turn, folded once the reply is done. */
export function WorkspaceRightSidebarAssistantProcess(props: { messages: string[]; running: boolean }) {
  const t = useTranslation();
  if (!props.messages.length) return null;
  if (props.running) return <ProcessMessages messages={props.messages} />;
  return (
    <details className="group mb-2 min-w-0" data-testid="assistant-process">
      <summary className="flex cursor-pointer list-none items-center gap-1 text-ui-sm text-foreground/55 hover:text-foreground/75 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-3.5 group-open:rotate-90" strokeWidth={1.8} />
        {t('desktop.rightPanel.assistant.processMessages', { count: props.messages.length })}
      </summary>
      <div className="mt-1 pl-[1.125rem]">
        <ProcessMessages messages={props.messages} />
      </div>
    </details>
  );
}

function ProcessMessages(props: { messages: string[] }) {
  return (
    <div className="mb-2 min-w-0 space-y-1" data-testid="assistant-process-messages">
      {props.messages.map((message, index) => (
        <p
          className="m-0 whitespace-pre-wrap [overflow-wrap:anywhere] text-ui-sm text-foreground/55"
          key={index}
        >
          {message.trim()}
        </p>
      ))}
    </div>
  );
}
