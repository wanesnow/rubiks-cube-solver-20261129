import { readFileSync } from 'node:fs';

export function makeNativePairBuilder(binary, fallback, options = {}) {
  const module = new WebAssembly.Module(readFileSync(binary));
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error('Unexpected pair-builder imports');
  const native = new WebAssembly.Instance(module).exports;
  const memory = native.memory;
  const base = native.__heap_base.value;
  const profile = [];
  const builder = (firstMoves, secondMoves, firstCount, secondCount, moveCount) => {
    if (firstCount < 3000 && options.allPairs !== true) return fallback(firstMoves, secondMoves, firstCount, secondCount, moveCount);
    if (!(firstMoves instanceof Uint16Array) || !(secondMoves instanceof Uint8Array || secondMoves instanceof Uint16Array)) throw new Error('Unexpected pair move storage');
    if (firstMoves.length !== firstCount * moveCount || secondMoves.length !== secondCount * moveCount) throw new Error('Unexpected pair dimensions');
    const count = firstCount * secondCount;
    const firstAddress = (base + 7) & ~7;
    const secondAddress = (firstAddress + firstMoves.byteLength + 7) & ~7;
    const distanceAddress = (secondAddress + secondMoves.byteLength + 7) & ~7;
    const queueAddress = (distanceAddress + count + 7) & ~7;
    const required = queueAddress + count * 4;
    if (required > memory.buffer.byteLength) memory.grow(Math.ceil((required - memory.buffer.byteLength) / 65536));
    new Uint8Array(memory.buffer, firstAddress, firstMoves.byteLength).set(new Uint8Array(firstMoves.buffer, firstMoves.byteOffset, firstMoves.byteLength));
    new Uint8Array(memory.buffer, secondAddress, secondMoves.byteLength).set(new Uint8Array(secondMoves.buffer, secondMoves.byteOffset, secondMoves.byteLength));
    const reached = native.build_pair(firstAddress, secondAddress, distanceAddress, queueAddress, firstCount, secondCount, moveCount, secondMoves.BYTES_PER_ELEMENT);
    profile.push({ firstCount, secondCount, moveCount, reached, bytes: count, memoryBytes: memory.buffer.byteLength });
    return new Uint8Array(memory.buffer, distanceAddress, count).slice();
  };
  builder.profile = () => profile.map(row => ({ ...row }));
  return builder;
}
