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
 * Nepali address. District is an ID into the seeded reference table (77 districts).
 * Local level (municipality / rural municipality) is entered as free text by the user.
 * The owning service checks that the district belongs to the province and the ward exists.
 */
export const addressSchema = z.strictObject({
  province: z.enum(PROVINCES),
  districtId: z.string().uuid(),
  localLevelId: z.string().min(1, 'Enter a municipality or rural municipality').max(100),
  ward: z.number().int().min(1).max(40),
  tole: cleanText(120),
  houseNo: cleanText(20).optional(),
  landmark: cleanText(120).optional(),
  postalCode: z.string().trim().regex(RX.postalCode).optional(),
});

export type Address = z.infer<typeof addressSchema>;
