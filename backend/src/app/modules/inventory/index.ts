import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../../../middleware/auth.js';
import { inventoryRoutes } from './inventory.controller.js';

/** Build an Express router from the inventory route definitions. */
const router: Router = Router();

for (const { method, path, handler } of inventoryRoutes) {
  if (method === 'post') {
    // Check if it's a stock movement or reservation endpoint
    if (path.includes('/stock/movements') || path.includes('/stock/reservations') || path.includes('/stock/allocate')) {
      router.post(path, authenticate, requireAuth, requirePermission('stock.adjust'), handler);
    } else {
      router.post(path, authenticate, requireAuth, handler);
    }
  } else {
    router.get(path, authenticate, requireAuth, handler);
  }
}

export { inventoryController } from './inventory.controller.js';
export { inventoryRepository } from './inventory.repository.js';
export default router;