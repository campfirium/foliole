/** Startup dialogs appear before the app's own language setting can be read, so they follow the system language. */
export const STARTUP_RECOVERY_COPY = {
  en: {
    backUpHere: 'Back Up to This Computer',
    backupFolder: (folder: string) => `Backup folder: ${folder}`,
    backupFolderExplanation: 'Your library must be backed up before it’s upgraded, but Foliole can’t use the backup folder. Connect its drive and try again, or back up to this computer this time.',
    backupFolderTitle: 'Backup folder unavailable',
    chooseBackup: 'Restore',
    damagedExplanation: 'The library file is damaged. Foliole hasn’t deleted anything.',
    damagedKept: 'The damaged file will be kept when you restore a backup.',
    damagedTitle: 'Your library can’t be opened',
    latestBackup: (date: string) => `Latest backup: ${date}`,
    libraryFile: (file: string) => `Library file: ${file}`,
    libraryUnchanged: 'Your library hasn’t been changed.',
    quit: 'Quit',
    restore: 'Restore from Backup…',
    restoreFailedExplanation: 'Your library file hasn’t been changed. Choose another backup.',
    restoreFailedTitle: 'This backup can’t be restored',
    showInFileExplorer: 'Show in File Explorer',
    showInFinder: 'Show in Finder',
    tryAgain: 'Try Again'
  },
  'zh-Hans': {
    backUpHere: '这次备份到本机',
    backupFolder: (folder: string) => `备份文件夹：${folder}`,
    backupFolderExplanation: '升级资料库前需要先备份，但 Foliole 无法使用备份文件夹。请连接它所在的磁盘后重试，或这次先备份到本机。',
    backupFolderTitle: '备份文件夹不可用',
    chooseBackup: '恢复',
    damagedExplanation: '资料库文件已损坏。Foliole 没有删除任何内容。',
    damagedKept: '从备份恢复时，损坏的文件会另外保留。',
    damagedTitle: '无法打开资料库',
    latestBackup: (date: string) => `最近的备份：${date}`,
    libraryFile: (file: string) => `资料库文件：${file}`,
    libraryUnchanged: '资料库没有改动。',
    quit: '退出',
    restore: '从备份恢复…',
    restoreFailedExplanation: '资料库文件没有改动。请选择其他备份。',
    restoreFailedTitle: '无法从这个备份恢复',
    showInFileExplorer: '在文件资源管理器中显示',
    showInFinder: '在访达中显示',
    tryAgain: '重试'
  }
} as const;
