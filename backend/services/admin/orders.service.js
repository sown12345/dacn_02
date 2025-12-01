// services/admin/orders.service.js
import { prisma } from '../../configs/prisma.js';
import { assertTransition } from '../../helpers/orderState.js'; // nếu bạn có helper này

function toPositiveInt(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) && Number.isInteger(n) && n > 0 ? n : fallback;
}

function ensureId(id) {
    if (id === undefined || id === null) return null;
    // if numeric-like, cast to Number; if UUID you should adapt
    if (typeof id === 'string' && /^\d+$/.test(id)) return Number(id);
    return id;
}

/**
 * Create order (admin)
 * payload: { customerId?, fullName?, email?, phone?, address?, shippingFee?, paymentMethod?, orderItems: [{ productItemId, quantity, price, discount? }], ... }
 */
export async function create(payload = {}, options = {}) {
    const { actorId = null } = options;
    const { orderItems = [], ...orderData } = payload;

    // simple customer info validation
    if (!orderData.customerId && !orderData.fullName && !orderData.email) {
        const e = new Error('Missing customer information: provide customerId or fullName/email');
        e.status = 400;
        throw e;
    }

    // validate & sanitize items: schema requires productItemId non-null
    const items = (orderItems || []).map((it, idx) => {
        if (!it.productItemId) {
            const e = new Error(`orderItems[${idx}].productItemId is required`);
            e.status = 400;
            throw e;
        }
        return {
            productItemId: ensureId(it.productItemId),
            quantity: toPositiveInt(it.quantity, 1),
            price: it.price != null ? Number(it.price) : 0,
            discount: it.discount != null ? Number(it.discount) : undefined
        };
    });

    try {
        const created = await prisma.$transaction(async (tx) => {
            const o = await tx.order.create({
                data: {
                    ...orderData,
                    status: orderData.status ?? 'WAIT_CONFIRMATION',
                    items: {
                        create: items
                    }
                },
                include: {
                    items: {
                        include: {
                            productItem: true
                        }
                    }
                }
            });

            // optional: audit table not present in schema — skip or add if you need
            return o;
        });

        return created;
    } catch (err) {
        console.error('orders.service.create error:', err?.stack || err);
        throw err;
    }
}

/**
 * List orders (pagination + filters)
 * q: { page, limit, status, q, sortBy, order, from, to }
 */
export async function list(q = {}) {
    const page = toPositiveInt(q.page, 1);
    const limit = toPositiveInt(q.limit, 20);
    const skip = (page - 1) * limit;

    const where = { deleted: false };

    if (q.status) where.status = q.status;

    if (q.from || q.to) {
        where.createdAt = {};
        if (q.from) {
            const fromDate = new Date(q.from);
            if (!Number.isNaN(fromDate.getTime())) where.createdAt.gte = fromDate;
        }
        if (q.to) {
            const toDate = new Date(q.to);
            if (!Number.isNaN(toDate.getTime())) where.createdAt.lte = toDate;
        }
        // remove createdAt if empty
        if (Object.keys(where.createdAt).length === 0) delete where.createdAt;
    }

    if (q.q) {
        const term = String(q.q).trim();
        if (term.length > 0) {
            where.OR = [
                { id: !Number.isNaN(Number(term)) ? Number(term) : undefined },
                { fullName: { contains: term, mode: 'insensitive' } },
                { email: { contains: term, mode: 'insensitive' } },
                { phone: { contains: term, mode: 'insensitive' } }
            ].filter(Boolean);
        }
    }

    const sortBy = q.sortBy || 'createdAt';
    const order = (q.order || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';

    try {
        // count + find
        const [total, items] = await Promise.all([
            prisma.order.count({ where }),
            prisma.order.findMany({
                where,
                orderBy: { [sortBy]: order },
                skip,
                take: limit,
                include: {
                    items: {
                        include: {
                            productItem: true
                        }
                    },
                    customer: true
                }
            })
        ]);

        return { total, page, limit, items };
    } catch (err) {
        console.error('orders.service.list error:', err?.stack || err);
        throw err;
    }
}

/**
 * GET detail
 */
export async function detail(id) {
    const _id = ensureId(id);
    if (_id === null) {
        const e = new Error('Missing id');
        e.status = 400;
        throw e;
    }
    try {
        const order = await prisma.order.findUnique({
            where: { id: _id },
            include: {
                items: {
                    include: { productItem: true }
                },
                customer: true
            }
        });
        if (!order) {
            const e = new Error('Order not found');
            e.status = 404;
            throw e;
        }
        return order;
    } catch (err) {
        console.error('orders.service.detail error:', err?.stack || err);
        throw err;
    }
}

/**
 * Update order (admin) - generic fields (not status)
 */
export async function update(id, updateFields = {}, options = {}) {
    const _id = ensureId(id);
    const { actorId = null } = options;
    if (_id === null) {
        const e = new Error('Missing id');
        e.status = 400;
        throw e;
    }

    // do not allow status here
    if (updateFields.status) delete updateFields.status;

    try {
        const existing = await prisma.order.findUnique({ where: { id: _id } });
        if (!existing) {
            const e = new Error('Order not found');
            e.status = 404;
            throw e;
        }

        const updated = await prisma.order.update({
            where: { id: _id },
            data: updateFields
        });

        // optional: audit if you implemented
        return updated;
    } catch (err) {
        console.error('orders.service.update error:', err?.stack || err);
        throw err;
    }
}

/**
 * Change order status (use assertTransition if present)
 * options: { actorId, actorRole, reason }
 */
export async function changeStatus(id, newStatus, options = {}) {
    const _id = ensureId(id);
    if (_id === null) {
        const e = new Error('Missing id');
        e.status = 400;
        throw e;
    }
    if (!newStatus) {
        const e = new Error('Missing status');
        e.status = 400;
        throw e;
    }

    try {
        const order = await prisma.order.findUnique({ where: { id: _id } });
        if (!order) {
            const e = new Error('Order not found');
            e.status = 404;
            throw e;
        }

        // optional: check transition rules (if assertTransition exists)
        try {
            if (typeof assertTransition === 'function') {
                assertTransition(order.status, newStatus);
            }
        } catch (transitionErr) {
            const e = new Error(transitionErr.message || 'Invalid status transition');
            e.status = 400;
            throw e;
        }

        const updated = await prisma.order.update({
            where: { id: _id },
            data: { status: newStatus }
        });

        // optional: audit not implemented in schema
        return updated;
    } catch (err) {
        console.error('orders.service.changeStatus error:', err?.stack || err);
        throw err;
    }
}

/**
 * Remove order (admin)
 */
export async function remove(id) {
    const _id = ensureId(id);
    if (_id === null) {
        const e = new Error('Missing id');
        e.status = 400;
        throw e;
    }

    try {
        // prisma will cascade delete order.items thanks to schema
        const removed = await prisma.order.delete({ where: { id: _id } });
        return removed;
    } catch (err) {
        console.error('orders.service.remove error:', err?.stack || err);
        throw err;
    }
}
