import React, { useEffect, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../auth/AuthContext';
import { Icon, OfflineBanner, Pill, Press, Screen, ScreenHeader, Segmented, Text, cardStyle } from '../components/ui';
import { initials } from '../format';
import { useI18n, type Lang } from '../i18n/I18nContext';
import type { RootParams } from '../navigation/types';
import { useSync } from '../offline/SyncProvider';
import { registerForOverdueAlerts } from '../push';
import { useTheme, type Mode } from '../theme/ThemeContext';
import { font } from '../theme/tokens';

const ALERTS_KEY = 'cleantrack.overdue-alerts.v1';

export function ProfileScreen(): React.JSX.Element {
  const { c, mode, setMode } = useTheme();
  const { t, row, lang, setLang, forward } = useI18n();
  const { user, signOut } = useAuth();
  const { pending } = useSync();
  const nav = useNavigation<NativeStackNavigationProp<RootParams>>();
  const [alerts, setAlerts] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(ALERTS_KEY)
      .then((v) => setAlerts(v === '1'))
      .catch(() => undefined);
  }, []);

  const toggleAlerts = async (next: boolean) => {
    setNote(null);
    if (!next) {
      setAlerts(false);
      await AsyncStorage.setItem(ALERTS_KEY, '0');
      return;
    }
    setBusy(true);
    const res = await registerForOverdueAlerts();
    setBusy(false);
    if (res.ok) {
      setAlerts(true);
      await AsyncStorage.setItem(ALERTS_KEY, '1');
    } else {
      setAlerts(false);
      setNote(res.code === 'web' ? t.profile.pushWeb : res.code === 'denied' ? t.profile.pushDenied : res.code === 'unavailable' ? t.profile.pushUnavailable : res.message);
    }
  };

  const rowStyle = { flexDirection: row, alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, paddingHorizontal: 14 } as const;
  const sep = { borderBottomWidth: 1, borderBottomColor: c.border } as const;
  const title = { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: c.ink } as const;
  const sub = { fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted } as const;
  const left = { flexDirection: row, alignItems: 'center', gap: 10, flex: 1 } as const;

  return (
    <Screen>
      <OfflineBanner />
      <ScreenHeader title={t.profile.title} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }}>
        <View style={[cardStyle(c), { flexDirection: row, alignItems: 'center', gap: 12, padding: 14 }]}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
            <Text ltr style={{ fontFamily: font.semibold, fontSize: 14, color: c.ink, textAlign: 'center' }}>
              {initials(user?.name ?? '')}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink }}>
              {user?.name}
            </Text>
            <Text ltr numberOfLines={1} style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 16, color: c.muted }}>
              {user?.email}
            </Text>
          </View>
          <Pill label={user?.role === 'admin' ? t.profile.roleAdmin : t.profile.roleStaff} tone={c.due} dot={false} />
        </View>

        <View style={cardStyle(c)}>
          <View style={[rowStyle, sep]}>
            <View style={left}>
              <Icon name="theme-light-dark" size={18} color={c.text2} />
              <Text style={title}>{t.profile.appearance}</Text>
            </View>
            <Segmented<Mode>
              value={mode}
              onChange={setMode}
              options={[
                { key: 'light', label: t.profile.light },
                { key: 'dark', label: t.profile.dark },
              ]}
            />
          </View>
          <View style={[rowStyle, sep]}>
            <View style={left}>
              <Icon name="translate" size={18} color={c.text2} />
              <Text style={title}>{t.profile.language}</Text>
            </View>
            <Segmented<Lang>
              value={lang}
              onChange={setLang}
              options={[
                { key: 'en', label: 'English' },
                { key: 'ar', label: 'العربية' },
              ]}
            />
          </View>
          <View style={[rowStyle, sep, { paddingVertical: 8 }]}>
            <View style={left}>
              <Icon name="bell-ring-outline" size={18} color={c.text2} />
              <View style={{ flex: 1 }}>
                <Text style={title}>{t.profile.alerts}</Text>
                <Text style={sub}>{t.profile.alertsSub}</Text>
              </View>
            </View>
            <Switch
              accessibilityLabel={t.profile.alerts}
              value={alerts}
              disabled={busy}
              onValueChange={(v) => void toggleAlerts(v)}
              trackColor={{ true: c.ink, false: c.borderStrong }}
              thumbColor={c.surface}
            />
          </View>
          <Press
            accessibilityRole="button"
            accessibilityLabel={t.profile.queue}
            onPress={() => nav.navigate('OfflineQueue')}
            hoverBg={c.surfaceAlt}
            scale={0.995}
            style={rowStyle}
          >
            <View style={left}>
              <Icon name="cloud-upload-outline" size={18} color={c.text2} />
              <Text style={title}>{t.profile.queue}</Text>
            </View>
            <View style={{ flexDirection: row, alignItems: 'center', gap: 4 }}>
              <Text style={sub}>{pending.length}</Text>
              <Icon name={forward} size={18} color={c.muted} />
            </View>
          </Press>
        </View>
        {note && <Text style={{ fontFamily: font.regular, fontSize: 12.5, lineHeight: 18, color: c.pending.fg }}>{note}</Text>}

        <Press
          accessibilityRole="button"
          accessibilityLabel={t.profile.signOut}
          onPress={() => void signOut()}
          hoverBg={c.surfaceAlt}
          style={[cardStyle(c), rowStyle, { justifyContent: 'flex-start' }]}
        >
          <Icon name="logout" size={18} color={c.danger} />
          <Text style={[title, { color: c.danger }]}>{t.profile.signOut}</Text>
        </Press>
      </ScrollView>
    </Screen>
  );
}
