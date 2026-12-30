import { StyleSheet, View } from 'react-native';

import { T } from './text';
import { space } from './theme';

/** The top of one page of a flow: its title and what it asks. How far along it is stands above the pages. */
export function StepHead({ title, prompt }: { title: string; prompt?: string }) {
  return (
    <View style={styles.head}>
      <T variant="pageTitle" accessibilityRole="header">
        {title}
      </T>
      {prompt ? <T variant="body">{prompt}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: space.s, marginBottom: space.xs },
});
