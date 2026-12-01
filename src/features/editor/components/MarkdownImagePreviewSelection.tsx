import { useLayoutEffect, useRef, type CSSProperties } from 'react';

import type { MarkdownImagePreviewRequest } from '../model/markdownImagePreview';

export function MarkdownImagePreviewSelection(props: {
  mountEditor: NonNullable<MarkdownImagePreviewRequest['mountEditor']>;
  style?: CSSProperties;
}) {
  const host = useRef<HTMLDivElement>(null);
  const annotationHost = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => props.mountEditor(host.current!, annotationHost.current!), [props.mountEditor]);
  return <>
    <div ref={host} className="cm-md-image-preview-selection" data-image-preview-content style={props.style} />
    <div ref={annotationHost} data-image-preview-annotation-host />
  </>;
}
