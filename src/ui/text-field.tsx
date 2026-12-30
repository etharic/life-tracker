import { useState } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

/**
 * Every field in the app. While something is being written, the phone's own field holds the text and the app only
 * listens. (Sending each letter back, as `value` alone does, could set a quick writer's text a few letters back and
 * then on again, which left the cursor in the middle of a word.) Only a text the app itself puts in, a suggestion or
 * an emptied line, is sent to the field.
 */
export function TextField({ value = '', onChangeText, ...rest }: TextInputProps) {
  // `held`: the text the field holds. `put`: the last one the app put there, and whether nothing was written since.
  const [s, set] = useState({ held: value, put: value, fresh: false });
  if (value !== s.held) set({ held: value, put: value, fresh: true });
  return (
    <TextInput
      {...rest}
      defaultValue={s.put}
      value={s.fresh ? s.put : undefined}
      onChangeText={(t) => {
        set((x) => ({ held: t, put: x.put, fresh: false }));
        onChangeText?.(t);
      }}
    />
  );
}
