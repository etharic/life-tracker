/** The shapes and sums behind the rare moments, and taking back a deletion. */
import { jarOf, ticketBody, ticketStub, tornPage, turnBy } from '../src/features/moments/paper';
import { endOffer, offerUndo, takeBack, UNDO_MS, useUndo } from '../src/state/undo';
import { landing, rubber } from '../src/ui/gesture-math';

test('a jar fills towards the next mark and starts another after the last', () => {
  const marks = [100, 250, 500, 1000];
  expect(jarOf(0, marks)).toEqual({ from: 0, to: 100, full: 0 });
  expect(jarOf(100, marks).to).toBe(250);
  expect(jarOf(999.5, marks).to).toBe(1000);
  expect(jarOf(1000, marks)).toEqual({ from: 1000, to: 2000, full: 0.5 });
  expect(jarOf(5400, marks).to).toBe(6000);
});

test('the dial follows the finger across the seam', () => {
  expect(turnBy(175, -175)).toBe(10);
  expect(turnBy(-175, 175)).toBe(-10);
  expect(turnBy(10, 40)).toBe(30);
});

test('paper outlines are whole shapes with no broken numbers', () => {
  for (const d of [
    ticketBody(280, 68, 7, false),
    ticketBody(280, 68, 7, true),
    ticketStub(58, 68, 7),
    tornPage(300, 380),
  ]) {
    expect(d).toMatch(/^M.*Z$/);
    expect(d).not.toMatch(/NaN|undefined|Infinity/);
  }
});

test('a pull past the end gives less and less, and a flick carries on', () => {
  expect(landing(0.2, 5)).toBeGreaterThan(landing(0.2, 0));
  expect(Math.abs(rubber(200, 400))).toBeLessThan(200);
});

describe('undo', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    endOffer();
    jest.useRealTimers();
  });
  test('takes back, and then what waited for it never happens', () => {
    const undo = jest.fn();
    const done = jest.fn();
    offerUndo('x', undo, done);
    takeBack();
    jest.advanceTimersByTime(UNDO_MS * 2);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
  });
  test('stands after its time, or when a newer one comes', () => {
    const first = jest.fn();
    const second = jest.fn();
    offerUndo('a', jest.fn(), first);
    offerUndo('b', jest.fn(), second);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    jest.advanceTimersByTime(UNDO_MS + 1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(useUndo.getState().offer).toBeNull();
  });
});
