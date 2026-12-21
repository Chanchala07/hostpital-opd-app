// Doctor: photos of a visit's paper prescription. Taken on the visit screen
// with the phone camera and kept with that visit. Doctor-only on the server.

import { apiRequest, getSession } from './client';
import { API_BASE_URL } from './config';

export type VisitPhoto = {
  id: number;
  mimeType: string;
  sizeBytes: number;
  /** ISO time. */
  uploadedAt: string;
  uploadedBy: { id: number; fullName: string } | null;
  /** The patient added it in their app (only they can delete it). */
  byPatient?: boolean;
  /** Taken by the signed-in doctor: only they can delete it. */
  mine: boolean;
  /** The image, under the API base (needs the token). */
  path: string;
};

/** A photo is ~0.4 MB to send; give a slow connection time. */
export const UPLOAD_TIMEOUT_MS = 60000;

const photosPath = (patientId: number, visitId: number) =>
  `/patients/${patientId}/visits/${visitId}/photos`;

/** Oldest first. */
export const listVisitPhotos = (patientId: number, visitId: number) =>
  apiRequest<VisitPhoto[]>(photosPath(patientId, visitId));

/** `base64`: the JPEG from the camera. */
export const uploadVisitPhoto = (
  patientId: number,
  visitId: number,
  base64: string,
) =>
  apiRequest<VisitPhoto>(photosPath(patientId, visitId), {
    method: 'POST',
    body: { image: base64 },
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });

export const deleteVisitPhoto = (photo: VisitPhoto) =>
  apiRequest<null>(photo.path, { method: 'DELETE' });

/**
 * Image source for a photo: its URL with the sign-in token. Any photo with a
 * `path`: a doctor's visit photo, or a patient's prescription photo.
 */
export function photoSource(photo: { path: string }) {
  const session = getSession();
  return {
    uri: `${API_BASE_URL}${photo.path}`,
    headers: session
      ? { Authorization: `Bearer ${session.accessToken}` }
      : undefined,
  };
}
