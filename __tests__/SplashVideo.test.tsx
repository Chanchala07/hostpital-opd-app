import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import SplashVideo, {
  SPLASH_FADE_MS,
  SPLASH_LOAD_TIMEOUT_MS,
  SPLASH_PLAY_TIMEOUT_MS,
} from '../src/components/SplashVideo';
import { mount, unmountAll } from '../test-utils/render';

beforeEach(() => {
  // Fake setTimeout (the give-up timers and the fade), keep what act() needs.
  jest.useFakeTimers({
    doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'],
  });
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
});

const act = (fn: () => void) =>
  ReactTestRenderer.act(async () => {
    fn();
  });

async function renderSplash() {
  const onDone = jest.fn();
  const s = await mount(<SplashVideo onDone={onDone} />);
  const video = () => s.byId('splash-video');
  const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
  return { ...s, onDone, video, wait };
}

test('plays the logo clip on white, muted, without taking the audio from other apps', async () => {
  const { video, exists } = await renderSplash();
  expect(exists('splash')).toBe(true);
  expect(video().props).toMatchObject({
    resizeMode: 'contain',
    muted: true,
    repeat: false,
    disableFocus: true,
    mixWithOthers: 'mix',
    shutterColor: '#FFFFFF',
  });
  expect(video().props.source).toBeTruthy();
});

test('fades into the app when the clip ends, once', async () => {
  const { video, onDone, wait } = await renderSplash();
  await act(() => video().props.onLoad({}));
  await wait(2000);
  expect(onDone).not.toHaveBeenCalled(); // still playing

  await act(() => video().props.onEnd());
  await act(() => video().props.onEnd());
  await wait(SPLASH_FADE_MS);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('a clip that cannot play is skipped at once', async () => {
  const { video, onDone, wait } = await renderSplash();
  await act(() => video().props.onError({ error: {} }));
  await wait(SPLASH_FADE_MS);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('never stuck: gives up when the clip does not load', async () => {
  const { onDone, wait } = await renderSplash();
  await wait(SPLASH_LOAD_TIMEOUT_MS - 1);
  expect(onDone).not.toHaveBeenCalled();
  await wait(1); // gives up: the fade starts
  await wait(SPLASH_FADE_MS);
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('never stuck: gives up when the end is never reported', async () => {
  const { video, onDone, wait } = await renderSplash();
  await wait(SPLASH_LOAD_TIMEOUT_MS - 500);
  await act(() => video().props.onLoad({})); // loaded late: the full clip still gets its time
  await wait(SPLASH_PLAY_TIMEOUT_MS - 1);
  expect(onDone).not.toHaveBeenCalled();
  await wait(1); // gives up: the fade starts
  await wait(SPLASH_FADE_MS);
  expect(onDone).toHaveBeenCalledTimes(1);
});
