/** Packaged builds serve their own renderer; only isolated acceptance runs may still open a debugging port. */
export function ignoreDeveloperEnvironmentWhenPackaged(isPackaged: boolean, env: NodeJS.ProcessEnv = process.env) {
  if (!isPackaged) return;
  delete env.ELECTRON_RENDERER_URL;
  if (!env.FOLIOLE_ELECTRON_TEST_STATE_ROOT) delete env.FOLIOLE_REMOTE_DEBUGGING_PORT;
}
