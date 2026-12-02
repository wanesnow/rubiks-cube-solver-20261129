#include <stdint.h>

static uint32_t anytime_enabled;
static uint32_t early_corner_enabled;
void set_early_corner(uint32_t enabled) { early_corner_enabled = enabled; }
void set_anytime(uint32_t enabled) { anytime_enabled = enabled; }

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
static uint32_t exact_class_bases[2187];
static uint16_t exact_choice_masks[2187];
static uint32_t exact_slice_packed[495 * 16];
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
static uint32_t exact_sort_positions[65536];
static uint32_t exact_sorted_count;
uint32_t exact_sorted_states(void) { return exact_sorted_count; }

static void sort_exact_pass(const uint32_t *source, uint32_t *target, uint32_t count, uint32_t shift) {
  for (uint32_t bucket = 0; bucket < 65536; bucket++) exact_sort_positions[bucket] = 0;
  for (uint32_t position = 0; position < count; position++) exact_sort_positions[(source[position] >> shift) & 65535]++;
  uint32_t offset = 0;
  for (uint32_t bucket = 0; bucket < 65536; bucket++) {
    uint32_t frequency = exact_sort_positions[bucket];
    exact_sort_positions[bucket] = offset;
    offset += frequency;
  }
  for (uint32_t position = 0; position < count; position++) {
    uint32_t value = source[position];
    target[exact_sort_positions[(value >> shift) & 65535]++] = value;
  }
}

static void sort_exact_frontier(uint32_t head, uint32_t end) {
  uint32_t count = end - head;
  if (count < 65536 || end > exact_queue_capacity || count > exact_queue_capacity - end) return;
  uint32_t *frontier = exact_queue + head;
  uint32_t *scratch = exact_queue + end;
  sort_exact_pass(frontier, scratch, count, 0);
  sort_exact_pass(scratch, frontier, count, 16);
  exact_sorted_count += count;
}
typedef struct {
  uint32_t class_base;
  uint16_t maps[16];
  uint16_t count;
} ExactTransition;
static ExactTransition exact_transitions[168 * 18];
static uint16_t exact_flip_steps[18 * 16 * 2048];
static uint32_t exact_slice_steps[18 * 16 * 495];

static uint32_t prepare_exact_steps(uint32_t dense_size) {
  uint32_t classes = dense_size / 1013760;
  if (classes > 168 || classes * 1013760 != dense_size) return 0;
  for (uint32_t move = 0; move < 18; move++) {
    for (uint32_t symmetry = 0; symmetry < 16; symmetry++) {
      uint32_t mapping = move * 16 + symmetry;
      for (uint32_t flip = 0; flip < 2048; flip++) {
        uint32_t moved = flip_moves[flip * 18 + move];
        exact_flip_steps[mapping * 2048 + flip] = flip_symmetry[moved * 16 + symmetry];
      }
      for (uint32_t slice = 0; slice < 495; slice++) {
        uint32_t moved = slice_moves[slice * 18 + move];
        exact_slice_steps[mapping * 495 + slice] =
          (uint32_t)flip_correction[moved * 16 + symmetry] * 512 + slice_symmetry[moved * 16 + symmetry];
      }
    }
  }
  for (uint32_t representative = 0; representative < classes; representative++) {
    uint32_t twist_offset = exact_representatives[representative] * 18;
    for (uint32_t move = 0; move < 18; move++) {
      uint32_t twist = twist_moves[twist_offset + move];
      ExactTransition *transition = &exact_transitions[representative * 18 + move];
      transition->class_base = (uint32_t)twist_class[twist] * 1013760;
      transition->count = choice_offsets[twist + 1] - choice_offsets[twist];
      if (transition->count == 0 || transition->count > 16) return 0;
      for (uint32_t choice = 0; choice < transition->count; choice++) {
        transition->maps[choice] = move * 16 + choice_values[choice_offsets[twist] + choice];
      }
    }
  }
  return 1;
}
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
  for (uint32_t twist = 0; twist < 2187; twist++) {
    exact_class_bases[twist] = (uint32_t)twist_class[twist] * 1013760;
    uint32_t mask = 0;
    for (uint32_t choice = choice_offsets[twist]; choice < choice_offsets[twist + 1]; choice++) mask |= 1U << choice_values[choice];
    exact_choice_masks[twist] = mask;
  }
  for (uint32_t index = 0; index < 495 * 16; index++) exact_slice_packed[index] = (uint32_t)flip_correction[index] * 512 + slice_symmetry[index];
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
  uint32_t mask = exact_choice_masks[twist];
  uint32_t symmetry = __builtin_ctz(mask);
  uint32_t flip_offset = flip * 16;
  uint32_t slice_offset = slice * 16;
  uint32_t packed = exact_slice_packed[slice_offset + symmetry];
  uint32_t least = (uint32_t)(flip_symmetry[flip_offset + symmetry] ^ (packed >> 9)) * 495 + (packed & 511);
  mask &= mask - 1;
  while (mask) {
    symmetry = __builtin_ctz(mask);
    packed = exact_slice_packed[slice_offset + symmetry];
    uint32_t coordinate = (uint32_t)(flip_symmetry[flip_offset + symmetry] ^ (packed >> 9)) * 495 + (packed & 511);
    if (coordinate < least) least = coordinate;
    mask &= mask - 1;
  }
  return exact_class_bases[twist] + least;
}

uint32_t packed_index_value(uint32_t twist, uint32_t flip, uint32_t slice) {
  return exact_index(twist, flip, slice);
}

uint32_t verify_index_metadata(void) {
  uint32_t checked = 0;
  for (uint32_t twist = 0; twist < 2187; twist++) {
    uint32_t mask = 0;
    for (uint32_t choice = choice_offsets[twist]; choice < choice_offsets[twist + 1]; choice++) mask |= 1U << choice_values[choice];
    if (mask == 0 || exact_choice_masks[twist] != mask || exact_class_bases[twist] != (uint32_t)twist_class[twist] * 1013760) return 0;
    checked++;
  }
  for (uint32_t index = 0; index < 495 * 16; index++) {
    if ((exact_slice_packed[index] & 511) != slice_symmetry[index] || (exact_slice_packed[index] >> 9) != flip_correction[index]) return 0;
    checked++;
  }
  return checked;
}

static uint32_t exact_code(uint32_t twist, uint32_t flip, uint32_t slice) {
  uint32_t index = exact_index(twist, flip, slice);
  return (exact_distances[index >> 2] >> ((index & 3) * 2)) & 3;
}

static int32_t exact_bound(uint32_t twist, uint32_t flip, uint32_t slice) {
  uint32_t code = exact_code(twist, flip, slice);
  if (code == 3) return 10;
  int32_t lower = maximum(twist_slice[twist * 495 + slice], flip_slice[flip * 495 + slice]);
  lower = maximum(lower, twist_flip[twist * 2048 + flip]);
  if (lower >= 7) return lower + (code + 3 - lower % 3) % 3;
  int32_t count = 0;
  while ((twist | flip | slice) != 0) {
    uint32_t target = (code + 2) % 3;
    uint32_t move;
    for (move = 0; move < 18; move++) {
      uint32_t next_twist = twist_moves[twist * 18 + move];
      uint32_t next_flip = flip_moves[flip * 18 + move];
      uint32_t next_slice = slice_moves[slice * 18 + move];
      if (exact_code(next_twist, next_flip, next_slice) != target) continue;
      twist = next_twist;
      flip = next_flip;
      slice = next_slice;
      code = target;
      count++;
      break;
    }
    if (move == 18 || count > 9) return 0;
  }
  return count;
}

static const int8_t joint_steps[33] = { 0, 1, -1, 0, 1, 2, 3, 1, 2, 3, 4, 2, 3, 4, 5, 6, 4, 5, 6, 7, 5, 6, 7, 8, 9, 7, 8, 9, 10, 8, 9, 10, 11 };

uint32_t verify_exact_steps(void) {
  for (int32_t parent = 0; parent < 11; parent++) {
    for (int32_t code = 0; code < 3; code++) {
      int32_t delta = (code + 3 - parent % 3) % 3;
      if (joint_steps[parent * 3 + code] != parent + (delta == 2 ? -1 : delta)) return 0;
    }
  }
  return 33;
}

static int32_t exact_child(uint32_t twist, uint32_t flip, uint32_t slice, int32_t parent) {
  uint32_t code = exact_code(twist, flip, slice);
  if (code == 3) return 10;
  return joint_steps[parent * 3 + code];
}

int32_t exact_distance_bound(uint32_t twist, uint32_t flip, uint32_t slice) {
  return exact_bound(twist, flip, slice);
}

int32_t exact_distance_child(uint32_t twist, uint32_t flip, uint32_t slice, int32_t parent) {
  return exact_child(twist, flip, slice, parent);
}

uint32_t verify_exact_residues(uint32_t reference_address, uint32_t dense_size) {
  const uint8_t *reference = (const uint8_t *)(uintptr_t)reference_address;
  for (uint32_t index = 0; index < dense_size; index++) {
    uint32_t distance = (reference[index >> 1] >> ((index & 1) * 4)) & 15;
    uint32_t expected = distance == 15 ? 3 : distance % 3;
    uint32_t actual = (exact_distances[index >> 2] >> ((index & 3) * 2)) & 3;
    if (actual != expected) return 0;
  }
  return dense_size;
}

uint32_t verify_exact_short(uint32_t reference_address, uint32_t dense_size) {
  const uint8_t *reference = (const uint8_t *)(uintptr_t)reference_address;
  uint32_t checked = 0;
  for (uint32_t index = 0; index < dense_size; index++) {
    uint32_t distance = (reference[index >> 1] >> ((index & 1) * 4)) & 15;
    if (distance > 6) continue;
    uint32_t slice = index % 495;
    uint32_t pair = index / 495;
    uint32_t flip = pair % 2048;
    uint32_t twist = exact_representatives[pair / 2048];
    if (exact_bound(twist, flip, slice) != (int32_t)distance) return 0;
    for (uint32_t move = 0; move < 18; move++) {
      uint32_t next_twist = twist_moves[twist * 18 + move];
      uint32_t next_flip = flip_moves[flip * 18 + move];
      uint32_t next_slice = slice_moves[slice * 18 + move];
      uint32_t next_index = exact_index(next_twist, next_flip, next_slice);
      uint32_t expected = (reference[next_index >> 1] >> ((next_index & 1) * 4)) & 15;
      if (expected == 15) expected = 10;
      if (exact_child(next_twist, next_flip, next_slice, distance) != (int32_t)expected) return 0;
    }
    checked++;
  }
  return checked;
}

__attribute__((noinline)) static uint32_t expand_exact_node(uint32_t index, uint32_t depth) {
  uint8_t *distances = (uint8_t *)(uintptr_t)exact_distances;
  uint32_t slice = index % 495;
  uint32_t pair = index / 495;
  uint32_t flip = pair % 2048;
  const ExactTransition *transitions = &exact_transitions[(pair / 2048) * 18];
  for (uint32_t move = 0; move < 18; move++) {
    const ExactTransition *transition = &transitions[move];
    uint32_t least = UINT32_MAX;
    for (uint32_t choice = 0; choice < transition->count; choice++) {
      uint32_t mapping = transition->maps[choice];
      uint32_t packed_slice = exact_slice_steps[mapping * 495 + slice];
      uint32_t mapped_flip = exact_flip_steps[mapping * 2048 + flip] ^ (packed_slice >> 9);
      uint32_t coordinate = mapped_flip * 495 + (packed_slice & 511);
      if (coordinate < least) least = coordinate;
    }
    uint32_t next = transition->class_base + least;
    uint32_t address = next >> 2;
    uint32_t shift = (next & 3) * 2;
    if (((distances[address] >> shift) & 3) != 3) continue;
    distances[address] = (distances[address] & ~(3U << shift)) | ((depth % 3) << shift);
    exact_histogram[depth]++;
    exact_count++;
    if (depth < exact_depth) {
      if (exact_tail == exact_queue_capacity) return 0;
      exact_queue[exact_tail++] = next;
    }
  }
  return 1;
}

static void record_exact_final(uint32_t next, uint32_t depth, uint32_t residue) {
  uint32_t address = next >> 2;
  uint32_t shift = (next & 3) * 2;
  if (((exact_distances[address] >> shift) & 3) != 3) return;
  exact_distances[address] = (exact_distances[address] & ~(3U << shift)) | (residue << shift);
  exact_histogram[depth]++;
  exact_count++;
}

static void expand_exact_final_blocks(uint32_t head, uint32_t end, uint32_t depth) {
  uint32_t residue = depth % 3;
  for (uint32_t position = head; position < end; position++) {
    uint32_t index = exact_queue[position];
    uint32_t pair = index / 495;
    exact_queue[position] = (pair / 2048 << 20) | (pair % 2048 << 9) | (index % 495);
  }
  while (head < end) {
    uint32_t class_index = exact_queue[head] >> 20;
    uint32_t block_end = head + 1;
    while (block_end < end && exact_queue[block_end] >> 20 == class_index) block_end++;
    const ExactTransition *transitions = &exact_transitions[class_index * 18];
    for (uint32_t move = 0; move < 18; move++) {
      const ExactTransition *transition = &transitions[move];
      if (transition->count == 1) {
        uint32_t mapping = transition->maps[0];
        const uint16_t *flip_steps = exact_flip_steps + mapping * 2048;
        const uint32_t *slice_steps = exact_slice_steps + mapping * 495;
        for (uint32_t position = head; position < block_end; position++) {
          uint32_t index = exact_queue[position];
          uint32_t packed_slice = slice_steps[index & 511];
          uint32_t mapped_flip = flip_steps[index >> 9 & 2047] ^ (packed_slice >> 9);
          uint32_t next = transition->class_base + mapped_flip * 495 + (packed_slice & 511);
          record_exact_final(next, depth, residue);
        }
      } else {
        for (uint32_t position = head; position < block_end; position++) {
          uint32_t index = exact_queue[position];
          uint32_t slice = index & 511;
          uint32_t flip = index >> 9 & 2047;
          uint32_t least = UINT32_MAX;
          for (uint32_t choice = 0; choice < transition->count; choice++) {
            uint32_t mapping = transition->maps[choice];
            uint32_t packed_slice = exact_slice_steps[mapping * 495 + slice];
            uint32_t mapped_flip = exact_flip_steps[mapping * 2048 + flip] ^ (packed_slice >> 9);
            uint32_t coordinate = mapped_flip * 495 + (packed_slice & 511);
            if (coordinate < least) least = coordinate;
          }
          record_exact_final(transition->class_base + least, depth, residue);
        }
      }
    }
    head = block_end;
  }
}

uint32_t build_exact(uint32_t representative_address, uint32_t dense_size, uint32_t queue_address, uint32_t queue_capacity) {
  exact_representatives = (const uint16_t *)(uintptr_t)representative_address;
  exact_queue = (uint32_t *)(uintptr_t)queue_address;
  exact_queue_capacity = queue_capacity;
  if (exact_depth != 9 || !prepare_exact_steps(dense_size)) return 0;
  uint8_t *distances = (uint8_t *)(uintptr_t)exact_distances;
  for (uint32_t address = 0; address < (dense_size + 3) / 4; address++) distances[address] = 255;
  for (uint32_t depth = 0; depth < 16; depth++) exact_histogram[depth] = 0;
  distances[0] = 252;
  exact_histogram[0] = 1;
  exact_queue[0] = 0;
  uint32_t head = 0;
  exact_tail = 1;
  exact_count = 1;
  exact_sorted_count = 0;
  for (uint32_t depth = 1; depth <= exact_depth; depth++) {
    uint32_t layer_end = exact_tail;
    if (depth == exact_depth && depth >= 9) sort_exact_frontier(head, layer_end);
    if (depth == exact_depth && exact_sorted_count == layer_end - head) {
      expand_exact_final_blocks(head, layer_end, depth);
      head = layer_end;
      continue;
    }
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

static const uint32_t *full_mapping;
static const uint16_t *full_twists;
static const uint8_t *full_data;
static uint32_t full_limit;
static uint32_t full_checked;
static uint32_t full_rejected;

void configure_full(uint32_t map_address, uint32_t twist_address, uint32_t data_address, uint32_t limit) {
  full_mapping = (const uint32_t *)(uintptr_t)map_address;
  full_twists = (const uint16_t *)(uintptr_t)twist_address;
  full_data = (const uint8_t *)(uintptr_t)data_address;
  full_limit = limit;
}

uint32_t mod_residue(uint32_t corner, uint32_t twist) {
  uint32_t mapped = full_mapping[corner];
  uint32_t transformed = full_twists[twist * 16 + (mapped & 15)];
  uint32_t code = (full_data[(mapped >> 10) * 547 + (transformed >> 2)] >> ((transformed & 3) * 2)) & 3;
  return (mapped >> (4 + code * 2)) & 3;
}

int32_t mod_child(uint32_t corner, uint32_t twist, int32_t parent) {
  int32_t delta = (mod_residue(corner, twist) + 3 - parent % 3) % 3;
  return parent + (delta == 2 ? -1 : delta);
}

int32_t mod_root(uint32_t corner, uint32_t twist) {
  int32_t count = 0;
  while ((corner | twist) != 0) {
    uint32_t target = (mod_residue(corner, twist) + 2) % 3;
    uint32_t move;
    for (move = 0; move < 18; move++) {
      uint32_t next_corner = corner_moves[corner * 18 + move];
      uint32_t next_twist = twist_moves[twist * 18 + move];
      if (mod_residue(next_corner, next_twist) != target) continue;
      corner = next_corner;
      twist = next_twist;
      break;
    }
    if (move == 18 || ++count > 11) return -1;
  }
  return count;
}

uint32_t full_checks(void) { return full_checked; }
uint32_t full_rejections(void) { return full_rejected; }

static int32_t search_one(uint32_t twist, uint32_t flip, uint32_t slice, uint32_t corner, int32_t depth, int32_t previous, int32_t position, int32_t goal, int32_t joint_bound) {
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
    int32_t next_joint = depth > 3 ? exact_child(next_twist, next_flip, next_slice, joint_bound) : 0;
    if (depth > 3 && next_joint >= depth) continue;
    uint32_t next_corner = corner_moves[corner_offset + move];
    int32_t next_goal = goal;
    if (full_limit && !first_only && (phase_one_depth > 12 || early_corner_enabled)) {
      next_goal = mod_child(next_corner, next_twist, goal);
      int32_t allowance = best_length - position - 2;
      if (allowance < (int32_t)full_limit) {
        full_checked++;
        if (allowance < 0 || next_goal > allowance) {
          full_rejected++;
          continue;
        }
      }
    }
    path[position] = move;
    if (search_one(next_twist, next_flip, next_slice, next_corner, depth - 1, face, position + 1, next_goal, next_joint)) return 1;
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
  int32_t initial_joint = exact_bound(twist, flip, slice);
  initial = maximum(initial, initial_joint);
  for (phase_one_depth = initial; phase_one_depth <= 12 && best_length < 0; phase_one_depth++) search_one(twist, flip, slice, corner, phase_one_depth, 6, 0, 0, initial_joint);
  nodes_attempted = (uint32_t)(INT64_MAX - remaining);
  if (best_length < 0 || best_length <= 14) return best_length;
  first_only = 0;
  minimum_depth = maximum(initial, minimum_depth);
  if (minimum_depth > maximum_depth) return best_length;
  int32_t root_goal = (maximum_depth > 12 || early_corner_enabled) ? mod_root(corner, twist) : 0;
  int32_t per_depth = balanced ? budget / (maximum_depth - minimum_depth + 1) : budget;
  remaining = per_depth;
  for (phase_one_depth = minimum_depth; phase_one_depth <= maximum_depth; phase_one_depth++) {
    if (balanced) remaining = per_depth;
    if (remaining < 0) break;
    int64_t before_search = remaining;
    int32_t prior_length;
    do {
      prior_length = best_length;
      search_one(twist, flip, slice, corner, phase_one_depth, 6, 0, root_goal, initial_joint);
    } while (anytime_enabled && phase_one_depth > 12 && best_length > 14 && best_length < prior_length && remaining >= 0);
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

static void full_permutation_of(uint32_t index, uint8_t *permutation) {
  static const uint32_t factorial[8] = {1, 1, 2, 6, 24, 120, 720, 5040};
  uint8_t available[8] = {0, 1, 2, 3, 4, 5, 6, 7};
  for (uint32_t position = 0; position < 8; position++) {
    uint32_t size = factorial[7 - position];
    uint32_t digit = index / size;
    index %= size;
    permutation[position] = available[digit];
    for (uint32_t later = digit; later < 7 - position; later++) available[later] = available[later + 1];
  }
}

uint32_t build_full_maps(uint32_t mapping_address, uint32_t twist_address, uint32_t map_address, uint32_t determinant_address, uint32_t symbol_address) {
  uint32_t *mapping = (uint32_t *)(uintptr_t)mapping_address;
  uint16_t *twist_map = (uint16_t *)(uintptr_t)twist_address;
  const uint8_t *maps = (const uint8_t *)(uintptr_t)map_address;
  const uint8_t *determinants = (const uint8_t *)(uintptr_t)determinant_address;
  const uint8_t *symbols = (const uint8_t *)(uintptr_t)symbol_address;
  uint32_t classes = 0;
  uint8_t permutation[8];
  uint8_t mapped[8];
  for (uint32_t index = 0; index < 40320; index++) {
    full_permutation_of(index, permutation);
    uint32_t least = UINT32_MAX;
    uint32_t selected = 0;
    for (uint32_t symmetry = 0; symmetry < 16; symmetry++) {
      const uint8_t *transform = maps + symmetry * 8;
      for (uint32_t position = 0; position < 8; position++) mapped[transform[position]] = transform[permutation[position]];
      uint32_t coordinate = permutation_index(mapped, 8);
      if (coordinate < least) {
        least = coordinate;
        selected = symmetry;
      }
    }
    uint32_t row = least == index ? classes++ : mapping[least] >> 10;
    mapping[index] = (row << 10) | ((uint32_t)symbols[row] << 4) | selected;
  }
  uint8_t orientations[8];
  for (uint32_t twist = 0; twist < 2187; twist++) {
    uint32_t value = twist;
    uint32_t sum = 0;
    for (int32_t position = 6; position >= 0; position--) {
      orientations[position] = value % 3;
      value /= 3;
      sum += orientations[position];
    }
    orientations[7] = (3 - sum % 3) % 3;
    for (uint32_t symmetry = 0; symmetry < 16; symmetry++) {
      const uint8_t *transform = maps + symmetry * 8;
      for (uint32_t position = 0; position < 8; position++) mapped[transform[position]] = determinants[symmetry] ? orientations[position] : (3 - orientations[position]) % 3;
      uint32_t coordinate = 0;
      for (uint32_t position = 0; position < 7; position++) coordinate = coordinate * 3 + mapped[position];
      twist_map[twist * 16 + symmetry] = coordinate;
    }
  }
  return classes;
}
