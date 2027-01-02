import { createContext } from 'react';

/** Opens the External folders page in settings. */
export const ExternalFolderSettingsActionContext = createContext<(() => void) | undefined>(undefined);
