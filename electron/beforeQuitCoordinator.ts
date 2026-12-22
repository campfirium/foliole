interface BeforeQuitEvent {
  preventDefault: () => void;
}

interface BeforeQuitCoordinatorOptions {
  /** Runs before anything is stopped; resolving false leaves the app running as it was. */
  confirm?: () => Promise<boolean>;
  onCancelled?: () => void;
  prepare?: () => void;
  flush: () => Promise<void>;
  onPrepareError?: (error: unknown) => void;
  onFlushError: (error: unknown) => void;
  quit: () => void;
  scheduleQuit?: (quit: () => void) => void;
}

type QuitPhase = 'idle' | 'confirming' | 'flushing' | 'ready';

export function createBeforeQuitCoordinator(options: BeforeQuitCoordinatorOptions) {
  let phase: QuitPhase = 'idle';
  const scheduleQuit = options.scheduleQuit ?? setImmediate;

  const stop = () => {
    phase = 'flushing';
    if (options.prepare) {
      try {
        options.prepare();
      } catch (error) {
        options.onPrepareError?.(error);
      }
    }
    void options.flush()
      .catch(options.onFlushError)
      .finally(() => {
        phase = 'ready';
        scheduleQuit(options.quit);
      });
  };

  return (event: BeforeQuitEvent) => {
    if (phase === 'ready') return;

    event.preventDefault();
    if (phase !== 'idle') return;
    if (!options.confirm) return stop();

    phase = 'confirming';
    void options.confirm().then((confirmed) => {
      if (confirmed) return stop();
      phase = 'idle';
      options.onCancelled?.();
    });
  };
}
