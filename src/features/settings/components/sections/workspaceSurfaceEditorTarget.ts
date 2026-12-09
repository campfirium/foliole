import { useEffect, useState, type RefObject } from 'react';

import type { AppearanceSettingsContextValue } from '../../context/appearanceSettingsContext';
import type { WorkspaceSurfaceTarget } from '../../model/workspaceSurfaceScope';
import type { WorkspaceSurfaceAssignments, WorkspaceSurfacePalette } from '../../model/workspaceSurfaceSettings';

export function useWorkspaceSurfaceEditingTarget(input: {
  appearance: AppearanceSettingsContextValue;
  onRequestedSurfaceTargetConsumed?: (() => void) | undefined;
  requestedSurfaceTarget?: WorkspaceSurfaceTarget | null | undefined;
  sectionRef: RefObject<HTMLDivElement | null>;
}) {
  const { appearance, onRequestedSurfaceTargetConsumed, requestedSurfaceTarget, sectionRef } = input;
  const feedCustomEnabled = appearance.feedWorkspaceSurface.customEnabled;
  const [editingTarget, setEditingTarget] = useState<WorkspaceSurfaceTarget>(() =>
    feedCustomEnabled ? (requestedSurfaceTarget ?? appearance.activeWorkspaceSurfaceTarget) : 'main'
  );

  useEffect(() => {
    if (!requestedSurfaceTarget) return;
    if (requestedSurfaceTarget === 'feed' && feedCustomEnabled) setEditingTarget('feed');
    else if (requestedSurfaceTarget === 'main') setEditingTarget('main');
    sectionRef.current?.scrollIntoView?.({ block: 'start' });
    onRequestedSurfaceTargetConsumed?.();
  }, [feedCustomEnabled, onRequestedSurfaceTargetConsumed, requestedSurfaceTarget, sectionRef]);

  useEffect(() => {
    if (!feedCustomEnabled && editingTarget === 'feed') setEditingTarget('main');
  }, [editingTarget, feedCustomEnabled]);

  return { editingTarget, setEditingTarget };
}

export interface WorkspaceSurfaceEditableSlot {
  assignments: WorkspaceSurfaceAssignments;
  customEnabled: boolean;
  isFollowingMain: boolean;
  palette: WorkspaceSurfacePalette;
  reset: () => void;
  setAssignments: (value: WorkspaceSurfaceAssignments) => void;
  setCustomEnabled: (enabled: boolean) => void;
  setPalette: (value: WorkspaceSurfacePalette) => void;
  setToneShift: (value: number) => void;
  target: WorkspaceSurfaceTarget;
  toneShift: number;
}

export function resolveWorkspaceSurfaceEditableSlot(
  appearance: AppearanceSettingsContextValue,
  target: WorkspaceSurfaceTarget
): WorkspaceSurfaceEditableSlot {
  if (target === 'feed') {
    const feed = appearance.feedWorkspaceSurface;
    const isFollowingMain = !feed.customEnabled;
    return {
      assignments: isFollowingMain ? appearance.workspaceSurfaceAssignments : feed.assignments,
      customEnabled: feed.customEnabled,
      isFollowingMain,
      palette: isFollowingMain ? appearance.workspaceSurfacePalette : feed.palette,
      reset: feed.reset,
      setAssignments: feed.setAssignments,
      setCustomEnabled: feed.setCustomEnabled,
      setPalette: feed.setPalette,
      setToneShift: feed.setToneShift,
      target: 'feed',
      toneShift: isFollowingMain ? appearance.workspaceSurfaceToneShift : feed.toneShift
    };
  }
  return {
    assignments: appearance.workspaceSurfaceAssignments,
    customEnabled: true,
    isFollowingMain: false,
    palette: appearance.workspaceSurfacePalette,
    reset: appearance.resetWorkspaceSurfaceSettings,
    setAssignments: appearance.setWorkspaceSurfaceAssignments,
    setCustomEnabled: () => undefined,
    setPalette: appearance.setWorkspaceSurfacePalette,
    setToneShift: appearance.setWorkspaceSurfaceToneShift,
    target: 'main',
    toneShift: appearance.workspaceSurfaceToneShift
  };
}
