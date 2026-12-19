import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';

import { T } from './text';
import { colors, GUTTER, space } from './theme';

/**
 * How far the page's content sits from the screen's edges: a ribbon reaches back by this much so
 * its colour always runs from one screen edge to the other. Normally the gutter; on Today, the
 * strip lanes, so the ribbon's contents stay clear of the goal and hobby circles.
 */
export const RibbonReach = createContext(GUTTER);

/**
 * A ribbon: a band of soft colour from one edge of the screen to the other, with no corners and
 * no border, named by a word turned on its side at its left end (so no line is spent on a title).
 * Used on Month for the goals, the hobbies and the weeks.
 */
export function Ribbon({
  label,
  tint,
  soft,
  children,
}: {
  label: string;
  /** The colour of the side word. */
  tint: ColorValue;
  /**
   * The ribbon's colour. Left out, the ribbon is clear: the room's gradient runs on through it and
   * only the faded hairlines around it mark it out (Month, Look back and Plan).
   */
  soft?: ColorValue;
  children: ReactNode;
}) {
  const reach = useContext(RibbonReach);
  const stacked = useContext(Stacked);
  return (
    <View
      style={[
        styles.ribbon,
        stacked && styles.ruled,
        {
          backgroundColor: soft ?? 'transparent',
          marginHorizontal: -reach,
          // The colour runs to both screen edges; what is inside keeps the page's own margins.
          paddingLeft: reach - GUTTER + space.s,
          paddingRight: reach - space.xs,
        },
      ]}
    >
      <View style={styles.side} accessible accessibilityRole="header" accessibilityLabel={label}>
        <T
          variant="caption"
          weight="700"
          chrome
          numberOfLines={1}
          style={[styles.sideText, { color: tint }]}
          importantForAccessibility="no"
        >
          {label}
        </T>
      </View>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

const Stacked = createContext(false);

/**
 * Ribbons laid one on the next: the hairline between two of them is the faded paper colour, run
 * from one screen edge to the other like the ribbons themselves. Each ribbon draws the line along
 * its own top, and the stack hides the first one, so a ribbon that shows nothing leaves no double
 * line, and a clear ribbon shows the room behind it, not the line colour.
 */
export function RibbonStack({ children }: { children: ReactNode }) {
  const reach = useContext(RibbonReach);
  return (
    <View style={[styles.stack, { marginHorizontal: -reach }]}>
      <View style={[styles.stackInner, { paddingHorizontal: reach }]}>
        <Stacked.Provider value>{children}</Stacked.Provider>
      </View>
    </View>
  );
}

/** The faded line between two ribbons. */
const HAIRLINE = 2;

const styles = StyleSheet.create({
  stack: { overflow: 'hidden' },
  stackInner: { marginTop: -HAIRLINE },
  ruled: { borderTopWidth: HAIRLINE, borderTopColor: colors.fill },
  ribbon: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginHorizontal: -GUTTER,
    paddingLeft: space.s,
    paddingRight: GUTTER - space.xs,
    paddingVertical: space.s,
    // Tall enough for the side word to fit along it.
    minHeight: 96,
  },
  // The name, turned to read upwards, in a narrow column at the ribbon's left end.
  side: { width: 22, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  sideText: { width: 240, textAlign: 'center', transform: [{ rotate: '-90deg' }], letterSpacing: 0.6 },
  body: { flex: 1, minWidth: 0, paddingLeft: space.xs },
});
