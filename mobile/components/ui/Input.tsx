import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  KeyboardTypeOptions,
} from 'react-native';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, SPACING } from '../../constants';

interface InputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  editable?: boolean;
}

export default function Input({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  secureTextEntry,
  keyboardType,
  multiline,
  editable = true,
}: InputProps) {
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? COLORS.error
    : focused
      ? COLORS.accent
      : COLORS.border;

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputContainer, { borderColor }]}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={COLORS.textTertiary}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          multiline={multiline}
          editable={editable}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={[
            styles.input,
            multiline && styles.multiline,
            !editable && styles.disabled,
          ]}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: SPACING.lg,
  },
  label: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontFamily: FONTS.bodyMedium,
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  inputContainer: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
  },
  input: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontFamily: FONTS.body,
    minHeight: 52,
  },
  multiline: {
    height: 'auto' as unknown as number,
    minHeight: 100,
    paddingTop: 14,
    paddingBottom: 14,
    textAlignVertical: 'top',
  },
  disabled: {
    opacity: 0.5,
  },
  error: {
    color: COLORS.error,
    fontSize: 12,
    fontFamily: FONTS.body,
    marginTop: 4,
  },
});
