import React, { useMemo, useState, useCallback } from "react";

/**
 * Lightweight CategoryList (no prop-types)
 * Props:
 * - categories: array [{ id, name, slug, count? }]
 * - selected: slug|null
 * - onSelect: function(slug|null)
 * - loading: boolean
 * - showCounts: boolean
 */

function CategoryListInner({ categories = [], selected, onSelect, loading = false, showCounts = false }) {
    const [filter, setFilter] = useState("");
    const normalized = useMemo(() => filter.trim().toLowerCase(), [filter]);

    const filtered = useMemo(() => {
        if (!normalized) return categories;
        return categories.filter((c) => (c.name || "").toLowerCase().includes(normalized));
    }, [categories, normalized]);

    const handleClick = useCallback((slug) => {
        onSelect(slug === selected ? null : slug);
    }, [onSelect, selected]);

    if (loading) {
        return (
            <div className="p-2">
                <div className="h-4 bg-gray-200 rounded mb-2 w-32 animate-pulse" />
                {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-3 bg-gray-100 rounded mb-2 w-full animate-pulse" />
                ))}
            </div>
        );
    }

    return (
        <div>
            <div className="mb-2">
                <input
                    type="search"
                    placeholder="Tìm danh mục..."
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    className="w-full border rounded px-2 py-1 text-sm"
                    aria-label="Tìm danh mục"
                />
            </div>

            <ul className="space-y-1">
                <li>
                    <button
                        type="button"
                        onClick={() => onSelect(null)}
                        className={`w-full text-left px-2 py-1 rounded ${selected === null ? "bg-gray-100 font-semibold" : "hover:bg-gray-50"}`}
                        aria-pressed={selected === null}
                        aria-selected={selected === null}
                    >
                        Tất cả
                    </button>
                </li>

                {filtered.length === 0 ? (
                    <li className="text-sm text-gray-500 px-2 py-1">Không tìm thấy danh mục</li>
                ) : (
                    filtered.map((cat) => (
                        <li key={cat.slug || cat.id}>
                            <button
                                type="button"
                                onClick={() => handleClick(cat.slug)}
                                className={`w-full text-left px-2 py-1 rounded flex justify-between items-center ${selected === cat.slug ? "bg-gray-100 font-semibold" : "hover:bg-gray-50"}`}
                                aria-pressed={selected === cat.slug}
                                aria-selected={selected === cat.slug}
                            >
                                <span className="truncate">{cat.name}</span>
                                {showCounts && (cat.count !== undefined) && (
                                    <span className="text-xs text-gray-500 ml-2">({cat.count})</span>
                                )}
                            </button>
                        </li>
                    ))
                )}
            </ul>
        </div>
    );
}

export default React.memo(CategoryListInner);
