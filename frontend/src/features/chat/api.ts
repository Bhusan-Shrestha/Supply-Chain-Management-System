import { z } from 'zod';

const person = { id: z.string(), name: z.string(), organizationName: z.string().nullable(), organizationType: z.string().nullable() };

export const peopleSchema = z.array(z.object(person));
export const conversationsSchema = z.array(
  z.object({ ...person, body: z.string(), productId: z.string().nullable(), createdAt: z.string(), unread: z.number() }),
);
export const messagesSchema = z.array(
  z.object({ id: z.string(), senderId: z.string(), body: z.string(), productId: z.string().nullable(), createdAt: z.string() }),
);
export const chatProductSchema = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  price: z.string(),
  moq: z.number(),
  description: z.string().nullable(),
  itemType: z.string().nullable(),
  manufacturingDate: z.string().nullable(),
  expiryDate: z.string().nullable(),
  organizationId: z.string(),
  organizationName: z.string(),
  organizationType: z.string(),
  mine: z.boolean().default(false),
  available: z.boolean().default(true),
});

export type Person = z.infer<typeof peopleSchema>[number];
export type Message = z.infer<typeof messagesSchema>[number];
export type ChatProduct = z.infer<typeof chatProductSchema>;
