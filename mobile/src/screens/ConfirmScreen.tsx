import React, { useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button, Icon, OfflineBanner, Pill, Press, Screen, SectionLabel, Text, cardStyle } from '../components/ui';
import { CHECKLIST_LABELS } from '../config';
import { hhmm, range } from '../format';
import { useI18n } from '../i18n/I18nContext';
import type { ScanStackParams } from '../navigation/types';
import { useSync } from '../offline/SyncProvider';
import { takePhoto, type Photo } from '../photo';
import { useTheme } from '../theme/ThemeContext';
import { font, radius, type } from '../theme/tokens';

export function ConfirmScreen({
  navigation,
  route,
}: NativeStackScreenProps<ScanStackParams, 'Confirm'>): React.JSX.Element {
  const { c } = useTheme();
  const { t, row } = useI18n();
  const { user } = useAuth();
  const { submitScan } = useSync();
  const { room, qrToken, scannedAt } = route.params;
  const [checks, setChecks] = useState<boolean[]>(() => CHECKLIST_LABELS.map(() => false));
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // one id per confirmation attempt: retries are idempotent server-side
  const [scanId] = useState(() => Crypto.randomUUID());

  const count = checks.filter(Boolean).length;

  const capture = async () => {
    setPhotoMsg(null);
    const res = await takePhoto();
    if (res.ok) setPhoto(res.photo);
    else if (res.reason === 'denied') setPhotoMsg(t.confirm.camDenied);
    else if (res.reason === 'error') setPhotoMsg(t.confirm.photoError);
  };

  const confirm = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await submitScan({
        scan_id: scanId,
        qr_token: qrToken,
        scanned_at: scannedAt,
        // canonical English labels are what gets stored; display text is localized
        checklist: CHECKLIST_LABELS.map((label, i) => ({ label, done: checks[i] ?? false })),
        photoUri: photo?.uri,
        user_id: user.id,
        room_id: room.room_id,
        room_name: room.name,
        floor: room.floor,
      });
      navigation.replace('Done', { roomName: room.name, floor: room.floor, scannedAt, outcome });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <OfflineBanner />
      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border, gap: 4 }}>
        <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <Pill label={t.confirm.verified} tone={c.done} icon="check" />
          <Text ltr numberOfLines={1} style={{ fontFamily: font.mono, fontSize: 11.5, color: c.muted, flexShrink: 1 }}>
            {qrToken}
          </Text>
        </View>
        <Text accessibilityRole="header" style={{ fontFamily: font.bold, ...type.title, color: c.ink, marginTop: 6 }}>
          {room.name}
        </Text>
        <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted }}>
          {t.confirm.schedule(room.floor, range(room.window_start, room.window_end))}
        </Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
        <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <SectionLabel>{t.confirm.checklist}</SectionLabel>
          <Text style={{ fontFamily: font.medium, fontSize: 12.5, color: c.text2 }}>{t.confirm.count(count, CHECKLIST_LABELS.length)}</Text>
        </View>
        <View style={cardStyle(c)}>
          {CHECKLIST_LABELS.map((label, i) => {
            const on = checks[i] ?? false;
            const text = t.confirm.items[i] ?? label;
            return (
              <Press
                key={label}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={text}
                onPress={() => setChecks((p) => p.map((v, j) => (j === i ? !v : v)))}
                hoverBg={c.surfaceAlt}
                scale={0.995}
                style={{
                  flexDirection: row,
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 48,
                  paddingHorizontal: 14,
                  borderBottomWidth: i === CHECKLIST_LABELS.length - 1 ? 0 : 1,
                  borderBottomColor: c.border,
                }}
              >
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 5,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? c.primary : 'transparent',
                    borderWidth: 1.5,
                    borderColor: on ? c.primary : c.borderStrong,
                  }}
                >
                  {on && <Icon name="check" size={14} color={c.onPrimary} />}
                </View>
                <Text style={{ flex: 1, fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: c.ink }}>{text}</Text>
              </Press>
            );
          })}
        </View>

        <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 8 }}>
          <SectionLabel>{t.confirm.photo}</SectionLabel>
          <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: c.muted }}>{t.confirm.private}</Text>
        </View>
        {photo ? (
          <View style={[cardStyle(c), { flexDirection: row, alignItems: 'center', gap: 12, padding: 10 }]}>
            <Image source={{ uri: photo.uri }} accessibilityLabel={t.confirm.previewLabel} style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: c.surfaceAlt }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: font.semibold, fontSize: 14, lineHeight: 20, color: c.ink }}>{t.confirm.photoTitle}</Text>
              <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted }}>
                {t.confirm.captured(hhmm(photo.takenAt), Math.round(photo.bytes / 1024))}
              </Text>
            </View>
            <Press
              accessibilityRole="button"
              onPress={() => void capture()}
              hoverBg={c.surfaceAlt}
              style={{ paddingHorizontal: 12, height: 32, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong }}
            >
              <Text style={{ fontFamily: font.medium, fontSize: 12.5, color: c.ink }}>{t.confirm.retake}</Text>
            </Press>
          </View>
        ) : (
          <Press
            accessibilityRole="button"
            accessibilityLabel={t.confirm.takePhoto}
            onPress={() => void capture()}
            hoverBg={c.surfaceAlt}
            style={[cardStyle(c), { flexDirection: row, alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14 }]}
          >
            <Icon name="camera-outline" size={18} color={c.text2} />
            <Text style={{ flex: 1, fontFamily: font.medium, fontSize: 14, color: c.ink }}>{t.confirm.takePhoto}</Text>
            <Icon name="plus" size={18} color={c.muted} />
          </Press>
        )}
        {photoMsg && <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: c.pending.fg, marginTop: 8 }}>{photoMsg}</Text>}

        {error && (
          <Text
            accessibilityRole="alert"
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: radius.input,
              borderWidth: 1,
              borderColor: c.overdue.border,
              backgroundColor: c.overdue.bg,
              fontFamily: font.medium,
              fontSize: 13,
              color: c.overdue.fg,
            }}
          >
            {error}
          </Text>
        )}

        <Button label={t.confirm.confirmBtn} onPress={confirm} loading={busy} style={{ marginTop: 20 }} />
        <Button label={t.confirm.back} variant="outline" onPress={() => navigation.goBack()} disabled={busy} style={{ marginTop: 8 }} />
      </ScrollView>
    </Screen>
  );
}
