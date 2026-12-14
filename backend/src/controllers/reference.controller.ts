// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { referenceModel } from '../models/reference.model.js';
import { z } from 'zod';

const addressInput = z.object({
  name: z.string().min(1).max(120),
  type: z.string().min(1).max(50),
  panVat: z.string().min(1).max(60).nullish(),
  mobile: z.string().min(1).max(30).nullish(),
  address: z.record(z.string(), z.union([z.string().max(300), z.number(), z.boolean()])).optional(),
});

export const referenceController = {

  async listDistricts(req: Request, res: Response) {
    const province = req.query.province as string | undefined;
    const districts = await referenceModel.listDistricts(province);
    res.json(districts);
  },


  async listMarketplace(req: Request, res: Response) {
    const marketplace = await referenceModel.listMarketplace(req.user?.organizationId ?? null);
    res.json(marketplace);
  },

  async listAddresses(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const addresses = await referenceModel.listAddresses(orgId);
    res.json(addresses);
  },

  async createAddress(req: Request, res: Response) {
    const { name, type, panVat, mobile, address } = addressInput.parse(req.body);
    const id = randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await referenceModel.createAddress(id, orgId, { name, type, panVat, mobile, address });
    res.status(201).json(created);
  },


  async updateAddress(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await referenceModel.updateAddress(req.params.id as string, orgId, addressInput.parse(req.body));
    res.json({ id: req.params.id as string });
  },

  async deleteAddress(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await referenceModel.deleteAddress(req.params.id as string, orgId);
    res.status(204).end();
  },
};


