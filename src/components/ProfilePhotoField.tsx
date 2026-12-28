import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Camera } from 'lucide-react-native';
import { colors } from '../theme/colors';
import {
  PROFILE_PHOTO_SIDE,
  choosePhoto,
  takePhoto,
  type CameraPhoto,
} from '../utils/camera';
import { formStyles } from './FormControls';

type Props = {
  /** What the circle shows: a photo just picked, or the saved one. */
  uri: string | null;
  onPick: (photo: CameraPhoto) => void;
  /** Shown only when there is a photo. */
  onRemove?: () => void;
  hint?: string;
  busy?: boolean;
  testID?: string;
};

const SIZE = { maxSide: PROFILE_PHOTO_SIDE };

/** A round profile photo with "Add photo" (camera or gallery) and "Remove". */
export default function ProfilePhotoField({
  uri,
  onPick,
  onRemove,
  hint,
  busy = false,
  testID = 'profile-photo',
}: Props) {
  const pick = async (source: 'camera' | 'gallery') => {
    let photo: CameraPhoto | null;
    try {
      photo =
        source === 'camera' ? await takePhoto(SIZE) : await choosePhoto(SIZE);
    } catch (e) {
      Alert.alert(
        source === 'camera' ? 'Camera' : 'Photos',
        e instanceof Error ? e.message : 'Could not get the photo.',
      );
      return;
    }
    if (photo) {
      onPick(photo);
    }
  };

  // Android shows at most three buttons, so "Remove" is its own button.
  const ask = () =>
    Alert.alert('Profile photo', undefined, [
      { text: 'Take photo', onPress: () => pick('camera') },
      { text: 'Choose from gallery', onPress: () => pick('gallery') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <View style={styles.row}>
      <Pressable
        testID={`${testID}-preview`}
        onPress={ask}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={uri ? 'Change photo' : 'Add photo'}
        style={styles.circle}
      >
        {uri ? (
          <Image
            testID={`${testID}-image`}
            source={{ uri }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : (
          <Camera size={24} color={colors.primary} />
        )}
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.white} />
          </View>
        ) : null}
      </Pressable>
      <View style={styles.side}>
        <Text style={styles.label}>Profile photo</Text>
        {hint ? <Text style={formStyles.hint}>{hint}</Text> : null}
        <View style={styles.actions}>
          <Pressable
            testID={`${testID}-add`}
            onPress={ask}
            disabled={busy}
            hitSlop={6}
            accessibilityRole="button"
          >
            <Text style={styles.action}>
              {uri ? 'Change photo' : 'Add photo'}
            </Text>
          </Pressable>
          {uri && onRemove ? (
            <Pressable
              testID={`${testID}-remove`}
              onPress={onRemove}
              disabled={busy}
              hitSlop={6}
              accessibilityRole="button"
            >
              <Text style={[styles.action, styles.remove]}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const CIRCLE = 68;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: CIRCLE, height: CIRCLE },
  busy: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  side: { flex: 1, gap: 2 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  actions: { flexDirection: 'row', gap: 18, marginTop: 6 },
  action: { fontSize: 14, fontWeight: '700', color: colors.primary },
  remove: { color: colors.error },
});
