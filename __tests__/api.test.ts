/**
 * @format
 */

import {
  login,
  logout,
  registerPatient,
  resetPassword,
  setFirstPassword,
} from '../src/api/auth';
import { registerDevice, removeDevice } from '../src/api/devices';
import {
  getDoctorSlots,
  patientsOnNumber,
  quickBook,
} from '../src/api/deskBooking';
import { getVisit, savePrescription } from '../src/api/visits';
import {
  FIND_MAX_PAGES,
  findPrescriptionOf,
  getMyPrescription,
  listMyPrescriptions,
  MY_PRESCRIPTIONS_PAGE,
  type MyPrescription,
} from '../src/api/myPrescriptions';
import {
  deleteVisitPhoto,
  listVisitPhotos,
  photoSource,
  UPLOAD_TIMEOUT_MS,
  uploadVisitPhoto,
} from '../src/api/visitPhotos';
import { REQUEST_TIMEOUT_MS } from '../src/api/config';
import { myRx } from '../test-utils/prescriptions';
import {
  ApiError,
  apiRequest,
  getSession,
  onSessionExpired,
  setSession,
} from '../src/api/client';

const BASE = 'http://localhost:4000/api/v1';

type Reply = { status: number; body: unknown } | Error;
let replies: Reply[];
let calls: { url: string; init: RequestInit }[];

beforeEach(() => {
  replies = [];
  calls = [];
  setSession(null);
  globalThis.fetch = jest.fn(async (url: unknown, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = replies.shift();
    if (!next) {
      throw new Error(`Unexpected request to ${String(url)}`);
    }
    if (next instanceof Error) {
      throw next;
    }
    return {
      ok: next.status >= 200 && next.status < 300,
      status: next.status,
      json: async () => next.body,
    } as Response;
  }) as typeof fetch;
});

const ok = (data: unknown) => ({
  status: 200,
  body: { status: 200, success: true, message: 'OK', data },
});
const fail = (status: number, code: string, message = code) => ({
  status,
  body: { status, success: false, code, message },
});
const headersOf = (i: number) =>
  calls[i].init.headers as Record<string, string>;
const bodyOf = (i: number) => JSON.parse(String(calls[i].init.body));

const TOKENS = {
  accessToken: 'access-1',
  accessTokenExpiresIn: '15m',
  refreshToken: 'refresh-1',
  refreshTokenExpiresAt: '2026-12-01T00:00:00.000Z',
};
const SARAH = {
  id: 2,
  role: 'doctor',
  fullName: 'Dr. Sarah Johnson',
  email: 'sarah.johnson@swapinfotech.com',
  phone: '+919876506543',
  employeeId: 'EMP-1021',
};

describe('login', () => {
  test('a doctor signs in with the staff API and gets the doctor role', async () => {
    replies.push(ok({ ...TOKENS, user: SARAH }));
    const user = await login('9876506543', 'Doctor@123');

    expect(user).toEqual({
      id: '2',
      name: 'Dr. Sarah Johnson',
      email: 'sarah.johnson@swapinfotech.com',
      mobile: '9876506543',
      role: 'doctor',
    });
    expect(calls[0].url).toBe(`${BASE}/auth/login`);
    expect(calls[0].init.method).toBe('POST');
    expect(bodyOf(0)).toEqual({
      login: '9876506543',
      password: 'Doctor@123',
      deviceName: expect.stringMatching(/^OPD app · /),
    });
    expect(headersOf(0).Authorization).toBeUndefined();
    expect(getSession()).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    });
  });

  test('an assistant gets the assistant role', async () => {
    replies.push(
      ok({
        ...TOKENS,
        user: { ...SARAH, id: 7, role: 'assistant', fullName: 'Neha Patil' },
      }),
    );
    const user = await login('9000003301', 'Assistant@123');
    expect(user).toMatchObject({
      id: '7',
      name: 'Neha Patil',
      role: 'assistant',
    });
  });

  test('a patient account falls back to the patient login', async () => {
    replies.push(
      fail(403, 'STAFF_ONLY', 'Use the patient app to sign in'),
      ok({
        ...TOKENS,
        user: {
          id: 31,
          role: 'patient',
          fullName: 'Ritu Sharma',
          phone: '+919876543210',
          email: 'ritu@gmail.com',
        },
        profiles: [],
      }),
    );
    const user = await login('9876543210', '123456');
    expect(user).toMatchObject({ name: 'Ritu Sharma', role: 'patient' });
    expect(calls[1].url).toBe(`${BASE}/auth/patient/login`);
    expect(bodyOf(1)).toMatchObject({
      phone: '9876543210',
      password: '123456',
    });
  });

  test('a wrong password shows one clear message and keeps no session', async () => {
    replies.push(
      fail(
        401,
        'INVALID_CREDENTIALS',
        'Mobile number or password is incorrect',
      ),
      fail(
        401,
        'INVALID_CREDENTIALS',
        'Mobile number or password is incorrect',
      ),
    );
    await expect(login('9876506543', 'nope')).rejects.toThrow(
      'Mobile number or password is incorrect.',
    );
    expect(getSession()).toBeNull();
  });

  test('server messages are shown as they are', async () => {
    replies.push(
      fail(
        403,
        'INVITE_PENDING',
        'Set your password using the invite link first',
      ),
    );
    await expect(login('9876500001', 'x')).rejects.toThrow(
      'Set your password using the invite link first',
    );
    expect(calls).toHaveLength(1);
  });

  test('admin accounts are refused and their new session is revoked', async () => {
    replies.push(
      ok({ ...TOKENS, user: { ...SARAH, role: 'facility_admin' } }),
      ok(undefined),
    );
    await expect(login('9000001101', 'x')).rejects.toThrow(/admin portal/);
    expect(calls[1].url).toBe(`${BASE}/auth/logout`);
    expect(bodyOf(1)).toEqual({ refreshToken: 'refresh-1' });
    expect(getSession()).toBeNull();
  });

  test('no connection gives a friendly message', async () => {
    replies.push(new TypeError('Network request failed'));
    const error = await login('9876500002', 'x').catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toMatch(/Can't reach the server/);
  });
});

describe('registerPatient (Create your account)', () => {
  const ACCOUNT = {
    fullName: 'Ritu Sharma',
    phone: '9876543210',
    dateOfBirth: '1990-08-15',
    gender: 'female' as const,
    password: 'Sunrise@2026',
  };

  test('creates the account in one call and signs the patient in', async () => {
    // The server's reply: 201 "Account created", shaped like patient login.
    replies.push({
      status: 201,
      body: {
        status: 201,
        success: true,
        message: 'Account created',
        data: {
          ...TOKENS,
          user: {
            id: 40,
            role: 'patient',
            fullName: 'Ritu Sharma',
            phone: '+919876543210',
            email: null,
          },
          profiles: [
            {
              id: 58,
              patientCode: 'PT-10058',
              fullName: 'Ritu Sharma',
              age: 36,
              gender: 'female',
            },
          ],
          isNewAccount: true,
        },
      },
    });
    const user = await registerPatient(ACCOUNT);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${BASE}/auth/patient/register`);
    expect(calls[0].init.method).toBe('POST');
    expect(headersOf(0).Authorization).toBeUndefined();
    expect(bodyOf(0)).toEqual({
      ...ACCOUNT,
      deviceName: expect.stringContaining('OPD app'),
    });
    expect(getSession()).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    });
    expect(user).toEqual({
      id: '40',
      name: 'Ritu Sharma',
      email: null,
      mobile: '9876543210',
      role: 'patient',
    });
  });

  test('a number that already has an account is passed on as ACCOUNT_EXISTS', async () => {
    replies.push(
      fail(
        409,
        'ACCOUNT_EXISTS',
        'This mobile number is already registered. Please sign in.',
      ),
    );
    const error = await registerPatient(ACCOUNT).catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('ACCOUNT_EXISTS');
    expect(getSession()).toBeNull();
  });

  test('a server without sign-up yet says so plainly', async () => {
    replies.push(
      fail(
        404,
        'ROUTE_NOT_FOUND',
        'Route not found: POST /api/v1/auth/patient/register',
      ),
    );
    const error = await registerPatient(ACCOUNT).catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('SIGN_UP_UNAVAILABLE');
    expect(error.message).toMatch(/ask the hospital desk/);
    expect(getSession()).toBeNull();
  });
});

describe('resetPassword (Forgot password)', () => {
  test('sends the number and the new password, without a token', async () => {
    setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    replies.push(ok(undefined));
    await expect(
      resetPassword('9876543210', 'Kavya@27'),
    ).resolves.toBeUndefined();
    expect(calls[0].url).toBe(`${BASE}/auth/reset-password`);
    expect(calls[0].init.method).toBe('POST');
    expect(bodyOf(0)).toEqual({ phone: '9876543210', password: 'Kavya@27' });
    expect(headersOf(0).Authorization).toBeUndefined();
  });

  test('an unknown number is an error with the server’s message', async () => {
    replies.push(
      fail(
        404,
        'ACCOUNT_NOT_FOUND',
        'No account is registered with this mobile number',
      ),
    );
    await expect(resetPassword('9123456780', 'Kavya@27')).rejects.toMatchObject(
      {
        status: 404,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'No account is registered with this mobile number',
      },
    );
  });
});

describe('authenticated requests', () => {
  beforeEach(() => {
    setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
  });

  test('send "Authorization: Bearer <accessToken>" and return data', async () => {
    replies.push(ok({ fullName: 'Dr. Sarah Johnson' }));
    await expect(apiRequest('/auth/me')).resolves.toEqual({
      fullName: 'Dr. Sarah Johnson',
    });
    expect(headersOf(0).Authorization).toBe('Bearer access-1');
  });

  test('an expired token is refreshed once, then the call is retried', async () => {
    replies.push(
      fail(401, 'TOKEN_EXPIRED'),
      ok({ ...TOKENS, accessToken: 'access-2', refreshToken: 'refresh-2' }),
      ok({ items: [] }),
    );
    await expect(apiRequest('/appointments')).resolves.toEqual({ items: [] });
    expect(calls.map(c => c.url)).toEqual([
      `${BASE}/appointments`,
      `${BASE}/auth/refresh`,
      `${BASE}/appointments`,
    ]);
    expect(bodyOf(1)).toEqual({ refreshToken: 'refresh-1' });
    expect(headersOf(1).Authorization).toBeUndefined();
    expect(headersOf(2).Authorization).toBe('Bearer access-2');
    expect(getSession()?.refreshToken).toBe('refresh-2');
  });

  test('when the refresh is refused, the app is signed out', async () => {
    const expired = jest.fn();
    const unsubscribe = onSessionExpired(expired);
    replies.push(fail(401, 'TOKEN_EXPIRED'), fail(401, 'REFRESH_REUSED'));
    await expect(apiRequest('/appointments')).rejects.toMatchObject({
      code: 'SESSION_EXPIRED',
    });
    expect(expired).toHaveBeenCalledTimes(1);
    expect(getSession()).toBeNull();
    unsubscribe();
  });

  test('logout revokes the refresh token and forgets the session', async () => {
    replies.push(ok(undefined));
    await logout();
    expect(calls[0].url).toBe(`${BASE}/auth/logout`);
    expect(bodyOf(0)).toEqual({ refreshToken: 'refresh-1' });
    expect(getSession()).toBeNull();
  });
});

describe('push devices', () => {
  beforeEach(() => {
    setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
  });

  test('registers this phone’s FCM token for the signed-in user', async () => {
    replies.push(ok(null));
    await registerDevice('fcm:token-1');
    expect(calls[0].url).toBe(`${BASE}/devices`);
    expect(calls[0].init.method).toBe('POST');
    expect(headersOf(0).Authorization).toBe('Bearer access-1');
    expect(bodyOf(0)).toEqual({
      token: 'fcm:token-1',
      platform: 'ios', // Jest runs as iOS
      deviceName: 'OPD app · iOS',
    });
  });

  test('removes it on sign-out', async () => {
    replies.push(ok(null));
    await removeDevice('fcm:token/1');
    expect(calls[0].url).toBe(`${BASE}/devices/fcm%3Atoken%2F1`);
    expect(calls[0].init.method).toBe('DELETE');
  });
});

describe('prescription', () => {
  beforeEach(() => {
    setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
  });

  test('opens the visit and saves the draft (the whole list)', async () => {
    replies.push(ok({ id: 77 }), ok({ id: 77 }));
    await getVisit(77);
    expect(calls[0].url).toBe(`${BASE}/visits/77`);
    expect(calls[0].init.method).toBe('GET');

    const items = [
      {
        medicineName: 'Paracetamol',
        form: 'Tablet',
        strength: '650 mg',
        frequency: '1-0-1',
        durationDays: 5,
        timing: 'After food',
        instructions: null,
      },
    ];
    await savePrescription(77, items);
    expect(calls[1].url).toBe(`${BASE}/visits/77/prescription`);
    expect(calls[1].init.method).toBe('PUT');
    expect(bodyOf(1)).toEqual({ items });
  });

  test('patient: all my prescriptions, a page at a time, and one of them', async () => {
    replies.push(ok([{ id: 31 }]), ok({ id: 31 }));
    const page = await listMyPrescriptions(2);
    expect(page).toEqual([{ id: 31 }]);
    expect(calls[0].url).toBe(`${BASE}/me/prescriptions?page=2&limit=20`);
    expect(calls[0].init.method).toBe('GET');

    await getMyPrescription(31);
    expect(calls[1].url).toBe(`${BASE}/me/prescriptions/31`);
  });

  test('patient: one profile only', async () => {
    replies.push(ok([]));
    await listMyPrescriptions(1, 113);
    expect(calls[0].url).toBe(
      `${BASE}/me/prescriptions?page=1&limit=20&patientId=113`,
    );
  });

  describe("findPrescriptionOf (a past visit's prescription)", () => {
    /** Priya's visit with Dr. Sarah Johnson on 16 Nov, token A-12. */
    const VISIT = {
      patientId: 113,
      doctorId: 2,
      facilityId: 1,
      date: '2026-11-16',
      token: 'A-12',
    };
    const row = (id: number, over: Partial<MyPrescription> = {}) =>
      myRx({
        id,
        patient: { id: 113, patientCode: 'PT-113', fullName: 'Priya Nair' },
        ...over,
      });
    /** A full page of other visits (token A-99), the last one on `lastDate`. */
    const fullPage = (lastDate: string) =>
      Array.from({ length: MY_PRESCRIPTIONS_PAGE }, (_, i) =>
        row(100 + i, {
          token: 'A-99',
          date: i === MY_PRESCRIPTIONS_PAGE - 1 ? lastDate : '2026-11-17',
        }),
      );

    test('the one with the same doctor, clinic, day and token', async () => {
      replies.push(
        ok([
          row(50, { date: '2026-11-17' }),
          row(51, { token: 'A-3' }), // another visit that day
          row(52, {
            doctor: { id: 9, fullName: 'Dr. K', departmentName: null },
          }),
          row(31),
        ]),
        ok({ id: 31 }),
      );
      expect(await findPrescriptionOf(VISIT)).toEqual({ id: 31 });
      expect(calls[0].url).toBe(
        `${BASE}/me/prescriptions?page=1&limit=20&patientId=113`,
      );
      expect(calls[1].url).toBe(`${BASE}/me/prescriptions/31`);
    });

    test('reads the next page while it is still newer than the visit', async () => {
      replies.push(ok(fullPage('2026-11-16')), ok([row(31)]), ok({ id: 31 }));
      expect(await findPrescriptionOf(VISIT)).toEqual({ id: 31 });
      expect(calls[1].url).toContain('page=2&');
    });

    test('none: stops at the last page, or once past the visit day', async () => {
      replies.push(ok([row(50, { date: '2026-11-17' })]));
      expect(await findPrescriptionOf(VISIT)).toBeNull();
      expect(calls).toHaveLength(1);

      calls = [];
      replies.push(ok(fullPage('2026-11-15')));
      expect(await findPrescriptionOf(VISIT)).toBeNull();
      expect(calls).toHaveLength(1);
    });

    test('gives up after FIND_MAX_PAGES pages', async () => {
      for (let i = 0; i < FIND_MAX_PAGES; i++) {
        replies.push(ok(fullPage('2026-11-17')));
      }
      expect(await findPrescriptionOf(VISIT)).toBeNull();
      expect(calls).toHaveLength(FIND_MAX_PAGES);
    });
  });
});

describe('setFirstPassword (registered by the clinic, no password yet)', () => {
  test('sets the password and signs the patient in', async () => {
    replies.push({
      status: 200,
      body: {
        status: 200,
        success: true,
        message: "Password set. You're signed in.",
        data: {
          ...TOKENS,
          user: {
            id: 41,
            role: 'patient',
            fullName: 'Kavya Rao',
            phone: '+919555577701',
            email: null,
          },
          profiles: [],
        },
      },
    });
    const user = await setFirstPassword('9555577701', 'kavya1');
    expect(calls[0].url).toBe(`${BASE}/auth/patient/first-password`);
    expect(headersOf(0).Authorization).toBeUndefined();
    expect(bodyOf(0)).toEqual({
      phone: '9555577701',
      password: 'kavya1',
      confirmPassword: 'kavya1',
      deviceName: expect.stringContaining('OPD app'),
    });
    expect(getSession()).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
    });
    expect(user).toMatchObject({
      id: '41',
      role: 'patient',
      mobile: '9555577701',
    });
  });

  test('login passes PASSWORD_NOT_SET on, so the screen can ask for a password', async () => {
    replies.push(
      fail(
        403,
        'PASSWORD_NOT_SET',
        'You need to set a password first. Set one now to sign in.',
      ),
    );
    const error = await login('9555577701', 'anything').catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('PASSWORD_NOT_SET');
    expect(calls).toHaveLength(1); // not retried as a patient sign-in
  });
});

describe('desk booking (assistant: mobile number + name)', () => {
  beforeEach(() => setSession({ accessToken: 'a', refreshToken: 'r' }));

  test('slots of a doctor at one clinic', async () => {
    replies.push(
      ok({ date: '2026-11-18', hasOpd: true, sessions: [], slots: [] }),
    );
    await getDoctorSlots(2, '2026-11-18', 4);
    expect(calls[0].url).toBe(
      `${BASE}/doctors/2/slots?date=2026-11-18&facilityId=4`,
    );
  });

  test('patients on a number: anyone in the database on it, asked for that clinic', async () => {
    const meena = {
      id: 51,
      patientCode: 'PT-21090',
      fullName: 'Meena Joshi',
      ageGender: '41 F',
      registeredHere: false,
    };
    replies.push(ok([meena]));
    const found = await patientsOnNumber('9566700001', 4);
    expect(calls[0].url).toBe(`${BASE}/patients/on-number?phone=9566700001`);
    expect(headersOf(0)['X-Facility-Id']).toBe('4');
    expect(headersOf(0).Authorization).toBe('Bearer a');
    expect(found).toEqual([meena]);
  });

  test.each([
    ['404', fail(404, 'ROUTE_NOT_FOUND')],
    ['400 (taken for GET /patients/:id)', fail(400, 'VALIDATION_ERROR')],
  ])(
    'patients on a number, older server (%s): that clinic’s registry, only that number',
    async (_, notThere) => {
      replies.push(
        notThere,
        ok([
          {
            id: 41,
            patientCode: 'PT-21075',
            fullName: 'Ritu Bansal',
            ageGender: '31 F',
            phone: '+919876543210',
          },
          { id: 42, fullName: 'Other', phone: '+919876543211' },
          { id: 43, fullName: 'No phone', phone: null },
        ]),
      );
      const found = await patientsOnNumber('9876543210', 4);
      expect(calls[1].url).toBe(`${BASE}/patients?search=9876543210&limit=10`);
      expect(headersOf(1)['X-Facility-Id']).toBe('4');
      expect(found).toEqual([
        {
          id: 41,
          patientCode: 'PT-21075',
          fullName: 'Ritu Bansal',
          ageGender: '31 F',
          registeredHere: true,
        },
      ]);
    },
  );

  test('patients on a number: other failures are not hidden', async () => {
    replies.push(fail(500, 'SERVER_ERROR'));
    await expect(patientsOnNumber('9876543210')).rejects.toMatchObject({
      status: 500,
    });
    expect(calls).toHaveLength(1);
  });

  test('quick booking posts the slot and the patient, returns the message', async () => {
    replies.push({
      status: 201,
      body: {
        status: 201,
        success: true,
        message:
          'Token P-12 booked for Kavya Rao (new patient registered) at 11:00 AM',
        data: { patient: { isNew: true }, account: { needsPassword: true } },
      },
    });
    const input = {
      facilityId: 1,
      doctorId: 2,
      date: '2026-11-18',
      slotTime: '11:00',
      phone: '9876543210',
      fullName: 'Kavya Rao',
    };
    const result = await quickBook(input);
    expect(calls[0].url).toBe(`${BASE}/appointments/quick`);
    expect(calls[0].init.method).toBe('POST');
    expect(bodyOf(0)).toEqual(input);
    expect(result.message).toContain('P-12');
  });
});

describe('prescription photos of a visit', () => {
  const PHOTO = {
    id: 7,
    mimeType: 'image/jpeg',
    sizeBytes: 284113,
    uploadedAt: '2026-12-15T06:40:12.000Z',
    uploadedBy: { id: 2, fullName: 'Dr. Sarah Johnson' },
    mine: true,
    path: '/patients/41/visits/88/photos/7',
  };

  test('list, upload (base64 JSON), delete', async () => {
    setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    replies.push(ok([PHOTO]), ok(PHOTO), ok(null));

    await expect(listVisitPhotos(41, 88)).resolves.toEqual([PHOTO]);
    expect(calls[0].url).toBe(`${BASE}/patients/41/visits/88/photos`);

    await expect(uploadVisitPhoto(41, 88, 'QUJD')).resolves.toEqual(PHOTO);
    expect(calls[1].url).toBe(`${BASE}/patients/41/visits/88/photos`);
    expect(calls[1].init.method).toBe('POST');
    expect(bodyOf(1)).toEqual({ image: 'QUJD' });
    expect(headersOf(1).Authorization).toBe('Bearer access-1');

    await deleteVisitPhoto(PHOTO);
    expect(calls[2].url).toBe(`${BASE}/patients/41/visits/88/photos/7`);
    expect(calls[2].init.method).toBe('DELETE');
  });

  test('an upload waits longer than other calls before giving up', async () => {
    jest.useFakeTimers();
    try {
      globalThis.fetch = jest.fn(
        (_url: unknown, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new Error('aborted')),
            );
          }),
      ) as typeof fetch;
      let settled = false;
      const upload = uploadVisitPhoto(41, 88, 'QUJD')
        .catch(e => e)
        .finally(() => {
          settled = true;
        });
      // past the usual 15 s: still sending
      jest.advanceTimersByTime(REQUEST_TIMEOUT_MS + 1000);
      await Promise.resolve();
      await Promise.resolve();
      expect(settled).toBe(false);
      jest.advanceTimersByTime(UPLOAD_TIMEOUT_MS);
      const error = await upload;
      expect(error).toBeInstanceOf(ApiError);
      expect(error.code).toBe('TIMEOUT');
      expect(UPLOAD_TIMEOUT_MS).toBeGreaterThan(REQUEST_TIMEOUT_MS);
    } finally {
      jest.useRealTimers();
    }
  });

  test('the image is loaded with the sign-in token', () => {
    setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    expect(photoSource(PHOTO)).toEqual({
      uri: `${BASE}/patients/41/visits/88/photos/7`,
      headers: { Authorization: 'Bearer access-1' },
    });
  });
});
