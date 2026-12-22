import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/theme';
import { Avatar, Button, ErrorState, Field, KV, ListRow, Loading, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { cents, dateOnly, dateTime, duration, phone, titleCase } from '@/lib/format';
import { toast } from '@/store/toast';
import { SearchField, useResetOn } from '@/features/admin/review/parts';
import { MAX_TEXT, getCustomerSummary, searchDeskUsers, startOutbound, type DeskUser } from './api';

type OutboundProps = { visible: boolean; onClose: () => void; onStarted: (conversationId: string) => void };

/** Start a conversation with any user: find them, then send the first message. */
export function OutboundSheet({ visible, onClose, onStarted }: OutboundProps) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [target, setTarget] = useState<DeskUser | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useResetOn(visible ? 'open' : null, () => {
    setSearch('');
    setTerm('');
    setTarget(null);
    setText('');
  });

  // Debounced: the server scans the user list on every search.
  useEffect(() => {
    const id = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  const results = useQuery({ queryKey: ['desk', 'user-search', term], queryFn: () => searchDeskUsers(term), enabled: visible && !target && term.length >= 2, staleTime: 60_000 });

  const send = async () => {
    if (!target || !text.trim()) return;
    setSending(true);
    try {
      const out = await startOutbound(target.id, text.trim());
      toast.success('Message sent.');
      onStarted(out.conversation?.id ?? target.id);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not start the conversation.'));
    } finally {
      setSending(false);
    }
  };

  const rows = results.data ?? [];

  return (
    <Sheet
      visible={visible}
      onClose={sending ? () => {} : onClose}
      title="Message a user"
      footer={target ? <Button text="Send message" height={52} loading={sending} disabled={!text.trim()} onPress={send} /> : undefined}
    >
      {target ? (
        <>
          <ListRow
            lead={<Avatar name={target.name || target.email} />}
            title={target.name || target.email || target.id}
            meta={target.name ? target.email ?? undefined : undefined}
            last
            trail={<Button text="Change" kind="ghost" height={44} disabled={sending} onPress={() => setTarget(null)} />}
          />
          <Field label="First message" placeholder="Hi, this is CallsFlow support…" value={text} onChangeText={setText} multiline maxLength={MAX_TEXT} editable={!sending} autoFocus />
        </>
      ) : (
        <>
          <SearchField value={search} onChange={setSearch} placeholder="Search by name or email" />
          {term.length < 2 ? (
            <T size={14} color={colors.sub} center style={{ paddingVertical: 20 }}>
              Type at least 2 characters to search anyone on the platform.
            </T>
          ) : results.isLoading ? (
            <Loading label="Searching users" />
          ) : results.isError ? (
            <ErrorState message={errorMessage(results.error)} onRetry={() => results.refetch()} />
          ) : rows.length === 0 ? (
            <T size={14} color={colors.sub} center style={{ paddingVertical: 20 }}>
              No users match “{term}”.
            </T>
          ) : (
            <View>
              {rows.map((u, i) => (
                <ListRow key={u.id} lead={<Avatar name={u.name || u.email} />} title={u.name || u.email || u.id} meta={u.name ? u.email ?? undefined : undefined} height={60} last={i === rows.length - 1} onPress={() => setTarget(u)} />
              ))}
            </View>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Who the customer is: account, wallet balance, latest calls and staff notes. */
export function CustomerSheet({ conversationId, visible, onClose }: { conversationId: string; visible: boolean; onClose: () => void }) {
  const query = useQuery({ queryKey: ['desk', 'customer', conversationId], queryFn: () => getCustomerSummary(conversationId), enabled: visible && !!conversationId });
  const data = query.data;
  const notes = data?.internalNotes ?? [];
  const calls = data?.recentCalls ?? [];
  return (
    <Sheet visible={visible} onClose={onClose} title="Customer">
      {query.isLoading ? (
        <Loading label="Loading customer" />
      ) : query.isError || !data ? (
        <ErrorState message={query.error ? errorMessage(query.error) : undefined} onRetry={() => query.refetch()} />
      ) : (
        <>
          <View>
            <KV k="Name" v={data.user.name || 'Unknown'} />
            <KV k="Email" v={data.user.email || 'Unknown'} />
            <KV k="Role" v={titleCase(data.user.role || 'agent')} />
            <KV k="Member since" v={dateOnly(data.user.createdAt) || 'Unknown'} />
            <KV k="Wallet balance" v={cents(data.wallet?.balanceCents)} last />
          </View>

          <View>
            <T size={12} weight="500" color={colors.label} upper>
              Recent calls
            </T>
            {calls.length === 0 ? (
              <T size={14} color={colors.sub} style={{ paddingVertical: 12 }}>
                No calls yet.
              </T>
            ) : (
              calls.map((call, i) => (
                <ListRow key={call.id} title={call.caller ? phone(call.caller) : 'Unknown caller'} meta={[dateTime(call.createdAt), duration(call.duration), titleCase(call.status)].filter(Boolean).join(' · ')} height={56} last={i === calls.length - 1} />
              ))
            )}
          </View>

          {notes.length ? (
            <View style={{ gap: 8 }}>
              <T size={12} weight="500" color={colors.label} upper>
                Staff notes
              </T>
              {notes.map((n, i) => (
                <View key={n.id ?? i} style={{ padding: 12, borderRadius: 12, backgroundColor: colors.card2, gap: 4 }}>
                  <T size={15} lh={1.4}>
                    {n.text}
                  </T>
                  <T size={12} color={colors.sub}>
                    {[n.authorName, dateTime(n.createdAt)].filter(Boolean).join(' · ')}
                  </T>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
    </Sheet>
  );
}
