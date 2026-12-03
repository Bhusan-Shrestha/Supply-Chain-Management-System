import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { orderController } from '../controllers/order.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/orders', authenticate, requireAuth, asyncHandler(orderController.list));
router.get('/orders/seller', authenticate, requireAuth, asyncHandler(orderController.listBySeller));
router.get('/orders/buyer', authenticate, requireAuth, asyncHandler(orderController.listByBuyer));
router.get('/orders/:id', authenticate, requireAuth, asyncHandler(orderController.getById));
router.post('/orders', authenticate, requireAuth, requirePermission('order.create'), asyncHandler(orderController.create));
router.post('/orders/:id/approve', authenticate, requireAuth, requirePermission('order.approve'), asyncHandler(orderController.approve));
router.post('/orders/:id/reject', authenticate, requireAuth, requirePermission('order.reject'), asyncHandler(orderController.reject));
router.post('/orders/:id/cancel', authenticate, requireAuth, requirePermission('order.cancel'), asyncHandler(orderController.cancel));
router.post('/orders/:id/process', authenticate, requireAuth, requirePermission('order.process'), asyncHandler(orderController.process));
router.post('/orders/:id/receive', authenticate, requireAuth, requirePermission('order.receive'), asyncHandler(orderController.receive));
router.post('/orders/:id/complete', authenticate, requireAuth, requirePermission('order.process'), asyncHandler(orderController.complete));
router.post('/orders/:id/reopen', authenticate, requireAuth, requirePermission('order.cancel'), asyncHandler(orderController.reopen));

router.get('/cart', authenticate, requireAuth, asyncHandler(orderController.getCart));
router.post('/cart', authenticate, requireAuth, requirePermission('order.create'), asyncHandler(orderController.createCart));
router.post('/cart/lines', authenticate, requireAuth, requirePermission('order.create'), asyncHandler(orderController.addCartLine));
router.delete('/cart/lines/:productId', authenticate, requireAuth, asyncHandler(orderController.removeCartLine));
router.delete('/cart', authenticate, requireAuth, asyncHandler(orderController.clearCart));

router.post('/orders/:id/claims', authenticate, requireAuth, asyncHandler(orderController.createClaim));
router.get('/orders/:id/claims', authenticate, requireAuth, asyncHandler(orderController.listClaims));
router.post('/orders/:id/payments', authenticate, requireAuth, requirePermission('payment.record'), asyncHandler(orderController.recordPayment));
router.get('/orders/:id/payments', authenticate, requireAuth, asyncHandler(orderController.listPayments));
router.post('/orders/:id/payments/:paymentId/verify', authenticate, requireAuth, requirePermission('payment.confirm'), asyncHandler(orderController.verifyPayment));
router.post('/orders/:id/returns', authenticate, requireAuth, requirePermission('return.request'), asyncHandler(orderController.createReturnFromOrder));
router.post('/orders/:id/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(orderController.createCreditNoteFromOrder));
router.get('/orders/:id/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(orderController.listCreditNotesByOrder));

export default router;
