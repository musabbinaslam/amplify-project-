import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Building2, Info } from 'lucide-react-native';
import { colors } from '@/theme';
import { Bubble, Button, Field, Sheet, T } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { INVITE_CODE_MIN } from './signupConfig';
import { useSignup } from './signupStore';

type SheetProps = { visible: boolean; onClose: () => void; onContinue: () => void };

/** Agency details asked before the account step, as on the website's agency sign-up. */
export function AgencySheet({ visible, onClose, onContinue }: SheetProps) {
  const agencyName = useSignup((s) => s.agencyName);
  const agencyWebsite = useSignup((s) => s.agencyWebsite);
  const update = useSignup((s) => s.update);
  const [error, setError] = useState<string | null>(null);

  const next = () => {
    if (!agencyName.trim()) return setError('Enter your agency name.');
    onContinue();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Tell us about your agency" footer={<Button text="Continue" onPress={next} />}>
      <T size={15} lh={1.4} color={colors.sub}>
        We review every agency before you can invite agents.
      </T>
      <Field
        label="Agency name"
        placeholder="Acme Insurance Group"
        value={agencyName}
        onChangeText={(v) => {
          update({ agencyName: v });
          setError(null);
        }}
        error={error}
        autoComplete="organization"
        autoCapitalize="words"
        returnKeyType="next"
      />
      <Field
        label="Website (optional)"
        placeholder="https://"
        value={agencyWebsite}
        onChangeText={(v) => update({ agencyWebsite: v })}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="url"
        returnKeyType="done"
        onSubmitEditing={next}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Info size={16} color={colors.sub} style={{ marginTop: 2 }} />
        <T size={14} lh={1.4} color={colors.sub} style={{ flex: 1 }}>
          After you finish, your application goes to review. You can sign in right away and invite agents once it is approved.
        </T>
      </View>
    </Sheet>
  );
}

/** Looks the code up on the server shortly after typing stops. Only active agencies resolve. */
function useInviteLookup(code: string, enabled: boolean) {
  const [settled, setSettled] = useState(code);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(code), 350);
    return () => clearTimeout(timer);
  }, [code]);
  const longEnough = code.length >= INVITE_CODE_MIN;
  const query = useQuery({
    queryKey: ['agency-invite', settled],
    enabled: enabled && settled.length >= INVITE_CODE_MIN,
    retry: false,
    staleTime: 60_000,
    queryFn: () => api<{ valid: boolean; code: string; name: string }>(`/api/public/agency-invites/${encodeURIComponent(settled)}`, { anonymous: true }),
  });
  const current = settled === code && longEnough;
  const name = current && query.data?.valid ? query.data.name : '';
  const checking = longEnough && (settled !== code || query.isFetching);
  let error = '';
  if (code && !longEnough) error = 'Enter the full invite code (AGENCY-XXXXXX).';
  else if (current && query.isError) error = query.error instanceof ApiError && query.error.status === 404 ? 'That invite code wasn’t found. Check it with your agency admin.' : query.error.message;
  return { name, checking, error };
}

/** Invite code step for agents joining an agency. `locked` when the code came from an invite link. */
export function InviteSheet({ visible, onClose, onContinue, locked }: SheetProps & { locked?: boolean }) {
  const inviteCode = useSignup((s) => s.inviteCode);
  const update = useSignup((s) => s.update);
  const [touched, setTouched] = useState(false);
  const code = inviteCode.trim().toUpperCase();
  const { name, checking, error } = useInviteLookup(code, visible);

  const next = () => {
    setTouched(true);
    if (!name || checking) return;
    update({ inviteCode: code, inviteName: name });
    onContinue();
  };

  const shownError = !code ? (touched ? 'Enter your agency invite code.' : null) : touched || code.length >= INVITE_CODE_MIN ? error || null : null;

  return (
    <Sheet visible={visible} onClose={onClose} title="Join your agency" footer={<Button text="Continue" disabled={!name || checking} onPress={next} />}>
      <T size={15} lh={1.4} color={colors.sub}>
        Enter the invite code your agency admin shared with you.
      </T>
      <Field
        label="Agency invite code"
        placeholder="AGENCY-XXXXXX"
        value={inviteCode}
        onChangeText={(v) => update({ inviteCode: v.toUpperCase(), inviteName: '' })}
        onBlur={() => setTouched(true)}
        error={shownError}
        editable={!locked}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        returnKeyType="done"
        onSubmitEditing={next}
      />
      {checking ? (
        <View accessibilityLabel="Checking the invite code" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <ActivityIndicator color={colors.green} />
          <T size={14} color={colors.sub}>
            Checking this code…
          </T>
        </View>
      ) : name ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: colors.card2 }}>
          <Bubble icon={Building2} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={13} color={colors.sub}>
              You’re joining
            </T>
            <T size={16} weight="600" numberOfLines={2}>
              {name}
            </T>
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}
