import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { staffPhotoUri } from '../api/staffPhotos';
import { colors } from '../theme/colors';
import { initialsOf } from '../utils/format';

type Props = {
  name: string;
  size?: number;
  background?: string;
  color?: string;
  /**
   * A doctor's or assistant's profile photo (`photoPath` from the API). The
   * initials show without one, or when it can't be loaded.
   */
  photo?: string | null;
};

/** Round avatar: the person's photo, or their initials. */
export default function Avatar({
  name,
  size = 44,
  background = colors.headerBg,
  color = colors.primary,
  photo,
}: Props) {
  // The photo that failed to load (a new photo gets a new path: tried again).
  const [failed, setFailed] = useState<string | null>(null);
  const circle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: background,
  };

  if (photo && failed !== photo) {
    return (
      <Image
        testID="avatar-photo"
        source={{ uri: staffPhotoUri(photo) }}
        style={circle}
        resizeMode="cover"
        accessibilityLabel={name}
        onError={() => setFailed(photo)}
      />
    );
  }
  return (
    <View style={[styles.circle, circle]}>
      <Text style={[styles.text, { color, fontSize: size * 0.34 }]}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { fontWeight: '700' },
});
