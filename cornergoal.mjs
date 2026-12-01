const positionCount = 20160;
const orientationCount = 729;

function unrankPositions(rank) {
  const digits = new Uint8Array(6);
  for (let piece = 5; piece >= 0; piece--) {
    digits[piece] = rank % (8 - piece);
    rank = Math.floor(rank / (8 - piece));
  }
  const available = [0, 1, 2, 3, 4, 5, 6, 7];
  return Array.from(digits, digit => available.splice(digit, 1)[0]);
}

export function makeCornerGoalTables(turns) {
  const positions = Array.from({ length: positionCount }, (_, rank) => unrankPositions(rank));
  const ranks = new Uint16Array(1 << 18);
  for (let rank = 0; rank < positionCount; rank++) {
    const packed = positions[rank].reduce((code, position, piece) => code | (position << (piece * 3)), 0);
    ranks[packed] = rank;
  }
  const destinations = turns.map(turn => {
    const inverse = new Uint8Array(8);
    for (let position = 0; position < 8; position++) inverse[turn[position]] = position;
    return inverse;
  });
  const digits = Array.from({ length: orientationCount }, (_, code) => {
    const trits = new Uint8Array(6);
    for (let piece = 5; piece >= 0; piece--) {
      trits[piece] = code % 3;
      code = Math.floor(code / 3);
    }
    return trits;
  });
  const positionMoves = new Uint16Array(positionCount * 18);
  const orientationDeltas = new Uint16Array(positionCount * 18);
  for (let rank = 0; rank < positionCount; rank++) {
    for (let move = 0; move < 18; move++) {
      const turn = turns[move];
      let packed = 0;
      let delta = 0;
      for (let piece = 0; piece < 6; piece++) {
        const destination = destinations[move][positions[rank][piece]];
        packed |= destination << (piece * 3);
        delta = delta * 3 + turn[destination + 8];
      }
      positionMoves[rank * 18 + move] = ranks[packed];
      orientationDeltas[rank * 18 + move] = delta;
    }
  }
  const orientationAdd = new Uint16Array(orientationCount * orientationCount);
  for (let orientation = 0; orientation < orientationCount; orientation++) {
    for (let delta = 0; delta < orientationCount; delta++) {
      let code = 0;
      for (let piece = 0; piece < 6; piece++) code = code * 3 + (digits[orientation][piece] + digits[delta][piece]) % 3;
      orientationAdd[orientation * orientationCount + delta] = code;
    }
  }
  const cornerRanks = new Uint16Array(40320);
  const packedPositions = new Uint32Array(40320);
  for (let permutation = 0; permutation < 40320; permutation++) {
    const available = [0, 1, 2, 3, 4, 5, 6, 7];
    const factorials = [5040, 720, 120, 24, 6, 2, 1, 1];
    let residue = permutation;
    const locations = new Uint8Array(6);
    for (let position = 0; position < 8; position++) {
      const digit = Math.floor(residue / factorials[position]);
      residue %= factorials[position];
      const piece = available.splice(digit, 1)[0];
      if (piece < 6) locations[piece] = position;
    }
    const packed = locations.reduce((code, position, piece) => code | (position << (piece * 3)), 0);
    cornerRanks[permutation] = ranks[packed];
    packedPositions[permutation] = packed;
  }
  const packedTwists = new Uint16Array(2187);
  for (let twist = 0; twist < 2187; twist++) {
    let residue = twist;
    let sum = 0;
    let packed = 0;
    for (let position = 6; position >= 0; position--) {
      const orientation = residue % 3;
      residue = Math.floor(residue / 3);
      sum += orientation;
      packed |= orientation << (position * 2);
    }
    packedTwists[twist] = packed | (((3 - sum % 3) % 3) << 14);
  }
  return { positionMoves, orientationDeltas, orientationAdd, cornerRanks, packedPositions, packedTwists };
}
