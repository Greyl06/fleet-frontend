import type { AccountInfo, PublicClientApplication } from '@azure/msal-browser';

const tenantId = import.meta.env.VITE_ENTRA_TENANT_ID ?? '';
const clientId = import.meta.env.VITE_ENTRA_CLIENT_ID ?? '';
export const entraApiScope = import.meta.env.VITE_ENTRA_API_SCOPE ?? '';
export const entraEnabled = Boolean(tenantId && clientId && entraApiScope);

/*
 * The Microsoft library (MSAL) is loaded only when Microsoft sign-in is configured, so
 * deployments and users on local sign-in never download it.
 */
let clientPromise: Promise<PublicClientApplication> | undefined;
let loadedClient: PublicClientApplication | null = null;

function getMsalClient(): Promise<PublicClientApplication> {
  clientPromise ??= import('@azure/msal-browser').then(async ({ PublicClientApplication }) => {
    const client = new PublicClientApplication({
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${tenantId || 'organizations'}`,
        redirectUri:
          typeof window === 'undefined' ? 'http://localhost:5173' : window.location.origin,
      },
      cache: { cacheLocation: 'sessionStorage' },
    });
    await client.initialize();
    const result = await client.handleRedirectPromise();
    if (result?.account) client.setActiveAccount(result.account);
    loadedClient = client;
    return client;
  });
  return clientPromise;
}

/** Completes a pending Microsoft redirect before the app renders. No-op without Entra. */
export function initializeAuthClient(): Promise<void> {
  return entraEnabled ? getMsalClient().then(() => undefined) : Promise.resolve();
}

/**
 * Whether a Microsoft account is active. Synchronous, so requests without one start at once;
 * main.tsx finishes loading the client before the app renders.
 */
export function hasEntraAccount(): boolean {
  return loadedClient?.getActiveAccount() != null;
}

/** Access token for the active Microsoft account, or null when none is signed in. */
export async function acquireEntraAccessToken(): Promise<string | null> {
  if (!entraEnabled) return null;
  const client = await getMsalClient();
  const account = client.getActiveAccount();
  if (!account) return null;
  const result = await client.acquireTokenSilent({ account, scopes: [entraApiScope] });
  return result.accessToken;
}

/** Forgets the active Microsoft account. Without a loaded client there is none to forget. */
export function clearEntraAccount(): void {
  loadedClient?.setActiveAccount(null);
}

/** Opens the Microsoft sign-in popup and makes the returned account active. */
export async function signInWithEntraPopup(): Promise<AccountInfo | null> {
  const client = await getMsalClient();
  const result = await client.loginPopup({ scopes: [entraApiScope] });
  if (result.account) client.setActiveAccount(result.account);
  return result.account ?? null;
}
