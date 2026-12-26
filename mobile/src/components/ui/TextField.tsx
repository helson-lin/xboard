import { type ReactNode, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
} from 'react-native';

import { CONTROL_HEIGHT, RADIUS, SPACE, TYPE } from '../../design/tokens';
import type { Palette } from '../../theme';
import { Icon, type IconName } from './Icon';

const WEB_INPUT_RESET =
  Platform.OS === 'web'
    ? ({ outlineStyle: 'none' } as unknown as TextStyle)
    : undefined;

/** Unified text input with crisp focus border and zero harsh Web browser outlines. */
export function TextField({
  palette,
  label,
  hint,
  error,
  leadingIcon,
  trailing,
  clearable = false,
  onClear,
  value,
  onChangeText,
  multiline = false,
  height,
  borderless = false,
  style,
  onFocus,
  onBlur,
  ...rest
}: Omit<TextInputProps, 'style'> & {
  palette: Palette;
  label?: string;
  hint?: string;
  error?: boolean;
  leadingIcon?: IconName;
  trailing?: ReactNode;
  clearable?: boolean;
  onClear?: () => void;
  height?: number;
  borderless?: boolean;
  style?: TextStyle;
}) {
  const [focused, setFocused] = useState(false);
  const showClear = clearable && Boolean(value);

  const borderColor = error
    ? palette.danger
    : focused && !borderless
      ? palette.focusBorder
      : 'transparent';

  const boxBg =
    focused && borderless
      ? palette.isDark
        ? 'rgba(255, 255, 255, 0.11)'
        : '#EBEBEF'
      : palette.surface;

  return (
    <View style={styles.field}>
      {label || hint ? (
        <View style={styles.labelRow}>
          {label ? (
            <Text style={[TYPE.subhead, styles.label, { color: palette.text }]}>
              {label}
            </Text>
          ) : null}
          {hint ? (
            <Text style={[TYPE.micro, { color: palette.subtle }]}>{hint}</Text>
          ) : null}
        </View>
      ) : null}

      <View
        style={[
          styles.box,
          multiline ? styles.multilineBox : { height: height ?? CONTROL_HEIGHT.lg },
          {
            backgroundColor: boxBg,
            borderColor,
            borderWidth: 1,
          },
        ]}
      >
        {leadingIcon && !multiline ? (
          <Icon name={leadingIcon} size={17} color={palette.subtle} />
        ) : null}

        <TextInput
          value={value}
          onChangeText={onChangeText}
          multiline={multiline}
          placeholderTextColor={palette.subtle}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            multiline ? TYPE.body : TYPE.callout,
            multiline ? styles.multilineInput : styles.input,
            WEB_INPUT_RESET,
            { color: palette.text },
            style,
          ]}
          {...rest}
        />

        {showClear ? (
          <Pressable
            onPress={() => {
              if (onClear) onClear();
              else onChangeText?.('');
            }}
            hitSlop={8}
            accessibilityLabel="清空输入"
          >
            <Icon name="close-circle" size={16} color={palette.subtle} />
          </Pressable>
        ) : null}

        {trailing}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: SPACE.xs,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.sm,
  },
  label: {
    fontWeight: '600',
  },
  box: {
    borderRadius: RADIUS.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    paddingHorizontal: SPACE.md + 2,
  },
  multilineBox: {
    minHeight: 96,
    alignItems: 'flex-start',
    paddingVertical: SPACE.md,
  },
  input: {
    flex: 1,
    fontWeight: '400',
    paddingVertical: 0,
  },
  multilineInput: {
    flex: 1,
    width: '100%',
    minHeight: 72,
    paddingVertical: 0,
    textAlignVertical: 'top',
  },
});
