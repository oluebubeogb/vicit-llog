/**
 * v35: synced gate pairs (e.g. North + South drive-in gates, Main + General building entrances).
 * Gates with the same site + checkpoint number form one pair; a guest may exit at either gate of the
 * pair they entered through — unless belongings are still held at the entry gate. Then only that
 * gate can release them, so exit elsewhere is blocked.
 */
export type HeldItem = { description: string; gateId: string; gateName: string };

/** Returns the block message for an exit at `exitGateId`, or null when the exit may proceed. */
export function pairExitBlock(held: HeldItem[], exitGateId: string): string | null {
  if (!held.length) return null;
  const elsewhere = held.find((h) => h.gateId !== exitGateId);
  if (elsewhere) return `Belongings held at ${elsewhere.gateName}. Exit there, or return the items first.`;
  const here = held[0];
  return `Return "${here.description}" held at ${here.gateName} before exit.`;
}

/** Only the gate holding an item may return or seize it (not its pair). */
export function canReleaseAt(heldGateId: string, officerGateIds: string[]): boolean {
  return officerGateIds.includes(heldGateId);
}
