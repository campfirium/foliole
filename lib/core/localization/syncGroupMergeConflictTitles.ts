import type { RegisteredAppLocale } from './appLocaleRegistry.js';

/** The folder of a merging join and one index per reason content ended up in it. */
export interface SyncGroupMergeConflictTitles { root: string; kept: string; discarded: string; restored: string }

type Row = readonly [root: string, kept: string, discarded: string, restored: string];

const TITLES: Record<RegisteredAppLocale, Row> = {
  en: ['Merge Conflicts', 'Deleted in Sync Group', 'Deleted Locally', 'Trash Status Conflicts'],
  de: ['Zusammenführungskonflikte', 'In der Synchronisierungsgruppe gelöscht', 'Lokal gelöscht', 'Papierkorb-Konflikte'],
  es: ['Conflictos de combinación', 'Eliminado en el grupo de sincronización', 'Eliminado localmente',
    'Conflictos de estado de la papelera'],
  fr: ['Conflits de fusion', 'Supprimé dans le groupe de synchronisation', 'Supprimé localement',
    'Conflits d’état de la corbeille'],
  hi: ['मर्ज विरोध', 'सिंक समूह में हटाया गया', 'इस डिवाइस पर हटाया गया', 'ट्रैश स्थिति में अंतर'],
  it: ['Conflitti di unione', 'Eliminato nel gruppo di sincronizzazione', 'Eliminato localmente',
    'Conflitti di stato del cestino'],
  ja: ['統合の競合', '同期グループで削除済み', 'この端末で削除済み', 'ゴミ箱の状態の不一致'],
  ko: ['병합 충돌', '동기화 그룹에서 삭제됨', '이 기기에서 삭제됨', '휴지통 상태 불일치'],
  pl: ['Konflikty scalania', 'Usunięte w grupie synchronizacji', 'Usunięte lokalnie', 'Konflikty stanu kosza'],
  'pt-BR': ['Conflitos de mesclagem', 'Excluído no grupo de sincronização', 'Excluído localmente',
    'Conflitos de status da lixeira'],
  ru: ['Конфликты объединения', 'Удалено в группе синхронизации', 'Удалено на этом устройстве',
    'Конфликты состояния корзины'],
  'zh-Hans': ['合并冲突', '同步组已删除', '本机已删除', '回收站状态不一致'],
  'zh-Hant': ['合併衝突', '同步群組已刪除', '本機已刪除', '垃圾桶狀態不一致']
};

/** These folders sync as ordinary content, so their titles are fixed in the joining device's language. */
export function syncGroupMergeConflictTitles(locale: RegisteredAppLocale): SyncGroupMergeConflictTitles {
  const [root, kept, discarded, restored] = TITLES[locale];
  return { root, kept, discarded, restored };
}
