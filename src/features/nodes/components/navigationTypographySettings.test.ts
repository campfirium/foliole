import { beforeEach, expect, it } from 'vitest';

import { getNavigationMetaFontSize, getNavigationTitleFontSize, setNavigationTitleFontSize } from './navigationTypographySettings';
import { resolveNodeTreeRowVirtualSize, resolveNodeTreeRowWithSecondaryVirtualSize } from './nodeListRowSpacingSettings';

beforeEach(() => window.localStorage.clear());

it('uses readable defaults without changing existing default row heights', () => {
  expect(getNavigationTitleFontSize()).toBe(14);
  expect(getNavigationMetaFontSize()).toBe(12);
  expect(resolveNodeTreeRowVirtualSize(6)).toBe(32);
  expect(resolveNodeTreeRowWithSecondaryVirtualSize(6, 14, 12)).toBe(50);
});

it('grows virtual rows with large title and secondary text', () => {
  expect(resolveNodeTreeRowVirtualSize(6, 0, 20)).toBe(40);
  expect(resolveNodeTreeRowWithSecondaryVirtualSize(6, 20, 18)).toBe(66);
});

it('applies a chosen topic list size within the offered range and keeps secondary text two pixels under it', () => {
  setNavigationTitleFontSize(40);
  const style = document.documentElement.style;
  expect(getNavigationTitleFontSize()).toBe(18);
  expect(style.getPropertyValue('--navigation-title-font-size')).toBe('18px');
  expect(style.getPropertyValue('--navigation-meta-font-size')).toBe('16px');
  expect(style.getPropertyValue('--navigation-title-line-height')).toBe('26px');
  setNavigationTitleFontSize(14);
});
