// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { tradeRuleModel } from '../models/tradeRule.model.js';

export const tradeRuleController = {
  async list(_req: Request, res: Response) {
    const rules = await tradeRuleModel.list();
    res.json(rules);
  },

};


