/**
 * Drag-sorting helpers for the engine order list. Row DOM order stays fixed;
 * business order changes are expressed through slots / translateY.
 */
export function computeEngineDomSlots(
  domIds: readonly string[],
  orderIds: readonly string[],
): number[] {
  const slotById = new Map<string, number>();
  orderIds.forEach((id, index) => slotById.set(id, index));
  return domIds.map((id, domIndex) => slotById.get(id) ?? domIndex);
}

/**
 * While dragging (from -> to), the slot an untouched row yields to. The
 * dragged row follows the pointer directly and does not call this helper.
 */
export function shiftedDragSlot(slot: number, from: number, to: number): number {
  if (from < to && slot > from && slot <= to) return slot - 1;
  if (from > to && slot >= to && slot < from) return slot + 1;
  return slot;
}
