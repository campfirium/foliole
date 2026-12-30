import type { ReactNode } from 'react';

import { useStructureViewOpen } from './structureViewStore';

export function HiddenInStructureView({ children }: { children: ReactNode }) {
  return useStructureViewOpen() ? null : children;
}
