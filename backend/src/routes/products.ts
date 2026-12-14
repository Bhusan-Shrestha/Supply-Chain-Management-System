import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { requireUuidParams } from '../middleware/params.js';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { productController } from '../controllers/product.controller.js';

const router: Router = Router();
requireUuidParams(router, 'id', 'imageId', 'productId');

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/products', authenticate, requireAuth, asyncHandler(productController.list.bind(productController)));
router.post('/products', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.create.bind(productController)));
router.get('/products/:id', authenticate, requireAuth, asyncHandler(productController.getById.bind(productController)));
router.put('/products/:id', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.update.bind(productController)));
router.delete('/products/:id', authenticate, requireAuth, requirePermission('product.delete'), asyncHandler(productController.remove.bind(productController)));

router.get('/item-types', authenticate, requireAuth, asyncHandler(productController.listItemTypes.bind(productController)));
router.post('/item-types', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createItemType.bind(productController)));
router.delete('/item-types/:id', authenticate, requireAuth, requirePermission('product.delete'), asyncHandler(productController.removeItemType.bind(productController)));

router.get('/categories', authenticate, requireAuth, asyncHandler(productController.listCategories.bind(productController)));
router.post('/categories', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createCategory.bind(productController)));

router.put('/categories/:id', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.updateCategory.bind(productController)));
router.delete('/categories/:id', authenticate, requireAuth, requirePermission('product.delete'), asyncHandler(productController.removeCategory.bind(productController)));
router.put('/price-tiers/:id', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.updatePriceTier.bind(productController)));
router.delete('/price-tiers/:id', authenticate, requireAuth, requirePermission('product.delete'), asyncHandler(productController.removePriceTier.bind(productController)));
router.put('/batches/:id', authenticate, requireAuth, requirePermission('batch.manage'), asyncHandler(productController.updateBatch.bind(productController)));
router.delete('/batches/:id', authenticate, requireAuth, requirePermission('batch.manage'), asyncHandler(productController.removeBatch.bind(productController)));

router.get('/batches', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.listBatches.bind(productController)));
router.post('/batches', authenticate, requireAuth, requirePermission('batch.manage'), asyncHandler(productController.createBatch.bind(productController)));

router.get('/price-tiers', authenticate, requireAuth, requirePermission('product.view'), asyncHandler(productController.listPriceTiers.bind(productController)));
router.post('/price-tiers', authenticate, requireAuth, requirePermission('product.create'), asyncHandler(productController.createPriceTier.bind(productController)));


// Product images (max 2 per product)
router.get('/products/:productId/images', authenticate, requireAuth, asyncHandler(productController.listProductImages.bind(productController)));
router.post('/products/:productId/images', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.createProductImage.bind(productController)));
router.delete('/products/images/:imageId', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.deleteProductImage.bind(productController)));
router.post('/products/images/:imageId/primary', authenticate, requireAuth, requirePermission('product.update'), asyncHandler(productController.setPrimaryProductImage.bind(productController)));

export default router;
