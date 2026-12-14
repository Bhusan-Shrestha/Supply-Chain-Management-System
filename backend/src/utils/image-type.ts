/** True when the file's first bytes agree with the declared image type; the header alone is not proof. */
export function matchesImageType(body: Buffer, contentType: string): boolean {
  const at = (offset: number, signature: string) =>
    body.subarray(offset, offset + signature.length).toString('latin1') === signature;
  switch (contentType) {
    case 'image/jpeg':
      return at(0, '\xff\xd8\xff');
    case 'image/png':
      return at(0, '\x89PNG\r\n\x1a\n');
    case 'image/gif':
      return at(0, 'GIF87a') || at(0, 'GIF89a');
    case 'image/webp':
      return at(0, 'RIFF') && at(8, 'WEBP');
    default:
      return false;
  }
}
