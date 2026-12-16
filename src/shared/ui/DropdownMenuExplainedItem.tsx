import { useState } from 'react';

import { AppDropdownMenuItem } from './DropdownMenu';

/**
 * A menu command that is unavailable but stays discoverable: it looks disabled, ignores the
 * command, and selecting it reveals the reason in place while the menu stays open. The reason
 * resets when the menu closes because the menu content unmounts.
 */
export function AppDropdownMenuExplainedItem(props: { label: string; reason: string }) {
  const [explained, setExplained] = useState(false);
  return (
    <AppDropdownMenuItem
      aria-disabled="true"
      aria-label={props.label}
      className="flex-col items-start gap-0"
      onSelect={(event) => {
        event.preventDefault();
        setExplained(true);
      }}
    >
      <span className="opacity-50">{props.label}</span>
      {explained
        ? <span className="max-w-56 whitespace-normal text-ui-sm text-foreground/75" role="status">{props.reason}</span>
        : null}
    </AppDropdownMenuItem>
  );
}
