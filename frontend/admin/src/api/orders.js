import adminApi from "../utils/api";

/**
 * fetchOrders
 * params: { page, limit, status, q, from, to }
 * Expected response:
 *  - { data: [...], meta: { total, page, limit } }
 *  OR
 *  - array [...]
 */
export const fetchOrders = async ({ page = 1, limit = 20, status, q, from, to } = {}) => {
    const params = { page, limit };
    if (status) params.status = status;
    if (q) params.q = q;
    if (from) params.from = from;
    if (to) params.to = to;

    const res = await adminApi.get("/orders", { params });
    return res.data;
};

export const fetchOrder = async (id) => {
    if (!id) throw new Error("fetchOrder: id is required");
    const res = await adminApi.get(`/orders/${id}`);
    return res.data;
};

/**
 * updateOrderStatus
 * body: { status: "..." }
 */
export const updateOrderStatus = async (id, status) => {
    if (!id) throw new Error("updateOrderStatus: id is required");
    if (!status) throw new Error("updateOrderStatus: status is required");
    const res = await adminApi.patch(`/orders/${id}/status`, { status });
    return res.data;
};

export const deleteOrder = async (id) => {
    if (!id) throw new Error("deleteOrder: id is required");
    const res = await adminApi.delete(`/orders/${id}`);
    return res.data;
};
