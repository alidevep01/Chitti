import type { Chitti } from './types';
import { sharedPositionSources } from './sharedPositions';

export function canCombinePositions(chitti: Chitti) {
  return chitti.isImported && chitti.status === 'inviting' && chitti.rounds.length === 0
    && !chitti.importedCompletedMonths && chitti.memberCount > 2;
}

export function combineCandidates(chitti: Chitti) {
  if (!canCombinePositions(chitti)) return [];
  return sharedPositionSources(chitti);
}

export function movableCombineCandidates(chitti: Chitti) {
  return combineCandidates(chitti).filter((owner) => {
    const occupants = chitti.members.filter((m) => m.payoutPosition === owner.payoutPosition).length
      + (chitti.invitations ?? []).filter((i) => i.status === 'pending' && i.payoutPosition === owner.payoutPosition).length;
    return occupants === 1 && owner.availableAmountPaise === chitti.monthlyAmountPaise;
  });
}
