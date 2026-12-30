import { createLucideIcon } from 'lucide-react';

/** A chapter line with two sections under it, drawn on the Lucide grid. */
export const StructureViewIcon = createLucideIcon('StructureView', [
  ['path', { d: 'M3 3h18', key: 'chapter' }],
  ['rect', { x: '3', y: '7', width: '18', height: '5', rx: '1', key: 'first' }],
  ['rect', { x: '3', y: '16', width: '18', height: '5', rx: '1', key: 'second' }]
]);
