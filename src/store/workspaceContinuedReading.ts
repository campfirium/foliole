import { createReadingWithState } from '../../lib/core/review/sequentialReading';

/** The topic a reader continues into: active, and due no later than now. */
export function buildContinuedReading(args: {
  node: Parameters<typeof createReadingWithState>[0]['node'];
  defaultPriority: Parameters<typeof createReadingWithState>[0]['defaultPriority'];
  now: string;
}) {
  const nextAt = args.node.reading && args.node.reading.nextAt < args.now ? args.node.reading.nextAt : args.now;
  return { ...createReadingWithState({ ...args, state: 'active' }), nextAt };
}
