import { useState } from 'react';
import { View } from 'react-native';
import { colors } from '@/theme';
import { Banner, Button, Chip, Field, KV, SettingRow, Sheet, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { phone as formatPhone } from '@/lib/format';
import { toast } from '@/store/toast';
import { createRoute, deleteRoute, patchRoute, type AdminCampaign, type Agency, type PhoneRoute } from './api';
import { MiniLabel, useResetOn } from './parts';

/** Same rule as the server: 10 digits become +1…, anything else must already be E.164. */
export function normalizePhone(input: string): string | null {
  const raw = input.trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (raw.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}

/** Agency that holds a campaign exclusively, if any. Routes to it must carry that agency. */
export const campaignOwner = (campaignId: string, agencies: Agency[]) => agencies.find((a) => a.status !== 'rejected' && (a.lockedCampaignIds ?? []).includes(campaignId)) ?? null;

export type RouteProblem = null | { short: string; detail: string };

export function routeProblem(route: PhoneRoute, agencies: Agency[]): RouteProblem {
  const owner = campaignOwner(route.campaignId, agencies);
  if (owner && route.agencyId !== owner.id) {
    return route.agencyId
      ? { short: 'Wrong agency', detail: `This campaign is exclusive to ${owner.name}. Assign the route to ${owner.name} so its agents get the calls.` }
      : { short: 'Missing agency', detail: `This campaign is exclusive to ${owner.name}. Calls to this number will not reach its agents until the route is assigned to ${owner.name}.` };
  }
  if (route.agencyId && agencies.length && !agencies.some((a) => a.id === route.agencyId)) {
    return { short: 'Unknown agency', detail: 'The agency on this route no longer exists. Assign it to an agency or to the platform.' };
  }
  return null;
}

type Props = {
  visible: boolean;
  /** null = add a new route. */
  route: PhoneRoute | null;
  routes: PhoneRoute[];
  campaigns: AdminCampaign[];
  agencies: Agency[];
  onClose: () => void;
  onSaved: () => void;
};

/** Add a phone route, or change the agency / on-off state of an existing one. */
export function RouteSheet({ visible, route, routes, campaigns, agencies, onClose, onSaved }: Props) {
  const [number, setNumber] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [agencyId, setAgencyId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [tried, setTried] = useState(false);

  useResetOn(visible ? route?.id ?? 'new' : null, () => {
    setNumber('');
    setCampaignId(route?.campaignId ?? '');
    setAgencyId(route?.agencyId ?? null);
    setLabel(route?.label ?? '');
    setActive(route ? route.active !== false : true);
    setTried(false);
  });

  const selectable = agencies.filter((a) => a.status === 'active' || a.status === 'suspended' || a.id === route?.agencyId);
  const normalized = normalizePhone(number);
  const owner = campaignId ? campaignOwner(campaignId, agencies) : null;
  const campaignLabel = campaigns.find((c) => c.id === (route?.campaignId ?? campaignId))?.label ?? route?.campaignId ?? '';

  const phoneError = route ? null : !number.trim() ? 'Enter the phone number.' : !normalized ? 'Enter a 10-digit US number, or a full number starting with +.' : routes.some((r) => r.phoneE164 === normalized) ? 'A route for this number already exists.' : null;
  const campaignError = route || campaignId ? null : 'Choose a campaign.';
  const agencyError = owner && agencyId !== owner.id ? `${campaignLabel || 'This campaign'} is exclusive to ${owner.name}. Assign the route to ${owner.name}.` : null;
  const changed = route ? (route.agencyId ?? null) !== agencyId || (route.active !== false) !== active : true;
  const anyBusy = busy !== null;

  const save = async () => {
    setTried(true);
    if (phoneError || campaignError || agencyError) return;
    setBusy('save');
    try {
      if (route) {
        await patchRoute(route.id, { ...((route.agencyId ?? null) !== agencyId ? { agencyId } : null), ...((route.active !== false) !== active ? { active } : null) });
        toast.success('Route updated. Changes can take up to 5 minutes to apply.');
      } else {
        await createRoute({ phoneE164: normalized!, campaignId, agencyId, label: label.trim(), active });
        toast.success('Route created. It can take up to 5 minutes to start routing.');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save the route.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!route) return;
    if (!(await confirm(`Remove route for ${formatPhone(route.phoneE164)}?`, 'Calls to this number will no longer be routed to a campaign.', 'Remove', true))) return;
    setBusy('delete');
    try {
      await deleteRoute(route.id);
      toast.success('Route removed.');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not remove the route.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={anyBusy ? () => {} : onClose}
      title={route ? formatPhone(route.phoneE164) : 'Add route'}
      footer={
        <>
          <Button text={route ? 'Save changes' : 'Add route'} height={52} loading={busy === 'save'} disabled={anyBusy || !changed} onPress={save} />
          {route ? <Button text="Remove route" kind="ghost" height={48} loading={busy === 'delete'} disabled={anyBusy} onPress={remove} /> : null}
        </>
      }
    >
      {route ? (
        <View>
          <KV k="Number" v={route.phoneE164} />
          <KV k="Campaign" v={campaignLabel || 'Unknown'} />
          <KV k="Label" v={route.label || 'None'} last />
        </View>
      ) : (
        <>
          <Field
            label="Phone number"
            placeholder="+15551234567"
            keyboardType="phone-pad"
            autoComplete="off"
            value={number}
            onChangeText={setNumber}
            editable={!anyBusy}
            error={tried ? phoneError : null}
            hint={normalized ? `Will be saved as ${normalized}` : '10-digit US numbers get +1 added.'}
          />
          <View style={{ gap: 8 }}>
            <MiniLabel>Campaign</MiniLabel>
            {campaigns.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {campaigns.map((c) => (
                  <Chip key={c.id} text={c.label} selected={campaignId === c.id} disabled={anyBusy} onPress={() => setCampaignId(c.id)} />
                ))}
              </View>
            ) : (
              <T size={14} color={colors.red}>
                Campaigns could not be loaded. Close this and pull down to refresh.
              </T>
            )}
            {tried && campaignError ? (
              <T size={13} color={colors.red}>
                {campaignError}
              </T>
            ) : null}
          </View>
        </>
      )}

      <View style={{ gap: 8 }}>
        <MiniLabel>Agency</MiniLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip text="Platform (no agency)" selected={agencyId === null} disabled={anyBusy} onPress={() => setAgencyId(null)} />
          {selectable.map((a) => (
            <Chip key={a.id} text={a.name} selected={agencyId === a.id} disabled={anyBusy} onPress={() => setAgencyId(a.id)} />
          ))}
        </View>
        {agencyError ? <Banner tone={tried || route ? 'red' : 'yellow'} text={agencyError} /> : null}
      </View>

      {route ? null : <Field label="Label" placeholder="Optional, e.g. TV spot A" value={label} onChangeText={setLabel} maxLength={60} editable={!anyBusy} />}

      <SettingRow title="Active" sub={active ? 'Calls to this number are routed.' : 'Off. Calls to this number are not routed.'} value={active} onChange={setActive} disabled={anyBusy} />
    </Sheet>
  );
}
