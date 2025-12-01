import qs from "qs";
import crypto from "crypto";
import { prisma } from "../../configs/prisma.js";

const vnp_TmnCode = (process.env.VNP_TMN_CODE || "").trim();
const vnp_HashSecret = (process.env.VNP_HASH_SECRET || "").trim();
const vnp_Url = (process.env.VNP_URL || "").trim();
const vnp_ReturnUrl = (process.env.VNP_RETURN_URL || "").trim();

// helper: sort object keys alphabetically
function sortObject(obj) {
    const sorted = {};
    const keys = Object.keys(obj).sort();
    for (const k of keys) {
        sorted[k] = obj[k];
    }
    return sorted;
}

// pad single digit -> 0x
const pad = (n) => (n < 10 ? "0" + n : "" + n);

// Exported function used by controller to create order + url
export async function createOrderAndVnpayUrl(req, body) {
    // 1) xác thực user
    if (!req.userId) {
        const err = new Error("Unauthorized");
        err.status = 401;
        throw err;
    }
    const customerId = BigInt(req.userId);

    // 2) Lấy giỏ hàng và tính tổng
    const cart = await prisma.cartItem.findMany({
        where: { customerId },
        include: { productItem: true },
    });
    if (!cart.length) {
        throw new Error("Cart empty");
    }

    let itemsTotal = 0;
    for (const ci of cart) {
        const price = Number(ci.productItem.price || 0);
        const qty = Number(ci.quantity || 1);
        itemsTotal += price * qty;
    }

    const shippingFee = Number(body.shippingFee ?? 0);
    const amount = itemsTotal + shippingFee;

    // 3) Tạo order (transaction) trong DB trước khi redirect để tránh orphan
    const order = await prisma.order.create({
        data: {
            customerId,
            totalAmount: amount,
            shippingFee: shippingFee,
            paymentMethod: "VNPAY",
            status: "WAIT_PAYMENT",
            type: "online",
        },
    });

    // insert order items
    for (const ci of cart) {
        await prisma.orderItem.create({
            data: {
                orderId: order.id,
                productItemId: ci.productItemId,
                price: ci.productItem.price ?? null,
                discount: ci.productItem.discount ?? null,
                quantity: ci.quantity ?? 1,
            },
        });
    }

    // 4) Build vnp params
    const now = new Date();
    const y = now.getFullYear();
    const m = pad(now.getMonth() + 1);
    const d = pad(now.getDate());
    const h = pad(now.getHours());
    const mi = pad(now.getMinutes());
    const s = pad(now.getSeconds());
    const vnp_CreateDate = `${y}${m}${d}${h}${mi}${s}`;

    // VNPAY yêu cầu amount * 100 (đơn vị: VND * 100)
    const vnp_Amount = Math.round(amount * 100);

    const ipAddr =
        req.headers["x-forwarded-for"] ||
        req.connection?.remoteAddress ||
        req.socket?.remoteAddress ||
        "";

    let vnp_Params = {
        vnp_Version: "2.1.0",
        vnp_Command: "pay",
        vnp_TmnCode: vnp_TmnCode,
        vnp_Amount: vnp_Amount,
        vnp_CurrCode: "VND",
        vnp_TxnRef: String(order.id),
        vnp_OrderInfo: `Thanh toan don hang #${order.id}`,
        vnp_OrderType: "other",
        vnp_Locale: "vn",
        vnp_ReturnUrl: vnp_ReturnUrl,
        vnp_IpAddr: ipAddr,
        vnp_CreateDate: vnp_CreateDate,
    };

    // 5) Sort, build signData (không encode) and sign
    vnp_Params = sortObject(vnp_Params);
    // qs.stringify with encode: false to build raw string for signing
    const signData = qs.stringify(vnp_Params, { encode: false });
    const hmac = crypto.createHmac("sha512", vnp_HashSecret);
    const signed = hmac.update(Buffer.from(signData, "utf-8")).digest("hex");
    vnp_Params["vnp_SecureHash"] = signed;

    // 6) Tạo paymentUrl (encode params)
    const paymentUrl = vnp_Url + "?" + qs.stringify(vnp_Params, { encode: true });

    return { order, paymentUrl };
}
