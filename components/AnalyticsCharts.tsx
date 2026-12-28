import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { Avatar } from '@/components/ui';
import { useAppTheme } from '@/constants/Theme';
import {
  formatMonthLabel,
  type CategoryBreakdownItem,
  type GroupBreakdownItem,
  type MemberContribution,
  type MonthlyPoint,
  type TopExpenseItem,
} from '@/lib/analytics';
import { getCategory } from '@/lib/categories';
import { formatMinor } from '@/lib/currency';
import type { Profile } from '@/lib/types';

function compactAmount(amountMinor: number, currency: string): string {
  const full = formatMinor(amountMinor, currency);
  const absMajor = amountMinor / 100;
  if (currency.toUpperCase() === 'JPY') {
    if (amountMinor >= 100000) return `¥${(amountMinor / 1000).toFixed(0)}k`;
    return full;
  }
  if (absMajor >= 100000) return `${full.slice(0, 1)}${(absMajor / 100000).toFixed(1)}L`;
  if (absMajor >= 1000) return `${full.slice(0, 1)}${(absMajor / 1000).toFixed(absMajor >= 10000 ? 0 : 1)}k`;
  return full.replace(/\.00$/, '');
}

export function MonthSwitcher({
  monthKey,
  maxMonthKey,
  onPrev,
  onNext,
}: {
  monthKey: string;
  maxMonthKey: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  const theme = useAppTheme();
  const canGoNext = monthKey < maxMonthKey;

  return (
    <View style={styles.monthRow}>
      <Pressable
        onPress={onPrev}
        hitSlop={10}
        style={({ pressed }) => [
          styles.arrowBtn,
          { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
        ]}>
        <Ionicons name="chevron-back" size={18} color={theme.text} />
      </Pressable>

      <Text style={[styles.monthLabel, { color: theme.text }]}>
        {formatMonthLabel(monthKey, 'full')}
      </Text>

      <Pressable
        onPress={onNext}
        disabled={!canGoNext}
        hitSlop={10}
        style={({ pressed }) => [
          styles.arrowBtn,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            opacity: !canGoNext ? 0.35 : pressed ? 0.7 : 1,
          },
        ]}>
        <Ionicons name="chevron-forward" size={18} color={theme.text} />
      </Pressable>
    </View>
  );
}

export function CurrencyPills({
  currencies,
  selected,
  onSelect,
}: {
  currencies: string[];
  selected: string;
  onSelect: (currency: string) => void;
}) {
  const theme = useAppTheme();
  if (currencies.length <= 1) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
      {currencies.map((cur) => {
        const active = cur === selected;
        return (
          <Pressable
            key={cur}
            onPress={() => onSelect(cur)}
            style={[
              styles.currencyPill,
              {
                backgroundColor: active ? theme.primary : theme.surface,
                borderColor: active ? theme.primary : theme.border,
              },
            ]}>
            <Text
              style={{
                color: active ? theme.primaryText : theme.textMuted,
                fontSize: 12,
                fontWeight: '700',
              }}>
              {cur}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function buildDonutArcPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const outerStart = polarToCartesian(cx, cy, outerR, endAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, startAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 0 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerStart.x} ${innerStart.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 1 ${innerEnd.x} ${innerEnd.y}`,
    'Z',
  ].join(' ');
}

function fmtPct(percent: number): string {
  return `${percent.toFixed(percent % 1 === 0 ? 0 : 1)}%`;
}

export function CategoryPieChart({
  categories,
  totalMinor,
  currency,
  resetKey,
  onSelectCategory,
}: {
  categories: CategoryBreakdownItem[];
  totalMinor: number;
  currency: string;
  resetKey?: string;
  onSelectCategory: (categoryId: string) => void;
}) {
  const theme = useAppTheme();
  const [activeId, setActiveId] = useState<string | null>(null);

  // Clear stale selection whenever month, currency, mode, or timeframe changes.
  useEffect(() => {
    setActiveId(null);
  }, [resetKey]);

  if (categories.length === 0 || totalMinor <= 0) return null;

  const size = 228;
  const cx = size / 2;
  const cy = size / 2;
  const baseOuterR = 90;
  const innerR = 54;

  const activeCategory = categories.find((c) => c.categoryId === activeId) ?? null;

  const slices = (() => {
    let cursor = 0;
    return categories.map((cat) => {
      const sweep = (cat.amountMinor / totalMinor) * 360;
      const start = cursor;
      const end = cursor + sweep;
      cursor = end;
      return { cat, start, end };
    });
  })();

  function handleSlicePress(catId: string) {
    if (activeId === catId) {
      onSelectCategory(catId);
    } else {
      setActiveId(catId);
    }
  }

  // Avoid react-native-svg attaching onResponderTerminate on web, and pass
  // onPress: null so prepare.js doesn't overwrite clean.onClick with undefined.
  function svgTapProps(catId: string): Record<string, unknown> {
    if (Platform.OS === 'web') {
      return {
        onPress: null,
        onClick: () => handleSlicePress(catId),
        style: { cursor: 'pointer' },
      };
    }
    return {
      onPress: () => handleSlicePress(catId),
    };
  }

  return (
    <View style={styles.pieContainer}>
      <View
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <G>
            {categories.length === 1 ? (
              <Circle
                cx={cx}
                cy={cy}
                r={(baseOuterR + innerR) / 2}
                stroke={categories[0].color}
                strokeWidth={baseOuterR - innerR}
                fill="none"
                {...svgTapProps(categories[0].categoryId)}
              />
            ) : (
              slices.map(({ cat, start, end }) => {
                const isSelected = activeCategory?.categoryId === cat.categoryId;
                const outerR = isSelected ? baseOuterR + 6 : baseOuterR;
                const opacity = activeCategory && !isSelected ? 0.35 : 1;
                return (
                  <Path
                    key={cat.categoryId}
                    d={buildDonutArcPath(cx, cy, outerR, innerR, start, end)}
                    fill={cat.color}
                    fillOpacity={opacity}
                    stroke={theme.surface}
                    strokeWidth={2}
                    {...svgTapProps(cat.categoryId)}
                  />
                );
              })
            )}
          </G>
        </Svg>

        {/* Center Readout */}
        <Pressable
          onPress={() => {
            if (activeCategory) {
              onSelectCategory(activeCategory.categoryId);
            }
          }}
          style={[
            styles.pieCenter,
            { width: innerR * 1.9, height: innerR * 1.9, borderRadius: innerR },
          ]}>
          {activeCategory ? (
            <>
              <Text
                numberOfLines={1}
                style={{ color: activeCategory.color, fontSize: 12, fontWeight: '700' }}>
                {activeCategory.label}
              </Text>
              <Text
                numberOfLines={1}
                style={{ color: theme.text, fontSize: 15, fontWeight: '800', marginTop: 1 }}>
                {formatMinor(activeCategory.amountMinor, currency)}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                {fmtPct(activeCategory.percent)}
              </Text>
              <Text style={{ color: theme.primary, fontSize: 10, fontWeight: '700', marginTop: 1 }}>
                Trend →
              </Text>
            </>
          ) : (
            <>
              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '600' }}>
                Total
              </Text>
              <Text
                numberOfLines={1}
                style={{ color: theme.text, fontSize: 16, fontWeight: '800', marginTop: 1 }}>
                {compactAmount(totalMinor, currency)}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 10, marginTop: 1 }}>
                Tap a slice
              </Text>
            </>
          )}
        </Pressable>
      </View>

      {/* Clean Legend (color dot + category name only) */}
      <View style={styles.slimLegendWrap}>
        {categories.map((cat) => {
          const isSelected = activeCategory?.categoryId === cat.categoryId;
          return (
            <Pressable
              key={cat.categoryId}
              onPress={() => handleSlicePress(cat.categoryId)}
              style={({ pressed }) => [
                styles.slimChip,
                {
                  backgroundColor: isSelected ? `${cat.color}22` : theme.surfaceAlt,
                  borderColor: isSelected ? cat.color : theme.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}>
              <View style={[styles.legendDot, { backgroundColor: cat.color }]} />
              <Text
                numberOfLines={1}
                style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
                {cat.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeCategory ? (
        <Pressable
          onPress={() => onSelectCategory(activeCategory.categoryId)}
          style={({ pressed }) => [
            styles.trendLink,
            {
              backgroundColor: `${activeCategory.color}1C`,
              borderColor: `${activeCategory.color}55`,
              opacity: pressed ? 0.78 : 1,
            },
          ]}>
          <Ionicons
            name={activeCategory.icon as keyof typeof Ionicons.glyphMap}
            size={15}
            color={activeCategory.color}
          />
          <Text style={{ color: theme.text, fontSize: 12, fontWeight: '600' }}>
            View {activeCategory.label} trend ({formatMinor(activeCategory.amountMinor, currency)})
          </Text>
          <Ionicons name="arrow-forward" size={14} color={activeCategory.color} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function StackedCategoryBar({ categories }: { categories: CategoryBreakdownItem[] }) {
  const theme = useAppTheme();
  if (categories.length === 0) return null;

  return (
    <View style={[styles.stackedBar, { backgroundColor: theme.surfaceAlt }]}>
      {categories.map((cat) => (
        <View
          key={cat.categoryId}
          style={{
            flex: Math.max(cat.percent, 1.5),
            backgroundColor: cat.color,
            height: '100%',
          }}
        />
      ))}
    </View>
  );
}

export function MonthlyBarChart({
  points,
  currency,
  selectedMonthKey,
  accentColor,
  showAverage = true,
  onSelectMonth,
}: {
  points: MonthlyPoint[];
  currency: string;
  selectedMonthKey?: string;
  accentColor?: string;
  showAverage?: boolean;
  onSelectMonth?: (monthKey: string) => void;
}) {
  const theme = useAppTheme();
  const maxVal = Math.max(...points.map((p) => p.totalMinor), 1);
  const barColor = accentColor ?? theme.primary;
  const maxBarHeight = 112;
  const isDense = points.length > 6;

  const totalSum = points.reduce((acc, p) => acc + p.totalMinor, 0);
  const avgMinor = points.length > 0 ? Math.round(totalSum / points.length) : 0;
  const avgOffset = avgMinor > 0 ? Math.round((avgMinor / maxVal) * maxBarHeight) : 0;

  return (
    <View>
      <View style={styles.chartStage}>
        {showAverage && avgMinor > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.avgLine,
              {
                bottom: 20 + avgOffset,
                borderTopColor: theme.textMuted,
              },
            ]}>
            <Text style={[styles.avgTag, { backgroundColor: theme.surface, color: theme.textMuted }]}>
              avg {compactAmount(avgMinor, currency)}
            </Text>
          </View>
        ) : null}

        <View style={styles.chartRow}>
          {points.map((pt) => {
            const selected = selectedMonthKey ? pt.monthKey === selectedMonthKey : pt.totalMinor > 0;
            const height =
              pt.totalMinor > 0 ? Math.max(6, Math.round((pt.totalMinor / maxVal) * maxBarHeight)) : 3;

            return (
              <Pressable
                key={pt.monthKey}
                onPress={() => onSelectMonth?.(pt.monthKey)}
                disabled={!onSelectMonth}
                style={styles.barCol}>
                {!isDense || selected ? (
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.barValue,
                      { color: selected ? theme.text : theme.textMuted },
                    ]}>
                    {pt.totalMinor > 0 ? compactAmount(pt.totalMinor, currency) : ''}
                  </Text>
                ) : (
                  <Text style={styles.barValue}> </Text>
                )}

                <View style={[styles.barTrack, { height: maxBarHeight }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height,
                        width: isDense ? 14 : 26,
                        backgroundColor:
                          pt.totalMinor === 0
                            ? theme.surfaceAlt
                            : selected
                              ? barColor
                              : `${barColor}55`,
                      },
                    ]}
                  />
                </View>

                <Text
                  style={[
                    styles.barLabel,
                    {
                      color: selected ? theme.text : theme.textMuted,
                      fontWeight: selected ? '800' : '500',
                      fontSize: isDense ? 9 : 11,
                    },
                  ]}>
                  {pt.shortLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export function MiniKpiStrip({
  changePct,
  dailyAvgMinor,
  expenseCount,
  currency,
  showChange = true,
}: {
  changePct: number | null;
  dailyAvgMinor: number;
  expenseCount: number;
  currency: string;
  showChange?: boolean;
}) {
  const theme = useAppTheme();
  const isUp = changePct !== null && changePct > 0;
  const changeColor =
    changePct === null ? theme.textMuted : isUp ? theme.negative : theme.positive;

  return (
    <View style={[styles.miniStrip, { borderTopColor: theme.border }]}>
      {showChange ? (
        <View style={styles.miniCell}>
          <Text style={[styles.miniLabel, { color: theme.textMuted }]}>VS LAST MO</Text>
          <Text style={[styles.miniVal, { color: changeColor }]}>
            {changePct === null ? '—' : `${isUp ? '+' : ''}${changePct}%`}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.miniCell,
          showChange && { borderLeftWidth: 1, borderLeftColor: theme.border },
        ]}>
        <Text style={[styles.miniLabel, { color: theme.textMuted }]}>AVG / DAY</Text>
        <Text style={[styles.miniVal, { color: theme.text }]}>
          {dailyAvgMinor > 0 ? compactAmount(dailyAvgMinor, currency) : '—'}
        </Text>
      </View>

      <View style={[styles.miniCell, { borderLeftWidth: 1, borderLeftColor: theme.border }]}>
        <Text style={[styles.miniLabel, { color: theme.textMuted }]}>EXPENSES</Text>
        <Text style={[styles.miniVal, { color: theme.text }]}>{expenseCount}</Text>
      </View>
    </View>
  );
}

export function GroupBreakdownList({
  items,
  currency,
  onSelectGroup,
}: {
  items: GroupBreakdownItem[];
  currency: string;
  onSelectGroup: (item: GroupBreakdownItem) => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ gap: 12 }}>
      {items.map((item) => (
        <Pressable
          key={item.groupId ?? '__SELF__'}
          onPress={() => onSelectGroup(item)}
          disabled={!item.groupId}
          style={({ pressed }) => [styles.catRow, { opacity: pressed ? 0.72 : 1 }]}>
          <View style={[styles.catIcon, { backgroundColor: theme.primarySoft }]}>
            <Ionicons
              name={item.isSelf ? 'person-outline' : 'people-outline'}
              size={18}
              color={theme.primary}
            />
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            <View style={styles.catTopRow}>
              <Text numberOfLines={1} style={[styles.catName, { color: theme.text }]}>
                {item.name}
              </Text>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }}>
                {formatMinor(item.amountMinor, currency)}
              </Text>
            </View>
            <View style={styles.catBottomRow}>
              <View style={[styles.progressTrack, { backgroundColor: theme.surfaceAlt }]}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(100, Math.max(item.percent, 2))}%`,
                      backgroundColor: theme.primary,
                    },
                  ]}
                />
              </View>
              <Text
                style={{
                  color: theme.textMuted,
                  fontSize: 12,
                  fontWeight: '600',
                  minWidth: 44,
                  textAlign: 'right',
                }}>
                {item.percent.toFixed(item.percent % 1 === 0 ? 0 : 1)}%
              </Text>
            </View>
          </View>
          {item.groupId ? (
            <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

export function TopExpensesList({
  items,
  currency,
  onSelectExpense,
}: {
  items: TopExpenseItem[];
  currency: string;
  onSelectExpense: (expenseId: string) => void;
}) {
  const theme = useAppTheme();
  return (
    <View style={{ gap: 10 }}>
      {items.map((item, idx) => {
        const cat = getCategory(item.expense.category);
        return (
          <Pressable
            key={item.expense.id}
            onPress={() => onSelectExpense(item.expense.id)}
            style={({ pressed }) => [
              styles.topRow,
              {
                backgroundColor: theme.surfaceAlt,
                opacity: pressed ? 0.78 : 1,
              },
            ]}>
            <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '800', width: 18 }}>
              #{idx + 1}
            </Text>
            <View style={[styles.catIcon, { backgroundColor: `${cat.color}24`, width: 34, height: 34 }]}>
              <Ionicons
                name={cat.icon as keyof typeof Ionicons.glyphMap}
                size={16}
                color={cat.color}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>
                {item.expense.description}
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 1 }}>
                {item.expense.expense_date} • {cat.label}
              </Text>
            </View>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800' }}>
              {formatMinor(item.amountMinor, currency)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CategoryBreakdownList({
  categories,
  currency,
  onSelectCategory,
}: {
  categories: CategoryBreakdownItem[];
  currency: string;
  onSelectCategory: (categoryId: string) => void;
}) {
  const theme = useAppTheme();

  return (
    <View style={{ gap: 12 }}>
      {categories.map((cat) => (
        <Pressable
          key={cat.categoryId}
          onPress={() => onSelectCategory(cat.categoryId)}
          style={({ pressed }) => [styles.catRow, { opacity: pressed ? 0.72 : 1 }]}>
          <View style={[styles.catIcon, { backgroundColor: `${cat.color}24` }]}>
            <Ionicons
              name={cat.icon as keyof typeof Ionicons.glyphMap}
              size={18}
              color={cat.color}
            />
          </View>

          <View style={{ flex: 1, gap: 5 }}>
            <View style={styles.catTopRow}>
              <Text numberOfLines={1} style={[styles.catName, { color: theme.text }]}>
                {cat.label}
              </Text>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '700' }}>
                {formatMinor(cat.amountMinor, currency)}
              </Text>
            </View>

            <View style={styles.catBottomRow}>
              <View style={[styles.progressTrack, { backgroundColor: theme.surfaceAlt }]}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.min(100, Math.max(cat.percent, 2))}%`, backgroundColor: cat.color },
                  ]}
                />
              </View>
              <Text style={{ color: theme.textMuted, fontSize: 12, fontWeight: '600', minWidth: 44, textAlign: 'right' }}>
                {cat.percent.toFixed(cat.percent % 1 === 0 ? 0 : 1)}%
              </Text>
            </View>
          </View>

          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

export function MemberContributionList({
  items,
  currency,
  currentUserId,
  profiles,
}: {
  items: MemberContribution[];
  currency: string;
  currentUserId: string;
  profiles: Record<string, Profile>;
}) {
  const theme = useAppTheme();

  const totalPaid = items.reduce((acc, i) => acc + i.paidMinor, 0);
  const totalShare = items.reduce((acc, i) => acc + i.shareMinor, 0);
  const maxSideVal = Math.max(...items.map((i) => Math.max(i.paidMinor, i.shareMinor)), 1);

  const topPayerId = (() => {
    let best: MemberContribution | null = null;
    for (const item of items) {
      if (item.paidMinor > 0 && (!best || item.paidMinor > best.paidMinor)) {
        best = item;
      }
    }
    return best?.userId ?? null;
  })();

  const sortedItems = [...items].sort(
    (a, b) => b.paidMinor - a.paidMinor || b.shareMinor - a.shareMinor
  );

  return (
    <View>
      <Text style={{ color: theme.textMuted, fontSize: 11, marginBottom: 8 }}>
        Spending only — excludes settlements
      </Text>

      {/* Shared Column Header for Butterfly Bars */}
      <View style={styles.butterflyHeader}>
        <Text style={{ color: theme.negative, fontSize: 10, fontWeight: '700', flex: 1, textAlign: 'right', paddingRight: 10 }}>
          ◀ SHARE
        </Text>
        <View style={{ width: 2 }} />
        <Text style={{ color: theme.positive, fontSize: 10, fontWeight: '700', flex: 1, textAlign: 'left', paddingLeft: 10 }}>
          PAID ▶
        </Text>
      </View>

      {/* Member Rows */}
      <View>
        {sortedItems.map((item, idx) => {
          const displayName =
            item.userId === currentUserId ? 'You' : profiles[item.userId]?.display_name ?? 'Member';
          const isTopPayer = item.userId === topPayerId && items.length > 1;
          const paidSharePct =
            totalPaid > 0 ? Math.round((item.paidMinor / totalPaid) * 100) : 0;
          const sharePct =
            totalShare > 0 ? Math.round((item.shareMinor / totalShare) * 100) : 0;

          const isAhead = item.netMinor > 0;
          const isBehind = item.netMinor < 0;
          const shareFraction =
            item.shareMinor > 0
              ? Math.max(4, Math.round((item.shareMinor / maxSideVal) * 100))
              : 0;
          const paidFraction =
            item.paidMinor > 0
              ? Math.max(4, Math.round((item.paidMinor / maxSideVal) * 100))
              : 0;
          const isLast = idx === sortedItems.length - 1;

          const statusText = isAhead
            ? `ahead ${compactAmount(item.netMinor, currency)}`
            : isBehind
              ? `behind ${compactAmount(Math.abs(item.netMinor), currency)}`
              : 'even';
          const statusColor = isAhead
            ? theme.positive
            : isBehind
              ? theme.negative
              : theme.textMuted;

          return (
            <View
              key={item.userId}
              style={[
                styles.contribRow,
                !isLast && { borderBottomWidth: 1, borderBottomColor: theme.border },
              ]}>
              <View style={styles.memberHeader}>
                <Avatar name={displayName} uri={profiles[item.userId]?.avatar_url} size={32} />
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text
                    numberOfLines={1}
                    style={{ color: theme.text, fontSize: 14, fontWeight: '700', flexShrink: 1 }}>
                    {displayName}
                  </Text>
                  {isTopPayer ? (
                    <View style={[styles.topBadge, { backgroundColor: theme.primarySoft }]}>
                      <Text style={{ color: theme.primary, fontSize: 9, fontWeight: '800' }}>
                        TOP PAYER
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={{ color: statusColor, fontSize: 12, fontWeight: '800' }}>
                  {statusText}
                </Text>
              </View>

              {/* Butterfly Bar: Share grows LEFT from center, Paid grows RIGHT from center */}
              <View style={styles.divergeInlineRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.endAmtLeft, { color: theme.negative }]}>
                  {compactAmount(item.shareMinor, currency)}
                  {totalShare > 0 && item.shareMinor > 0 ? ` (${sharePct}%)` : ''}
                </Text>

                <View style={[styles.divergeTrack, { backgroundColor: theme.surfaceAlt, flex: 1 }]}>
                  <View style={styles.divergeHalfLeft}>
                    {shareFraction > 0 ? (
                      <View
                        style={[
                          styles.divergeFill,
                          {
                            width: `${shareFraction}%`,
                            backgroundColor: theme.negative,
                            borderTopRightRadius: 0,
                            borderBottomRightRadius: 0,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                  <View style={[styles.divergeZero, { backgroundColor: theme.border }]} />
                  <View style={styles.divergeHalfRight}>
                    {paidFraction > 0 ? (
                      <View
                        style={[
                          styles.divergeFill,
                          {
                            width: `${paidFraction}%`,
                            backgroundColor: theme.positive,
                            borderTopLeftRadius: 0,
                            borderBottomLeftRadius: 0,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                </View>

                <Text
                  numberOfLines={1}
                  style={[styles.endAmtRight, { color: theme.positive }]}>
                  {compactAmount(item.paidMinor, currency)}
                  {totalPaid > 0 && item.paidMinor > 0 ? ` (${paidSharePct}%)` : ''}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  arrowBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontSize: 17,
    fontWeight: '800',
  },
  currencyPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  pieContainer: {
    alignItems: 'center',
    gap: 14,
  },
  slimLegendWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
  },
  slimChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  pieCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  chartStage: {
    position: 'relative',
  },
  avgLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    zIndex: 1,
    alignItems: 'flex-end',
  },
  avgTag: {
    fontSize: 9,
    fontWeight: '700',
    paddingHorizontal: 4,
    marginTop: -8,
  },
  miniStrip: {
    flexDirection: 'row',
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 12,
  },
  miniCell: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  miniLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  miniVal: {
    fontSize: 14,
    fontWeight: '800',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
  },
  contribRow: {
    paddingVertical: 12,
    gap: 8,
  },
  topBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  butterflyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 2,
    paddingHorizontal: 80,
  },
  divergeInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  endAmtLeft: {
    width: 72,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'left',
  },
  endAmtRight: {
    width: 72,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'right',
  },
  divergeTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  divergeHalfLeft: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  divergeHalfRight: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  divergeFill: {
    height: '100%',
    borderRadius: 4,
  },
  divergeZero: {
    width: 2,
    height: 12,
  },
  trendLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stackedBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    gap: 2,
    marginBottom: 16,
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  barValue: {
    fontSize: 10,
    fontWeight: '700',
    height: 14,
  },
  barTrack: {
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: {
    borderRadius: 6,
  },
  barLabel: {
    fontSize: 11,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  catIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  catName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  catBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  memberHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dualBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dualLabel: {
    width: 38,
    fontSize: 11,
    fontWeight: '600',
  },
  dualAmt: {
    minWidth: 74,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '600',
  },
});
