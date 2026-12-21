/**
 * @format
 */

import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import {
  CameraError,
  choosePhoto,
  PHOTO_MAX_SIDE,
  PHOTO_QUALITY,
  takePhoto,
} from '../src/utils/camera';

const camera = launchCamera as jest.Mock;
const gallery = launchImageLibrary as jest.Mock;

beforeEach(() => {
  camera.mockReset();
  gallery.mockReset();
});

test('opens the back camera for one photo, shrunk, as base64', async () => {
  camera.mockResolvedValue({
    assets: [{ uri: 'file:///photo.jpg', base64: 'AAAA' }],
  });
  await expect(takePhoto()).resolves.toEqual({
    uri: 'file:///photo.jpg',
    base64: 'AAAA',
  });
  expect(camera).toHaveBeenCalledWith({
    mediaType: 'photo',
    includeBase64: true,
    maxWidth: PHOTO_MAX_SIDE,
    maxHeight: PHOTO_MAX_SIDE,
    quality: PHOTO_QUALITY,
    saveToPhotos: false,
    cameraType: 'back',
  });
});

test('backing out of the camera is not an error', async () => {
  camera.mockResolvedValue({ didCancel: true });
  await expect(takePhoto()).resolves.toBeNull();
});

test.each([
  [{ errorCode: 'camera_unavailable' }, 'This phone has no camera available.'],
  [
    { errorCode: 'permission' },
    'Allow camera access for the app in Settings, then try again.',
  ],
  [{ errorCode: 'others', errorMessage: 'Disk full' }, 'Disk full'],
  [{ errorCode: 'others' }, 'Could not take the photo.'],
  [{ assets: [{ uri: 'file:///photo.jpg' }] }, 'Could not take the photo.'],
])('camera trouble says what happened %#', async (result, message) => {
  camera.mockResolvedValue(result);
  const error = await takePhoto().catch(e => e);
  expect(error).toBeInstanceOf(CameraError);
  expect(error.message).toBe(message);
});

test('an app build without the camera module says to update', async () => {
  camera.mockRejectedValue(
    new TypeError("Cannot read property 'launchCamera' of null"),
  );
  await expect(takePhoto()).rejects.toThrow(
    'The camera is not available in this version of the app. Install the latest version.',
  );
});

describe('choosing a photo from the gallery', () => {
  test('one photo, shrunk the same way, as base64', async () => {
    gallery.mockResolvedValue({
      assets: [{ uri: 'file:///saved.jpg', base64: 'BBBB' }],
    });
    await expect(choosePhoto()).resolves.toEqual({
      uri: 'file:///saved.jpg',
      base64: 'BBBB',
    });
    expect(gallery).toHaveBeenCalledWith({
      mediaType: 'photo',
      includeBase64: true,
      maxWidth: PHOTO_MAX_SIDE,
      maxHeight: PHOTO_MAX_SIDE,
      quality: PHOTO_QUALITY,
      selectionLimit: 1,
    });
    expect(camera).not.toHaveBeenCalled();
  });

  test('backing out is not an error; trouble says what happened', async () => {
    gallery.mockResolvedValue({ didCancel: true });
    await expect(choosePhoto()).resolves.toBeNull();
    gallery.mockResolvedValue({ assets: [{ uri: 'file:///saved.jpg' }] });
    await expect(choosePhoto()).rejects.toThrow('Could not open the photo.');
    gallery.mockRejectedValue(new TypeError('no native module'));
    await expect(choosePhoto()).rejects.toThrow(
      'The camera is not available in this version of the app. Install the latest version.',
    );
  });
});
