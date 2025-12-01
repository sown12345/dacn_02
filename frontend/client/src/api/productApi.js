import httpClient from "./httpClient";
export const fetchProducts = async (params = {}) => {
    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(100, Math.max(1, Number(params.limit || 12)));
    const safeParams = { ...params, page, limit };

    const res = await httpClient.get("/client/products", { params: safeParams });
    // Backend: { items, total, page, pages }
    return res.data;
};

export const fetchProductDetail = async (slug) => {
    const res = await httpClient.get(`/client/products/${slug}`);
    return res.data;
};