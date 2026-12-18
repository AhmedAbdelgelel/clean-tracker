import React from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ConfirmScreen } from '../screens/ConfirmScreen';
import { DoneScreen } from '../screens/DoneScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { OfflineQueueScreen } from '../screens/OfflineQueueScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { RoomsScreen } from '../screens/RoomsScreen';
import { ScanScreen } from '../screens/ScanScreen';
import { Icon, Press, Text, animateTo, type IconName } from '../components/ui';
import { useI18n } from '../i18n/I18nContext';
import { useTheme } from '../theme/ThemeContext';
import { font } from '../theme/tokens';
import type { AuthStackParams, RootParams, ScanStackParams, TabParams } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParams>();
export function AuthNavigator(): React.JSX.Element {
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Register" component={RegisterScreen} />
    </AuthStack.Navigator>
  );
}

const ScanStack = createNativeStackNavigator<ScanStackParams>();
function ScanNavigator(): React.JSX.Element {
  return (
    <ScanStack.Navigator screenOptions={{ headerShown: false }}>
      <ScanStack.Screen name="ScanHome" component={ScanScreen} />
      <ScanStack.Screen name="Confirm" component={ConfirmScreen} />
      <ScanStack.Screen name="Done" component={DoneScreen} options={{ gestureEnabled: false }} />
    </ScanStack.Navigator>
  );
}

const ICONS: Record<keyof TabParams, IconName> = {
  Rooms: 'door-open',
  Scan: 'qrcode-scan',
  History: 'history',
  Profile: 'account-circle-outline',
};

/** 22px icon + 11px label. The active tab gets ink colour and a 2px yellow bar at the top edge (the one brand moment). */
function TabItem({ name, focused, label, onPress }: { name: keyof TabParams; focused: boolean; label: string; onPress: () => void }): React.JSX.Element {
  const { c } = useTheme();
  const f = React.useRef(new Animated.Value(focused ? 1 : 0)).current;
  React.useEffect(() => {
    animateTo(f, focused ? 1 : 0);
  }, [focused, f]);
  const color = focused ? c.ink : c.muted;
  return (
    <Press
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      scale={0.96}
      style={{ flex: 1, height: 56, alignItems: 'center', justifyContent: 'center', gap: 2 }}
    >
      <Animated.View
        style={{ position: 'absolute', top: 0, width: 28, height: 2, borderRadius: 1, backgroundColor: c.brand, opacity: f, transform: [{ scaleX: f }] }}
      />
      <Icon name={ICONS[name]} size={22} color={color} />
      <Text style={{ fontFamily: focused ? font.semibold : font.medium, fontSize: 11, color, textAlign: 'center' }}>{label}</Text>
    </Press>
  );
}

function TabBar({ state, navigation }: BottomTabBarProps): React.JSX.Element {
  const { c } = useTheme();
  const { t, row } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: row, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border, paddingBottom: insets.bottom }}
    >
      {state.routes.map((route, index) => {
        const name = route.name as keyof TabParams;
        return (
          <TabItem
            key={route.key}
            name={name}
            focused={state.index === index}
            label={t.tabs[name === 'Rooms' ? 'rooms' : name === 'Scan' ? 'scan' : name === 'History' ? 'history' : 'profile']}
            onPress={() => {
              const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (state.index !== index && !e.defaultPrevented) navigation.navigate(route.name);
            }}
          />
        );
      })}
    </View>
  );
}

const Tab = createBottomTabNavigator<TabParams>();
function Tabs(): React.JSX.Element {
  return (
    <Tab.Navigator tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="Rooms" component={RoomsScreen} />
      <Tab.Screen name="Scan" component={ScanNavigator} />
      <Tab.Screen name="History" component={HistoryScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

const Root = createNativeStackNavigator<RootParams>();
export function AppNavigator(): React.JSX.Element {
  return (
    <Root.Navigator screenOptions={{ headerShown: false }}>
      <Root.Screen name="Tabs" component={Tabs} />
      <Root.Screen name="OfflineQueue" component={OfflineQueueScreen} />
    </Root.Navigator>
  );
}
