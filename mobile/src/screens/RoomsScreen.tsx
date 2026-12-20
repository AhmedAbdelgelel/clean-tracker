import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, TextInput, View, type TextStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { MyRoom, RoomStatus } from '../api/types';
import {
  Chips,
  EmptyState,
  ErrorState,
  Icon,
  OfflineBanner,
  Pill,
  Press,
  RoomRowSkeleton,
  Screen,
  ScreenHeader,
  Text,
  cardStyle,
} from '../components/ui';
import { range, todayLabel } from '../format';
import { useMyRooms } from '../hooks';
import { useI18n } from '../i18n/I18nContext';
import type { TabParams } from '../navigation/types';
import { useSync } from '../offline/SyncProvider';
import { useTheme } from '../theme/ThemeContext';
import { font, radius, type Palette, type Tone } from '../theme/tokens';

type StatusFilter = 'all' | RoomStatus;
const toneFor = (c: Palette, s: RoomStatus): Tone => (s === 'done' ? c.done : s === 'overdue' ? c.overdue : c.due);

/** Tapping a row opens the scanner — a cleaning can only be confirmed by scanning. */
function RoomRow({ room, pendingSync, last }: { room: MyRoom; pendingSync: boolean; last: boolean }): React.JSX.Element {
  const { c } = useTheme();
  const { t, row } = useI18n();
  const nav = useNavigation<BottomTabNavigationProp<TabParams>>();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={t.rooms.scanRoom(room.name)}
      onPress={() => nav.navigate('Scan')}
      hoverBg={c.surfaceAlt}
      scale={0.995}
      style={{
        flexDirection: row,
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        minHeight: 62,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink }}>
          {room.name}
        </Text>
        <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted, marginTop: 2 }}>
          {t.rooms.floor(room.floor)} · {range(room.window_start, room.window_end)}
        </Text>
      </View>
      {pendingSync ? (
        <Pill label={t.status.pending} tone={c.pending} />
      ) : (
        <Pill label={t.status[room.status]} tone={toneFor(c, room.status)} />
      )}
    </Press>
  );
}

function Progress({ rooms }: { rooms: MyRoom[] }): React.JSX.Element {
  const { c } = useTheme();
  const { t, row } = useI18n();
  const done = rooms.filter((r) => r.status === 'done').length;
  const pct = rooms.length ? Math.round((done / rooms.length) * 100) : 0;
  return (
    <View
      accessibilityLabel={t.rooms.percent(pct)}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 6 }}
    >
      <View style={{ flexDirection: row, justifyContent: 'space-between' }}>
        <Text style={{ fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: c.ink }}>{t.rooms.heroTitle(done, rooms.length)}</Text>
        <Text ltr style={{ fontFamily: font.regular, fontSize: 12.5, color: c.muted }}>{pct}%</Text>
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: c.border, overflow: 'hidden', flexDirection: row }}>
        <View style={{ width: `${pct}%`, backgroundColor: c.ink, borderRadius: 2 }} />
      </View>
    </View>
  );
}

export function RoomsScreen(): React.JSX.Element {
  const { c } = useTheme();
  const { t, row, lang, locale } = useI18n();
  const { load, refreshing, refresh, retry } = useMyRooms();
  const { pending } = useSync();
  const [query, setQuery] = useState('');
  const [floor, setFloor] = useState<number | 'all'>('all');
  const [status, setStatus] = useState<StatusFilter>('all');

  const rooms = load.state === 'ready' ? load.data : [];
  const floors = useMemo(() => [...new Set(rooms.map((r) => r.floor))].sort((a, b) => a - b), [rooms]);
  const pendingRooms = useMemo(() => new Set(pending.map((p) => p.room_id)), [pending]);
  const overdue = rooms.filter((r) => r.status === 'overdue').length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter(
      (r) =>
        (floor === 'all' || r.floor === floor) &&
        (status === 'all' || r.status === status) &&
        (!q || r.name.toLowerCase().includes(q)),
    );
  }, [rooms, query, floor, status]);

  const floorChips = useMemo(
    () => [
      { key: 'all' as number | 'all', label: t.rooms.allFloors },
      ...floors.map((f) => ({ key: f as number | 'all', label: t.rooms.floor(f) })),
    ],
    [floors, t],
  );
  const statusChips = useMemo(
    () => (['all', 'due', 'done', 'overdue'] as StatusFilter[]).map((key) => ({ key, label: key === 'all' ? t.rooms.allStatus : t.status[key] })),
    [t],
  );

  const header = (
    <View>
      <ScreenHeader
        eyebrow={todayLabel(locale)}
        title={t.rooms.title}
        right={overdue > 0 ? <Pill label={t.rooms.overdueCount(overdue)} tone={c.overdue} dot={false} /> : undefined}
      />
      {load.state === 'ready' && (
        <>
          <Progress rooms={rooms} />
          <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
            <View
              style={{
                flexDirection: row,
                alignItems: 'center',
                gap: 8,
                height: 40,
                paddingHorizontal: 12,
                borderRadius: radius.input,
                borderWidth: 1,
                borderColor: c.borderStrong,
                backgroundColor: c.surface,
              }}
            >
              <Icon name="magnify" size={18} color={c.muted} />
              <TextInput
                accessibilityLabel={t.rooms.search}
                value={query}
                onChangeText={setQuery}
                placeholder={t.rooms.search}
                placeholderTextColor={c.muted}
                autoCapitalize="none"
                style={[
                  { flex: 1, height: '100%', fontFamily: font.regular, fontSize: 14, color: c.ink, textAlign: lang === 'ar' ? 'right' : 'left' },
                  { outlineStyle: 'none' } as unknown as TextStyle,
                ]}
              />
              {query.length > 0 && (
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={t.common.cancel}
                  hitSlop={8}
                  onPress={() => setQuery('')}
                  style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="close-circle" size={16} color={c.muted} />
                </Press>
              )}
            </View>
          </View>
          <View style={{ paddingBottom: 12 }}>
            <Chips<number | 'all' | StatusFilter>
              groups={[floorChips, statusChips]}
              values={[floor, status]}
              onChange={(gi, key) => (gi === 0 ? setFloor(key as number | 'all') : setStatus(key as StatusFilter))}
            />
          </View>
        </>
      )}
    </View>
  );

  return (
    <Screen>
      <OfflineBanner />
      <FlatList
        data={load.state === 'ready' ? filtered : []}
        keyExtractor={(r) => r.schedule_id}
        ListHeaderComponent={header}
        extraData={lang}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink} colors={[c.ink]} />}
        contentContainerStyle={{ paddingBottom: 16 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item, index }) => (
          <View
            style={[
              { marginHorizontal: 16, backgroundColor: c.surface, borderColor: c.border, borderLeftWidth: 1, borderRightWidth: 1, overflow: 'hidden' },
              index === 0 && { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
              index === filtered.length - 1 && { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
            ]}
          >
            <RoomRow room={item} pendingSync={pendingRooms.has(item.room_id)} last={index === filtered.length - 1} />
          </View>
        )}
        ListEmptyComponent={
          load.state === 'loading' ? (
            <View style={[cardStyle(c), { marginHorizontal: 16 }]}>
              {[0, 1, 2, 3, 4].map((i) => (
                <RoomRowSkeleton key={i} />
              ))}
            </View>
          ) : load.state === 'error' ? (
            <ErrorState message={load.message} onRetry={retry} />
          ) : rooms.length === 0 ? (
            <EmptyState icon="door-closed" title={t.rooms.emptyTitle} message={t.rooms.emptyMsg} />
          ) : (
            <EmptyState icon="magnify-close" title={t.rooms.noMatchTitle} message={t.rooms.noMatchMsg} />
          )
        }
      />
    </Screen>
  );
}
