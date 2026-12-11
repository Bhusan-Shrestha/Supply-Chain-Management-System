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

const JPG_PNG = ['image/jpeg', 'image/png'] as const;
