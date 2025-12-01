import querystring from "qs";
import crypto from "crypto";
import { prisma } from "../../configs/prisma.js";
import { createOrderAndVnpayUrl } from "../../services/client/payments.service.js";


// Lấy secret từ env (đảm bảo không commit .env chứa secret)
const vnp_HashSecret = (process.env.VNP_HASH_SECRET || "").trim();
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

export async function vnpayCheckout(req, res, next) {
    try {
        const body = req.body || {};
        // - tạo order và orderItems trong DB
        // - tạo vnp params, sign và trả về paymentUrl
        const { order, paymentUrl } = await createOrderAndVnpayUrl(req, body);

        // Trả về paymentUrl cho frontend để redirect
        return res.json({ ok: true, orderId: String(order.id), paymentUrl });
    } catch (err) {
        next(err);
    }
}

// helper: sắp xếp object key alphabet
function sortObject(obj) {
    const sorted = {};
    const keys = Object.keys(obj).sort();
    for (const k of keys) {
        sorted[k] = obj[k];
    }
    return sorted;
}

// endpoint xử lý callback / return từ VNPAY
export async function vnpayReturn(req, res, next) {
    try {
        // 1) clone params
        let vnp_Params = { ...req.query };

        // 2) lấy secure hash và remove khỏi params để tính lại
        const secureHash = vnp_Params["vnp_SecureHash"];
        delete vnp_Params["vnp_SecureHash"];
        delete vnp_Params["vnp_SecureHashType"];

        // 3) sắp xếp và build signData (không encode trước khi ký)
        vnp_Params = sortObject(vnp_Params);
        const signData = querystring.stringify(vnp_Params, { encode: false });

        // 4) compute HMAC (SHA512) — đảm bảo cùng thuật toán với lúc tạo url
        const hmac = crypto.createHmac("sha512", vnp_HashSecret);
        const signed = hmac.update(Buffer.from(signData, "utf-8")).digest("hex");

        // 5) So sánh chữ ký dùng timing-safe compare
        let signatureOk = false;
        try {
            const a = Buffer.from(signed, "utf8");
            const b = Buffer.from(secureHash || "", "utf8");
            if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
                signatureOk = true;
            }
        } catch (e) {
            signatureOk = false;
        }

        if (!signatureOk) {
            console.warn("VNPAY: invalid signature", {
                received: secureHash,
                computed: signed,
                txnRef: vnp_Params["vnp_TxnRef"],
            });
            return res.status(400).send("Invalid signature");
        }

        // 6) Validate order exists
        const orderIdStr = vnp_Params["vnp_TxnRef"];
        if (!orderIdStr) {
            return res.status(400).send("Missing order reference");
        }
        const orderId = BigInt(orderIdStr);
        const order = await prisma.order.findUnique({ where: { id: orderId } });

        if (!order) {
            console.warn("VNPAY: order not found", { orderId: orderIdStr });
            return res.status(404).send("Order not found");
        }

        // 7) Validate amount (VNP sends amount in cents)
        const returnedAmount = Number(vnp_Params["vnp_Amount"] || 0);
        const expectedAmount = Number(order.totalAmount || 0) * 100; // adapt field name if different
        if (returnedAmount !== expectedAmount) {
            console.warn("VNPAY: amount mismatch", {
                orderId: orderIdStr,
                expectedAmount,
                returnedAmount,
            });
            return res.status(400).send("Amount mismatch");
        }

        // 8) Idempotency: nếu đã xử lý rồi thì không xử lý lại
        // (tùy schema: check a field status or vnpTransId)
        if (order.status === "PAID" || order.status === "WAIT_CONFIRMATION") {
            // redirect khách về trang order
            const redirectUrl = `${CLIENT_URL}/order/${orderId.toString()}`;
            return res.redirect(redirectUrl);
        }

        // 9) Cập nhật trạng thái theo vnp_ResponseCode
        const rspCode = vnp_Params["vnp_ResponseCode"];
        const vnpTransId = vnp_Params["vnp_TransId"] || null;

        if (rspCode === "00") {
            // thanh toán thành công theo VNPAY → update order, lưu transaction
            await prisma.order.update({
                where: { id: orderId },
                data: {
                    status: "WAIT_CONFIRMATION", // or "PAID" nếu bạn confirm ngay
                    // lưu thêm thông tin VNP để đối soát
                    vnpTransId: vnpTransId,
                    vnpResponseCode: rspCode,
                },
            });

            // (Tuỳ nghiệp vụ) tạo payment record
            try {
                await prisma.payment.create({
                    data: {
                        orderId: orderId,
                        provider: "VNPAY",
                        providerTransactionId: vnpTransId,
                        amount: Number(order.totalAmount || 0),
                        rawResponse: JSON.stringify(vnp_Params),
                        status: "SUCCESS",
                    },
                });
            } catch (e) {
                // nếu không có bảng payment, ignore (but log)
                console.warn("VNPAY: failed to create payment record", e.message);
            }
        } else {
            // thanh toán thất bại / user hủy
            await prisma.order.update({
                where: { id: orderId },
                data: {
                    status: "CANCELLED",
                    vnpResponseCode: rspCode,
                    vnpTransId: vnpTransId,
                },
            });

            // tạo payment record failed
            try {
                await prisma.payment.create({
                    data: {
                        orderId: orderId,
                        provider: "VNPAY",
                        providerTransactionId: vnpTransId,
                        amount: Number(order.totalAmount || 0),
                        rawResponse: JSON.stringify(vnp_Params),
                        status: "FAILED",
                    },
                });
            } catch (e) {
                console.warn("VNPAY: failed to create failed payment record", e.message);
            }
        }

        // 10) Redirect back to frontend order detail
        const redirectUrl = `${CLIENT_URL}/order/${orderId.toString()}`;
        return res.redirect(redirectUrl);
    } catch (err) {
        next(err);
    }
}
