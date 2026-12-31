import { File, Paths } from 'expo-file-system';
import { useRef, useState } from 'react';
import { Settings, TextInput, type TextInputProps } from 'react-native';

/** Simulator check only (`-LTTyped 1`): every text a field reports, written beside the journal. */
const typed = Settings.get('LTTyped') == null ? null : new File(Paths.document, 'typed.txt');
function note(t: string): void {
  if (!typed) return;
  if (!typed.exists) typed.create();
  typed.write(`${typed.textSync()}${Date.now() % 100000} ${t}\n`);
}

interface Props extends TextInputProps {
  /** The line is finished: its text as it stands in the field, which can be ahead of what the page has drawn. */
  onDone?: (text: string) => void;
  /** Leaving the field finishes it too. */
  doneOnBlur?: boolean;
}

/**
 * Every field in the app. While something is being written, the phone's own field holds the text and the app only
 * listens. (Sending each letter back, as `value` alone does, could set a quick writer's text a few letters back and
 * then on again, which left the cursor in the middle of a word.) Only a text the app itself puts in, a suggestion or
 * an emptied line, is sent to the field.
 */
export function TextField({ value = '', onChangeText, onDone, doneOnBlur, onSubmitEditing, onBlur, ...rest }: Props) {
  // `held`: the text the field holds. `put`: the last one the app put there, and whether nothing was written since.
  const [s, set] = useState({ held: value, put: value, fresh: false });
  if (value !== s.held) set({ held: value, put: value, fresh: true });
  // The last letter, before anything is drawn: Done right after it must not finish the line without it.
  const last = useRef<string | null>(null);
  const finish = () => {
    onDone?.(last.current ?? value);
    last.current = null;
  };
  if (String(Settings.get('LTTyped')) === '2') return <TextInput {...rest} defaultValue="" />;
  return (
    <TextInput
      {...rest}
      defaultValue={s.put}
      value={s.fresh ? s.put : undefined}
      onChangeText={(t) => {
        last.current = t;
        note(t);
        set((x) => ({ held: t, put: x.put, fresh: false }));
        onChangeText?.(t);
      }}
      onSubmitEditing={(e) => {
        finish();
        onSubmitEditing?.(e);
      }}
      onBlur={(e) => {
        // Finished with Done already, or nothing written: there is nothing more to take.
        if (doneOnBlur && last.current !== null) finish();
        onBlur?.(e);
      }}
    />
  );
}
