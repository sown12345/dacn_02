import { Router } from 'express';
import * as cModule from '../../controllers/admin/orders.controller.js';
import { requireAdmin } from '../../middlewares/adminAuth.js';
import { requirePerm } from '../../helpers/permGuard.js';
import { PERMS } from '../../helpers/perms.js';

const router = Router();

// normalize controller module: prefer default export if present, else namespace
const c = cModule && cModule.default ? cModule.default : cModule;

// helper to assert handler is function (fail fast with clearer message)
function handler(fn, name) {
    if (typeof fn !== 'function') {
        throw new TypeError(
            `Controller handler "${name}" is not a function. Check exports in controllers/admin/orders.controller.js`
        );
    }
    return fn;
}

router.use(requireAdmin);

router.get('/', requirePerm(PERMS.ORDER_READ), handler(c.list, 'list'));
router.get('/:id', requirePerm(PERMS.ORDER_READ), handler(c.detail, 'detail'));

router.post('/', requirePerm(PERMS.ORDER_WRITE), handler(c.create, 'create'));
router.put('/:id', requirePerm(PERMS.ORDER_WRITE), handler(c.update, 'update'));
router.delete('/:id', requirePerm(PERMS.ORDER_WRITE), handler(c.remove, 'remove'));

router.patch('/:id/status', requirePerm(PERMS.ORDER_WRITE), handler(c.changeStatus, 'changeStatus'));

export default router;
