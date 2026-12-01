#include <stdint.h>

static const uint16_t *six_position_moves;
static const uint16_t *six_orientation_deltas;
static const uint16_t *six_orientation_add;
static const uint16_t *six_corner_ranks;
static const uint32_t *six_packed_positions;
static const uint16_t *six_packed_twists;
static uint8_t *six_distances;
static uint32_t six_histogram[32];
static uint32_t six_maximum_depth;
static uint32_t six_enabled;
static uint32_t six_checked;
static uint32_t six_rejected;
static uint8_t *six_triple_orientations;

void configure_six(uint32_t address, uint32_t enabled) {
  const uint32_t *metadata = (const uint32_t *)(uintptr_t)address;
  six_position_moves = (const uint16_t *)(uintptr_t)metadata[0];
  six_orientation_deltas = (const uint16_t *)(uintptr_t)metadata[1];
  six_orientation_add = (const uint16_t *)(uintptr_t)metadata[2];
  six_corner_ranks = (const uint16_t *)(uintptr_t)metadata[3];
  six_packed_positions = (const uint32_t *)(uintptr_t)metadata[4];
  six_packed_twists = (const uint16_t *)(uintptr_t)metadata[5];
  six_distances = (uint8_t *)(uintptr_t)metadata[6];
  six_triple_orientations = (uint8_t *)(uintptr_t)metadata[7];
  six_enabled = enabled;
}

void build_six_triple_orientations(void) {
  for (uint32_t tuple = 0; tuple < 512; tuple++) {
    uint32_t first = tuple & 7;
    uint32_t second = (tuple >> 3) & 7;
    uint32_t third = tuple >> 6;
    for (uint32_t twist = 0; twist < 2187; twist++) {
      uint32_t orientations = six_packed_twists[twist];
      uint32_t code = ((orientations >> (first * 2)) & 3) * 9;
      code += ((orientations >> (second * 2)) & 3) * 3;
      code += (orientations >> (third * 2)) & 3;
      six_triple_orientations[tuple * 2187 + twist] = code;
    }
  }
}

uint32_t six_corner_index(uint32_t corner, uint32_t twist) {
  uint32_t positions = six_packed_positions[corner];
#ifdef DIRECT_CORNER_PROJECTION
  uint32_t orientations = six_packed_twists[twist];
  uint32_t code = 0;
  for (uint32_t piece = 0; piece < 6; piece++) {
    uint32_t position = (positions >> (piece * 3)) & 7;
    code = code * 3 + ((orientations >> (position * 2)) & 3);
  }
#else
  uint32_t code = six_triple_orientations[(positions & 511) * 2187 + twist] * 27;
  code += six_triple_orientations[(positions >> 9) * 2187 + twist];
#endif
  return six_corner_ranks[corner] * 729 + code;
}

uint32_t six_corner_bound(uint32_t corner, uint32_t twist) {
  return six_distances[six_corner_index(corner, twist)];
}

uint32_t six_bound_batch(uint32_t address, uint32_t count, uint32_t repeats) {
  const uint32_t *pairs = (const uint32_t *)(uintptr_t)address;
  uint32_t total = 0;
  for (uint32_t repeat = 0; repeat < repeats; repeat++) {
    for (uint32_t index = 0; index < count; index++) total += six_corner_bound(pairs[index] & 65535, pairs[index] >> 16);
  }
  return total;
}

uint32_t build_six_corners(uint32_t queue_address) {
  const uint32_t size = 14696640;
  uint32_t *queue = (uint32_t *)(uintptr_t)queue_address;
  for (uint32_t state = 0; state < size; state++) six_distances[state] = 255;
  for (uint32_t depth = 0; depth < 32; depth++) six_histogram[depth] = 0;
  six_distances[0] = 0;
  six_histogram[0] = 1;
  six_maximum_depth = 8;
  queue[0] = 0;
  uint32_t head = 0;
  uint32_t tail = 1;
  uint32_t assigned = 1;
  while (head < tail) {
    uint32_t state = queue[head++];
    uint32_t depth = six_distances[state] + 1;
    uint32_t position_offset = (state / 729) * 18;
    uint32_t orientation_offset = (state % 729) * 729;
    for (uint32_t move = 0; move < 18; move++) {
      uint32_t delta = six_orientation_deltas[position_offset + move];
      uint32_t next = six_position_moves[position_offset + move] * 729 + six_orientation_add[orientation_offset + delta];
      if (six_distances[next] != 255) continue;
      if (depth > 7 || (depth < 7 && tail == 1500000)) return 0;
      six_distances[next] = depth;
      six_histogram[depth]++;
      assigned++;
      if (depth < 7) queue[tail++] = next;
    }
  }
  for (uint32_t state = 0; state < size; state++) {
    if (six_distances[state] != 255) continue;
    six_distances[state] = 8;
    six_histogram[8]++;
  }
  return assigned;
}

uint32_t verify_six_corners(void) {
  const uint32_t size = 14696640;
  for (uint32_t state = 0; state < size; state++) {
    uint32_t depth = six_distances[state];
    if (depth > 8 || (state == 0 ? depth != 0 : depth == 0)) return state + 1;
    uint32_t descent = state == 0;
    uint32_t position_offset = (state / 729) * 18;
    uint32_t orientation_offset = (state % 729) * 729;
    for (uint32_t move = 0; move < 18; move++) {
      uint32_t delta = six_orientation_deltas[position_offset + move];
      uint32_t next = six_position_moves[position_offset + move] * 729 + six_orientation_add[orientation_offset + delta];
      uint32_t next_depth = six_distances[next];
      if (next_depth > depth + 1 || depth > next_depth + 1) return state + 1;
      if (next_depth + 1 == depth) descent = 1;
    }
    if (depth < 8 && !descent) return state + 1;
  }
  return 0;
}

uint32_t six_histogram_ptr(void) {
  return (uint32_t)(uintptr_t)six_histogram;
}

uint32_t six_checks(void) { return six_checked; }
uint32_t six_rejections(void) { return six_rejected; }

static const uint16_t *twist_moves;
static const uint16_t *flip_moves;
static const uint16_t *slice_moves;
static const uint16_t *corner_moves;
static const uint16_t *corner_two_moves;
static const uint16_t *edge_moves;
static const uint8_t *middle_moves;
static const uint8_t *twist_slice;
static const uint8_t *flip_slice;
static const uint8_t *twist_flip;
static const uint8_t *corner_middle;
static const uint8_t *edge_middle;
static const uint8_t *corner_edge;
static const uint8_t *edge_corner;
static const uint8_t *permutation_combination;
static const uint16_t *inverse_permutation;
static const uint8_t *inverse_combination;
static const uint8_t *corner_minimum;
static uint8_t *exact_distances;
static const uint16_t *twist_class;
static const uint16_t *flip_symmetry;
static const uint16_t *slice_symmetry;
static const uint16_t *flip_correction;
static const uint16_t *choice_offsets;
static const uint8_t *choice_values;
static const uint8_t *turns;
static uint32_t exact_depth;
static uint8_t path[40];
static uint8_t best_moves[40];
static uint8_t cube_stack[15][40];
static int32_t best_length;
static int32_t phase_one_depth;
static int32_t first_only;
static int32_t endpoint_budget;
static int32_t phase_two_limit;
static int64_t remaining;
static int64_t endpoint_remaining;
static uint32_t nodes_attempted;
static uint32_t exact_histogram[16];
static uint8_t allowed_one[7][18];
static uint8_t allowed_two[7][10];
static uint8_t allowed_one_count[7];
static uint8_t allowed_two_count[7];
static const uint16_t *exact_representatives;
static uint32_t *exact_queue;
static uint32_t exact_queue_capacity;
static uint32_t exact_tail;
static uint32_t exact_count;
static uint32_t lazy_nine_count;
static uint32_t lazy_ten_count;
static const uint8_t phase_two_moves[10] = {0, 1, 2, 4, 7, 9, 10, 11, 13, 16};
static const uint8_t phase_two_member[18] = {1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 0};

void configure(uint32_t address) {
  const uint32_t *metadata = (const uint32_t *)(uintptr_t)address;
  twist_moves = (const uint16_t *)(uintptr_t)metadata[0];
  flip_moves = (const uint16_t *)(uintptr_t)metadata[1];
  slice_moves = (const uint16_t *)(uintptr_t)metadata[2];
  corner_moves = (const uint16_t *)(uintptr_t)metadata[3];
  corner_two_moves = (const uint16_t *)(uintptr_t)metadata[4];
  edge_moves = (const uint16_t *)(uintptr_t)metadata[5];
  middle_moves = (const uint8_t *)(uintptr_t)metadata[6];
  twist_slice = (const uint8_t *)(uintptr_t)metadata[7];
  flip_slice = (const uint8_t *)(uintptr_t)metadata[8];
  twist_flip = (const uint8_t *)(uintptr_t)metadata[9];
  corner_middle = (const uint8_t *)(uintptr_t)metadata[10];
  edge_middle = (const uint8_t *)(uintptr_t)metadata[11];
  corner_edge = (const uint8_t *)(uintptr_t)metadata[12];
  edge_corner = (const uint8_t *)(uintptr_t)metadata[13];
  permutation_combination = (const uint8_t *)(uintptr_t)metadata[14];
  corner_minimum = (const uint8_t *)(uintptr_t)metadata[15];
  exact_distances = (uint8_t *)(uintptr_t)metadata[16];
  twist_class = (const uint16_t *)(uintptr_t)metadata[17];
  flip_symmetry = (const uint16_t *)(uintptr_t)metadata[18];
  slice_symmetry = (const uint16_t *)(uintptr_t)metadata[19];
  flip_correction = (const uint16_t *)(uintptr_t)metadata[20];
  choice_offsets = (const uint16_t *)(uintptr_t)metadata[21];
  choice_values = (const uint8_t *)(uintptr_t)metadata[22];
  turns = (const uint8_t *)(uintptr_t)metadata[23];
  exact_depth = metadata[24];
  inverse_permutation = (const uint16_t *)(uintptr_t)metadata[25];
  inverse_combination = (const uint8_t *)(uintptr_t)metadata[26];
  for (int32_t previous = 0; previous < 7; previous++) {
    allowed_one_count[previous] = 0;
    allowed_two_count[previous] = 0;
    for (int32_t move = 0; move < 18; move++) {
      int32_t face = move / 3;
      if (previous == 6 || (face != previous && face != previous - 3)) allowed_one[previous][allowed_one_count[previous]++] = move;
    }
    for (int32_t index = 0; index < 10; index++) {
      int32_t face = phase_two_moves[index] / 3;
      if (previous == 6 || (face != previous && face != previous - 3)) allowed_two[previous][allowed_two_count[previous]++] = index;
    }
  }
}

static int32_t maximum(int32_t first, int32_t second) {
  return first > second ? first : second;
}

static int32_t minimum(int32_t first, int32_t second) {
  return first < second ? first : second;
}

static uint32_t exact_index(uint32_t twist, uint32_t flip, uint32_t slice) {
  uint32_t least = UINT32_MAX;
  uint32_t flip_offset = flip * 16;
  uint32_t slice_offset = slice * 16;
  for (uint32_t index = choice_offsets[twist]; index < choice_offsets[twist + 1]; index++) {
    uint32_t symmetry = choice_values[index];
    uint32_t coordinate = (uint32_t)(flip_symmetry[flip_offset + symmetry] ^ flip_correction[slice_offset + symmetry]) * 495 + slice_symmetry[slice_offset + symmetry];
    if (coordinate < least) least = coordinate;
  }
  return (uint32_t)twist_class[twist] * 1013760 + least;
}

static int32_t exact_bound(uint32_t twist, uint32_t flip, uint32_t slice) {
  uint32_t index = exact_index(twist, flip, slice);
  uint32_t depth = (exact_distances[index >> 1] >> ((index & 1) * 4)) & 15;
  return depth == 15 ? (int32_t)exact_depth + 1 : (int32_t)depth;
}

static int32_t lazy_bound(uint32_t twist, uint32_t flip, uint32_t slice) {
  uint32_t index = exact_index(twist, flip, slice);
  uint32_t shift = (index & 1) * 4;
  uint32_t depth = (exact_distances[index >> 1] >> shift) & 15;
  if (depth != 15) return (int32_t)depth;
  if (exact_depth != 8) return (int32_t)exact_depth + 1;
  depth = 10;
  for (uint32_t move = 0; move < 18; move++) {
    if (--remaining < 0) return 9;
    uint32_t next_twist = twist_moves[twist * 18 + move];
    uint32_t next_flip = flip_moves[flip * 18 + move];
    uint32_t next_slice = slice_moves[slice * 18 + move];
    if (exact_bound(next_twist, next_flip, next_slice) <= 8) {
      depth = 9;
      break;
    }
  }
  exact_distances[index >> 1] = (uint8_t)((exact_distances[index >> 1] & ~(15U << shift)) | (depth << shift));
  if (depth == 9) lazy_nine_count++; else lazy_ten_count++;
  return (int32_t)depth;
}

__attribute__((noinline)) static uint32_t expand_exact_node(uint32_t index, uint32_t depth) {
  uint8_t *distances = (uint8_t *)(uintptr_t)exact_distances;
  uint32_t slice_offset = (index % 495) * 18;
  uint32_t pair = index / 495;
  uint32_t flip_offset = (pair % 2048) * 18;
  uint32_t twist_offset = exact_representatives[pair / 2048] * 18;
  for (uint32_t move = 0; move < 18; move++) {
    uint32_t twist = twist_moves[twist_offset + move];
    uint32_t flip = flip_moves[flip_offset + move];
    uint32_t slice = slice_moves[slice_offset + move];
    uint32_t least = UINT32_MAX;
    uint32_t symmetry_flip_offset = flip * 16;
    uint32_t symmetry_slice_offset = slice * 16;
    for (uint32_t choice = choice_offsets[twist]; choice < choice_offsets[twist + 1]; choice++) {
      uint32_t symmetry = choice_values[choice];
      uint32_t coordinate = (uint32_t)(flip_symmetry[symmetry_flip_offset + symmetry] ^ flip_correction[symmetry_slice_offset + symmetry]) * 495 + slice_symmetry[symmetry_slice_offset + symmetry];
      if (coordinate < least) least = coordinate;
    }
    uint32_t next = (uint32_t)twist_class[twist] * 1013760 + least;
    uint32_t address = next >> 1;
    uint32_t shift = (next & 1) * 4;
    if (((distances[address] >> shift) & 15) != 15) continue;
    distances[address] = (distances[address] & ~(15 << shift)) | (depth << shift);
    exact_histogram[depth]++;
    exact_count++;
    if (depth < exact_depth) {
      if (exact_tail == exact_queue_capacity) return 0;
      exact_queue[exact_tail++] = next;
    }
  }
  return 1;
}

uint32_t build_exact(uint32_t representative_address, uint32_t dense_size, uint32_t queue_address, uint32_t queue_capacity) {
  exact_representatives = (const uint16_t *)(uintptr_t)representative_address;
  exact_queue = (uint32_t *)(uintptr_t)queue_address;
  exact_queue_capacity = queue_capacity;
  uint8_t *distances = (uint8_t *)(uintptr_t)exact_distances;
  for (uint32_t address = 0; address < (dense_size + 1) / 2; address++) distances[address] = 255;
  for (uint32_t depth = 0; depth < 16; depth++) exact_histogram[depth] = 0;
  distances[0] = 240;
  exact_histogram[0] = 1;
  exact_queue[0] = 0;
  uint32_t head = 0;
  exact_tail = 1;
  exact_count = 1;
  for (uint32_t depth = 1; depth <= exact_depth; depth++) {
    uint32_t layer_end = exact_tail;
    while (head < layer_end) {
      if (!expand_exact_node(exact_queue[head++], depth)) return 0;
    }
  }
  return exact_count;
}

uint32_t exact_histogram_ptr(void) {
  return (uint32_t)(uintptr_t)exact_histogram;
}

int32_t phase_one_bound(uint32_t twist, uint32_t flip, uint32_t slice) {
  int32_t initial = maximum(twist_slice[twist * 495 + slice], flip_slice[flip * 495 + slice]);
  initial = maximum(initial, twist_flip[twist * 2048 + flip]);
  return maximum(initial, exact_bound(twist, flip, slice));
}

static uint32_t permutation_index(const uint8_t *permutation, uint32_t length) {
  uint32_t result = 0;
  for (uint32_t position = 0; position < length; position++) {
    uint32_t smaller = 0;
    for (uint32_t later = position + 1; later < length; later++) smaller += permutation[later] < permutation[position];
    result = result * (length - position) + smaller;
  }
  return result;
}

static void multiply_cube(const uint8_t *cube, const uint8_t *turn, uint8_t *target) {
  for (uint32_t position = 0; position < 8; position++) {
    uint32_t source = turn[position];
    target[position] = cube[source];
    target[position + 8] = (cube[source + 8] + turn[position + 8]) % 3;
  }
  for (uint32_t position = 0; position < 12; position++) {
    uint32_t source = turn[position + 16];
    target[position + 16] = cube[source + 16];
    target[position + 28] = cube[source + 28] ^ turn[position + 28];
  }
}

static int32_t record_solution(int32_t length) {
  uint8_t answer[40];
  for (int32_t position = 0; position < length; position++) answer[position] = path[position];
  int32_t changed = 1;
  while (changed) {
    changed = 0;
    for (int32_t position = 0; position + 1 < length; position++) {
      int32_t first = answer[position] / 3;
      int32_t second = answer[position + 1] / 3;
      if (first == second) {
        int32_t power = (answer[position] % 3 + answer[position + 1] % 3 + 2) % 4;
        int32_t removed = power ? 1 : 2;
        if (power) answer[position] = first * 3 + power - 1;
        for (int32_t later = position + (power ? 1 : 0); later + removed < length; later++) answer[later] = answer[later + removed];
        length -= removed;
        changed = 1;
        break;
      }
      if (second == first - 3) {
        uint8_t saved = answer[position];
        answer[position] = answer[position + 1];
        answer[position + 1] = saved;
        changed = 1;
        break;
      }
    }
  }
  if (best_length < 0 || length < best_length) {
    best_length = length;
    for (int32_t position = 0; position < length; position++) best_moves[position] = answer[position];
  }
  return 1;
}

static int32_t search_two(uint32_t corner, uint32_t edge, uint32_t middle, int32_t depth, int32_t previous, int32_t position) {
  if (depth == 0) return corner == 0 && edge == 0 && middle == 0 ? record_solution(position) : 0;
  uint32_t corner_offset = corner * 10;
  uint32_t edge_offset = edge * 10;
  uint32_t middle_offset = middle * 10;
  for (uint32_t choice = 0; choice < allowed_two_count[previous]; choice++) {
    uint32_t index = allowed_two[previous][choice];
    int32_t move = phase_two_moves[index];
    int32_t face = move / 3;
    if (--remaining < 0 || --endpoint_remaining < 0) return 0;
    uint32_t next_corner = corner_two_moves[corner_offset + index];
    uint32_t next_middle = middle_moves[middle_offset + index];
    if (corner_middle[next_corner * 24 + next_middle] >= depth) continue;
    uint32_t next_edge = edge_moves[edge_offset + index];
    if (edge_middle[next_edge * 24 + next_middle] >= depth) continue;
    if (corner_edge[next_corner * 70 + permutation_combination[next_edge]] >= depth || edge_corner[next_edge * 70 + permutation_combination[next_corner]] >= depth) continue;
    if (corner_edge[inverse_permutation[next_corner] * 70 + inverse_combination[next_edge]] >= depth || edge_corner[inverse_permutation[next_edge] * 70 + inverse_combination[next_corner]] >= depth) continue;
    path[position] = move;
    if (search_two(next_corner, next_edge, next_middle, depth - 1, face, position + 1)) return 1;
  }
  return 0;
}

static int32_t finish(uint32_t corner) {
  endpoint_remaining = first_only ? INT64_MAX : endpoint_budget;
  int32_t upper = minimum(first_only ? 18 : phase_two_limit, best_length < 0 ? 18 : best_length - phase_one_depth - 1);
  if (corner_minimum[corner] > upper) return 0;
  for (int32_t position = 0; position < phase_one_depth; position++) multiply_cube(cube_stack[position], turns + path[position] * 40, cube_stack[position + 1]);
  const uint8_t *endpoint = cube_stack[phase_one_depth];
  uint32_t edge = permutation_index(endpoint + 16, 8);
  uint32_t middle = permutation_index(endpoint + 24, 4);
  int32_t lower = maximum(corner_middle[corner * 24 + middle], edge_middle[edge * 24 + middle]);
  lower = maximum(lower, corner_edge[corner * 70 + permutation_combination[edge]]);
  lower = maximum(lower, edge_corner[edge * 70 + permutation_combination[corner]]);
  lower = maximum(lower, corner_edge[inverse_permutation[corner] * 70 + inverse_combination[edge]]);
  lower = maximum(lower, edge_corner[inverse_permutation[edge] * 70 + inverse_combination[corner]]);
  for (int32_t depth = lower; depth <= upper && remaining >= 0 && endpoint_remaining >= 0; depth++) {
    if (search_two(corner, edge, middle, depth, 6, phase_one_depth)) return first_only;
  }
  return 0;
}

static int32_t search_one(uint32_t twist, uint32_t flip, uint32_t slice, uint32_t corner, int32_t depth, int32_t previous, int32_t position) {
  if (depth > 0 && depth < 5 && (twist | flip | slice) == 0) return 0;
  if (depth == 0) return twist == 0 && flip == 0 && slice == 0 && (position == 0 || !phase_two_member[path[position - 1]]) ? finish(corner) : 0;
  uint32_t twist_offset = twist * 18;
  uint32_t flip_offset = flip * 18;
  uint32_t slice_offset = slice * 18;
  uint32_t corner_offset = corner * 18;
  for (uint32_t choice = 0; choice < allowed_one_count[previous]; choice++) {
    int32_t move = allowed_one[previous][choice];
    int32_t face = move / 3;
    if (--remaining < 0) return 0;
    uint32_t next_slice = slice_moves[slice_offset + move];
    uint32_t next_twist = twist_moves[twist_offset + move];
    if (twist_slice[next_twist * 495 + next_slice] >= depth) continue;
    uint32_t next_flip = flip_moves[flip_offset + move];
    if (flip_slice[next_flip * 495 + next_slice] >= depth) continue;
    if (twist_flip[next_twist * 2048 + next_flip] >= depth) continue;
    if (depth == 10 && (phase_one_depth <= 12 ? lazy_bound(next_twist, next_flip, next_slice) : exact_bound(next_twist, next_flip, next_slice)) >= depth) continue;
    if (depth > 3 && depth <= (int32_t)exact_depth + 1 && exact_bound(next_twist, next_flip, next_slice) >= depth) continue;
    uint32_t next_corner = corner_moves[corner_offset + move];
    if (six_enabled && !first_only && phase_one_depth > 12) {
      int32_t allowance = best_length - position - 2;
      if (allowance < (int32_t)six_maximum_depth) {
        six_checked++;
        if (allowance < 0 || six_corner_bound(next_corner, next_twist) > (uint32_t)allowance) {
          six_rejected++;
          continue;
        }
      }
    }
    path[position] = move;
    if (search_one(next_twist, next_flip, next_slice, next_corner, depth - 1, face, position + 1)) return 1;
  }
  return 0;
}

int32_t solve_cube(uint32_t cube_address, uint32_t twist, uint32_t flip, uint32_t slice, uint32_t corner, int32_t budget, uint32_t incumbent_address, int32_t incumbent_length, int32_t minimum_depth, int32_t maximum_depth, int32_t endpoint_cap, int32_t phase_two_cap, int32_t balanced) {
  const uint8_t *cube = (const uint8_t *)(uintptr_t)cube_address;
  const uint8_t *incumbent = (const uint8_t *)(uintptr_t)incumbent_address;
  for (int32_t position = 0; position < 40; position++) cube_stack[0][position] = cube[position];
  best_length = incumbent_length;
  for (int32_t position = 0; position < incumbent_length; position++) best_moves[position] = incumbent[position];
  nodes_attempted = 0;
  endpoint_budget = endpoint_cap;
  phase_two_limit = phase_two_cap;
  remaining = INT64_MAX;
  endpoint_remaining = INT64_MAX;
  first_only = 1;
  int32_t initial = maximum(twist_slice[twist * 495 + slice], flip_slice[flip * 495 + slice]);
  initial = maximum(initial, twist_flip[twist * 2048 + flip]);
  initial = maximum(initial, exact_bound(twist, flip, slice));
  for (phase_one_depth = initial; phase_one_depth <= 12 && best_length < 0; phase_one_depth++) search_one(twist, flip, slice, corner, phase_one_depth, 6, 0);
  nodes_attempted = (uint32_t)(INT64_MAX - remaining);
  if (best_length < 0 || best_length <= 14) return best_length;
  first_only = 0;
  minimum_depth = maximum(initial, minimum_depth);
  if (minimum_depth > maximum_depth) return best_length;
  int32_t per_depth = balanced ? budget / (maximum_depth - minimum_depth + 1) : budget;
  remaining = per_depth;
  for (phase_one_depth = minimum_depth; phase_one_depth <= maximum_depth; phase_one_depth++) {
    if (balanced) remaining = per_depth;
    if (remaining < 0) break;
    int64_t before_search = remaining;
    search_one(twist, flip, slice, corner, phase_one_depth, 6, 0);
    nodes_attempted += (uint32_t)(before_search - remaining);
  }
  return best_length;
}

uint32_t solution_ptr(void) {
  return (uint32_t)(uintptr_t)best_moves;
}

uint32_t stats_nodes(void) {
  return nodes_attempted;
}

int32_t phase_two_bound(uint32_t corner, uint32_t edge, uint32_t middle) {
  int32_t bound = maximum(corner_middle[corner * 24 + middle], edge_middle[edge * 24 + middle]);
  bound = maximum(bound, corner_edge[corner * 70 + permutation_combination[edge]]);
  bound = maximum(bound, edge_corner[edge * 70 + permutation_combination[corner]]);
  bound = maximum(bound, corner_edge[inverse_permutation[corner] * 70 + inverse_combination[edge]]);
  return maximum(bound, edge_corner[inverse_permutation[edge] * 70 + inverse_combination[corner]]);
}

uint32_t lazy_nine_states(void) {
  return lazy_nine_count;
}

uint32_t lazy_ten_states(void) {
  return lazy_ten_count;
}
