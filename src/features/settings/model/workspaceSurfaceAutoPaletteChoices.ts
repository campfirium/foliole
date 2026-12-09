import { type WorkspaceSurfaceAutoPaletteMode, type WorkspaceSurfaceAutoPaletteOptions } from './workspaceSurfaceAutoPalette';
import {
  formatWorkspaceSurfaceColorCss,
  parseWorkspaceSurfaceColor,
  workspaceSurfaceColorFromHsl,
  workspaceSurfaceColorToHsl
} from './workspaceSurfaceColor';
import {
  type WorkspaceSurfaceManualPaletteDefinition,
  WORKSPACE_SURFACE_DARK_MANUAL_PALETTES,
  WORKSPACE_SURFACE_MANUAL_PALETTES
} from './workspaceSurfaceManualPalettes';
import { applyWorkspaceSurfaceToneShift } from './workspaceSurfaceToneAdjust';

export type WorkspaceSurfaceAutoPaletteChoice = {
  displayHex: string;
  id: string;
  palette: string[];
  seedHex: string;
};

const LIGHT_RANDOM_TONE_SHIFTS = [0, 35, 65] as const;

type RandomPaletteCandidate = {
  family: string;
  palette: string[];
  toneTier: number;
};

function buildPaletteFromDefinition(
  definition: WorkspaceSurfaceManualPaletteDefinition,
  options: WorkspaceSurfaceAutoPaletteOptions,
  mode: WorkspaceSurfaceAutoPaletteMode
) {
  const source = mode === 'dark' || !options.documentPureWhite ? definition.tones : definition.whiteDocumentTones;
  const palette = [...source];
  if (options.folderTopicSharedTone) {
    palette[2] = palette[1]!;
  }
  return palette;
}

function createChoice(
  definition: WorkspaceSurfaceManualPaletteDefinition,
  options: WorkspaceSurfaceAutoPaletteOptions,
  mode: WorkspaceSurfaceAutoPaletteMode
): WorkspaceSurfaceAutoPaletteChoice {
  const palette = buildPaletteFromDefinition(definition, options, mode);
  return {
    displayHex: palette[0]!,
    id: definition.id,
    palette,
    seedHex: palette[1]!
  };
}

export function getWorkspaceSurfaceAutoPaletteChoices(
  options: WorkspaceSurfaceAutoPaletteOptions,
  mode: WorkspaceSurfaceAutoPaletteMode = 'light'
) {
  const definitions = mode === 'dark' ? WORKSPACE_SURFACE_DARK_MANUAL_PALETTES : WORKSPACE_SURFACE_MANUAL_PALETTES;
  return definitions.map((definition) => createChoice(definition, options, mode));
}

function shuffleArray<T>(input: readonly T[]) {
  const next = [...input];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [next[index], next[swapIndex]] = [next[swapIndex]!, next[index]!];
  }
  return next;
}

function clampPercentage(value: number) {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function clampDarkPaletteLightness(index: number, lightness: number) {
  const maxBySlot = [13, 14, 15, 12, 16] as const;
  const minBySlot = [11, 12, 13, 11, 14] as const;
  return Math.min(maxBySlot[index] ?? 16, Math.max(minBySlot[index] ?? 11, lightness));
}

function clampDarkPaletteSaturation(index: number, saturation: number) {
  const maxBySlot = [10, 9, 8, 3, 9] as const;
  const minBySlot = [0, 0, 0, 0, 0] as const;
  return Math.min(maxBySlot[index] ?? 9, Math.max(minBySlot[index] ?? 0, saturation));
}

function tuneDarkPalette(palette: string[], index: number) {
  const hueOffset = (index % 2) - 0.5;
  const lightnessOffset = index % 3 === 0 ? 0 : index % 3 === 1 ? -1 : 1;
  const saturationOffset = index % 2 === 0 ? -2 : -1;
  return palette.map((color, colorIndex) => {
    const parsed = parseWorkspaceSurfaceColor(color);
    if (!parsed) {
      return color;
    }
    const hsl = workspaceSurfaceColorToHsl(parsed);
    return formatWorkspaceSurfaceColorCss(workspaceSurfaceColorFromHsl({
      a: parsed.a,
      h: hsl.h + hueOffset,
      l: clampDarkPaletteLightness(
        colorIndex,
        clampPercentage(hsl.l + (colorIndex === 3 ? 0 : lightnessOffset))
      ),
      s: clampDarkPaletteSaturation(colorIndex, clampPercentage(hsl.s + saturationOffset))
    }));
  });
}

function buildRandomPalettePool(
  options: WorkspaceSurfaceAutoPaletteOptions,
  mode: WorkspaceSurfaceAutoPaletteMode
): RandomPaletteCandidate[] {
  const definitions = mode === 'dark' ? WORKSPACE_SURFACE_DARK_MANUAL_PALETTES : WORKSPACE_SURFACE_MANUAL_PALETTES;
  const choices = getWorkspaceSurfaceAutoPaletteChoices(options, mode);
  if (mode === 'dark') {
    return choices.flatMap((choice, index) => {
      const family = definitions[index]?.family ?? choice.id;
      return [0, 1, 2].map((variant) => ({
        family,
        palette: tuneDarkPalette(choice.palette, index + variant),
        toneTier: variant
      }));
    });
  }
  return choices.flatMap((choice, index) => {
    const family = definitions[index]?.family ?? choice.id;
    return LIGHT_RANDOM_TONE_SHIFTS.map((shift, tierIndex) => ({
      family,
      palette: applyWorkspaceSurfaceToneShift(choice.palette, shift, 'light'),
      toneTier: tierIndex
    }));
  });
}

export function getRandomWorkspaceSurfacePalettePool(
  options: WorkspaceSurfaceAutoPaletteOptions,
  mode: WorkspaceSurfaceAutoPaletteMode = 'light'
) {
  return buildRandomPalettePool(options, mode).map((entry) => entry.palette);
}

function takeDiverseRandomPalettes(
  candidates: readonly RandomPaletteCandidate[],
  count: number,
  excludedSignatures: ReadonlySet<string>
) {
  const tierCount = LIGHT_RANDOM_TONE_SHIFTS.length;
  const byTier = Array.from({ length: tierCount }, (_, tier) =>
    shuffleArray(candidates.filter((entry) => entry.toneTier === tier))
  );
  const usedFamilies = new Set<string>();
  const usedSignatures = new Set<string>(excludedSignatures);
  const next: string[][] = [];

  for (let round = 0; next.length < count; round += 1) {
    let addedInRound = false;
    for (let tier = 0; tier < tierCount && next.length < count; tier += 1) {
      const bucket = byTier[(tier + round) % tierCount]!;
      const pickIndex = bucket.findIndex((entry) => !usedFamilies.has(entry.family) && !usedSignatures.has(entry.palette.join('|')));
      if (pickIndex < 0) continue;
      const [picked] = bucket.splice(pickIndex, 1);
      usedFamilies.add(picked!.family);
      usedSignatures.add(picked!.palette.join('|'));
      next.push(picked!.palette);
      addedInRound = true;
    }
    if (!addedInRound) break;
  }

  for (const candidate of shuffleArray(candidates)) {
    if (next.length >= count) break;
    const signature = candidate.palette.join('|');
    if (usedSignatures.has(signature)) continue;
    usedSignatures.add(signature);
    next.push(candidate.palette);
  }
  return next;
}

export function createRandomWorkspaceSurfacePalettes(
  options: WorkspaceSurfaceAutoPaletteOptions,
  count: number,
  excludePalettes: string[][] = [],
  mode: WorkspaceSurfaceAutoPaletteMode = 'light'
) {
  const excludedSignatures = new Set(excludePalettes.map((palette) => palette.join('|')));
  return takeDiverseRandomPalettes(buildRandomPalettePool(options, mode), count, excludedSignatures);
}
