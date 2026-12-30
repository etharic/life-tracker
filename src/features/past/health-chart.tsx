import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { haptic } from '@/ui/haptics';
import { T } from '@/ui/text';
import { space, usePalette } from '@/ui/theme';

const H = 72;
const TOP = 8;

export interface Reading {
  /** "Tue 12", or "March". */
  name: string;
  value: number | null;
}

/**
 * One measure over a month or a year. What is counted (sleep, steps) stands on a zero line as bars; what is a level
 * (weight, a pulse) is a line within its own range, broken where a reading is missing. A finger on it reads a day.
 */
export function HealthChart({
  label,
  average,
  readings,
  counted,
  show,
}: {
  label: string;
  average: number | null;
  readings: Reading[];
  counted: boolean;
  show: (v: number) => string;
}) {
  const p = usePalette();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const n = readings.length;
  const slot = w / n;
  const values = readings.flatMap((r) => r.value ?? []);
  const max = Math.max(...values, 0);
  const min = counted ? 0 : Math.min(...values);
  const range = max - min || 1;
  const y = (v: number) => H - (counted ? 0 : 6) - ((v - min) / range) * (H - TOP - (counted ? 0 : 6));
  const x = (i: number) => (i + 0.5) * slot;

  const pick = (px: number) => {
    const i = Math.max(0, Math.min(n - 1, Math.floor(px / slot)));
    if (i === at) return;
    haptic.select();
    setAt(i);
  };
  const clear = () => setAt(null);
  const pan = usePanGesture({
    // A finger resting on it reads; one that moves straight on turns the page.
    activateAfterLongPress: 180,
    onActivate: (e) => {
      'worklet';
      scheduleOnRN(pick, e.x);
    },
    onUpdate: (e) => {
      'worklet';
      scheduleOnRN(pick, e.x);
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(clear);
    },
  });
  const tap = useTapGesture({
    onDeactivate: (e) => {
      'worklet';
      if (!e.canceled) scheduleOnRN(pick, e.x);
    },
  });
  const gesture = useSimultaneousGestures(pan, tap);

  let line = '';
  let open = false;
  readings.forEach((r, i) => {
    if (r.value == null) open = false;
    else {
      line += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r.value).toFixed(1)}`;
      open = true;
    }
  });
  const chosen = at == null ? null : readings[at];
  const bar = Math.max(2, Math.min(14, slot - 2));
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${average == null ? 'nothing yet' : `${show(average)} on average`}. ${readings
        .filter((r) => r.value != null)
        .map((r) => `${r.name} ${show(r.value!)}`)
        .join(', ')}`}
    >
      <View style={styles.head}>
        <T variant="subhead" tone="ink2" style={styles.flex}>
          {chosen ? chosen.name : label}
        </T>
        <T variant="title3" style={styles.tabular}>
          {chosen ? (chosen.value == null ? 'No reading' : show(chosen.value)) : average == null ? '' : show(average)}
        </T>
      </View>
      <GestureDetector gesture={gesture}>
        <View style={styles.chart} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w ? (
            <Svg width={w} height={H}>
              {counted ? <Line x1={0} x2={w} y1={H - 0.5} y2={H - 0.5} stroke={p.hairline} strokeWidth={1} /> : null}
              {at != null ? (
                <Rect x={at * slot} y={0} width={slot} height={H} rx={3} fill={p.ink} fillOpacity={0.06} />
              ) : null}
              {counted ? (
                readings.map((r, i) => {
                  if (!r.value) return null;
                  const top = y(r.value);
                  const c = Math.min(bar / 2, 3, H - top);
                  return (
                    <Path
                      key={i}
                      d={`M${x(i) - bar / 2} ${H} V${top + c} q0 ${-c} ${c} ${-c} h${bar - 2 * c} q${c} 0 ${c} ${c} V${H} Z`}
                      fill={p.accent}
                      fillOpacity={at == null || at === i ? 1 : 0.4}
                    />
                  );
                })
              ) : (
                <>
                  <Path
                    d={line}
                    stroke={p.accent}
                    strokeWidth={2}
                    fill="none"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {readings.map((r, i) =>
                    r.value != null &&
                    (at === i || (readings[i - 1]?.value == null && readings[i + 1]?.value == null)) ? (
                      <Circle key={i} cx={x(i)} cy={y(r.value)} r={4} fill={p.accent} stroke={p.bg} strokeWidth={2} />
                    ) : null,
                  )}
                </>
              )}
            </Svg>
          ) : null}
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: space.s, marginBottom: space.xs },
  chart: { height: H },
  tabular: { fontVariant: ['tabular-nums'] },
});
