/**
 * @format
 */

import React from 'react';
import { AccessibilityInfo, Animated, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SearchBox } from '../src/components/ListControls';
import { mount, unmountAll } from '../test-utils/render';

const WORDS = ['doctor', 'clinic', 'area'];

/** Fake timers, but promises and the mount helper's setImmediate stay real. */
const fakeTimers = () =>
  jest.useFakeTimers({
    doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'],
  });

/** Animated.timing, recorded and finished at once. */
let rolls: number[];

beforeEach(() => {
  rolls = [];
  jest.spyOn(Animated, 'timing').mockImplementation((_value, config) => {
    rolls.push(config.toValue as number);
    return {
      start: (done?: (result: { finished: boolean }) => void) =>
        done?.({ finished: true }),
      stop: () => {},
      reset: () => {},
    };
  });
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const renderBox = (value = '') =>
  mount(
    <SearchBox
      testID="search"
      value={value}
      onChangeText={jest.fn()}
      placeholder="Search doctor, clinic or area"
      rollingWords={WORDS}
    />,
  );

test('"Search for" stays; the words roll up in turn and round again', async () => {
  fakeTimers();
  const s = await renderBox();
  // The first word is repeated at the end, for a seamless loop.
  expect(s.textIn('rolling-placeholder')).toBe(
    'Search for \ndoctor\nclinic\narea\ndoctor',
  );
  // Screen readers get the plain words; the box has no placeholder of its own.
  expect(s.renderer.root.findByType(TextInput).props.accessibilityLabel).toBe(
    'Search doctor, clinic or area',
  );
  expect(s.renderer.root.findByType(TextInput).props.placeholder).toBe('');
  expect(s.byId('rolling-placeholder').props.pointerEvents).toBe('none');

  expect(rolls).toEqual([]); // nothing moves at first
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(2200 * 4);
  });
  // doctor → clinic → area → doctor (back to the start), then clinic again.
  expect(rolls).toEqual([-20, -40, -60, -20]);
});

test('typing hides it; the timer stops when the box goes away', async () => {
  fakeTimers();
  const s = await renderBox('sarah');
  expect(s.exists('rolling-placeholder')).toBe(false);

  await renderBox(); // a second box, then gone
  await unmountAll();
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(2200 * 3);
  });
  expect(rolls).toEqual([]);
});

test('"reduce motion" on: the plain placeholder, standing still', async () => {
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  fakeTimers();
  const s = await renderBox();
  expect(s.textIn('rolling-placeholder')).toBe('Search doctor, clinic or area');
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(2200 * 3);
  });
  expect(rolls).toEqual([]);
});

test('without rolling words: the usual placeholder', async () => {
  const s = await mount(
    <SearchBox
      testID="search"
      value=""
      onChangeText={jest.fn()}
      placeholder="Search patients"
    />,
  );
  expect(s.renderer.root.findByType(TextInput).props.placeholder).toBe(
    'Search patients',
  );
  expect(s.exists('rolling-placeholder')).toBe(false);
});
