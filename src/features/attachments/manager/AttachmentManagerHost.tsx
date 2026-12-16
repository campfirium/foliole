import { useEffect, useState } from 'react';

import { AttachmentManagerDialog } from './AttachmentManagerDialog';
import { ATTACHMENT_MANAGER_REQUEST_EVENT } from './attachmentManagerRequest';

/** Opened from Settings; opening a topic closes it and Settings so the topic shows at once. */
export function AttachmentManagerHost(props: { onOpenNode: (nodeId: string) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const receive = () => setOpen(true);
    window.addEventListener(ATTACHMENT_MANAGER_REQUEST_EVENT, receive);
    return () => window.removeEventListener(ATTACHMENT_MANAGER_REQUEST_EVENT, receive);
  }, []);
  if (!open) return null;
  return <AttachmentManagerDialog onClose={() => setOpen(false)} onOpenNode={(nodeId) => { setOpen(false); props.onOpenNode(nodeId); }} />;
}
