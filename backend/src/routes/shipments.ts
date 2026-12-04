import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { authenticate, requireAuth, requirePermission } from '../middleware/auth.js';
import { shipmentController } from '../controllers/shipment.controller.js';

const router: Router = Router();

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res, next)).catch(next);
}

router.get('/shipments', authenticate, requireAuth, asyncHandler(shipmentController.listShipments.bind(shipmentController)));
router.post('/shipments', authenticate, requireAuth, requirePermission('shipment.create'), asyncHandler(shipmentController.createShipment.bind(shipmentController)));
router.get('/shipments/:id', authenticate, requireAuth, asyncHandler(shipmentController.getShipment.bind(shipmentController)));
router.post('/shipments/:id/assign', authenticate, requireAuth, requirePermission('shipment.assign'), asyncHandler(shipmentController.assignShipment.bind(shipmentController)));
router.post('/shipments/:id/dispatch', authenticate, requireAuth, requirePermission('shipment.dispatch'), asyncHandler(shipmentController.dispatchShipment.bind(shipmentController)));
router.post('/shipments/:id/deliver', authenticate, requireAuth, requirePermission('shipment.deliver'), asyncHandler(shipmentController.deliverShipment.bind(shipmentController)));
router.post('/shipments/:id/return', authenticate, requireAuth, requirePermission('shipment.deliver'), asyncHandler(shipmentController.returnShipment.bind(shipmentController)));

router.get('/payments/proofs', authenticate, requireAuth, requirePermission('payment.upload_proof', 'payment.confirm', 'payment.view'), asyncHandler(shipmentController.listPaymentProofs.bind(shipmentController)));
router.post('/payments/:orderId/proof', authenticate, requireAuth, requirePermission('payment.upload_proof'), asyncHandler(shipmentController.submitPaymentProof.bind(shipmentController)));
router.post('/payments/:orderId/proof/:proofId/verify', authenticate, requireAuth, requirePermission('payment.confirm'), asyncHandler(shipmentController.verifyPaymentProof.bind(shipmentController)));

export default router;



