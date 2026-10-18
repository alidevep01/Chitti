import { describe, expect, it } from 'vitest';
import { canCombinePositions, combineCandidates, movableCombineCandidates } from './combinePositions';
import type { Chitti } from './types';

const base: Chitti = {
  id: 'test', name: 'Test', monthlyAmountPaise: 2000000, memberCount: 4,
  startDate: '2026-01-01', firstDueDate: '2026-01-31', endDate: '2026-04-30', dueDay: 31,
  upiId: 'admin@test', payeeName: 'Admin', status: 'inviting', isImported: true, createdAt: '', rounds: [],
  members: [1, 2, 3].map((p) => ({ id: `m${p}`, name: `Member ${p}`, email: `m${p}@test.com`, phone: '9000000000', joined: true, isAdmin: p === 1, approval: 'accepted', payoutPosition: p })),
  invitations: [{ id: 'i4', name: 'Invited', email: 'i4@test.com', phone: '9000000000', status: 'pending', payoutPosition: 4 }],
};
const reservedByMember2: Chitti = {
  ...base,
  invitations: [{ ...base.invitations![0]!, coOwnerSourceMemberId: 'm2', coOwnerAmountPaise: 500000 }],
};

describe('canCombinePositions', () => {
  it('allows an imported, unstarted chitti with more than two members', () => {
    expect(canCombinePositions(base)).toBe(true);
  });
  it('blocks started, history-bearing, too-small and non-imported chittis', () => {
    expect(canCombinePositions({ ...base, status: 'active' })).toBe(false);
    expect(canCombinePositions({ ...base, importedCompletedMonths: 1 })).toBe(false);
    expect(canCombinePositions({ ...base, memberCount: 2 })).toBe(false);
    expect(canCombinePositions({ ...base, isImported: false })).toBe(false);
    expect(canCombinePositions({ ...base, rounds: [{} as never] })).toBe(false);
  });
});

describe('combineCandidates', () => {
  it('lists joined members and pending invitations as shared-position sources', () => {
    expect(combineCandidates(base).map((candidate) => candidate.key))
      .toEqual(['member:m1', 'member:m2', 'member:m3', 'invitation:i4']);
    expect(combineCandidates(base).every((candidate) => candidate.availableAmountPaise === base.monthlyAmountPaise)).toBe(true);
  });
  it('returns nothing when positions cannot yet be combined', () => {
    expect(combineCandidates({ ...base, status: 'active' })).toEqual([]);
  });
  it('deducts pending co-owner reservations from the source amount', () => {
    const source = combineCandidates(reservedByMember2).find((candidate) => candidate.key === 'member:m2');
    expect(source?.availableAmountPaise).toBe(1500000);
  });
  it('hides a source whose remaining amount is one paise or less', () => {
    const nearlyFull: Chitti = {
      ...base,
      invitations: [{ ...base.invitations![0]!, coOwnerSourceMemberId: 'm2', coOwnerAmountPaise: base.monthlyAmountPaise - 1 }],
    };
    expect(combineCandidates(nearlyFull).some((candidate) => candidate.key === 'member:m2')).toBe(false);
  });
});

describe('movableCombineCandidates', () => {
  it('offers every single-owner position holding the full amount', () => {
    expect(movableCombineCandidates(base).map((candidate) => candidate.key))
      .toEqual(['member:m1', 'member:m2', 'member:m3', 'invitation:i4']);
  });
  it('excludes a position whose amount was partly shared', () => {
    expect(movableCombineCandidates(reservedByMember2).some((candidate) => candidate.key === 'member:m2')).toBe(false);
    expect(movableCombineCandidates(reservedByMember2).some((candidate) => candidate.key === 'member:m3')).toBe(true);
  });
  it('excludes a position occupied by more than one person', () => {
    const twoAtPositionTwo: Chitti = {
      ...base,
      members: [...base.members, { ...base.members[1]!, id: 'm5', email: 'm5@test.com' }],
    };
    expect(movableCombineCandidates(twoAtPositionTwo).some((candidate) => candidate.key === 'member:m5')).toBe(false);
    expect(movableCombineCandidates(twoAtPositionTwo).some((candidate) => candidate.key === 'member:m2')).toBe(false);
  });
});
