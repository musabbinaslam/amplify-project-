/**
 * Password reset: when the backend cannot send mail itself, Firebase errors
 * must reach the forgot-password screen — except auth/user-not-found, which
 * stays silent so we do not reveal whether an account exists.
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/lib/queryClient', () => ({ queryClient: { clear: jest.fn(), invalidateQueries: jest.fn() } }));

const mockApi = jest.fn();
jest.mock('@/lib/api', () => ({ api: (...args: unknown[]) => mockApi(...args) }));

const mockGetFirebaseAuth = jest.fn();
jest.mock('@/lib/firebase', () => ({ getFirebaseAuth: () => mockGetFirebaseAuth() }));

const mockSendPasswordResetEmail = jest.fn();
jest.mock('firebase/auth', () => ({
  GoogleAuthProvider: { credential: jest.fn() },
  createUserWithEmailAndPassword: jest.fn(),
  getAdditionalUserInfo: jest.fn(),
  onAuthStateChanged: jest.fn(),
  sendEmailVerification: jest.fn(),
  sendPasswordResetEmail: (...args: unknown[]) => mockSendPasswordResetEmail(...args),
  signInWithCredential: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
  updateProfile: jest.fn(),
}));

import { useAuth } from '@/store/auth';

const EMAIL = 'agent@agency.com';
const AUTH = { currentUser: null };

beforeEach(() => {
  mockApi.mockReset();
  mockGetFirebaseAuth.mockReset();
  mockSendPasswordResetEmail.mockReset();
  mockGetFirebaseAuth.mockResolvedValue(AUTH);
});

describe('sendPasswordReset fallback', () => {
  it('does not call Firebase when the backend sent the email', async () => {
    mockApi.mockResolvedValue({ ok: true });
    await useAuth.getState().sendPasswordReset(EMAIL);
    expect(mockSendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it('resolves when Firebase reports no account', async () => {
    mockApi.mockResolvedValue({ ok: true, fallbackClientReset: true });
    mockSendPasswordResetEmail.mockRejectedValue(Object.assign(new Error('no user'), { code: 'auth/user-not-found' }));
    await expect(useAuth.getState().sendPasswordReset(EMAIL)).resolves.toBeUndefined();
  });

  it('propagates other Firebase failures so the screen can show them', async () => {
    mockApi.mockResolvedValue({ ok: true, fallbackClientReset: true });
    const err = Object.assign(new Error('quota'), { code: 'auth/too-many-requests' });
    mockSendPasswordResetEmail.mockRejectedValue(err);
    await expect(useAuth.getState().sendPasswordReset(EMAIL)).rejects.toBe(err);
  });
});
