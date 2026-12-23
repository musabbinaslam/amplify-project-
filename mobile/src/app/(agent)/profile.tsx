import { useState } from 'react';
import { Image, View } from 'react-native';
import { router } from 'expo-router';
import { updateProfile } from 'firebase/auth';
import { Building2, Check, ImageIcon, ShieldCheck, Trash2 } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Bubble, Button, Card, Chip, Field, Label, ListRow, Pill, Progress, Screen, Sheet, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { DEMO } from '@/lib/config';
import { getFirebaseAuth } from '@/lib/firebase';
import { titleCase } from '@/lib/format';
import { displayName, personaVerified, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { HEAR_ABOUT_OPTIONS, SPENDING_OPTIONS, VERTICALS, bioValid, completeness, formFrom, memberSince, phoneToStore, phoneValid, sameForm, type ProfileForm } from '@/features/profile/form';
import { KeyboardFrame, Select } from '@/features/profile/kit';
import { pickProfilePhoto } from '@/features/profile/photo';
import { StatesCard } from '@/features/profile/states';

/** Profile: photo, name, bio and work details, identity check, licensed states and state presets. */
export default function ProfileScreen() {
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const patchProfile = useAuth((s) => s.patchProfile);
  const refreshProfile = useAuth((s) => s.refreshProfile);
  const shownName = displayName(user, profile);

  const [saved, setSaved] = useState<ProfileForm>(() => formFrom(profile, user?.name ?? ''));
  const [form, setForm] = useState<ProfileForm>(saved);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const [photoSheet, setPhotoSheet] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const update = (patch: Partial<ProfileForm>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = !sameForm(form, saved);
  const photo = profile?.avatarUrl || profile?.photoURL || '';
  const progress = completeness(form, Boolean(photo));
  const bioLength = form.bio.trim().length;
  const bioOk = bioValid(form.bio);
  const phoneOk = phoneValid(form.phone);
  const verified = personaVerified(profile);

  const refresh = async () => {
    setRefreshing(true);
    const fresh = await refreshProfile();
    // Only replace the fields when nothing is being edited.
    if (fresh && !dirty) {
      const next = formFrom(fresh, user?.name ?? '');
      setSaved(next);
      setForm(next);
    }
    setRefreshing(false);
  };

  const save = async () => {
    setTried(true);
    const name = form.name.trim();
    if (!name) return toast.error('Enter your name.');
    if (!phoneOk) return toast.error('Enter a valid phone number with at least 10 digits.');
    if (bioLength > 0 && !bioOk) return toast.error('Your bio needs 20 to 500 characters.');
    setSaving(true);
    try {
      const nameChanged = name !== saved.name;
      if (nameChanged && !DEMO) {
        const auth = await getFirebaseAuth();
        if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: name });
      }
      await patchProfile({
        ...(nameChanged ? { name, displayName: name, fullName: name } : null),
        bio: form.bio.trim(),
        // The server replaces `onboarding` as a whole, so keep the fields this screen does not edit.
        onboarding: { ...(profile?.onboarding ?? {}), phone: phoneToStore(form.phone), weeklySpend: form.weeklySpend, usedInbound: form.usedInbound, verticals: form.verticals, hearAbout: form.hearAbout },
      });
      if (nameChanged) {
        const current = useAuth.getState().user;
        if (current) useAuth.setState({ user: { ...current, name } });
      }
      const next = { ...form, name, bio: form.bio.trim() };
      setSaved(next);
      setForm(next);
      setTried(false);
      toast.success('Profile saved');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save your profile. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const changePhoto = async () => {
    setPhotoSheet(false);
    try {
      const dataUrl = await pickProfilePhoto();
      if (!dataUrl) return;
      setPhotoBusy(true);
      await patchProfile({ avatarUrl: dataUrl });
      toast.success('Photo updated');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update your photo. Try again.'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoSheet(false);
    setPhotoBusy(true);
    try {
      await patchProfile({ avatarUrl: '' });
      toast.success('Photo removed');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not remove your photo. Try again.'));
    } finally {
      setPhotoBusy(false);
    }
  };

  const agencyTone = profile?.agencyStatus === 'active' ? 'green' : profile?.agencyStatus === 'pending' ? 'yellow' : 'red';

  return (
    <KeyboardFrame>
      <Screen
        gap={14}
        onRefresh={refresh}
        refreshing={refreshing}
        footer={
          dirty ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button text="Discard" kind="ghost" style={{ flex: 1 }} disabled={saving} onPress={() => { setForm(saved); setTried(false); }} />
              <Button text="Save changes" style={{ flex: 2 }} loading={saving} disabled={saving} onPress={save} />
            </View>
          ) : undefined
        }
      >
        <TopBar title="Profile" />

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {photo ? <Image source={{ uri: photo }} accessibilityLabel="Your profile photo" style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.avatar }} /> : <Avatar name={shownName} size={72} bg={colors.green} fg={colors.onGreen} />}
          <View style={{ flex: 1, gap: 2 }}>
            <T size={20} weight="600" numberOfLines={1}>
              {shownName}
            </T>
            <T size={14} color={colors.sub} numberOfLines={1}>
              {memberSince(profile?.memberSince ?? profile?.createdAt) || user?.email || ''}
            </T>
          </View>
          <Button text="Edit photo" kind="ghost" height={44} style={{ paddingHorizontal: 14 }} loading={photoBusy} disabled={photoBusy} onPress={() => (photo ? setPhotoSheet(true) : changePhoto())} />
        </View>

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <T size={16} weight="600">
              Profile completeness
            </T>
            <T size={15} weight="600" color={colors.green} tabular>
              {progress.pct}%
            </T>
          </View>
          <Progress pct={progress.pct} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
            {progress.items.map((item) => (
              <View key={item.label} accessible accessibilityLabel={`${item.label}: ${item.done ? 'done' : 'not done'}`} style={{ width: '50%', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {item.done ? (
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.greenDim, alignItems: 'center', justifyContent: 'center' }}>
                    <Check size={12} color={colors.green} strokeWidth={3} />
                  </View>
                ) : (
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#7a7a7a' }} />
                )}
                <T size={14} color={item.done ? '#e4e2e2' : colors.sub} style={{ flex: 1 }}>
                  {item.label}
                </T>
              </View>
            ))}
          </View>
        </Card>

        <Field label="Display Name" value={form.name} onChangeText={(name) => update({ name })} autoCapitalize="words" maxLength={80} error={tried && !form.name.trim() ? 'Enter your name.' : undefined} />
        <View style={{ gap: 6 }}>
          <Field label="Bio" value={form.bio} onChangeText={(bio) => update({ bio })} multiline maxLength={500} placeholder="Tell buyers and your team about your experience." style={{ minHeight: 110 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <T size={13} color={bioOk ? colors.green : bioLength > 0 ? colors.yellow : colors.sub} style={{ flex: 1 }}>
              {bioOk ? 'Bio looks good.' : 'Add at least 20 characters.'}
            </T>
            <T size={13} color={colors.label} tabular>
              {form.bio.length}/500
            </T>
          </View>
        </View>
        <Field
          label="Phone"
          value={form.phone}
          onChangeText={(phone) => update({ phone })}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholder="+1 555 010 1234"
          maxLength={24}
          error={(tried || form.phone !== saved.phone) && !phoneOk ? 'Enter a phone number with at least 10 digits.' : undefined}
        />

        <Card>
          <Label>Verticals</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {VERTICALS.map((v) => {
              const on = form.verticals.includes(v);
              return <Chip key={v} text={v} selected={on} onPress={() => update({ verticals: on ? form.verticals.filter((x) => x !== v) : [...form.verticals, v] })} />;
            })}
          </View>
          <Select label="Weekly lead spend" value={form.weeklySpend} options={SPENDING_OPTIONS.map((o) => ({ value: o, label: o }))} onChange={(weeklySpend) => update({ weeklySpend })} />
          <View style={{ gap: 8 }}>
            <T size={14} weight="500" color={colors.textDim}>
              Taken inbound calls before?
            </T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {['Yes', 'No'].map((answer) => (
                <Chip key={answer} text={answer} selected={form.usedInbound === answer} onPress={() => update({ usedInbound: answer })} />
              ))}
            </View>
          </View>
          <Select label="How did you hear about us?" value={form.hearAbout} options={HEAR_ABOUT_OPTIONS.map((o) => ({ value: o, label: o }))} onChange={(hearAbout) => update({ hearAbout })} />
        </Card>

        <Card pad={0} gap={0} style={{ paddingHorizontal: 16 }}>
          <ListRow
            lead={<Bubble icon={ShieldCheck} tone={verified ? 'green' : 'yellow'} />}
            title="Identity check"
            meta={verified ? 'Verified' : profile?.personaStatus === 'failed' ? 'Not passed. Tap to try again.' : 'Not verified yet. Tap to start.'}
            trail={verified ? <Pill text="Verified" tone="green" /> : undefined}
            onPress={verified ? undefined : () => router.push('/verify')}
            last={!profile?.agencyId}
          />
          {profile?.agencyId ? (
            <ListRow lead={<Bubble icon={Building2} tone="neutral" />} title="Agency" meta={profile.agencyName || 'Your agency'} trail={profile.agencyStatus ? <Pill text={titleCase(profile.agencyStatus)} tone={agencyTone} /> : undefined} last />
          ) : null}
        </Card>

        <StatesCard />
      </Screen>

      <Sheet visible={photoSheet} onClose={() => setPhotoSheet(false)} title="Profile photo">
        <View>
          <ListRow lead={<Bubble icon={ImageIcon} tone="cyan" />} title="Choose a new photo" meta="From your photo library" onPress={changePhoto} />
          <ListRow lead={<Bubble icon={Trash2} tone="red" />} title="Remove photo" meta="Show your initials instead" onPress={removePhoto} last />
        </View>
      </Sheet>
    </KeyboardFrame>
  );
}
