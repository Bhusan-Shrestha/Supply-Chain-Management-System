import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { productController } from '../controllers/product.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/products', authenticate, requireAuth, asyncHandler(productController.list.bind(productController)));
router.post('/products', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.create.bind(productController)));
router.get('/products/:id', authenticate, requireAuth, asyncHandler(productController.getById.bind(productController)));
router.put('/products/:id', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.update.bind(productController)));
router.delete('/products/:id', authenticate, requireAuth, requirePermission('product.delete'), asyncHandler(productController.remove.bind(productController)));

router.get('/categories', authenticate, requireAuth, asyncHandler(productController.listCategories.bind(productController)));
router.post('/categories', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createCategory.bind(productController)));

router.get('/batches', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.listBatches.bind(productController)));
router.post('/batches', authenticate, requireAuth, requirePermission('batch.manage'), asyncHandler(productController.createBatch.bind(productController)));

router.get('/price-tiers', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.listPriceTiers.bind(productController)));
router.post('/price-tiers', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createPriceTier.bind(productController)));

router.get('/unit-conversions', authenticate, requireAuth, asyncHandler(productController.listUnitConversions.bind(productController)));
router.post('/unit-conversions', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createUnitConversion.bind(productController)));

router.post('/price-quote', authenticate, requireAuth, asyncHandler(productController.priceQuote.bind(productController)));
router.post('/convert-quantity', authenticate, requireAuth, asyncHandler(productController.convertQuantity.bind(productController)));
router.post('/price-for-quantity', authenticate, requireAuth, asyncHandler(productController.priceForQuantity.bind(productController)));
router.get('/batches/:id/trace', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.traceBatch.bind(productController)));

export default router;



