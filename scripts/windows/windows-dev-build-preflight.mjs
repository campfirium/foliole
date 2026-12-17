import { WINDOWS_DESKTOP_DNSSD_ROUTE_ACTIONS } from
  './windows-desktop-dnssd-route-control.mjs';
import {
  isWindowsSyncGroupAction, preparesWindowsSyncGroupCandidate
} from './windows-sync-group-build-routing.mjs';

const DESKTOP_SYNC_GROUP_BUILD_ACTIONS = new Set([
  'default-sync-journey', 'single-principal-sync-group', 'two-device-sync-provider'
]);

export function requiresWindowsDevDesktopBuild(action) {
  return ['device-profile', 'readwise-api-connection', 'readwise-api-external', 'readwise-api-import',
    'readwise-api-scheduler', 'sync-group-join-prepare', 'web-link-import'].includes(action)
    || DESKTOP_SYNC_GROUP_BUILD_ACTIONS.has(action)
    || preparesWindowsSyncGroupCandidate(action);
}

export function windowsDevRequiredTools(action, paths) {
  const npmRequired = ['build', 'capture-annotation', 'deploy'].includes(action)
    || requiresWindowsDevDesktopBuild(action)
    || action === 'desktop-dnssd-route-prepare'
    || ['frozen-revision-preflight', 'sync-sqlite-diagnostic'].includes(action);
  const gitRequired = ['default-sync-journey', 'frozen-revision-preflight', 'sync-sqlite-diagnostic'].includes(action)
    || WINDOWS_DESKTOP_DNSSD_ROUTE_ACTIONS.has(action);
  const tarRequired = ['frozen-revision-preflight', 'sync-sqlite-diagnostic'].includes(action);
  const adbRequired = !['build', 'default-sync-journey', 'desktop-dnssd-host-facts',
    'device-profile', 'frozen-revision-preflight', 'sync-sqlite-diagnostic', 'readwise-api-connection', 'readwise-api-external', 'readwise-api-import',
    'readwise-api-scheduler', 'web-link-import',
    'sync-group-join-prepare'].includes(action)
    && !isWindowsSyncGroupAction(action);
  return [paths.systemNode, ...(npmRequired ? [paths.systemNpmCli] : []),
    ...(gitRequired ? [paths.gitPath] : []),
    ...(tarRequired ? [paths.tarPath] : []),
    ...(adbRequired ? [paths.adbPath] : [])];
}
