import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Phone, Plus } from 'lucide-react-native';
import { colors } from '@/theme';
import { Bubble, Button, EmptyState, ErrorState, ListRow, Loading, Pill, Screen, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { phone } from '@/lib/format';
import { agenciesKey, listAgencies, listRoutes, routesKey, touchAdmin, useOverviewLite, type PhoneRoute } from '@/features/admin/review/api';
import { RouteSheet, routeProblem } from '@/features/admin/review/RouteSheet';
import { backToAdmin } from '@/features/admin/review/parts';

/** Phone routing: which campaign and agency each inbound number feeds. */
export default function AdminRouting() {
  const qc = useQueryClient();
  const routesQuery = useQuery({ queryKey: routesKey, queryFn: listRoutes });
  const overview = useOverviewLite();
  // Agency names are a nicety here; the list still works without them.
  const agenciesQuery = useQuery({ queryKey: agenciesKey, queryFn: listAgencies });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<PhoneRoute | null>(null);

  const routes = useMemo(() => routesQuery.data ?? [], [routesQuery.data]);
  const campaigns = useMemo(() => overview.data?.campaigns ?? [], [overview.data]);
  const agencies = useMemo(() => agenciesQuery.data ?? [], [agenciesQuery.data]);

  const rows = useMemo(
    () =>
      routes.map((r) => {
        const problem = routeProblem(r, agencies);
        const campaign = campaigns.find((c) => c.id === r.campaignId)?.label ?? r.campaignId;
        const agency = problem ? problem.short : r.agencyId ? agencies.find((a) => a.id === r.agencyId)?.name ?? 'Agency' : 'Platform';
        return { route: r, problem, meta: [campaign, agency, r.label].filter(Boolean).join(' · ') };
      }),
    [routes, agencies, campaigns],
  );
  const broken = rows.filter((r) => r.problem);

  const open = (route: PhoneRoute | null) => {
    setEditing(route);
    setSheetOpen(true);
  };

  const refresh = () => {
    void routesQuery.refetch();
    void overview.refetch();
    void agenciesQuery.refetch();
  };

  const ready = !routesQuery.isLoading && !routesQuery.isError;

  return (
    <Screen
      gap={12}
      onRefresh={refresh}
      refreshing={routesQuery.isRefetching && !routesQuery.isLoading}
      footer={ready ? <Button text="Add route" icon={<Plus size={20} color={colors.onGreen} />} onPress={() => open(null)} /> : undefined}
    >
      <TopBar title="Phone routing" onBack={backToAdmin} />

      {routesQuery.isLoading ? (
        <Loading label="Loading routes" />
      ) : routesQuery.isError ? (
        <ErrorState message={errorMessage(routesQuery.error)} onRetry={refresh} />
      ) : routes.length === 0 ? (
        <EmptyState icon={Phone} title="No routes yet" body="Add a phone number and choose the campaign its calls belong to." />
      ) : (
        <>
          <View>
            {rows.map(({ route, problem, meta }, i) => (
              <ListRow
                key={route.id}
                lead={<Bubble icon={Phone} tone="neutral" />}
                title={phone(route.phoneE164)}
                meta={meta}
                trail={problem ? <Pill text="Fix" tone="red" /> : route.active !== false ? <Pill text="Active" tone="green" /> : <Pill text="Off" tone="neutral" />}
                last={i === rows.length - 1}
                onPress={() => open(route)}
                accessibilityLabel={`${phone(route.phoneE164)}, ${meta}, ${problem ? 'needs fixing' : route.active !== false ? 'active' : 'off'}`}
              />
            ))}
          </View>

          {broken.length ? (
            <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#1f1310' }}>
              <AlertTriangle size={20} color={colors.red} style={{ marginTop: 1 }} />
              <T size={15} lh={1.4} color="#e4e2e2" style={{ flex: 1 }}>
                {broken.length === 1 ? `One route needs fixing. ${broken[0].problem?.detail ?? ''}` : `${broken.length} routes need fixing. Calls to them won't reach agency agents until the right agency is assigned.`}
              </T>
            </View>
          ) : null}

          <T size={13} color={colors.sub} lh={1.4}>
            Incoming calls use the dialed number to find the campaign and agency. Changes can take up to 5 minutes to apply.
          </T>
        </>
      )}

      <RouteSheet
        visible={sheetOpen}
        route={editing}
        routes={routes}
        campaigns={campaigns}
        agencies={agencies}
        onClose={() => setSheetOpen(false)}
        onSaved={() => {
          void touchAdmin();
          void qc.invalidateQueries({ queryKey: routesKey });
        }}
      />
    </Screen>
  );
}
