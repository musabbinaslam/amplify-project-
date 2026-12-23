import { useEffect, useState, type ComponentType } from 'react';
import { Pressable, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Building2, ChevronRight, Headset } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, T } from '@/components/ui';
import { DEMO } from '@/lib/config';
import { needsTerms, onboardingCompleted, useAuth } from '@/store/auth';
import { AuthHeader, AuthScreen, Brand, FooterPrompt, Spacer, TextLink } from '@/features/auth/parts';
import type { Track } from '@/features/auth/signupConfig';
import { useSignup } from '@/features/auth/signupStore';
import { AgencySheet, InviteSheet } from '@/features/auth/TrackSheets';

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

function TrackCard({ icon: Icon, title, points, onPress }: { icon: IconType; title: string; points: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${points}`}
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
        pressed && { opacity: 0.8 },
      ]}
    >
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.greenDim, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={22} color={colors.green} strokeWidth={1.8} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T size={18} weight="600" lh={1.25}>
          {title}
        </T>
        <T size={14} color={colors.sub}>
          {points}
        </T>
      </View>
      <ChevronRight size={20} color={colors.label} />
    </Pressable>
  );
}

/** Sign-up entry: pick the account type. Links may carry ?ref=<referral code> or ?agency=<invite code>. */
export default function SignupChoose() {
  const params = useLocalSearchParams<{ ref?: string; agency?: string }>();
  const linkRef = String(params.ref ?? '').trim().toUpperCase();
  const linkAgency = String(params.agency ?? '').trim().toUpperCase();
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const refCode = useSignup((s) => s.refCode);
  const update = useSignup((s) => s.update);
  const [sheet, setSheet] = useState<'agency' | 'join' | null>(linkAgency ? 'join' : null);

  // A signed-in user here has an account but has not finished sign-up; they skip the account step.
  const signedIn = status === 'signedIn' && !DEMO;

  useEffect(() => {
    if (linkRef) update({ refCode: linkRef });
    if (linkAgency) update({ track: 'join', inviteCode: linkAgency, inviteName: '' });
  }, [linkRef, linkAgency, update]);

  // Nothing left to sign up for.
  if (signedIn && onboardingCompleted(profile) && !needsTerms(profile)) return <Redirect href="/" />;

  const proceed = (track: Track) => {
    update({ track });
    setSheet(null);
    router.push(signedIn ? '/signup/profile' : '/signup/account');
  };

  const signOut = async () => {
    await useAuth.getState().signOut();
    useSignup.getState().reset();
    router.dismissTo('/login');
  };

  return (
    <AuthScreen hero>
      <Brand />
      <AuthHeader eyebrow="Join CallsFlow" title="How will you use CallsFlow?" sub="Pick the setup that matches how you sell." />

      {refCode ? <Banner tone="green" text={`Referral code ${refCode} applied. Welcome aboard!`} /> : null}

      <TrackCard icon={Headset} title="I’m an independent agent" points="Calls on your phone · Priced up front" onPress={() => proceed('agent')} />
      <TrackCard icon={Building2} title="I have more than 5 agents (Agency)" points="Team dashboard · Invite links" onPress={() => setSheet('agency')} />
      <TextLink text="Have an invite code? Join an agency" onPress={() => setSheet('join')} />

      <Spacer />
      {signedIn ? (
        <FooterPrompt prompt={`Signed in as ${user?.email || 'your account'}.`} link="Sign out" onPress={signOut} />
      ) : (
        <FooterPrompt prompt="Already have an account?" link="Sign in" onPress={() => router.dismissTo('/login')} />
      )}

      <AgencySheet visible={sheet === 'agency'} onClose={() => setSheet(null)} onContinue={() => proceed('agency')} />
      <InviteSheet visible={sheet === 'join'} locked={Boolean(linkAgency)} onClose={() => setSheet(null)} onContinue={() => proceed('join')} />
    </AuthScreen>
  );
}
