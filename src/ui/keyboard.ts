import { useEffect } from 'react';
import { Dimensions, Keyboard, TextInput, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import type { RefObject } from 'react';

/** The curve iOS moves its keyboard on, as a spring, so the buttons ride along with it. */
const WITH_KEYBOARD = { mass: 3, stiffness: 1000, damping: 500, overshootClamping: true } as const;

/**
 * Room under a page's button bar while the keyboard is up, so the buttons stay in sight above it.
 * Every page with a button bar reaches the bottom of the screen, so the keyboard's height is the
 * room it needs. (React Native's KeyboardAvoidingView measures the page's own frame, which is
 * wrong inside a sheet; a keyboard library would add a second watcher inside Clearline.)
 */
export function useKeyboardRoom(resting: number) {
  const room = useSharedValue(resting);
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      const over = Dimensions.get('screen').height - e.endCoordinates.screenY;
      room.set(withSpring(Math.max(resting, over), WITH_KEYBOARD));
    });
    return () => sub.remove();
  }, [resting, room]);
  return useAnimatedStyle(() => ({ height: room.get() }));
}

const MARGIN = 16;

/** Brings a view of the page into sight, moving the page only as far as needed. */
export function reveal(scroll: ScrollViewInstance | null, view: Pick<ViewInstance, 'measureInWindow'> | null): void {
  const inner = scroll?.getInnerViewNode?.() ? scroll.getInnerViewRef() : null;
  if (!scroll || !inner || !view) return;
  scroll.getNativeScrollRef()?.measureInWindow((_x, top, _w, height) =>
    inner.measureInWindow((_ix, innerTop) =>
      view.measureInWindow((_vx, viewTop, _vw, viewHeight) => {
        const at = top - innerTop;
        const below = viewTop + viewHeight + MARGIN - (top + height);
        const above = viewTop - MARGIN - top;
        // Something taller than the page shows its top.
        const move = below > 0 ? Math.min(below, above) : above < 0 ? above : 0;
        if (Math.abs(move) > 1) scroll.scrollTo({ y: at + move, animated: true });
      }),
    ),
  );
}

/** Once the keyboard is up and the page is shorter, the field being written in is still in sight. */
export function useFieldInSight(on: boolean, scroll: RefObject<ScrollViewInstance | null>) {
  useEffect(() => {
    if (!on) return;
    const sub = Keyboard.addListener('keyboardDidShow', () =>
      reveal(scroll.current, TextInput.State.currentlyFocusedInput() as unknown as ViewInstance | null),
    );
    return () => sub.remove();
  }, [on, scroll]);
}
