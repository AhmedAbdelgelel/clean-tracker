import React from 'react';
import { ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button, EmptyState, Icon, OfflineBanner, Pill, Press, Screen, ScreenHeader, Text, cardStyle } from '../components/ui';
import { dayTime } from '../format';
import { useI18n } from '../i18n/I18nContext';
import type { RootParams } from '../navigation/types';
import { useSync } from '../offline/SyncProvider';
import { useTheme } from '../theme/ThemeContext';
import { font } from '../theme/tokens';

export function OfflineQueueScreen({ navigation }: NativeStackScreenProps<RootParams, 'OfflineQueue'>): React.JSX.Element {
  const { c } = useTheme();
  const { t, row, locale, backward } = useI18n();
  const { pending, online, syncing, syncNow, dismissItem } = useSync();
  const hasRetryable = pending.some((q) => !q.permanentError);

  return (
    <Screen>
      <OfflineBanner />
      <ScreenHeader
        title={t.offline.title}
        subtitle={t.offline.sub}
        left={
          <Press
            accessibilityRole="button"
            accessibilityLabel={t.common.back}
            onPress={() => navigation.goBack()}
            hoverBg={c.surfaceAlt}
            style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginStart: -6 }}
          >
            <Icon name={backward} size={22} color={c.ink} />
          </Press>
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }}>
        {pending.length === 0 ? (
          <View style={cardStyle(c)}>
            <EmptyState icon="cloud-check-outline" title={t.offline.nothingTitle} message={t.offline.nothingMsg} />
          </View>
        ) : (
          <View style={cardStyle(c)}>
            {pending.map((q, i) => (
              <View key={q.scan_id} style={{ padding: 14, gap: 6, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
                <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <Text style={{ flex: 1, fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink }}>{q.room_name}</Text>
                  <Pill
                    label={q.permanentError ? t.offline.rejected : t.status.pending}
                    tone={q.permanentError ? c.overdue : c.pending}
                  />
                </View>
                <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted }}>
                  {t.offline.captured(q.floor, dayTime(q.scanned_at, locale, t.common.today))}
                </Text>
                <View style={{ flexDirection: row, alignItems: 'center', gap: 10 }}>
                  <Text ltr style={{ fontFamily: font.mono, fontSize: 11.5, color: c.muted }}>#{q.scan_id.slice(0, 8).toUpperCase()}</Text>
                  <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: c.muted }}>
                    {q.checklist.filter((x) => x.done).length}/{q.checklist.length}
                    {q.photoUri ? ` · ${t.offline.photoSuffix}` : ''}
                  </Text>
                </View>
                {q.lastError && <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: c.overdue.fg }}>{t.offline.lastFailed(q.lastError)}</Text>}
                {q.permanentError && (
                  <Button
                    label={t.offline.dismiss}
                    variant="outline"
                    onPress={() => void dismissItem(q.scan_id)}
                  />
                )}
              </View>
            ))}
          </View>
        )}
        <Button
          label={online ? t.offline.syncNow : t.offline.goOnline}
          icon="cloud-upload-outline"
          onPress={() => void syncNow()}
          loading={syncing}
          disabled={!online || !hasRetryable}
        />
      </ScrollView>
    </Screen>
  );
}
