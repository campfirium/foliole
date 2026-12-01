import * as check from 'lucide-react/icons/check';
import * as crop from 'lucide-react/icons/crop';
import * as expand from 'lucide-react/icons/expand';
import * as focus from 'lucide-react/icons/focus';
import * as image from 'lucide-react/icons/image';
import * as messageSquare from 'lucide-react/icons/message-square';
import * as plus from 'lucide-react/icons/plus';
import * as rectangleEllipsis from 'lucide-react/icons/rectangle-ellipsis';
import * as trash from 'lucide-react/icons/trash';
import * as x from 'lucide-react/icons/x';

type IconNode = ReadonlyArray<readonly [string, Readonly<Record<string, string>>]>;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// Editor widgets are plain DOM, so they draw Lucide's node data instead of mounting React.
const ICONS = {
  check,
  crop,
  expand,
  focus,
  image,
  messageSquare,
  plus,
  rectangleEllipsis,
  trash,
  x
};

export type ImageToolIcon = keyof typeof ICONS;

export function createImageToolIcon(name: ImageToolIcon) {
  const { node } = (ICONS[name] as unknown as { __iconData: { node: IconNode } }).__iconData;
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'cm-md-image-icon');
  for (const [tag, attributes] of node) {
    const element = document.createElementNS(SVG_NAMESPACE, tag);
    for (const [key, value] of Object.entries(attributes)) {
      if (key !== 'key') element.setAttribute(key, value);
    }
    svg.append(element);
  }
  return svg;
}
