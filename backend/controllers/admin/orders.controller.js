import * as service from '../../services/admin/orders.service.js';

/**
 * GET /admin/orders
 */
export async function list(req, res, next) {
    try {
        const q = {
            page: Number(req.query.page) || 1,
            limit: Number(req.query.limit) || 20,
            status: req.query.status,
            q: req.query.q,
            sortBy: req.query.sortBy || 'createdAt',
            order: req.query.order || 'desc'
        };

        const result = await service.list(q);
        return res.status(200).json(result);
    } catch (err) {
        next(err);
    }
}

/**
 * GET /admin/orders/:id
 */
export async function detail(req, res, next) {
    try {
        const { id } = req.params;
        const order = await service.detail(id);
        return res.status(200).json(order);
    } catch (err) {
        next(err);
    }
}

/**
 * POST /admin/orders
 * Body: order payload (admin tạo đơn)
 */
export async function create(req, res, next) {
    try {
        const payload = req.body || {};
        const actorId = req.user?.id || null;

        const created = await service.create(payload, { actorId });
        return res.status(201).json({ success: true, order: created });
    } catch (err) {
        next(err);
    }
}

/**
 * PUT /admin/orders/:id
 * Body: fields to update (không dùng để đổi status — dùng changeStatus)
 */
export async function update(req, res, next) {
    try {
        const { id } = req.params;
        const payload = req.body || {};
        const actorId = req.user?.id || null;

        const updated = await service.update(id, payload, { actorId });
        return res.status(200).json({ success: true, order: updated });
    } catch (err) {
        next(err);
    }
}

/**
 * PATCH /admin/orders/:id/status
 * body: { status: 'SHIPPED', reason?: '...' }
 */
export async function changeStatus(req, res, next) {
    try {
        const { id } = req.params;
        const { status, reason } = req.body;

        if (!status) {
            const e = new Error('Missing status');
            e.status = 400;
            throw e;
        }

        const actorId = req.user?.id || null; // assumes auth middleware populates req.user
        const updated = await service.changeStatus(id, status, { actorId, actorRole: 'admin', reason });
        return res.status(200).json({ success: true, order: updated });
    } catch (err) {
        next(err);
    }
}

/**
 * DELETE /admin/orders/:id
 */
export async function remove(req, res, next) {
    try {
        const { id } = req.params;
        const removed = await service.remove(id);
        return res.status(200).json({ success: true, removed });
    } catch (err) {
        next(err);
    }
}
