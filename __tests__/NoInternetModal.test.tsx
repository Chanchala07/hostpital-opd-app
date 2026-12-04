/**
 * @format
 */

import React from 'react';
import { Linking, Platform } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import NetInfo from '@react-native-community/netinfo';
import NoInternetModal from '../src/components/NoInternetModal';
import { OFFLINE_GRACE_MS, isOffline } from '../src/network/connectivity';
import { mount, unmountAll } from '../test-utils/render';

const addEventListener = NetInfo.addEventListener as jest.Mock;
const refresh = NetInfo.refresh as jest.Mock;

const OFFLINE = {
  type: 'none',
  isConnected: false,
  isInternetReachable: false,
};
const NO_DATA = { type: 'wifi', isConnected: true, isInternetReachable: false };
const ONLINE = { type: 'wifi', isConnected: true, isInternetReachable: true };

let emit: (state: object) => void;
let unsubscribe: jest.Mock;

beforeEach(() => {
  // Fake setTimeout (the grace period), keep what React's act() needs.
  jest.useFakeTimers({
    doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'],
  });
  unsubscribe = jest.fn();
  addEventListener.mockReset().mockImplementation(listener => {
    emit = state => listener(state);
    return unsubscribe;
  });
  refresh.mockReset().mockResolvedValue(ONLINE);
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const act = (fn: () => void) =>
  ReactTestRenderer.act(async () => {
    fn();
  });

async function renderModal() {
  const s = await mount(<NoInternetModal />);
  const goOffline = async (state: object = OFFLINE) => {
    await act(() => emit(state));
    await act(() => jest.advanceTimersByTime(OFFLINE_GRACE_MS));
  };
  return { ...s, goOffline };
}

test.each([
  [{ isConnected: false, isInternetReachable: false }, true],
  [{ isConnected: true, isInternetReachable: false }, true], // Wi-Fi, no data
  [{ isConnected: true, isInternetReachable: true }, false],
  [{ isConnected: true, isInternetReachable: null }, false], // still checking
  [{ isConnected: null, isInternetReachable: null }, false],
])('isOffline(%o) = %s', (state, offline) => {
  expect(isOffline(state)).toBe(offline);
});

test('nothing shows while online', async () => {
  const s = await renderModal();
  expect(addEventListener).toHaveBeenCalledTimes(1);
  await act(() => emit(ONLINE));
  expect(s.exists('no-internet')).toBe(false);
});

test('a short drop (switching networks) does not show it', async () => {
  const s = await renderModal();
  await act(() => emit(OFFLINE));
  await act(() => jest.advanceTimersByTime(OFFLINE_GRACE_MS - 500));
  await act(() => emit(ONLINE));
  await act(() => jest.advanceTimersByTime(OFFLINE_GRACE_MS));
  expect(s.exists('no-internet')).toBe(false);
});

test('offline: the modal covers the app, and closes by itself when back', async () => {
  const s = await renderModal();
  await s.goOffline();
  const text = s.textIn('no-internet');
  expect(text).toContain('No internet connection');
  expect(text).toContain('Check your Wi-Fi or mobile data.');
  expect(text).toContain('Try again');
  expect(text).toContain('Open settings');

  await act(() => emit(ONLINE));
  expect(s.exists('no-internet')).toBe(false);
});

test('Wi-Fi without internet counts as offline', async () => {
  const s = await renderModal();
  await s.goOffline(NO_DATA);
  expect(s.exists('no-internet')).toBe(true);
});

test('"Try again": still offline says so; online closes it', async () => {
  const s = await renderModal();
  await s.goOffline();

  refresh.mockResolvedValueOnce(OFFLINE);
  await s.press('no-internet-retry');
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(s.textIn('still-offline')).toContain('Still offline');
  expect(s.exists('no-internet')).toBe(true);

  refresh.mockResolvedValueOnce(ONLINE);
  await s.press('no-internet-retry');
  expect(s.exists('no-internet')).toBe(false);
});

test('"Open settings" goes to the network settings on Android', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const sendIntent = jest
    .spyOn(Linking, 'sendIntent')
    .mockResolvedValue(undefined);
  const s = await renderModal();
  await s.goOffline();
  await s.press('no-internet-settings');
  expect(sendIntent).toHaveBeenCalledWith('android.settings.WIRELESS_SETTINGS');
});

test('"Open settings" opens the app settings on iOS', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const openSettings = jest
    .spyOn(Linking, 'openSettings')
    .mockResolvedValue(undefined);
  const s = await renderModal();
  await s.goOffline();
  await s.press('no-internet-settings');
  expect(openSettings).toHaveBeenCalled();
});

test('stops listening when the app closes', async () => {
  await renderModal();
  await unmountAll();
  expect(unsubscribe).toHaveBeenCalled();
});
