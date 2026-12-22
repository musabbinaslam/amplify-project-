import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import type { Auth } from 'firebase/auth';
import { API_URL, firebaseConfig } from './config';

let authInstance: Auth | null = null;
let initPromise: Promise<Auth> | null = null;

type WebConfig = typeof firebaseConfig;

const isComplete = (c: Partial<WebConfig> | null | undefined) => Boolean(c?.apiKey && c?.projectId && c?.appId);

/** The app normally ships its Firebase config; the backend endpoint is a fallback. */
async function resolveConfig(): Promise<WebConfig> {
  if (isComplete(firebaseConfig)) return firebaseConfig;
  try {
    const res = await fetch(`${API_URL}/api/public/firebase-config`);
    if (res.ok) {
      const remote = (await res.json()) as Partial<WebConfig>;
      if (isComplete(remote)) return { ...firebaseConfig, ...remote };
    }
  } catch {
    // fall through to the error below
  }
  throw new Error('Sign-in is not configured in this build. Set the EXPO_PUBLIC_FIREBASE_* values and rebuild.');
}

function createAuth(app: FirebaseApp): Auth {
  if (Platform.OS === 'web') return FirebaseAuth.getAuth(app);
  // Exported only by Firebase's React Native bundle, so it is missing from the default typings.
  const getReactNativePersistence = (FirebaseAuth as unknown as { getReactNativePersistence?: (storage: unknown) => FirebaseAuth.Persistence })
    .getReactNativePersistence;
  try {
    return FirebaseAuth.initializeAuth(app, getReactNativePersistence ? { persistence: getReactNativePersistence(AsyncStorage) } : undefined);
  } catch {
    return FirebaseAuth.getAuth(app); // already initialised (fast refresh)
  }
}

/** Firebase Auth, created on first use and kept signed in across launches. */
export function getFirebaseAuth(): Promise<Auth> {
  if (authInstance) return Promise.resolve(authInstance);
  if (!initPromise) {
    initPromise = resolveConfig()
      .then((config) => {
        const app = getApps().length ? getApp() : initializeApp(config);
        authInstance = createAuth(app);
        return authInstance;
      })
      .catch((err) => {
        initPromise = null;
        throw err;
      });
  }
  return initPromise;
}

export const currentAuth = () => authInstance;

/** Turns Firebase error codes into sentences a person can act on. */
export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'That email and password don’t match. Check them and try again.',
    'auth/wrong-password': 'That email and password don’t match. Check them and try again.',
    'auth/user-not-found': 'That email and password don’t match. Check them and try again.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/email-already-in-use': 'An account with this email already exists. Log in instead.',
    'auth/weak-password': 'Use a password with at least 6 characters.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/network-request-failed': 'No connection. Check your internet and try again.',
    'auth/user-disabled': 'This account is disabled. Contact support.',
    'auth/requires-recent-login': 'For your security, log in again and retry.',
    'auth/no-account-yet': 'No CallsFlow account uses this Google address yet. Sign up first.',
  };
  return map[code] ?? ((err as Error)?.message || 'Something went wrong. Try again.');
}
