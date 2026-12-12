import { describe, expect, it } from 'vitest';

import { bodyPartNodeId } from '../database/bodyPartitionIdentity.js';
import { TEXT_BODY_MAX_BYTES, utf8ByteLength } from '../nodes/textBodyBudget.js';

import { planImportBodyParts } from './importBodyPartPlan.js';

describe('planImportBodyParts', () => {
  it('leaves a body inside the budget on its topic', () => {
    expect(planImportBodyParts({ id: 'n', title: 'T', content: 'short' })).toEqual([]);
  });

  it('numbers parts with stable identities and never splits an image reference', () => {
    const image = `![figure](${'a'.repeat(200)}.png)`;
    const filler = 'word '.repeat(TEXT_BODY_MAX_BYTES / 5 - 40);
    const content = `${filler}${image}${filler}`;
    const parts = planImportBodyParts({ id: 'node-1', title: 'Book', content });
    expect(parts.map(part => part.id)).toEqual(parts.map((_, index) => bodyPartNodeId('node-1', index)));
    expect(parts.map(part => part.title)).toEqual(parts.map((_, index) => `Book (${index + 1})`));
    expect(parts.map(part => part.content).join('')).toBe(content);
    expect(parts.every(part => utf8ByteLength(part.content) <= TEXT_BODY_MAX_BYTES)).toBe(true);
    expect(parts.filter(part => part.content.includes(image))).toHaveLength(1);
  });
});
