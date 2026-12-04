// The Doctors Booking mark: a booking calendar with a medical cross, on the
// app's blue. Vector, so it stays sharp at any size.

import React, { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme/colors';

/** Logo blues: the app's primary, into a deeper shade. */
const LOGO_BLUE = colors.primary;
const LOGO_BLUE_DEEP = colors.primaryDeep;
/** The calendar's header band: a light tint of the primary. */
const CALENDAR_BAND = '#D2DCF3';

export default function BrandLogo({
  size = 64,
  testID,
}: {
  size?: number;
  testID?: string;
}) {
  // A unique gradient id per logo (SVG ids are global on some platforms).
  const gradient = `logo${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg
      testID={testID}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      accessible={false}
    >
      <Defs>
        <LinearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={LOGO_BLUE} />
          <Stop offset="1" stopColor={LOGO_BLUE_DEEP} />
        </LinearGradient>
      </Defs>
      {/* Tile */}
      <Rect
        x="0"
        y="0"
        width="64"
        height="64"
        rx="16"
        fill={`url(#${gradient})`}
      />
      {/* Calendar page: light-blue header, white body (bottom corners round) */}
      <Rect x="12" y="16" width="40" height="38" rx="8" fill={CALENDAR_BAND} />
      <Path
        d="M12 25 H52 V46 A8 8 0 0 1 44 54 H20 A8 8 0 0 1 12 46 Z"
        fill="#FFFFFF"
      />
      {/* Calendar rings, over the top edge */}
      <Rect x="21" y="10" width="5" height="11" rx="2.5" fill="#FFFFFF" />
      <Rect x="38" y="10" width="5" height="11" rx="2.5" fill="#FFFFFF" />
      {/* Medical cross */}
      <Rect x="28.5" y="29" width="7" height="20" rx="2" fill={LOGO_BLUE} />
      <Rect x="22" y="35.5" width="20" height="7" rx="2" fill={LOGO_BLUE} />
    </Svg>
  );
}
