import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react-native';
import { colors } from '@/theme';
import { Bubble, Button, EmptyState, ErrorState, Field, Grid, ListRow, Loading, Pill, Screen, Sheet, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { toast } from '@/store/toast';
import { agenciesKey, createAgency, listAgencies, touchAdmin, useOverviewLite, type Agency, type AgencyStatus } from '@/features/admin/review/api';
import { AGENCY_TONE, AgencySheet, agencyStatusLabel } from '@/features/admin/review/AgencySheet';
import { SearchField, backToAdmin } from '@/features/admin/review/parts';

type Filter = 'all' | AgencyStatus;

const TILES: { value: Filter; label: string; color: string }[] = [
  { value: 'all', label: 'All', color: colors.text },
  { value: 'active', label: 'Active', color: colors.green },
  { value: 'pending', label: 'Pending', color: colors.yellow },
  { value: 'suspended', label: 'Suspended', color: colors.red },
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function rowMeta(a: Agency, liveCalls: number | null) {
  if (a.status === 'pending' || a.status === 'rejected') return ['Application', a.application?.founderName || a.application?.founderEmail].filter(Boolean).join(' · ');
  return [plural(a.agentCount ?? 0, 'member'), liveCalls == null ? null : plural(liveCalls, 'live call')].filter(Boolean).join(' · ');
}

/** Agencies: directory, pending applications and per-agency settings. */
export default function AdminAgencies() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: agenciesKey, queryFn: listAgencies });
  const overview = useOverviewLite();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const agencies = useMemo(() => query.data ?? [], [query.data]);
  const counts = useMemo(() => {
    const by = (s: AgencyStatus) => agencies.filter((a) => a.status === s).length;
    return { all: agencies.length, active: by('active'), pending: by('pending'), suspended: by('suspended'), rejected: by('rejected') };
  }, [agencies]);

  // Live calls per agency: each live call counts for the agency its agent belongs to.
  const liveByAgency = useMemo(() => {
    const data = overview.data;
    if (!data) return null;
    const agencyOf = new Map<string, string>();
    (data.agents ?? []).forEach((a) => {
      const uid = a.agentId || a.id;
      if (uid && a.agencyId) agencyOf.set(uid, a.agencyId);
    });
    const out = new Map<string, number>();
    (data.liveCalls ?? []).forEach((call) => {
      const agencyId = call.agencyId || agencyOf.get(call.agentId);
      if (agencyId) out.set(agencyId, (out.get(agencyId) ?? 0) + 1);
    });
    return out;
  }, [overview.data]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return agencies
      .filter((a) => filter === 'all' || a.status === filter)
      .filter((a) => !q || [a.name, a.slug, a.application?.founderName, a.application?.founderEmail].some((v) => String(v ?? '').toLowerCase().includes(q)));
  }, [agencies, filter, search]);

  const firstPending = agencies.find((a) => a.status === 'pending');
  const opened = agencies.find((a) => a.id === openId) ?? null;

  const openAgency = (id: string) => {
    setOpenId(id);
    setSheetOpen(true);
  };

  const onCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const out = await createAgency({ name });
      toast.success('Agency created.');
      setCreateOpen(false);
      setNewName('');
      void touchAdmin();
      await qc.invalidateQueries({ queryKey: agenciesKey });
      if (out.agency?.id) openAgency(out.agency.id);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not create the agency.'));
    } finally {
      setCreating(false);
    }
  };

  const refresh = () => {
    void query.refetch();
    void overview.refetch();
  };

  return (
    <Screen gap={12} onRefresh={refresh} refreshing={query.isRefetching && !query.isLoading}>
      <TopBar
        title="Agencies"
        onBack={backToAdmin}
        right={
          <Pressable accessibilityRole="button" accessibilityLabel="Create agency" onPress={() => setCreateOpen(true)} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
            <Plus size={22} color={colors.onGreen} />
          </Pressable>
        }
      />

      {query.isLoading ? (
        <Loading label="Loading agencies" />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <>
          <Grid cols={4} gap={6}>
            {TILES.map((tile) => {
              const on = filter === tile.value;
              return (
                <Pressable
                  key={tile.value}
                  accessibilityRole="button"
                  accessibilityLabel={`${tile.label}: ${counts[tile.value]}. Filter the list.`}
                  accessibilityState={{ selected: on }}
                  onPress={() => setFilter(on ? 'all' : tile.value)}
                  style={{ minHeight: 68, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 16, gap: 2, backgroundColor: colors.card2, borderWidth: 1, borderColor: on ? colors.lineStrong : 'transparent' }}
                >
                  <T size={24} weight="600" color={tile.color} tabular numberOfLines={1}>
                    {counts[tile.value]}
                  </T>
                  <T size={12} color={on ? colors.text : colors.sub} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {tile.label}
                  </T>
                </Pressable>
              );
            })}
          </Grid>

          <SearchField value={search} onChange={setSearch} placeholder="Search agencies" />

          {firstPending ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#1c1808' }}>
              <T size={15} lh={1.35} style={{ flex: 1 }}>
                {counts.pending > 1 ? `${firstPending.name} and ${counts.pending - 1} more are waiting for review.` : `${firstPending.name} is waiting for review.`}
              </T>
              <Pressable accessibilityRole="button" accessibilityLabel={`Review ${firstPending.name}`} onPress={() => openAgency(firstPending.id)} style={({ pressed }) => ({ height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.yellow, justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
                <T size={14} weight="600" color={colors.onGreen}>
                  Review
                </T>
              </Pressable>
            </View>
          ) : null}

          {shown.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={agencies.length === 0 ? 'No agencies yet' : 'No agencies match'}
              body={agencies.length === 0 ? 'New agency signups land here for review.' : 'Try a different search or status.'}
              action={agencies.length && (search || filter !== 'all') ? <Button text="Clear filters" kind="soft" height={44} onPress={() => (setSearch(''), setFilter('all'))} /> : undefined}
            />
          ) : (
            <View>
              {shown.map((a, i) => (
                <ListRow
                  key={a.id}
                  lead={<Bubble icon={Building2} tone="neutral" />}
                  title={a.name || 'Unnamed agency'}
                  meta={rowMeta(a, liveByAgency ? liveByAgency.get(a.id) ?? 0 : null)}
                  trail={<Pill text={agencyStatusLabel(a.status)} tone={AGENCY_TONE[a.status] ?? 'neutral'} />}
                  last={i === shown.length - 1}
                  onPress={() => openAgency(a.id)}
                  accessibilityLabel={`${a.name}, ${agencyStatusLabel(a.status)}`}
                />
              ))}
            </View>
          )}
          {counts.rejected > 0 && filter === 'all' ? (
            <T size={13} color={colors.sub}>
              {plural(counts.rejected, 'rejected application')} in this list can be re-approved.
            </T>
          ) : null}
        </>
      )}

      <AgencySheet agency={opened} campaigns={overview.data?.campaigns ?? []} visible={sheetOpen && opened !== null} onClose={() => setSheetOpen(false)} />

      <Sheet
        visible={createOpen}
        onClose={creating ? () => {} : () => setCreateOpen(false)}
        title="Create agency"
        footer={<Button text="Create agency" height={52} loading={creating} disabled={!newName.trim()} onPress={onCreate} />}
      >
        <T size={15} color={colors.sub} lh={1.4}>
          The agency is active right away and gets its own invite code. Add members by sharing the code.
        </T>
        <Field label="Agency name" placeholder="e.g. Lone Star Benefits" value={newName} onChangeText={setNewName} maxLength={80} autoFocus editable={!creating} />
      </Sheet>
    </Screen>
  );
}
