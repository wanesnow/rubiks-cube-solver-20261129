export function buildNeighborhood(firstMoves, secondMoves, thirdMoves, secondCount, thirdCount, moveCount, maximumDepth = 6, options = {}) {
  const capacity = 1 << (options.capacityExponent ?? (maximumDepth <= 6 ? 21 : 24));
  const canonical = options.canonical ?? (key => key);
  const mask = capacity - 1;
  const keys = new Uint32Array(capacity);
  const depths = new Uint8Array(capacity);
  const queue = new Uint32Array(capacity);
  function slotOf(key) {
    let slot = Math.imul(key ^ (key >>> 16), 0x9e3779b1) & mask;
    while (keys[slot] !== 0 && keys[slot] !== key + 1) slot = (slot + 1) & mask;
    return slot;
  }
  keys[slotOf(0)] = 1;
  let head = 0;
  let tail = 1;
  const histogram = new Uint32Array(maximumDepth + 1);
  histogram[0] = 1;
  while (head < tail) {
    const key = queue[head++];
    const nextDepth = depths[slotOf(key)] + 1;
    if (nextDepth > maximumDepth) continue;
    const third = key % thirdCount;
    const pair = Math.floor(key / thirdCount);
    const second = pair % secondCount;
    const first = Math.floor(pair / secondCount);
    const firstOffset = first * moveCount;
    const secondOffset = second * moveCount;
    const thirdOffset = third * moveCount;
    for (let move = 0; move < moveCount; move++) {
      const next = canonical((firstMoves[firstOffset + move] * secondCount + secondMoves[secondOffset + move]) * thirdCount + thirdMoves[thirdOffset + move]);
      const slot = slotOf(next);
      if (keys[slot] !== 0) continue;
      if (tail >= capacity - capacity / 16) throw new Error('Neighborhood capacity exceeded');
      keys[slot] = next + 1;
      depths[slot] = nextDepth;
      queue[tail++] = next;
      histogram[nextDepth]++;
    }
  }
  return {
    maximumDepth,
    count: tail,
    histogram,
    byteLength: keys.byteLength + depths.byteLength,
    get(key) {
      const slot = slotOf(canonical(key));
      return keys[slot] === 0 ? maximumDepth + 1 : depths[slot];
    },
  };
}

export function buildDenseNeighborhood(firstMoves, secondMoves, thirdMoves, symmetry, maximumDepth = 8) {
  const distances = new Uint8Array(Math.ceil(symmetry.denseSize / 2)).fill(255);
  const queue = new Uint32Array(maximumDepth <= 8 ? 1 << 20 : 1 << 24);
  const histogram = new Uint32Array(maximumDepth + 1);
  const canonical = symmetry.denseCoordinates;
  const representatives = symmetry.representatives;
  distances[0] = 240;
  histogram[0] = 1;
  let head = 0;
  let tail = 1;
  let count = 1;
  while (head < tail) {
    const index = queue[head++];
    const nextDepth = ((distances[index >>> 1] >>> ((index & 1) * 4)) & 15) + 1;
    const slice = index % 495;
    const pair = Math.floor(index / 495);
    const flipOffset = (pair % 2048) * 18;
    const twistOffset = representatives[Math.floor(pair / 2048)] * 18;
    const sliceOffset = slice * 18;
    for (let move = 0; move < 18; move++) {
      const next = canonical(firstMoves[twistOffset + move], secondMoves[flipOffset + move], thirdMoves[sliceOffset + move]);
      const address = next >>> 1;
      const shift = (next & 1) * 4;
      if (((distances[address] >>> shift) & 15) !== 15) continue;
      distances[address] = (distances[address] & ~(15 << shift)) | (nextDepth << shift);
      histogram[nextDepth]++;
      count++;
      if (nextDepth < maximumDepth) {
        if (tail === queue.length) throw new Error('Dense neighborhood queue exceeded');
        queue[tail++] = next;
      }
    }
  }
  return {
    maximumDepth,
    count,
    histogram,
    byteLength: distances.byteLength,
    packedDistances: distances,
    getCoordinates(twist, flip, slice) {
      const index = canonical(twist, flip, slice);
      const depth = (distances[index >>> 1] >>> ((index & 1) * 4)) & 15;
      return depth === 15 ? maximumDepth + 1 : depth;
    },
    get(key) {
      const slice = key % 495;
      const pair = Math.floor(key / 495);
      const index = canonical(Math.floor(pair / 2048), pair % 2048, slice);
      const depth = (distances[index >>> 1] >>> ((index & 1) * 4)) & 15;
      return depth === 15 ? maximumDepth + 1 : depth;
    },
  };
}
