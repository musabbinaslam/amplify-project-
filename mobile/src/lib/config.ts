import { Platform } from 'react-native';
import Constants from 'expo-constants';

// Expo only inlines `process.env.EXPO_PUBLIC_*` when it is written out in full, so never alias `process.env`.
const clean = (value: string | undefined) => (value ?? '').trim();

function normalizeApiUrl(raw: string) {
  const value = clean(raw).replace(/\/+$/, '');
  if (!value) return 'https://api.callsflow.io';
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** Sample-data mode: no backend, no sign-in, simulated calls. */
export const DEMO = clean(process.env.EXPO_PUBLIC_DEMO) === '1';

export const API_URL = normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL ?? '');

// The URL scheme the build was made with (APP_SCHEME in app.config.ts); must match MOBILE_APP_SCHEME on the backend.
const builtScheme = Constants.expoConfig?.scheme;
export const APP_SCHEME = (Array.isArray(builtScheme) ? builtScheme[0] : builtScheme) || 'callsflow';

export const firebaseConfig = {
  apiKey: clean(process.env.EXPO_PUBLIC_FIREBASE_API_KEY),
  authDomain: clean(process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN),
  projectId: clean(process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID),
  storageBucket: clean(process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: clean(process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID),
  appId: clean(process.env.EXPO_PUBLIC_FIREBASE_APP_ID),
};

export const googleClientIds = {
  ios: clean(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID),
  android: clean(process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID),
  web: clean(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID),
};

export const googleSignInConfigured = Boolean(
  Platform.select({ ios: googleClientIds.ios, android: googleClientIds.android, default: googleClientIds.web }),
);

export const persona = {
  templateId: clean(process.env.EXPO_PUBLIC_PERSONA_TEMPLATE_ID),
  environmentId: clean(process.env.EXPO_PUBLIC_PERSONA_ENVIRONMENT_ID),
};

/** Terms version the backend expects (frontend/src/utils/legalText.js). */
export const TOS_VERSION = '2026-07-01';

export const SUPPORT_EMAIL = 'admin@callsflow.io';
export const WEB_URL = 'https://callsflow.io';

/** Wallet top-up amounts the server accepts (backend/src/config/stripe.js), in cents. */
export const CREDIT_TIERS = [5000, 10000, 25000, 50000, 100000] as const;
export const POPULAR_TIER = 25000;
export const LOW_BALANCE_CENTS = 5000;
