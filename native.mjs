import { readFileSync } from 'node:fs';
import { makeCornerGoalTables } from './cornergoal.mjs';

export function createNativeSolver(tables, symmetry, turns, coordinatesOf, permutationIndex, binary) {
  const module = new WebAssembly.Module(readFileSync(binary));
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error('Unexpected WebAssembly imports');
  const native = new WebAssembly.Instance(module).exports;
  const memory = native.memory;
  let address = native.__heap_base.value;
  const allocate = length => {
    const start = (address + 7) & ~7;
    address = start + length;
    if (address > memory.buffer.byteLength) memory.grow(Math.ceil((address - memory.buffer.byteLength) / 65536));
    return start;
  };
  const metadataAddress = allocate(108);
  const cubeAddress = allocate(40);
  const incumbentAddress = allocate(40);
  const metadata = new Uint32Array(27);
  const arrays = [
    tables.twistMoves, tables.flipMoves, tables.sliceMoves, tables.cornerMoves, tables.cornerTwoMoves,
    tables.edgeMoves, tables.middleMoves, tables.twistSlice, tables.flipSlice, tables.twistFlip,
    tables.cornerMiddle, tables.edgeMiddle, tables.cornerEdge, tables.edgeCorner,
    tables.permutationCombination, tables.cornerMinimum, tables.exactPhaseOne.packedDistances,
    symmetry.classOf, symmetry.flipMap, symmetry.sliceMap, symmetry.flipCorrection,
    symmetry.choiceOffsets, symmetry.choiceValues, Uint8Array.from(turns.flatMap(turn => [...turn])),
    null, tables.inversePermutation, tables.inverseCombination,
  ];
  for (let index = 0; index < arrays.length; index++) {
    if (index === 24) continue;
    const array = arrays[index];
    if (array === undefined && index === 16) {
      metadata[index] = allocate(Math.ceil(symmetry.denseSize / 2));
      continue;
    }
    metadata[index] = allocate(array.byteLength);
    new Uint8Array(memory.buffer, metadata[index], array.byteLength).set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  }
  metadata[24] = tables.exactPhaseOne.maximumDepth;
  new Uint32Array(memory.buffer, metadataAddress, 27).set(metadata);
  native.configure(metadataAddress);
  if (!tables.exactPhaseOne.packedDistances) {
    const representativeAddress = allocate(symmetry.representatives.byteLength);
    new Uint16Array(memory.buffer, representativeAddress, symmetry.representatives.length).set(symmetry.representatives);
    const capacity = tables.exactPhaseOne.maximumDepth <= 8 ? 1 << 20 : 1 << 24;
    const queueAddress = allocate(capacity * 4);
    const count = native.build_exact(representativeAddress, symmetry.denseSize, queueAddress, capacity);
    if (count === 0) throw new Error('Dense neighborhood queue exceeded');
    tables.exactPhaseOne.count = count;
    tables.exactPhaseOne.histogram = Uint32Array.from(new Uint32Array(memory.buffer, native.exact_histogram_ptr(), tables.exactPhaseOne.maximumDepth + 1));
    tables.exactPhaseOne.packedDistances = new Uint8Array(memory.buffer, metadata[16], Math.ceil(symmetry.denseSize / 2));
  }
  if (typeof native.configure_six === 'function') {
    const goal = makeCornerGoalTables(turns);
    const goalMetadataAddress = allocate(32);
    const goalMetadata = new Uint32Array(8);
    const goalArrays = [goal.positionMoves, goal.orientationDeltas, goal.orientationAdd, goal.cornerRanks, goal.packedPositions, goal.packedTwists];
    for (let index = 0; index < goalArrays.length; index++) {
      const array = goalArrays[index];
      goalMetadata[index] = allocate(array.byteLength);
      new Uint8Array(memory.buffer, goalMetadata[index], array.byteLength).set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    }
    const goalSize = 14696640;
    goalMetadata[6] = allocate(goalSize);
    const goalQueueAddress = allocate(1500000 * 4);
    goalMetadata[7] = allocate(512 * 2187);
    new Uint32Array(memory.buffer, goalMetadataAddress, 8).set(goalMetadata);
    native.configure_six(goalMetadataAddress, 1);
    native.build_six_triple_orientations();
    const exactCount = native.build_six_corners(goalQueueAddress);
    if (exactCount !== 5652668) throw new Error('Unexpected corner-goal neighborhood');
    goal.exactCount = exactCount;
    goal.maximumBound = 8;
    goal.histogram = Uint32Array.from(new Uint32Array(memory.buffer, native.six_histogram_ptr(), 9));
    goal.distances = new Uint8Array(memory.buffer, goalMetadata[6], goalSize);
    goal.get = (corner, twist) => native.six_corner_bound(corner, twist);
    tables.cornerGoal = goal;
    tables.exactPhaseOne.packedDistances = new Uint8Array(memory.buffer, metadata[16], Math.ceil(symmetry.denseSize / 2));
  }
  const solve = (cube, unusedTables, budget = 3000000, incumbent = null, options = {}) => {
    new Uint8Array(memory.buffer, cubeAddress, 40).set(cube);
    if (incumbent !== null) new Uint8Array(memory.buffer, incumbentAddress, incumbent.length).set(incumbent);
    const [twist, flip, slice] = coordinatesOf(cube);
    const length = native.solve_cube(cubeAddress, twist, flip, slice, permutationIndex(cube, 0, 8), budget,
      incumbentAddress, incumbent === null ? -1 : incumbent.length, options.refinementMinimumDepth ?? 0,
      options.phaseOneLimit ?? 12, options.endpointBudget ?? 12000, options.phaseTwoLimit ?? 12,
      options.balanced === false ? 0 : 1);
    if (length < 0) throw new Error('No two-phase solution');
    return Array.from(new Uint8Array(memory.buffer, native.solution_ptr(), length));
  };
  solve.stats = () => ({ nodes: native.stats_nodes(), memoryBytes: memory.buffer.byteLength, tableBytes: address - native.__heap_base.value, lazyNineStates: native.lazy_nine_states(), lazyTenStates: native.lazy_ten_states(), ...(typeof native.six_checks === 'function' ? { sixChecks: native.six_checks(), sixRejections: native.six_rejections() } : {}) });
  solve.bound = cube => native.phase_one_bound(...coordinatesOf(cube));
  solve.boundTwo = (corner, edge, middle) => native.phase_two_bound(corner, edge, middle);
  return solve;
}
