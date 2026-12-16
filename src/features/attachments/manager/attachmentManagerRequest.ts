export const ATTACHMENT_MANAGER_REQUEST_EVENT = 'foliole:attachment-manager-request';

export function requestAttachmentManager() {
  window.dispatchEvent(new CustomEvent(ATTACHMENT_MANAGER_REQUEST_EVENT));
}
