/**
 * 拖动排序时，每一行在固定 DOM 顺序下的槽位计算。
 * 行 DOM 顺序固定不变，业务顺序变化只通过槽位/translateY 表现。
 */
export function computeEngineDomSlots(
  domIds: readonly string[],
  orderIds: readonly string[]
): number[] {
  const slotById = new Map<string, number>();
  orderIds.forEach((id, index) => slotById.set(id, index));
  return domIds.map((id, domIndex) => slotById.get(id) ?? domIndex);
}

/**
 * 拖动进行中（from → to）时，某个未拖动行应从原槽位让位到哪个槽位。
 * 被拖动行自己直接跟随手指，不调用本函数。
 */
export function shiftedDragSlot(
  slot: number,
  from: number,
  to: number
): number {
  'worklet';
  if (from < to && slot > from && slot <= to) return slot - 1;
  if (from > to && slot >= to && slot < from) return slot + 1;
  return slot;
}