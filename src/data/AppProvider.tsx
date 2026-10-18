import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { combineCandidates } from '@/domain/combinePositions';
import type {
  AppNotification,
  Chitti,
  CreateChittiInput,
  ImportExistingChittiInput,
  InviteDraft,
  ManualPayoutOrderItem,
  PaymentMethod,
  PaymentProofUpload,
  PendingInvitation,
  SavedMemberContact,
  UserProfile,
} from '@/domain/types';
import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

type AppContextValue = {
  ready: boolean;
  currentUser: UserProfile | null;
  chittis: Chitti[];
  notifications: AppNotification[];
  pendingInvitations: PendingInvitation[];
  inviteLinks: Record<string, string>;
  savedContacts: SavedMemberContact[];
  signInGoogle: (inviteToken?: string) => Promise<void>;
  signOut: () => Promise<void>;
  createChitti: (input: CreateChittiInput) => Promise<string>;
  importExistingChitti: (input: ImportExistingChittiInput) => Promise<string>;
  redeemInvitation: (token?: string, invitationId?: string) => Promise<string>;
  regenerateInvitation: (invitationId: string) => Promise<string>;
  updateInvitation: (chittiId: string, invitationId: string, member: InviteDraft) => Promise<string>;
  addMemberInvitation: (chittiId: string, member: InviteDraft) => Promise<{ invitationId: string; token: string; lateJoin: boolean; shuffleReset: boolean }>;
  addImportedMemberInvitation: (chittiId: string, member: InviteDraft, payoutPosition: number) => Promise<{ invitationId: string; token: string; payoutPosition: number }>;
  addCoOwnerInvitation: (chittiId: string, source: ManualPayoutOrderItem, amountPaise: number, member: InviteDraft) => Promise<{ invitationId: string; token: string; payoutPosition: number; amountPaise: number }>;
  convertPendingChittiToExisting: (chittiId: string, completedMonths: number, order: ManualPayoutOrderItem[]) => Promise<void>;
  cancelChitti: (chittiId: string) => Promise<void>;
  combineExistingMembers: (chittiId: string, keepKey: string, moveKey: string, amountPaise: number) => Promise<void>;
  swapPayoutMonths: (chittiId: string, firstMemberId: string, secondMemberId: string) => Promise<void>;
  scheduleShuffle: (chittiId: string) => Promise<void>;
  runShuffle: (chittiId: string) => Promise<void>;
  voteShuffle: (chittiId: string, accepted: boolean, reason?: string) => Promise<void>;
  submitContribution: (chittiId: string, roundId: string, method: PaymentMethod, reference?: string, proof?: PaymentProofUpload) => Promise<void>;
  getPaymentProofUrl: (path: string) => Promise<string>;
  reviewContribution: (chittiId: string, roundId: string, contributionId: string, accepted: boolean) => Promise<void>;
  confirmPayout: (chittiId: string, roundId: string) => Promise<void>;
  confirmPayoutShare: (chittiId: string, roundId: string, payoutShareId: string) => Promise<void>;
  confirmPayoutAdjustment: (chittiId: string, roundId: string, adjustmentId: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  updateProfile: (changes: Pick<UserProfile, 'name' | 'phone' | 'avatarUri'>) => Promise<void>;
  reload: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | undefined>(undefined);

type AppState = {
  userId: string | null;
  users: UserProfile[];
  chittis: Chitti[];
  notifications: AppNotification[];
  pendingInvitations: PendingInvitation[];
};

const emptyState: AppState = { userId: null, users: [], chittis: [], notifications: [], pendingInvitations: [] };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<AppState>(emptyState);
  const [inviteLinks, setInviteLinks] = useState<Record<string, string>>({});
  const [savedContacts, setSavedContacts] = useState<SavedMemberContact[]>([]);

  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_app_snapshot');
    if (error) throw error;
    const snapshot = data as AppState;
    if (snapshot.users[0]?.role === 'admin') {
      const { data: contacts, error: contactsError } = await supabase.rpc('get_admin_contacts');
      if (contactsError) throw contactsError;
      setSavedContacts(contacts as unknown as SavedMemberContact[]);
    } else {
      setSavedContacts([]);
    }
    setState(snapshot);
  }, []);

  useEffect(() => {
    async function bootstrap() {
      const { data } = await supabase.auth.getSession();
      if (data.session) await reload();
      supabase.auth.onAuthStateChange((_event, session) => {
        if (session) void reload();
        else setState((current) => ({ ...current, userId: null }));
      });
      setReady(true);
    }
    void bootstrap();
  }, [reload]);

  useEffect(() => {
    if (!state.userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void reload(), 150);
    };
    const channel = supabase
      .channel(`private-app-updates:${state.userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${state.userId}` }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shuffle_runs' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shuffle_approvals' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rounds' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contributions' }, refreshSoon)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [reload, state.userId]);

  const callRpc = useCallback(async (rpcName: string, args: Record<string, unknown>) => {
    const { error } = await supabase.rpc(rpcName, args);
    if (error) throw error;
    await reload();
  }, [reload]);

  const signInGoogle = async (inviteToken?: string) => {
    const inviteRoute = inviteToken?.startsWith('invitation:')
      ? `/invite?invitation=${encodeURIComponent(inviteToken.slice('invitation:'.length))}`
      : inviteToken ? `/invite?token=${encodeURIComponent(inviteToken)}` : '/dashboard';
    const currentWebOrigin = typeof window === 'undefined' ? env.appUrl : window.location.origin;
    const redirectTo = Platform.OS === 'web'
      ? `${currentWebOrigin}${inviteRoute}`
      : Linking.createURL(inviteRoute.replace(/^\//, ''));
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
    if (error) throw error;
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setState((current) => ({ ...current, userId: null }));
  };

  const createChitti = async (input: CreateChittiInput) => {
    const { data, error } = await supabase.rpc('create_chitti', { input });
    if (error) throw error;
    const result = data as { chitti_id: string; invitations: { id: string; token: string }[] };
    setInviteLinks((current) => ({ ...current, ...Object.fromEntries(result.invitations.map((invite) => [invite.id, invite.token])) }));
    await reload();
    return String(result.chitti_id);
  };

  const importExistingChitti = async (input: ImportExistingChittiInput) => {
    const { data, error } = await supabase.rpc('import_existing_chitti', { input });
    if (error) throw error;
    const result = data as { chitti_id: string; invitations: { id: string; token: string }[] };
    setInviteLinks((current) => ({ ...current, ...Object.fromEntries(result.invitations.map((invite) => [invite.id, invite.token])) }));
    await reload();
    return String(result.chitti_id);
  };

  const redeemInvitation = async (token?: string, invitationId?: string) => {
    if (!state.userId) throw new Error('Sign in before accepting an invitation');
    const { data, error } = await supabase.rpc('redeem_invitation', { p_token: token || null, p_invitation_id: invitationId || null });
    if (error) throw error;
    await reload();
    return String(data);
  };

  const regenerateInvitation = async (invitationId: string) => {
    const { data, error } = await supabase.rpc('regenerate_invitation', { p_invitation_id: invitationId });
    if (error) throw error;
    const token = String(data);
    setInviteLinks((current) => ({ ...current, [invitationId]: token }));
    return token;
  };

  const addMemberInvitation = async (chittiId: string, member: InviteDraft) => {
    const { data, error } = await supabase.rpc('add_chitti_member_invitation', {
      p_chitti_id: chittiId,
      p_name: member.name,
      p_email: member.email,
      p_phone: member.phone,
    });
    if (error) throw error;
    const result = data as { invitation_id: string; token: string; late_join: boolean; shuffle_reset: boolean };
    setInviteLinks((current) => ({ ...current, [result.invitation_id]: result.token }));
    await reload();
    return { invitationId: result.invitation_id, token: result.token, lateJoin: result.late_join, shuffleReset: result.shuffle_reset };
  };

  const addImportedMemberInvitation = async (chittiId: string, member: InviteDraft, payoutPosition: number) => {
    const { data, error } = await supabase.rpc('add_imported_chitti_invitation', {
      p_chitti_id: chittiId,
      p_name: member.name,
      p_email: member.email,
      p_phone: member.phone,
      p_payout_position: payoutPosition,
    });
    if (error) throw error;
    const result = data as { invitation_id: string; token: string; payout_position: number };
    setInviteLinks((current) => ({ ...current, [result.invitation_id]: result.token }));
    await reload();
    return { invitationId: result.invitation_id, token: result.token, payoutPosition: result.payout_position };
  };

  const addCoOwnerInvitation = async (chittiId: string, owner: ManualPayoutOrderItem, amountPaise: number, member: InviteDraft) => {
    const { data, error } = await supabase.rpc('add_coowner_amount_invitation', {
      p_chitti_id: chittiId,
      p_source_member_id: owner.kind === 'member' ? owner.id : null,
      p_source_invitation_id: owner.kind === 'invitation' ? owner.id : null,
      p_amount_paise: amountPaise,
      p_name: member.name,
      p_email: member.email,
      p_phone: member.phone,
    });
    if (error) throw error;
    const result = data as { invitation_id: string; token: string; payout_position: number; amount_paise: number };
    setInviteLinks((current) => ({ ...current, [result.invitation_id]: result.token }));
    await reload();
    return {
      invitationId: result.invitation_id,
      token: result.token,
      payoutPosition: result.payout_position,
      amountPaise: result.amount_paise,
    };
  };

  const combineExistingMembers = async (chittiId: string, keepKey: string, moveKey: string, amountPaise: number) => {
    const chitti = state.chittis.find((item) => item.id === chittiId);
    if (!chitti || state.users.find((user) => user.id === state.userId)?.role !== 'admin') throw new Error('Administrator access required');
    const candidates = combineCandidates(chitti);
    const keep = candidates.find((item) => item.key === keepKey)!;
    const move = candidates.find((item) => item.key === moveKey)!;
    const { error } = await supabase.rpc('combine_existing_members', {
      p_chitti_id: chittiId, p_keep_kind: keep.kind, p_keep_id: keep.id,
      p_move_kind: move.kind, p_move_id: move.id, p_move_amount_paise: amountPaise,
      p_expected_count: chitti.memberCount, p_keep_position: keep.payoutPosition, p_move_position: move.payoutPosition,
    });
    if (error) throw error;
    await reload();
  };

  const convertPendingChittiToExisting = async (chittiId: string, completedMonths: number, order: ManualPayoutOrderItem[]) => {
    const { error } = await supabase.rpc('convert_pending_chitti_to_existing', {
      p_chitti_id: chittiId,
      p_completed_months: completedMonths,
      p_order: order,
    });
    if (error) throw error;
    await reload();
  };

  const cancelChitti = async (chittiId: string) => {
    const { error } = await supabase.rpc('cancel_chitti', { p_chitti_id: chittiId });
    if (error) throw error;
    await reload();
  };

  const updateInvitation = async (chittiId: string, invitationId: string, member: InviteDraft) => {
    const { data, error } = await supabase.rpc('update_invitation', {
      p_invitation_id: invitationId,
      p_name: member.name,
      p_email: member.email,
      p_phone: member.phone,
    });
    if (error) throw error;
    const result = data as { invitation_id: string; token: string };
    setInviteLinks((current) => ({ ...current, [result.invitation_id]: result.token }));
    await reload();
    return result.token;
  };

  const scheduleShuffle = (chittiId: string) =>
    callRpc('schedule_shuffle', { p_chitti_id: chittiId, p_starts_at: new Date().toISOString() });

  const runShuffle = (chittiId: string) =>
    callRpc('run_shuffle', { p_chitti_id: chittiId, p_idempotency_key: crypto.randomUUID() });

  const voteShuffle = (chittiId: string, accepted: boolean, reason?: string) =>
    callRpc('respond_to_shuffle', { p_chitti_id: chittiId, p_accepted: accepted, p_reason: reason ?? null });

  const submitContribution = async (chittiId: string, roundId: string, method: PaymentMethod, reference?: string, proof?: PaymentProofUpload) => {
    const contribution = state.chittis.find((item) => item.id === chittiId)?.rounds
      .find((round) => round.id === roundId)?.contributions.find((item) => item.memberId === state.userId);
    if (!contribution) throw new Error('Your contribution record is unavailable');
    let proofPath: string | null = null;
    if (proof) {
      const response = await fetch(proof.uri);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 5 * 1024 * 1024) throw new Error('Choose a payment photo smaller than 5 MB.');
      const requestedMime = proof.mimeType || response.headers.get('content-type') || '';
      const extensionFromName = proof.fileName?.split('.').pop()?.toLowerCase();
      const mime = requestedMime === 'image/png' || extensionFromName === 'png'
        ? 'image/png'
        : requestedMime === 'image/webp' || extensionFromName === 'webp'
          ? 'image/webp'
          : requestedMime === 'image/jpeg' || requestedMime === 'image/jpg' || extensionFromName === 'jpg' || extensionFromName === 'jpeg'
            ? 'image/jpeg'
            : '';
      if (!mime) throw new Error('Payment proof must be a JPEG, PNG, or WebP image.');
      const extension = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      proofPath = `${state.userId}/${contribution.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('payment-proofs').upload(proofPath, bytes, { contentType: mime, upsert: false });
      if (uploadError) throw uploadError;
    }
    const { error } = await supabase.rpc('submit_contribution', {
      p_round_id: roundId,
      p_method: method,
      p_reference: reference || null,
      p_proof_path: proofPath,
    });
    if (error) {
      if (proofPath) await supabase.storage.from('payment-proofs').remove([proofPath]);
      throw error;
    }
    await reload();
  };

  const getPaymentProofUrl = async (path: string) => {
    const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(path, 300);
    if (error) throw error;
    return data.signedUrl;
  };

  const reviewContribution = (chittiId: string, roundId: string, contributionId: string, accepted: boolean) =>
    callRpc('review_contribution', { p_contribution_id: contributionId, p_accepted: accepted });

  const confirmPayout = (chittiId: string, roundId: string) =>
    callRpc('confirm_payout', { p_round_id: roundId, p_reference: null });

  const confirmPayoutShare = (chittiId: string, roundId: string, payoutShareId: string) =>
    callRpc('confirm_payout_share', { p_payout_share_id: payoutShareId, p_reference: null });

  const confirmPayoutAdjustment = (chittiId: string, roundId: string, adjustmentId: string) =>
    callRpc('confirm_payout_adjustment', { p_adjustment_id: adjustmentId, p_reference: null });

  const swapPayoutMonths = (chittiId: string, firstMemberId: string, secondMemberId: string) =>
    callRpc('swap_payout_months', {
      p_chitti_id: chittiId,
      p_first_member_id: firstMemberId,
      p_second_member_id: secondMemberId,
    });

  const markNotificationRead = (id: string) => callRpc('mark_notification_read', { p_notification_id: id });

  const markAllNotificationsRead = async () => {
    const unread = state.notifications.filter((item) => item.userId === state.userId && !item.read);
    await Promise.all(unread.map((item) => supabase.rpc('mark_notification_read', { p_notification_id: item.id })));
    await reload();
  };

  const updateProfile = async (changes: Pick<UserProfile, 'name' | 'phone' | 'avatarUri'>) => {
    let avatarUrl = changes.avatarUri;
    if (avatarUrl && !avatarUrl.startsWith('http')) {
      const response = await fetch(avatarUrl);
      const bytes = await response.arrayBuffer();
      const extension = response.headers.get('content-type')?.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
      const path = `${state.userId}/avatar-${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('avatars').upload(path, bytes, { contentType: response.headers.get('content-type') ?? 'image/jpeg', upsert: true });
      if (uploadError) throw uploadError;
      avatarUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    }
    const { error } = await supabase.from('profiles').update({ display_name: changes.name, phone: changes.phone, avatar_url: avatarUrl }).eq('id', state.userId!);
    if (error) throw error;
    await reload();
  };

  const value: AppContextValue = {
    ready,
    currentUser: state.users.find((user) => user.id === state.userId) ?? null,
    chittis: state.chittis.filter((chitti) => chitti.members.some((member) => member.id === state.userId)),
    notifications: state.notifications.filter((item) => item.userId === state.userId),
    pendingInvitations: state.pendingInvitations ?? [],
    inviteLinks,
    savedContacts,
    signInGoogle, signOut, createChitti, importExistingChitti, redeemInvitation, regenerateInvitation, updateInvitation, addMemberInvitation,
    addImportedMemberInvitation, addCoOwnerInvitation, combineExistingMembers, convertPendingChittiToExisting, cancelChitti,
    swapPayoutMonths, scheduleShuffle, runShuffle, voteShuffle, submitContribution, getPaymentProofUrl, reviewContribution,
    confirmPayout, confirmPayoutShare, confirmPayoutAdjustment, markNotificationRead,
    markAllNotificationsRead, updateProfile, reload,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
