import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View, useWindowDimensions } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api } from '../api/client';
import type { MyRoom } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Button, Icon, OfflineBanner, Press, Screen, Text } from '../components/ui';
import { useI18n } from '../i18n/I18nContext';
import { roomsCache } from '../offline/roomsCache';
import type { ScanStackParams } from '../navigation/types';
import { font } from '../theme/tokens';

const BG = '#0F1012';
const ON_DARK = '#F2F1EE';
const SUB_DARK = '#A9ABAF';

type Result =
  | { kind: 'room'; room: MyRoom; token: string; at: string }
  | { kind: 'unknown' };

export function ScanScreen({ navigation }: NativeStackScreenProps<ScanStackParams, 'ScanHome'>): React.JSX.Element {
  const { user } = useAuth();
  const { width, height } = useWindowDimensions();
  const frame = Math.max(120, Math.min(260, width - 80, height - 320));
  const { t, row } = useI18n();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const rooms = useRef<MyRoom[]>([]);
  const locked = useRef(false);
  /** resolves once the room list (cache, then API) has been loaded — a scan waits for it */
  const roomsLoaded = useRef<Promise<void>>(Promise.resolve());

  // Room list for matching: cache first (works offline), then refresh from the API when reachable.
  useEffect(() => {
    if (!user || !focused) return;
    let alive = true;
    roomsLoaded.current = (async () => {
      const cached = await roomsCache.get(user.id);
      if (alive && cached) rooms.current = cached;
      try {
        const fresh = await api.myRooms();
        if (alive) rooms.current = fresh;
        void roomsCache.set(user.id, fresh);
      } catch {
        /* offline — keep cache */
      }
    })();
    return () => {
      alive = false;
    };
  }, [user, focused]);

  // leaving the tab resets the scanner
  useEffect(() => {
    if (!focused) {
      setResult(null);
      setTorch(false);
      locked.current = false;
    }
  }, [focused]);

  const onScanned = useCallback(async (data: string) => {
    if (locked.current) return;
    locked.current = true;
    const text = data.trim();
    try {
      await roomsLoaded.current;
      const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);
      const room = rooms.current.find((r) => r.qr_hash.toLowerCase() === hash.toLowerCase());
      setResult(room ? { kind: 'room', room, token: text, at: new Date().toISOString() } : { kind: 'unknown' });
    } catch {
      setResult({ kind: 'unknown' });
    }
  }, []);

  const reset = () => {
    locked.current = false;
    setResult(null);
  };

  const cancel = () => {
    reset();
    navigation.getParent()?.navigate('Rooms');
  };

  const verify = () => {
    if (result?.kind !== 'room') return;
    navigation.navigate('Confirm', { room: result.room, qrToken: result.token, scannedAt: result.at });
    // keep the scanner ready for when the user comes back
    setTimeout(reset, 400);
  };

  const granted = permission?.granted ?? false;

  const iconBtn = (label: string, icon: 'close' | 'flashlight' | 'flashlight-off', onPress: () => void, disabled = false) => (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hoverBg="rgba(255,255,255,0.2)"
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)', opacity: disabled ? 0.4 : 1 }}
    >
      <Icon name={icon} size={20} color={ON_DARK} />
    </Press>
  );

  return (
    <Screen style={{ backgroundColor: BG }}>
      <OfflineBanner />
      {granted && focused && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={result ? undefined : (e) => void onScanned(e.data)}
        />
      )}
      {granted && <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,16,18,0.45)' }} />}

      <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, flexDirection: row, alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: granted ? 'rgba(15,16,18,0.55)' : undefined }}>
        <Text accessibilityRole="header" style={{ fontFamily: font.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.44, color: ON_DARK }}>
          {t.scan.title}
        </Text>
        <View style={{ flexDirection: row, gap: 8 }}>
          {iconBtn(t.scan.torch(torch), torch ? 'flashlight' : 'flashlight-off', () => setTorch((v) => !v), !granted)}
          {iconBtn(t.common.cancel, 'close', cancel)}
        </View>
      </View>

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        {!permission ? null : !granted ? (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <Icon name="camera-off-outline" size={28} color={SUB_DARK} />
            <Text style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: ON_DARK, textAlign: 'center', marginTop: 4 }}>{t.scan.camNeeded}</Text>
            <Text style={{ fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: SUB_DARK, textAlign: 'center', marginBottom: 12 }}>{t.scan.camNeededMsg}</Text>
            {permission.canAskAgain ? (
              <Button label={t.scan.allowCamera} variant="inverse" onPress={() => void requestPermission()} />
            ) : (
              <Button label={t.scan.openSettings} variant="inverse" onPress={() => void Linking.openSettings()} />
            )}
          </View>
        ) : (
          <>
            <View
              pointerEvents="none"
              style={{
                width: frame,
                height: frame,
                borderRadius: 16,
                borderWidth: 2.5,
                borderColor: result?.kind === 'unknown' ? '#F28B82' : result ? '#6FCF8E' : 'rgba(242,241,238,0.9)',
              }}
            />
            <View
              style={{
                marginTop: 14,
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: 'rgba(15,16,18,0.82)',
                borderWidth: 1,
                borderColor: result?.kind === 'unknown' ? 'rgba(242,139,130,0.45)' : result ? 'rgba(111,207,142,0.45)' : 'rgba(255,255,255,0.14)',
                maxWidth: '100%',
              }}
            >
              <Text
                accessibilityRole={result?.kind === 'unknown' ? 'alert' : undefined}
                style={{ fontFamily: font.semibold, fontSize: 13, lineHeight: 18, color: result?.kind === 'unknown' ? '#F28B82' : result ? '#6FCF8E' : ON_DARK, textAlign: 'center' }}
              >
                {result?.kind === 'unknown' ? t.scan.unknown : result ? t.scan.detectedRoom(result.room.name) : t.scan.align}
              </Text>
              {result?.kind === 'unknown' && (
                <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 17, color: '#D4D5D8', textAlign: 'center', marginTop: 2 }}>{t.scan.unknownSub}</Text>
              )}
            </View>
          </>
        )}
      </View>

      <View style={{ paddingHorizontal: 16, paddingBottom: 16, minHeight: 60, justifyContent: 'flex-end' }}>
        {result?.kind === 'room' && <Button label={t.scan.verify(result.room.name)} variant="inverse" onPress={verify} />}
        {result?.kind === 'unknown' && <Button label={t.scan.scanAgain} icon="refresh" variant="inverse" onPress={reset} />}
      </View>
    </Screen>
  );
}
