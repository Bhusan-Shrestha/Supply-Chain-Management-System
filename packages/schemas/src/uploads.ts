const MB = 1024 * 1024;

export const UPLOAD_PURPOSES = [
  'product_image',
  'registration_document',
  'payment_qr',
  'payment_proof',
  'chat_attachment',
  'delivery_photo',
  'return_photo',
] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

export interface UploadPolicy {
  mimeTypes: readonly string[];
  maxBytes: number;
}

const JPG_PNG = ['image/jpeg', 'image/png'] as const;

/**
 * Allowed types and sizes per purpose (requirements section 5.13). The file service checks the real
 * file signature against these MIME types, so a renamed file or a lying Content-Type is rejected.
 */
export const UPLOAD_POLICIES: Record<UploadPurpose, UploadPolicy> = {
  product_image: { mimeTypes: [...JPG_PNG, 'image/webp'], maxBytes: 2 * MB },
  registration_document: { mimeTypes: [...JPG_PNG, 'application/pdf'], maxBytes: 5 * MB },
  payment_qr: { mimeTypes: JPG_PNG, maxBytes: 1 * MB },
  payment_proof: { mimeTypes: [...JPG_PNG, 'application/pdf'], maxBytes: 5 * MB },
  chat_attachment: { mimeTypes: [...JPG_PNG, 'application/pdf'], maxBytes: 5 * MB },
  delivery_photo: { mimeTypes: JPG_PNG, maxBytes: 3 * MB },
  return_photo: { mimeTypes: JPG_PNG, maxBytes: 3 * MB },
};

/** Client side pre-check. The server check is the one that counts. */
export function checkUpload(
  purpose: UploadPurpose,
  file: { type: string; size: number },
): { ok: true } | { ok: false; reason: 'type' | 'size' | 'empty' } {
  const policy = UPLOAD_POLICIES[purpose];
  if (file.size <= 0) return { ok: false, reason: 'empty' };
  if (!policy.mimeTypes.includes(file.type)) return { ok: false, reason: 'type' };
  if (file.size > policy.maxBytes) return { ok: false, reason: 'size' };
  return { ok: true };
}
