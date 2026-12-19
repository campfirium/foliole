import {
  shownFolderListFields,
  type FolderListField,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { folderListFieldKind } from '../../features/nodes/model/folderListFields';

const IMAGE_COLUMN_PX = 72;
const EDIT_ADD_COLUMN_PX = 86;

/** Table columns are simply the fields in `lines`, in order—image is equal to every other field. */
export function resolveFolderListColumns(look: FolderListViewLook): FolderListField[] {
  return shownFolderListFields(look);
}

export const isNumberColumn = (field: FolderListField) => field !== 'image' && folderListFieldKind(field) === 'number';

export function defaultFolderListColumnWidth(field: FolderListField): { grow: number; min: number } {
  if (field === 'image') return { grow: 0, min: IMAGE_COLUMN_PX };
  if (field === 'title') return { grow: 3, min: 220 };
  if (field === 'opening') return { grow: 3, min: 220 };
  if (field === 'author') return { grow: 1, min: 112 };
  return { grow: 0, min: { date: 118, enum: 128, number: 82, text: 128 }[folderListFieldKind(field)] };
}

/** Every row is its own grid, so columns line up because all rows share these widths. */
export function resolveFolderListTableGrid(
  fields: readonly FolderListField[],
  isEditing: boolean,
  customWidths: Partial<Record<FolderListField, number>> = {}
) {
  const specs = fields.map((field) => {
    const remembered = customWidths[field];
    const defaults = defaultFolderListColumnWidth(field);
    if (typeof remembered === 'number') {
      const width = isEditing ? Math.max(remembered, 108) : remembered;
      return { fixed: true, grow: 0, min: width };
    }
    const min = isEditing ? Math.max(defaults.min, 108) : defaults.min;
    return { fixed: false, grow: defaults.grow, min };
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
