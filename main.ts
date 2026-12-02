import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildNeighborhood, buildDenseNeighborhood } from './neighborhood.mjs';
import { makePhaseOneSymmetry } from './symmetry.mjs';
import { makeOrientationPairBuilder } from './pairbounds.mjs';
import { createNativeSolver } from './native.mjs';
import { makeNativePairBuilder } from './native-pairs.mjs';

const faceNames = 'URFDLB';
const normals = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const rows = [[0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0]];
const columns = [[1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
const cornerPositions = [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]];
const edgePositions = [[1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1], [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1], [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]];
const dot = (left, right) => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
const geometry = [];
for (let face = 0; face < 6; face++) {
  for (let row = -1; row <= 1; row++) {
    for (let column = -1; column <= 1; column++) {
      geometry.push({ normal: normals[face], position: normals[face].map((value, axis) => value + row * rows[face][axis] + column * columns[face][axis]) });
    }
  }
}
function sticker(position, normal) {
  return geometry.findIndex(value => value.position.every((coordinate, axis) => coordinate === position[axis]) && dot(value.normal, normal) === 1);
}
const cornerStickers = cornerPositions.map(position => {
  const axes = position[0] * position[1] * position[2] === 1 ? [1, 0, 2] : [1, 2, 0];
  return axes.map(axis => sticker(position, position.map((value, index) => index === axis ? value : 0)));
});
const edgeStickers = edgePositions.map(position => {
  const axes = position[1] !== 0 ? [1, position[0] !== 0 ? 0 : 2] : [2, 0];
  return axes.map(axis => sticker(position, position.map((value, index) => index === axis ? value : 0)));
});
const cornerColors = cornerStickers.map(indices => indices.map(index => Math.floor(index / 9)));
const edgeColors = edgeStickers.map(indices => indices.map(index => Math.floor(index / 9)));

export function decode(facelets) {
  const labels = typeof facelets === 'string' ? [...facelets.trim()].map(value => faceNames.indexOf(value)) : facelets;
  if (labels.length !== 54 || labels.some(value => value < 0 || value > 5)) throw new Error('Invalid facelet string');
  const cube = new Uint8Array(40);
  for (let position = 0; position < 8; position++) {
    const colors = cornerStickers[position].map(index => labels[index]);
    const orientation = colors.findIndex(color => color === 0 || color === 3);
    const piece = cornerColors.findIndex(candidate => candidate.every((color, index) => color === colors[(index + orientation) % 3]));
    if (piece < 0) throw new Error('Invalid corner');
    cube[position] = piece;
    cube[position + 8] = orientation;
  }
  for (let position = 0; position < 12; position++) {
    const colors = edgeStickers[position].map(index => labels[index]);
    let piece = edgeColors.findIndex(candidate => candidate[0] === colors[0] && candidate[1] === colors[1]);
    let orientation = 0;
    if (piece < 0) {
      orientation = 1;
      piece = edgeColors.findIndex(candidate => candidate[1] === colors[0] && candidate[0] === colors[1]);
    }
    if (piece < 0) throw new Error('Invalid edge');
    cube[position + 16] = piece;
    cube[position + 28] = orientation;
  }
  return cube;
}
export function multiply(cube, turn, target = new Uint8Array(40)) {
  for (let position = 0; position < 8; position++) {
    const source = turn[position];
    target[position] = cube[source];
    target[position + 8] = (cube[source + 8] + turn[position + 8]) % 3;
  }
  for (let position = 0; position < 12; position++) {
    const source = turn[position + 16];
    target[position + 16] = cube[source + 16];
    target[position + 28] = cube[source + 28] ^ turn[position + 28];
  }
  return target;
}
function rotate(vector, normal) {
  const parallel = dot(vector, normal);
  return [normal[0] * parallel - normal[1] * vector[2] + normal[2] * vector[1], normal[1] * parallel - normal[2] * vector[0] + normal[0] * vector[2], normal[2] * parallel - normal[0] * vector[1] + normal[1] * vector[0]];
}
export const identity = decode(Array.from({ length: 54 }, (_, index) => Math.floor(index / 9)));
export const turns = [];
for (let face = 0; face < 6; face++) {
  const facelets = new Uint8Array(54);
  for (let source = 0; source < 54; source++) {
    const value = geometry[source];
    const affected = dot(value.position, normals[face]) === 1;
    const position = affected ? rotate(value.position, normals[face]) : value.position;
    const normal = affected ? rotate(value.normal, normals[face]) : value.normal;
    const target = geometry.findIndex(candidate => candidate.position.every((coordinate, axis) => coordinate === position[axis]) && candidate.normal.every((coordinate, axis) => coordinate === normal[axis]));
    facelets[target] = Math.floor(source / 9);
  }
  const quarter = decode(facelets);
  const half = multiply(quarter, quarter);
  turns.push(quarter, half, multiply(half, quarter));
}

function labelsOf(cube) {
  const labels = new Uint8Array(54);
  for (let face = 0; face < 6; face++) labels[face * 9 + 4] = face;
  for (let position = 0; position < 8; position++) {
    for (let orientation = 0; orientation < 3; orientation++) labels[cornerStickers[position][(orientation + cube[position + 8]) % 3]] = cornerColors[cube[position]][orientation];
  }
  for (let position = 0; position < 12; position++) {
    for (let orientation = 0; orientation < 2; orientation++) labels[edgeStickers[position][orientation ^ cube[position + 28]]] = edgeColors[cube[position + 16]][orientation];
  }
  return labels;
}
const frames = Array.from({ length: 3 }, (_, frame) => {
  const transform = vector => vector.map((_, axis) => vector[(axis + frame) % 3]);
  const faces = normals.map(normal => normals.findIndex(candidate => dot(candidate, transform(normal)) === 1));
  const inverseFaces = faces.map((_, face) => faces.indexOf(face));
  const stickers = geometry.map(value => sticker(transform(value.position), transform(value.normal)));
  return { faces, inverseFaces, stickers };
});
export function changeFrame(cube, frame) {
  const labels = labelsOf(cube);
  const rotated = new Uint8Array(54);
  const { faces, stickers } = frames[frame];
  for (let index = 0; index < 54; index++) rotated[stickers[index]] = faces[labels[index]];
  return decode(rotated);
}
export function transformCube(cube, transform) {
  const labels = labelsOf(cube);
  const result = new Uint8Array(54);
  const faces = normals.map(normal => normals.findIndex(candidate => dot(candidate, transform(normal)) === 1));
  for (let index = 0; index < 54; index++) result[sticker(transform(geometry[index].position), transform(geometry[index].normal))] = faces[labels[index]];
  return decode(result);
}
export function inverse(cube) {
  const result = new Uint8Array(40);
  for (let position = 0; position < 8; position++) {
    const piece = cube[position];
    result[piece] = position;
    result[piece + 8] = (3 - cube[position + 8]) % 3;
  }
  for (let position = 0; position < 12; position++) {
    const piece = cube[position + 16];
    result[piece + 16] = position;
    result[piece + 28] = cube[position + 28];
  }
  return result;
}
export const inverseMoves = moves => moves.slice().reverse().map(move => Math.floor(move / 3) * 3 + 2 - move % 3);

const factorial = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
export function permutationIndex(permutation, start = 0, length = permutation.length - start) {
  let result = 0;
  for (let position = 0; position < length - 1; position++) {
    let smaller = 0;
    for (let later = position + 1; later < length; later++) if (permutation[start + later] < permutation[start + position]) smaller++;
    result = result * (length - position) + smaller;
  }
  return result;
}
function permutationOf(index, length) {
  const available = Array.from({ length }, (_, position) => position);
  const result = new Uint8Array(length);
  for (let position = 0; position < length; position++) {
    const divisor = factorial[length - position - 1];
    const selected = Math.floor(index / divisor);
    result[position] = available.splice(selected, 1)[0];
    index %= divisor;
  }
  return result;
}
function twistOf(cube) {
  let result = 0;
  for (let position = 8; position < 15; position++) result = result * 3 + cube[position];
  return result;
}
function flipOf(cube) {
  let result = 0;
  for (let position = 28; position < 39; position++) result = result * 2 + cube[position];
  return result;
}
const maskIndex = new Int16Array(4096).fill(-1);
const masks = [];
for (let mask = 4095; mask >= 0; mask--) {
  let bits = mask;
  let count = 0;
  while (bits) { bits &= bits - 1; count++; }
  if (count === 4) { maskIndex[mask] = masks.length; masks.push(mask); }
}
function sliceOf(cube) {
  let mask = 0;
  for (let position = 0; position < 12; position++) if (cube[position + 16] >= 8) mask |= 1 << position;
  return maskIndex[mask];
}
export function phaseOneCoordinates(cube) {
  return [twistOf(cube), flipOf(cube), sliceOf(cube)];
}
export const phaseOneSymmetry = makePhaseOneSymmetry(cornerPositions, edgePositions, masks, maskIndex);
const phaseTwoMoves = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const allowed = Array.from({ length: 7 }, (_, previous) => Array.from({ length: 18 }, (_, move) => move).filter(move => {
  const face = Math.floor(move / 3);
  return previous === 6 || (face !== previous && face !== previous - 3);
}));
const allowedTwo = allowed.map(list => phaseTwoMoves.map((move, index) => list.includes(move) ? index : -1).filter(index => index >= 0));

export function distances(firstMoves, secondMoves, firstCount, secondCount, moveCount) {
  const count = firstCount * secondCount;
  const result = new Uint8Array(count).fill(255);
  const queue = new Uint32Array(count);
  let head = 0;
  let tail = 1;
  result[0] = 0;
  while (head < tail) {
    const index = queue[head++];
    const first = Math.floor(index / secondCount) * moveCount;
    const second = (index % secondCount) * moveCount;
    const depth = result[index] + 1;
    for (let move = 0; move < moveCount; move++) {
      const next = firstMoves[first + move] * secondCount + secondMoves[second + move];
      if (result[next] === 255) { result[next] = depth; queue[tail++] = next; }
    }
  }
  return result;
}

export function makeTables(options = {}) {
  const distanceBuilder = options.distanceBuilder ?? makeOrientationPairBuilder(phaseOneSymmetry, distances);
  const twistMoves = new Uint16Array(2187 * 18);
  const flipMoves = new Uint16Array(2048 * 18);
  const sliceMoves = new Uint16Array(495 * 18);
  const cornerMoves = new Uint16Array(40320 * 18);
  const edgeMoves = new Uint16Array(40320 * 10);
  const middleMoves = new Uint8Array(24 * 10);
  const combinationIndex = new Int16Array(256).fill(-1);
  const combinations = [];
  for (let mask = 0; mask < 256; mask++) {
    let bits = mask;
    let count = 0;
    while (bits) { bits &= bits - 1; count++; }
    if (count === 4) { combinationIndex[mask] = combinations.length; combinations.push(mask); }
  }
  const cornerCombinationMoves = new Uint8Array(70 * 10);
  const edgeCombinationMoves = new Uint8Array(70 * 10);
  for (let index = 0; index < 70; index++) {
    for (let move = 0; move < 10; move++) {
      let cornerMask = 0;
      let edgeMask = 0;
      const turn = turns[phaseTwoMoves[move]];
      for (let position = 0; position < 8; position++) {
        if (combinations[index] & (1 << turn[position])) cornerMask |= 1 << position;
        if (combinations[index] & (1 << turn[position + 16])) edgeMask |= 1 << position;
      }
      cornerCombinationMoves[index * 10 + move] = combinationIndex[cornerMask];
      edgeCombinationMoves[index * 10 + move] = combinationIndex[edgeMask];
    }
  }
  const permutationCombination = new Uint8Array(40320);
  const inversePermutation = new Uint16Array(40320);
  const target = new Uint8Array(40);
  for (let index = 0; index < 2187; index++) {
    const cube = identity.slice();
    let value = index;
    let sum = 0;
    for (let position = 14; position >= 8; position--) { cube[position] = value % 3; sum += cube[position]; value = Math.floor(value / 3); }
    cube[15] = (3 - sum % 3) % 3;
    for (let move = 0; move < 18; move++) twistMoves[index * 18 + move] = twistOf(multiply(cube, turns[move], target));
  }
  for (let index = 0; index < 2048; index++) {
    const cube = identity.slice();
    let value = index;
    let parity = 0;
    for (let position = 38; position >= 28; position--) { cube[position] = value & 1; parity ^= cube[position]; value >>= 1; }
    cube[39] = parity;
    for (let move = 0; move < 18; move++) flipMoves[index * 18 + move] = flipOf(multiply(cube, turns[move], target));
  }
  for (let index = 0; index < 495; index++) {
    for (let move = 0; move < 18; move++) {
      let mask = 0;
      for (let position = 0; position < 12; position++) if (masks[index] & (1 << turns[move][position + 16])) mask |= 1 << position;
      sliceMoves[index * 18 + move] = maskIndex[mask];
    }
  }
  for (let index = 0; index < 40320; index++) {
    const permutation = permutationOf(index, 8);
    const inverted = new Uint8Array(8);
    for (let position = 0; position < 8; position++) inverted[permutation[position]] = position;
    inversePermutation[index] = permutationIndex(inverted);
    let mask = 0;
    for (let position = 0; position < 8; position++) if (permutation[position] < 4) mask |= 1 << position;
    permutationCombination[index] = combinationIndex[mask];
    const moved = new Uint8Array(8);
    for (let move = 0; move < 18; move++) {
      for (let position = 0; position < 8; position++) moved[position] = permutation[turns[move][position]];
      cornerMoves[index * 18 + move] = permutationIndex(moved);
    }
    for (let move = 0; move < 10; move++) {
      for (let position = 0; position < 8; position++) moved[position] = permutation[turns[phaseTwoMoves[move]][position + 16]];
      edgeMoves[index * 10 + move] = permutationIndex(moved);
    }
  }
  const inverseCombination = Uint8Array.from(inversePermutation, index => permutationCombination[index]);
  const cornerTwoMoves = new Uint16Array(40320 * 10);
  for (let index = 0; index < 40320; index++) for (let move = 0; move < 10; move++) cornerTwoMoves[index * 10 + move] = cornerMoves[index * 18 + phaseTwoMoves[move]];
  for (let index = 0; index < 24; index++) {
    const permutation = permutationOf(index, 4);
    const moved = new Uint8Array(4);
    for (let move = 0; move < 10; move++) {
      for (let position = 0; position < 4; position++) moved[position] = permutation[turns[phaseTwoMoves[move]][position + 24] - 8];
      middleMoves[index * 10 + move] = permutationIndex(moved);
    }
  }
  const tables = {
    twistMoves, flipMoves, sliceMoves, cornerMoves, cornerTwoMoves, edgeMoves, middleMoves, permutationCombination, inversePermutation, inverseCombination,
    twistSlice: distanceBuilder(twistMoves, sliceMoves, 2187, 495, 18),
    flipSlice: distanceBuilder(flipMoves, sliceMoves, 2048, 495, 18),
    twistFlip: distanceBuilder(twistMoves, flipMoves, 2187, 2048, 18),
    cornerMiddle: distanceBuilder(cornerTwoMoves, middleMoves, 40320, 24, 10),
    edgeMiddle: distanceBuilder(edgeMoves, middleMoves, 40320, 24, 10),
    cornerEdge: distanceBuilder(cornerTwoMoves, edgeCombinationMoves, 40320, 70, 10),
    edgeCorner: distanceBuilder(edgeMoves, cornerCombinationMoves, 40320, 70, 10),
  };
  const cornerMinimum = new Uint8Array(40320).fill(255);
  for (let corner = 0; corner < 40320; corner++) {
    for (let middle = 0; middle < 24; middle++) cornerMinimum[corner] = Math.min(cornerMinimum[corner], tables.cornerMiddle[corner * 24 + middle]);
  }
  tables.cornerMinimum = cornerMinimum;
  if (options.exactDepth !== 0) {
    tables.exactPhaseOne = options.exactStorage !== 'sparse'
      ? buildDenseNeighborhood(twistMoves, flipMoves, sliceMoves, phaseOneSymmetry, options.exactDepth ?? 8)
      : buildNeighborhood(twistMoves, flipMoves, sliceMoves, 2048, 495, 18, options.exactDepth ?? 8, { canonical: phaseOneSymmetry.canonical, capacityExponent: (options.exactDepth ?? 8) <= 7 ? 21 : 24 });
  }
  return tables;
}

export function makeNativeTables(options = {}) {
  const distanceBuilder = options.distanceBuilder ?? makeNativePairBuilder(new URL('./pair-builder.wasm', import.meta.url), null, { allPairs: true });
  const tables = makeTables({ ...options, exactDepth: 0, distanceBuilder });
  tables.exactPhaseOne = { maximumDepth: options.exactDepth ?? 9, byteLength: Math.ceil(phaseOneSymmetry.denseSize / 4) };
  tables.nativeSolve = createNativeSolver(tables, phaseOneSymmetry, turns, phaseOneCoordinates, permutationIndex, new URL('./solver.wasm', import.meta.url));
  tables.nativeSolve.earlyCorner(options.earlyCorner ?? false);
  return tables;
}

export function simplify(moves) {
  const result = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < result.length - 1; index++) {
      const first = Math.floor(result[index] / 3);
      const second = Math.floor(result[index + 1] / 3);
      if (first === second) {
        const power = (result[index] % 3 + result[index + 1] % 3 + 2) % 4;
        result.splice(index, 2, ...(power ? [first * 3 + power - 1] : []));
        changed = true;
        break;
      }
      if (second === first - 3) {
        const saved = result[index]; result[index] = result[index + 1]; result[index + 1] = saved;
        changed = true;
        break;
      }
    }
  }
  return result;
}

export function solve(cube, tables, budget = 3000000, incumbent = null, options = {}) {
  const { twistMoves, flipMoves, sliceMoves, cornerMoves, cornerTwoMoves, edgeMoves, middleMoves, twistSlice, flipSlice, twistFlip, cornerMiddle, edgeMiddle, cornerEdge, edgeCorner, permutationCombination } = tables;
  const exactPhaseOne = tables.exactPhaseOne;
  const exactBound = (twist, flip, slice) => exactPhaseOne?.getCoordinates ? exactPhaseOne.getCoordinates(twist, flip, slice) : exactPhaseOne?.get((twist * 2048 + flip) * 495 + slice) ?? 0;
  const path = new Int8Array(40);
  const cubeStack = Array.from({ length: 15 }, () => new Uint8Array(40));
  cubeStack[0].set(cube);
  let best = incumbent === null ? null : incumbent.slice();
  let remaining = Infinity;
  let endpointRemaining = Infinity;
  let firstOnly = true;
  let phaseOneDepth = 0;
  const twist = twistOf(cube);
  const flip = flipOf(cube);
  const slice = sliceOf(cube);
  const corners = permutationIndex(cube, 0, 8);
  const initialBound = Math.max(twistSlice[twist * 495 + slice], flipSlice[flip * 495 + slice], twistFlip[twist * 2048 + flip], exactBound(twist, flip, slice));

  function searchTwo(corner, edge, middle, depth, previous, position) {
    if (depth === 0) {
      if (corner !== 0 || edge !== 0 || middle !== 0) return false;
      const answer = simplify(Array.from(path.subarray(0, position)));
      if (best === null || answer.length < best.length) best = answer;
      return true;
    }
    const cornerOffset = corner * 10;
    const edgeOffset = edge * 10;
    const middleOffset = middle * 10;
    for (const move of allowedTwo[previous]) {
      if (--remaining < 0 || --endpointRemaining < 0) return false;
      const nextCorner = cornerTwoMoves[cornerOffset + move];
      const nextMiddle = middleMoves[middleOffset + move];
      if (cornerMiddle[nextCorner * 24 + nextMiddle] >= depth) continue;
      const nextEdge = edgeMoves[edgeOffset + move];
      if (edgeMiddle[nextEdge * 24 + nextMiddle] >= depth) continue;
      if (cornerEdge[nextCorner * 70 + permutationCombination[nextEdge]] >= depth || edgeCorner[nextEdge * 70 + permutationCombination[nextCorner]] >= depth) continue;
      path[position] = phaseTwoMoves[move];
      if (searchTwo(nextCorner, nextEdge, nextMiddle, depth - 1, Math.floor(phaseTwoMoves[move] / 3), position + 1)) return true;
    }
    return false;
  }
  function finish(corner) {
    endpointRemaining = firstOnly ? Infinity : (options.endpointBudget ?? 12000);
    const upper = Math.min(firstOnly ? 18 : (options.phaseTwoLimit ?? 12), best === null ? 18 : best.length - phaseOneDepth - 1);
    if (tables.cornerMinimum[corner] > upper) return false;
    for (let position = 0; position < phaseOneDepth; position++) multiply(cubeStack[position], turns[path[position]], cubeStack[position + 1]);
    const endpoint = cubeStack[phaseOneDepth];
    const edge = permutationIndex(endpoint, 16, 8);
    const middle = permutationIndex(endpoint, 24, 4);
    const lower = Math.max(cornerMiddle[corner * 24 + middle], edgeMiddle[edge * 24 + middle], cornerEdge[corner * 70 + permutationCombination[edge]], edgeCorner[edge * 70 + permutationCombination[corner]]);
    for (let depth = lower; depth <= upper && remaining >= 0 && endpointRemaining >= 0; depth++) {
      if (searchTwo(corner, edge, middle, depth, 6, phaseOneDepth)) return firstOnly;
    }
    return false;
  }
  function searchOne(twist, flip, slice, corner, depth, previous, position) {
    if (depth > 0 && depth < 5 && (twist | flip | slice) === 0) return false;
    if (depth === 0) return twist === 0 && flip === 0 && slice === 0 && (position === 0 || !phaseTwoMoves.includes(path[position - 1])) ? finish(corner) : false;
    const twistOffset = twist * 18;
    const flipOffset = flip * 18;
    const sliceOffset = slice * 18;
    const cornerOffset = corner * 18;
    for (const move of allowed[previous]) {
      if (--remaining < 0) return false;
      const nextSlice = sliceMoves[sliceOffset + move];
      const nextTwist = twistMoves[twistOffset + move];
      if (twistSlice[nextTwist * 495 + nextSlice] >= depth) continue;
      const nextFlip = flipMoves[flipOffset + move];
      if (flipSlice[nextFlip * 495 + nextSlice] >= depth) continue;
      if (twistFlip[nextTwist * 2048 + nextFlip] >= depth) continue;
      if (exactPhaseOne && depth <= exactPhaseOne.maximumDepth + 1 && exactBound(nextTwist, nextFlip, nextSlice) >= depth) continue;
      path[position] = move;
      if (searchOne(nextTwist, nextFlip, nextSlice, cornerMoves[cornerOffset + move], depth - 1, Math.floor(move / 3), position + 1)) return true;
    }
    return false;
  }
  for (phaseOneDepth = initialBound; phaseOneDepth <= 12 && best === null; phaseOneDepth++) searchOne(twist, flip, slice, corners, phaseOneDepth, 6, 0);
  if (best === null) throw new Error('No two-phase solution');
  if (best.length <= 14) return best;
  firstOnly = false;
  const maximumDepth = options.phaseOneLimit ?? 12;
  const minimumDepth = Math.max(initialBound, options.refinementMinimumDepth ?? initialBound);
  const perDepth = options.balanced === false ? budget : Math.floor(budget / (maximumDepth - minimumDepth + 1));
  remaining = perDepth;
  for (phaseOneDepth = minimumDepth; phaseOneDepth <= maximumDepth; phaseOneDepth++) {
    if (options.balanced !== false) remaining = perDepth;
    if (remaining < 0) break;
    searchOne(twist, flip, slice, corners, phaseOneDepth, 6, 0);
  }
  return best;
}

export function solveDiverse(cube, tables, budget = 4000000, options = {}) {
  const solveProgram = options.solveProgram ?? tables.nativeSolve ?? solve;
  let best = null;
  for (let inverted = 0; inverted < 2; inverted++) {
    const source = inverted ? inverse(cube) : cube;
    for (let frame = 0; frame < 3; frame++) {
      const oriented = changeFrame(source, frame);
      const incumbent = best === null ? null : (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
      const candidate = solveProgram(oriented, tables, budget, incumbent, options).map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
      const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
      if (best === null || answer.length < best.length) best = answer;
      if (best.length <= 14) return best;
    }
  }
  return best;
}

function premoveAllowance(budget, length, options) {
  const numerator = length <= 16 ? options.shortNumerator ?? 4 : length === 17 ? options.mediumNumerator ?? 4 : 4;
  return Math.floor(budget * numerator / 4);
}

let triplePrefixes = null;

export function solveWithPremoves(cube, tables, budget = 4000000, options = {}) {
  const solveProgram = options.solveProgram ?? tables.nativeSolve ?? solve;
  let best = solveDiverse(cube, tables, budget, options);
  if (best.length <= 14) return best;
  const selected = [3, 5, 6, 8, 12, 14, 15, 17];
  for (let inverted = 0; inverted < 2; inverted++) {
    const source = inverted ? inverse(cube) : cube;
    for (let frame = 0; frame < 3; frame++) {
      const oriented = changeFrame(source, frame);
      for (const pre of selected) {
        const mapped = (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
        const incumbent = simplify([...mapped, ...inverseMoves([pre])]);
        const result = solveProgram(multiply(turns[pre], oriented), tables, premoveAllowance(options.preBudget ?? 250000, best.length, options), incumbent, options);
        const candidate = simplify([...result, pre]).map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
        const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
        if (answer.length < best.length) best = answer;
        if (best.length <= 14) return best;
      }
    }
  }
  if (!(options.preTwoBudget > 0)) return best;
  const pairs = selected.flatMap(first => selected.filter(second => Math.floor(first / 3) % 3 !== Math.floor(second / 3) % 3).map(second => [first, second]));
  for (let inverted = 0; inverted < 2; inverted++) {
    const source = inverted ? inverse(cube) : cube;
    for (let frame = 0; frame < 3; frame++) {
      const oriented = changeFrame(source, frame);
      for (const pre of pairs) {
        const mapped = (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
        const incumbent = simplify([...mapped, ...inverseMoves(pre)]);
        const prefix = multiply(turns[pre[0]], turns[pre[1]]);
        const result = solveProgram(multiply(prefix, oriented), tables, premoveAllowance(options.preTwoBudget, best.length, options), incumbent, options);
        const candidate = simplify([...result, ...pre]).map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
        const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
        if (answer.length < best.length) best = answer;
        if (best.length <= 14) return best;
      }
    }
  }
  if (!(options.preExtraBudget > 0)) return best;
  const extraPairs = selected.flatMap(first => turns.map((unused, second) => [first, second]).filter(([, second]) => {
    const firstFace = Math.floor(first / 3);
    const secondFace = Math.floor(second / 3);
    if (firstFace === secondFace) return false;
    if (firstFace % 3 === secondFace % 3 && (second % 3 === 1 || firstFace > secondFace)) return false;
    return !pairs.some(pair => pair[0] === first && pair[1] === second);
  }));
  for (let inverted = 0; inverted < 2; inverted++) {
    const source = inverted ? inverse(cube) : cube;
    for (let frame = 0; frame < 3; frame++) {
      const oriented = changeFrame(source, frame);
      for (const pre of extraPairs) {
        const mapped = (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
        const incumbent = simplify([...mapped, ...inverseMoves(pre)]);
        const prefix = multiply(turns[pre[0]], turns[pre[1]]);
        const result = solveProgram(multiply(prefix, oriented), tables, premoveAllowance(options.preExtraBudget, best.length, options), incumbent, options);
        const candidate = simplify([...result, ...pre]).map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
        const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
        if (answer.length < best.length) best = answer;
        if (best.length <= 14) return best;
      }
    }
  }
  if (!(options.preThreeBudget > 0)) return best;
  triplePrefixes ??= [...pairs, ...extraPairs].flatMap(pair => turns.map((unused, third) => [...pair, third])).filter(pre => {
    const canonical = simplify(pre);
    return canonical.length === 3 && canonical.every((move, index) => move === pre[index]);
  }).map(pre => ({ pre, prefix: multiply(multiply(turns[pre[0]], turns[pre[1]]), turns[pre[2]]) }));
  for (let inverted = 0; inverted < 2; inverted++) {
    const source = inverted ? inverse(cube) : cube;
    for (let frame = 0; frame < 3; frame++) {
      const oriented = changeFrame(source, frame);
      const candidates = triplePrefixes.map(({ pre, prefix }, index) => {
        const state = multiply(prefix, oriented);
        const [twist, flip, slice] = phaseOneCoordinates(state);
        const exact = tables.exactPhaseOne;
        const bound = tables.nativeSolve ? tables.nativeSolve.bound(state) : Math.max(tables.twistSlice[twist * 495 + slice], tables.flipSlice[flip * 495 + slice], tables.twistFlip[twist * 2048 + flip], exact?.getCoordinates?.(twist, flip, slice) ?? exact?.get((twist * 2048 + flip) * 495 + slice) ?? 0);
        return { pre, state, index, bound };
      });
      candidates.sort((left, right) => left.bound - right.bound || left.index - right.index);
      for (const { pre, state } of candidates.slice(0, options.preThreeLimit ?? 32)) {
        const mapped = (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
        const incumbent = simplify([...mapped, ...inverseMoves(pre)]);
        const result = solveProgram(state, tables, premoveAllowance(options.preThreeBudget, best.length, options), incumbent, options);
        const candidate = simplify([...result, ...pre]).map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
        const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
        if (answer.length < best.length) best = answer;
        if (best.length <= 14) return best;
      }
    }
  }
  return best;
}

function solveBaseSet(cubes, tables, budget, options = {}) {
  const answers = cubes.map(cube => solveWithPremoves(cube, tables, budget, options));
  if (options.adaptiveBudget > 0) {
    const completed = new Uint8Array(cubes.length);
    const deeper = { ...options, refinementMinimumDepth: 13, phaseOneLimit: 13 };
    let remaining = options.adaptiveBudget;
    while (remaining > 32) {
      let chosen = -1;
      for (let index = 0; index < cubes.length; index++) {
        if (completed[index] >= 6 || answers[index].length <= 14) continue;
        if (chosen < 0 || answers[index].length > answers[chosen].length || answers[index].length === answers[chosen].length && completed[index] < completed[chosen]) chosen = index;
      }
      if (chosen < 0) break;
      const best = answers[chosen];
      const inverted = Math.floor(completed[chosen] / 3);
      const frame = completed[chosen] % 3;
      const source = inverted ? inverse(cubes[chosen]) : cubes[chosen];
      const oriented = changeFrame(source, frame);
      const incumbent = (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
      const allowance = best.length >= 18 ? 4000000 : best.length === 17 ? 1000000 : 200000;
      const result = tables.nativeSolve(oriented, tables, Math.min(allowance, remaining - 32), incumbent, deeper);
      remaining -= tables.nativeSolve.stats().nodes;
      const candidate = result.map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
      const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
      if (answer.length < best.length) answers[chosen] = answer;
      completed[chosen]++;
    }
    return answers;
  }
  if (!(options.depth13Budget > 0)) return answers;
  const deeper = { ...options, refinementMinimumDepth: 13, phaseOneLimit: 13 };
  for (let index = 0; index < cubes.length; index++) {
    let best = answers[index];
    if (best.length <= 14) continue;
    for (let inverted = 0; inverted < 2; inverted++) {
      const source = inverted ? inverse(cubes[index]) : cubes[index];
      for (let frame = 0; frame < 3; frame++) {
        const oriented = changeFrame(source, frame);
        const incumbent = (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
        const result = tables.nativeSolve(oriented, tables, options.depth13Budget, incumbent, deeper);
        const candidate = result.map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
        const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
        if (answer.length < best.length) best = answer;
        if (best.length <= 14) break;
      }
      if (best.length <= 14) break;
    }
    answers[index] = best;
  }
  return answers;
}

export function solveSet(cubes, tables, budget, options = {}) {
  const native = tables.anytimeCore ?? tables.nativeSolve;
  if (!(options.extraBudget > 0) || typeof native.anytime !== 'function') return solveBaseSet(cubes, tables, budget, options);
  tables.anytimeCore = native;
  const searched = new Map();
  let mode = 0;
  const profile = { originalAdaptiveCalls: 0, extraCalls: 0, extraAttempts: 0, extraImprovements: 0 };
  const tracked = (cube, stateTables, frameBudget, incumbent, searchOptions) => {
    const result = native(cube, stateTables, frameBudget, incumbent, searchOptions);
    if (searchOptions?.refinementMinimumDepth === 13) {
      const key = cube.join(',');
      const nodes = native.stats().nodes;
      const prior = searched.get(key);
      const before = incumbent?.length ?? 0;
      let exhaustedGoal = prior?.exhaustedGoal ?? 0;
      if (nodes < frameBudget && (mode || result.length === before)) exhaustedGoal = Math.max(exhaustedGoal, result.length);
      searched.set(key, { goal: before, result: result.length, budget: frameBudget, nodes, exhaustedGoal });
      if (mode) {
        profile.extraCalls++;
        profile.extraAttempts += nodes;
        if (result.length < before) profile.extraImprovements++;
      } else profile.originalAdaptiveCalls++;
    }
    return result;
  };
  tracked.anytime = enabled => { mode = enabled; native.anytime(enabled); };
  tracked.stats = () => ({ ...native.stats(), selectiveAnytime: { ...profile } });
  tracked.bound = native.bound;
  tracked.boundTwo = native.boundTwo;
  tables.nativeSolve = tracked;
  tracked.anytime(0);
  const answers = solveBaseSet(cubes, tables, budget, options);
  const candidates = [];
  for (let index = 0; index < cubes.length; index++) {
    for (let inverted = 0; inverted < 2; inverted++) {
      const source = inverted ? inverse(cubes[index]) : cubes[index];
      for (let frame = 0; frame < 3; frame++) {
        const state = changeFrame(source, frame);
        candidates.push({ index, inverted, frame, state, key: state.join(','), attempts: 0 });
      }
    }
  }
  tracked.anytime(1);
  let remaining = options.extraBudget;
  const frameBudget = options.extraFrameBudget ?? 2000000;
  const deeper = { ...options, refinementMinimumDepth: 13, phaseOneLimit: 13 };
  while (remaining > 32) {
    let chosen = null;
    for (const candidate of candidates) {
      const length = answers[candidate.index].length;
      if (length <= 14 || candidate.attempts >= 2) continue;
      const prior = searched.get(candidate.key);
      if (prior && length <= prior.exhaustedGoal) continue;
      if (prior && prior.goal <= length && !(prior.nodes >= prior.budget && frameBudget > prior.budget)) continue;
      if (chosen === null || length > answers[chosen.index].length || length === answers[chosen.index].length && candidate.attempts < chosen.attempts) chosen = candidate;
    }
    if (chosen === null) break;
    const best = answers[chosen.index];
    const incumbent = (chosen.inverted ? inverseMoves(best) : best).map(move => frames[chosen.frame].faces[Math.floor(move / 3)] * 3 + move % 3);
    const result = tracked(chosen.state, tables, Math.min(frameBudget, remaining - 32), incumbent, deeper);
    remaining -= native.stats().nodes;
    const candidate = result.map(move => frames[chosen.frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
    const answer = simplify(chosen.inverted ? inverseMoves(candidate) : candidate);
    if (answer.length < best.length) answers[chosen.index] = answer;
    chosen.attempts++;
  }
  tracked.anytime(0);
  return answers;
}

export function solveLateSet(cubes, tables, budget, options = {}) {
  const answers = solveSet(cubes, tables, budget, options);
  const native = tables.anytimeCore ?? tables.nativeSolve;
  if (!(options.lateBudget > 0) || typeof native?.anytime !== 'function') return answers;
  const previousStats = tables.nativeSolve.stats;
  const profile = { calls: 0, attempts: 0, improvements: 0, depth: 14 };
  tables.nativeSolve.stats = () => ({ ...previousStats(), lateBase: { ...profile } });
  const completed = new Uint8Array(cubes.length);
  const deeper = { ...options, refinementMinimumDepth: profile.depth, phaseOneLimit: profile.depth };
  let remaining = options.lateBudget;
  native.anytime(1);
  while (remaining > 32) {
    let chosen = -1;
    for (let index = 0; index < cubes.length; index++) {
      if (completed[index] >= 6 || answers[index].length <= 14) continue;
      if (chosen < 0 || answers[index].length > answers[chosen].length || answers[index].length === answers[chosen].length && completed[index] < completed[chosen]) chosen = index;
    }
    if (chosen < 0) break;
    const best = answers[chosen];
    const inverted = Math.floor(completed[chosen] / 3);
    const frame = completed[chosen] % 3;
    const oriented = changeFrame(inverted ? inverse(cubes[chosen]) : cubes[chosen], frame);
    const incumbent = (inverted ? inverseMoves(best) : best).map(move => frames[frame].faces[Math.floor(move / 3)] * 3 + move % 3);
    const result = native(oriented, tables, Math.min(options.lateFrameBudget ?? 2000000, remaining - 32), incumbent, deeper);
    const attempted = native.stats().nodes;
    remaining -= attempted;
    profile.calls++;
    profile.attempts += attempted;
    const candidate = result.map(move => frames[frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
    const answer = simplify(inverted ? inverseMoves(candidate) : candidate);
    if (answer.length < best.length) {
      answers[chosen] = answer;
      profile.improvements++;
    }
    completed[chosen]++;
  }
  native.anytime(0);
  return answers;
}

function refinePremoves(cubes, original, tables, options = {}, paired = false) {
  const answers = original.map(answer => answer.slice());
  const native = tables.anytimeCore ?? tables.nativeSolve;
  const profile = { candidates: 0, calls: 0, attempts: 0, improvements: 0, saved: 0, depth: options.refinePremoveDepth ?? 13 };
  let remaining = options.refinePremoveBudget ?? 20000000;
  if (remaining <= 32 || typeof native?.anytime !== 'function') return { answers, profile };
  const selected = [3, 5, 6, 8, 12, 14, 15, 17];
  const prefixes = paired ? selected.flatMap(first => selected.filter(second => {
    const firstFace = Math.floor(first / 3);
    const secondFace = Math.floor(second / 3);
    return firstFace !== secondFace && (firstFace % 3 !== secondFace % 3 || firstFace < secondFace);
  }).map(second => ({ pre: [first, second], prefix: multiply(turns[first], turns[second]) }))) : selected.map(move => ({ pre: [move], prefix: turns[move] }));
  const candidates = [];
  for (let index = 0; index < cubes.length; index++) {
    if (answers[index].length <= 14) continue;
    for (let inverted = 0; inverted < 2; inverted++) {
      const source = inverted ? inverse(cubes[index]) : cubes[index];
      for (let frame = 0; frame < 3; frame++) {
        const oriented = changeFrame(source, frame);
        for (const { pre, prefix } of prefixes) {
          const state = multiply(prefix, oriented);
          candidates.push({ index, inverted, frame, pre, state, bound: native.bound?.(state) ?? 0, done: false });
        }
      }
    }
  }
  profile.candidates = candidates.length;
  const deeper = { ...options, refinementMinimumDepth: profile.depth, phaseOneLimit: profile.depth };
  native.anytime(1);
  try {
    while (remaining > 32) {
      let chosen = null;
      for (const candidate of candidates) {
        if (candidate.done || answers[candidate.index].length <= 14) continue;
        if (chosen === null || answers[candidate.index].length > answers[chosen.index].length || answers[candidate.index].length === answers[chosen.index].length && candidate.bound < chosen.bound) chosen = candidate;
      }
      if (chosen === null) break;
      chosen.done = true;
      const best = answers[chosen.index];
      const mapped = (chosen.inverted ? inverseMoves(best) : best).map(move => frames[chosen.frame].faces[Math.floor(move / 3)] * 3 + move % 3);
      const incumbent = simplify([...mapped, ...inverseMoves(chosen.pre)]);
      const allowance = Math.min(options.refinePremoveFrameBudget ?? 500000, remaining - 32);
      const result = native(chosen.state, tables, allowance, incumbent, deeper);
      const attempted = native.stats().nodes;
      remaining -= attempted;
      profile.calls++;
      profile.attempts += attempted;
      const candidate = simplify([...result, ...chosen.pre]).map(move => frames[chosen.frame].inverseFaces[Math.floor(move / 3)] * 3 + move % 3);
      const answer = simplify(chosen.inverted ? inverseMoves(candidate) : candidate);
      if (answer.length < best.length) {
        answers[chosen.index] = answer;
        profile.improvements++;
        profile.saved += best.length - answer.length;
      }
    }
  } finally {
    native.anytime(0);
  }
  return { answers, profile };
}

export function solvePremoveSet(cubes, tables, budget, options = {}) {
  const original = solveLateSet(cubes, tables, budget, options);
  const result = refinePremoves(cubes, original, tables, options);
  const previousStats = tables.nativeSolve.stats;
  if (typeof previousStats === 'function') tables.nativeSolve.stats = () => ({ ...previousStats(), latePremoves: { ...result.profile } });
  return result.answers;
}

export function solvePairSet(cubes, tables, budget, options = {}) {
  const original = solvePremoveSet(cubes, tables, budget, { ...options, refinePremoveDepth: 13 });
  const result = refinePremoves(cubes, original, tables, {
    ...options,
    refinePremoveDepth: 14,
    refinePremoveBudget: options.pair14Budget ?? 20000000,
    refinePremoveFrameBudget: options.pair14FrameBudget ?? 500000,
  }, true);
  const previousStats = tables.nativeSolve.stats;
  if (typeof previousStats === 'function') tables.nativeSolve.stats = () => ({ ...previousStats(), pair14: { ...result.profile } });
  return result.answers;
}

export function moveText(moves) {
  return moves.map(move => faceNames[Math.floor(move / 3)] + ['', '2', "'"][move % 3]).join(' ') + '\n';
}

export function mirrorTransformCube(cube, symmetry) {
  const { corners, edges, determinant, swapped } = phaseOneSymmetry.transforms[symmetry];
  const target = new Uint8Array(40);
  for (let position = 0; position < 8; position++) {
    target[corners[position]] = corners[cube[position]];
    target[8 + corners[position]] = determinant === 1 ? cube[8 + position] : (3 - cube[8 + position]) % 3;
  }
  for (let position = 0; position < 12; position++) {
    const piece = cube[16 + position];
    target[16 + edges[position]] = edges[piece];
    target[28 + edges[position]] = cube[28 + position] ^ (swapped && ((piece >= 8) !== (position >= 8)) ? 1 : 0);
  }
  return target;
}

export const mirrorSymmetryMoves = phaseOneSymmetry.transforms.map((unused, symmetry) => turns.map(turn => {
  const transformed = mirrorTransformCube(turn, symmetry);
  const move = turns.findIndex(candidate => candidate.every((value, index) => value === transformed[index]));
  if (move < 0) throw new Error('Symmetry does not map a primitive face move');
  return move;
}));
const mirrorAxisMoves = [0, 1, 2].map(frame => turns.map(turn => {
  const transformed = changeFrame(turn, frame);
  return turns.findIndex(candidate => candidate.every((value, index) => value === transformed[index]));
}));
const mirrorSymmetries = mirrorSymmetryMoves.map((moves, symmetry) => ({ moves, symmetry })).filter(({ moves }) => moves.some((move, index) => move !== index)).map(({ symmetry }) => symmetry);

export function refineMirrorAnswers(cubes, original, tables, options = {}) {
  const answers = original.map(answer => answer.slice());
  const native = tables.anytimeCore ?? tables.nativeSolve;
  const profile = { candidates: 0, calls: 0, attempts: 0, improvements: 0, saved: 0, depth: 13 };
  let remaining = options.mirrorBudget ?? 20000000;
  if (remaining <= 32 || typeof native?.anytime !== 'function') return { answers, profile };
  const candidates = [];
  for (let index = 0; index < cubes.length; index++) {
    if (answers[index].length <= 14) continue;
    for (let inverted = 0; inverted < 2; inverted++) {
      const source = inverted ? inverse(cubes[index]) : cubes[index];
      for (let frame = 0; frame < 3; frame++) {
        const oriented = changeFrame(source, frame);
        for (const symmetry of mirrorSymmetries) {
          const state = mirrorTransformCube(oriented, symmetry);
          candidates.push({ index, inverted, frame, symmetry, state, bound: native.bound?.(state) ?? 0, done: false });
        }
      }
    }
  }
  profile.candidates = candidates.length;
  native.anytime(1);
  const deeper = { ...options, phaseOneLimit: 13, refinementMinimumDepth: 13 };
  try {
    while (remaining > 32) {
      let chosen = null;
      for (const candidate of candidates) {
        if (candidate.done || answers[candidate.index].length <= 14) continue;
        if (chosen === null || answers[candidate.index].length > answers[chosen.index].length || answers[candidate.index].length === answers[chosen.index].length && candidate.bound < chosen.bound) chosen = candidate;
      }
      if (chosen === null) break;
      chosen.done = true;
      const best = answers[chosen.index];
      const incumbent = (chosen.inverted ? inverseMoves(best) : best).map(move => mirrorSymmetryMoves[chosen.symmetry][mirrorAxisMoves[chosen.frame][move]]);
      const allowance = Math.min(options.mirrorFrameBudget ?? 500000, remaining - 32);
      const result = native(chosen.state, tables, allowance, incumbent, deeper);
      const attempted = native.stats().nodes;
      remaining -= attempted;
      profile.attempts += attempted;
      profile.calls++;
      const mapped = result.map(move => mirrorAxisMoves[chosen.frame].indexOf(mirrorSymmetryMoves[chosen.symmetry].indexOf(move)));
      const answer = simplify(chosen.inverted ? inverseMoves(mapped) : mapped);
      if (answer.length < best.length) {
        answers[chosen.index] = answer;
        profile.improvements++;
        profile.saved += best.length - answer.length;
      }
    }
  } finally {
    native.anytime(0);
  }
  return { answers, profile };
}

export function solveMirrorSet(cubes, tables, budget, options = {}) {
  const original = solvePairSet(cubes, tables, budget, options);
  const result = refineMirrorAnswers(cubes, original, tables, options);
  const previousStats = tables.nativeSolve.stats;
  if (typeof previousStats === 'function') tables.nativeSolve.stats = () => ({ ...previousStats(), mirror13: { ...result.profile } });
  return result.answers;
}

export function refineDepthFourteen(cubes, original, tables, options = {}) {
  const previousCore = tables.anytimeCore;
  const native = previousCore ?? tables.nativeSolve;
  const adapter = (cube, stateTables, budget, incumbent, settings) => native(cube, stateTables, budget, incumbent, { ...settings, phaseOneLimit: 14, refinementMinimumDepth: 14 });
  adapter.stats = native.stats;
  adapter.bound = native.bound;
  adapter.anytime = native.anytime;
  tables.anytimeCore = adapter;
  try {
    const result = refineMirrorAnswers(cubes, original, tables, { ...options, mirrorBudget: options.mirror14Budget ?? 20000000, mirrorFrameBudget: options.mirror14FrameBudget ?? 2000000 });
    result.profile.depth = 14;
    return result;
  } finally {
    tables.anytimeCore = previousCore;
  }
}

export function solveMirrorFourteenSet(cubes, tables, budget, options = {}) {
  const original = solveMirrorSet(cubes, tables, budget, options);
  const result = refineDepthFourteen(cubes, original, tables, options);
  const previousStats = tables.nativeSolve.stats;
  tables.nativeSolve.stats = () => ({ ...previousStats(), mirror14: { ...result.profile } });
  return result.answers;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputDirectory = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDirectory = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const tables = makeNativeTables({ exactDepth: 9, earlyCorner: false });
  const cubes = Array.from({ length: 10 }, (unused, index) => decode(readFileSync(join(inputDirectory, 'i' + String(index + 1).padStart(3, '0'), 'cube.txt'), 'utf8')));
  const answers = solveMirrorFourteenSet(cubes, tables, 16000000, { preBudget: 300000, preTwoBudget: 25000, preExtraBudget: 25000, preThreeBudget: 50000, preThreeLimit: 32, adaptiveBudget: 180000000, shortNumerator: 1, mediumNumerator: 2, extraBudget: 20000000, extraFrameBudget: 2000000, lateBudget: 20000000, lateFrameBudget: 2000000, refinePremoveBudget: 20000000, refinePremoveFrameBudget: 500000, pair14Budget: 20000000, pair14FrameBudget: 500000, mirrorBudget: 40000000, mirrorFrameBudget: 2000000, mirror14Budget: 20000000, mirror14FrameBudget: 2000000 });
  for (let index = 1; index <= 10; index++) {
    const id = 'i' + String(index).padStart(3, '0');
    mkdirSync(join(outputDirectory, id), { recursive: true });
    writeFileSync(join(outputDirectory, id, 'solution.txt'), moveText(answers[index - 1]));
  }
}
