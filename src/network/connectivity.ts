// Is the phone online? From the OS (NetInfo): no network at all, or a
// network that can't reach the internet (e.g. Wi-Fi without data).

import { useCallback, useEffect, useState } from 'react';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

/**
 * Offline for this long before we say so: switching Wi-Fi → mobile data
 * briefly drops the connection, and that shouldn't flash a modal.
 */
export const OFFLINE_GRACE_MS = 2000;

/** No network, or no internet on it. Unknown (`null`, still checking) counts as online. */
export const isOffline = (
  s: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>,
) => s.isConnected === false || s.isInternetReachable === false;

/**
 * `offline` turns true after OFFLINE_GRACE_MS without internet and false as
 * soon as it's back. `checkNow` asks the OS again and says whether we're online.
 */
export function useOffline() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = NetInfo.addEventListener(state => {
      if (isOffline(state)) {
        timer ??= setTimeout(() => {
          timer = undefined;
          setOffline(true);
        }, OFFLINE_GRACE_MS);
      } else {
        clearTimeout(timer);
        timer = undefined;
        setOffline(false);
      }
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  const checkNow = useCallback(async () => {
    try {
      const online = !isOffline(await NetInfo.refresh());
      if (online) {
        setOffline(false);
      }
      return online;
    } catch {
      return false;
    }
  }, []);

  return { offline, checkNow };
}
