import { z } from 'zod';

/** One product on sale, as listed by `/reference/marketplace`. */
export const marketProductSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  price: z.string(),
  moq: z.number().int().default(1),
  organizationId: z.string(),
  organizationName: z.string(),
  organizationType: z.string(),
  itemType: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
});
export const marketplaceSchema = z.array(marketProductSchema);
export type MarketProduct = z.infer<typeof marketProductSchema>;

/** The organization's cart: only product ids and quantities are stored. */
export const cartSchema = z.object({
  id: z.string().nullable(),
  lines: z.array(z.object({ productId: z.string(), quantity: z.number() })).default([]),
});
export type Cart = z.infer<typeof cartSchema>;

/** Which seller type may sell to which buyer type. */
export const tradeRulesSchema = z.array(
  z.object({ sellerOrganizationType: z.string(), buyerOrganizationType: z.string(), allowed: z.boolean() }),
);
