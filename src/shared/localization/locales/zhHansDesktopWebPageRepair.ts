import type { EN_DESKTOP_WEB_PAGE_REPAIR_TRANSLATIONS } from './enDesktopWebPageRepair';

export const ZH_HANS_DESKTOP_WEB_PAGE_REPAIR_TRANSLATIONS: Record<keyof typeof EN_DESKTOP_WEB_PAGE_REPAIR_TRANSLATIONS, string> = {
  'desktop.webPageRepair.action': '修复网页抓取…',
  'desktop.webPageRepair.prompt': '这个网页抓取有问题：',
  'desktop.webPageRepair.listPrompt': '这个网页的文章列表抓取有问题：',
  'desktop.webPageRepair.noModel': 'Aide 没有可用的模型，可以复制给其他 Agent 处理。',
  'desktop.webPageRepair.copyForAgent': '复制给其他 Agent',
  'desktop.webPageRepair.copied': '已复制，可粘贴给其他 Agent。',
  'desktop.webPageRepair.copyFailed': '没有复制成功。',
  'desktop.webPageRepair.agent.task': 'Foliole 抓取这个网页有问题。请对比抓取结果和原网页，找出缺少或多余的内容，并保存一条规则来纠正：',
  'desktop.webPageRepair.agent.listTask': 'Foliole 从这个网页找到的文章不对，或没有找到文章。请找出文章链接的位置，并保存一条规则：',
  'desktop.webPageRepair.agent.cli': '在 Foliole 打开时使用 foliole 命令行，把 SELECTOR 换成 CSS 选择器。',
  'desktop.webPageRepair.agent.inspect': '查看现在的抓取结果：',
  'desktop.webPageRepair.agent.try': '试用选择器，不会保存：',
  'desktop.webPageRepair.agent.save': '保存规则，再运行第 1 步确认：',
  'desktop.webPageRepair.agent.help': '更多用法：'
};
