import { z } from 'zod';
import { LOCAL_LEVEL_TYPES } from './address';

/** Responses of GET /api/v1/reference/districts?province=... and /reference/local-levels?districtId=... */
export const districtSchema = z.object({ id: z.string().uuid(), name: z.string() });
export const districtListSchema = z.array(districtSchema);

export const localLevelSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: z.enum(LOCAL_LEVEL_TYPES),
  /** Wards in this local level. A ward number above this is rejected. */
  wardCount: z.number().int().min(1).max(40),
});
export const localLevelListSchema = z.array(localLevelSchema);
