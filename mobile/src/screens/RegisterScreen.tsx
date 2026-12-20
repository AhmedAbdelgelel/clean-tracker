import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Brand } from '../components/Logo';
import { Button, Field, LangSwitch, Press, Screen, Text } from '../components/ui';
import { useI18n } from '../i18n/I18nContext';
import type { AuthStackParams } from '../navigation/types';
import { useTheme } from '../theme/ThemeContext';
import { font, radius, type } from '../theme/tokens';
import { EMAIL_RE } from './LoginScreen';

/** One compact form. `tab: 'reset'` (reached from "Forgot password?") shows the reset form instead of registration. */
export function RegisterScreen({
  navigation,
  route,
}: NativeStackScreenProps<AuthStackParams, 'Register'>): React.JSX.Element {
  const { c } = useTheme();
  const { t, row } = useI18n();
  const { register } = useAuth();
  const isReg = (route.params?.tab ?? 'register') === 'register';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const submitRegister = async () => {
    if (name.trim().length < 2) return setError(t.auth.errName);
    if (!EMAIL_RE.test(email.trim())) return setError(t.auth.errEmail);
    if (password.length < 8) return setError(t.auth.errPwLen);
    setError(null);
    setBusy(true);
    try {
      const signedIn = await register(name, email, password);
      if (!signedIn) {
        setBusy(false);
        setInfo(t.auth.created);
      }
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const submitReset = async () => {
    if (!EMAIL_RE.test(email.trim())) return setError(t.auth.errEmail);
    setError(null);
    setBusy(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setInfo(res.message || t.auth.resetSent);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, width: '100%', maxWidth: 420, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 32 }}>
            <Brand />
            <LangSwitch />
          </View>

          <Text accessibilityRole="header" style={{ fontFamily: font.bold, ...type.title, color: c.ink }}>
            {isReg ? t.auth.createTitle : t.auth.resetTitle}
          </Text>
          <Text style={{ fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: c.text2, marginTop: 2, marginBottom: 20 }}>
            {isReg ? t.auth.createSub : t.auth.resetSub}
          </Text>

          {isReg && <Field label={t.auth.fullName} icon="account-outline" value={name} onChangeText={setName} autoComplete="name" textContentType="name" />}
          <Field
            label={t.auth.email}
            icon="email-outline"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          {isReg && (
            <Field label={t.auth.password} icon="lock-outline" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="newPassword" />
          )}

          {error && (
            <Text accessibilityRole="alert" style={{ fontFamily: font.medium, fontSize: 13, color: c.danger, marginBottom: 10 }}>
              {error}
            </Text>
          )}
          {info && (
            <Text
              accessibilityRole="alert"
              style={{
                fontFamily: font.medium,
                fontSize: 13,
                lineHeight: 18,
                color: c.done.fg,
                backgroundColor: c.done.bg,
                borderColor: c.done.border,
                borderWidth: 1,
                borderRadius: radius.input,
                padding: 12,
                marginBottom: 10,
              }}
            >
              {info}
            </Text>
          )}

          <Button label={isReg ? t.auth.createBtn : t.auth.sendReset} onPress={isReg ? submitRegister : submitReset} loading={busy} />

          <View style={{ marginTop: 16, alignItems: 'center' }}>
            <View style={{ flexDirection: row, flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
              <Text style={{ fontFamily: font.regular, fontSize: 13, color: c.text2 }}>{isReg ? t.auth.haveAccount : t.auth.remember}</Text>
              <Press accessibilityRole="link" scale={0.96} onPress={() => navigation.navigate('Login')}>
                <Text style={{ fontFamily: font.semibold, fontSize: 13, color: c.ink }}>{t.auth.signInLink}</Text>
              </Press>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
