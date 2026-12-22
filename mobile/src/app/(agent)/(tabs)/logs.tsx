import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { Calendar, PhoneOff, Search, X } from 'lucide-react-native';
import { colors, fontFor } from '@/theme';
import { Button, EmptyState, ErrorState, Loading, Screen, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import type { CallLog } from '@/lib/types';
import { DateRangeSheet } from '@/features/logs/DateRangeSheet';
import { LogRow } from '@/features/logs/LogRow';
import { callKind, matchesSearch, rangeLabel, useCallLogs, type CallKind, type LogRange } from '@/features/logs/data';

const FILTERS: { key: 'all' | CallKind; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'billed', label: 'Billed' },
  { key: 'under', label: 'Under buffer' },
  { key: 'missed', label: 'Missed' },
];

const roundButton = { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' } as const;

/** Logs tab: every call for the chosen period, newest first. */
export default function CallLogs() {
  const focused = useIsFocused();
  const [range, setRange] = useState<LogRange>({ key: 'today' });
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');
  const [picking, setPicking] = useState(false);
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState('');
  const [pulling, setPulling] = useState(false);
  const logs = useCallLogs(range, focused);

  const loaded = useMemo(() => logs.data?.pages.flat() ?? [], [logs.data]);
  const rows = useMemo(() => loaded.filter((log) => (filter === 'all' || callKind(log) === filter) && matchesSearch(log, search)), [loaded, filter, search]);

  const more = logs.hasNextPage;
  const count = `${rows.length}${more ? '+' : ''} ${rows.length === 1 && !more ? 'call' : 'calls'}`;
  const narrowed = filter !== 'all' || search.trim() !== '';

  const open = (log: CallLog) => router.push({ pathname: '/logs/[id]', params: { id: log.id, at: log.createdAt ?? log.timestamp ?? '' } });
  // Own flag so the 30-second background refresh does not flash the pull-to-refresh spinner.
  const refresh = async () => {
    setPulling(true);
    await logs.refetch();
    setPulling(false);
  };
  const loadMore = () => {
    if (logs.hasNextPage && !logs.isFetchingNextPage) void logs.fetchNextPage();
  };

  const empty = logs.isPending ? (
    <Loading label="Loading calls" />
  ) : logs.isError ? (
    <ErrorState message={errorMessage(logs.error)} onRetry={() => logs.refetch()} />
  ) : narrowed && loaded.length > 0 ? (
    <EmptyState icon={Search} title="No calls match" body={more ? 'Nothing in the calls loaded so far. Load more or clear the filter.' : 'Try a different filter or search.'} />
  ) : (
    <EmptyState
      icon={PhoneOff}
      title={range.key === 'all' ? 'No calls yet' : `No calls ${range.key === 'today' ? 'today' : 'in this period'}`}
      body={range.key === 'all' ? 'Go live to start taking calls. They show up here as soon as they end.' : 'Pick a longer period to see earlier calls.'}
      action={range.key === 'today' ? <Button text="Show last 30 days" kind="soft" height={48} onPress={() => setRange({ key: 'last30' })} /> : undefined}
    />
  );

  return (
    <Screen scroll={false} gap={14} bottomInset={false} contentStyle={{ paddingBottom: 0 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ gap: 4, flex: 1 }}>
          <T size={30} weight="600" lh={1.15} accessibilityRole="header">
            Call logs
          </T>
          <T size={15} color={colors.sub} numberOfLines={1}>
            {rangeLabel(range)}
            {logs.isSuccess ? ` · ${count}` : ''}
          </T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={searching ? 'Close search' : 'Search calls'}
          onPress={() => {
            if (searching) setSearch('');
            setSearching(!searching);
          }}
          style={roundButton}
        >
          {searching ? <X size={20} color={colors.text} /> : <Search size={20} color={colors.text} />}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Pick a date. Showing ${rangeLabel(range)}`} onPress={() => setPicking(true)} style={roundButton}>
          <Calendar size={20} color={colors.text} />
        </Pressable>
      </View>

      {searching ? (
        <TextInput
          autoFocus
          accessibilityLabel="Search calls"
          placeholder="Search by campaign, outcome or billed number"
          placeholderTextColor="#6f6c6c"
          selectionColor={colors.green}
          returnKeyType="search"
          autoCorrect={false}
          value={search}
          onChangeText={setSearch}
          style={{ height: 48, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.card, color: colors.text, fontSize: 16, fontFamily: fontFor('400') }}
        />
      ) : null}

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {FILTERS.map((f) => {
            const on = filter === f.key;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(f.key)}
                style={{ height: 44, paddingHorizontal: 15, borderRadius: 22, borderWidth: 1, borderColor: on ? colors.text : 'rgba(255,255,255,0.14)', backgroundColor: on ? colors.text : colors.card, justifyContent: 'center' }}
              >
                <T size={14} weight="500" color={on ? colors.onGreen : colors.text}>
                  {f.label}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        style={{ flex: 1 }}
        data={rows}
        keyExtractor={(log) => log.id}
        renderItem={({ item }) => <LogRow log={item} onPress={() => open(item)} />}
        ListEmptyComponent={empty}
        ListFooterComponent={
          rows.length > 0 || (more && !logs.isPending) ? (
            <View style={{ paddingVertical: 16, gap: 8 }}>
              {more ? (
                <Button text="Load more" kind="soft" height={48} loading={logs.isFetchingNextPage} onPress={loadMore} />
              ) : (
                <T size={13} color={colors.label} center>
                  {narrowed ? 'End of matching calls' : 'That’s every call in this period'}
                </T>
              )}
            </View>
          ) : undefined
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refresh} tintColor={colors.green} />}
      />

      <DateRangeSheet visible={picking} value={range} onClose={() => setPicking(false)} onChange={setRange} />
    </Screen>
  );
}
