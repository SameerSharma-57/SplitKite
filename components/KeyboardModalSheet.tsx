import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/constants/Theme';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';

import { KeyboardScrollContext, type MeasurableView } from './ui';

type ScrollViewRef = React.ComponentRef<typeof ScrollView>;

/**
 * Dark-mode bottom-sheet Modal designed for forms containing TextInput / Field.
 * - Uses `statusBarTranslucent` + `navigationBarTranslucent` for Android edge-to-edge
 *   and lifts directly by `keyboardHeight` so the sheet ALWAYS sits above the keyboard.
 * - Scrolling is enabled only when the keyboard is open (or if content overflows),
 *   and stays locked when the keyboard is closed and content fits.
 * - Automatically scrolls a focused Field into view just above the keyboard.
 */
export function KeyboardModalSheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { isKeyboardVisible, keyboardHeight, keyboardTopY } = useKeyboardInset();

  const scrollRef = useRef<ScrollViewRef>(null);
  const scrollYRef = useRef(0);
  const focusedRef = useRef<MeasurableView | null>(null);

  const [contentHeight, setContentHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  const bottomPad = Platform.OS === 'web' || !isKeyboardVisible ? 0 : keyboardHeight;

  const scrollNodeIntoView = useCallback(
    (node: MeasurableView | null) => {
      if (!node || !scrollRef.current || !isKeyboardVisible || Platform.OS === 'web') return;
      const limitY = keyboardTopY - 24;
      node.measureInWindow((_x, y, _w, h) => {
        const delta = y + h - limitY;
        if (delta > 0) {
          scrollRef.current?.scrollTo({
            y: Math.max(0, scrollYRef.current + delta),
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
      setTimeout(() => scrollNodeIntoView(node), 120);
    },
    [scrollNodeIntoView]
  );

  useEffect(() => {
    if (visible && isKeyboardVisible && focusedRef.current) {
      const timer = setTimeout(() => scrollNodeIntoView(focusedRef.current), 200);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [visible, isKeyboardVisible, keyboardHeight, scrollNodeIntoView]);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollYRef.current = e.nativeEvent.contentOffset.y;
  }, []);

  const handleDismiss = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const winH = Dimensions.get('window').height;
  const availableH = Math.max(220, winH - bottomPad - 84);
  const overflowsWithoutKeyboard = contentHeight > viewportHeight + 2 && viewportHeight > 0;
  const shouldScroll = isKeyboardVisible || overflowsWithoutKeyboard;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={handleDismiss}>
      <View style={[styles.backdrop, { paddingBottom: bottomPad }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              maxHeight: availableH,
              paddingBottom: isKeyboardVisible ? 20 : Math.max(24, insets.bottom + 14),
            },
          ]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
            <Pressable onPress={handleDismiss} hitSlop={8}>
              <Ionicons name="close" size={24} color={theme.textMuted} />
            </Pressable>
          </View>

          <KeyboardScrollContext.Provider value={{ onFieldFocus: handleFieldFocus }}>
            <ScrollView
              ref={scrollRef}
              scrollEnabled={shouldScroll}
              bounces={shouldScroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={shouldScroll}
              onScroll={handleScroll}
              scrollEventThrottle={16}
              onLayout={(e) => setViewportHeight(e.nativeEvent.layout.height)}
              onContentSizeChange={(_w, h) => setContentHeight(h)}
              contentContainerStyle={[
                styles.scrollBody,
                { paddingBottom: isKeyboardVisible ? 20 : 8 },
              ]}>
              {children}
            </ScrollView>
          </KeyboardScrollContext.Provider>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
  },
  scrollBody: {
    flexGrow: 0,
  },
});
