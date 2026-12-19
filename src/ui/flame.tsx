import { useId } from 'react';
import { useColorScheme } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { palette } from './theme';

/** One tongue of fire with a lick at its side, and a golden heart inside it (after Duolingo). */
const OUTER =
  'M12.6 1.2C13.6 5.6 18.4 8.6 20.3 13.6C22.6 19.6 19.6 27.4 12.4 28.9C5.3 28.6 2.1 22.6 3.3 17.4C4 14.3 6 12.4 6.8 9.6C8.6 11 9.4 12.9 9.6 14.4C11.6 11.4 13.2 7.1 12.6 1.2Z';
const INNER =
  'M12.4 14.2C13.3 17.2 16.4 18.9 16.4 22.6C16.4 25.6 14.6 27.6 12.2 27.6C9.6 27.6 7.9 25.7 8 23.2C8.1 21.3 9.2 20.2 9.7 18.6C10.5 19.4 10.9 20.3 11 21.2C12 19.4 12.6 17 12.4 14.2Z';

const LIT = {
  light: { top: '#E9822E', bottom: '#B4461A', heartTop: '#FFD37A', heartBottom: '#F6A93B' },
  dark: { top: '#FFB24F', bottom: '#F06A23', heartTop: '#FFE7A3', heartBottom: '#FFC75A' },
};

/** The streak's flame. Grey when there is no run. Height is `size`; the width follows. */
export function Flame({ size, lit = true }: { size: number; lit?: boolean }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const p = palette[scheme];
  const c = lit ? LIT[scheme] : { top: p.ink3, bottom: p.ink3, heartTop: p.track, heartBottom: p.track };
  const id = useId().replace(/:/g, '');
  return (
    <Svg width={(size * 24) / 30} height={size} viewBox="0 0 24 30">
      <Defs>
        <LinearGradient id={`o${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.top} />
          <Stop offset="1" stopColor={c.bottom} />
        </LinearGradient>
        <LinearGradient id={`i${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.heartTop} />
          <Stop offset="1" stopColor={c.heartBottom} />
        </LinearGradient>
      </Defs>
      <Path d={OUTER} fill={`url(#o${id})`} />
      <Path d={INNER} fill={`url(#i${id})`} />
    </Svg>
  );
}
