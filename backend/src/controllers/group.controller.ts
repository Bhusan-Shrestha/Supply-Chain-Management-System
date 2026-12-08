// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { z } from 'zod';

export const groupController = {
  async list(req: Request, res: Response) {
    const user = req.user;
    let queryStr = `SELECT * FROM groups WHERE 1=1`;
    const params: unknown[] = [];
    if (user.kind !== 'platform_admin' && user.organizationId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(user.organizationId);
    }
    queryStr += ` ORDER BY name`;
    const result = await pool.query(queryStr, params);
    const rows = camelizeRows(result.rows);
    res.json({ items: rows });
  },

  async getById(req: Request, res: Response) {
    const user = req.user;
    let queryStr = `SELECT * FROM groups WHERE id = $1`;
    const params: unknown[] = [req.params.id];
    if (user.kind !== 'platform_admin' && user.organizationId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(user.organizationId);
    }
    const result = await pool.query(queryStr, params);
    if (result.rows.length === 0) throw Object.assign(new Error('Group not found'), { statusCode: 404, isOperational: true });
    res.json(camelizeKeys(result.rows[0]));
  },

  async create(req: Request, res: Response) {
    const user = req.user;
    const { name, description, permissions } = z.object({
      name: z.string().min(1).max(80),
      description: z.string().optional(),
      permissions: z.array(z.string()).default([]),
    }).parse(req.body);

    const orgId = user.kind === 'platform_admin' && req.body.organizationId
      ? req.body.organizationId
      : user.organizationId;

    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO groups (id, organization_id, name, description, permissions, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [id, orgId, name, description ?? null, JSON.stringify(permissions)],
    );
    res.status(201).json({ id, name, description, permissions });
  },

  async update(req: Request, res: Response) {
    const user = req.user;
    // Verify group exists and actor has access
    let queryStr = `SELECT * FROM groups WHERE id = $1`;
    const params: unknown[] = [req.params.id];
    if (user.kind !== 'platform_admin' && user.organizationId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(user.organizationId);
    }
    const result = await pool.query(queryStr, params);
    if (result.rows.length === 0) throw Object.assign(new Error('Group not found'), { statusCode: 404, isOperational: true });

    const { name, description, permissions } = z.object({
      name: z.string().min(1).max(80).optional(),
      description: z.string().optional(),
      permissions: z.array(z.string()).optional(),
    }).parse(req.body);

    const fields: string[] = [];
    const updateParams: unknown[] = [];
    let i = 2;
    if (name !== undefined) { fields.push(`name = $${i++}`); updateParams.push(name); }
    if (description !== undefined) { fields.push(`description = $${i++}`); updateParams.push(description); }
    if (permissions !== undefined) { fields.push(`permissions = $${i++}`); updateParams.push(JSON.stringify(permissions)); }
    if (fields.length === 0) {
      res.json(camelizeKeys(result.rows[0]));
      return;
    }
    updateParams.push(req.params.id);
    await pool.query(`UPDATE groups SET ${fields.join(', ')} WHERE id = $${i}`, [...updateParams]);
    res.json({ id: req.params.id });
  },

  async remove(req: Request, res: Response) {
    const user = req.user;
    let queryStr = `SELECT id FROM groups WHERE id = $1`;
    const params: unknown[] = [req.params.id];
    if (user.kind !== 'platform_admin' && user.organizationId) {
      queryStr += ` AND organization_id = $${params.length + 1}`;
      params.push(user.organizationId);
    }
    const result = await pool.query(queryStr, params);
    if (result.rows.length === 0) throw Object.assign(new Error('Group not found'), { statusCode: 404, isOperational: true });
    await pool.query(`DELETE FROM groups WHERE id = $1`, [req.params.id]);
    res.status(204).end();
  },
};

import { randomUUID } from 'node:crypto';
const crypto = { randomUUID };


