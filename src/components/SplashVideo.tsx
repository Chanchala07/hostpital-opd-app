// Launch animation: the "DB" logo clip (DB_04_Pulse_Weave), once each time the app
// starts, over the app, which loads underneath meanwhile. The system splash before
// it is plain white (android/app/src/main/res, ios LaunchScreen) like the clip's
// first frame, so the two run together.

import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import Video, { ViewType } from 'react-native-video';

const CLIP = require('../assets/vidoes/DB_04_Pulse_Weave.mp4');
/** The clip's background. */
const WHITE = '#FFFFFF';

/** Not loaded by then (slow phone, a file it can't play): skip it, don't hold up the app. */
export const SPLASH_LOAD_TIMEOUT_MS = 3000;
/** Once loaded: the clip's 2.85 s plus a margin, in case its end is never reported. */
export const SPLASH_PLAY_TIMEOUT_MS = 4500;
/** Fade into the app at the end. */
export const SPLASH_FADE_MS = 250;

type Phase = 'loading' | 'playing' | 'done';

export default function SplashVideo({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const opacity = useRef(new Animated.Value(1)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (phase === 'done') {
      Animated.timing(opacity, {
        toValue: 0,
        duration: SPLASH_FADE_MS,
        useNativeDriver: true,
      }).start(() => onDoneRef.current());
      return;
    }
    // Never stuck on the splash: give up if it doesn't load, or its end never comes.
    const timer = setTimeout(
      () => setPhase('done'),
      phase === 'loading' ? SPLASH_LOAD_TIMEOUT_MS : SPLASH_PLAY_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [phase, opacity]);

  return (
    <Animated.View
      testID="splash"
      style={[StyleSheet.absoluteFill, styles.screen, { opacity }]}
      accessible
      accessibilityLabel="Doctors Booking"
    >
      <Video
        testID="splash-video"
        source={CLIP}
        style={StyleSheet.absoluteFill}
        // Whole clip on any screen shape; the edges are white like the clip.
        resizeMode="contain"
        // A TextureView fades with its parent (a SurfaceView would not).
        viewType={ViewType.TEXTURE}
        // White, not the player's black, before the first frame.
        shutterColor={WHITE}
        muted
        repeat={false}
        // Never pause or duck music that is already playing.
        disableFocus
        mixWithOthers="mix"
        onLoad={() => setPhase(p => (p === 'loading' ? 'playing' : p))}
        onEnd={() => setPhase('done')}
        onError={() => setPhase('done')}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: WHITE, zIndex: 100, elevation: 100 },
});
