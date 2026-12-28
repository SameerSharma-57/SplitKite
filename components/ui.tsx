import Ionicons from '@expo/vector-icons/Ionicons';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type TextInputProps,
  type ViewStyle,
  View,
} from 'react-native';

import { MAX_WEB_WIDTH, useAppTheme } from '@/constants/Theme';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { formatMinor } from '@/lib/currency';
import type { CurrencyAmount } from '@/lib/types';

export type MeasurableView = React.ComponentRef<typeof View>;
type ScrollViewRef = React.ComponentRef<typeof ScrollView>;

export interface KeyboardScrollContextValue {
  onFieldFocus: (node: MeasurableView | null) => void;
}

export const KeyboardScrollContext = createContext<KeyboardScrollContextValue | null>(null);

export function ScreenScroll({
  children,
  refreshControl,
  contentContainerStyle,
}: {
  children: React.ReactNode;
  refreshControl?: React.ComponentProps<typeof ScrollView>['refreshControl'];
  contentContainerStyle?: ViewStyle;
}) {
  const theme = useAppTheme();
  const { isKeyboardVisible, keyboardHeight, keyboardTopY } = useKeyboardInset();

  const scrollRef = useRef<ScrollViewRef>(null);
  const scrollYRef = useRef(0);
  const focusedRef = useRef<MeasurableView | null>(null);

  const scrollNodeIntoView = useCallback(
    (node: MeasurableView | null) => {
      if (!node || !scrollRef.current || !isKeyboardVisible || Platform.OS === 'web') return;
      node.measureInWindow((_x, y, _w, h) => {
        const nodeBottom = y + h;
        const targetLimit = keyboardTopY - 24;
        const delta = nodeBottom - targetLimit;
        if (delta > 0) {
          scrollRef.current?.scrollTo({
            y: Math.max(0, scrollYRef.current + delta),
            animated: true,
          });
        } else if (y < 72) {
          scrollRef.current?.scrollTo({
            y: Math.max(0, scrollYRef.current + (y - 84)),
            animated: true,
          });
        }
      });
    },
    [isKeyboardVisible, keyboardTopY]
  );

  const handleFieldFocus = useCallback(
    (node: MeasurableView | null) => {
      focusedRef.current = node;
      if (isKeyboardVisible) {
        setTimeout(() => scrollNodeIntoView(node), 100);
      }
    },
    [isKeyboardVisible, scrollNodeIntoView]
  );

  useEffect(() => {
    if (isKeyboardVisible && focusedRef.current) {
      const timer = setTimeout(() => scrollNodeIntoView(focusedRef.current), 180);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isKeyboardVisible, keyboardHeight, scrollNodeIntoView]);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = e.nativeEvent.contentOffset.y;
  }, []);

  const baseBottom =
    typeof contentContainerStyle?.paddingBottom === 'number'
      ? contentContainerStyle.paddingBottom
      : styles.scrollOuter.paddingBottom;
  const effectiveBottom =
    Platform.OS === 'web' || !isKeyboardVisible ? baseBottom : baseBottom + keyboardHeight + 28;

  return (
    <KeyboardScrollContext.Provider value={{ onFieldFocus: handleFieldFocus }}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1, backgroundColor: theme.bg }}
        refreshControl={refreshControl}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scrollOuter,
          contentContainerStyle,
          { paddingBottom: effectiveBottom },
        ]}>
        <View style={styles.webInner}>{children}</View>
      </ScrollView>
    </KeyboardScrollContext.Provider>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const theme = useAppTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

export function PrimaryButton({
  title,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  icon?: keyof typeof Ionicons.glyphMap;
  style?: ViewStyle;
}) {
  const theme = useAppTheme();

  const bg =
    variant === 'primary'
      ? theme.primary
      : variant === 'danger'
        ? theme.negative
        : variant === 'secondary'
          ? theme.surfaceAlt
          : 'transparent';

  const fg =
    variant === 'primary'
      ? theme.primaryText
      : variant === 'danger'
        ? '#FFFFFF'
        : variant === 'secondary'
          ? theme.text
          : theme.primary;

  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor: variant === 'ghost' ? theme.primary : 'transparent',
          borderWidth: variant === 'ghost' ? 1 : 0,
          opacity: isDisabled ? 0.55 : pressed ? 0.82 : 1,
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  error,
  style,
  onFocus,
  ...props
}: TextInputProps & { label: string; error?: string | null }) {
  const theme = useAppTheme();
  const keyboardScroll = useContext(KeyboardScrollContext);
  const wrapRef = useRef<MeasurableView>(null);

  return (
    <View ref={wrapRef} collapsable={false} style={{ marginBottom: 14 }}>
      <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>{label}</Text>
      <TextInput
        placeholderTextColor={theme.textMuted}
        {...props}
        onFocus={(e) => {
          keyboardScroll?.onFieldFocus(wrapRef.current);
          onFocus?.(e);
        }}
        style={[
          styles.input,
          {
            backgroundColor: theme.surfaceAlt,
            borderColor: error ? theme.negative : theme.border,
            color: theme.text,
          },
          style,
        ]}
      />
      {error ? <Text style={[styles.errorText, { color: theme.negative }]}>{error}</Text> : null}
    </View>
  );
}

export function Avatar({
  name,
  size = 38,
  uri,
}: {
  name: string;
  size?: number;
  uri?: string | null;
}) {
  const theme = useAppTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const validUri = uri && /^https?:\/\//i.test(uri.trim()) ? uri.trim() : null;

  if (validUri && failedUri !== validUri) {
    return (
      <Image
        source={{ uri: validUri }}
        onError={() => setFailedUri(validUri)}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.surfaceAlt,
        }}
      />
    );
  }

  const initials = (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: theme.primary, fontWeight: '700', fontSize: size * 0.38 }}>
        {initials || '?'}
      </Text>
    </View>
  );
}

export function BalanceLines({
  balances,
  align = 'right',
  emptyLabel = 'settled up',
}: {
  balances: CurrencyAmount[];
  align?: 'left' | 'right';
  emptyLabel?: string;
}) {
  const theme = useAppTheme();
  const textAlign = align;

  if (balances.length === 0) {
    return (
      <Text style={{ color: theme.textMuted, fontSize: 13, fontWeight: '500', textAlign }}>
        {emptyLabel}
      </Text>
    );
  }

  return (
    <View style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start', gap: 2 }}>
      {balances.map((b) => {
        const positive = b.amount_minor > 0;
        const color = positive ? theme.positive : theme.negative;
        return (
          <View key={b.currency} style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start' }}>
            <Text style={{ color, fontSize: 11, fontWeight: '600', textAlign }}>
              {positive ? 'you are owed' : 'you owe'}
            </Text>
            <Text style={{ color, fontSize: 14, fontWeight: '700', textAlign }}>
              {formatMinor(Math.abs(b.amount_minor), b.currency)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  actionTitle,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.emptyWrap}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.primarySoft }]}>
        <Ionicons name={icon} size={28} color={theme.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.emptySubtitle, { color: theme.textMuted }]}>{subtitle}</Text>
      {actionTitle && onAction ? (
        <PrimaryButton title={actionTitle} onPress={onAction} style={{ marginTop: 16 }} />
      ) : null}
    </View>
  );
}

export function LoadingState({ message = 'Loading...' }: { message?: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.stateWrap}>
      <ActivityIndicator size="large" color={theme.primary} />
      <Text style={[styles.stateSubtitle, { color: theme.textMuted, marginTop: 12 }]}>
        {message}
      </Text>
    </View>
  );
}

export function ErrorState({
  message,
  isNetwork = false,
  onRetry,
}: {
  message: string;
  isNetwork?: boolean;
  onRetry?: () => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.stateWrap}>
      <View
        style={[
          styles.emptyIcon,
          { backgroundColor: isNetwork ? theme.warningSoft : theme.negativeSoft },
        ]}>
        <Ionicons
          name={isNetwork ? 'cloud-offline-outline' : 'alert-circle-outline'}
          size={28}
          color={isNetwork ? theme.warning : theme.negative}
        />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>
        {isNetwork ? "Can't reach server" : 'Something went wrong'}
      </Text>
      <Text style={[styles.stateSubtitle, { color: theme.textMuted }]}>{message}</Text>
      {onRetry ? (
        <PrimaryButton
          title="Try again"
          icon="refresh-outline"
          onPress={onRetry}
          style={{ marginTop: 18, minWidth: 150 }}
        />
      ) : null}
    </View>
  );
}

export function SetupRequiredView() {
  const theme = useAppTheme();
  return (
    <ScreenScroll contentContainerStyle={{ paddingTop: 48 }}>
      <Card style={{ gap: 12 }}>
        <View style={[styles.emptyIcon, { backgroundColor: theme.warningSoft, alignSelf: 'flex-start' }]}>
          <Ionicons name="construct-outline" size={26} color={theme.warning} />
        </View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: theme.text }}>
          Connect your Supabase project
        </Text>
        <Text style={{ fontSize: 14, lineHeight: 21, color: theme.textMuted }}>
          SplitKite is ready to run! Add your free Supabase credentials to start signing in, creating
          groups, and splitting expenses across Android and Web.
        </Text>
        <View style={[styles.codeBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Text style={[styles.codeText, { color: theme.text }]}>
            {`1. Create a free project at supabase.com
2. Run supabase/migrations/0001_initial_schema.sql
   in Supabase → SQL Editor
3. Copy .env.example → .env and fill in:
   EXPO_PUBLIC_SUPABASE_URL=...
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
4. Restart Expo (npx expo start -c)`}
          </Text>
        </View>
      </Card>
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  scrollOuter: {
    padding: 16,
    paddingBottom: 40,
    alignItems: 'center',
  },
  webInner: {
    width: '100%',
    maxWidth: MAX_WEB_WIDTH,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  button: {
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  buttonText: {
    fontWeight: '700',
    fontSize: 15,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 13 : 10,
    fontSize: 15,
  },
  errorText: {
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 320,
  },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 48,
  },
  stateSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 300,
  },
  codeBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  codeText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    lineHeight: 19,
  },
});
