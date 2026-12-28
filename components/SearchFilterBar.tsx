import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useAppTheme } from '@/constants/Theme';

export interface ActiveFilterChip {
  id: string;
  label: string;
  onRemove: () => void;
}

export interface FilterChipOption {
  value: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  dotColor?: string;
}

export function SearchFilterBar({
  query,
  onQueryChange,
  placeholder,
  activeCount,
  onOpenFilter,
  activeChips,
  onClearAll,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  placeholder: string;
  activeCount: number;
  onOpenFilter: () => void;
  activeChips: ActiveFilterChip[];
  onClearAll: () => void;
}) {
  const theme = useAppTheme();

  return (
    <View style={styles.container}>
      <View style={styles.barRow}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}>
          <Ionicons name="search-outline" size={18} color={theme.textMuted} />
          <TextInput
            value={query}
            onChangeText={onQueryChange}
            placeholder={placeholder}
            placeholderTextColor={theme.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => onQueryChange('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={onOpenFilter}
          accessibilityLabel="Open filters"
          style={({ pressed }) => [
            styles.filterBtn,
            {
              backgroundColor: activeCount > 0 ? theme.primarySoft : theme.surface,
              borderColor: activeCount > 0 ? theme.primary : theme.border,
              opacity: pressed ? 0.78 : 1,
            },
          ]}>
          <Ionicons
            name="options-outline"
            size={20}
            color={activeCount > 0 ? theme.primary : theme.text}
          />
          {activeCount > 0 ? (
            <View style={[styles.badge, { backgroundColor: theme.primary }]}>
              <Text style={[styles.badgeText, { color: theme.primaryText }]}>{activeCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {activeChips.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.activeChipsRow}>
          {activeChips.map((chip) => (
            <Pressable
              key={chip.id}
              onPress={chip.onRemove}
              style={({ pressed }) => [
                styles.activeChip,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.primary,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}>
              <Text style={[styles.activeChipText, { color: theme.primary }]}>{chip.label}</Text>
              <Ionicons name="close" size={13} color={theme.primary} />
            </Pressable>
          ))}
          <Pressable
            onPress={onClearAll}
            style={({ pressed }) => [
              styles.clearChip,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Text style={[styles.clearChipText, { color: theme.textMuted }]}>Clear all</Text>
          </Pressable>
        </ScrollView>
      ) : null}
    </View>
  );
}

export function FilterSheetModal({
  visible,
  title = 'Filters',
  onClose,
  onReset,
  children,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  onReset: () => void;
  children: React.ReactNode;
}) {
  const theme = useAppTheme();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={(e) => e.stopPropagation()}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: theme.text }]}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={24} color={theme.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.sheetBody}
            contentContainerStyle={{ paddingBottom: 12 }}
            showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>

          <View style={[styles.sheetFooter, { borderTopColor: theme.border }]}>
            <Pressable
              onPress={onReset}
              style={({ pressed }) => [
                styles.footerBtn,
                {
                  backgroundColor: theme.surfaceAlt,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <Text style={[styles.footerBtnText, { color: theme.text }]}>Reset</Text>
            </Pressable>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.footerBtn,
                {
                  flex: 1.5,
                  backgroundColor: theme.primary,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}>
              <Text style={[styles.footerBtnText, { color: theme.primaryText }]}>Done</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function FilterSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>{title}</Text>
      {children}
    </View>
  );
}

export function FilterChips({
  options,
  selectedValue,
  onSelect,
}: {
  options: FilterChipOption[];
  selectedValue: string;
  onSelect: (value: string) => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.chipsWrap}>
      {options.map((opt) => {
        const active = opt.value === selectedValue;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onSelect(opt.value)}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: active ? theme.primary : theme.surfaceAlt,
                borderColor: active ? theme.primary : theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}>
            {opt.dotColor ? (
              <View style={[styles.dot, { backgroundColor: opt.dotColor }]} />
            ) : opt.icon ? (
              <Ionicons
                name={opt.icon}
                size={14}
                color={active ? theme.primaryText : theme.textMuted}
              />
            ) : null}
            <Text
              style={[
                styles.chipText,
                { color: active ? theme.primaryText : theme.text },
              ]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FilterMultiChips({
  options,
  selectedValues,
  onToggle,
}: {
  options: FilterChipOption[];
  selectedValues: string[];
  onToggle: (value: string) => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.chipsWrap}>
      {options.map((opt) => {
        const active = selectedValues.includes(opt.value);
        return (
          <Pressable
            key={opt.value}
            onPress={() => onToggle(opt.value)}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: active ? theme.primarySoft : theme.surfaceAlt,
                borderColor: active ? theme.primary : theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}>
            {opt.dotColor ? (
              <View style={[styles.dot, { backgroundColor: opt.dotColor }]} />
            ) : opt.icon ? (
              <Ionicons
                name={opt.icon}
                size={14}
                color={active ? theme.primary : theme.textMuted}
              />
            ) : null}
            <Text
              style={[
                styles.chipText,
                { color: active ? theme.primary : theme.text },
              ]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 12,
    gap: 8,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: Platform.OS === 'ios' ? 10 : 6,
  },
  filterBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  activeChipsRow: {
    gap: 6,
    paddingVertical: 2,
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  activeChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  clearChip: {
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  clearChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingTop: 18,
    paddingHorizontal: 20,
    paddingBottom: 24,
    maxHeight: '82%',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  sheetBody: {
    flexGrow: 0,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    marginTop: 6,
  },
  footerBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  section: {
    marginBottom: 18,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
