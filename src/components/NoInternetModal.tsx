import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WifiOff } from 'lucide-react-native';
import { useOffline } from '../network/connectivity';
import { colors } from '../theme/colors';

/** Android: straight to Wi-Fi / mobile data; elsewhere the app's settings. */
async function openNetworkSettings() {
  try {
    if (Platform.OS === 'android') {
      await Linking.sendIntent('android.settings.WIRELESS_SETTINGS');
    } else {
      await Linking.openSettings();
    }
  } catch {
    await Linking.openSettings().catch(() => undefined);
  }
}

/**
 * Covers the app while the phone has no internet, on every screen (also
 * before sign-in). It closes by itself once the connection is back.
 */
export default function NoInternetModal() {
  const { offline, checkNow } = useOffline();
  const [checking, setChecking] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);

  useEffect(() => {
    if (!offline) {
      setStillOffline(false);
    }
  }, [offline]);

  const tryAgain = async () => {
    if (checking) {
      return;
    }
    setChecking(true);
    setStillOffline(false);
    const online = await checkNow();
    setChecking(false);
    setStillOffline(!online);
  };

  return (
    <Modal
      visible={offline}
      transparent
      animationType="fade"
      statusBarTranslucent
      // Android back button: it can't be closed while offline, so check again.
      onRequestClose={tryAgain}
    >
      <View style={styles.backdrop}>
        <View
          testID="no-internet"
          style={styles.card}
          accessibilityViewIsModal
          accessibilityLiveRegion="assertive"
        >
          <View style={styles.icon}>
            <WifiOff size={30} color={colors.danger} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            No internet connection
          </Text>
          <Text style={styles.body}>
            Check your Wi-Fi or mobile data. This closes by itself as soon as
            you're back online.
          </Text>
          {stillOffline ? (
            <Text testID="still-offline" style={styles.note}>
              Still offline. Please check your connection and try again.
            </Text>
          ) : null}

          <Pressable
            testID="no-internet-retry"
            onPress={tryAgain}
            disabled={checking}
            style={({ pressed }) => [
              styles.primaryButton,
              (pressed || checking) && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ busy: checking }}
          >
            {checking ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.primaryText}>Try again</Text>
            )}
          </Pressable>
          <Pressable
            testID="no-internet-settings"
            onPress={openNetworkSettings}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryText}>Open settings</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 20,
    alignItems: 'center',
  },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.navy,
    textAlign: 'center',
  },
  body: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    textAlign: 'center',
  },
  note: {
    marginTop: 12,
    fontSize: 13,
    color: colors.error,
    textAlign: 'center',
  },
  primaryButton: {
    alignSelf: 'stretch',
    marginTop: 22,
    height: 50,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontSize: 16, fontWeight: '700', color: colors.white },
  secondaryButton: {
    alignSelf: 'stretch',
    marginTop: 10,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  pressed: { opacity: 0.8 },
});
