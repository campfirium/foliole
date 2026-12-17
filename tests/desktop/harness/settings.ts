import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test';

const BACKUPS_HEADING_NAME = /^(Backups|备份)$/;
const CATEGORY_NAMES = {
  Appearance: /^(Appearance|外观)$/,
  Backups: /^(Backups|备份)$/,
  ExternalFolder: /^(External folders|外部文件夹)$/,
  General: /^(General|通用)$/,
  Hotkeys: /^(Hotkeys|快捷键)$/,
  Import: /^(Watched folders|监听文件夹)$/,
  ReadwiseReader: /^Readwise Reader$/,
  Storage: /^(Storage|存储)$/,
  Sync: /^(Sync|同步|Sync \(LAN\)|同步（局域网）)$/,
  EditorMenu: /^(Editor menu|编辑器菜单)$/,
  Typography: /^(Typography|字体与排版)$/
} as const;
const SETTINGS_CATEGORIES_LABEL = /^(Settings categories|设置分类)$/;
const SETTINGS_BUTTON_NAME = /^(Settings|设置)$/;
const WORKSPACE_LABEL = /^(Foliole workspace|Foliole 工作区)$/;

async function waitForVisible(locator: Locator) {
  await locator.waitFor({ state: 'visible' });
}

export function getSettingsDialog(windowPage: Page): Locator {
  return windowPage.getByRole('dialog').filter({
    has: windowPage.getByLabel(SETTINGS_CATEGORIES_LABEL)
  });
}

export async function expectWorkspaceShell(windowPage: Page) {
  await waitForVisible(windowPage.getByLabel(WORKSPACE_LABEL));
}

export async function openSettingsDialog(windowPage: Page) {
  const settingsDialog = getSettingsDialog(windowPage);

  if (!(await settingsDialog.isVisible())) {
    await windowPage.getByLabel(SETTINGS_BUTTON_NAME).click();
  }

  await waitForVisible(settingsDialog);
  return settingsDialog;
}

export async function openSettingsCategory(windowPage: Page, categoryName: string) {
  const settingsDialog = await openSettingsDialog(windowPage);
  const category = CATEGORY_NAMES[categoryName as keyof typeof CATEGORY_NAMES] ?? categoryName;
  await settingsDialog.getByRole('button', {
    name: category
  }).click();
  await waitForVisible(settingsDialog.getByRole('heading', { level: 2, name: category }));
  return settingsDialog;
}

const AIDE_SETTINGS_DIALOG_NAME = /^(Aide settings|Aide 设置)$/;
const AIDE_MODEL_SETTINGS_NAME = /^(Aide model settings|Aide 模型设置)$/;

export function getAideSettingsDialog(windowPage: Page): Locator {
  return windowPage.getByRole('dialog', { name: AIDE_SETTINGS_DIALOG_NAME });
}

/** Opens General > Foliole Aide > Open; the Aide settings dialog stacks on top of the main settings dialog. */
export async function openAideSettingsDialog(windowPage: Page) {
  const aideDialog = getAideSettingsDialog(windowPage);
  if (await aideDialog.isVisible()) return aideDialog;
  const settingsDialog = await openSettingsCategory(windowPage, 'General');
  await settingsDialog.getByRole('region', { name: 'Foliole Aide' })
    .getByRole('button', { name: /^(Open|打开)$/ })
    .click();
  await waitForVisible(aideDialog);
  return aideDialog;
}

export async function openAideModelSettings(windowPage: Page) {
  const aideDialog = await openAideSettingsDialog(windowPage);
  const table = aideDialog.getByRole('table', { name: AIDE_MODEL_SETTINGS_NAME });
  await waitForVisible(table);
  return table;
}

export async function setActiveSidebarTierDockedWidths(page: Page, left: number, right: number) {
  const settings = await openSettingsCategory(page, 'Appearance');
  const current = settings.getByRole('region', { name: /^(Sidebar layout|侧栏布局)$/ }).locator('tr[aria-current="true"]');
  const leftLabel = /Left sidebar|左侧导航/;
  const rightLabel = /Right sidebar|右侧检查器/;
  for (const [name, width] of [[leftLabel, left], [rightLabel, right]] as const) {
    await current.getByRole('combobox', { name }).selectOption('dock');
    const field = current.getByRole('spinbutton', { name });
    await field.fill(String(width));
    await field.press('Enter');
  }
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
}

export async function resizeWorkspaceWindow(app: ElectronApplication, page: Page, size: { percent: number } | { width: number }) {
  const id = await (await app.browserWindow(page)).evaluate(window => window.id);
  return app.evaluate(({ BrowserWindow, screen }, { id, size }) => {
    const window = BrowserWindow.fromId(id)!;
    const { width } = screen.getDisplayMatching(window.getBounds()).workArea;
    window.setResizable(true);
    if (window.isMaximized()) window.unmaximize();
    window.setSize('width' in size ? size.width : Math.round(width * size.percent / 100), 850);
    const bounds = window.getBounds();
    return Math.round(100 * bounds.width / screen.getDisplayMatching(bounds).workArea.width);
  }, { id, size });
}

export async function connectAndCutoverReadwiseApi(
  windowPage: Page,
  settingsDialog: Locator,
  destination?: 'external' | 'inbox'
) {
  await settingsDialog.getByRole('radio', { name: /^(API mode|API 模式)$/ }).click();
  const setup = windowPage.getByRole('dialog', { name: /^(Set up API mode|设置 API 模式)$/ });
  await waitForVisible(setup);
  await setup.getByRole('button', { name: /^(Continue setup|继续设置)$/ }).click();
  if (destination) {
    const name = destination === 'inbox' ? /^(Inbox|收件箱)$/ : /^(External document library|外部文档库)$/;
    await settingsDialog.getByRole('combobox', {
      name: /^(Source articles without highlights destination|无高亮的来源文章导入位置)$/
    }).click();
    await windowPage.getByRole('menuitem', { name }).click();
  }
  await settingsDialog.getByRole('button', { name: /^(Connect Readwise|连接 Readwise)$/ }).click();
  await waitForVisible(settingsDialog.getByText(/^(Connected|已连接)$/));
  await settingsDialog.getByRole('button', { name: /^(Enable API mode…|启用 API 模式…)$/ }).click();
  const confirmation = windowPage.getByRole('dialog', { name: /^(Enable API mode|启用 API 模式)$/ });
  const completed = settingsDialog.getByRole('radio', {
    name: /^(Obsidian relay|Obsidian 中转)$/, disabled: true
  });
  await expect(confirmation.or(completed)).toBeVisible({ timeout: 90_000 });
  if (await confirmation.isVisible()) {
    await confirmation.getByRole('button', { name: /^(Enable and sync|启用并同步)$/ }).click();
  }
  await expect(completed).toBeVisible({ timeout: 90_000 });
}

export async function openBackupsSection(windowPage: Page) {
  const settingsDialog = await openSettingsCategory(windowPage, 'Backups');
  await waitForVisible(settingsDialog.getByRole('heading', { level: 2, name: BACKUPS_HEADING_NAME }));
  return settingsDialog;
}
