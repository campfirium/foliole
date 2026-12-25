import type { TranslationKey } from '../translations';

export const ZH_HANS_SETTINGS_CAPTURE_TRANSLATIONS: Partial<Record<TranslationKey, string>> = {
  'settings.category.intake.label': '导入',
  'settings.category.intake.description': '把资料带进 Foliole。',
  'settings.capture.sectionAria': '全局剪辑设置',
  'settings.capture.sectionTitle': '全局剪辑',
  'settings.capture.sectionDescription': '在其他应用里选中内容，按快捷键就能存到 Foliole 的收件箱。没有选中内容时，快捷键会打开输入框。可以输入文字后保存，也可以留空直接按回车，导入剪贴板里的内容。',
  'settings.capture.accessibility.title': '辅助功能权限',
  'settings.capture.accessibility.authorized': '已授权',
  'settings.capture.accessibility.unauthorized': '未授权',
  'settings.capture.accessibility.openSettings': '打开系统设置',
  'settings.capture.accessibility.openFailed': '无法打开系统设置。',
  'settings.capture.searchDescription': '查看全局剪辑的相关选项。',
  'settings.capture.searchTerms': '全局捕捉|全局捕获|全局摘录|剪贴板剪辑|划词剪辑',
  'settings.capture.permission.title': '选区访问',
  'settings.capture.permission.granted': '运行全局剪辑时，Foliole 可以复制当前选区。',
  'settings.capture.permission.denied': '请在“系统设置 → 隐私与安全性 → 辅助功能”中允许 Foliole。',
  'settings.capture.permission.checking': '正在检查选区访问权限…',
  'settings.capture.permission.unavailable': '暂时无法检查选区访问权限。',
  'settings.capture.permission.notRequired': '这台设备不需要额外的选区权限。',
  'settings.capture.permission.unsupported': '这台设备不支持全局剪辑。',
  'settings.capture.position.title': '完成提示位置',
  'settings.capture.position.description': '选择剪辑完成提示在这台 Mac 上的显示位置。',
  'settings.capture.position.topRight': '右上角',
  'settings.capture.position.bottomRight': '右下角'
};
