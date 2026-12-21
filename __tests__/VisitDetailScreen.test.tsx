/**
 * @format
 */

import React from 'react';
import { Alert, Image, type AlertButton } from 'react-native';
import { act } from 'react-test-renderer';
import { ApiError } from '../src/api/client';
import * as historyApi from '../src/api/patientHistory';
import type { VisitDetail } from '../src/api/patientHistory';
import * as photosApi from '../src/api/visitPhotos';
import type { VisitPhoto } from '../src/api/visitPhotos';
import VisitDetailScreen from '../src/screens/doctor/VisitDetailScreen';
import { feeLabel } from '../src/screens/doctor/patientRecordHelpers';
import * as camera from '../src/utils/camera';
import { flush, mount, unmountAll } from '../test-utils/render';

jest.mock('../src/api/patientHistory', () => ({
  getVisitDetail: jest.fn(),
}));

jest.mock('../src/api/visitPhotos', () => ({
  listVisitPhotos: jest.fn(),
  uploadVisitPhoto: jest.fn(),
  deleteVisitPhoto: jest.fn(),
  photoSource: (p: { path: string }) => ({
    uri: `http://api.test${p.path}`,
  }),
}));

jest.mock('../src/utils/camera', () => ({
  ...jest.requireActual('../src/utils/camera'),
  takePhoto: jest.fn(),
}));

const getVisitDetail = historyApi.getVisitDetail as jest.Mock;
const listVisitPhotos = photosApi.listVisitPhotos as jest.Mock;
const uploadVisitPhoto = photosApi.uploadVisitPhoto as jest.Mock;
const deleteVisitPhoto = photosApi.deleteVisitPhoto as jest.Mock;
const takePhoto = camera.takePhoto as jest.Mock;

const photo = (id: number, mine = true): VisitPhoto => ({
  id,
  mimeType: 'image/jpeg',
  sizeBytes: 284113,
  uploadedAt: new Date(2026, 7, 12, 10, 50).toISOString(),
  uploadedBy: {
    id: mine ? 2 : 3,
    fullName: mine ? 'Dr. Sarah Johnson' : 'Dr. Rajesh Mehta',
  },
  mine,
  path: `/patients/41/visits/70/photos/${id}`,
});

/** A local time on 12 Aug 2026, as the server sends it (ISO). */
const at = (h: number, m: number, day = 12) =>
  new Date(2026, 7, day, h, m).toISOString();

const VISIT: VisitDetail = {
  id: 70,
  appointmentId: 120,
  visitDate: '2026-08-12',
  status: 'completed',
  complaint: 'Fever · 3 days',
  diagnosis: 'Viral fever',
  advice: 'Fluids and rest',
  testsAdvised: ['CBC'],
  outcome: 'Recovered in 5 days',
  doctor: {
    id: 2,
    fullName: 'Dr. Sarah Johnson',
    departmentName: 'General Medicine',
  },
  startedAt: at(10, 40),
  completedAt: at(10, 52),
  consultationMinutes: 12,
  appointment: {
    id: 120,
    appointmentCode: 'APT-20260812-014',
    token: 'P-06',
    slotLabel: '10:15 AM',
    visitTypeLabel: 'New',
    sourceLabel: 'Patient app',
    reason: 'Fever since 3 days',
    symptoms: ['Fever', 'Body ache'],
    patientNote: 'Worse at night',
    fee: { amount: '500.00', paymentStatus: 'paid' },
    bookedAt: at(21, 2, 10),
    checkedInAt: at(10, 12),
    waitedMinutes: 28,
  },
  vitals: {
    temperatureF: 101.2,
    bp: '118/78',
    pulse: 92,
    spo2: 98,
    weightKg: null,
    heightCm: null,
    hasFever: true,
    recordedAt: at(10, 14),
  },
  prescription: {
    id: 31,
    rxCode: 'RX-3381',
    status: 'final',
    items: [
      {
        id: 1,
        medicineName: 'Paracetamol',
        form: 'Tablet',
        strength: '650 mg',
        displayName: 'Paracetamol 650 mg',
        frequency: '1-0-1',
        durationDays: 5,
        timing: 'After food',
        instructions: null,
      },
    ],
  },
  followUp: {
    date: '2026-08-19',
    appointment: {
      id: 140,
      token: 'P-04',
      slotLabel: '09:45 AM',
      statusLabel: 'Not arrived',
    },
  },
  reports: [
    {
      id: 5,
      visitId: 70,
      name: 'Complete blood count',
      reportDate: '2026-08-13',
      resultSummary: 'Hb 13.2',
      resultFlag: 'normal',
      fileUrl: null,
    },
  ],
};

beforeEach(() => {
  getVisitDetail.mockReset().mockResolvedValue(VISIT);
  listVisitPhotos.mockReset().mockResolvedValue([]);
  uploadVisitPhoto.mockReset();
  deleteVisitPhoto.mockReset().mockResolvedValue(null);
  takePhoto.mockReset();
});

afterEach(async () => {
  await unmountAll();
  jest.restoreAllMocks();
});

async function renderVisit(params: object = {}) {
  const goBack = jest.fn();
  const s = await mount(
    <VisitDetailScreen
      navigation={{ goBack } as never}
      route={
        {
          key: 'VisitDetail',
          name: 'VisitDetail',
          params: {
            patientId: 41,
            visitId: 70,
            patientName: 'Rohit Kulkarni',
            ...params,
          },
        } as never
      }
    />,
  );
  return { ...s, goBack };
}

test('shows the whole day of that visit', async () => {
  const s = await renderVisit();
  expect(getVisitDetail).toHaveBeenCalledWith(41, 70);
  const text = s.allText();
  expect(text).toContain('Visit on 12 Aug 2026');
  expect(text).toContain('Rohit Kulkarni');

  expect(s.textIn('visit-summary')).toMatch(
    /Viral fever[\s\S]*Dr\. Sarah Johnson · General Medicine[\s\S]*Token P-06[\s\S]*Completed/,
  );
  // No "The day" timeline and no vitals card on this screen.
  expect(s.ids(/^step-/)).toEqual([]);
  expect(s.exists('visit-timeline')).toBe(false);
  expect(s.exists('visit-vitals')).toBe(false);

  const booking = s.textIn('visit-booking');
  expect(booking).toContain('New');
  expect(booking).toContain('Fever since 3 days');
  expect(booking).toContain('₹500 · Paid');
  expect(booking).toContain('Body ache');
  expect(booking).toContain('Worse at night');

  const notes = s.textIn('visit-notes');
  expect(notes).toContain('Fever · 3 days');
  expect(notes).toContain('Fluids and rest');
  expect(notes).toContain('CBC');
  expect(notes).toContain('Recovered in 5 days');

  expect(text).toContain('Prescription RX-3381');
  expect(s.textIn('visit-prescription')).toContain('Paracetamol 650 mg');
  expect(s.textIn('visit-follow-up')).toContain('19 Aug 2026');
  expect(s.textIn('visit-follow-up')).toContain(
    'P-04 · 09:45 AM · Not arrived',
  );
  expect(s.textIn('visit-reports')).toContain('Complete blood count');
  expect(s.textIn('visit-reports')).toContain('Hb 13.2');
});

test('a visit with little recorded says so instead of showing empty parts', async () => {
  getVisitDetail.mockResolvedValue({
    ...VISIT,
    status: 'in_progress',
    complaint: 'Booked at the desk',
    diagnosis: null,
    advice: null,
    testsAdvised: [],
    outcome: null,
    completedAt: null,
    consultationMinutes: null,
    appointment: {
      ...VISIT.appointment!,
      reason: 'Booked at the desk',
      symptoms: [],
      patientNote: null,
      fee: null,
      checkedInAt: null,
      waitedMinutes: null,
    },
    vitals: null,
    prescription: null,
    followUp: null,
    reports: [],
  });
  const s = await renderVisit();
  expect(s.textIn('visit-summary')).toContain('In consultation');
  expect(s.textIn('visit-booking')).not.toContain('Booked at the desk');
  expect(s.textIn('visit-notes')).not.toContain('Booked at the desk');
  expect(s.textIn('visit-notes')).toContain('Not recorded');
  expect(s.textIn('visit-prescription')).toContain(
    'No prescription for this visit.',
  );
  expect(s.exists('visit-follow-up')).toBe(false);
  expect(s.textIn('visit-reports')).toContain('No reports for this visit.');
});

test('could not load: says why and tries again; back goes back', async () => {
  getVisitDetail.mockRejectedValueOnce(
    new ApiError('Visit not found', 404, 'NOT_FOUND'),
  );
  const s = await renderVisit();
  expect(s.textIn('visit-error')).toContain('Visit not found');
  await s.press('visit-error-retry');
  expect(s.exists('visit-summary')).toBe(true);
  await s.press('back');
  expect(s.goBack).toHaveBeenCalledTimes(1);
});

describe('prescription photos', () => {
  /** The button of an Alert, by its text. */
  const alertButton = (alert: jest.SpyInstance, text: string) =>
    (alert.mock.calls[0][2] as AlertButton[]).find(b => b.text === text)!;

  test('the camera sits at the top; no photos yet says how to add one', async () => {
    const s = await renderVisit();
    expect(listVisitPhotos).toHaveBeenCalledWith(41, 70);
    expect(s.exists('add-photo')).toBe(true);
    expect(s.textIn('photos-empty')).toBe(
      'No photos yet. Tap the camera at the top to photograph the paper prescription.',
    );
    // under the prescription, before the follow-up
    expect(s.ids(/^visit-(prescription|photos|follow-up)$/)).toEqual([
      'visit-prescription',
      'visit-photos',
      'visit-follow-up',
    ]);
  });

  test('no camera while the visit has not loaded', async () => {
    getVisitDetail.mockRejectedValueOnce(
      new ApiError('Visit not found', 404, 'NOT_FOUND'),
    );
    const s = await renderVisit();
    expect(s.exists('add-photo')).toBe(false);
  });

  test('photo → upload → it shows with the others', async () => {
    listVisitPhotos.mockResolvedValue([photo(7)]);
    takePhoto.mockResolvedValue({ uri: 'file:///rx.jpg', base64: 'QUJD' });
    let finish!: (p: VisitPhoto) => void;
    uploadVisitPhoto.mockReturnValue(
      new Promise<VisitPhoto>(resolve => {
        finish = resolve;
      }),
    );
    const s = await renderVisit();
    expect(s.ids(/^photo-\d+$/)).toEqual(['photo-7']);

    await s.press('add-photo');
    expect(uploadVisitPhoto).toHaveBeenCalledWith(41, 70, 'QUJD');
    // while it uploads: the photo with a spinner; the camera is busy
    expect(s.textIn('photo-uploading')).toContain('Uploading…');
    expect(s.isDisabled('add-photo')).toBe(true);
    expect(s.allText()).toContain('2 photos');

    await act(async () => finish(photo(8)));
    await flush();
    expect(s.exists('photo-uploading')).toBe(false);
    expect(s.ids(/^photo-\d+$/)).toEqual(['photo-7', 'photo-8']);
    expect(s.isDisabled('add-photo')).toBe(false);
  });

  test('backing out of the camera uploads nothing', async () => {
    takePhoto.mockResolvedValue(null);
    const s = await renderVisit();
    await s.press('add-photo');
    expect(uploadVisitPhoto).not.toHaveBeenCalled();
    expect(s.exists('photos-empty')).toBe(true);
  });

  test('camera trouble and upload failures say so', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    takePhoto.mockRejectedValueOnce(
      new camera.CameraError('This phone has no camera available.'),
    );
    const s = await renderVisit();
    await s.press('add-photo');
    expect(alert).toHaveBeenLastCalledWith(
      'Camera',
      'This phone has no camera available.',
    );

    takePhoto.mockResolvedValue({ uri: 'file:///rx.jpg', base64: 'QUJD' });
    uploadVisitPhoto.mockRejectedValue(
      new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
    );
    await s.press('add-photo');
    expect(alert).toHaveBeenLastCalledWith(
      'Photo not saved',
      "Can't reach the server.",
    );
    expect(s.exists('photo-uploading')).toBe(false);
    expect(s.exists('photos-empty')).toBe(true);
  });

  test('a photo the patient added says so, and the doctor cannot delete it', async () => {
    listVisitPhotos.mockResolvedValue([
      {
        ...photo(11, false),
        uploadedBy: { id: 24, fullName: 'Amit Verma' },
        byPatient: true,
      },
    ]);
    const s = await renderVisit();
    await s.press('photo-11');
    expect(s.textIn('photo-viewer')).toContain(
      'Amit Verma · added by the patient',
    );
    expect(s.exists('viewer-delete')).toBe(false);
  });

  test('a photo opens full screen; its doctor can delete it', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    listVisitPhotos.mockResolvedValue([photo(7), photo(9, false)]);
    const s = await renderVisit();
    expect(s.allText()).toContain('2 photos');

    // someone else's photo: no delete
    await s.press('photo-9');
    expect(s.textIn('photo-viewer')).toContain('Dr. Rajesh Mehta');
    expect(s.exists('viewer-delete')).toBe(false);
    expect(s.byId('viewer-image').props.source).toEqual({
      uri: 'http://api.test/patients/41/visits/70/photos/9',
    });
    await s.press('viewer-close');
    expect(s.exists('photo-viewer')).toBe(false);

    // own photo: delete, after asking
    await s.press('photo-7');
    expect(s.textIn('photo-viewer')).toContain(
      'Dr. Sarah Johnson\n12 Aug, 10:50 AM',
    );
    await s.press('viewer-delete');
    expect(alert.mock.calls[0][0]).toBe('Delete this photo?');
    expect(deleteVisitPhoto).not.toHaveBeenCalled();
    await act(async () => {
      alertButton(alert, 'Delete').onPress?.();
    });
    expect(deleteVisitPhoto).toHaveBeenCalledWith(photo(7));
    expect(s.exists('photo-viewer')).toBe(false);
    expect(s.ids(/^photo-\d+$/)).toEqual(['photo-9']);
  });

  test('images that fail to load (sign-in ran out) load once more', async () => {
    listVisitPhotos.mockResolvedValue([photo(7)]);
    const s = await renderVisit();
    const failImage = async () => {
      await act(async () => {
        s.byId('photo-7').findByType(Image).props.onError();
      });
      await flush();
    };
    await failImage();
    // the list call renews the token; then the images load again
    expect(listVisitPhotos).toHaveBeenCalledTimes(2);
    expect(s.exists('photo-7')).toBe(true);
    // only once, so a photo that really is gone doesn't loop
    await failImage();
    expect(listVisitPhotos).toHaveBeenCalledTimes(2);
  });

  test('photos that could not load can be tried again', async () => {
    listVisitPhotos.mockRejectedValueOnce(
      new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
    );
    const s = await renderVisit();
    expect(s.textIn('visit-photos')).toContain("Can't reach the server.");
    // the rest of the visit is there
    expect(s.exists('visit-prescription')).toBe(true);
    listVisitPhotos.mockResolvedValue([photo(7)]);
    await s.press('photos-retry');
    expect(s.ids(/^photo-\d+$/)).toEqual(['photo-7']);
  });
});

test('fee label', () => {
  expect(feeLabel({ amount: 300, paymentStatus: 'unpaid' })).toBe(
    '₹300 · Unpaid',
  );
  expect(feeLabel({ amount: '500.00', paymentStatus: 'paid' })).toBe(
    '₹500 · Paid',
  );
});
