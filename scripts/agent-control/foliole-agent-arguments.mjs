export function buildAgentCliBody(command, flags) {
  if (command === 'health' || command === 'capabilities') return { body: null, ok: true };
  if (command === 'guide/search') return requireFields(flags, ['query']);
  if (command === 'materials/create') return buildMaterialCreateBody(flags);
  if (command === 'materials/create-text-excerpt') return requireFields(flags, ['source_id', 'expected_updated_at', 'from', 'to']);
  if (command === 'materials/list-children') return requireFields(flags, [], ['parent_id', 'limit', 'offset']);
  if (command === 'materials/list-trash') return requireFields(flags, [], ['query', 'limit', 'offset']);
  if (command === 'materials/move') return requireFields(flags, ['id', 'parent_id', 'expected_updated_at']);
  if (command === 'materials/read') return buildMaterialReadBody(flags);
  if (command === 'materials/search') return requireFields(flags, ['query'], ['limit', 'offset']);
  if (command === 'materials/reorder') return buildMaterialReorderBody(flags);
  if (command === 'materials/restore') return requireFields(flags, ['id', 'expected_updated_at']);
  if (command === 'materials/update') return buildUpdateBody(flags);
  if (command === 'materials/delete-soft') return requireFields(flags, ['id'], ['expected_updated_at']);
  if (command === 'virtual-folders/list') return requireFields(flags, [], ['limit']);
  if (command === 'virtual-folders/read') return requireFields(flags, ['id'], ['limit']);
  if (command === 'virtual-folders/create') return requireFields(flags, ['title']);
  if (command === 'virtual-folders/delete-soft' || command === 'virtual-folders/restore') {
    return requireFields(flags, ['id', 'expected_updated_at']);
  }
  if (command === 'virtual-folders/reorder') return buildVirtualFolderReorderBody(flags);
  if (command === 'virtual-folders/update') return buildVirtualFolderUpdateBody(flags);
  if (command === 'web-capture/inspect') {
    return requireFields(flags, ['url'], [
      'content_selector', 'title_selector', 'remove_selector', 'links_selector', 'find', 'selector', 'show', 'page_source', 'offset', 'limit'
    ]);
  }
  if (command === 'web-capture/refetch-post') return buildRefetchPostBody(flags);
  if (command === 'web-capture/rules-delete') return requireFields(flags, ['scope']);
  if (command === 'web-capture/rules-list') return requireFields(flags, []);
  if (command === 'web-capture/rules-save') return buildRulesSaveBody(flags);
  return requireFields(flags, ['folder_id', 'material_ids']);
}

function buildMaterialReadBody(flags) {
  const mode = flags.content_mode;
  if (mode !== undefined && mode !== 'preview' && mode !== 'full') {
    return { error: 'invalid_content_mode', ok: false, statusCode: 2 };
  }
  if (flags.include_learning !== undefined && !['true', 'false'].includes(flags.include_learning)) {
    return { error: 'invalid_include_learning', ok: false, statusCode: 2 };
  }
  if (flags.include_relations !== undefined && !['true', 'false'].includes(flags.include_relations)) {
    return { error: 'invalid_include_relations', ok: false, statusCode: 2 };
  }
  return requireFields(flags, ['id'], ['content_mode', 'include_learning', 'include_relations']);
}

function buildMaterialCreateBody(flags) {
  const required = flags.kind === 'item' ? ['kind', 'content', 'reveal'] : ['kind', 'title'];
  const optional = flags.kind === 'item' ? ['parent_id'] : ['content', 'parent_id'];
  const result = requireFields(flags, required, [...optional, 'request_id']);
  if (!result.ok) return result;
  const body = { parent_id: null, ...result.body };
  for (const field of ['reading_schedule', 'review_schedule']) {
    if (!Object.hasOwn(flags, field)) continue;
    try {
      body[field] = JSON.parse(flags[field]);
    } catch {
      return { error: `invalid_${field}`, ok: false, statusCode: 2 };
    }
  }
  return { body, ok: true };
}

function buildMaterialReorderBody(flags) {
  const result = requireFields(flags, ['material_ids'], ['parent_id']);
  return result.ok ? { body: { parent_id: null, ...result.body }, ok: true } : result;
}

function buildVirtualFolderUpdateBody(flags) {
  return requireFields(flags, ['id', 'expected_updated_at', 'title']);
}

function buildVirtualFolderReorderBody(flags) {
  const base = requireFields(flags, ['folder_id']);
  if (!base.ok) return base;
  if (flags.material_ids) return { body: { ...base.body, material_ids: normalizeFieldValue('material_ids', flags.material_ids) }, ok: true };
  return { error: 'missing_material_ids', ok: false, statusCode: 2 };
}

function buildRefetchPostBody(flags) {
  if (!flags.id && !flags.url) return { error: 'missing_id_or_url', ok: false, statusCode: 2 };
  if (flags.id && flags.url) return { error: 'conflicting_options', ok: false, statusCode: 2 };
  return requireFields(flags, [], ['id', 'url']);
}

function buildRulesSaveBody(flags) {
  if (!flags.links_selector) return requireFields(flags, ['scope', 'content_selector'], ['title_selector', 'remove_selector']);
  if (['scope', 'content_selector', 'title_selector', 'remove_selector'].some((field) => flags[field])) {
    return { error: 'conflicting_options', ok: false, statusCode: 2 };
  }
  return requireFields(flags, ['url', 'links_selector'], ['id']);
}

function requireFields(flags, required, optional = []) {
  const body = {};
  for (const field of required) {
    if (!flags[field]) return { error: `missing_${field}`, ok: false, statusCode: 2 };
    body[field] = normalizeFieldValue(field, flags[field]);
  }
  for (const field of optional) {
    if (flags[field]) body[field] = normalizeFieldValue(field, flags[field]);
  }
  return { body, ok: true };
}

function buildUpdateBody(flags) {
  const base = requireFields(flags, ['id', 'expected_updated_at']);
  if (!base.ok) return base;
  const patch = {};
  if (flags.title) patch.title = flags.title;
  if (flags.reveal) patch.reveal = flags.reveal;
  if (Object.hasOwn(flags, 'content')) patch.content = flags.content;
  if (Object.hasOwn(flags, 'priority')) {
    if (flags.priority !== 'inherit' && !/^[0-9]$/u.test(flags.priority)) {
      return { error: 'invalid_priority', ok: false, statusCode: 2 };
    }
    patch.priority = flags.priority === 'inherit' ? null : Number(flags.priority);
  }
  if (Object.keys(patch).length === 0) return { error: 'missing_patch', ok: false, statusCode: 2 };
  return { body: { ...base.body, ...patch }, ok: true };
}

function normalizeFieldValue(field, value) {
  if (field === 'include_learning' || field === 'include_relations') return value === 'true';
  if (field === 'limit') return Number(value);
  if (['offset', 'from', 'to'].includes(field)) return /^\d+$/u.test(value) ? Number(value) : null;
  if (field === 'material_ids') return value.split(',').map((item) => item.trim()).filter(Boolean);
  if (field === 'parent_id' && value === 'root') return null;
  return value;
}
