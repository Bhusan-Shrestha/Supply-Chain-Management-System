/**
 * Validation patterns from the requirements specification (section 8).
 * Email is not here on purpose: use emailSchema, which relies on Zod's own parser.
 * All patterns are anchored and free of nested quantifiers, so none can backtrack badly.
 */
export const RX = {
  /** Nepal mobile: 96, 97 or 98 prefix, 10 digits, optional +977. */
  mobile: /^(?:\+977[- ]?)?9[678]\d{8}$/,
  /** PAN or VAT number: exactly 9 digits. */
  panVat: /^\d{9}$/,
  personName: /^\p{L}[\p{L} .'-]{1,99}$/u,
  orgName: /^[\p{L}\p{N}][\p{L}\p{N} .,&'()/-]{1,119}$/u,
  sku: /^[A-Z0-9][A-Z0-9-]{2,31}$/,
  batchNo: /^[A-Z0-9][A-Z0-9/-]{2,39}$/,
  locationCode: /^[A-Z0-9]{1,6}(?:-[A-Z0-9]{1,6}){0,3}$/,
  orderNo: /^ORD-\d{8}-\d{6}$/,
  shipmentNo: /^SHP-\d{8}-\d{6}$/,
  postalCode: /^\d{5}$/,
  /** Decimal string with up to 2 decimals and at most 12 integer digits. */
  money: /^\d{1,12}(?:\.\d{1,2})?$/,
  /** 10 to 128 characters with a lower case letter, an upper case letter, a digit and a symbol. */
  password: /^(?=.*\p{Ll})(?=.*\p{Lu})(?=.*\d)(?=.*[^\p{L}\d\s]).{10,128}$/u,
  unitCode: /^[a-z]{1,10}$/,
  idempotencyKey: /^[A-Za-z0-9_-]{16,128}$/,
} as const;
