import { useEffect, useState, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import { fetchProducts } from "../api/productApi";
import { fetchCategories } from "../api/categoryApi";
import CategoryList from "../components/CategoryList";

/**
 * Shop page
 * - Category filter (via fetchCategories)
 * - Search box with debounce
 * - Pagination
 * - Uses fetchProducts(...) to call backend:
 *    GET /client/products?q=...&page=...&limit=...&categorySlug=...
 */

export default function Shop() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null); // slug or null

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");

  const [page, setPage] = useState(1);
  const [limit] = useState(12);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const debounceTimer = useRef(null);

  // debounce q -> debouncedQ
  useEffect(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1); // reset page when search changes
    }, 400);
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [q]);

  // fetch categories on mount
  useEffect(() => {
    let mounted = true;
    setLoadingCategories(true);
    const loadCategories = async () => {
      try {
        const data = await fetchCategories();
        if (!mounted) return;
        setCategories(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error("Failed to load categories:", err);
        setCategories([]);
      } finally {
        if (mounted) setLoadingCategories(false);
      }
    };
    loadCategories();
    return () => { mounted = false; };
  }, []);

  // fetch products whenever filters change
  useEffect(() => {
    const loadProducts = async () => {
      setLoading(true);
      setErrorMsg("");
      try {
        const data = await fetchProducts({
          q: debouncedQ || undefined,
          page,
          limit,
          categorySlug: selectedCategory || undefined,
        });
        setProducts(Array.isArray(data.items) ? data.items : []);
        setTotal(Number(data.total || 0));
        setPages(Number(data.pages || Math.ceil((data.total || 0) / limit) || 1));
      } catch (err) {
        console.error("Load products failed:", err);
        const msg = err?.response?.data?.message || "Không tải được danh sách sản phẩm. Vui lòng thử lại.";
        setErrorMsg(msg);
        setProducts([]);
        setTotal(0);
        setPages(1);
      } finally {
        setLoading(false);
      }
    };

    loadProducts();
  }, [debouncedQ, page, limit, selectedCategory]);

  const formatPrice = useCallback((price, discount) => {
    const p = Number(price ?? 0);
    const d = Number(discount ?? 0);
    const final = d > 0 && d < p ? p - d : p;
    return final.toLocaleString("vi-VN") + "₫";
  }, []);

  const handleSelectCategory = useCallback((slug) => {
    const newSlug = slug === selectedCategory ? null : slug;
    setSelectedCategory(newSlug);
    setPage(1);
  }, [selectedCategory]);

  const handlePrev = () => { if (page > 1) setPage((p) => p - 1); };
  const handleNext = () => { if (page < pages) setPage((p) => p + 1); };
  const goToPage = (n) => { if (n >= 1 && n <= pages) setPage(n); };

  return (
    <div className="container mx-auto px-4 py-6">
      <div className="flex items-start gap-6">
        {/* Sidebar categories (desktop) */}
        <aside className="w-64 hidden lg:block">
          <div className="bg-white p-4 rounded shadow">
            <h3 className="font-semibold mb-3">Danh mục</h3>

            {/* Use CategoryList component for optimized rendering */}
            <CategoryList
              categories={categories}
              selected={selectedCategory}
              onSelect={(slug) => handleSelectCategory(slug)}
              loading={loadingCategories}
              showCounts={false} // set true if API returns counts
            />
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1">
          <div className="flex items-center justify-between mb-6">
            <h1 className="text-2xl font-semibold">Cửa hàng</h1>

            {/* Search input */}
            <div className="w-80">
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tìm sản phẩm..."
                className="w-full border rounded px-3 py-2"
                aria-label="Tìm sản phẩm"
              />
            </div>
          </div>

          {/* Mobile category pills */}
          <div className="mb-4 lg:hidden">
            <div className="flex gap-2 overflow-x-auto">
              <button
                onClick={() => handleSelectCategory(null)}
                className={`px-3 py-1 rounded-full border ${selectedCategory === null ? "bg-gray-200 font-semibold" : ""}`}
              >
                Tất cả
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.slug || cat.id}
                  onClick={() => handleSelectCategory(cat.slug)}
                  className={`px-3 py-1 rounded-full border ${selectedCategory === cat.slug ? "bg-gray-200 font-semibold" : ""}`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {/* Error message */}
          {errorMsg && <div className="mb-4 text-red-600">{errorMsg}</div>}

          {/* Product list */}
          {loading ? (
            <div className="text-center py-12">Đang tải...</div>
          ) : (
            <>
              {products.length === 0 ? (
                <div className="text-center py-12 text-gray-600">Không có sản phẩm.</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                  {products.map((product) => {
                    // safely pick image
                    const firstAsset = (product.assets && product.assets[0] && product.assets[0].asset) ? product.assets[0].asset : null;
                    const img = firstAsset ? firstAsset.path : null;
                    return (
                      <div key={product.id || product.slug} className="bg-white shadow p-3 rounded">
                        <div className="aspect-[3/4] bg-gray-100 flex items-center justify-center overflow-hidden">
                          {img ? (
                            <img src={img} alt={product.name} className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-xs text-gray-500">Không có ảnh</span>
                          )}
                        </div>
                        <div className="p-3">
                          <h2 className="text-sm font-semibold line-clamp-2 mb-2">{product.name}</h2>
                          <div className="text-sm text-gray-700 mb-2">
                            {formatPrice(product.price, product.discount)}
                          </div>
                          <div className="flex items-center justify-between">
                            <Link
                              to={`/product/${product.slug}`}
                              className="inline-block text-xs px-3 py-1 rounded-full text-[#8b5a1e] border border-[#f5d7a1] hover:bg-[#fef3c7]"
                            >
                              Xem chi tiết
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination */}
              <div className="mt-6 flex items-center justify-center space-x-3">
                <button onClick={handlePrev} disabled={page <= 1} className="px-3 py-1 border rounded disabled:opacity-50">Prev</button>

                {Array.from({ length: pages }, (_, i) => i + 1)
                  .filter((n) => {
                    if (pages <= 7) return true;
                    if (n === 1 || n === pages) return true;
                    if (Math.abs(n - page) <= 1) return true;
                    if (page <= 3 && n <= 5) return true;
                    if (page >= pages - 2 && n >= pages - 4) return true;
                    return false;
                  })
                  .map((n, idx, arr) => {
                    const prev = arr[idx - 1];
                    const ellipsis = prev && n - prev > 1;
                    return (
                      <span key={n} className="flex items-center">
                        {ellipsis && <span className="px-2">...</span>}
                        <button onClick={() => goToPage(n)} className={`px-3 py-1 border rounded ${n === page ? "bg-gray-200" : ""}`}>{n}</button>
                      </span>
                    );
                  })}

                <button onClick={handleNext} disabled={page >= pages} className="px-3 py-1 border rounded disabled:opacity-50">Next</button>
              </div>

              <div className="mt-3 text-center text-sm text-gray-600">
                Trang {page} / {pages} — Tổng {total} sản phẩm
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
