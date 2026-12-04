// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { referenceModel } from '../models/reference.model.js';

export const referenceController = {
  async listProvinces(_req: Request, res: Response) {
    const provinces = await referenceModel.listProvinces();
    res.json(provinces);
  },

  async listDistricts(req: Request, res: Response) {
    const province = req.query.province as string | undefined;
    const districts = await referenceModel.listDistricts(province);
    res.json(districts);
  },

  async listLocalLevels(req: Request, res: Response) {
    const districtId = req.query.districtId as string | undefined;
    const levels = await referenceModel.listLocalLevels(districtId);
    res.json(levels);
  },

  async listMarketplace(_req: Request, res: Response) {
    const marketplace = await referenceModel.listMarketplace();
    res.json(marketplace);
  },

  async listAddresses(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const addresses = await referenceModel.listAddresses(orgId);
    res.json(addresses);
  },

  async createAddress(req: Request, res: Response) {
    const { name, type, panVat, mobile, address } = req.body;
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const created = await referenceModel.createAddress(id, orgId, { name, type, panVat, mobile, address });
    res.status(201).json(created);
  },

  async getAddress(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const address = await referenceModel.getAddress(req.params.id as string, orgId);
    if (!address) return res.status(404).json({ error: 'Not found' });
    res.json(address);
  },

  async updateAddress(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await referenceModel.updateAddress(req.params.id as string, orgId, req.body);
    res.json({ id: req.params.id as string });
  },

  async deleteAddress(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await referenceModel.deleteAddress(req.params.id as string, orgId);
    res.status(204).end();
  },
};


