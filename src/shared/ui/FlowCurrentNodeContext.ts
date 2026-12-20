import { createContext } from 'react';

/** The node Flow is showing now, or null outside Flow. */
export const FlowCurrentNodeContext = createContext<string | null>(null);
