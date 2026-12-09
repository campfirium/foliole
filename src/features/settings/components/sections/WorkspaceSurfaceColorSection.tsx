import { useRef } from 'react';

import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import {
  SETTINGS_SURFACE_SIDEBAR_GRID_CLASS_NAME,
  SettingsSection,
  settingsButtonClassName
} from '../../../../shared/ui';
import { useAppearanceSettings } from '../../context/AppearanceSettingsProvider';
import type { WorkspaceSurfaceTarget } from '../../model/workspaceSurfaceScope';
import { type WorkspaceSurfaceRegionId } from '../../model/workspaceSurfaceSettings';

import { WorkspaceSurfaceAutomaticPanel, WorkspaceSurfaceColorModePanel, WorkspaceSurfacePreferences } from './WorkspaceSurfaceColorModePanel';
import {
  addCurrentWorkspaceSurfaceFavorite,
  applyAutoModeToWorkspace,
  applyGeneratedPaletteToWorkspace,
  createRandomWorkspaceSurfacePalettes,
  removeWorkspaceSurfaceFavoriteEntry,
  resetWorkspaceSurfaceToDefault,
  useWorkspaceSurfaceEditor,
  useWorkspaceSurfacePainting
} from './WorkspaceSurfaceColorSection.logic';
import { useWorkspaceSurfaceEditingTarget } from './workspaceSurfaceEditorTarget';
import { WorkspaceSurfaceFreePalette } from './WorkspaceSurfaceFreePalette';
import { WorkspaceSurfaceGrid } from './WorkspaceSurfaceGrid';
import { WorkspaceSurfacePaletteEditor } from './WorkspaceSurfacePaletteEditor';
import { WorkspaceSurfaceTargetBar } from './WorkspaceSurfaceTargetBar';

export function WorkspaceSurfaceColorSection(props: {
  onEnterPreview: (target?: WorkspaceSurfaceTarget) => void;
  onRequestedSurfaceTargetConsumed?: () => void;
  requestedSurfaceTarget?: WorkspaceSurfaceTarget | null;
}) {
  const appearance = useAppearanceSettings();
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const { editingTarget, setEditingTarget } = useWorkspaceSurfaceEditingTarget({
    appearance,
    onRequestedSurfaceTargetConsumed: props.onRequestedSurfaceTargetConsumed,
    requestedSurfaceTarget: props.requestedSurfaceTarget,
    sectionRef
  });

  const editor = useWorkspaceSurfaceEditor(appearance, editingTarget);
  const paintRegion = (regionId: WorkspaceSurfaceRegionId) => {
    editor.surface.setAssignments({
      ...editor.surface.assignments,
      [regionId]: editor.activeBrushIndex
    });
  };
  const painting = useWorkspaceSurfacePainting(paintRegion);
  return (
    <div ref={sectionRef}>
      <WorkspaceSurfaceColorSectionBody
        editor={editor}
        onChangeTarget={setEditingTarget}
        onEnterPreview={() => props.onEnterPreview(editingTarget)}
        paintRegion={paintRegion}
        painting={painting}
      />
    </div>
  );
}

function WorkspaceSurfaceColorSectionBody(props: {
  editor: ReturnType<typeof useWorkspaceSurfaceEditor>;
  onChangeTarget: (target: WorkspaceSurfaceTarget) => void;
  onEnterPreview: () => void;
  paintRegion: (regionId: WorkspaceSurfaceRegionId) => void;
  painting: ReturnType<typeof useWorkspaceSurfacePainting>;
}) {
  const t = useTranslation();
  return (
    <SettingsSection
      actions={<WorkspaceSurfaceSectionActions editor={props.editor} onEnterPreview={props.onEnterPreview} />}
      ariaLabel={t('settings.appearance.surface.section.aria')}
      description={t('settings.appearance.surface.section.description')}
      title={t('settings.appearance.surface.section.title')}
    >
      <WorkspaceSurfaceSectionContent
        editor={props.editor}
        onChangeTarget={props.onChangeTarget}
        paintRegion={props.paintRegion}
        painting={props.painting}
      />
    </SettingsSection>
  );
}

function WorkspaceSurfaceSectionActions(props: {
  editor: ReturnType<typeof useWorkspaceSurfaceEditor>;
  onEnterPreview: () => void;
}) {
  const t = useTranslation();
  return (
    <div className="flex items-center gap-2">
      <button className={settingsButtonClassName()} onClick={props.onEnterPreview} type="button">{t('settings.appearance.surface.preview')}</button>
      <button className={settingsButtonClassName()} onClick={() => resetWorkspaceSurfaceToDefault(props.editor)} type="button">{t('settings.appearance.surface.reset')}</button>
    </div>
  );
}

function WorkspaceSurfaceSectionContent(props: {
  editor: ReturnType<typeof useWorkspaceSurfaceEditor>;
  onChangeTarget: (target: WorkspaceSurfaceTarget) => void;
  paintRegion: (regionId: WorkspaceSurfaceRegionId) => void;
  painting: ReturnType<typeof useWorkspaceSurfacePainting>;
}) {
  const { surface } = props.editor;
  const isFeedLinked = !props.editor.appearance.feedWorkspaceSurface.customEnabled;
  return (
    <div className={`relative grid gap-5 px-5 py-5 ${SETTINGS_SURFACE_SIDEBAR_GRID_CLASS_NAME}`} ref={props.editor.editorHostRef}>
      <div className="space-y-2.5">
        <WorkspaceSurfaceTargetBar
          isFollowingMain={isFeedLinked}
          onChangeTarget={props.onChangeTarget}
          onChangeToneShift={(value) => {
            if (props.editor.generatedMode === 'automatic') {
              props.editor.setGeneratedMode('manual');
            }
            surface.setToneShift(value);
          }}
          onToggleLink={() => {
            if (isFeedLinked) {
              props.editor.appearance.feedWorkspaceSurface.setCustomEnabled(true);
              props.onChangeTarget('feed');
            } else {
              props.editor.appearance.feedWorkspaceSurface.setCustomEnabled(false);
              props.onChangeTarget('main');
            }
          }}
          target={props.editor.editingTarget}
          toneShift={surface.toneShift}
        />
        <WorkspaceSurfaceGrid
          appearance={{
            workspaceSurfaceAssignments: surface.assignments,
            workspaceSurfacePalette: surface.palette
          }}
          isPainting={props.painting.isPainting}
          onPaintStart={(event, regionId) => {
            event.preventDefault();
            props.paintRegion(regionId);
            props.painting.setIsPainting(true);
          }}
          paintRegion={props.paintRegion}
          target={props.editor.editingTarget}
        />
      </div>
      <WorkspaceSurfaceSideRail editor={props.editor} />
      <div className="xl:col-span-2">
        <WorkspaceSurfaceModes editor={props.editor} />
      </div>
      <WorkspaceSurfacePaletteEditorHost editor={props.editor} />
    </div>
  );
}

function WorkspaceSurfaceSideRail(props: {
  editor: ReturnType<typeof useWorkspaceSurfaceEditor>;
}) {
  return (
    <div className="space-y-4 xl:pt-0">
      <WorkspaceSurfacePreferences
        onOptionsChange={(options) => {
          props.editor.setGeneratedMode('automatic');
          props.editor.setAutoOptions(options);
          applyAutoModeToWorkspace(props.editor, { nextAutoOptions: options, trackHistory: true });
        }}
        options={props.editor.autoOptions}
      />
      <WorkspaceSurfaceAutomaticPanel
        activeMode={props.editor.generatedMode}
        autoSeedColor={props.editor.autoSeedColor}
        onApplyAutomaticPalette={() => {
          props.editor.setGeneratedMode('automatic');
          applyAutoModeToWorkspace(props.editor, { trackHistory: true });
        }}
        onAutoSeedColorChange={(color) => {
          props.editor.setGeneratedMode('automatic');
          props.editor.setAutoSeedColor(color);
          applyAutoModeToWorkspace(props.editor, { nextAutoSeedColor: color, trackHistory: true });
        }}
        options={props.editor.autoOptions}
        resolvedBaseColorMode={props.editor.mode}
      />
      <WorkspaceSurfaceFreePalette editor={props.editor} />
    </div>
  );
}

function WorkspaceSurfaceModes(props: {
  editor: ReturnType<typeof useWorkspaceSurfaceEditor>;
}) {
  const currentPalette = props.editor.surface.palette.slice(0, 5);
  const currentPaletteSignature = currentPalette.map((color) => color.toLowerCase()).join('|');
  const isFavorited = props.editor.favorites.some((palette) => palette.map((color) => color.toLowerCase()).join('|') === currentPaletteSignature);

  return (
    <WorkspaceSurfaceColorModePanel
      activeMode={props.editor.generatedMode}
      autoOptions={props.editor.autoOptions}
      autoSeedColor={props.editor.autoSeedColor}
      currentPalette={currentPalette}
      favorites={props.editor.favorites}
      history={props.editor.randomHistory}
      isFavorited={isFavorited}
      onAddFavorite={() => addCurrentWorkspaceSurfaceFavorite(props.editor)}
      onApplyAutomaticPalette={() => {
        props.editor.setGeneratedMode('automatic');
        applyAutoModeToWorkspace(props.editor, { trackHistory: true });
      }}
      onApplyFavorite={(palette) => applyGeneratedPaletteToWorkspace(props.editor, palette, { markManual: true })}
      onApplyHistory={(palette) => applyGeneratedPaletteToWorkspace(props.editor, palette, { markManual: true })}
      onApplyRandomPalette={(palette) => {
        props.editor.setGeneratedMode('random');
        applyGeneratedPaletteToWorkspace(props.editor, palette);
      }}
      onAutoOptionsChange={(options) => {
        props.editor.setGeneratedMode('automatic');
        props.editor.setAutoOptions(options);
        applyAutoModeToWorkspace(props.editor, { nextAutoOptions: options, trackHistory: true });
      }}
      onAutoSeedColorChange={(color) => {
        props.editor.setGeneratedMode('automatic');
        props.editor.setAutoSeedColor(color);
        applyAutoModeToWorkspace(props.editor, { nextAutoSeedColor: color, trackHistory: true });
      }}
      onRemoveFavorite={(palette) => removeWorkspaceSurfaceFavoriteEntry(props.editor, palette)}
      onRefreshRandomPalettes={() => props.editor.setRandomPalettes(
        createRandomWorkspaceSurfacePalettes(props.editor.autoOptions, 8, [], props.editor.mode)
      )}
      randomPalettes={props.editor.randomPalettes}
      resolvedBaseColorMode={props.editor.mode}
    />
  );
}

function WorkspaceSurfacePaletteEditorHost(props: { editor: ReturnType<typeof useWorkspaceSurfaceEditor> }) {
  const activeEditorState = props.editor.editorState;
  if (!activeEditorState) {
    return null;
  }
  const activeEditorColor =
    props.editor.surface.palette[activeEditorState.index] ??
    props.editor.surface.palette[0] ??
    '#ffffff';

  return (
    <WorkspaceSurfacePaletteEditor
      activeColor={activeEditorColor}
      bounds={activeEditorState.bounds}
      index={activeEditorState.index}
      onClose={() => props.editor.setEditorState(null)}
      onCommit={(index, nextColor) => {
        props.editor.setGeneratedMode('manual');
        props.editor.surface.setPalette(
          props.editor.surface.palette.map((color, paletteIndex) => (
            paletteIndex === index ? nextColor : color
          ))
        );
      }}
      position={{ x: activeEditorState.x, y: activeEditorState.y }}
    />
  );
}
