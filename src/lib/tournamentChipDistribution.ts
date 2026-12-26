export interface TournamentChipAllocation {
  participantId: string;
  chips: number;
}

/**
 * Splits integer chips as evenly as possible.
 * The remainder rotates between participants in their stable roster order.
 */
export function allocateChipsEvenly(
  totalChips: number,
  participantIds: string[],
  rotationOffset = 0,
): TournamentChipAllocation[] | null {
  if (
    !Number.isSafeInteger(totalChips) ||
    totalChips < 0 ||
    !Number.isSafeInteger(rotationOffset) ||
    rotationOffset < 0 ||
    participantIds.some((id) => !id.trim()) ||
    new Set(participantIds).size !== participantIds.length
  ) {
    return null;
  }

  if (participantIds.length === 0) {
    return totalChips === 0 ? [] : null;
  }

  const baseShare = Math.floor(totalChips / participantIds.length);
  const remainder = totalChips % participantIds.length;
  const allocations = participantIds.map((participantId) => ({
    participantId,
    chips: baseShare,
  }));

  for (let index = 0; index < remainder; index += 1) {
    const recipientIndex = (rotationOffset + index) % participantIds.length;
    const allocation = allocations[recipientIndex];
    if (!allocation) return null;
    allocation.chips += 1;
  }

  return allocations;
}
