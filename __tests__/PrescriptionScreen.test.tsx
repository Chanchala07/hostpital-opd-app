/**
 * @format
 */

import React from 'react';
import { Alert, Image, Share, type AlertButton } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import ReactTestRenderer from 'react-test-renderer';
import * as api from '../src/api/myPrescriptions';
import * as photosApi from '../src/api/myVisitPhotos';
import type { MyVisitPhoto } from '../src/api/myVisitPhotos';
import PrescriptionScreen from '../src/screens/patient/PrescriptionScreen';
import { NOW } from '../test-utils/fixtures';
import { myRxDetail, PARACETAMOL } from '../test-utils/prescriptions';
import { flush, mount, pinDate, unmountAll } from '../test-utils/render';

jest.mock('../src/api/myPrescriptions', () => ({
  ...jest.requireActual('../src/api/myPrescriptions'),
  getMyPrescription: jest.fn(),
}));

jest.mock('../src/api/myVisitPhotos', () => ({
  listMyVisitPhotos: jest.fn(),
  uploadMyVisitPhoto: jest.fn(),
  deleteMyVisitPhoto: jest.fn(),
}));

const getOne = api.getMyPrescription as jest.Mock;
const listPhotos = photosApi.listMyVisitPhotos as jest.Mock;
const uploadPhoto = photosApi.uploadMyVisitPhoto as jest.Mock;
const deletePhoto = photosApi.deleteMyVisitPhoto as jest.Mock;
const camera = launchCamera as jest.Mock;
const gallery = launchImageLibrary as jest.Mock;

beforeEach(() => {
  pinDate(NOW);
  getOne.mockReset().mockResolvedValue(myRxDetail());
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function renderRx() {
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  const s = await mount(
    <PrescriptionScreen
      navigation={navigation as never}
      route={
        {
          key: 'Prescription',
          name: 'Prescription',
          params: { prescriptionId: 31 },
        } as never
      }
    />,
  );
  return { ...s, navigation };
}

test('shows the visit, every medicine with its doses, advice and follow-up', async () => {
  const s = await renderRx();
  expect(getOne).toHaveBeenCalledWith(31);
  expect(s.allText()).toContain('16 Nov 2026 · RX-3502');

  const visit = s.textIn('rx-visit');
  expect(visit).toContain('Dr. Sarah Johnson');
  expect(visit).toContain('General Medicine · MBBS, MD (Medicine)');
  expect(visit).toContain('Sunrise Clinic, Kothrud · Token A-12');
  expect(visit).toMatch(/Diagnosis\nViral fever\nTemp\n100\.8°F\nBP\n118\/78/);
  expect(visit).toContain('Fever, body ache · 2 days');
  expect(visit).toContain('Amit Verma · PT-20111');

  expect(s.allText()).toContain('Medicines (3)');
  expect(s.textIn('course-status')).toBe('Ongoing · till Fri, 20 Nov');
  expect(s.textIn('medicine-0')).toBe(
    'Paracetamol 650 mg\nTablet\n5 days\nAfter food\nMorning\n1\nAfternoon\n—\nNight\n1',
  );
  expect(s.textIn('medicine-1')).toBe(
    'Cetirizine 10 mg\nTablet · May cause drowsiness\n3 days\nBedtime\nMorning\n—\nAfternoon\n—\nNight\n1',
  );
  expect(s.textIn('medicine-2')).toMatch(/Morning\n½\nAfternoon\n—\nNight\n½/);

  expect(s.textIn('rx-advice')).toMatch(
    /Fluids, rest 3 days\nTests advised\n•\nCBC/,
  );
  expect(s.textIn('follow-up')).toContain(
    'Book your visit with Dr. Sarah Johnson',
  );
  await s.press('book-follow-up');
  expect(s.navigation.navigate).toHaveBeenCalledWith('BookAppointment');

  // The old sample-only parts are gone.
  expect(s.allText()).not.toContain('Reminders');
  expect(s.allText()).not.toContain("Today's doses");
});

test('an old prescription: course ended, follow-up passed, nothing extra', async () => {
  getOne.mockResolvedValue(
    myRxDetail({
      date: '2026-08-12',
      followUpDate: '2026-08-20',
      advice: null,
      testsAdvised: [],
      vitals: null,
      token: null,
      medicines: [{ ...PARACETAMOL, durationDays: 14 }],
    }),
  );
  const s = await renderRx();
  expect(s.textIn('course-status')).toMatch(/^Course ended \w{3}, 25 Aug$/);
  expect(s.textIn('rx-visit')).toMatch(/Temp\n—\nBP\n—/);
  expect(s.textIn('rx-visit')).not.toContain('Token');
  expect(s.exists('follow-up')).toBe(false);
  expect(s.exists('rx-advice')).toBe(false);
});

test('no medicines at that visit', async () => {
  getOne.mockResolvedValue(myRxDetail({ medicines: [] }));
  const s = await renderRx();
  expect(s.allText()).toContain('Medicines (0)');
  expect(s.allText()).toContain('No medicines were prescribed at this visit.');
  expect(s.exists('course-status')).toBe(false);
});

test('share sends the prescription as text; back goes back', async () => {
  const shareSpy = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  const s = await renderRx();
  await s.press('share');
  const { message } = shareSpy.mock.calls[0][0] as { message: string };
  expect(message).toContain('Prescription RX-3502 · 16 Nov 2026');
  expect(message).toContain('Dr. Sarah Johnson (General Medicine)');
  expect(message).toContain('• Paracetamol 650 mg: 1-0-1, 5 days, after food');
  expect(message).toContain(
    '• Cetirizine 10 mg: 0-0-1, 3 days, bedtime, May cause drowsiness',
  );
  expect(message).toContain('Tests: CBC');
  expect(message).toContain('Follow-up: Sat, 21 Nov');

  await s.press('back');
  expect(s.navigation.goBack).toHaveBeenCalled();
});

test('load failure offers "Try again"', async () => {
  const { ApiError } = jest.requireActual('../src/api/client');
  getOne.mockRejectedValueOnce(
    new ApiError('Prescription not found', 404, 'NOT_FOUND'),
  );
  const s = await renderRx();
  expect(s.textIn('load-error')).toContain('Prescription not found');
  await s.press('load-error-retry');
  expect(s.exists('rx-visit')).toBe(true);
});

describe('photos of the paper prescription', () => {
  const photo = (
    id: number,
    over: Partial<MyVisitPhoto> = {},
  ): MyVisitPhoto => ({
    id,
    mimeType: 'image/jpeg',
    sizeBytes: 300000,
    uploadedAt: '2026-11-16T05:12:00.000Z',
    mine: false,
    uploadedBy: { fullName: 'Dr. Sarah Johnson' },
    path: `/me/visits/88/photos/${id}`,
    ...over,
  });
  const mineOne = (id: number) => photo(id, { mine: true, uploadedBy: null });
  const listOf = (photos: MyVisitPhoto[], maxPhotos = 3) => ({
    maxPhotos,
    canAdd: photos.length < maxPhotos,
    photos,
  });
  const withPhotos = (photos: MyVisitPhoto[]) => {
    getOne.mockResolvedValue(myRxDetail({ visitId: 88, photos }));
    listPhotos.mockResolvedValue(listOf(photos));
  };
  let alertSpy: jest.SpyInstance;
  /** Taps a button of the last alert. */
  const tapInAlert = async (text: string) => {
    const buttons = alertSpy.mock.calls.at(-1)![2] as AlertButton[];
    await ReactTestRenderer.act(async () => {
      buttons.find(b => b.text === text)!.onPress!();
    });
    await flush();
  };

  beforeEach(() => {
    listPhotos.mockReset().mockResolvedValue(listOf([]));
    uploadPhoto.mockReset();
    deletePhoto.mockReset().mockResolvedValue(null);
    camera.mockReset().mockResolvedValue({ didCancel: true });
    gallery.mockReset().mockResolvedValue({ didCancel: true });
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  test("shows the doctor's photos; a tap opens one full screen", async () => {
    withPhotos([photo(7), photo(8)]);
    const s = await renderRx();
    expect(listPhotos).toHaveBeenCalledWith(88);
    expect(s.textIn('rx-photos')).toContain('Prescription photos (2)');
    expect(s.ids(/^rx-photo-\d+$/)).toEqual(['rx-photo-7', 'rx-photo-8']);
    const thumb = s.byId('rx-photo-8').findByType(Image).props.source;
    expect(thumb.uri).toMatch(/\/me\/visits\/88\/photos\/8$/);

    await s.press('rx-photo-7');
    const viewer = s.textIn('rx-photo-viewer');
    expect(viewer).toContain('Photo 1 of 2');
    expect(viewer).toContain('Dr. Sarah Johnson');
    expect(s.exists('rx-photo-delete')).toBe(false); // the doctor's photo
    expect(s.isDisabled('rx-photo-previous')).toBe(true);
    await s.press('rx-photo-next');
    expect(s.textIn('rx-photo-viewer')).toContain('Photo 2 of 2');
    expect(s.byId('rx-photo-image').props.source.uri).toMatch(/photos\/8$/);
    expect(s.isDisabled('rx-photo-next')).toBe(true);
    await s.press('rx-photo-previous');
    expect(s.textIn('rx-photo-viewer')).toContain('Photo 1 of 2');

    await s.press('rx-photo-close');
    expect(s.exists('rx-photo-viewer')).toBe(false);
  });

  test('no photos yet: says so, and offers "Add photo"', async () => {
    withPhotos([]);
    const s = await renderRx();
    expect(s.textIn('rx-photos-empty')).toContain(
      'No photos yet. Add a photo of the paper prescription you were given',
    );
    expect(s.exists('rx-photo-add')).toBe(true);
  });

  test('an older server (no visit): no photo card', async () => {
    const s = await renderRx();
    expect(s.exists('rx-photos')).toBe(false);
    expect(listPhotos).not.toHaveBeenCalled();
    expect(s.allText()).toContain('Medicines (3)');
  });

  test('adds a photo from the camera: it shows while it uploads, then stays', async () => {
    withPhotos([photo(7)]);
    camera.mockResolvedValue({
      assets: [{ uri: 'file:///rx.jpg', base64: 'AAAA' }],
    });
    let finish!: (p: MyVisitPhoto) => void;
    uploadPhoto.mockReturnValue(new Promise(resolve => (finish = resolve)));
    const s = await renderRx();

    await s.press('rx-photo-add');
    expect(alertSpy.mock.calls.at(-1)![0]).toBe(
      'Add a photo of your prescription',
    );
    await tapInAlert('Take photo');
    expect(uploadPhoto).toHaveBeenCalledWith(88, 'AAAA');
    expect(s.textIn('rx-photo-uploading')).toContain('Uploading…');
    expect(s.exists('rx-photo-add')).toBe(false); // one at a time

    await ReactTestRenderer.act(async () => finish(mineOne(9)));
    await flush();
    expect(s.exists('rx-photo-uploading')).toBe(false);
    expect(s.ids(/^rx-photo-\d+$/)).toEqual(['rx-photo-7', 'rx-photo-9']);
    expect(s.textIn('rx-photos')).toContain('Prescription photos (2)');
    expect(s.exists('rx-photo-add')).toBe(true);
  });

  test('adds a photo from the gallery', async () => {
    withPhotos([]);
    gallery.mockResolvedValue({
      assets: [{ uri: 'file:///saved.jpg', base64: 'BBBB' }],
    });
    uploadPhoto.mockResolvedValue(mineOne(9));
    const s = await renderRx();
    await s.press('rx-photo-add');
    await tapInAlert('Choose from gallery');
    expect(gallery).toHaveBeenCalledWith(
      expect.objectContaining({ selectionLimit: 1, includeBase64: true }),
    );
    expect(uploadPhoto).toHaveBeenCalledWith(88, 'BBBB');
    expect(s.ids(/^rx-photo-\d+$/)).toEqual(['rx-photo-9']);
  });

  test('backing out of the camera adds nothing', async () => {
    withPhotos([]);
    const s = await renderRx();
    await s.press('rx-photo-add');
    await tapInAlert('Take photo');
    expect(uploadPhoto).not.toHaveBeenCalled();
    expect(s.exists('rx-photos-empty')).toBe(true);
  });

  test('a full visit: no "Add photo", and says why', async () => {
    withPhotos([photo(7), photo(8), mineOne(9)]);
    const s = await renderRx();
    expect(s.exists('rx-photo-add')).toBe(false);
    expect(s.textIn('rx-photos-full')).toBe(
      'This visit has 3 photos, the most allowed. Delete one you added to add another.',
    );
    await unmountAll();
    withPhotos([photo(7), photo(8), photo(10)]);
    const doctorsOnly = await renderRx();
    expect(doctorsOnly.textIn('rx-photos-full')).toBe(
      'This visit has 3 photos, the most allowed.',
    );
  });

  test('deletes a photo I added, after asking; makes room again', async () => {
    withPhotos([photo(7), photo(8), mineOne(9)]);
    const s = await renderRx();
    await s.press('rx-photo-9');
    expect(s.textIn('rx-photo-viewer')).toContain('Added by you');
    await s.press('rx-photo-delete');
    expect(alertSpy.mock.calls.at(-1)![0]).toBe('Delete this photo?');
    expect(deletePhoto).not.toHaveBeenCalled();
    await tapInAlert('Delete');
    expect(deletePhoto).toHaveBeenCalledWith(mineOne(9));
    expect(s.exists('rx-photo-viewer')).toBe(false);
    expect(s.ids(/^rx-photo-\d+$/)).toEqual(['rx-photo-7', 'rx-photo-8']);
    expect(s.exists('rx-photos-full')).toBe(false);
    expect(s.exists('rx-photo-add')).toBe(true);
  });

  test('an upload the server refuses says why, and the list is checked again', async () => {
    const { ApiError } = jest.requireActual('../src/api/client');
    withPhotos([photo(7)]);
    camera.mockResolvedValue({
      assets: [{ uri: 'file:///rx.jpg', base64: 'AAAA' }],
    });
    uploadPhoto.mockRejectedValue(
      new ApiError(
        'A visit can have up to 3 photos. Delete one to add another.',
        409,
        'PHOTO_LIMIT',
      ),
    );
    const s = await renderRx();
    await s.press('rx-photo-add');
    await tapInAlert('Take photo');
    expect(alertSpy).toHaveBeenLastCalledWith(
      'Photo not saved',
      'A visit can have up to 3 photos. Delete one to add another.',
    );
    expect(listPhotos).toHaveBeenCalledTimes(2);
    expect(s.exists('rx-photo-uploading')).toBe(false);
    expect(s.ids(/^rx-photo-\d+$/)).toEqual(['rx-photo-7']);
  });

  test('a photo that fails to load (sign-in ran out) loads once more', async () => {
    withPhotos([photo(7)]);
    const s = await renderRx();
    expect(listPhotos).toHaveBeenCalledTimes(1);
    const failImage = async () => {
      await ReactTestRenderer.act(async () => {
        s.byId('rx-photo-7').findByType(Image).props.onError();
      });
      await flush();
    };
    await failImage();
    // loading the list renews the token; then the images load again
    expect(listPhotos).toHaveBeenCalledTimes(2);
    expect(s.exists('rx-photo-7')).toBe(true);
    // only once, so a photo that really is gone does not loop
    await failImage();
    expect(listPhotos).toHaveBeenCalledTimes(2);
  });
});
