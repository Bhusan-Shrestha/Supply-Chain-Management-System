import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { productController } from '../controllers/product.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/products', authenticate, requireAuth, asyncHandler(productController.list));
router.post('/products', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.create));
router.get('/products/:id', authenticate, requireAuth, asyncHandler(productController.getById));
router.put('/products/:id', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.update));
router.delete('/products/:id', authenticate, requireAuth, requirePermission('product.delete'), asyncHandler(productController.remove));

router.get('/categories', authenticate, requireAuth, asyncHandler(productController.listCategories));
router.post('/categories', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createCategory));

router.get('/batches', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.listBatches));
router.post('/batches', authenticate, requireAuth, requirePermission('batch.manage'), asyncHandler(productController.createBatch));

router.get('/price-tiers', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.listPriceTiers));
router.post('/price-tiers', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createPriceTier));

router.get('/unit-conversions', authenticate, requireAuth, asyncHandler(productController.listUnitConversions));
router.post('/unit-conversions', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createUnitConversion));

router.post('/price-quote', authenticate, requireAuth, asyncHandler(productController.priceQuote));
router.post('/convert-quantity', authenticate, requireAuth, asyncHandler(productController.convertQuantity));
router.post('/price-for-quantity', authenticate, requireAuth, asyncHandler(productController.priceForQuantity));
router.get('/batches/:id/trace', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.traceBatch));

export default router;
