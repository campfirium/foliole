/**
 * Which machine this one process is currently playing. Kept free of imports so `vi.mock` factories can load it
 * without pulling in the modules they replace.
 */
export const desktopRuntime = { appRoot: '', hostName: 'edge-seed-host' };

/** The phone library the app's database owner stands for in the running test. */
export const phoneRuntime = { db: null as unknown, databasePath: '' };
