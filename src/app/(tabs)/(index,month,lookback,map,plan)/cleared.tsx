import { Stack, router } from 'expo-router';
import { useMemo } from 'react';

import { formatShort } from '@/domain/dates';
import { clearedPrompts, lastUseful, promptHome } from '@/domain/prompts';
import { usePromptInput } from '@/features/hooks';
import { promptHref } from '@/features/prompts/prompt-card';
import { Empty, Explainer, Row, Rows, Screen, Section } from '@/ui/layout';

/**
 * Reminders cleared from Today, while they are still worth doing. Each goes away by itself once
 * done or once its moment has passed, so the list never grows into a backlog.
 */
export default function ClearedScreen() {
  const input = usePromptInput();
  const cleared = useMemo(() => clearedPrompts(input), [input]);
  const note = (kind: Parameters<typeof promptHome>[0], ref: string, id: string) => {
    const home = promptHome(kind, ref);
    const n = home.year
      ? input.years.get(home.year)?.skipped
      : home.month
        ? input.months.get(home.month)?.skipped[id]
        : '';
    return n ? `${n}. ` : '';
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Cleared from Today', headerLargeTitleEnabled: true }} />
      <Explainer>
        What you cleared from Today waits here while it is still worth doing. Each one goes by itself when its time has
        passed.
      </Explainer>
      {cleared.length ? (
        <Section flush>
          <Rows>
            {cleared.map((p) => {
              const last = lastUseful(p.kind, p.ref);
              return (
                <Row
                  key={p.id}
                  title={p.title}
                  detail={`${note(p.kind, p.ref, p.id)}${last ? `Here until ${formatShort(last)}` : p.detail}`}
                  onPress={() => router.push(promptHref(p))}
                />
              );
            })}
          </Rows>
        </Section>
      ) : (
        <Empty
          title="Nothing waiting"
          body="Reminders you clear from Today come here for as long as they are useful."
        />
      )}
    </Screen>
  );
}
