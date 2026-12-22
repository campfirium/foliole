export const liveMarkdownFrontmatterTheme = {
  '.cm-line.cm-line-h1.cm-line-frontmatter-title': {
    paddingTop: 0
  },
  '.cm-md-frontmatter-compact': {
    alignItems: 'center',
    display: 'flex',
    color: 'color-mix(in srgb, var(--role-text-secondary) 64%, transparent)',
    fontSize: '0.8rem',
    fontWeight: '420',
    gap: '0.58rem',
    justifyContent: 'flex-start',
    lineHeight: '1.5',
    margin: '0.22rem 0 0.78rem',
    minWidth: 0,
    width: '100%'
  },
  '.cm-md-frontmatter-header': {
    alignItems: 'center',
    display: 'flex',
    color: 'color-mix(in srgb, var(--role-text-secondary) 64%, transparent)',
    fontSize: '0.8rem',
    fontWeight: '420',
    gap: '0.58rem',
    justifyContent: 'flex-start',
    lineHeight: '1.5',
    marginBottom: '0.38rem',
    minWidth: 0,
    width: '100%'
  },
  '.cm-md-frontmatter-meta-line': {
    alignItems: 'center',
    display: 'flex',
    gap: '0.36rem',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  '.cm-md-frontmatter-meta-item': {
    color: 'inherit'
  },
  '.cm-md-frontmatter-meta-link': {
    color: 'inherit',
    cursor: 'pointer',
    textDecoration: 'none'
  },
  '.cm-md-frontmatter-meta-link:hover': {
    color: 'color-mix(in srgb, var(--role-text-secondary) 82%, var(--role-text))',
    textDecoration: 'underline',
    textDecorationColor: 'color-mix(in srgb, currentColor 42%, transparent)',
    textDecorationThickness: '1px',
    textUnderlineOffset: '0.18em'
  },
  '.cm-md-frontmatter-meta-link:focus-visible': {
    outline: 'none',
    textDecoration: 'underline',
    textDecorationColor: 'color-mix(in srgb, currentColor 54%, transparent)',
    textDecorationThickness: '1px',
    textUnderlineOffset: '0.18em'
  },
  '.cm-md-frontmatter-separator': {
    color: 'color-mix(in srgb, currentColor 52%, transparent)',
    fontWeight: '360'
  },
  '.cm-md-frontmatter-toggle': {
    background: 'transparent',
    border: 0,
    borderRadius: 0,
    color: 'inherit',
    cursor: 'pointer',
    flex: '0 0 auto',
    font: 'inherit',
    letterSpacing: '0.06em',
    lineHeight: '1.2',
    marginLeft: '0.05rem',
    padding: '0.08rem 0',
    textDecoration: 'none',
    textTransform: 'lowercase'
  },
  '.cm-md-frontmatter-toggle:hover': {
    color: 'color-mix(in srgb, var(--role-text-secondary) 82%, var(--role-text))'
  },
  '.cm-md-frontmatter-toggle:focus-visible': {
    outline: 'none',
    textDecoration: 'underline',
    textDecorationColor: 'color-mix(in srgb, currentColor 48%, transparent)',
    textDecorationThickness: '1px',
    textUnderlineOffset: '0.18em'
  },
  '.cm-md-frontmatter-yaml': {
    boxSizing: 'border-box',
    margin: '0.22rem 0 0.78rem',
    padding: 0,
    width: '100%'
  },
  '.cm-md-frontmatter-yaml-input': {
    backgroundColor: 'transparent',
    border: 0,
    borderBottom: '1px solid var(--role-content-line)',
    borderRadius: 0,
    borderTop: '1px solid var(--role-content-line)',
    boxSizing: 'border-box',
    color: 'color-mix(in srgb, var(--role-text-secondary) 84%, transparent)',
    display: 'block',
    fieldSizing: 'content',
    fontFamily: 'var(--content-panel-mono-font-family, var(--font-family-mono))',
    fontSize: '0.78rem',
    lineHeight: '1.62',
    maxHeight: '26rem',
    outline: 'none',
    overflowY: 'auto',
    padding: '0.52rem 0',
    resize: 'none',
    scrollbarColor: 'var(--role-content-scrollbar) transparent',
    scrollbarWidth: 'thin',
    transition: 'border-color 140ms ease, color 140ms ease',
    width: '100%'
  },
  '.cm-md-frontmatter-yaml-input:focus': {
    borderBottomColor: 'rgb(var(--role-ink-rgb) / 0.22)',
    borderTopColor: 'rgb(var(--role-ink-rgb) / 0.22)',
    color: 'color-mix(in srgb, var(--role-text-secondary) 86%, var(--role-text))'
  }
};
