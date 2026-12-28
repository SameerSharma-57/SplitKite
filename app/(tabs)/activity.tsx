import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';

import { ActivityEntryList } from '@/components/ActivityEntryList';
import {
  type ActiveFilterChip,
  FilterChips,
  FilterSection,
  FilterSheetModal,
  SearchFilterBar,
} from '@/components/SearchFilterBar';
import { EmptyState, ErrorState, LoadingState, ScreenScroll } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  ACTION_OPTIONS,
  ACTIVITY_DATE_OPTIONS,
  ACTOR_OPTIONS,
  type ActionFilter,
  type ActivityDateFilter,
  type ActorFilter,
  matchesAction,
  matchesActivityDate,
} from '@/lib/activity';
import { fetchActivity } from '@/lib/api';
import { getFriendlyErrorMessage, isNetworkError } from '@/lib/errors';
import type { ActivityLogEntry } from '@/lib/types';

export default function ActivityScreen() {
  const theme = useAppTheme();
  const { user } = useAuth();
  const [items, setItems] = useState<ActivityLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorIsNetwork, setErrorIsNetwork] = useState(false);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterVisible, setFilterVisible] = useState(false);
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [actorFilter, setActorFilter] = useState<ActorFilter>('all');
  const [dateFilter, setDateFilter] = useState<ActivityDateFilter>('all');

  const load = useCallback(async () => {
    try {
      setError(null);
      setErrorIsNetwork(false);
      const data = await fetchActivity(60);
      setItems(data);
      setHasLoaded(true);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Failed to load activity.'));
      setErrorIsNetwork(isNetworkError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const groupOptions = useMemo(() => {
    const groups = new Map<string, string>();
    let hasDirect = false;
    for (const item of items) {
      if (!item.group_id) {
        hasDirect = true;
      } else if (item.group?.name) {
        groups.set(item.group_id, item.group.name);
      }
    }
    const sortedGroups = Array.from(groups.entries())
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
    return [
      { value: 'all', label: 'All' },
      ...(hasDirect ? [{ value: 'direct', label: '1:1 (Non-group)' }] : []),
      ...sortedGroups,
    ];
  }, [items]);

  const resetFilters = useCallback(() => {
    setActionFilter('all');
    setGroupFilter('all');
    setActorFilter('all');
    setDateFilter('all');
  }, []);

  const clearAllSearchAndFilters = useCallback(() => {
    setSearchQuery('');
    resetFilters();
  }, [resetFilters]);

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (actionFilter !== 'all') {
      const label = ACTION_OPTIONS.find((o) => o.value === actionFilter)?.label ?? actionFilter;
      chips.push({ id: 'action', label, onRemove: () => setActionFilter('all') });
    }
    if (groupFilter !== 'all') {
      const label = groupOptions.find((o) => o.value === groupFilter)?.label ?? 'Group';
      chips.push({ id: 'group', label, onRemove: () => setGroupFilter('all') });
    }
    if (actorFilter !== 'all') {
      const label = ACTOR_OPTIONS.find((o) => o.value === actorFilter)?.label ?? actorFilter;
      chips.push({ id: 'actor', label, onRemove: () => setActorFilter('all') });
    }
    if (dateFilter !== 'all') {
      const label =
        ACTIVITY_DATE_OPTIONS.find((o) => o.value === dateFilter)?.label ?? dateFilter;
      chips.push({ id: 'date', label, onRemove: () => setDateFilter('all') });
    }
    return chips;
  }, [actionFilter, groupFilter, actorFilter, dateFilter, groupOptions]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!matchesAction(item.action, actionFilter)) return false;

      if (groupFilter === 'direct' && item.group_id !== null) return false;
      if (groupFilter !== 'all' && groupFilter !== 'direct' && item.group_id !== groupFilter) {
        return false;
      }

      if (actorFilter === 'me' && item.actor_id !== user?.id) return false;
      if (actorFilter === 'others' && item.actor_id === user?.id) return false;

      if (!matchesActivityDate(item.created_at, dateFilter)) return false;

      if (q.length > 0) {
        const actorName =
          item.actor_id === user?.id ? 'you' : (item.actor?.display_name ?? 'someone').toLowerCase();
        const groupName = (item.group?.name ?? '1:1 self non-group').toLowerCase();
        if (
          !item.summary.toLowerCase().includes(q) &&
          !actorName.includes(q) &&
          !groupName.includes(q)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [items, searchQuery, actionFilter, groupFilter, actorFilter, dateFilter, user?.id]);

  if (loading && !hasLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.bg }}>
        <LoadingState message="Loading activity..." />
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
            load();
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
              load();
            }}
            tintColor={theme.primary}
          />
        }>
        {error ? (
          <View style={[styles.errBanner, { backgroundColor: theme.negativeSoft }]}>
            <Text style={{ color: theme.negative, fontSize: 13 }}>{error}</Text>
          </View>
        ) : null}

        {items.length > 0 ? (
          <SearchFilterBar
            query={searchQuery}
            onQueryChange={setSearchQuery}
            placeholder="Search summary, person, or group..."
            activeCount={activeChips.length}
            onOpenFilter={() => setFilterVisible(true)}
            activeChips={activeChips}
            onClearAll={clearAllSearchAndFilters}
          />
        ) : null}

        {items.length === 0 ? (
          <EmptyState
            icon="pulse-outline"
            title="No activity yet"
            subtitle="Expenses, settlements, and group updates will show up here chronologically."
          />
        ) : filteredItems.length === 0 ? (
          <EmptyState
            icon="search-outline"
            title="No matching activity"
            subtitle="Try adjusting your search or clearing some filters."
            actionTitle="Clear filters"
            onAction={clearAllSearchAndFilters}
          />
        ) : (
          <ActivityEntryList items={filteredItems} currentUserId={user?.id} />
        )}
      </ScreenScroll>

      <FilterSheetModal
        visible={filterVisible}
        title="Filter activity"
        onClose={() => setFilterVisible(false)}
        onReset={resetFilters}>
        <FilterSection title="Action type">
          <FilterChips
            options={ACTION_OPTIONS}
            selectedValue={actionFilter}
            onSelect={(v) => setActionFilter(v as ActionFilter)}
          />
        </FilterSection>

        {groupOptions.length > 2 ? (
          <FilterSection title="Group">
            <FilterChips
              options={groupOptions}
              selectedValue={groupFilter}
              onSelect={setGroupFilter}
            />
          </FilterSection>
        ) : null}

        <FilterSection title="By who">
          <FilterChips
            options={ACTOR_OPTIONS}
            selectedValue={actorFilter}
            onSelect={(v) => setActorFilter(v as ActorFilter)}
          />
        </FilterSection>

        <FilterSection title="Date range">
          <FilterChips
            options={ACTIVITY_DATE_OPTIONS}
            selectedValue={dateFilter}
            onSelect={(v) => setDateFilter(v as ActivityDateFilter)}
          />
        </FilterSection>
      </FilterSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  errBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
  },
});
