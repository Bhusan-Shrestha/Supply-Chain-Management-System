import { z } from 'zod';

/** One product on sale, as listed by `/reference/marketplace`. */
export const marketProductSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  price: z.string(),
  moq: z.number().int().default(1),
  available: z.number().default(0),
  tiers: z.array(z.object({ minQuantity: z.number(), unitPrice: z.string() })).default([]),
  organizationId: z.string(),
  organizationName: z.string(),
  organizationType: z.string(),
  itemType: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
});
export const marketplaceSchema = z.array(marketProductSchema);

/** The price for this quantity: the highest volume tier it reaches, as the server prices the order. */
export const unitPriceFor = (product: MarketProduct, quantity: number) =>
  Number(product.tiers.findLast((t) => quantity >= t.minQuantity)?.unitPrice ?? product.price);
export type MarketProduct = z.infer<typeof marketProductSchema>;

/** The organization's cart: only product ids and quantities are stored. */
export const cartSchema = z.object({
  id: z.string().nullable(),
  lines: z.array(z.object({ productId: z.string(), quantity: z.number() })).default([]),
});
export type Cart = z.infer<typeof cartSchema>;
