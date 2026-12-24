import { markdownLanguage } from '@codemirror/lang-markdown';
import type { MarkdownParser } from '@lezer/markdown';

import { markdownCompatibilityExtensions } from './markdownCompatibilityExtension.js';
import { markdownMathExtension } from './markdownMathExtension.js';
import { markdownNodeLinkExtension } from './markdownNodeLinkExtension.js';
import { folioleMarkdownExtensions } from './markdownOblikeExtension.js';

export const folioleMarkdownLanguageExtensions = [
  ...markdownCompatibilityExtensions,
  markdownMathExtension,
  markdownNodeLinkExtension,
  ...folioleMarkdownExtensions
];

export const folioleMarkdownParser = (markdownLanguage.parser as MarkdownParser).configure(folioleMarkdownLanguageExtensions);
