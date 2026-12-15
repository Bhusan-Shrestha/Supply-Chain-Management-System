import { ApiError, apiErrorFromResponse, networkError } from './problem';
import { sessions } from './session';

export type UploadPurpose =
  | 'product_image'
  | 'registration_document'
  | 'payment_qr'
  | 'payment_proof'
  | 'delivery_photo'
  | 'return_photo';

export interface UploadedFile {
  id: string;
  objectName: string;
  contentType: string;
  size: number;
}

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function csrfToken(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.cookie
    .split(';')
    .map((part) => part.trim().split('='))
    .find(([key]) => key === 'csrf_token')?.[1];
}

const LONGEST_SIDE = 1200;

/**
 * Makes a photo web sized before it is uploaded: a phone picture of several MB becomes about 100 KB,
 * which every later visitor benefits from. GIFs are left alone, and so is anything already smaller.
 */
export async function shrinkImage(file: File): Promise<File> {
  if (file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.82));
    // A browser that cannot write WebP hands back a PNG instead: keep the original then.
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.webp', { type: blob.type });
  } catch {
    return file; // Not decodable here; the server still checks it.
  }
}

/**
 * Sends one image to the backend as raw bytes. The backend writes it to object storage and returns the
 * stored object name, which product images reference. Sending through the API keeps the browser
 * same-origin, so storage CORS and presigned URLs are not involved.
 */
export async function uploadImage(
  original: File,
  purpose: UploadPurpose = 'product_image',
): Promise<UploadedFile> {
  const file = ALLOWED.has(original.type) ? await shrinkImage(original) : original;
  if (!ALLOWED.has(file.type)) {
    throw new ApiError({
      status: 415,
      code: 'unsupported_media_type',
      title: 'Choose a JPEG, PNG, WebP or GIF image.',
    });
  }
  if (file.size > MAX_BYTES) {
    throw new ApiError({
      status: 413,
      code: 'file_too_large',
      title: 'Images must be 5 MB or smaller.',
    });
  }

  async function send(token: string | null): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': file.type,
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const csrf = csrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;

    const query = new URLSearchParams({ filename: file.name, purpose });
    try {
      return await fetch(`/api/v1/files/upload/direct?${query.toString()}`, {
        method: 'POST',
        headers,
        body: file,
        credentials: 'same-origin',
      });
    } catch {
      throw networkError();
    }
  }

  let res = await send(sessions.getToken());
  if (res.status === 401) {
    // The access token may have expired while the person was choosing the file.
    const fresh = await sessions.refresh();
    if (fresh) res = await send(fresh);
  }

  const requestId = res.headers.get('X-Request-Id');
  const payload = await res.json().catch(() => undefined);
  if (!res.ok) throw apiErrorFromResponse(res.status, payload, requestId);
  return payload as UploadedFile;
}
