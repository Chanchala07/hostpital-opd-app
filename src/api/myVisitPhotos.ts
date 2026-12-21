// Patient app: photos of the paper prescription of one of my visits. The
// doctor's photos and the ones I add (camera or gallery); I can delete only
// mine. The visit's limit counts both together.

import { apiRequest } from './client';
import { UPLOAD_TIMEOUT_MS } from './visitPhotos';

export type MyVisitPhoto = {
  id: number;
  mimeType: string;
  sizeBytes: number;
  /** ISO time. */
  uploadedAt: string;
  /** I added it: only these can be deleted. */
  mine: boolean;
  /** The doctor, on their photos; null on mine. */
  uploadedBy: { fullName: string } | null;
  /** The image, under the API base (needs the token). */
  path: string;
};

export type MyVisitPhotos = {
  /** Photos a visit may have, the doctor's and mine together. */
  maxPhotos: number;
  /** There is room for another. */
  canAdd: boolean;
  /** Oldest first. */
  photos: MyVisitPhoto[];
};

const photosPath = (visitId: number) => `/me/visits/${visitId}/photos`;

export const listMyVisitPhotos = (visitId: number) =>
  apiRequest<MyVisitPhotos>(photosPath(visitId));

/** `base64`: the JPEG from the camera or the gallery. */
export const uploadMyVisitPhoto = (visitId: number, base64: string) =>
  apiRequest<MyVisitPhoto>(photosPath(visitId), {
    method: 'POST',
    body: { image: base64 },
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });

/** Only one I added. */
export const deleteMyVisitPhoto = (photo: MyVisitPhoto) =>
  apiRequest<null>(photo.path, { method: 'DELETE' });
