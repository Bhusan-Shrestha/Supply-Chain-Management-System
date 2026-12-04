import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { orderController } from '../controllers/order.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/orders', authenticate, requireAuth, asyncHandler(orderController.list.bind(orderController)));
router.get('/orders/seller', authenticate, requireAuth, asyncHandler(orderController.listBySeller.bind(orderController)));
router.get('/orders/buyer', authenticate, requireAuth, asyncHandler(orderController.listByBuyer.bind(orderController)));
router.get('/orders/:id', authenticate, requireAuth, asyncHandler(orderController.getById.bind(orderController)));
router.post('/orders', authenticate, requireAuth, requirePermission('order.create'), asyncHandler(orderController.create.bind(orderController)));
router.post('/orders/:id/approve', authenticate, requireAuth, requirePermission('order.approve'), asyncHandler(orderController.approve.bind(orderController)));
router.post('/orders/:id/reject', authenticate, requireAuth, requirePermission('order.reject'), asyncHandler(orderController.reject.bind(orderController)));
router.post('/orders/:id/cancel', authenticate, requireAuth, requirePermission('order.cancel'), asyncHandler(orderController.cancel.bind(orderController)));
router.post('/orders/:id/process', authenticate, requireAuth, requirePermission('order.process'), asyncHandler(orderController.process.bind(orderController)));
router.post('/orders/:id/receive', authenticate, requireAuth, requirePermission('order.receive'), asyncHandler(orderController.receive.bind(orderController)));
router.post('/orders/:id/complete', authenticate, requireAuth, requirePermission('order.process'), asyncHandler(orderController.complete.bind(orderController)));
router.post('/orders/:id/reopen', authenticate, requireAuth, requirePermission('order.cancel'), asyncHandler(orderController.reopen.bind(orderController)));

router.get('/cart', authenticate, requireAuth, asyncHandler(orderController.getCart.bind(orderController)));
router.post('/cart', authenticate, requireAuth, requirePermission('order.create'), asyncHandler(orderController.createCart.bind(orderController)));
router.post('/cart/lines', authenticate, requireAuth, requirePermission('order.create'), asyncHandler(orderController.addCartLine.bind(orderController)));
router.delete('/cart/lines/:productId', authenticate, requireAuth, asyncHandler(orderController.removeCartLine.bind(orderController)));
router.delete('/cart', authenticate, requireAuth, asyncHandler(orderController.clearCart.bind(orderController)));

router.post('/orders/:id/claims', authenticate, requireAuth, asyncHandler(orderController.createClaim.bind(orderController)));
router.get('/orders/:id/claims', authenticate, requireAuth, asyncHandler(orderController.listClaims.bind(orderController)));
router.post('/orders/:id/payments', authenticate, requireAuth, requirePermission('payment.record'), asyncHandler(orderController.recordPayment.bind(orderController)));
router.get('/orders/:id/payments', authenticate, requireAuth, asyncHandler(orderController.listPayments.bind(orderController)));
router.post('/orders/:id/payments/:paymentId/verify', authenticate, requireAuth, requirePermission('payment.confirm'), asyncHandler(orderController.verifyPayment.bind(orderController)));
router.post('/orders/:id/returns', authenticate, requireAuth, requirePermission('return.request'), asyncHandler(orderController.createReturnFromOrder.bind(orderController)));
router.post('/orders/:id/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(orderController.createCreditNoteFromOrder.bind(orderController)));
router.get('/orders/:id/credit-notes', authenticate, requireAuth, requirePermission('credit.manage'), asyncHandler(orderController.listCreditNotesByOrder.bind(orderController)));

export default router;



