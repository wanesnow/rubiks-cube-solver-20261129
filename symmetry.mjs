export function makePhaseOneSymmetry(cornerPositions, edgePositions, masks, maskIndex) {
  const transforms = [];
  for (let swapped = 0; swapped < 2; swapped++) {
    for (const horizontal of [-1, 1]) {
      for (const vertical of [-1, 1]) {
        for (const depth of [-1, 1]) {
          const transform = vector => [horizontal * vector[swapped ? 2 : 0], vertical * vector[1], depth * vector[swapped ? 0 : 2]];
          const corners = cornerPositions.map(position => cornerPositions.findIndex(candidate => candidate.every((value, axis) => value === transform(position)[axis])));
          const edges = edgePositions.map(position => edgePositions.findIndex(candidate => candidate.every((value, axis) => value === transform(position)[axis])));
          transforms.push({ transform, corners, edges, swapped, determinant: (swapped ? -1 : 1) * horizontal * vertical * depth });
        }
      }
    }
  }
  const twistMap = new Uint16Array(2187 * 16);
  const flipMap = new Uint16Array(2048 * 16);
  const sliceMap = new Uint16Array(495 * 16);
  const flipCorrection = new Uint16Array(495 * 16);
  const leastTwist = new Uint16Array(2187);
  const choices = [];
  for (let index = 0; index < 2187; index++) {
    const orientations = new Uint8Array(8);
    let value = index;
    let sum = 0;
    for (let position = 6; position >= 0; position--) { orientations[position] = value % 3; sum += orientations[position]; value = Math.floor(value / 3); }
    orientations[7] = (3 - sum % 3) % 3;
    let least = 2187;
    const moved = new Uint8Array(8);
    for (let symmetry = 0; symmetry < 16; symmetry++) {
      const { corners, determinant } = transforms[symmetry];
      for (let position = 0; position < 8; position++) moved[corners[position]] = determinant === 1 ? orientations[position] : (3 - orientations[position]) % 3;
      let coordinate = 0;
      for (let position = 0; position < 7; position++) coordinate = coordinate * 3 + moved[position];
      twistMap[index * 16 + symmetry] = coordinate;
      least = Math.min(least, coordinate);
    }
    leastTwist[index] = least;
    choices.push(Array.from({ length: 16 }, (_, symmetry) => symmetry).filter(symmetry => twistMap[index * 16 + symmetry] === least));
  }
  for (let index = 0; index < 2048; index++) {
    const orientations = new Uint8Array(12);
    let value = index;
    let parity = 0;
    for (let position = 10; position >= 0; position--) { orientations[position] = value & 1; parity ^= orientations[position]; value >>= 1; }
    orientations[11] = parity;
    const moved = new Uint8Array(12);
    for (let symmetry = 0; symmetry < 16; symmetry++) {
      const { edges } = transforms[symmetry];
      for (let position = 0; position < 12; position++) moved[edges[position]] = orientations[position];
      let coordinate = 0;
      for (let position = 0; position < 11; position++) coordinate = coordinate * 2 + moved[position];
      flipMap[index * 16 + symmetry] = coordinate;
    }
  }
  for (let index = 0; index < 495; index++) {
    for (let symmetry = 0; symmetry < 16; symmetry++) {
      const { edges, swapped } = transforms[symmetry];
      let moved = 0;
      for (let position = 0; position < 12; position++) if (masks[index] & (1 << position)) moved |= 1 << edges[position];
      sliceMap[index * 16 + symmetry] = maskIndex[moved];
      let correction = 0;
      for (let position = 0; position < 11; position++) correction = correction * 2 + (((moved ^ 3840) >>> position) & 1);
      flipCorrection[index * 16 + symmetry] = swapped ? correction : 0;
    }
  }
  const representatives = Uint16Array.from([...new Set(leastTwist)].sort((left, right) => left - right));
  const classOf = new Uint16Array(2187);
  for (let twist = 0; twist < 2187; twist++) classOf[twist] = representatives.indexOf(leastTwist[twist]);
  const choiceOffsets = new Uint16Array(2188);
  for (let twist = 0; twist < 2187; twist++) choiceOffsets[twist + 1] = choiceOffsets[twist] + choices[twist].length;
  const choiceValues = Uint8Array.from(choices.flat());
  return {
    transforms,
    representatives,
    classOf, flipMap, sliceMap, flipCorrection, choiceOffsets, choiceValues,
    denseSize: representatives.length * 2048 * 495,
    coordinates(twist, flip, slice, symmetry) {
      return [twistMap[twist * 16 + symmetry], flipMap[flip * 16 + symmetry] ^ flipCorrection[slice * 16 + symmetry], sliceMap[slice * 16 + symmetry]];
    },
    canonical(key) {
      const slice = key % 495;
      const pair = Math.floor(key / 495);
      const flip = pair % 2048;
      const twist = Math.floor(pair / 2048);
      let least = 0xffffffff;
      const flipOffset = flip * 16;
      const sliceOffset = slice * 16;
      const twistBase = leastTwist[twist] * 2048;
      for (const symmetry of choices[twist]) {
        const coordinate = (twistBase + (flipMap[flipOffset + symmetry] ^ flipCorrection[sliceOffset + symmetry])) * 495 + sliceMap[sliceOffset + symmetry];
        if (coordinate < least) least = coordinate;
      }
      return least;
    },
    denseCoordinates(twist, flip, slice) {
      let least = 0xffffffff;
      const flipOffset = flip * 16;
      const sliceOffset = slice * 16;
      for (const symmetry of choices[twist]) {
        const coordinate = (flipMap[flipOffset + symmetry] ^ flipCorrection[sliceOffset + symmetry]) * 495 + sliceMap[sliceOffset + symmetry];
        if (coordinate < least) least = coordinate;
      }
      return classOf[twist] * 2048 * 495 + least;
    },
  };
}
