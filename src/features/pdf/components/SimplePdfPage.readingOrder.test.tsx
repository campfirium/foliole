import { act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

type PageProps = {
  children?: ReactNode;
  onGetTextSuccess(content: unknown): void;
  onLoadSuccess(page: unknown): void;
  onRenderTextLayerSuccess(): void;
};
const page = vi.hoisted(() => ({ props: null as unknown }));

const column = (name: string, left: number) => [1, 2, 3].map((line) => ({
  dir: 'ltr', height: 12, str: `${name}${line} `, transform: [12, 0, 0, 12, left, 700 - line * 16], width: 240
}));
const items = [...column('R', 320), ...column('L', 40)];

vi.mock('react-pdf', () => ({
  Page: (props: PageProps) => {
    page.props = props;
    return <div className="textLayer">{items.map(item => <span key={item.str} role="presentation">{item.str}</span>)}</div>;
  }
}));

import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { SimplePdfPage } from './SimplePdfPage';

const loaded = { getViewport: () => ({ transform: [1, 0, 0, -1, 0, 800] }) };
const steps = {
  layer: (props: PageProps) => props.onRenderTextLayerSuccess(),
  page: (props: PageProps) => props.onLoadSuccess(loaded),
  text: (props: PageProps) => props.onGetTextSuccess({ items })
};

it.each([
  ['the text is reported before its layer is drawn', ['page', 'text', 'layer']],
  ['the layer is drawn before its text is reported', ['page', 'layer', 'text']]
] as const)('puts swapped columns in reading order once when %s', (_, order) => {
  const { container } = renderWithLocalization(
    <SimplePdfPage cropBox={null} isFocused={false} onCropBoxChange={() => {}} pageNumber={1} width={400} />);
  for (const step of order) act(() => steps[step](page.props as PageProps));
  expect(container.querySelector('.textLayer')?.textContent?.trim()).toBe('L1 L2 L3 R1 R2 R3');
});
