import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';

import type { ResolvedBaseColorMode } from '../model/baseColorMode';
import {
  getDefaultFeedWorkspaceSurfacePalette,
  getFeedWorkspaceSurfaceAssignments,
  getFeedWorkspaceSurfaceCustomEnabled,
  getFeedWorkspaceSurfacePalette,
  getFeedWorkspaceSurfaceToneShift,
  hasStoredFeedWorkspaceSurfacePalette,
  hasStoredFeedWorkspaceSurfaceToneShift,
  setFeedWorkspaceSurfaceAssignments,
  setFeedWorkspaceSurfaceCustomEnabled,
  setFeedWorkspaceSurfacePalette,
  setFeedWorkspaceSurfaceToneShift
} from '../model/feedWorkspaceSurfaceSettings';
import {
  DEFAULT_WORKSPACE_SURFACE_ASSIGNMENTS,
  type WorkspaceSurfaceAssignments,
  type WorkspaceSurfacePalette
} from '../model/workspaceSurfaceSettings';
import {
  applyWorkspaceSurfaceToneShift,
  WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT
} from '../model/workspaceSurfaceToneAdjust';

const usePrePaintEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export interface FeedWorkspaceSurfaceValue {
  assignments: WorkspaceSurfaceAssignments;
  customEnabled: boolean;
  palette: WorkspaceSurfacePalette;
  reset: () => void;
  setAssignments: (value: WorkspaceSurfaceAssignments) => void;
  setCustomEnabled: (enabled: boolean) => void;
  setPalette: (value: WorkspaceSurfacePalette) => void;
  setToneShift: (value: number) => void;
  toneShift: number;
}

function clampAssignments(assignments: WorkspaceSurfaceAssignments, paletteLength: number) {
  const maxIndex = Math.max(paletteLength - 1, 0);
  return Object.fromEntries(
    Object.entries(assignments).map(([regionId, index]) => [
      regionId,
      Math.min(Math.max(Math.round(index), 0), maxIndex)
    ])
  ) as WorkspaceSurfaceAssignments;
}

function seedFeedSurfaceFromMain(input: {
  assignments: WorkspaceSurfaceAssignments;
  basePalette: WorkspaceSurfacePalette;
  mainAssignments: WorkspaceSurfaceAssignments;
  mainBasePalette: WorkspaceSurfacePalette;
  mainToneShift: number;
  mode: ResolvedBaseColorMode;
  setAssignmentsState: Dispatch<SetStateAction<WorkspaceSurfaceAssignments>>;
  setBasePaletteState: Dispatch<SetStateAction<WorkspaceSurfacePalette>>;
  setToneShiftState: Dispatch<SetStateAction<number>>;
  toneShift: number;
}) {
  if (hasStoredFeedWorkspaceSurfacePalette(input.mode)) {
    return { assignments: input.assignments, basePalette: input.basePalette, toneShift: input.toneShift };
  }
  // Seed what Feed currently shows: the light mist-blue default, or the main palette in dark mode.
  const seededPalette = setFeedWorkspaceSurfacePalette(
    input.mode === 'light' ? input.basePalette : input.mainBasePalette,
    input.mode
  );
  const seededAssignments = setFeedWorkspaceSurfaceAssignments(input.mainAssignments, seededPalette.length, input.mode);
  const seededTone = setFeedWorkspaceSurfaceToneShift(input.mainToneShift, input.mode);
  input.setBasePaletteState(seededPalette);
  input.setAssignmentsState(seededAssignments);
  input.setToneShiftState(seededTone);
  return { assignments: seededAssignments, basePalette: seededPalette, toneShift: seededTone };
}

type FeedSurfaceActionsInput = {
  assignments: WorkspaceSurfaceAssignments;
  basePalette: WorkspaceSurfacePalette;
  mainAssignments: WorkspaceSurfaceAssignments;
  mainBasePalette: WorkspaceSurfacePalette;
  mainToneShift: number;
  mode: ResolvedBaseColorMode;
  setAssignmentsState: Dispatch<SetStateAction<WorkspaceSurfaceAssignments>>;
  setBasePaletteState: Dispatch<SetStateAction<WorkspaceSurfacePalette>>;
  setCustomEnabledState: Dispatch<SetStateAction<boolean>>;
  setToneShiftState: Dispatch<SetStateAction<number>>;
  toneShift: number;
};

function useFeedWorkspaceSurfaceActions(input: FeedSurfaceActionsInput) {
  const {
    assignments, basePalette, mainAssignments, mainBasePalette, mainToneShift, mode,
    setAssignmentsState, setBasePaletteState, setCustomEnabledState, setToneShiftState, toneShift
  } = input;

  const ensureSeeded = useCallback(
    () => seedFeedSurfaceFromMain({
      assignments, basePalette, mainAssignments, mainBasePalette, mainToneShift, mode,
      setAssignmentsState, setBasePaletteState, setToneShiftState, toneShift
    }),
    [assignments, basePalette, mainAssignments, mainBasePalette, mainToneShift, mode, setAssignmentsState, setBasePaletteState, setToneShiftState, toneShift]
  );

  const enableCustom = useCallback(() => {
    setFeedWorkspaceSurfaceCustomEnabled(true);
    setCustomEnabledState(true);
  }, [setCustomEnabledState]);

  const setCustomEnabled = useCallback((enabled: boolean) => {
    if (enabled) ensureSeeded();
    setFeedWorkspaceSurfaceCustomEnabled(enabled);
    setCustomEnabledState(enabled);
  }, [ensureSeeded, setCustomEnabledState]);

  const setPalette = useCallback((value: WorkspaceSurfacePalette) => {
    const seeded = ensureSeeded();
    const savedPalette = setFeedWorkspaceSurfacePalette(value, mode);
    const nextAssignments = clampAssignments(seeded.assignments, savedPalette.length);
    setFeedWorkspaceSurfaceAssignments(nextAssignments, savedPalette.length, mode);
    setFeedWorkspaceSurfaceToneShift(WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT, mode);
    enableCustom();
    setBasePaletteState(savedPalette);
    setAssignmentsState(nextAssignments);
    setToneShiftState(WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT);
  }, [enableCustom, ensureSeeded, mode, setAssignmentsState, setBasePaletteState, setToneShiftState]);

  const setAssignments = useCallback((value: WorkspaceSurfaceAssignments) => {
    const seeded = ensureSeeded();
    enableCustom();
    setAssignmentsState(setFeedWorkspaceSurfaceAssignments(value, seeded.basePalette.length, mode));
  }, [enableCustom, ensureSeeded, mode, setAssignmentsState]);

  const setToneShift = useCallback((value: number) => {
    ensureSeeded();
    enableCustom();
    setToneShiftState(setFeedWorkspaceSurfaceToneShift(value, mode));
  }, [enableCustom, ensureSeeded, mode, setToneShiftState]);

  const reset = useCallback(() => {
    const defaultPalette = getDefaultFeedWorkspaceSurfacePalette(mode);
    const savedPalette = setFeedWorkspaceSurfacePalette(defaultPalette, mode);
    setFeedWorkspaceSurfaceToneShift(WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT, mode);
    setBasePaletteState(savedPalette);
    setAssignmentsState(setFeedWorkspaceSurfaceAssignments(DEFAULT_WORKSPACE_SURFACE_ASSIGNMENTS, savedPalette.length, mode));
    setToneShiftState(WORKSPACE_SURFACE_TONE_SHIFT_DEFAULT);
  }, [mode, setAssignmentsState, setBasePaletteState, setToneShiftState]);

  return { reset, setAssignments, setCustomEnabled, setPalette, setToneShift };
}

export function useFeedWorkspaceSurfaceState(input: {
  mainAssignments: WorkspaceSurfaceAssignments;
  mainBasePalette: WorkspaceSurfacePalette;
  mainToneShift: number;
  mode: ResolvedBaseColorMode;
}) {
  const { mainAssignments, mainBasePalette, mainToneShift, mode } = input;
  const [storedCustomEnabled, setCustomEnabledState] = useState(getFeedWorkspaceSurfaceCustomEnabled);
  const [basePalette, setBasePaletteState] = useState(() => getFeedWorkspaceSurfacePalette(mode, mainBasePalette));
  const [assignments, setAssignmentsState] = useState(() =>
    getFeedWorkspaceSurfaceAssignments(mode, mainAssignments, mainBasePalette)
  );
  const [toneShift, setToneShiftState] = useState(() => getFeedWorkspaceSurfaceToneShift(mode, mainToneShift));

  usePrePaintEffect(() => {
    setBasePaletteState(getFeedWorkspaceSurfacePalette(mode, mainBasePalette));
    setAssignmentsState(getFeedWorkspaceSurfaceAssignments(mode, mainAssignments, mainBasePalette));
    setToneShiftState(getFeedWorkspaceSurfaceToneShift(mode, mainToneShift));
  }, [mode]);

  // An unadjusted Feed intensity keeps matching the main workspace.
  usePrePaintEffect(() => {
    if (!hasStoredFeedWorkspaceSurfaceToneShift(mode)) setToneShiftState(mainToneShift);
  }, [mainToneShift, mode]);

  // Dark mode has no separate Feed default: it follows the main workspace until Feed is edited there.
  const customEnabled = storedCustomEnabled && (mode === 'light' || hasStoredFeedWorkspaceSurfacePalette(mode));

  const actions = useFeedWorkspaceSurfaceActions({
    assignments, basePalette, mainAssignments, mainBasePalette, mainToneShift, mode,
    setAssignmentsState, setBasePaletteState, setCustomEnabledState, setToneShiftState, toneShift
  });
  const effectivePalette = useMemo(
    () => applyWorkspaceSurfaceToneShift(basePalette, toneShift, mode),
    [basePalette, mode, toneShift]
  );
  const value = useMemo<FeedWorkspaceSurfaceValue>(() => ({
    assignments,
    customEnabled,
    palette: effectivePalette,
    ...actions,
    toneShift
  }), [actions, assignments, customEnabled, effectivePalette, toneShift]);

  return { basePalette, value };
}
