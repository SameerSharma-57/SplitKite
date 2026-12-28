import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import {
  Avatar,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  ScreenScroll,
} from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import { addFriendByEmail, fetchExpenses, fetchFriends, fetchProfilesByIds } from '@/lib/api';
import { getUserFriendBalances } from '@/lib/balances';
import { formatMinor } from '@/lib/currency';
import { getFriendlyErrorMessage, isNetworkError } from '@/lib/errors';
import type { CurrencyAmount, Expense, Profile } from '@/lib/types';

export default function FriendsScreen() {
  const theme = useAppTheme();
  const { user, profile } = useAuth();

  const [friends, setFriends] = useState<Profile[]>([]);
  const [extraProfiles, setExtraProfiles] = useState<Record<string, Profile>>({});
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsNetwork, setErrorIsNetwork] = useState(false);

  const [addVisible, setAddVisible] = useState(false);
  const [email, setEmail] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      setError(null);
      setErrorIsNetwork(false);
      const [f, e] = await Promise.all([fetchFriends(user.id), fetchExpenses()]);
      setFriends(f);
      setExpenses(e);

      const userIds = new Set<string>();
      for (const exp of e) {
        exp.payers.forEach((p) => userIds.add(p.user_id));
        exp.splits.forEach((s) => userIds.add(s.user_id));
      }
      userIds.delete(user.id);
      const profileMap = await fetchProfilesByIds(Array.from(userIds));
      setExtraProfiles(profileMap);
      setHasLoaded(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to load friends.'));
      setErrorIsNetwork(isNetworkError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const balancesByFriend = useMemo(
    () => (user ? getUserFriendBalances(expenses, user.id, false) : new Map<string, CurrencyAmount[]>()),
    [expenses, user]
  );

  const preferredCurrency = (profile?.default_currency ?? 'INR').toUpperCase();

  const peopleList = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const f of friends) map.set(f.id, f);
    for (const [id, p] of Object.entries(extraProfiles)) {
      if (!map.has(id)) map.set(id, p);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.display_name.localeCompare(b.display_name)
    );
  }, [friends, extraProfiles]);

  async function handleAddFriend() {
    setFormErr(null);
    if (!email.trim()) {
      setFormErr("Enter your friend's registered email.");
      return;
    }
    setSubmitting(true);
    try {
      await addFriendByEmail(email.trim());
      setEmail('');
      setAddVisible(false);
      await loadData();
    } catch (err) {
      setFormErr(getFriendlyErrorMessage(err, 'Could not add friend.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <LoadingState message="Loading your friends..." />
      </View>
    );
  }

  if (error && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <ErrorState
          message={error}
          isNetwork={errorIsNetwork}
          onRetry={() => {
            setLoading(true);
            loadData();
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScreenScroll
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
            tintColor={theme.primary}
          />
        }>
        <PrimaryButton
          title="Add friend by email"
          icon="person-add-outline"
          onPress={() => {
            setFormErr(null);
            setAddVisible(true);
          }}
          style={{ marginBottom: 18 }}
        />

        {error ? (
          <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
            <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
          </View>
        ) : null}

        {peopleList.length === 0 ? (
          <EmptyState
            icon="person-outline"
            title="No friends yet"
            subtitle="Add a friend by their account email, or join a shared group together."
          />
        ) : (
          <View style={{ gap: 10 }}>
            {peopleList.map((person) => {
              const bal = balancesByFriend.get(person.id) ?? [];
              const primary =
                bal.find((b) => b.currency.toUpperCase() === preferredCurrency) ?? bal[0] ?? null;
              const extraCount = bal.length > 1 ? bal.length - 1 : 0;
              return (
                <Pressable
                  key={person.id}
                  onPress={() =>
                    router.push({
                      pathname: '/friend/[id]',
                      params: { id: person.id, name: person.display_name },
                    })
                  }
                  style={({ pressed }) => [
                    styles.row,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}>
                  <Avatar name={person.display_name} uri={person.avatar_url} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
                      {person.display_name}
                    </Text>
                    <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 12 }}>
                      {person.email}
                    </Text>
                  </View>
                  {!primary ? (
                    <Text style={{ color: theme.textMuted, fontSize: 13, fontWeight: '500' }}>
                      settled up
                    </Text>
                  ) : (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text
                        style={{
                          color: primary.amount_minor > 0 ? theme.positive : theme.negative,
                          fontSize: 11,
                          fontWeight: '600',
                        }}>
                        {primary.amount_minor > 0 ? 'you are owed' : 'you owe'}
                      </Text>
                      <Text
                        style={{
                          color: primary.amount_minor > 0 ? theme.positive : theme.negative,
                          fontSize: 14,
                          fontWeight: '700',
                        }}>
                        {formatMinor(Math.abs(primary.amount_minor), primary.currency)}
                      </Text>
                      {extraCount > 0 ? (
                        <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '600' }}>
                          {`+${extraCount} other`}
                        </Text>
                      ) : null}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </ScreenScroll>

      <Modal
        visible={addVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>Add a friend</Text>
              <Pressable onPress={() => setAddVisible(false)}>
                <Ionicons name="close" size={24} color={theme.textMuted} />
              </Pressable>
            </View>
            <Field
              label="Friend's email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="friend@example.com"
            />
            {formErr ? (
              <Text style={{ color: theme.negative, fontSize: 13, marginBottom: 10 }}>{formErr}</Text>
            ) : null}
            <PrimaryButton title="Add friend" onPress={handleAddFriend} loading={submitting} />
          </View>
        </View>
      </Modal>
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
  name: {
    fontSize: 15,
    fontWeight: '700',
  },
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
});
