import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/constants/Theme';
import { formatRelative, iconForAction } from '@/lib/activity';
import { formatMinor } from '@/lib/currency';
import type { ActivityLogEntry } from '@/lib/types';

export function ActivityEntryList({
  items,
  currentUserId,
  showGroupName = true,
}: {
  items: ActivityLogEntry[];
  currentUserId?: string;
  showGroupName?: boolean;
}) {
  const theme = useAppTheme();

  return (
    <View style={{ gap: 10 }}>
      {items.map((item) => {
        const meta = iconForAction(item.action);
        const bg =
          meta.tint === 'positive'
            ? theme.positiveSoft
            : meta.tint === 'negative'
              ? theme.negativeSoft
              : meta.tint === 'warning'
                ? theme.warningSoft
                : theme.primarySoft;
        const fg =
          meta.tint === 'positive'
            ? theme.positive
            : meta.tint === 'negative'
              ? theme.negative
              : meta.tint === 'warning'
                ? theme.warning
                : theme.primary;

        const actorName =
          item.actor_id === currentUserId ? 'You' : item.actor?.display_name ?? 'Someone';

        const amountText =
          typeof item.metadata?.amount_minor === 'number' &&
          typeof item.metadata?.currency === 'string'
            ? formatMinor(item.metadata.amount_minor, item.metadata.currency)
            : null;

        return (
          <Pressable
            key={item.id}
            onPress={() => {
              if (item.expense_id) {
                router.push({ pathname: '/expense/[id]', params: { id: item.expense_id } });
              } else if (showGroupName && item.group_id) {
                router.push({ pathname: '/group/[id]', params: { id: item.group_id } });
              }
            }}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}>
            <View style={[styles.iconBox, { backgroundColor: bg }]}>
              <Ionicons name={meta.icon} size={20} color={fg} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>
                {actorName}: {item.summary}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                {showGroupName && item.group?.name ? `${item.group.name} • ` : ''}
                {formatRelative(item.created_at)}
              </Text>
            </View>
            {amountText ? (
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>
                {amountText}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
