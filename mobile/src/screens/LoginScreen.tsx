import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Brand } from '../components/Logo';
import { Button, Field, LangSwitch, Press, Screen, Text } from '../components/ui';
import { useI18n } from '../i18n/I18nContext';
import type { AuthStackParams } from '../navigation/types';
import { useTheme } from '../theme/ThemeContext';
import { font, type } from '../theme/tokens';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginScreen({ navigation }: NativeStackScreenProps<AuthStackParams, 'Login'>): React.JSX.Element {
  const { c } = useTheme();
  const { t, row } = useI18n();
  const { signIn, notice, clearNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!EMAIL_RE.test(email.trim())) return setError(t.auth.errEmail);
    if (!password) return setError(t.auth.errPassword);
    setError(null);
    clearNotice();
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const message = error ?? (notice === 'expired' ? t.auth.expired : null);

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, width: '100%', maxWidth: 420, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 32 }}>
            <Brand />
            <LangSwitch />
          </View>
          <Text accessibilityRole="header" style={{ fontFamily: font.bold, ...type.title, color: c.ink }}>
            {t.auth.welcome}
          </Text>
          <Text style={{ fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: c.text2, marginTop: 2, marginBottom: 20 }}>{t.auth.loginSub}</Text>

          <Field
            label={t.auth.email}
            icon="email-outline"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
          />
          <Field
            label={t.auth.password}
            icon="lock-outline"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            right={
              <Press accessibilityRole="link" hitSlop={8} scale={0.96} onPress={() => navigation.navigate('Register', { tab: 'reset' })}>
                <Text style={{ fontFamily: font.bold, fontSize: 12.5, color: c.text2 }}>{t.auth.forgot}</Text>
              </Press>
            }
          />

          {message && (
            <Text accessibilityRole="alert" style={{ fontFamily: font.medium, fontSize: 13, color: c.danger, marginBottom: 10 }}>
              {message}
            </Text>
          )}

          <Button label={t.auth.signIn} onPress={submit} loading={busy} />

          <View style={{ marginTop: 16, alignItems: 'center' }}>
            <View style={{ flexDirection: row, flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
              <Text style={{ fontFamily: font.regular, fontSize: 13, color: c.text2 }}>{t.auth.newStaff}</Text>
              <Press accessibilityRole="link" scale={0.96} onPress={() => navigation.navigate('Register', { tab: 'register' })}>
                <Text style={{ fontFamily: font.semibold, fontSize: 13, color: c.ink }}>{t.auth.createLink}</Text>
              </Press>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
