import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

// Single authorized owner account (configurable via VITE_AUTHORIZED_EMAIL, defaults to owner email)
export const AUTHORIZED_EMAIL = (
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_AUTHORIZED_EMAIL) ||
  'obedjoel@gmail.com'
)
  .trim()
  .toLowerCase();

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const firebaseAuth = getAuth(app);

// Strictly in-memory OAuth access token cache (NEVER persisted to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0; // epoch ms
let isSigningIn = false;

// Default conservative lifetime for Google OAuth access tokens (55 minutes)
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;
const EXPIRY_SAFETY_BUFFER_MS = 60 * 1000;

export function isAuthorizedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === AUTHORIZED_EMAIL;
}

export interface AuthStateSnapshot {
  user: User | null;
  authorized: boolean;
  hasWorkspaceAccess: boolean;
  accessTokenExpiresAt: number;
}

function buildGoogleProvider(forceConsent = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({
    login_hint: AUTHORIZED_EMAIL,
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  });
  return provider;
}

export function getAuthSnapshot(): AuthStateSnapshot {
  const user = firebaseAuth.currentUser;
  const authorized = isAuthorizedEmail(user?.email);
  const hasWorkspaceAccess = authorized && getAccessToken() !== null;
  return {
    user: authorized ? user : null,
    authorized,
    hasWorkspaceAccess,
    accessTokenExpiresAt: hasWorkspaceAccess ? cachedAccessTokenExpiresAt : 0,
  };
}

export const initAuth = (
  onAuthSuccess?: (user: User, hasWorkspaceAccess: boolean) => void,
  onAuthFailure?: (reason?: string) => void
) => {
  return onAuthStateChanged(firebaseAuth, async (user: User | null) => {
    if (user) {
      if (!isAuthorizedEmail(user.email)) {
        // Unauthorized account: sign out immediately and clear memory cache
        cachedAccessToken = null;
        cachedAccessTokenExpiresAt = 0;
        if (!isSigningIn) {
          await firebaseAuth.signOut().catch(() => {});
        }
        if (onAuthFailure) {
          onAuthFailure(
            `Cuenta no autorizada (${user.email || 'sin correo'}). Esta aplicación está restringida exclusivamente a ${AUTHORIZED_EMAIL}.`
          );
        }
        return;
      }

      if (onAuthSuccess) {
        onAuthSuccess(user, getAccessToken() !== null);
      }
    } else {
      cachedAccessToken = null;
      cachedAccessTokenExpiresAt = 0;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (
  options?: { forceConsent?: boolean }
): Promise<{ user: User; accessToken: string; idToken: string }> => {
  try {
    isSigningIn = true;
    const provider = buildGoogleProvider(Boolean(options?.forceConsent));
    const result = await signInWithPopup(firebaseAuth, provider);

    // Enforce single authorized account immediately
    if (!isAuthorizedEmail(result.user?.email)) {
      cachedAccessToken = null;
      cachedAccessTokenExpiresAt = 0;
      await firebaseAuth.signOut().catch(() => {});
      throw new Error(
        `Acceso denegado: la cuenta "${result.user?.email || 'desconocida'}" no está autorizada. Inicia sesión con ${AUTHORIZED_EMAIL}.`
      );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;

    if (!accessToken) {
      cachedAccessToken = null;
      cachedAccessTokenExpiresAt = 0;
      throw new Error(
        'Google no entregó un token de acceso para Drive y Sheets. Autoriza los permisos solicitados e intenta nuevamente.'
      );
    }

    cachedAccessToken = accessToken;
    cachedAccessTokenExpiresAt = Date.now() + DEFAULT_TOKEN_TTL_MS;

    // Separate Firebase ID token (for app backend only, NEVER sent to Google Drive/Sheets)
    const idToken = await result.user.getIdToken();
    return { user: result.user, accessToken, idToken };
  } catch (error: any) {
    console.error('Google sign-in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

/**
 * Returns the live in-memory OAuth access token for Google Drive & Google Sheets APIs,
 * or null if missing or expired. Never returns a Firebase ID token.
 */
export const getAccessToken = (): string | null => {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedAccessTokenExpiresAt - EXPIRY_SAFETY_BUFFER_MS) {
    cachedAccessToken = null;
    cachedAccessTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
};

/**
 * Marks the in-memory OAuth access token as invalid (e.g. after HTTP 401 from Drive/Sheets).
 */
export const invalidateAccessToken = (): void => {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
};

/**
 * Returns the remaining lifetime of the current OAuth access token in milliseconds.
 */
export const getAccessTokenRemainingMs = (): number => {
  if (!getAccessToken()) return 0;
  return Math.max(0, cachedAccessTokenExpiresAt - Date.now());
};

/**
 * Returns the Firebase Authentication ID token (for internal Express API routes only).
 * Must NEVER be used as an Authorization bearer token for Google Drive or Google Sheets.
 */
export const getIdToken = async (): Promise<string | null> => {
  if (firebaseAuth.currentUser && isAuthorizedEmail(firebaseAuth.currentUser.email)) {
    return await firebaseAuth.currentUser.getIdToken();
  }
  return null;
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
  await firebaseAuth.signOut();
};
