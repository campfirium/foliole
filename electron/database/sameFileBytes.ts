import { promises as fs } from 'node:fs';

const COMPARE_CHUNK_BYTES = 1024 * 1024;

/** Compares two files a chunk at a time, so neither is ever held whole. */
export async function sameFileBytes(left: string, right: string) {
  const [a, b] = await Promise.all([fs.open(left, 'r'), fs.open(right, 'r')]);
  try {
    const [statA, statB] = await Promise.all([a.stat(), b.stat()]);
    const sizeA = statA.size;
    if (sizeA !== statB.size) return false;
    const bufferA = Buffer.alloc(COMPARE_CHUNK_BYTES);
    const bufferB = Buffer.alloc(COMPARE_CHUNK_BYTES);
    for (let offset = 0; offset < sizeA; offset += COMPARE_CHUNK_BYTES) {
      const length = Math.min(COMPARE_CHUNK_BYTES, sizeA - offset);
      const [readA, readB] = await Promise.all([
        a.read(bufferA, 0, length, offset), b.read(bufferB, 0, length, offset)]);
      if (readA.bytesRead !== length || readB.bytesRead !== length ||
          !bufferA.subarray(0, length).equals(bufferB.subarray(0, length))) return false;
    }
    return true;
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
}
