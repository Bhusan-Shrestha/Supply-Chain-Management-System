import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { inventoryController } from '../controllers/inventory.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/warehouses', authenticate, requireAuth, asyncHandler(inventoryController.listWarehouses.bind(inventoryController)));
router.get('/warehouses/:id', authenticate, requireAuth, asyncHandler(inventoryController.getWarehouse.bind(inventoryController)));
router.post('/warehouses', authenticate, requireAuth, requirePermission('warehouse.manage'), asyncHandler(inventoryController.createWarehouse.bind(inventoryController)));

router.get('/stock/balances', authenticate, requireAuth, asyncHandler(inventoryController.listStockBalances.bind(inventoryController)));
router.get('/stock/movements', authenticate, requireAuth, asyncHandler(inventoryController.listStockMovements.bind(inventoryController)));
router.post('/stock/movements', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.createStockMovement.bind(inventoryController)));
router.get('/stock/transfers', authenticate, requireAuth, requirePermission('stock.transfer'), asyncHandler(inventoryController.listStockTransfers.bind(inventoryController)));
router.post('/stock/transfers', authenticate, requireAuth, requirePermission('stock.transfer'), asyncHandler(inventoryController.transferStock.bind(inventoryController)));
router.post('/stock/allocate/fefo', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.allocateFefo.bind(inventoryController)));
router.post('/stock/reservations', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.createStockReservation.bind(inventoryController)));
router.get('/stock/reservations', authenticate, requireAuth, asyncHandler(inventoryController.listReservations.bind(inventoryController)));
router.post('/stock/reservations/:id/release', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.releaseReservation.bind(inventoryController)));
router.get('/stock/near-expiry', authenticate, requireAuth, asyncHandler(inventoryController.listNearExpiry.bind(inventoryController)));
router.get('/inventory', authenticate, requireAuth, asyncHandler(inventoryController.getInventorySummary.bind(inventoryController)));

export default router;



