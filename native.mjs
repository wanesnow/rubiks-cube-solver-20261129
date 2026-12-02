import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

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
      metadata[index] = allocate(Math.ceil(symmetry.denseSize / 4));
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
    tables.exactPhaseOne.packedDistances = new Uint8Array(memory.buffer, metadata[16], Math.ceil(symmetry.denseSize / 4));
  }
  if (typeof native.build_full_maps === 'function') {
    const limit = 11;
    const packed = brotliDecompressSync(readFileSync(new URL('./corners.br', import.meta.url)));
    if (packed.length !== 2768 + 2768 * 547) throw new Error('Unexpected full-corner table');
    const mappingAddress = allocate(40320 * 4);
    const twistAddress = allocate(2187 * 16 * 2);
    const mapAddress = allocate(128);
    const determinantAddress = allocate(16);
    const symbolAddress = allocate(2768);
    const dataAddress = allocate(packed.length - 2768);
    new Uint8Array(memory.buffer, mapAddress, 128).set(symmetry.transforms.flatMap(transform => transform.corners));
    new Uint8Array(memory.buffer, determinantAddress, 16).set(symmetry.transforms.map(transform => transform.determinant === 1 ? 1 : 0));
    new Uint8Array(memory.buffer, symbolAddress, 2768).set(packed.subarray(0, 2768));
    new Uint8Array(memory.buffer, dataAddress, packed.length - 2768).set(packed.subarray(2768));
    if (native.build_full_maps(mappingAddress, twistAddress, mapAddress, determinantAddress, symbolAddress) !== 2768) throw new Error('Unexpected corner symmetry classes');
    native.configure_full(mappingAddress, twistAddress, dataAddress, limit);
    tables.fullCorner = { maximumBound: limit, byteLength: packed.length + 40320 * 4 + 2187 * 16 * 2,
      get: (corner, twist) => native.mod_root(corner, twist) };
    tables.exactPhaseOne.packedDistances = new Uint8Array(memory.buffer, metadata[16], Math.ceil(symmetry.denseSize / 4));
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
  solve.verifySteps = () => native.verify_exact_steps();
  solve.verifyIndexMetadata = () => native.verify_index_metadata();
  solve.exactIndex = (twist, flip, slice) => native.packed_index_value(twist, flip, slice);
  solve.exactBound = cube => native.exact_distance_bound(...coordinatesOf(cube));
  solve.exactChild = (cube, parent) => native.exact_distance_child(...coordinatesOf(cube), parent);
  solve.verifyExact = reference => {
    const referenceAddress = allocate(reference.length);
    new Uint8Array(memory.buffer, referenceAddress, reference.length).set(reference);
    const count = native.verify_exact_residues(referenceAddress, symmetry.denseSize);
    tables.exactPhaseOne.packedDistances = new Uint8Array(memory.buffer, metadata[16], Math.ceil(symmetry.denseSize / 4));
    solve.verifyShort = () => native.verify_exact_short(referenceAddress, symmetry.denseSize);
    return count;
  };
  solve.earlyCorner = enabled => native.set_early_corner(enabled);
  if (typeof native.set_anytime === 'function') solve.anytime = enabled => native.set_anytime(enabled);
  solve.stats = () => ({ nodes: native.stats_nodes(), exactSortedStates: native.exact_sorted_states(), memoryBytes: memory.buffer.byteLength, tableBytes: address - native.__heap_base.value, lazyNineStates: native.lazy_nine_states(), lazyTenStates: native.lazy_ten_states(), ...(typeof native.full_checks === 'function' ? { fullChecks: native.full_checks(), fullRejections: native.full_rejections() } : {}) });
  solve.bound = cube => native.phase_one_bound(...coordinatesOf(cube));
  solve.boundTwo = (corner, edge, middle) => native.phase_two_bound(corner, edge, middle);
  return solve;
}
