import {
  shownFolderListFields,
  type FolderListField,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { folderListFieldKind } from '../../features/nodes/model/folderListFields';

const IMAGE_COLUMN_PX = 72;
const EDIT_ADD_COLUMN_PX = 64;
const EDIT_MIN_COLUMN_PX = 76;

/** Table columns are simply the fields in `lines`, in order—image is equal to every other field. */
export function resolveFolderListColumns(look: FolderListViewLook): FolderListField[] {
  return shownFolderListFields(look);
}

export const isNumberColumn = (field: FolderListField) => field !== 'image' && folderListFieldKind(field) === 'number';

export function defaultFolderListColumnWidth(field: FolderListField): { grow: number; min: number } {
  if (field === 'image') return { grow: 0, min: IMAGE_COLUMN_PX };
  if (field === 'title') return { grow: 3, min: 168 };
  if (field === 'opening') return { grow: 5, min: 200 };
  if (field === 'author') return { grow: 1, min: 80 };
  if (field === 'state') return { grow: 0, min: 132 };
  return { grow: 0, min: { date: 100, enum: 96, number: 64, text: 100 }[folderListFieldKind(field)] };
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
      const width = isEditing ? Math.max(remembered, EDIT_MIN_COLUMN_PX) : remembered;
      return { fixed: true, grow: 0, min: width };
    }
    const baseMin = isEditing && field === 'title' ? 148 : defaults.min;
    const min = isEditing ? Math.max(baseMin, EDIT_MIN_COLUMN_PX) : baseMin;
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
