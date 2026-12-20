import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';

/** The editor still reads the committed text and clears the composition during this time. */
const COMPOSITION_SETTLE_MS = 60;

/** Runs `settle` once text from an input method is final, so its marked text is never redrawn while it is being written. */
export function whenCompositionSettles(needsSettling: (update: ViewUpdate) => boolean, settle: (view: EditorView) => void) {
  return ViewPlugin.fromClass(class {
    private composing = false;
    private pending = false;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private editContext: EventTarget | null = null;

    constructor(private readonly view: EditorView) {
      this.followEditContext();
    }

    update(update: ViewUpdate) {
      this.followEditContext();
      if (!update.docChanged || !needsSettling(update)) return;
      this.pending = true;
      if (!this.composing) this.schedule();
    }

    readonly begin = () => {
      this.composing = true;
      clearTimeout(this.timer);
    };

    readonly finish = () => {
      this.composing = false;
      this.schedule();
    };

    /** Leaving the text may close the editor before the timer runs. */
    readonly run = () => {
      clearTimeout(this.timer);
      if (!this.pending || this.composing || this.view.composing) return;
      this.pending = false;
      settle(this.view);
    };

    private schedule() {
      clearTimeout(this.timer);
      this.timer = setTimeout(this.run, COMPOSITION_SETTLE_MS);
    }

    destroy() {
      clearTimeout(this.timer);
      this.listen('removeEventListener');
    }

    /** Compositions are reported here instead of on the content element where supported, and only while the text is editable. */
    private followEditContext() {
      const { editContext = null } = this.view.contentDOM as HTMLElement & { editContext?: EventTarget | null };
      if (editContext === this.editContext) return;
      this.listen('removeEventListener');
      this.editContext = editContext;
      this.composing = false;
      this.listen('addEventListener');
    }

    private listen(method: 'addEventListener' | 'removeEventListener') {
      this.editContext?.[method]('compositionstart', this.begin);
      this.editContext?.[method]('compositionend', this.finish);
    }
  }, {
    eventObservers: {
      // Updates are not allowed while the editor reports the event itself.
      blur() { queueMicrotask(this.run); },
      compositionend() { this.finish(); },
      compositionstart() { this.begin(); }
    }
  });
}
