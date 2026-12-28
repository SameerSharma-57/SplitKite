import { useFonts } from 'expo-font';
import { DarkTheme as NavDark, DefaultTheme as NavLight, Stack, ThemeProvider, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import 'react-native-reanimated';

import { SetupRequiredView } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}

function RootLayoutNav() {
  const theme = useAppTheme();
  const { configured, loading, session } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (!configured || loading) return;
    const inAuthGroup = segments[0] === '(auth)';

    if (!session && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (session && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [configured, loading, session, segments]);

  const navTheme = {
    ...(theme.isDark ? NavDark : NavLight),
    colors: {
      ...(theme.isDark ? NavDark.colors : NavLight.colors),
      primary: theme.primary,
      background: theme.bg,
      card: theme.surface,
      text: theme.text,
      border: theme.border,
    },
  };

  if (!configured) {
    return (
      <ThemeProvider value={navTheme}>
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <SetupRequiredView />
      </ThemeProvider>
    );
  }

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.bg,
        }}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.surface },
          headerTintColor: theme.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.bg },
        }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="group/[id]" options={{ title: 'Group' }} />
        <Stack.Screen name="friend/[id]" options={{ title: 'Friend' }} />
        <Stack.Screen name="group/analytics" options={{ title: 'Group Analytics' }} />
        <Stack.Screen name="group/settings" options={{ title: 'Group settings' }} />
        <Stack.Screen name="analytics/category" options={{ title: 'Category trend' }} />
        <Stack.Screen
          name="expense/new"
          options={{ title: 'Add Expense', presentation: 'modal' }}
        />
        <Stack.Screen name="expense/split" options={{ title: 'Adjust split' }} />
        <Stack.Screen name="expense/payers" options={{ title: 'Enter paid amounts' }} />
        <Stack.Screen name="expense/[id]" options={{ title: 'Expense Details' }} />
        <Stack.Screen
          name="settle"
          options={{ title: 'Settle Up', presentation: 'modal' }}
        />
      </Stack>
    </ThemeProvider>
  );
}
