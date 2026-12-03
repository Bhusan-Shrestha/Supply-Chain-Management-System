import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { inventoryController } from '../controllers/inventory.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/warehouses', authenticate, requireAuth, asyncHandler(inventoryController.listWarehouses));
router.get('/warehouses/:id', authenticate, requireAuth, asyncHandler(inventoryController.getWarehouse));
router.post('/warehouses', authenticate, requireAuth, requirePermission('warehouse.manage'), asyncHandler(inventoryController.createWarehouse));

router.get('/stock/balances', authenticate, requireAuth, asyncHandler(inventoryController.listStockBalances));
router.get('/stock/movements', authenticate, requireAuth, asyncHandler(inventoryController.listStockMovements));
router.post('/stock/movements', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.createStockMovement));
router.get('/stock/transfers', authenticate, requireAuth, requirePermission('stock.transfer'), asyncHandler(inventoryController.listStockTransfers));
router.post('/stock/transfers', authenticate, requireAuth, requirePermission('stock.transfer'), asyncHandler(inventoryController.transferStock));
router.post('/stock/allocate/fefo', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.allocateFefo));
router.post('/stock/reservations', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.createStockReservation));
router.get('/stock/reservations', authenticate, requireAuth, asyncHandler(inventoryController.listReservations));
router.post('/stock/reservations/:id/release', authenticate, requireAuth, requirePermission('stock.adjust'), asyncHandler(inventoryController.releaseReservation));
router.get('/stock/near-expiry', authenticate, requireAuth, asyncHandler(inventoryController.listNearExpiry));
router.get('/inventory', authenticate, requireAuth, asyncHandler(inventoryController.getInventorySummary));

export default router;
