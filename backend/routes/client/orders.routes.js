import { Router } from 'express';
import * as c from '../../controllers/client/orders.controller.js';
import { requireAuth } from '../../middlewares/auth.js';
import { vnpayCheckout } from "../../controllers/client/payments.controller.js";
const router = Router();

router.get('/', requireAuth, c.list);
router.get('/:id', requireAuth, c.detail);
router.post('/', requireAuth, c.create);
router.post('/:id/cancel', requireAuth, c.cancel);
router.post("/vnpay-checkout", requireAuth, vnpayCheckout);

export default router;
