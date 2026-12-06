import type {
  RuntimeExternalSearchBrowseEntry,
  RuntimeExternalSearchFolder,
  RuntimeExternalSearchPreview
} from '../shared/platform/externalSearchRuntimeRepository';

import { getDemoTopicsForLocale, type DemoTopic } from './demoContent';
import { renderDemoTopicMarkdown } from './demoWorkspaceSnapshot';

export const DEMO_SAMPLE_FOLDER_ID = 'demo-external-sample';

const SAMPLE_TIMESTAMP_MS = Date.parse('2026-06-01T00:00:00.000Z');

const FOLDER_NAME_BY_LOCALE: Record<string, string> = {
  de: 'Beispielordner',
  en: 'Sample folder',
  es: 'Carpeta de ejemplo',
  fr: 'Dossier d’exemple',
  hi: 'नमूना फ़ोल्डर',
  it: 'Cartella di esempio',
  ja: 'サンプルフォルダー',
  ko: '예시 폴더',
  pl: 'Przykładowy folder',
  pt: 'Pasta de exemplo',
  ru: 'Пример папки',
  'zh-hans': '示例文件夹',
  'zh-hant': '範例資料夾'
};

/** A built-in read-only folder holding the existing guides as files. It is never part of the workspace archive. */
export function createDemoSampleFolder(locale: string): RuntimeExternalSearchFolder {
  const timestamp = new Date(SAMPLE_TIMESTAMP_MS).toISOString();
  return {
    attachmentMode: 'document_relative_first_then_fixed_root',
    attachmentRootPath: null,
    createdAt: timestamp,
    documentCount: getDemoTopicsForLocale(locale).length,
    excludedDirs: [],
    folderPath: FOLDER_NAME_BY_LOCALE[locale] ?? FOLDER_NAME_BY_LOCALE.en!,
    id: DEMO_SAMPLE_FOLDER_ID,
    indexedAt: timestamp,
    isSample: true,
    lastError: null,
    status: 'ready',
    updatedAt: timestamp
  };
}

export function listDemoSampleEntries(locale: string): RuntimeExternalSearchBrowseEntry[] {
  return getDemoTopicsForLocale(locale).map((topic, index) => ({
    ...describeSampleFile(locale, topic, index),
    openingText: topic.summary,
    title: topic.title
  }));
}

export function loadDemoSamplePreview(locale: string, absolutePath: string): RuntimeExternalSearchPreview | null {
  const topics = getDemoTopicsForLocale(locale);
  const index = topics.findIndex((topic) => createSampleLocator(topic) === absolutePath);
  const topic = topics[index];
  return topic ? { ...describeSampleFile(locale, topic, index), content: renderDemoTopicMarkdown(topic) } : null;
}

function describeSampleFile(locale: string, topic: DemoTopic, index: number) {
  const fileName = `${topic.title.replace(/[\\/:*?"<>|]/g, ' ').trim()}.md`;
  return {
    absolutePath: createSampleLocator(topic),
    editable: false,
    extension: 'md' as const,
    fileName,
    fileSize: new TextEncoder().encode(renderDemoTopicMarkdown(topic)).length,
    folderId: DEMO_SAMPLE_FOLDER_ID,
    folderPath: createDemoSampleFolder(locale).folderPath,
    importedNodeId: null,
    isPresent: true,
    lastOpenedAt: null,
    // Newer first matches the guide order under the default sort.
    modifiedAt: new Date(SAMPLE_TIMESTAMP_MS - index * 60_000).toISOString(),
    relativePath: fileName,
    sourceKind: 'external_document' as const
  };
}

function createSampleLocator(topic: DemoTopic) {
  return `demo-external://${DEMO_SAMPLE_FOLDER_ID}/${topic.id}.md`;
}
