import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { shipmentController } from '../controllers/shipment.controller.js';
import { notificationController } from '../controllers/notification.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: any, res: any, next: any) => Promise<unknown>) {
  return (req: any, res: any, next: any) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/shipments', authenticate, requireAuth, asyncHandler(shipmentController.listShipments));
router.post('/shipments', authenticate, requireAuth, requirePermission('shipment.create'), asyncHandler(shipmentController.createShipment));
router.get('/shipments/:id', authenticate, requireAuth, asyncHandler(shipmentController.getShipment));
router.post('/shipments/:id/assign', authenticate, requireAuth, requirePermission('shipment.assign'), asyncHandler(shipmentController.assignShipment));
router.post('/shipments/:id/dispatch', authenticate, requireAuth, requirePermission('shipment.dispatch'), asyncHandler(shipmentController.dispatchShipment));
router.post('/shipments/:id/deliver', authenticate, requireAuth, requirePermission('shipment.deliver'), asyncHandler(shipmentController.deliverShipment));
router.post('/shipments/:id/return', authenticate, requireAuth, requirePermission('shipment.deliver'), asyncHandler(shipmentController.returnShipment));

router.post('/orders/:orderId/payments', authenticate, requireAuth, requirePermission('payment.record'), asyncHandler(shipmentController.recordPayment));
router.get('/orders/:orderId/payments', authenticate, requireAuth, asyncHandler(shipmentController.listPayments));
router.post('/orders/:orderId/payments/:paymentId/verify', authenticate, requireAuth, requirePermission('payment.confirm'), asyncHandler(shipmentController.verifyPayment));
router.get('/payments/proofs', authenticate, requireAuth, requirePermission('payment.upload_proof', 'payment.confirm', 'payment.view'), asyncHandler(shipmentController.listPaymentProofs));
router.post('/payments/:orderId/proof', authenticate, requireAuth, requirePermission('payment.upload_proof'), asyncHandler(shipmentController.submitPaymentProof));
router.post('/payments/:orderId/proof/:proofId/verify', authenticate, requireAuth, requirePermission('payment.confirm'), asyncHandler(shipmentController.verifyPaymentProof));

router.get('/chat/messages', authenticate, requireAuth, asyncHandler(notificationController.listChatMessages));
router.post('/chat/messages', authenticate, requireAuth, requirePermission('chat.use'), asyncHandler(notificationController.createChatMessage));

export default router;
