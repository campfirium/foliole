export const liveMarkdownActiveLineTheme = {
  '.cm-activeLine': { backgroundColor: 'transparent' },
  // The caret line highlight covers the line of text, not the paragraph spacing below it. Diff colors stay whole.
  '.cm-line.cm-line-paragraph.cm-activeLine:not(.cm-diff-line)': { backgroundClip: 'content-box' },
  // The space between paragraphs is shorter than a line, so its highlight is drawn one line tall around it.
  '.cm-line.cm-line-paragraph-gap.cm-activeLine': { WebkitBackgroundClip: 'text', backgroundClip: 'text' },
  '.cm-line.cm-line-paragraph-gap.cm-activeLine::after': {
    backgroundColor: 'inherit',
    content: '""',
    height: 'calc(var(--content-panel-line-height, 1.75) * 1em)',
    insetInline: '0',
    pointerEvents: 'none',
    position: 'absolute',
    top: '50%',
    transform: 'translateY(-50%)'
  },
  '.markdown-editor-host[data-review-caret-line="true"] &.cm-focused .cm-activeLine': {
    backgroundColor: 'rgb(var(--role-ink-rgb) / 0.035)'
  }
};
