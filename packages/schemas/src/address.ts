import { z } from 'zod';
import { RX } from './regex';
import { cleanText } from './text';

export const PROVINCES = [
  'Koshi',
  'Madhesh',
  'Bagmati',
  'Gandaki',
  'Lumbini',
  'Karnali',
  'Sudurpashchim',
] as const;

export const LOCAL_LEVEL_TYPES = [
  'metropolitan',
  'sub_metropolitan',
  'municipality',
  'rural_municipality',
] as const;

/**
 * Nepali address. District and local level are IDs into seeded reference tables
 * (77 districts, 753 local levels). The owning service checks that the district belongs to the
 * province, the local level belongs to the district, and the ward exists in that local level.
 */
export const addressSchema = z.strictObject({
  province: z.enum(PROVINCES),
  districtId: z.string().uuid(),
  localLevelId: z.string().uuid(),
  ward: z.number().int().min(1).max(40),
  tole: cleanText(120),
  houseNo: cleanText(20).optional(),
  landmark: cleanText(120).optional(),
  postalCode: z.string().trim().regex(RX.postalCode).optional(),
});

export type Address = z.infer<typeof addressSchema>;
