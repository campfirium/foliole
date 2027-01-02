import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { listLocalFiles, readLocalFile, removeLocalFiles, saveLocalFile } from '../database/localFiles.js';
import { selectLocalFileToOpen } from '../externalDocumentFileOpen.js';

import { asNullableFiniteNumber } from './commandParserPrimitives.js';
import { asBoolean, asNullableString, asString, asStringArray } from './commandParsers.js';
import { trashExternalFolderFile } from './trashExternalFolderFile.js';

export async function handleLocalFileStorageCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.selectLocalFileToOpen) {
    return selectLocalFileToOpen();
  }
  if (command === NATIVE_COMMANDS.listLocalFiles) {
    return listLocalFiles();
  }
  if (command === NATIVE_COMMANDS.readLocalFile) {
    return readLocalFile(asString(args.path, 'path'));
  }
  if (command === NATIVE_COMMANDS.removeLocalFiles) {
    removeLocalFiles(args.paths === null ? null : asStringArray(args.paths, 'paths'));
    return null;
  }
  if (command === NATIVE_COMMANDS.trashExternalFolderFile) {
    return trashExternalFolderFile(asString(args.path, 'path'));
  }
  if (command === NATIVE_COMMANDS.saveLocalFile) {
    return saveLocalFile({
      content: asString(args.content, 'content'),
      expectedFileSize: asNullableFiniteNumber(args.expectedFileSize, 'expectedFileSize'),
      expectedModifiedAt: asNullableString(args.expectedModifiedAt, 'expectedModifiedAt'),
      force: asBoolean(args.force ?? false, 'force'),
      path: asString(args.path, 'path'),
      updateSearchIndex: asBoolean(args.updateSearchIndex ?? true, 'updateSearchIndex')
    });
  }
  return undefined;
}
