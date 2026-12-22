import { app, dialog, type BrowserWindow, type MessageBoxOptions } from 'electron';

import { isExplicitSimplifiedChineseLanguageTag } from '../lib/core/localization/systemLanguage.js';

import { focusWindow } from './runtimeMainSupport.js';
import type { ConfirmUnsavedContentClose } from './unsavedContentCloseGuard.js';

export type UnsavedContentAction = 'close' | 'quit' | 'restart';

const DISCARD_BUTTON = 0;
const RETURN_BUTTON = 1;

const ZH_HANS_VERBS = { close: '关闭', quit: '退出', restart: '重启' } as const;
const ENGLISH_VERBS = {
  close: { button: 'Close', sentence: 'close' },
  quit: { button: 'Quit', sentence: 'quit' },
  restart: { button: 'Restart', sentence: 'restart' }
} as const;

function resolveText(action: UnsavedContentAction, locale: string) {
  if (isExplicitSimplifiedChineseLanguageTag(locale)) {
    const verb = ZH_HANS_VERBS[action];
    return {
      detail: `Foliole 正在继续保存，存好后会自动${verb}。现在${verb}会丢失这些修改。`,
      discard: `不保存并${verb}`,
      message: '还有修改没保存',
      stay: '返回 Foliole'
    };
  }
  const verb = ENGLISH_VERBS[action];
  return {
    detail: `Foliole is still saving them and will ${verb.sentence} when it’s done. If you ${verb.sentence} now, those changes will be lost.`,
    discard: `${verb.button} Without Saving`,
    message: 'Some changes aren’t saved',
    stay: 'Return to Foliole'
  };
}

export function resolveUnsavedContentDialogOptions(action: UnsavedContentAction, locale: string): MessageBoxOptions {
  const text = resolveText(action, locale);
  return {
    buttons: [text.discard, text.stay],
    cancelId: RETURN_BUTTON,
    defaultId: RETURN_BUTTON,
    detail: text.detail,
    message: text.message,
    noLink: true,
    type: 'warning'
  };
}

export function createUnsavedContentConfirmation(action: UnsavedContentAction): ConfirmUnsavedContentClose {
  return async (window: BrowserWindow, stored: AbortSignal) => {
    if (!window.isVisible()) window.show();
    focusWindow(window);
    const { response } = await dialog.showMessageBox(window, {
      ...resolveUnsavedContentDialogOptions(action, app.getLocale()),
      signal: stored
    });
    return response === DISCARD_BUTTON ? 'discard' : 'keep-open';
  };
}
