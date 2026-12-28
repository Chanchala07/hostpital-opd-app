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
/** A profile photo is only ever shown small: ~50–100 KB. */
export const PROFILE_PHOTO_SIDE = 512;

/** How big the photo comes back: the default is for prescriptions. */
export type PhotoSize = { maxSide?: number };

export class CameraError extends Error {}

const shrink = ({ maxSide = PHOTO_MAX_SIDE }: PhotoSize = {}) =>
  ({
    mediaType: 'photo',
    includeBase64: true,
    maxWidth: maxSide,
    maxHeight: maxSide,
    quality: PHOTO_QUALITY,
  } as const);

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
export async function takePhoto(
  size?: PhotoSize,
): Promise<CameraPhoto | null> {
  let result;
  try {
    result = await launchCamera({
      ...shrink(size),
      saveToPhotos: false,
      cameraType: 'back',
    });
  } catch {
    throw new CameraError(NOT_INSTALLED);
  }
  return photoOf(result, 'Could not take the photo.');
}

/** A photo already on the phone, or null when the user backs out. */
export async function choosePhoto(
  size?: PhotoSize,
): Promise<CameraPhoto | null> {
  let result;
  try {
    result = await launchImageLibrary({ ...shrink(size), selectionLimit: 1 });
  } catch {
    throw new CameraError(NOT_INSTALLED);
  }
  return photoOf(result, 'Could not open the photo.');
}
