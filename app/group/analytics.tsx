import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { GroupAnalyticsView } from '@/components/GroupAnalyticsView';
import { ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchExpenses,
  fetchGroup,
  fetchGroupMembers,
  fetchProfilesByIds,
} from '@/lib/api';
import { getFriendlyErrorMessage } from '@/lib/errors';
import type { Expense, Group, GroupMember, Profile } from '@/lib/types';

export default function GroupAnalyticsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useAppTheme();
  const { user } = useAuth();

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [extraProfiles, setExtraProfiles] = useState<Record<string, Profile>>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const g = await fetchGroup(id);
      setGroup(g);

      if (g.is_self) {
        const [m, e] = await Promise.all([
          fetchGroupMembers(id),
          fetchExpenses({ nonGroupOnly: true }),
        ]);
        setMembers(m);
        setExpenses(e);

        const ids = new Set<string>();
        for (const exp of e) {
          exp.payers.forEach((p) => ids.add(p.user_id));
          exp.splits.forEach((s) => ids.add(s.user_id));
        }
        setExtraProfiles(await fetchProfilesByIds(Array.from(ids)));
      } else {
        const [m, e] = await Promise.all([
          fetchGroupMembers(id),
          fetchExpenses({ groupId: id }),
        ]);
        setMembers(m);
        setExpenses(e);
        setExtraProfiles({});
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Could not load group analytics.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const profilesMap = useMemo(() => {
    const map: Record<string, Profile> = { ...extraProfiles };
    for (const m of members) {
      if (m.profile) map[m.user_id] = m.profile;
    }
    return map;
  }, [members, extraProfiles]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <Stack.Screen options={{ title: 'Analytics' }} />
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <ScreenScroll
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load();
          }}
          tintColor={theme.primary}
        />
      }>
      <Stack.Screen
        options={{ title: group ? `${group.name} • Analytics` : 'Group Analytics' }}
      />

      {error ? (
        <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
          <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
        </View>
      ) : null}

      <GroupAnalyticsView
        group={group}
        expenses={expenses}
        profilesMap={profilesMap}
        userId={user?.id ?? ''}
      />
    </ScreenScroll>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
});
