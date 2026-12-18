import {
  shownFolderListFields,
  type FolderListField,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { folderListFieldKind } from '../../features/nodes/model/folderListFields';
import { listFolderListFields } from '../../features/nodes/model/folderListViewEdits';

const IMAGE_COLUMN_PX = 72;
const EDITED_IMAGE_COLUMN_PX = 216;

/** The image keeps its column while editing, because that is where it is turned on and off. */
export function resolveFolderListColumns(look: FolderListViewLook, isEditing: boolean): FolderListField[] {
  return isEditing ? listFolderListFields(look.lines) : shownFolderListFields(look);
}

export const isNumberColumn = (field: FolderListField) => field !== 'image' && folderListFieldKind(field) === 'number';

function columnWidth(field: FolderListField, isEditing: boolean): { grow: number; min: number } {
  if (field === 'image') return { grow: 0, min: isEditing ? EDITED_IMAGE_COLUMN_PX : IMAGE_COLUMN_PX };
  if (field === 'title') return { grow: 3, min: 200 };
  if (field === 'opening') return { grow: 3, min: 220 };
  if (field === 'author') return { grow: 1, min: 96 };
  return { grow: 0, min: { date: 100, enum: 128, number: 76, text: 120 }[folderListFieldKind(field)] };
}

/** Every row is its own grid, so columns line up only because all rows use these same widths. */
export function resolveFolderListTableGrid(fields: readonly FolderListField[], isEditing: boolean) {
  const widths = fields.map((field) => columnWidth(field, isEditing));
  const canGrow = widths.some((width) => width.grow > 0);
  return {
    gridTemplateColumns: widths.map(({ grow, min }) => canGrow && !grow ? `${min}px` : `minmax(${min}px, ${grow || 1}fr)`).join(' '),
    minWidth: widths.reduce((sum, width) => sum + width.min, 0)
  };
}
