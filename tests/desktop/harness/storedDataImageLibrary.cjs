/* Builds an older library holding every kind of inline image the upgrade has to handle. Runs in Electron main. */
const { Buffer } = require('node:buffer');
const process = require('node:process');
const { setImmediate } = require('node:timers');

const TINY = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=';
const AT = '2026-08-01T00:00:00.000Z';
const TRASHED = '2026-08-02T00:00:00.000Z';

const load = path => require(`${process.cwd()}/dist/${path}`);

// A complete PNG padded with a text chunk, so each image is distinct and has a chosen size.
function dataUrl(label, bytes) {
  const png = Buffer.from(TINY, 'base64');
  const chunk = Buffer.alloc(bytes + 12, label);
  chunk.writeUInt32BE(bytes, 0);
  chunk.write('tEXt', 4);
  return `data:image/png;base64,${Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)]).toString('base64')}`;
}

function add(driver, id, content, extra = {}) {
  load('lib/core/database/nodeMutations.js').upsertNodeSnapshot(driver, { nodeId: id, kind: 'topic', title: id,
    content, parentNodeId: null, isTitleManual: true, reveal: null, anchorLink: null, position: 0,
    createdAt: AT, updatedAt: AT, ...extra });
}

function addMaterial(driver, id, body, anchors) {
  add(driver, id, '');
  load('lib/core/database/nodeBodyMutation.js').writeNodeBody({ driver, nodeId: id, title: id, content: body,
    updatedAt: AT });
  for (const [kind, text] of anchors) {
    const from = body.indexOf(text);
    add(driver, `${id}:${kind}:${text}`, text, { parentNodeId: id, kind: kind === 'cloze' ? 'item' : 'topic',
      reveal: kind === 'cloze' ? text : null,
      anchorLink: { id: `${id}:${text}`, kind, locator: { from, to: from + text.length, originalText: text } } });
  }
}

// The statements the released schema upgrade ran when it split a long body; it did not protect images.
function upgradeSplit({ sqlite }, id, text) {
  const plan = load('lib/core/database/nodeBodyPartitionMigrationPlan.js');
  const node = sqlite.prepare(plan.PARTITION_SOURCE_SQL).all(id)[0];
  const anchors = sqlite.prepare(plan.PARTITION_ANCHORS_SQL).all(id);
  const result = plan.planNodeBodyMigrationPartitions({ node, text, anchors, existing: [], now: AT,
    searchInvalidations: false });
  for (const statement of result.statements) sqlite.prepare(statement.sql).run(...statement.params);
}

function addReviewHistory({ sqlite }, clozeId) {
  sqlite.prepare(`INSERT OR REPLACE INTO node_review (node_id, due, last_review_at, state, stability, difficulty, reps)
    VALUES (?, '2027-01-01T00:00:00.000Z', ?, 2, 12, 5, 4)`).run(clozeId, AT);
  sqlite.prepare(`INSERT INTO review_log (id, op_id, host_name, node_id, grade, scheduler_version, reviewed_at)
    VALUES ('t900-review', 't900-review', 'fixture', ?, 3, 'fixture', ?)`).run(clozeId, AT);
}

function seed(connection) {
  const { driver, sqlite } = connection;
  const cut = dataUrl('b', 900_000);
  const book = `opening mark\n\n![Opening](${dataUrl('a', 300_000)})\n\nmiddle mark\n\n![Cut](${cut})\n\nclosing mark`;
  addMaterial(driver, 't900-book', book, [['highlight', 'opening mark'], ['cloze', 'middle mark'],
    ['highlight', 'closing mark']]);
  upgradeSplit(connection, 't900-book', book);
  const parts = load('lib/core/database/partitionedNodeBody.js').readBodyPartIds(driver, 't900-book');
  addMaterial(driver, 't900-syntax', `before quote\n\n![Inline](${dataUrl('c', 64)})\n\n![Reference][ref]\n\n`
    + `<img alt="Tag" src="${dataUrl('e', 64)}">\n\nafter quote\n\n[ref]: ${dataUrl('d', 64)}\n`,
  [['highlight', 'before quote'], ['cloze', 'after quote']]);
  addMaterial(driver, 't900-trashed', `kept words\n\n![Trashed](${dataUrl('f', 64)})`, [['highlight', 'kept words']]);
  load('lib/core/database/nodeMutations.js').softDeleteNodes(driver,
    { nodeIds: ['t900-trashed', 't900-trashed:highlight:kept words'], deletedAt: TRASHED });
  load('lib/core/database/nodeReadingSyncState.js').saveNodeReadingStateWithSync(driver, { nodeId: 't900-book',
    hostName: 'fixture', updatedAt: AT, reading: { intervalDurationMs: 1, intervalGrowthFactor: 2, lastHandledAt: AT,
      nextAt: '2026-09-01T00:00:00.000Z', priority: 3, readingPosition: 0, repetitionCount: 4, state: 'active' } });
  addReviewHistory(connection, 't900-syntax:cloze:after quote');
  return { parts: parts.length, cutSurvivedSplit: sqlite.prepare('SELECT COUNT(*) AS n FROM nodes WHERE instr(content, ?) > 0')
    .get(cut).n };
}

async function prepareOlderLibrary() {
  const connections = load('electron/database/connection.js');
  const version = load('electron/database/storedDataImageMigrationVersion.js');
  await new Promise(resolve => setImmediate(resolve));
  return connections.runWithDatabaseConnectionOwner(() => {
    const connection = connections.openDatabaseConnection();
    if (!connection.dbPath.includes('foliole-playwright') && !connection.dbPath.includes('.tmp')) {
      throw new Error('Fixture must use isolated library');
    }
    const facts = seed(connection);
    connection.sqlite.pragma(`user_version = ${version.storedDataImageMigrationTarget() - 1}`);
    return facts;
  });
}

function collectFacts(sqlite) {
  const nodes = sqlite.prepare(`SELECT id, parent_id, content, anchor_link, deleted_at, updated_at,
    current_version_id FROM nodes WHERE id LIKE 't900-%' OR parent_id LIKE 't900-%' ORDER BY id`).all();
  return { nodes,
    inline: sqlite.prepare("SELECT id FROM nodes WHERE content LIKE '%data:image/%;base64,%'").all(),
    reading: sqlite.prepare("SELECT repetition_count, next_at FROM node_reading WHERE node_id = 't900-book'").get(),
    review: sqlite.prepare("SELECT due, reps, stability FROM node_review WHERE node_id = 't900-syntax:cloze:after quote'")
      .all(),
    log: sqlite.prepare("SELECT id, grade, reviewed_at FROM review_log WHERE id = 't900-review'").all() };
}

/** Everything the upgrade must keep, read back from the running library. */
async function readLibraryFacts() {
  const connections = load('electron/database/connection.js');
  await new Promise(resolve => setImmediate(resolve));
  return connections.runWithDatabaseConnectionOwner(() => collectFacts(connections.openDatabaseConnection().sqlite));
}

module.exports = { collectFacts, prepareOlderLibrary, readLibraryFacts, seed };
