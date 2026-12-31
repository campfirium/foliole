import type { TranslationKey } from '../translations';

export const ZH_HANS_COMPANION_CAPTURE_TRANSLATIONS: Partial<Record<TranslationKey, string>> = {
  'companion.capture.import.readingModeDescription': '选择章节进入 Flow 的方式。',
  'companion.capture.title': '捕获',
  'companion.capture.text': '捕获文本',
  'companion.capture.placeholder': '输入一个新主题',
  'companion.capture.paste': '从剪贴板粘贴',
  'companion.capture.error.clipboardEmpty': '剪贴板中没有文本。',
  'companion.capture.error.clipboardFailed': '无法读取剪贴板。请允许访问剪贴板后重试。',
  'companion.capture.upload': '上传文件',
  'companion.capture.error.zipNoMarkdown': '压缩包里没有带内容的 Markdown 文件。',
  'companion.capture.error.zipUnreadable': '无法读取压缩包，文件可能已损坏或设有密码。',
  'companion.capture.error.unsupportedFormat': '暂不支持这个文件的格式。支持导入 Markdown、HTML、TXT、EPUB 和 PDF 文件，以及包含 Markdown 或 HTML 文件的 ZIP 压缩包。',
  'companion.capture.import.imagesUnavailable': '正文已导入。部分本地图片无法从所选文件中导入。',
  'companion.capture.import.conversionIncomplete': '文件已导入。部分格式或嵌入内容无法转换。',
  'companion.capture.close': '关闭',
  'companion.capture.refresh': '刷新',
  'companion.capture.refreshing': '刷新中...',
  'companion.capture.error.refreshFailed': '主题已保存，列表刷新失败。请重试刷新。',
  'companion.capture.save': '保存',
  'companion.capture.saving': '保存中...',
  'companion.capture.error.inboxUnavailable': '请先同步这台设备，再保存新主题。',
  'companion.capture.error.targetUnavailable': '这个位置已不可用。请关闭捕获窗口并选择其他位置。',
  'companion.capture.error.saveFailed': '无法保存这个主题。请重试。'
};
