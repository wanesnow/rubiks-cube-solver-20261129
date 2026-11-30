function orientationMaps(symmetryGroup) {
  const twist = new Uint16Array(2187 * 16);
  const flip = new Uint16Array(2048 * 16);
  const slice = new Uint16Array(495 * 16);
  const correction = new Uint16Array(495 * 16);
  for (let value = 0; value < 2187; value++) {
    for (let symmetry = 0; symmetry < 16; symmetry++) twist[value * 16 + symmetry] = symmetryGroup.coordinates(value, 0, 0, symmetry)[0];
  }
  for (let value = 0; value < 2048; value++) {
    for (let symmetry = 0; symmetry < 16; symmetry++) flip[value * 16 + symmetry] = symmetryGroup.coordinates(0, value, 0, symmetry)[1];
  }
  for (let value = 0; value < 495; value++) {
    for (let symmetry = 0; symmetry < 16; symmetry++) {
      const coordinates = symmetryGroup.coordinates(0, 0, value, symmetry);
      slice[value * 16 + symmetry] = coordinates[2];
      correction[value * 16 + symmetry] = coordinates[1];
    }
  }
  return { twist, flip, slice, correction };
}

function pairBuilder(firstMoves, secondMoves, firstCount, secondCount, moveCount, maps, symmetryGroup) {
  const flipped = firstCount === 2048;
  const primaryCount = flipped ? secondCount : firstCount;
  const secondaryCount = flipped ? firstCount : secondCount;
  const primaryMap = flipped ? maps.slice : maps.twist;
  const secondaryMap = secondCount === 495 && !flipped ? maps.slice : maps.flip;
  const symmetries = Array.from({ length: 16 }, (_, symmetry) => symmetry).filter(symmetry => secondCount !== 2048 || !symmetryGroup.transforms[symmetry].swapped);
  const minimum = new Uint16Array(primaryCount);
  const choices = [];
  for (let primary = 0; primary < primaryCount; primary++) {
    let least = primaryCount;
    for (const symmetry of symmetries) least = Math.min(least, primaryMap[primary * 16 + symmetry]);
    minimum[primary] = least;
    choices.push(symmetries.filter(symmetry => primaryMap[primary * 16 + symmetry] === least));
  }
  const representatives = Uint16Array.from([...new Set(minimum)].sort((left, right) => left - right));
  const classIndex = new Uint16Array(primaryCount);
  const classOf = new Uint16Array(primaryCount);
  for (let index = 0; index < representatives.length; index++) classIndex[representatives[index]] = index;
  for (let primary = 0; primary < primaryCount; primary++) classOf[primary] = classIndex[minimum[primary]];
  function canonical(first, second) {
    const primary = flipped ? second : first;
    const secondary = flipped ? first : second;
    let least = secondaryCount;
    const secondaryOffset = secondary * 16;
    const correctionOffset = primary * 16;
    for (const symmetry of choices[primary]) {
      const moved = secondaryMap[secondaryOffset + symmetry] ^ (flipped ? maps.correction[correctionOffset + symmetry] : 0);
      least = Math.min(least, moved);
    }
    return classOf[primary] * secondaryCount + least;
  }
  const denseCount = representatives.length * secondaryCount;
  const dense = new Uint8Array(denseCount).fill(255);
  const queue = new Uint32Array(denseCount);
  dense[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const key = queue[head++];
    const primary = representatives[Math.floor(key / secondaryCount)];
    const secondary = key % secondaryCount;
    const firstOffset = (flipped ? secondary : primary) * moveCount;
    const secondOffset = (flipped ? primary : secondary) * moveCount;
    const depth = dense[key] + 1;
    for (let move = 0; move < moveCount; move++) {
      const next = canonical(firstMoves[firstOffset + move], secondMoves[secondOffset + move]);
      if (dense[next] !== 255) continue;
      dense[next] = depth;
      queue[tail++] = next;
    }
  }
  const result = new Uint8Array(firstCount * secondCount);
  for (let first = 0; first < firstCount; first++) {
    for (let second = 0; second < secondCount; second++) {
      const depth = dense[canonical(first, second)];
      if (depth === 255) throw new Error('Unreached orientation pair');
      result[first * secondCount + second] = depth;
    }
  }
  return result;
}

export function makeOrientationPairBuilder(symmetryGroup, fallback) {
  const maps = orientationMaps(symmetryGroup);
  return (firstMoves, secondMoves, firstCount, secondCount, moveCount) => firstCount < 3000
    ? pairBuilder(firstMoves, secondMoves, firstCount, secondCount, moveCount, maps, symmetryGroup)
    : fallback(firstMoves, secondMoves, firstCount, secondCount, moveCount);
}

