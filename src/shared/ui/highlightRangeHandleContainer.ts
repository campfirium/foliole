import { createContext } from 'react';

/** Where range handles mount; set it when the text sits inside a modal that blocks the rest of the page. */
export const HighlightRangeHandleContainerContext = createContext<HTMLElement | null>(null);
