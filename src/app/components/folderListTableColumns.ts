import {
  shownFolderListFields,
  type FolderListField,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { folderListFieldKind } from '../../features/nodes/model/folderListFields';

const EDIT_ADD_COLUMN_PX = 54;

/** Table columns are simply the fields in `lines`, in order—image is equal to every other field. */
export function resolveFolderListColumns(look: FolderListViewLook): FolderListField[] {
  return shownFolderListFields(look);
}

export const isNumberColumn = (field: FolderListField) => field !== 'image' && folderListFieldKind(field) === 'number';

export function defaultFolderListColumnWidth(field: FolderListField, isEditing = false): { grow: number; min: number } {
  if (isEditing) {
    if (field === 'title') return { grow: 1.5, min: 104 };
    if (field === 'opening') return { grow: 1.5, min: 112 };
    if (field === 'location') return { grow: 0.95, min: 112 };
    if (field === 'author' || field === 'virtuals' || field === 'dives') return { grow: 0.78, min: 80 };
    if (field === 'excerpts' || field === 'image') return { grow: 0.65, min: 82 };
    if (field === 'items' || field === 'priority') return { grow: 0.75, min: 94 };
    if (field === 'state' || field === 'reads') return { grow: 0.8, min: 100 };
    return { grow: 0.85, min: 106 };
  }
  if (field === 'image') return { grow: 0, min: 56 };
  if (field === 'title') return { grow: 2.5, min: 150 };
  if (field === 'opening') return { grow: 2.2, min: 160 };
  if (field === 'author' || field === 'virtuals' || field === 'dives') return { grow: 0.85, min: 72 };
  if (field === 'location') return { grow: 0.9, min: 84 };
  if (field === 'excerpts') return { grow: 0, min: 52 };
  if (field === 'items' || field === 'reads') return { grow: 0, min: 62 };
  if (field === 'state') return { grow: 0, min: 64 };
  if (field === 'priority') return { grow: 0, min: 54 };
  return { grow: 0, min: { date: 104, enum: 72, number: 58, text: 84 }[folderListFieldKind(field)] };
}

/** Every row is its own grid; proportional defaults fill the viewport with zero horizontal scrollbar. */
export function resolveFolderListTableGrid(
  fields: readonly FolderListField[],
  isEditing: boolean,
  customWidths: Partial<Record<FolderListField, number>> = {}
) {
  const specs = fields.map((field) => {
    const remembered = customWidths[field];
    const defaults = defaultFolderListColumnWidth(field, isEditing);
    if (typeof remembered === 'number') {
      const width = isEditing ? Math.max(remembered, defaults.min) : remembered;
      return { fixed: true, grow: 0, min: width };
    }
    return { fixed: false, grow: defaults.grow, min: defaults.min };
  });
  const canGrow = specs.some((spec) => !spec.fixed && spec.grow > 0);
  const trackList = specs.map(({ fixed, grow, min }) => (
    fixed || (canGrow && !grow) ? `${min}px` : `minmax(${min}px, ${grow || 1}fr)`
  ));
  if (isEditing) trackList.push(`${EDIT_ADD_COLUMN_PX}px`);
  return {
    gridTemplateColumns: trackList.join(' '),
    minWidth: specs.reduce((sum, spec) => sum + spec.min, 0) + (isEditing ? EDIT_ADD_COLUMN_PX : 0)
  };
}
