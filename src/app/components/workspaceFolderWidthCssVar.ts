import { useEffect } from 'react';

export function useWorkspaceFolderWidthCssVar(width: number) {
  useEffect(() => {
    const { style } = document.documentElement;
    const previous = style.getPropertyValue('--workspace-folder-column-width');
    style.setProperty('--workspace-folder-column-width', `${width}px`);
    // A surface mounted over another one (Feed over the library) hands the width back when it leaves.
    return () => {
      if (previous) style.setProperty('--workspace-folder-column-width', previous);
    };
  }, [width]);
}
