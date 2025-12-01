import React, { useMemo, useState } from "react";

export default function OrderDetailModal({ order, onClose, onChangeStatus }) {
    const [localStatus, setLocalStatus] = useState(order?.status ?? "");
    const [loading, setLoading] = useState(false);
    const [err, setErr] = useState("");

    const allowedNext = useMemo(() => {
        const map = {
            WAIT_CONFIRMATION: ["CONFIRMED", "CANCELLED"],
            CONFIRMED: ["PAID", "CANCELLED"],
            PAID: ["FULFILLING", "CANCELLED"],
            FULFILLING: ["SHIPPED"],
            SHIPPED: ["DELIVERED"],
            DELIVERED: ["RETURNED"],
            // CANCELLED/RETURNED: no next
        };
        return map[order?.status] || [];
    }, [order]);

    const handleApply = async () => {
        if (!localStatus || localStatus === order.status) return;
        setLoading(true);
        setErr("");
        try {
            await onChangeStatus(order.id, localStatus);
        } catch (e) {
            console.error(e);
            setErr(e?.response?.data?.message ?? e.message ?? "Lỗi khi thay đổi trạng thái");
        } finally {
            setLoading(false);
        }
    };

    if (!order) return null;

    const customer = order.customer || {
        name: order.customerName || "",
        phone: order.customerPhone || "",
        email: order.customerEmail || ""
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40">
            <div className="bg-white rounded-lg w-11/12 max-w-4xl p-4 shadow-lg">
                <div className="flex items-center justify-between mb-3">
                    <h2 className="text-lg font-semibold">Chi tiết đơn: {order.code ?? order.id}</h2>
                    <div className="flex items-center gap-2">
                        <select className="border p-1 rounded" value={localStatus} onChange={(e) => setLocalStatus(e.target.value)}>
                            <option value={order.status}>{order.status}</option>
                            {allowedNext.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <button className="px-3 py-1 bg-blue-600 text-white rounded" onClick={handleApply} disabled={loading || localStatus === order.status}>Áp dụng</button>
                        <button className="px-3 py-1 border rounded" onClick={onClose}>Đóng</button>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <h3 className="font-semibold mb-2">Thông tin khách hàng</h3>
                        <div><strong>Tên:</strong> {customer.name}</div>
                        <div><strong>Phone:</strong> {customer.phone ?? "-"}</div>
                        <div><strong>Email:</strong> {customer.email ?? "-"}</div>
                        <div><strong>Địa chỉ:</strong> {order.address ?? order.shippingAddress ?? "-"}</div>
                    </div>

                    <div>
                        <h3 className="font-semibold mb-2">Tổng quan đơn</h3>
                        <div><strong>Tổng tiền:</strong> {typeof order.total === "number" ? order.total.toLocaleString() : order.total}</div>
                        <div><strong>Thanh toán:</strong> {order.paymentMethod ?? "-"}</div>
                        <div><strong>Trạng thái:</strong> {order.status}</div>
                        <div><strong>Ngày tạo:</strong> {order.createdAt ? new Date(order.createdAt).toLocaleString() : (order.created_at ? new Date(order.created_at).toLocaleString() : "-")}</div>
                    </div>
                </div>

                <div className="mt-4">
                    <h3 className="font-semibold mb-2">Sản phẩm</h3>
                    <div className="overflow-auto max-h-60 border rounded">
                        <table className="min-w-full">
                            <thead className="bg-gray-100">
                                <tr>
                                    <th className="p-2 text-left">Sản phẩm</th>
                                    <th className="p-2">Biến thể</th>
                                    <th className="p-2">Giá</th>
                                    <th className="p-2">Số lượng</th>
                                    <th className="p-2">Thành tiền</th>
                                </tr>
                            </thead>
                            <tbody>
                                {(order.items || order.orderItems || []).map(it => {
                                    const pi = it.productItem || it.product || it;
                                    const title = pi?.title || pi?.name || it.productTitle || "Sản phẩm";
                                    const unit = pi?.price ?? it.price ?? 0;
                                    const qty = it.quantity ?? it.qty ?? 1;
                                    return (
                                        <tr key={String(it.id)} className="border-t">
                                            <td className="p-2">{title}</td>
                                            <td className="p-2">{(pi?.size ? `Size: ${pi.size}` : "")} {(pi?.color ? ` / ${pi.color}` : "")}</td>
                                            <td className="p-2">{typeof unit === "number" ? unit.toLocaleString() : unit}</td>
                                            <td className="p-2">{qty}</td>
                                            <td className="p-2">{(typeof unit === "number" ? (unit * qty).toLocaleString() : unit)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {err && <div className="mt-3 text-sm text-red-700">{err}</div>}
            </div>
        </div>
    );
}
