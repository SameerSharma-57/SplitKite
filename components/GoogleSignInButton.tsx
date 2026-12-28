import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/constants/Theme';

export function GoogleSignInButton({
  title = 'Continue with Google',
  onPress,
  loading,
  disabled,
}: {
  title?: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const theme = useAppTheme();
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
          opacity: isDisabled ? 0.55 : pressed ? 0.82 : 1,
        },
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={theme.text} />
      ) : (
        <View style={styles.inner}>
          <Ionicons name="logo-google" size={18} color="#EA4335" />
          <Text style={[styles.text, { color: theme.text }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function OrDivider() {
  const theme = useAppTheme();
  return (
    <View style={styles.dividerRow}>
      <View style={[styles.line, { backgroundColor: theme.border }]} />
      <Text style={[styles.orText, { color: theme.textMuted }]}>OR</Text>
      <View style={[styles.line, { backgroundColor: theme.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  text: {
    fontWeight: '700',
    fontSize: 15,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 16,
  },
  line: {
    flex: 1,
    height: 1,
  },
  orText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
});
