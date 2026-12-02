#include <stdint.h>

uint32_t build_pair(uint32_t first_address, uint32_t second_address, uint32_t distance_address,
                    uint32_t queue_address, uint32_t first_count, uint32_t second_count,
                    uint32_t move_count, uint32_t second_width) {
  const uint16_t *first_moves = (const uint16_t *)(uintptr_t)first_address;
  const uint16_t *second_wide = (const uint16_t *)(uintptr_t)second_address;
  const uint8_t *second_small = (const uint8_t *)(uintptr_t)second_address;
  uint8_t *distance = (uint8_t *)(uintptr_t)distance_address;
  uint32_t *queue = (uint32_t *)(uintptr_t)queue_address;
  uint32_t count = first_count * second_count;
  for (uint32_t index = 0; index < count; index++) distance[index] = 255;
  distance[0] = 0;
  queue[0] = 0;
  uint32_t head = 0;
  uint32_t tail = 1;
  while (head < tail) {
    uint32_t state = queue[head++];
    uint32_t first_offset = state / second_count * move_count;
    uint32_t second_offset = state % second_count * move_count;
    uint8_t next_depth = distance[state] + 1;
    for (uint32_t move = 0; move < move_count; move++) {
      uint32_t second = second_width == 2 ? second_wide[second_offset + move] : second_small[second_offset + move];
      uint32_t next = first_moves[first_offset + move] * second_count + second;
      if (distance[next] != 255) continue;
      distance[next] = next_depth;
      queue[tail++] = next;
    }
  }
  return tail;
}
