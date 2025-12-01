import React, { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { fetchOrders, fetchOrder, updateOrderStatus, deleteOrder } from "../api/orders";
import OrderDetailModal from "../components/OrderDetailModal";

const DEFAULT_LIMIT = 20;
const STATUS_OPTIONS = [
    { value: "", label: "Tất cả trạng thái" },
    { value: "WAIT_CONFIRMATION", label: "Chờ xác nhận" },
    { value: "CONFIRMED", label: "Đã xác nhận" },
    { value: "PAID", label: "Đã thanh toán" },
    { value: "FULFILLING", label: "Đang xử lý" },
    { value: "SHIPPED", label: "Đã gửi" },
    { value: "DELIVERED", label: "Hoàn thành" },
    { value: "RETURNED", label: "Trả hàng" },
    { value: "CANCELLED", label: "Đã huỷ" },
];

export default function Orders() {
    const [orders, setOrders] = useState([]);
    const [meta, setMeta] = useState({ total: 0, page: 1, limit: DEFAULT_LIMIT });
    const [page, setPage] = useState(1);
    const [limit] = useState(DEFAULT_LIMIT);
    const [loadingList, setLoadingList] = useState(false);
    const [detailLoading, setDetailLoading] = useState(false);
    const [filters, setFilters] = useState({ status: "", q: "", from: "", to: "" });

    const [selectedOrder, setSelectedOrder] = useState(null);
    const [detailOpen, setDetailOpen] = useState(false);

    // per-order action loading map { orderId: boolean }
    const [actionLoadingMap, setActionLoadingMap] = useState({});
    const [errorMsg, setErrorMsg] = useState("");

    // keep latest abort controller ref to cancel inflight list fetches
    const listAbortRef = useRef(null);

    // Normalize server response to { total, page, limit, items }
    const normalizeListResponse = (resp, pageRequested, limitUsed) => {
        if (!resp) return { total: 0, page: pageRequested, limit: limitUsed, items: [] };
        if (Array.isArray(resp)) {
            return { total: resp.length, page: pageRequested, limit: limitUsed, items: resp };
        }
        // handle { total, page, limit, items } or { meta: { total, page, limit }, data: [] } shapes
        if (resp.items || resp.data) {
            const items = resp.items ?? resp.data ?? [];
            const total = resp.total ?? resp.meta?.total ?? items.length;
            const p = resp.page ?? resp.meta?.page ?? pageRequested;
            const l = resp.limit ?? resp.meta?.limit ?? limitUsed;
            return { total, page: p, limit: l, items };
        }
        // fallback
        return { total: resp.total ?? 0, page: pageRequested, limit: limitUsed, items: resp.items ?? [] };
    };

    const load = useCallback(
        async (p = 1) => {
            // cancel previous
            if (listAbortRef.current) {
                try { listAbortRef.current.abort(); } catch (e) { }
            }
            const ac = new AbortController();
            listAbortRef.current = ac;

            setLoadingList(true);
            setErrorMsg("");
            try {
                const resp = await fetchOrders({
                    page: p,
                    limit,
                    status: filters.status || undefined,
                    q: filters.q || undefined,
                    from: filters.from || undefined,
                    to: filters.to || undefined,
                    signal: ac.signal, // if your api helper supports AbortController; if not, ignore
                });

                const normalized = normalizeListResponse(resp, p, limit);
                setOrders(normalized.items);
                setMeta({ total: normalized.total, page: normalized.page, limit: normalized.limit });
                setPage(normalized.page);
            } catch (err) {
                if (err.name === "AbortError") {
                    // fetch aborted — ignore
                } else {
                    console.error("load orders error:", err);
                    setErrorMsg(err?.response?.data?.message ?? err.message ?? "Lỗi khi tải đơn hàng");
                }
            } finally {
                setLoadingList(false);
            }
        },
        [filters, limit]
    );

    // reset to page 1 when filters change, then load page 1
    useEffect(() => {
        setPage(1);
        load(1);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filters.status, filters.q, filters.from, filters.to]);

    // load when page changes
    useEffect(() => {
        load(page);
    }, [load, page]);

    // detail fetch
    const openDetail = async (id) => {
        setErrorMsg("");
        setDetailLoading(true);
        try {
            const data = await fetchOrder(id);
            setSelectedOrder(data);
            setDetailOpen(true);
        } catch (err) {
            console.error("openDetail error:", err);
            setErrorMsg(err?.response?.data?.message ?? err.message ?? "Không thể tải chi tiết đơn");
        } finally {
            setDetailLoading(false);
        }
    };

    // helper to mark single-order action loading
    const setOrderActionLoading = (orderId, val) => {
        setActionLoadingMap(prev => ({ ...prev, [orderId]: val }));
    };

    // basic allowed transitions client-side (best-effort)
    const allowedTransitions = {
        WAIT_CONFIRMATION: ["CONFIRMED", "CANCELLED"],
        CONFIRMED: ["PAID", "FULFILLING", "CANCELLED"],
        PAID: ["FULFILLING", "CANCELLED"],
        FULFILLING: ["SHIPPED", "CANCELLED"],
        SHIPPED: ["DELIVERED", "RETURNED"],
        DELIVERED: [],
        RETURNED: [],
        CANCELLED: [],
    };

    const handleChangeStatus = async (id, newStatus) => {
        if (!newStatus) return;
        // avoid duplicate
        if (actionLoadingMap[id]) return;

        // find order to check local allowed transitions (optional)
        const order = orders.find(o => String(o.id) === String(id)) || selectedOrder;
        if (order) {
            const current = order.status;
            const allowed = allowedTransitions[current] ?? [];
            // If newStatus not allowed, still call backend but warn user
            if (!allowed.includes(newStatus)) {
                if (!window.confirm(`Chuyển từ ${current} → ${newStatus} có thể không hợp lệ. Tiếp tục?`)) return;
            }
        }

        setOrderActionLoading(id, true);
        setErrorMsg("");
        try {
            await updateOrderStatus(id, newStatus);
            // refresh list and detail
            await load(page);
            if (selectedOrder?.id === id) {
                const upd = await fetchOrder(id);
                setSelectedOrder(upd);
            }
        } catch (err) {
            console.error("changeStatus error:", err);
            setErrorMsg(err?.response?.data?.message ?? err.message ?? "Không thể đổi trạng thái");
        } finally {
            setOrderActionLoading(id, false);
        }
    };

    const handleDelete = async (id) => {
        if (!window.confirm("Bạn có chắc muốn xóa đơn hàng này?")) return;
        if (actionLoadingMap[id]) return;
        setOrderActionLoading(id, true);
        setErrorMsg("");
        try {
            await deleteOrder(id);
            await load(page);
            if (selectedOrder?.id === id) {
                setSelectedOrder(null);
                setDetailOpen(false);
            }
        } catch (err) {
            console.error("deleteOrder error:", err);
            setErrorMsg(err?.response?.data?.message ?? err.message ?? "Không thể xóa đơn");
        } finally {
            setOrderActionLoading(id, false);
        }
    };

    const totalPages = useMemo(() => Math.max(1, Math.ceil((meta.total || 0) / (meta.limit || limit))), [meta, limit]);

    return (
        <div className="p-4">
            <div className="flex items-center justify-between mb-4">
                <h1 className="text-2xl font-semibold">Quản lý Đơn hàng</h1>
            </div>

            <div className="mb-4 grid grid-cols-12 gap-2">
                <input
                    className="col-span-4 border p-2 rounded"
                    placeholder="Tìm mã đơn / tên / phone / email"
                    value={filters.q}
                    onChange={(e) => setFilters(f => ({ ...f, q: e.target.value }))}
                />
                <select className="col-span-2 border p-2 rounded" value={filters.status} onChange={(e) => setFilters(f => ({ ...f, status: e.target.value }))}>
                    {STATUS_OPTIONS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>

                <input type="date" className="col-span-2 border p-2 rounded" value={filters.from} onChange={(e) => setFilters(f => ({ ...f, from: e.target.value }))} />
                <input type="date" className="col-span-2 border p-2 rounded" value={filters.to} onChange={(e) => setFilters(f => ({ ...f, to: e.target.value }))} />

                <div className="col-span-2 flex gap-2">
                    <button
                        className="px-4 py-2 bg-gray-800 text-white rounded"
                        onClick={() => { setPage(1); load(1); }}
                        disabled={loadingList}
                    >
                        Lọc
                    </button>
                    <button className="px-4 py-2 border rounded" onClick={() => { setFilters({ status: "", q: "", from: "", to: "" }); }}>
                        Reset
                    </button>
                </div>
            </div>

            {errorMsg && <div className="mb-3 text-sm text-red-700">{errorMsg}</div>}

            <div className="overflow-auto border rounded">
                <table className="min-w-full">
                    <thead className="bg-gray-100 text-left">
                        <tr>
                            <th className="p-2">Mã</th>
                            <th className="p-2">Khách hàng</th>
                            <th className="p-2">Tổng tiền</th>
                            <th className="p-2">Thanh toán</th>
                            <th className="p-2">Trạng thái</th>
                            <th className="p-2">Ngày tạo</th>
                            <th className="p-2">Hành động</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loadingList ? (
                            <tr><td colSpan={7} className="p-4">Đang tải...</td></tr>
                        ) : orders.length === 0 ? (
                            <tr><td colSpan={7} className="p-4">Không có đơn hàng</td></tr>
                        ) : orders.map(o => {
                            const created = o.createdAt || o.created_at || o.created || "";
                            const customer = o.user || o.customer || { name: o.customerName || `${o.customerEmail || ""}` };
                            const id = String(o.id);
                            const actionLoading = !!actionLoadingMap[id];
                            return (
                                <tr key={id} className="border-t">
                                    <td className="p-2">{o.code ?? o.id}</td>
                                    <td className="p-2">{customer?.name ?? customer?.email ?? "-"}</td>
                                    <td className="p-2">{typeof o.total === "number" ? o.total.toLocaleString() : o.total ?? "-"}</td>
                                    <td className="p-2">{o.paymentMethod ?? (o.payment?.method) ?? "-"}</td>
                                    <td className="p-2">{o.status ?? "-"}</td>
                                    <td className="p-2">{created ? new Date(created).toLocaleString() : "-"}</td>
                                    <td className="p-2">
                                        <button className="mr-2 px-2 py-1 border rounded" onClick={() => openDetail(o.id)} disabled={detailLoading}>Xem</button>

                                        <select
                                            className="px-2 py-1 border rounded"
                                            value=""
                                            onChange={(e) => handleChangeStatus(o.id, e.target.value)}
                                            disabled={actionLoading}
                                        >
                                            <option value="">Thao tác</option>
                                            {/* Only show a sensible subset — you can further filter by current status */}
                                            <option value="CONFIRMED">Xác nhận</option>
                                            <option value="PAID">Đã thanh toán</option>
                                            <option value="FULFILLING">Đang xử lý</option>
                                            <option value="SHIPPED">Đã gửi</option>
                                            <option value="DELIVERED">Hoàn thành</option>
                                            <option value="CANCELLED">Hủy</option>
                                        </select>

                                        <button className="ml-2 px-2 py-1 text-red-700" onClick={() => handleDelete(o.id)} disabled={actionLoading}>Xóa</button>
                                        {actionLoading && <span className="ml-2 text-sm">...</span>}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <div className="mt-3 flex items-center justify-between">
                <div>Hiển thị {orders.length} / {meta.total} đơn</div>
                <div className="flex items-center gap-2">
                    <button className="px-3 py-1 border rounded" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1 || loadingList}>Prev</button>
                    <span>Trang {page} / {totalPages}</span>
                    <button className="px-3 py-1 border rounded" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages || loadingList}>Next</button>
                </div>
            </div>

            {detailOpen && selectedOrder && (
                <OrderDetailModal
                    order={selectedOrder}
                    loading={detailLoading}
                    onClose={() => { setDetailOpen(false); setSelectedOrder(null); load(page); }}
                    onChangeStatus={handleChangeStatus}
                />
            )}
        </div>
    );
}
