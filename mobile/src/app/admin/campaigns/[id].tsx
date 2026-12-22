import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Link2 } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Button, Card, ErrorState, Field, Loading, Pill, Screen, SettingRow, T, TopBar, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { toast } from '@/store/toast';
import { deleteCampaign, saveCampaign, setCampaignPaused, useCampaignControls, useOverview } from '@/features/admin/core/api';
import { copyText } from '@/features/admin/core/CallLogSheet';
import { ReasonSheet } from '@/features/admin/core/ReasonSheet';
import type { AdminCampaign } from '@/features/admin/core/types';

const ID_PATTERN = /^[a-z0-9_]+$/;

/** Create (`/admin/campaigns/new`) or edit a campaign. Same fields and rules as the website's campaign editor. */
export default function AdminCampaignEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const overview = useOverview();
  const controls = useCampaignControls();
  const campaign = overview.data?.campaigns.find((c) => c.id === id);
  const title = isNew ? 'Add campaign' : 'Edit campaign';

  if (!isNew && !campaign) {
    return (
      <Screen>
        <TopBar title={title} />
        {overview.isLoading ? (
          <Loading label="Loading campaign" />
        ) : overview.isError ? (
          <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />
        ) : (
          <ErrorState message="This campaign no longer exists." />
        )}
      </Screen>
    );
  }

  const control = campaign ? controls.data?.[campaign.id] : undefined;
  return (
    <CampaignForm
      key={campaign?.id ?? 'new'}
      title={title}
      campaign={campaign ?? null}
      paused={Boolean(control?.paused || campaign?.paused)}
      pauseReason={control?.reason || campaign?.pauseReason || ''}
      liveAgents={campaign ? Number(overview.data?.byCampaign?.[campaign.id] ?? 0) : 0}
      existingIds={(overview.data?.campaigns ?? []).map((c) => c.id)}
    />
  );
}

type FormProps = { title: string; campaign: AdminCampaign | null; paused: boolean; pauseReason: string; liveAgents: number; existingIds: string[] };

function CampaignForm({ title, campaign, paused, pauseReason, liveAgents, existingIds }: FormProps) {
  const isEdit = Boolean(campaign);
  const [id, setId] = useState(campaign?.id ?? '');
  const [label, setLabel] = useState(campaign?.label ?? '');
  const [price, setPrice] = useState(campaign ? String(campaign.price ?? '') : '');
  const [buffer, setBuffer] = useState(campaign ? String(campaign.buffer ?? '') : '');
  const [isRaw, setIsRaw] = useState(campaign?.isRaw === true);
  const [allowRefunds, setAllowRefunds] = useState(campaign ? campaign.allowRefunds !== false : true);
  const [aca, setAca] = useState(campaign?.acaTransferEnabled === true);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState<null | 'save' | 'delete' | 'resume'>(null);
  const [pauseOpen, setPauseOpen] = useState(false);

  const cleanId = id.trim().toLowerCase();
  const priceNum = Number(price);
  const bufferNum = isRaw ? 0 : Number(buffer);
  const errors = {
    id: !cleanId ? 'Enter an ID.' : !ID_PATTERN.test(cleanId) ? 'Lowercase letters, numbers and underscores only.' : !isEdit && existingIds.includes(cleanId) ? 'A campaign with this ID already exists. Saving would overwrite it.' : null,
    label: !label.trim() ? 'Enter a label.' : null,
    price: price.trim() === '' || !Number.isFinite(priceNum) || priceNum < 0 ? 'Enter a price of 0 or more.' : null,
    buffer: isRaw ? null : buffer.trim() === '' || !Number.isInteger(bufferNum) || bufferNum < 0 ? 'Enter whole seconds, 0 or more.' : null,
  };
  const invalid = Object.values(errors).some(Boolean);
  const show = <K extends keyof typeof errors>(key: K) => (touched ? errors[key] : null);

  const save = async () => {
    setTouched(true);
    if (invalid) return toast.error('Fix the highlighted fields first.');
    setBusy('save');
    try {
      // The API replaces all three switches on every save, so always send them.
      const out = await saveCampaign({ id: cleanId, label: label.trim(), price: priceNum, buffer: bufferNum, isRaw, allowRefunds, acaTransferEnabled: aca });
      toast.success(out.isNew ? `“${out.campaign.label}” created.` : `“${out.campaign.label}” updated.`);
      router.back();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!campaign) return;
    const ok = await confirm(`Delete “${campaign.label}”?`, `This permanently deletes the campaign (${campaign.id}). It cannot be undone.`, 'Delete', true);
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteCampaign(campaign.id);
      toast.success(`“${campaign.label}” deleted.`);
      router.back();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const resume = async () => {
    if (!campaign) return;
    if (!(await confirm(`Resume ${campaign.label}?`, 'Agents will be able to go live on it again right away.', 'Resume'))) return;
    setBusy('resume');
    try {
      await setCampaignPaused(campaign.id, false, '');
      toast.success(`${campaign.label} resumed.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const off = busy !== null;

  return (
    <Screen
      gap={12}
      footer={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {isEdit ? <Button text="Delete" kind="ghost" style={{ flex: 1 }} loading={busy === 'delete'} disabled={off} onPress={remove} /> : null}
          <Button text={isEdit ? 'Save changes' : 'Create campaign'} style={{ flex: 2 }} loading={busy === 'save'} disabled={off} onPress={save} />
        </View>
      }
    >
      <TopBar title={title} />

      <Field
        label="Internal ID"
        value={id}
        onChangeText={(text) => setId(text.toLowerCase().replace(/\s+/g, '_'))}
        editable={!isEdit && !off}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="e.g. fe_inbounds_3"
        error={show('id')}
        hint={isEdit ? 'The ID cannot be changed after creation.' : 'Lowercase letters, numbers, underscores only. Cannot be changed after creation.'}
        style={isEdit ? { color: colors.sub } : undefined}
      />
      <Field label="Display Label" value={label} onChangeText={setLabel} editable={!off} maxLength={80} placeholder="e.g. FE Inbounds (New)" error={show('label')} />

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Field label="Price ($)" value={price} onChangeText={setPrice} editable={!off} keyboardType="decimal-pad" placeholder="e.g. 45.00" error={show('price')} />
        </View>
        <View style={{ flex: 1, opacity: isRaw ? 0.4 : 1 }}>
          <Field label="Buffer (seconds)" value={isRaw ? '' : buffer} onChangeText={setBuffer} editable={!isRaw && !off} keyboardType="number-pad" placeholder={isRaw ? 'Ignored' : 'e.g. 90'} error={show('buffer')} />
        </View>
      </View>

      <Card gap={0} pad={16} style={{ paddingVertical: 4 }}>
        <SettingRow title="Raw Call Mode" sub="Bill on connection. Buffer ignored." value={isRaw} onChange={setIsRaw} disabled={off} />
        <SettingRow title="Allow agents to contest calls" sub="Contested charges can be refunded." value={allowRefunds} onChange={setAllowRefunds} disabled={off} />
        <SettingRow title="Marketplace Transfer & Dialpad" sub="ACA conference routing." value={aca} onChange={setAca} disabled={off} />
      </Card>

      {campaign ? (
        <Card gap={10}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size={16} weight="600">
                Routing
              </T>
              <T size={14} color={colors.sub}>
                {liveAgents} agent{liveAgents === 1 ? '' : 's'} live on this campaign
              </T>
            </View>
            <Pill text={paused ? 'Paused' : 'Active'} tone={paused ? 'yellow' : 'green'} />
          </View>
          {paused && pauseReason ? <Banner tone="yellow" text={`Pause reason: ${pauseReason}`} /> : null}
          {paused ? (
            <Button text="Resume campaign" kind="soft" height={48} loading={busy === 'resume'} disabled={off} onPress={resume} />
          ) : (
            <Button text="Pause campaign" kind="soft" height={48} disabled={off} onPress={() => setPauseOpen(true)} />
          )}
          <Button
            text="Copy ping URL"
            kind="ghost"
            height={48}
            icon={<Link2 size={18} color={colors.text} />}
            // Same template the website copies: the buyer fills in their token and the lead's phone.
            onPress={() => copyText(`${API_URL}/api/public/ping/${campaign.id}/TOKEN/[lead_phone]`, 'Ping URL')}
          />
        </Card>
      ) : (
        <T size={14} color={colors.sub} lh={1.4}>
          The new campaign is active as soon as it is created. Changes take effect immediately everywhere.
        </T>
      )}

      {campaign ? (
        <ReasonSheet
          visible={pauseOpen}
          onClose={() => setPauseOpen(false)}
          title={`Pause ${campaign.label}`}
          body={liveAgents > 0 ? `${liveAgents} agent${liveAgents === 1 ? ' is' : 's are'} live on this campaign and will be taken offline and notified.` : 'Agents will not be able to go live on this campaign until you resume it.'}
          label="Pause reason"
          placeholder="Reason shown to admins and operators"
          maxLength={280}
          confirmText="Pause campaign"
          danger
          onSubmit={async (reason) => {
            await setCampaignPaused(campaign.id, true, reason);
            toast.success(`${campaign.label} paused.`);
          }}
        />
      ) : null}
    </Screen>
  );
}
