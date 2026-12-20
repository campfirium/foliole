import { renderedListPrefixKeymap } from './liveMarkdownAtomicRanges';
import { markdownFrontmatterDecorations } from './liveMarkdownFrontmatter';
import { markdownInteractionHandlers } from './liveMarkdownInteractions';
import { markdownLinePlugin } from './liveMarkdownLinePlugin';
import { editedMathRangeField } from './liveMarkdownMathEditState';
import { protectCollapsedMathDeletion } from './liveMarkdownMathProtection';
import { repeatedClozeVisualExtension } from './liveMarkdownRepeatedClozeVisual';
import { liveMarkdownTheme } from './liveMarkdownTheme';
import { markCaretKeymap } from './markCaretCommands';
import { pendingMarkEnd } from './markCaretPending';
import { markCaretTail } from './markCaretTail';
import { markCaretTap } from './markCaretTap';
import { markCaretInputHandler, markCaretTransactionFilter } from './markCaretTransactions';
import { markdownImagePreviewUpdates } from './markdownImagePreviewBindings';

export function createLiveMarkdownExtensions() {
  return [
    liveMarkdownTheme,
    markdownImagePreviewUpdates,
    editedMathRangeField,
    protectCollapsedMathDeletion,
    markdownFrontmatterDecorations,
    markdownLinePlugin,
    renderedListPrefixKeymap,
    markCaretKeymap,
    pendingMarkEnd,
    markCaretTransactionFilter,
    markCaretInputHandler,
    markCaretTail,
    markCaretTap,
    markdownInteractionHandlers,
    // Last, so its transaction filter settles the edit before the formula protection reads it.
    repeatedClozeVisualExtension
  ];
}
