import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button, Icon, Pill, Screen, Text, animateTo } from '../components/ui';
import { hhmm } from '../format';
import { useI18n } from '../i18n/I18nContext';
import type { ScanStackParams } from '../navigation/types';
import { useTheme } from '../theme/ThemeContext';
import { font, type } from '../theme/tokens';

export function DoneScreen({ navigation, route }: NativeStackScreenProps<ScanStackParams, 'Done'>): React.JSX.Element {
  const { c } = useTheme();
  const { t } = useI18n();
  const { roomName, floor, scannedAt, outcome } = route.params;
  const queued = outcome === 'queued';
  const photoPending = outcome === 'photo-pending';
  const tone = queued || photoPending ? c.pending : c.done;
  const note = queued ? t.done.queued : photoPending ? t.done.photoPending : t.done.saved;

  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    animateTo(fade, 1);
  }, [fade]);

  return (
    <Screen>
      <Animated.View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 6, opacity: fade }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: tone.bg, borderWidth: 1, borderColor: tone.border, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
          <Icon name={queued ? 'cloud-clock-outline' : 'check'} size={22} color={tone.fg} />
        </View>
        <Text accessibilityRole="header" style={{ fontFamily: font.bold, ...type.title, color: c.ink, textAlign: 'center' }}>
          {queued ? t.done.queuedTitle : t.done.confirmed}
        </Text>
        <Text style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink, textAlign: 'center' }}>{roomName}</Text>
        <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted, textAlign: 'center', marginBottom: 10 }}>
          {t.done.line(floor, hhmm(scannedAt))}
        </Text>
        <Pill label={note} tone={tone} />
      </Animated.View>
      <View style={{ padding: 16, gap: 8 }}>
        <Button label={t.done.toRooms} onPress={() => {
          navigation.popToTop();
          navigation.getParent()?.navigate('Rooms');
        }} />
        <Button label={t.done.another} variant="outline" onPress={() => navigation.popToTop()} />
      </View>
    </Screen>
  );
}
