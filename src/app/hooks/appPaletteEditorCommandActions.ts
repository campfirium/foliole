export interface PaletteEditorCommandRunnerArgs {
  cleanFormatting: () => void;
  configureCleanFormatting: () => void;
  addSelectionNote: () => void;
  createSelectionCloze: () => void;
  createSelectionHighlight: () => void;
  enterPriorityMode: () => void;
  sendToEdge: () => Promise<boolean>;
  exportCurrentArticle: () => Promise<boolean>;
  findInTopic: () => void;
  toggleComparisonView: () => void;
  toggleStructureView: () => void;
  reviewSourceUpdate: () => void;
  publishToFoliole: () => Promise<boolean>;
  publishToDiscourse: () => Promise<boolean>;
  publishToWordPress: () => Promise<boolean>;
  repairTable: () => boolean;
}

export function createPaletteEditorCommandActions(args: PaletteEditorCommandRunnerArgs) {
  return {
    cleanFormatting: args.cleanFormatting,
    configureCleanFormatting: args.configureCleanFormatting,
    addSelectionNote: args.addSelectionNote,
    createSelectionCloze: args.createSelectionCloze,
    createSelectionHighlight: args.createSelectionHighlight,
    enterPriorityMode: args.enterPriorityMode,
    sendToEdge: () => void args.sendToEdge(),
    exportCurrentArticle: () => void args.exportCurrentArticle(),
    findInTopic: args.findInTopic,
    toggleComparisonView: args.toggleComparisonView,
    toggleStructureView: args.toggleStructureView,
    reviewSourceUpdate: args.reviewSourceUpdate,
    publishToFoliole: () => void args.publishToFoliole(),
    publishToDiscourse: () => void args.publishToDiscourse(),
    publishToWordPress: () => void args.publishToWordPress(),
    repairTable: args.repairTable
  };
}
