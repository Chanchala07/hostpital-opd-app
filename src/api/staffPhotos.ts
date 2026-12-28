// Profile photos of doctors and assistants. Set when adding them (or later);
// shown wherever the doctor is. The image link needs no sign-in: the key in
// `photoPath` is the permission, and a new photo gets a new link.

import { apiRequest } from './client';
import { API_BASE_URL } from './config';
import { UPLOAD_TIMEOUT_MS } from './visitPhotos';

/** The image behind a `photoPath`. */
export const staffPhotoUri = (photoPath: string) =>
  `${API_BASE_URL}${photoPath}`;

/** `base64`: the JPEG from the camera or the gallery. */
export const uploadStaffPhoto = (staffId: number, base64: string) =>
  apiRequest<{ photoPath: string }>(`/staff/${staffId}/photo`, {
    method: 'PUT',
    body: { image: base64 },
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });

export const removeStaffPhoto = (staffId: number) =>
  apiRequest<{ photoPath: null }>(`/staff/${staffId}/photo`, {
    method: 'DELETE',
  });
