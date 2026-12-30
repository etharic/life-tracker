import { Stack } from 'expo-router';
import { useState } from 'react';
import { Boxed } from '@/ui/boxed';

import { useSavedTyping } from '@/state/drafts';
import { useJournal } from '@/state/journal';
import { Field } from '@/ui/controls';
import { Explainer, Screen, Section } from '@/ui/layout';

/** An optional note to children and grandchildren, kept at the top of README.txt. */
function NoteToReadersPage() {
  const saved = useJournal((s) => s.settings.noteToReaders);
  const [text, setText] = useState(saved);
  useSavedTyping(text, (t) => {
    if (t.trim() !== useJournal.getState().settings.noteToReaders)
      useJournal.getState().updateSettings((x) => void (x.noteToReaders = t.trim()));
  });
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Note to future readers', headerLargeTitleEnabled: true }} />
      <Explainer>
        Whoever opens this journal one day reads this first. It is saved in README.txt, next to your files.
      </Explainer>
      <Section>
        <Field
          value={text}
          onChangeText={setText}
          multiline
          minHeight={260}
          placeholder="Why you kept this journal, and what you hope they take from it."
        />
      </Section>
    </Screen>
  );
}

/** This page keeps the boxed design it had (see ui/boxed). */
export default function NoteToReaders() {
  return (
    <Boxed.Provider value>
      <NoteToReadersPage />
    </Boxed.Provider>
  );
}
