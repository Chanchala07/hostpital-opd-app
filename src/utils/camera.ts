// One photo from the phone's camera app or its gallery
// (react-native-image-picker). The photo comes back shrunk to a readable
// size, as JPEG base64, ready to upload. No permission is needed: the camera
// app takes the photo, and the system picker hands over only the one chosen.

import {
  launchCamera,
  launchImageLibrary,
  type ImagePickerResponse,
} from 'react-native-image-picker';

export type CameraPhoto = {
  /** Local file, for a preview while it uploads. */
  uri: string;
  /** JPEG, base64. */
  base64: string;
};

/** Long side in pixels: sharp enough to read handwriting, ~0.3 MB. */
export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_QUALITY = 0.7;

export class CameraError extends Error {}

const SHRINK = {
  mediaType: 'photo',
  includeBase64: true,
  maxWidth: PHOTO_MAX_SIDE,
  maxHeight: PHOTO_MAX_SIDE,
  quality: PHOTO_QUALITY,
} as const;

/** An app build without the picker module (it needs a new install). */
const NOT_INSTALLED =
  'The camera is not available in this version of the app. Install the latest version.';

function photoOf(
  result: ImagePickerResponse,
  failed: string,
): CameraPhoto | null {
  if (result.didCancel) {
    return null;
  }
  if (result.errorCode) {
    throw new CameraError(
      result.errorCode === 'camera_unavailable'
        ? 'This phone has no camera available.'
        : result.errorCode === 'permission'
        ? 'Allow camera access for the app in Settings, then try again.'
        : result.errorMessage || failed,
    );
  }
  const asset = result.assets?.[0];
  if (!asset?.base64 || !asset.uri) {
    throw new CameraError(failed);
  }
  return { uri: asset.uri, base64: asset.base64 };
}

/** The photo, or null when the user backs out of the camera. */
export async function takePhoto(): Promise<CameraPhoto | null> {
  let result;
  try {
    result = await launchCamera({
      ...SHRINK,
      saveToPhotos: false,
      cameraType: 'back',
    });
  } catch {
    throw new CameraError(NOT_INSTALLED);
  }
  return photoOf(result, 'Could not take the photo.');
}

/** A photo already on the phone, or null when the user backs out. */
export async function choosePhoto(): Promise<CameraPhoto | null> {
  let result;
  try {
    result = await launchImageLibrary({ ...SHRINK, selectionLimit: 1 });
  } catch {
    throw new CameraError(NOT_INSTALLED);
  }
  return photoOf(result, 'Could not open the photo.');
}
