import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../../../middleware/auth.js';
import { inventoryRoutes } from './inventory.controller.js';

/** Build an Express router from the inventory route definitions. */
const router: Router = Router();

for (const { method, path, handler } of inventoryRoutes) {
  if (method === 'post') {
    router.post(path, authenticate, requireAuth, requirePermission('warehouse.manage'), handler);
  } else {
    router.get(path, authenticate, requireAuth, handler);
  }
}

export { inventoryController } from './inventory.controller.js';
export { inventoryRepository } from './inventory.repository.js';
export default router;
