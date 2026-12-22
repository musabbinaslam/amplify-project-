import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, UserMinus } from 'lucide-react-native';
import { colors, type Tone } from '@/theme';
import { Banner, Button, Chip, Field, KV, ListRow, Loading, Pill, Sheet, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { dateOnly, titleCase } from '@/lib/format';
import { toast } from '@/store/toast';
import { startOutbound } from '@/features/admin/desk/api';
import {
  agenciesKey,
  approveAgency,
  deleteAgency,
  getAgencyInvite,
  listAgencyMembers,
  lockAgencyCampaigns,
  patchAgency,
  rejectAgency,
  removeAgencyMember,
  touchAdmin,
  type AdminCampaign,
  type Agency,
  type AgencyMember,
  type AgencyStatus,
} from './api';
import { MiniLabel, useResetOn } from './parts';

export const AGENCY_TONE: Record<AgencyStatus, Tone> = { active: 'green', pending: 'yellow', suspended: 'red', rejected: 'neutral' };
export const agencyStatusLabel = (status: AgencyStatus) => titleCase(status);

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const ROLE_LABEL: Record<string, string> = { agency_admin: 'Agency admin', agency_agent: 'Agent' };

type Props = { agency: Agency | null; campaigns: AdminCampaign[]; visible: boolean; onClose: () => void };

/** One agency: review its application, change its status, and edit name, exclusive campaigns and members. */
export function AgencySheet({ agency, campaigns, visible, onClose }: Props) {
  const qc = useQueryClient();
  const id = agency?.id ?? '';
  const status = agency?.status ?? 'active';
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [locked, setLocked] = useState<string[]>([]);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  const savedLocked = agency?.lockedCampaignIds ?? [];
  const savedLockedKey = savedLocked.join(',');
  // Start from the saved values on open, and again after a save changes them.
  useResetOn(visible ? `${id}|${agency?.name ?? ''}|${savedLockedKey}` : null, () => {
    setName(agency?.name ?? '');
    setLocked(savedLockedKey ? savedLockedKey.split(',') : []);
    setRejecting(false);
    setReason('');
  });

  const members = useQuery({ queryKey: ['admin', 'agency-members', id], queryFn: () => listAgencyMembers(id), enabled: visible && !!id });
  const invite = useQuery({ queryKey: ['admin', 'agency-invite', id], queryFn: () => getAgencyInvite(id), enabled: visible && !!id && status === 'active' });

  if (!agency) return null;

  const app = agency.application;
  const founder = app?.founderName || 'The founder';
  const founderUid = agency.createdByUid || app?.founderUid;
  const verticals = Array.isArray(app?.verticals) ? app?.verticals.join(', ') : app?.verticals;
  const memberRows = members.data ?? [];
  const nameChanged = name.trim() !== agency.name && name.trim().length > 0;
  const lockedChanged = !sameSet(locked, savedLocked);
  const operable = status === 'active' || status === 'suspended';

  const run = async (key: string, work: () => Promise<unknown>, done: string, opts: { close?: boolean; fallback?: string } = {}) => {
    setBusy(key);
    try {
      await work();
      toast.success(done);
      void touchAdmin();
      await qc.invalidateQueries({ queryKey: agenciesKey });
      if (opts.close) onClose();
    } catch (err) {
      toast.error(errorMessage(err, opts.fallback ?? 'Could not save. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const onApprove = async () => {
    const again = status === 'rejected';
    if (!(await confirm(`${again ? 'Re-approve' : 'Approve'} ${agency.name}?`, `${agency.name} becomes an active agency. ${founder} is notified and can start inviting agents.`, again ? 'Re-approve' : 'Approve'))) return;
    await run('approve', () => approveAgency(id), `Approved ${agency.name}.`);
  };

  const onReject = async () => {
    const text = reason.trim();
    const body = text ? `${founder} is notified with your reason. You can re-approve this application later.` : `${founder} is notified without a reason. You can re-approve this application later.`;
    if (!(await confirm(`Reject ${agency.name}?`, body, 'Reject', true))) return;
    await run('reject', () => rejectAgency(id, text), `Rejected ${agency.name}.`);
  };

  const onSuspendToggle = async () => {
    const suspend = status !== 'suspended';
    const ok = suspend
      ? await confirm(`Suspend ${agency.name}?`, 'Members who are live are taken offline and cannot take calls until the agency is reactivated.', 'Suspend', true)
      : await confirm(`Reactivate ${agency.name}?`, 'Members can go live and take calls again.', 'Reactivate');
    if (!ok) return;
    await run('status', () => patchAgency(id, { status: suspend ? 'suspended' : 'active' }), suspend ? 'Agency suspended.' : 'Agency reactivated.');
  };

  const onDelete = async () => {
    if (!(await confirm(`Delete ${agency.name}?`, 'This cannot be undone. Its exclusive campaigns and phone routes go back to the platform.', 'Delete agency', true))) return;
    await run('delete', () => deleteAgency(id), 'Agency deleted.', { close: true, fallback: 'Could not delete this agency.' });
  };

  const onRemoveMember = async (m: AgencyMember) => {
    const who = m.name || m.email || 'this user';
    if (!(await confirm('Remove member', `Remove ${who} from ${agency.name}?`, 'Remove', true))) return;
    await run(`member:${m.uid}`, () => removeAgencyMember(id, m.uid), 'Member removed.');
    void members.refetch();
  };

  const onMessageFounder = async () => {
    if (!founderUid) return;
    setBusy('message');
    try {
      await startOutbound(founderUid, `Hi — this is CallsFlow reviewing your agency application for "${agency.name}". How can we help?`);
      onClose();
      router.push(`/admin/support/${founderUid}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not start the chat.'));
    } finally {
      setBusy(null);
    }
  };

  const copyInvite = async () => {
    const value = invite.data?.shareUrl || invite.data?.code;
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      toast.success('Invite link copied.');
    } catch {
      toast.error('Could not copy the invite link.');
    }
  };

  const anyBusy = busy !== null;

  return (
    <Sheet visible={visible} onClose={anyBusy ? () => {} : onClose} title={agency.name}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pill text={agencyStatusLabel(status)} tone={AGENCY_TONE[status]} dot />
        <T size={14} color={colors.sub} style={{ flex: 1 }} numberOfLines={1}>
          {[`${agency.agentCount ?? memberRows.length} member${(agency.agentCount ?? memberRows.length) === 1 ? '' : 's'}`, agency.createdAt ? `since ${dateOnly(agency.createdAt)}` : null].filter(Boolean).join(' · ')}
        </T>
      </View>

      {status === 'pending' ? (
        <Banner tone="yellow" text={`${founder} applied to run this agency. Approve to let them invite agents, or reject the application.`} />
      ) : status === 'rejected' ? (
        <Banner tone="red" text={`Rejected. ${agency.rejectReason ? `Reason: ${agency.rejectReason}` : 'No reason was given.'}`} />
      ) : null}

      {status === 'pending' || status === 'rejected' ? (
        <View style={{ gap: 10 }}>
          {rejecting ? (
            <>
              <Field label="Reason for rejecting" hint="Optional. The founder sees it." placeholder="Why is this application not approved?" value={reason} onChangeText={setReason} multiline maxLength={500} editable={!anyBusy} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button text="Cancel" kind="ghost" height={48} disabled={anyBusy} onPress={() => setRejecting(false)} style={{ flex: 1 }} />
                <Button text="Reject application" kind="danger" height={48} loading={busy === 'reject'} disabled={anyBusy} onPress={onReject} style={{ flex: 2 }} />
              </View>
            </>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {status === 'pending' ? <Button text="Reject" kind="ghost" height={48} disabled={anyBusy} onPress={() => setRejecting(true)} style={{ flex: 1 }} /> : null}
              <Button text={status === 'rejected' ? 'Re-approve' : 'Approve'} height={48} loading={busy === 'approve'} disabled={anyBusy} onPress={onApprove} style={{ flex: 2 }} />
            </View>
          )}
        </View>
      ) : null}

      {app ? (
        <View>
          <MiniLabel>Application</MiniLabel>
          <KV k="Founder" v={app.founderName || 'Not provided'} />
          <KV k="Email" v={app.founderEmail || 'Not provided'} />
          <KV k="Phone" v={app.phone || 'Not provided'} />
          <KV k="Website" v={app.website || 'Not provided'} />
          <KV k="Weekly spend" v={app.weeklySpend || 'Not provided'} />
          <KV k="Used inbound before" v={app.usedInbound || 'Not provided'} />
          <KV k="Verticals" v={verticals || 'Not provided'} />
          <KV k="Heard about us" v={app.hearAbout || 'Not provided'} />
          <KV k="Submitted" v={dateOnly(app.submittedAt) || 'Unknown'} last />
          {founderUid ? <Button text="Message the founder" kind="soft" height={48} loading={busy === 'message'} disabled={anyBusy} onPress={onMessageFounder} style={{ marginTop: 8 }} /> : null}
        </View>
      ) : null}

      {operable ? (
        <>
          <View style={{ gap: 8 }}>
            <Field label="Agency name" value={name} onChangeText={setName} maxLength={80} editable={!anyBusy} error={name.trim() ? null : 'Enter a name.'} />
            {nameChanged ? <Button text="Save name" height={48} loading={busy === 'name'} disabled={anyBusy} onPress={() => run('name', () => patchAgency(id, { name: name.trim() }), 'Agency renamed.')} /> : null}
          </View>

          <View style={{ gap: 8 }}>
            <MiniLabel>Exclusive campaigns</MiniLabel>
            <T size={14} color={colors.sub} lh={1.4}>
              Selected campaigns are reserved for this agency. Platform agents no longer receive their calls.
            </T>
            {campaigns.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {campaigns.map((c) => (
                  <Chip key={c.id} text={c.label} selected={locked.includes(c.id)} disabled={anyBusy} onPress={() => setLocked((cur) => (cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]))} />
                ))}
              </View>
            ) : (
              <T size={14} color={colors.sub}>
                Campaigns could not be loaded.
              </T>
            )}
            {lockedChanged ? <Button text="Save campaigns" height={48} loading={busy === 'lock'} disabled={anyBusy} onPress={() => run('lock', () => lockAgencyCampaigns(id, locked), 'Exclusive campaigns updated.')} /> : null}
          </View>
        </>
      ) : null}

      {status === 'active' && invite.data?.code ? (
        <View>
          <MiniLabel>Invite</MiniLabel>
          <KV
            k="Invite code"
            last
            v={
              <Pressable accessibilityRole="button" accessibilityLabel="Copy invite link" onPress={copyInvite} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                <T size={15} weight="600" tabular>
                  {invite.data.code}
                </T>
                <Copy size={16} color={colors.sub} />
              </Pressable>
            }
          />
        </View>
      ) : null}

      <View>
        <MiniLabel>Members</MiniLabel>
        {members.isLoading ? (
          <Loading label="Loading members" />
        ) : members.isError ? (
          <T size={14} color={colors.red} style={{ paddingVertical: 12 }}>
            Members could not be loaded.
          </T>
        ) : memberRows.length === 0 ? (
          <T size={14} color={colors.sub} style={{ paddingVertical: 12 }}>
            No members yet.
          </T>
        ) : (
          memberRows.map((m, i) => (
            <ListRow
              key={m.uid}
              title={m.name || m.email || m.uid}
              meta={[ROLE_LABEL[m.role ?? ''] ?? titleCase(m.role), m.name ? m.email : null].filter(Boolean).join(' · ')}
              height={60}
              last={i === memberRows.length - 1}
              trail={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${m.name || m.email || 'member'}`}
                  disabled={anyBusy}
                  onPress={() => onRemoveMember(m)}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: anyBusy ? 0.4 : 1 }}
                >
                  <UserMinus size={18} color={colors.red} />
                </Pressable>
              }
            />
          ))
        )}
      </View>

      {operable ? <Button text={status === 'suspended' ? 'Reactivate agency' : 'Suspend agency'} kind={status === 'suspended' ? 'primary' : 'danger'} height={48} loading={busy === 'status'} disabled={anyBusy} onPress={onSuspendToggle} /> : null}
      {memberRows.length === 0 && !members.isLoading && !members.isError ? <Button text="Delete agency" kind="ghost" height={48} loading={busy === 'delete'} disabled={anyBusy} onPress={onDelete} /> : null}
    </Sheet>
  );
}
