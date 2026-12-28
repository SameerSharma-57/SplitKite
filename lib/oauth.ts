import { makeRedirectUri } from 'expo-auth-session';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { supabase } from './supabase';

// Ensures OAuth redirect popups/tabs close cleanly on web.
WebBrowser.maybeCompleteAuthSession();

function extractParamsFromUrl(rawUrl: string): Record<string, string> {
  const params: Record<string, string> = {};
  const qIndex = rawUrl.indexOf('?');
  const hIndex = rawUrl.indexOf('#');

  if (qIndex !== -1) {
    const queryStr = rawUrl.slice(qIndex + 1, hIndex !== -1 && hIndex > qIndex ? hIndex : undefined);
    for (const [k, v] of new URLSearchParams(queryStr).entries()) {
      params[k] = v;
    }
  }
  if (hIndex !== -1) {
    const hashStr = rawUrl.slice(hIndex + 1);
    for (const [k, v] of new URLSearchParams(hashStr).entries()) {
      params[k] = v;
    }
  }
  return params;
}

/**
 * Starts Google OAuth via Supabase Auth on both Web and native (Android / iOS).
 * Returns `{ cancelled: true }` if the user dismisses the browser sheet without signing in.
 */
export async function signInWithGoogle(): Promise<{ cancelled: boolean }> {
  const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  const redirectTo =
    Platform.OS === 'web'
      ? typeof window !== 'undefined'
        ? window.location.origin
        : ''
      : isExpoGo
        ? makeRedirectUri({ path: 'auth/callback' })
        : makeRedirectUri({ scheme: 'splitkite', path: 'auth/callback' });

  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });
    if (error) throw error;
    // Web navigates away to Google and returns with the session in the URL.
    return { cancelled: false };
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error) throw error;
  if (!data?.url) throw new Error('Could not start Google sign-in.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success' || !result.url) {
    return { cancelled: true };
  }

  const params = extractParamsFromUrl(result.url);
  if (params.error_description || params.error) {
    throw new Error(params.error_description || params.error);
  }

  // Support both PKCE (`code`) and implicit (`access_token` + `refresh_token`) redirects.
  if (params.code) {
    const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(params.code);
    if (exchangeErr) throw exchangeErr;
    return { cancelled: false };
  }

  if (params.access_token && params.refresh_token) {
    const { error: sessionErr } = await supabase.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    });
    if (sessionErr) throw sessionErr;
    return { cancelled: false };
  }

  throw new Error('Google sign-in completed, but no session token was returned.');
}
