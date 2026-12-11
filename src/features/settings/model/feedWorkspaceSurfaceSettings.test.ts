import { beforeEach, expect, it } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';

import {
  DEFAULT_FEED_WORKSPACE_SURFACE_PALETTE,
  getFeedWorkspaceSurfaceCustomEnabled,
  getFeedWorkspaceSurfacePalette,
  getFeedWorkspaceSurfaceToneShift
} from './feedWorkspaceSurfaceSettings';

const MAIN_PALETTE = ['#111111', '#222222', '#333333', '#444444', '#555555'];

beforeEach(() => {
  window.localStorage.clear();
});

it('gives Feed its own mist-blue light colors by default', () => {
  expect(getFeedWorkspaceSurfaceCustomEnabled()).toBe(true);
  expect(getFeedWorkspaceSurfacePalette('light', MAIN_PALETTE)).toEqual(DEFAULT_FEED_WORKSPACE_SURFACE_PALETTE);
});

it('keeps Feed following the main workspace when the user chose that', () => {
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceCustomEnabled, 'false');
  expect(getFeedWorkspaceSurfaceCustomEnabled()).toBe(false);
});

it('falls back to the main palette in dark mode', () => {
  expect(getFeedWorkspaceSurfacePalette('dark', MAIN_PALETTE)).toEqual(MAIN_PALETTE);
});

it('matches the main intensity until Feed intensity is adjusted', () => {
  expect(getFeedWorkspaceSurfaceToneShift('light', 40)).toBe(40);
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.feedWorkspaceSurfaceToneShift, '-10');
  expect(getFeedWorkspaceSurfaceToneShift('light', 40)).toBe(-10);
});
