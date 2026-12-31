import { Text, type TextProps } from 'react-native';

import { colors, type, type TypeVariant } from './theme';

type Tone = 'ink' | 'ink2' | 'ink3' | 'accent' | 'onAccent';

interface Props extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
  weight?: '400' | '500' | '600' | '700';
  center?: boolean;
  /** Custom chrome (buttons, pills) bounds Dynamic Type; body text scales freely. */
  chrome?: boolean;
  /** A word in a narrow column: it grows a little and never breaks onto a second line. */
  narrow?: boolean;
}

export function T({ variant = 'body', tone = 'ink', weight, center, chrome, narrow, style, ...rest }: Props) {
  return (
    <Text
      maxFontSizeMultiplier={narrow ? 1.15 : chrome ? 1.4 : undefined}
      numberOfLines={narrow ? 1 : undefined}
      style={[
        type[variant],
        // Accent words use the text shade of the accent (it can differ from the fill).
        { color: tone === 'accent' ? colors.accentText : colors[tone] },
        weight ? { fontWeight: weight } : null,
        center ? { textAlign: 'center' } : null,
        style,
      ]}
      {...rest}
    />
  );
}
