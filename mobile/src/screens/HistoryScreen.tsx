import React from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import type { ScanView } from '../api/types';
import { Button, EmptyState, ErrorState, Icon, OfflineBanner, Pill, Press, RoomRowSkeleton, Screen, ScreenHeader, Text, cardStyle } from '../components/ui';
import { dayLabel, dayTime, hhmm, sameDay } from '../format';
import { useMyScans } from '../hooks';
import { useI18n } from '../i18n/I18nContext';
import { useSync } from '../offline/SyncProvider';
import { useTheme } from '../theme/ThemeContext';
import { font } from '../theme/tokens';

/** Scanned and synced more than 2 minutes apart = it was queued offline first. */
const wasOffline = (s: ScanView): boolean => new Date(s.synced_at).getTime() - new Date(s.scanned_at).getTime() > 120_000;

function Row({ scan, showDay }: { scan: ScanView; showDay: boolean }): React.JSX.Element {
  const { c } = useTheme();
  const { t, row, locale } = useI18n();
  const done = scan.checklist?.filter((i) => i.done).length ?? 0;
  const check = scan.checklist && scan.checklist.length > 0 ? t.history.checklist(done, scan.checklist.length) : t.history.skipped;
  return (
    <View>
      {showDay && (
        <Text style={{ fontFamily: font.semibold, fontSize: 12.5, lineHeight: 16, color: c.muted, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
          {dayLabel(scan.scanned_at, locale, t.common.today)}
        </Text>
      )}
      <Press
        accessible={false}
        scale={0.995}
        hoverBg={c.surfaceAlt}
        style={{
          flexDirection: row,
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          minHeight: 60,
          paddingHorizontal: 16,
          paddingVertical: 10,
          backgroundColor: c.surface,
          borderTopWidth: 1,
          borderTopColor: c.border,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink }}>
            {scan.room.name}
          </Text>
          <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted, marginTop: 2 }}>
            {t.history.queuedLine(scan.room.floor, hhmm(scan.scanned_at))} · {check}
          </Text>
        </View>
        <View style={{ flexDirection: row, alignItems: 'center', gap: 6 }}>
          {scan.photo_signed_url && (
            <View accessibilityLabel={t.history.photo}>
              <Icon name="camera-outline" size={15} color={c.muted} />
            </View>
          )}
          {wasOffline(scan) && (
            <View accessibilityLabel={t.history.syncedLater}>
              <Icon name="cloud-check-outline" size={15} color={c.muted} />
            </View>
          )}
          <Pill label={t.status.done} tone={c.done} />
        </View>
      </Press>
    </View>
  );
}

export function HistoryScreen(): React.JSX.Element {
  const { c } = useTheme();
  const { t, row, locale, lang } = useI18n();
  const { pending } = useSync();
  const h = useMyScans();

  const header =
    pending.length > 0 ? (
      <View style={{ paddingTop: 4 }}>
        <Text style={{ fontFamily: font.semibold, fontSize: 12.5, lineHeight: 16, color: c.muted, paddingHorizontal: 16, paddingBottom: 6 }}>{t.history.queued}</Text>
        {pending.map((q) => (
          <View
            key={q.scan_id}
            style={{ flexDirection: row, alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}
          >
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink }}>
                {q.room_name}
              </Text>
              <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted, marginTop: 2 }}>
                {t.history.queuedLine(q.floor, dayTime(q.scanned_at, locale, t.common.today))}
              </Text>
            </View>
            <Pill label={t.status.pending} tone={c.pending} />
          </View>
        ))}
        {h.status === 'ready' && h.items.length > 0 && (
          <Text style={{ fontFamily: font.semibold, fontSize: 12.5, lineHeight: 16, color: c.muted, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 0 }}>{t.history.completed}</Text>
        )}
      </View>
    ) : null;

  return (
    <Screen>
      <OfflineBanner />
      <ScreenHeader
        title={t.history.title}
        right={h.status === 'ready' ? <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: c.muted }}>{t.history.confirmed(h.total)}</Text> : undefined}
      />
      <FlatList
        style={{ flex: 1 }}
        data={h.status === 'ready' ? h.items : []}
        extraData={lang}
        keyExtractor={(s) => s.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={h.refreshing} onRefresh={h.refresh} tintColor={c.ink} colors={[c.ink]} />}
        ListHeaderComponent={header}
        renderItem={({ item, index }) => <Row scan={item} showDay={index === 0 || !sameDay(item.scanned_at, h.items[index - 1]?.scanned_at ?? item.scanned_at)} />}
        onEndReached={h.loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          h.status !== 'ready' ? undefined : h.loadingMore ? (
            <ActivityIndicator color={c.ink} style={{ marginTop: 16 }} />
          ) : h.moreError ? (
            <View style={{ marginTop: 12, paddingHorizontal: 16, gap: 8 }}>
              <Text style={{ fontFamily: font.regular, fontSize: 13, color: c.danger, textAlign: 'center' }}>{h.moreError}</Text>
              <Button label={t.history.loadMore} icon="refresh" variant="outline" onPress={h.loadMore} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          h.status === 'loading' ? (
            <View style={[cardStyle(c), { marginHorizontal: 16 }]}>
              {[0, 1, 2, 3, 4].map((i) => (
                <RoomRowSkeleton key={i} />
              ))}
            </View>
          ) : h.status === 'error' ? (
            <ErrorState message={h.error ?? t.history.loadFailed} onRetry={h.retry} />
          ) : pending.length > 0 ? undefined : (
            <EmptyState icon="history" title={t.history.emptyTitle} message={t.history.emptyMsg} />
          )
        }
      />
    </Screen>
  );
}
