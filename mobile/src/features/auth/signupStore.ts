import { create } from 'zustand';
import { DEFAULT_COUNTRY } from './countries';
import type { Track } from './signupConfig';

/**
 * Answers collected across the sign-up steps. Kept in memory only: the password
 * never enters this store, and a killed app resumes from what the server has.
 */
export type SignupForm = {
  track: Track;
  /** True once the account step was shown, so later steps count "of 3" instead of "of 2". */
  sawAccountStep: boolean;
  viaGoogle: boolean;
  fullName: string;
  email: string;
  phoneCountry: string;
  phone: string;
  weeklySpend: string;
  hearAbout: string;
  usedInbound: string;
  verticals: string[];
  agencyName: string;
  agencyWebsite: string;
  inviteCode: string;
  /** Agency name the invite code resolved to. */
  inviteName: string;
  /** Referral code from a sign-up link (callsflow://signup?ref=AGENT-XXXXXX). */
  refCode: string;
};

const blank: SignupForm = {
  track: 'agent',
  sawAccountStep: false,
  viaGoogle: false,
  fullName: '',
  email: '',
  phoneCountry: DEFAULT_COUNTRY,
  phone: '',
  weeklySpend: '',
  hearAbout: '',
  usedInbound: '',
  verticals: [],
  agencyName: '',
  agencyWebsite: '',
  inviteCode: '',
  inviteName: '',
  refCode: '',
};

type SignupState = SignupForm & {
  update: (patch: Partial<SignupForm>) => void;
  toggleVertical: (vertical: string) => void;
  reset: () => void;
};

export const useSignup = create<SignupState>((set, get) => ({
  ...blank,
  update: (patch) => set(patch),
  toggleVertical: (vertical) => {
    const current = get().verticals;
    set({ verticals: current.includes(vertical) ? current.filter((v) => v !== vertical) : [...current, vertical] });
  },
  reset: () => set(blank),
}));
