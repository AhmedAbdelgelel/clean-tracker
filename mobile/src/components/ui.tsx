import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nContext';
import { useSync } from '../offline/SyncProvider';
import { useTheme } from '../theme/ThemeContext';
import { font, radius, type, type Tone } from '../theme/tokens';

export type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 18, color }: { name: IconName; size?: number; color: string }): React.JSX.Element {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

/* ---------- motion: 120-160 ms ease-out, instant when reduced motion is on ---------- */
let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((v) => {
    reduceMotion = v;
  })
  .catch(() => undefined);
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => {
  reduceMotion = v;
});

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

export function animateTo(v: Animated.Value, to: number, opts: { duration?: number; native?: boolean } = {}): void {
  if (reduceMotion) {
    v.setValue(to);
    return;
  }
  Animated.timing(v, { toValue: to, duration: opts.duration ?? 140, easing: EASE, useNativeDriver: opts.native ?? true }).start();
}

/* ---------- Text (direction- and font-aware) ---------- */
export function Text({ style, ltr, ...p }: TextProps & { ltr?: boolean }): React.JSX.Element {
  const { start, isRTL } = useI18n();
  return (
    <RNText
      {...p}
      style={[
        { textAlign: ltr ? 'left' : start, writingDirection: ltr ? 'ltr' : isRTL ? 'rtl' : 'ltr' },
        style,
        // letter-spacing breaks Arabic letter joining
        isRTL && !ltr ? { letterSpacing: 0 } : null,
      ]}
    />
  );
}

/* ---------- Press: subtle press scale + hover tint ---------- */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Press({
  children,
  style,
  hoverBg,
  scale = 0.98,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  hoverBg?: string;
  scale?: number;
}): React.JSX.Element {
  const s = useRef(new Animated.Value(1)).current;
  const [hover, setHover] = useState(false);
  return (
    <AnimatedPressable
      {...rest}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onPressIn={(e) => {
        animateTo(s, scale, { duration: 120 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        animateTo(s, 1, { duration: 120 });
        onPressOut?.(e);
      }}
      style={[style, hover && hoverBg ? { backgroundColor: hoverBg } : null, { transform: [{ scale: s }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/* ---------- Pill: 11.5px with a 6px dot ---------- */
export function Pill({
  label,
  tone,
  dot = true,
  icon,
  style,
}: {
  label: string;
  tone: Tone;
  dot?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}): React.JSX.Element {
  const { row } = useI18n();
  return (
    <View
      accessibilityLabel={label}
      style={[
        {
          flexDirection: row,
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: radius.pill,
          backgroundColor: tone.bg,
          borderWidth: 1,
          borderColor: tone.border,
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={12} color={tone.fg} /> : dot && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone.fg }} />}
      <Text style={{ color: tone.fg, fontFamily: font.semibold, fontSize: 11.5, lineHeight: 15 }}>{label}</Text>
    </View>
  );
}

/* ---------- Button: 44 tall, radius 10 ---------- */
export function Button({
  label,
  onPress,
  icon,
  loading,
  disabled,
  variant = 'primary',
  style,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'outline' | 'danger' | 'dark' | 'inverse';
  style?: StyleProp<ViewStyle>;
}): React.JSX.Element {
  const { c } = useTheme();
  const { row } = useI18n();
  const off = disabled || loading;
  const v = {
    primary: { bg: c.primary, hover: c.primaryHover, fg: c.onPrimary, border: c.primary },
    outline: { bg: c.surface, hover: c.surfaceAlt, fg: c.ink, border: c.borderStrong },
    danger: { bg: c.surface, hover: c.overdue.bg, fg: c.overdue.fg, border: c.borderStrong },
    inverse: { bg: '#F2F1EE', hover: '#DCDBD7', fg: '#16181B', border: '#F2F1EE' },
    dark: { bg: 'rgba(255,255,255,0.12)', hover: 'rgba(255,255,255,0.2)', fg: '#F2F1EE', border: 'rgba(255,255,255,0.18)' },
  }[variant];
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      hoverBg={v.hover}
      style={[
        {
          height: 44,
          paddingHorizontal: 16,
          borderRadius: radius.input,
          backgroundColor: v.bg,
          borderColor: v.border,
          borderWidth: 1,
          flexDirection: row,
          gap: 8,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: off ? 0.55 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} size="small" />
      ) : (
        <>
          {icon && <Icon name={icon} size={18} color={v.fg} />}
          <Text style={{ color: v.fg, fontFamily: font.semibold, fontSize: type.button.fontSize }}>{label}</Text>
        </>
      )}
    </Press>
  );
}

/* ---------- Text field: 44 tall, 1px line-strong border, ink on focus ---------- */
export function Field({
  label,
  right,
  icon,
  ...input
}: TextInputProps & { label: string; right?: React.ReactNode; icon?: IconName }): React.JSX.Element {
  const { c } = useTheme();
  const { row, start } = useI18n();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: row, justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <Text style={{ fontFamily: font.medium, fontSize: type.label.fontSize, lineHeight: 16, color: c.label }}>{label}</Text>
        {right}
      </View>
      <View
        style={{
          flexDirection: row,
          alignItems: 'center',
          gap: 8,
          height: 44,
          borderRadius: radius.input,
          borderWidth: 1,
          borderColor: focus ? c.ink : c.borderStrong,
          backgroundColor: c.surface,
          paddingHorizontal: 12,
        }}
      >
        {icon && <Icon name={icon} size={18} color={c.muted} />}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={c.muted}
          {...input}
          onFocus={(e) => {
            setFocus(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            input.onBlur?.(e);
          }}
          style={[
            { flex: 1, height: '100%', fontSize: 14, fontFamily: font.regular, color: c.ink, textAlign: start },
            // we draw our own focus state (ink border)
            { outlineStyle: 'none' } as unknown as TextStyle,
          ]}
        />
      </View>
    </View>
  );
}

/* ---------- Chips: one horizontally scrolling row of 32px filter chips ---------- */
export interface ChipOption<K extends string | number> {
  key: K;
  label: string;
}

export function Chips<K extends string | number>({
  groups,
  values,
  onChange,
}: {
  groups: ChipOption<K>[][];
  values: K[];
  onChange: (groupIndex: number, key: K) => void;
}): React.JSX.Element {
  const { c } = useTheme();
  const { row, isRTL } = useI18n();
  const scrollRef = useRef<ScrollView>(null);
  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={() => {
        if (isRTL) scrollRef.current?.scrollToEnd({ animated: false });
        else scrollRef.current?.scrollTo({ x: 0, animated: false });
      }}
      contentContainerStyle={{ flexDirection: row, alignItems: 'center', gap: 6, paddingHorizontal: 16 }}
    >
      {groups.map((g, gi) => (
        <React.Fragment key={gi}>
          {gi > 0 && <View style={{ width: 1, height: 18, backgroundColor: c.border, marginHorizontal: 4 }} />}
          {g.map((o) => {
            const active = values[gi] === o.key;
            return (
              <Press
                key={String(o.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                hitSlop={6}
                onPress={() => onChange(gi, o.key)}
                scale={0.97}
                style={{
                  height: 36,
                  paddingHorizontal: 12,
                  borderRadius: radius.pill,
                  justifyContent: 'center',
                  backgroundColor: active ? c.primary : c.surface,
                  borderWidth: 1,
                  borderColor: active ? c.primary : c.border,
                }}
              >
                <Text numberOfLines={1} style={{ fontFamily: font.medium, fontSize: 12.5, color: active ? c.onPrimary : c.text2 }}>
                  {o.label}
                </Text>
              </Press>
            );
          })}
        </React.Fragment>
      ))}
    </ScrollView>
  );
}

/* ---------- Segmented (2-3 options, used in Profile rows): sliding indicator ---------- */
interface SegmentedProps<K extends string | number> {
  options: { key: K; label: string; icon?: IconName }[];
  value: K;
  onChange: (k: K) => void;
}

/** Remounts on direction change so every segment is re-measured (web onLayout ignores pure position changes). */
export function Segmented<K extends string | number>(p: SegmentedProps<K>): React.JSX.Element {
  const { isRTL } = useI18n();
  return <SegmentedInner<K> key={isRTL ? 'rtl' : 'ltr'} {...p} />;
}

function SegmentedInner<K extends string | number>({ options, value, onChange }: SegmentedProps<K>): React.JSX.Element {
  const { c } = useTheme();
  const { row } = useI18n();
  const layouts = useRef<Record<string, { x: number; w: number }>>({});
  const x = useRef(new Animated.Value(0)).current;
  const w = useRef(new Animated.Value(0)).current;
  const [ready, setReady] = useState(false);

  const move = (key: K, instant: boolean) => {
    const l = layouts.current[String(key)];
    if (!l) return;
    if (instant || reduceMotion) {
      x.setValue(l.x);
      w.setValue(l.w);
    } else {
      animateTo(x, l.x, { native: false });
      animateTo(w, l.w, { native: false });
    }
  };

  useEffect(() => {
    move(value, !ready);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ready]);

  const onLayout = (key: K) => (e: LayoutChangeEvent) => {
    const { x: lx, width } = e.nativeEvent.layout;
    layouts.current[String(key)] = { x: lx, w: width };
    if (key === value) {
      move(key, true);
      setReady(true);
    }
  };

  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: row, padding: 2, borderRadius: 9, backgroundColor: c.surfaceAlt }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 2,
          left: 0,
          height: 28,
          width: w,
          opacity: ready ? 1 : 0,
          transform: [{ translateX: x }],
          borderRadius: 7,
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.border,
        }}
      />
      {options.map((o) => {
        const active = o.key === value;
        return (
          <Press
            key={String(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onLayout={onLayout(o.key)}
            onPress={() => onChange(o.key)}
            scale={0.97}
            style={{ height: 28, paddingHorizontal: 12, flexDirection: row, gap: 5, alignItems: 'center', justifyContent: 'center' }}
          >
            {o.icon && <Icon name={o.icon} size={14} color={active ? c.ink : c.text2} />}
            <Text numberOfLines={1} style={{ fontFamily: active ? font.semibold : font.medium, fontSize: 12.5, color: active ? c.ink : c.text2 }}>
              {o.label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}

/* ---------- Language switch: small text button ---------- */
export function LangSwitch(): React.JSX.Element {
  const { c } = useTheme();
  const { lang, setLang, t, row } = useI18n();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={t.profile.language}
      onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')}
      hoverBg={c.surfaceAlt}
      style={{ flexDirection: row, alignItems: 'center', gap: 5, height: 32, paddingHorizontal: 8, borderRadius: 8 }}
    >
      <Icon name="translate" size={16} color={c.text2} />
      <Text style={{ fontFamily: font.medium, fontSize: 13, color: c.text2 }}>{t.common.otherLangName}</Text>
    </Press>
  );
}

/* ---------- Skeleton (the only shimmer) ---------- */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }): React.JSX.Element {
  const { c, isDark } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    if (reduceMotion || w === 0) return undefined;
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration: 1300, easing: EASE, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [x, w]);
  return (
    <View
      testID="skeleton"
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      style={[{ backgroundColor: c.surfaceAlt, borderRadius: 6, overflow: 'hidden' }, style]}
    >
      {w > 0 && !reduceMotion && (
        <Animated.View
          style={{
            ...StyleSheet.absoluteFillObject,
            width: w * 0.5,
            backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.6)',
            transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.5, w] }) }],
          }}
        />
      )}
    </View>
  );
}

export function RoomRowSkeleton(): React.JSX.Element {
  const { row } = useI18n();
  return (
    <View style={{ flexDirection: row, alignItems: 'center', paddingHorizontal: 14, height: 62, justifyContent: 'space-between' }}>
      <View style={{ gap: 7 }}>
        <Skeleton style={{ width: 130, height: 14 }} />
        <Skeleton style={{ width: 90, height: 11 }} />
      </View>
      <Skeleton style={{ width: 60, height: 20, borderRadius: 10 }} />
    </View>
  );
}

/* ---------- States ---------- */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }): React.JSX.Element {
  const { c } = useTheme();
  const { t } = useI18n();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 6 }} accessibilityRole="alert">
      <Icon name="cloud-alert-outline" size={26} color={c.overdue.fg} />
      <Text style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink, textAlign: 'center', marginTop: 4 }}>{t.common.loadFailed}</Text>
      <Text style={{ fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: c.text2, textAlign: 'center', marginBottom: 10 }}>{message}</Text>
      <Button label={t.common.retry} icon="refresh" variant="outline" onPress={onRetry} style={{ height: 38 }} />
    </View>
  );
}

export function EmptyState({ icon, title, message }: { icon: IconName; title: string; message: string }): React.JSX.Element {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 4 }}>
      <Icon name={icon} size={26} color={c.muted} />
      <Text style={{ fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: c.ink, textAlign: 'center', marginTop: 4 }}>{title}</Text>
      <Text style={{ fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: c.text2, textAlign: 'center' }}>{message}</Text>
    </View>
  );
}

/* ---------- Offline banner ---------- */
export function OfflineBanner(): React.JSX.Element | null {
  const { online, pending } = useSync();
  const { c } = useTheme();
  const { t, row } = useI18n();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    animateTo(a, online ? 0 : 1);
  }, [online, a]);
  if (online) return null;
  return (
    <Animated.View
      accessibilityRole="alert"
      style={{
        opacity: a,
        flexDirection: row,
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        height: 36,
        backgroundColor: c.pending.bg,
        borderBottomWidth: 1,
        borderBottomColor: c.pending.border,
      }}
    >
      <View style={{ flexDirection: row, alignItems: 'center', gap: 6 }}>
        <Icon name="wifi-off" size={16} color={c.pending.fg} />
        <Text style={{ fontFamily: font.medium, fontSize: 12.5, color: c.pending.fg }}>{t.offline.banner}</Text>
      </View>
      {pending.length > 0 && <Text style={{ fontFamily: font.semibold, fontSize: 12.5, color: c.pending.fg }}>{t.offline.queuedCount(pending.length)}</Text>}
    </Animated.View>
  );
}

/* ---------- Screen header: title 22/28 ---------- */
export function ScreenHeader({
  eyebrow,
  title,
  subtitle,
  right,
  left,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  left?: React.ReactNode;
}): React.JSX.Element {
  const { c } = useTheme();
  const { row } = useI18n();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }}>
      {eyebrow && <Text style={{ fontFamily: font.regular, fontSize: type.meta.fontSize, lineHeight: 16, color: c.muted, marginBottom: 2 }}>{eyebrow}</Text>}
      <View style={{ flexDirection: row, alignItems: 'center', gap: 10 }}>
        {left}
        <Text accessibilityRole="header" style={{ fontFamily: font.bold, ...type.title, color: c.ink, flexShrink: 1 }}>
          {title}
        </Text>
        {right}
      </View>
      {subtitle && <Text style={{ fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: c.text2, marginTop: 2 }}>{subtitle}</Text>}
    </View>
  );
}

/** Screen container: themed bg + top safe area. */
export function Screen({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }): React.JSX.Element {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return <View style={[{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }, style]}>{children}</View>;
}

/** Section title (15/20 semibold; no ALL-CAPS). */
export function SectionLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }): React.JSX.Element {
  const { c } = useTheme();
  return <Text style={[{ fontFamily: font.semibold, fontSize: 13, lineHeight: 18, color: c.text2 }, style]}>{children}</Text>;
}

export const cardStyle = (c: { surface: string; border: string }): ViewStyle => ({
  backgroundColor: c.surface,
  borderRadius: radius.card,
  borderWidth: 1,
  borderColor: c.border,
  overflow: 'hidden',
});
