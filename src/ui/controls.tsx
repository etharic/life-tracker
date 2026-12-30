import { SegmentedControl } from '@expo/ui/community/segmented-control';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type ColorValue, type TextInputProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { haptic } from './haptics';
import { Icon } from './icon';
import type { Missing } from './missing';
import { colorEase, enterRow, exitSoft, POP, RM } from './motion';
import { Press } from './press';
import { T } from './text';
import { TextField } from './text-field';
import { useBoxed } from './boxed';
import { colors, radius, space, TARGET, type, usePalette } from './theme';
import { usePop } from './use-pop';

// ---------- Checkbox ----------

export function CheckBox({
  checked,
  size = 26,
  dashed,
  star,
}: {
  checked: boolean;
  size?: number;
  dashed?: boolean;
  /** A priority: a small star sits on the box's top right corner. */
  star?: boolean;
}) {
  // The box pops and the check springs in when ticked; unticking is quiet.
  const pop = usePop(checked, 0.12);
  const p = usePalette();
  const mark = useSharedValue(checked ? 1 : 0);
  useEffect(() => {
    mark.set(checked ? withSpring(1, POP) : withTiming(0, { duration: 120, reduceMotion: RM }));
  }, [checked, mark]);
  const markStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, mark.get() * 1.4),
    transform: [{ scale: 0.7 + mark.get() * 0.3 }],
  }));
  return (
    <Animated.View
      style={[
        styles.box,
        { width: size, height: size, borderRadius: size * 0.27 },
        dashed && !checked ? styles.boxDashed : null,
        colorEase,
        checked
          ? { backgroundColor: p.accent, borderColor: p.accent }
          : dashed
            ? { backgroundColor: 'transparent', borderColor: p.boxBorder }
            : { backgroundColor: p.surface, borderColor: p.boxBorder },
        pop,
      ]}
    >
      <Animated.View style={markStyle}>
        <Icon name="checkmark" size={size * 0.55} color={colors.onAccent} weight="bold" />
      </Animated.View>
      {star ? <StarBadge /> : null}
    </Animated.View>
  );
}

interface CheckRowProps {
  checked: boolean;
  onToggle: () => void;
  label: string;
  caption?: string;
  strike?: boolean;
  trailing?: ReactNode;
  disabled?: boolean;
  onLongPress?: () => void;
  /** When set, the row opens something and only the box ticks. */
  onPressRow?: () => void;
  expanded?: boolean;
  /** Shown as it is, not changed (a past day before Edit is chosen). */
  readOnly?: boolean;
  /** A priority: the star sits on the box's corner. */
  star?: boolean;
  /** For VoiceOver, where swiping the row away is a finger's gesture. */
  onRemove?: () => void;
}

/** A tickable line: priorities, goals, weekly checks. */
/**
 * The priority mark: a small star in a round badge, set on the corner of a box, a circle or a ring
 * (on Today's circles, the commitments' boxes and Month's rings alike).
 */
export function StarBadge({ color, top = -6, right = -6 }: { color?: ColorValue; top?: number; right?: number }) {
  return (
    <View style={[styles.starBadge, { top, right }]} accessible accessibilityLabel="Priority">
      <Icon name="star.fill" size={9} color={color ?? colors.accent} />
    </View>
  );
}

/**
 * A small round "+" that sits at the end of a list's last line instead of taking a line of its
 * own: it opens the list for adding or editing.
 */
export function AddButton({ onPress, label, size = 30 }: { onPress: () => void; label: string; size?: number }) {
  return (
    <Press
      onPress={() => {
        haptic.select();
        onPress();
      }}
      hitSlop={10}
      accessibilityLabel={label}
      style={[styles.addButton, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Icon name="plus" size={Math.round(size * 0.46)} color={colors.accent} weight="bold" />
    </Press>
  );
}

export function CheckRow({
  checked,
  onToggle,
  label,
  caption,
  strike,
  trailing,
  disabled,
  onLongPress,
  onPressRow,
  expanded,
  readOnly,
  star,
  onRemove,
}: CheckRowProps) {
  const toggle = () => {
    haptic.select();
    onToggle();
  };
  const text = (
    <View style={styles.checkText}>
      {caption ? (
        <T variant="overline" tone="ink2" style={styles.caption}>
          {caption}
        </T>
      ) : null}
      <T variant="body" tone={strike && checked ? 'ink2' : 'ink'} style={strike && checked ? styles.strike : undefined}>
        {label}
      </T>
    </View>
  );
  if (readOnly) {
    return (
      <View
        style={styles.checkRow}
        accessible
        accessibilityLabel={`${caption ? `${caption}: ` : ''}${label}${checked ? ', done' : ', not done'}`}
      >
        <CheckBox checked={checked} star={star} />
        {text}
        {trailing}
      </View>
    );
  }
  return (
    <Press
      feedback="highlight"
      disabled={disabled}
      onLongPress={onLongPress}
      accessibilityRole={onPressRow ? 'button' : 'checkbox'}
      accessibilityState={onPressRow ? { expanded, disabled } : { checked, disabled }}
      accessibilityLabel={caption ? `${caption}: ${label}` : label}
      onPress={onPressRow ?? toggle}
      accessibilityActions={onRemove ? [{ name: 'remove', label: 'Remove' }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'remove' && onRemove?.()}
      style={styles.checkRow}
    >
      {onPressRow ? (
        <Press
          onPress={toggle}
          hitSlop={12}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={`Done: ${label}`}
        >
          <CheckBox checked={checked} star={star} />
        </Press>
      ) : (
        <CheckBox checked={checked} star={star} />
      )}
      {text}
      {trailing}
    </Press>
  );
}

// ---------- Buttons ----------

type ButtonKind = 'primary' | 'secondary' | 'plain';

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  icon,
  compact,
  accessibilityLabel,
  boxed,
  missing,
}: {
  /** What the page still needs: grey until then, and a tap says what (ui/missing). */
  missing?: Missing;
  /** The journal keeps its rounded-box button, as it always was. */
  boxed?: boolean;
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  icon?: Parameters<typeof Icon>[0]['name'];
  compact?: boolean;
  accessibilityLabel?: string;
}) {
  const fg = kind === 'primary' ? colors.onAccent : colors.accent;
  const inBox = useBoxed();
  const waits = !!missing?.reason;
  const button = (
    <Press
      onPress={waits ? missing.tell : onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={missing?.reason ?? undefined}
      style={[
        waits && styles.waits,
        styles.button,
        compact && styles.buttonCompact,
        kind === 'primary' && styles.primary,
        kind === 'secondary' && styles.secondary,
        kind === 'plain' && styles.plain,
        (boxed || inBox) && styles.buttonBoxed,
      ]}
    >
      {icon ? <Icon name={icon} size={16} color={fg} weight="semibold" /> : null}
      <T variant="headline" chrome style={{ color: fg }}>
        {title}
      </T>
    </Press>
  );
  if (!missing) return button;
  return (
    <View>
      {missing.line ? (
        <Animated.View entering={enterRow} exiting={exitSoft}>
          <T variant="subhead" center style={styles.why}>
            {missing.line}
          </T>
        </Animated.View>
      ) : null}
      {button}
    </View>
  );
}

/** Small text action in a section header or row ("Edit", "Keep"). */
export function TextAction({
  title,
  onPress,
  tone = 'accent',
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  tone?: 'accent' | 'ink2';
  /** When the visible words need context ("Remove" which reminder). */
  accessibilityLabel?: string;
}) {
  return (
    <Press onPress={onPress} hitSlop={12} style={styles.textAction} accessibilityLabel={accessibilityLabel ?? title}>
      <T variant="subhead" weight="600" tone={tone} chrome>
        {title}
      </T>
    </Press>
  );
}

// ---------- Pill ----------

export function Pill({
  label,
  icon,
  tone = 'accent',
}: {
  label: string;
  icon?: Parameters<typeof Icon>[0]['name'];
  tone?: 'accent' | 'neutral';
}) {
  const fg = tone === 'accent' ? colors.accent : colors.ink2;
  return (
    <View style={[styles.pill, tone === 'accent' ? styles.pillAccent : styles.pillNeutral]}>
      {icon ? <Icon name={icon} size={11} color={fg} weight="semibold" /> : null}
      <T variant="footnote" weight="600" chrome style={{ color: fg }}>
        {label}
      </T>
    </View>
  );
}

// ---------- Segmented (native) ----------

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  // -1 when nothing is chosen yet (a question not answered), so no segment looks selected.
  const index = options.findIndex((o) => o.value === value);
  return (
    <SegmentedControl
      values={options.map((o) => o.label)}
      selectedIndex={index}
      onChange={(e) => {
        const next = options[e.nativeEvent.selectedSegmentIndex];
        if (next && next.value !== value) {
          haptic.select();
          onChange(next.value);
        }
      }}
      style={styles.segmented}
    />
  );
}

// ---------- Text field ----------

interface FieldProps extends TextInputProps {
  label?: string;
  limit?: number;
  multiline?: boolean;
  minHeight?: number;
  /** The journal keeps its filled boxes, as it always was; everywhere else a field is a line. */
  boxed?: boolean;
}

export function Field({
  label,
  limit,
  multiline,
  minHeight,
  value,
  style,
  onFocus,
  onBlur,
  boxed,
  ...rest
}: FieldProps) {
  // Written on a line: a hairline under the words that turns ember while the field is in use.
  const [focused, setFocused] = useState(false);
  const inBox = useBoxed();
  const filled = boxed || inBox;
  return (
    <View style={styles.fieldWrap}>
      {label ? (
        <T variant="subhead" weight="600" tone="ink2">
          {label}
        </T>
      ) : null}
      <TextField
        value={value}
        multiline={multiline}
        maxLength={limit}
        placeholderTextColor={colors.ink3}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[
          filled ? styles.fieldBoxed : [styles.field, focused && styles.fieldFocused],
          multiline && { minHeight: minHeight ?? 120 },
          filled && multiline && { paddingTop: 12 },
          style,
        ]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...rest}
      />
      {limit ? (
        <T variant="caption" tone="ink3" style={styles.counter}>
          {`${value?.length ?? 0} / ${limit}`}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  starBadge: {
    position: 'absolute',
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButton: {
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  boxDashed: { backgroundColor: 'transparent', borderColor: colors.boxBorder, borderStyle: 'dashed' },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: TARGET + 4,
    paddingVertical: space.s,
    paddingHorizontal: space.l,
  },
  checkText: { flex: 1, gap: 1 },
  caption: { lineHeight: 16 },
  strike: { textDecorationLine: 'line-through' },
  button: {
    flexDirection: 'row',
    gap: space.s,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
  },
  buttonBoxed: { borderRadius: radius.section },
  buttonCompact: { minHeight: TARGET, paddingHorizontal: space.l, borderRadius: radius.pill },
  waits: { opacity: 0.4 },
  why: { paddingBottom: space.s, color: colors.notice },
  primary: { backgroundColor: colors.accentStrong },
  secondary: { backgroundColor: colors.accentSoft },
  plain: { backgroundColor: 'transparent' },
  textAction: { minHeight: 28, justifyContent: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  pillAccent: { backgroundColor: colors.accentSoft },
  pillNeutral: { backgroundColor: colors.fill },
  segmented: { height: 34 },
  fieldWrap: { gap: space.s },
  field: {
    ...type.body,
    color: colors.ink,
    paddingHorizontal: 0,
    paddingVertical: space.m,
    minHeight: TARGET + 4,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    borderBottomColor: colors.boxBorder,
  },
  fieldFocused: { borderBottomColor: colors.accent },
  fieldBoxed: {
    ...type.body,
    color: colors.ink,
    backgroundColor: colors.fill,
    borderRadius: radius.control,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    minHeight: TARGET + 4,
  },
  counter: { alignSelf: 'flex-end', fontVariant: ['tabular-nums'] },
});
