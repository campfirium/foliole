/**
 * The search condition of the Feed list, global search and phone search. Every term must appear in the title or body
 * (case-insensitive substring, as always). Terms of three or more characters also go through the trigram index, which
 * only narrows the candidates: the substring check stays as the final filter, so results never depend on the tokenizer.
 * Terms of one or two characters have no trigram, so they use the substring check alone, newest posts first.
 */
export function feedSearchCondition(needles: readonly string[], alias = 'i') {
  const params: string[] = [];
  const clauses = needles.map((needle) => {
    params.push(needle, needle);
    return `(instr(lower(${alias}.title), ?) > 0 OR instr(lower(${alias}.content), ?) > 0)`;
  });
  const indexed = needles.filter((needle) => [...needle].length >= 3);
  if (indexed.length > 0) {
    clauses.push(`${alias}.id IN (SELECT m.item_id FROM feed.feed_search f
      JOIN feed.feed_search_map m ON m.row_id = f.rowid WHERE f.feed_search MATCH ?)`);
    params.push(indexed.map((needle) => `"${needle.replaceAll('"', '""')}"`).join(' AND '));
  }
  return { params, sql: clauses.join(' AND ') };
}
