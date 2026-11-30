import { createContext, useContext } from 'react';

/**
 * The pages that keep the boxed design the app had before boxes were taken out elsewhere: Look
 * back's Week highlights, Commitments, Month highlights, Kevin's Rule, Goal and Hobby ideas (with the
 * item pages), Achievements, and the yearly book (Export and backup). Inside this, a Section is a
 * card again, a Button a rounded box, and the achievement banner a tinted box.
 */
export const Boxed = createContext(false);

export const useBoxed = () => useContext(Boxed);
