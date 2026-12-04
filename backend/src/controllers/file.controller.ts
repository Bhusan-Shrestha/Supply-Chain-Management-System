// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { fileModel } from '../models/file.model.js';
import { z } from 'zod';

export const fileController = {
  async prepareUpload(req: Request, res: Response) {
    const { filename, contentType, purpose } = z.object({
      filename: z.string().min(1).max(255),
      contentType: z.string().min(1).max(100),
      purpose: z.enum(['product_image', 'payment_proof', 'document', 'other']).default('other'),
    }).parse(req.body);
    const id = crypto.randomUUID();
    const orgId = req.user?.organizationId ?? null;
    const prepared = await fileModel.prepareUpload(id, orgId, filename, contentType, purpose);
    res.status(201).json(prepared);
  },

  async verifyUpload(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const verified = await fileModel.verifyUpload(req.params.id as string, orgId);
    res.json(verified);
  },

  async getFile(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const file = await fileModel.getFile(req.params.id as string, orgId);
    if (!file) throw Object.assign(new Error('File not found'), { statusCode: 404, isOperational: true });
    res.json(file);
  },

  async getDownloadUrl(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const url = await fileModel.getDownloadUrl(req.params.id as string, orgId);
    res.json(url);
  },

  async listFiles(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    const files = await fileModel.listFiles(orgId);
    res.json(files);
  },

  async uploadFile(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await fileModel.uploadFile(req.params.id as string, orgId, req);
    res.status(204).end();
  },

  async deleteFile(req: Request, res: Response) {
    const orgId = req.user?.organizationId ?? null;
    await fileModel.deleteFile(req.params.id as string, orgId);
    res.status(204).end();
  },
};


