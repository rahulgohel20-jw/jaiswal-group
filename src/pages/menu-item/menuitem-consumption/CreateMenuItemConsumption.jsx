import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ArrowLeft, ChevronDown, X, Trash2, RefreshCw, Loader2 } from 'lucide-react';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import SearchableSelect from '@/utils/SearchableSelect';
import { notify } from '@/utils/toast';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getUserIdFromToken } from '@/utils/auth';
import {
    getAllKitchenMenuCategory,
    getAllKitchenMenuItem,
    getAllRecipesByFilter,
    getKitchenMenuItemById,
    getAllRawMaterialUnits,
    getRawMaterialUnitById,
    getConsumptionConfigById,
    saveOrUpdateConsumptionConfig,
} from '@/services/apiServices';
import { mergePaginatedItems } from '@/utils/rawMaterialPagination';

const MENU_ITEMS_PAGE_SIZE = 20;
const MENU_SEARCH_DEBOUNCE_MS = 350;

const extractMenuItemPage = (res, page = 1, pageSize = MENU_ITEMS_PAGE_SIZE) => {
    const payload = res?.data?.data ?? res?.data ?? {};
    const list = Array.isArray(payload?.['Menu Item Details'])
        ? payload['Menu Item Details']
        : Array.isArray(payload?.['Kitchen Menu Item Details'])
            ? payload['Kitchen Menu Item Details']
            : Array.isArray(payload?.['Kitchen MenuItem Details'])
                ? payload['Kitchen MenuItem Details']
                : Array.isArray(payload?.items)
                    ? payload.items
                    : Array.isArray(payload?.content)
                        ? payload.content
                        : Array.isArray(payload?.headers)
                            ? payload.headers
                            : Array.isArray(payload?.data)
                                ? payload.data
                                : Array.isArray(payload)
                                    ? payload
                                    : [];

    const items = list
        .filter((item) => item?.isActive !== false)
        .map((item) => {
            const id = item?.kitchenMenuItemId ?? item?.menuItemId ?? item?.id;
            const nameEnglish =
                item?.nameEnglish ||
                item?.kitchenMenuItemNameEnglish ||
                item?.kitchenMenuItemName ||
                item?.menuItemNameEnglish ||
                item?.menuItemName ||
                item?.itemName ||
                item?.recipeName ||
                item?.name ||
                '';
            const categoryId =
                item?.menuCategory?.id ??
                item?.menuCategoryId ??
                item?.menuCatId ??
                item?.categoryId ??
                null;
            return { ...item, id, nameEnglish, categoryId };
        })
        .filter((item) => item.id != null);

    const totalPages = Number(payload?.totalPages ?? 0);
    const totalItems = Number(
        payload?.totalItems ??
            payload?.totalCount ??
            payload?.totalElements ??
            payload?.total ??
            0
    );

    let hasMore = false;
    if (totalPages > 0) {
        hasMore = page < totalPages;
    } else if (totalItems > 0) {
        hasMore = page * pageSize < totalItems;
    } else {
        hasMore = list.length >= pageSize;
    }

    return { items, hasMore };
};

const extractUnitList = (res) => {
    const payload = res?.data?.data ?? res?.data ?? {};
    const list = Array.isArray(payload?.['Unit Details'])
        ? payload['Unit Details']
        : Array.isArray(res?.data?.['Unit Details'])
            ? res.data['Unit Details']
            : Array.isArray(payload?.items)
                ? payload.items
                : Array.isArray(payload?.content)
                    ? payload.content
                    : Array.isArray(payload?.data)
                        ? payload.data
                        : Array.isArray(payload)
                            ? payload
                            : [];

    return list
        .map((u) => {
            const id = u?.id ?? u?.unitId ?? u?.uomId;
            const nameEnglish =
                u?.nameEnglish ||
                u?.unitNameEnglish ||
                u?.name ||
                u?.unitName ||
                u?.symbolEnglish ||
                u?.symbol ||
                '';
            return { ...u, id, nameEnglish };
        })
        .filter((u) => u.id != null);
};

const blockNegativeKeys = (e) => {
    if (e.key === '-' || e.key === 'e' || e.key === 'E') {
        e.preventDefault();
    }
};

const MultiSelectPopover = ({
    label,
    placeholder = 'Select items...',
    options = [],
    selected = [],
    onChange,
    disabled = false,
    loading = false,
    loadingMore = false,
    hasMore = false,
    onLoadMore,
    onSearch,
    resolveOptionLabel,
    allLabelPrefix = 'All Items',
    badgeLabelPrefix = 'Selected Items',
}) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const inputRef = useRef(null);
    const scrollContainerRef = useRef(null);
    const observerRef = useRef(null);

    useEffect(() => {
        return () => {
            if (observerRef.current) observerRef.current.disconnect();
        };
    }, []);

    const sentinelCallback = useCallback(
        (node) => {
            if (observerRef.current) observerRef.current.disconnect();
            if (!node || loadingMore || !hasMore || !onLoadMore) return;

            observerRef.current = new IntersectionObserver(
                (entries) => {
                    if (entries[0]?.isIntersecting && hasMore && !loadingMore) {
                        onLoadMore();
                    }
                },
                { root: scrollContainerRef.current, threshold: 0.1 }
            );
            observerRef.current.observe(node);
        },
        [loadingMore, hasMore, onLoadMore]
    );

    const handleScroll = useCallback(
        (e) => {
            if (!onLoadMore || !hasMore || loadingMore) return;
            const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
            if (scrollHeight - scrollTop - clientHeight < 60) {
                onLoadMore();
            }
        },
        [onLoadMore, hasMore, loadingMore]
    );

    const filteredOptions = useMemo(() => {
        const term = query.trim().toLowerCase();
        if (!term) return options;
        const localMatches = options.filter((o) => (o.label ?? '').toLowerCase().includes(term));
        if (onSearch) {
            return localMatches.length > 0 ? localMatches : options;
        }
        return localMatches;
    }, [options, query, onSearch]);

    const isSelected = (id) => selected.includes(String(id));

    const toggleOption = (id) => {
        const strId = String(id);
        if (isSelected(strId)) {
            onChange(selected.filter((s) => s !== strId));
        } else {
            onChange([...selected, strId]);
        }
    };

    const removeOption = (id) => {
        const strId = String(id);
        onChange(selected.filter((s) => s !== strId));
    };

    const isAllSelected = options.length > 0 && selected.length === options.length;

    const toggleSelectAll = () => {
        if (isAllSelected) {
            onChange([]);
        } else {
            onChange(options.map((o) => String(o.value)));
        }
    };

    return (
        <div className="w-full">
            {label && <label className="block text-xs font-semibold text-[#43474F] mb-1.5 whitespace-nowrap">{label}</label>}
            <Popover
                open={open}
                onOpenChange={(nextOpen) => {
                    setOpen(nextOpen);
                    if (!nextOpen && query) {
                        setQuery('');
                        onSearch?.('');
                    }
                }}
            >
                <PopoverTrigger asChild>
                    <div
                        role="button"
                        tabIndex={disabled ? -1 : 0}
                        className={`min-h-10 w-full border rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-1.5 transition-all ${
                            disabled
                                ? 'bg-gray-100 text-gray-400 cursor-not-allowed pointer-events-none'
                                : 'bg-white cursor-pointer hover:border-gray-400 focus-within:border-[#084E92] focus-within:ring-2 focus-within:ring-[#084E92]/15'
                        } border-[#C3C6D1]`}
                    >
                        {selected.length > 2 ? (
                            <span className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2 py-0.5 rounded-md">
                                {isAllSelected
                                    ? `${allLabelPrefix} (${options.length})`
                                    : `${badgeLabelPrefix} (${selected.length})`}
                                {!disabled && (
                                    <X
                                        size={12}
                                        className="cursor-pointer hover:text-red-500 ml-1"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onChange([]);
                                        }}
                                    />
                                )}
                            </span>
                        ) : (
                            selected.map((selectedId) => {
                                const itemObj = options.find((o) => String(o.value) === String(selectedId));
                                const itemName =
                                    itemObj?.label ||
                                    resolveOptionLabel?.(selectedId) ||
                                    `Item #${selectedId}`;

                                return (
                                    <span
                                        key={selectedId}
                                        className="flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-medium px-2 py-0.5 rounded-md"
                                    >
                                        <span className="truncate max-w-44">{itemName}</span>
                                        {!disabled && (
                                            <X
                                                size={12}
                                                className="cursor-pointer hover:text-red-500 shrink-0"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    removeOption(selectedId);
                                                }}
                                            />
                                        )}
                                    </span>
                                );
                            })
                        )}

                        <input
                            ref={inputRef}
                            type="text"
                            value={query}
                            disabled={disabled}
                            placeholder={selected.length === 0 ? (loading ? 'Loading...' : placeholder) : ''}
                            onClick={(e) => {
                                e.stopPropagation();
                                if (!open) setOpen(true);
                            }}
                            onChange={(e) => {
                                const nextVal = e.target.value;
                                setQuery(nextVal);
                                onSearch?.(nextVal);
                                if (!open) setOpen(true);
                            }}
                            className={
                                disabled && selected.length > 0
                                    ? 'hidden'
                                    : 'flex-1 min-w-12 bg-transparent text-xs text-gray-800 outline-none border-none p-0.5 placeholder:text-gray-400 cursor-text'
                            }
                        />

                        <div className="flex items-center gap-1 ml-auto shrink-0">
                            {loading && <Loader2 size={13} className="animate-spin text-[#084E92]" />}
                            {selected.length > 0 && !disabled && (
                                <X
                                    size={14}
                                    className="text-gray-400 hover:text-red-500 cursor-pointer"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onChange([]);
                                        setQuery('');
                                        onSearch?.('');
                                    }}
                                />
                            )}
                            <ChevronDown
                                size={14}
                                className={`text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`}
                            />
                        </div>
                    </div>
                </PopoverTrigger>

                <PopoverContent
                    align="start"
                    sideOffset={4}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    className="p-0 w-(--radix-popover-trigger-width) min-w-60 bg-white border border-[#C3C6D1] rounded-xl shadow-xl z-50 text-xs overflow-hidden"
                >
                    <div
                        ref={scrollContainerRef}
                        onScroll={handleScroll}
                        className="p-1 max-h-60 overflow-y-auto"
                    >
                        {loading && filteredOptions.length === 0 ? (
                            <div className="flex items-center justify-center gap-2 py-4 text-gray-400">
                                <Loader2 size={14} className="animate-spin text-[#084E92]" />
                                Loading items...
                            </div>
                        ) : filteredOptions.length === 0 ? (
                            <p className="px-3 py-3 text-gray-400 text-center">No options found.</p>
                        ) : (
                            <>
                                {options.length > 0 && !query.trim() && (
                                    <label className="flex items-center gap-2 px-3 py-2 font-semibold text-[#00376C] hover:bg-blue-50/70 rounded cursor-pointer border-b border-gray-100 mb-1">
                                        <input
                                            type="checkbox"
                                            checked={isAllSelected}
                                            onChange={toggleSelectAll}
                                            className="accent-[#00376C] rounded"
                                        />
                                        Select All ({options.length})
                                    </label>
                                )}

                                {filteredOptions.map((opt) => {
                                    const optId = String(opt.value);
                                    return (
                                        <label
                                            key={optId}
                                            className="flex items-center gap-2 px-3 py-1.5 text-gray-700 hover:bg-blue-50/70 rounded cursor-pointer"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isSelected(optId)}
                                                onChange={() => toggleOption(optId)}
                                                className="accent-[#00376C] rounded"
                                            />
                                            <span className="truncate">{opt.label}</span>
                                        </label>
                                    );
                                })}

                                {hasMore && (
                                    <div
                                        ref={sentinelCallback}
                                        className="flex items-center justify-center gap-1.5 py-2 text-[11px] text-gray-400"
                                    >
                                        {loadingMore ? (
                                            <>
                                                <Loader2 size={12} className="animate-spin text-[#084E92]" />
                                                Loading more...
                                            </>
                                        ) : (
                                            <span>Scroll for more</span>
                                        )}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </PopoverContent>
            </Popover>
        </div>
    );
};

const CreateMenuItemConsumption = () => {
    const navigate = useNavigate();
    const { id: editConfigId } = useParams();
    const isEditMode = Boolean(editConfigId);

    const {
        loading: orgScopeLoading,
        isOutletUser,
        units,
        effectiveOutletId,
    } = useOrgScope();

    // Row 1: Bulk Selectors
    const [selectedOutlets, setSelectedOutlets] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState('');
    const [selectedMenuItems, setSelectedMenuItems] = useState([]);

    // Row 2: Default Bulk Quantity & Unit
    const [defaultQuantity, setDefaultQuantity] = useState('');
    const [defaultUnitId, setDefaultUnitId] = useState('');

    // Catalogs & Paginated Menu Items
    const [menuCategories, setMenuCategories] = useState([]);
    const [menuItems, setMenuItems] = useState([]);
    const [menuSearch, setMenuSearch] = useState('');
    const [menuPage, setMenuPage] = useState(1);
    const [hasMoreMenuItems, setHasMoreMenuItems] = useState(false);
    const [loadingMenuItems, setLoadingMenuItems] = useState(false);
    const [loadingMoreMenuItems, setLoadingMoreMenuItems] = useState(false);
    const menuItemCacheRef = useRef(new Map());
    const menuReqKeyRef = useRef('');
    const menuSearchRef = useRef('');
    const menuSearchTimerRef = useRef(null);
    const menuLoadingMoreRef = useRef(false);

    const [unitsCatalog, setUnitsCatalog] = useState([]);
    const [allUnitsCatalog, setAllUnitsCatalog] = useState([]);
    const [editFallbackMeta, setEditFallbackMeta] = useState(null);
    const [loadingCatalogs, setLoadingCatalogs] = useState(false);
    const [fetchingEditData, setFetchingEditData] = useState(false);
    const [saving, setSaving] = useState(false);

    // Individual breakdown matrix
    const [individualRows, setIndividualRows] = useState([]);

    // Auto-select ONLY for outlet users in create mode
    useEffect(() => {
        if (!isEditMode) {
            if (isOutletUser && effectiveOutletId) {
                setSelectedOutlets([String(effectiveOutletId)]);
            } else if (!isOutletUser) {
                setSelectedOutlets([]);
            }
        }
    }, [isOutletUser, effectiveOutletId, isEditMode]);

    const outletOptions = useMemo(() => {
        const list = (units || [])
            .filter((u) => u?.id != null && String(u.id).toUpperCase() !== 'ALL')
            .map((u) => ({
                value: String(u.id),
                label: `${u.name}`,
            }));
        if (
            editFallbackMeta?.organizationId &&
            !list.some((o) => String(o.value) === String(editFallbackMeta.organizationId))
        ) {
            list.push({
                value: String(editFallbackMeta.organizationId),
                label:
                    editFallbackMeta.organizationName ||
                    `Outlet #${editFallbackMeta.organizationId}`,
            });
        }
        return list;
    }, [units, editFallbackMeta]);

    // Fetch Static Catalogs (Units & Categories)
    useEffect(() => {
        let active = true;
        const loadCatalogs = async () => {
            setLoadingCatalogs(true);
            try {
                const [unitsRes, categoriesRes] = await Promise.all([
                    getAllRawMaterialUnits(),
                    getAllKitchenMenuCategory(),
                ]);

                if (!active) return;

                const uList = extractUnitList(unitsRes);
                setAllUnitsCatalog(uList);
                setUnitsCatalog(uList.filter((u) => u.isActive !== false));

                const rawCats =
                    categoriesRes?.data?.data?.['Menu Category Details'] ||
                    categoriesRes?.data?.data ||
                    [];
                setMenuCategories(
                    Array.isArray(rawCats) ? rawCats.filter((c) => c?.isActive !== false) : []
                );
            } catch (err) {
                console.error('Failed to load catalogs:', err);
                notify.error(err, 'Failed to load categories or units');
            } finally {
                if (active) setLoadingCatalogs(false);
            }
        };

        loadCatalogs();
        return () => {
            active = false;
        };
    }, []);

    const categoryOptions = useMemo(() => {
        return [
            { value: '', label: 'All Categories' },
            ...menuCategories
                .filter((c) => c?.id != null && (c?.nameEnglish || c?.name))
                .map((c) => ({
                    value: String(c.id),
                    label: c.nameEnglish || c.name,
                })),
        ];
    }, [menuCategories]);

    const fetchMenuItemsPage = useCallback(async ({ page, searchTerm, categoryId }) => {
        if (categoryId) {
            const res = await getAllRecipesByFilter({
                page,
                size: MENU_ITEMS_PAGE_SIZE,
                menuCatId: Number(categoryId),
                ...(searchTerm ? { itemName: searchTerm } : {}),
            });
            const extracted = extractMenuItemPage(res, page, MENU_ITEMS_PAGE_SIZE);
            if (page === 1 && extracted.items.length === 0) {
                const fallbackRes = await getAllKitchenMenuItem({
                    page: 1,
                    size: 500,
                    isAsc: true,
                    ...(searchTerm ? { search: searchTerm } : {}),
                });
                const fallbackExtracted = extractMenuItemPage(fallbackRes, 1, 500);
                return {
                    items: fallbackExtracted.items.filter(
                        (it) => String(it.categoryId) === String(categoryId)
                    ),
                    hasMore: false,
                };
            }
            return extracted;
        }

        const params = {
            page,
            size: MENU_ITEMS_PAGE_SIZE,
            isAsc: true,
        };
        if (searchTerm) {
            params.search = searchTerm;
        }
        const res = await getAllKitchenMenuItem(params);
        return extractMenuItemPage(res, page, MENU_ITEMS_PAGE_SIZE);
    }, []);

    // Load initial / filtered page of menu items
    useEffect(() => {
        if (isEditMode) return;

        let active = true;
        const trimmedSearch = menuSearch.trim();
        const reqKey = `${selectedCategory || 'ALL'}::${trimmedSearch}`;
        menuReqKeyRef.current = reqKey;
        menuLoadingMoreRef.current = false;
        setMenuPage(1);
        setHasMoreMenuItems(false);
        setLoadingMoreMenuItems(false);

        const loadFirstPage = async () => {
            setLoadingMenuItems(true);
            try {
                const { items, hasMore } = await fetchMenuItemsPage({
                    page: 1,
                    searchTerm: trimmedSearch,
                    categoryId: selectedCategory,
                });
                if (!active || menuReqKeyRef.current !== reqKey) return;

                items.forEach((it) => {
                    if (it?.id != null) {
                        menuItemCacheRef.current.set(String(it.id), it);
                    }
                });

                setMenuItems(mergePaginatedItems([], items, 1));
                setMenuPage(1);
                setHasMoreMenuItems(hasMore);
            } catch (err) {
                console.error('Failed to load menu items:', err);
                if (active) {
                    notify.error(err, 'Failed to load menu items');
                    setMenuItems([]);
                    setHasMoreMenuItems(false);
                }
            } finally {
                if (active) setLoadingMenuItems(false);
            }
        };

        loadFirstPage();
        return () => {
            active = false;
        };
    }, [isEditMode, selectedCategory, menuSearch, fetchMenuItemsPage]);

    useEffect(() => {
        return () => {
            if (menuSearchTimerRef.current) clearTimeout(menuSearchTimerRef.current);
        };
    }, []);

    const handleMenuSearch = useCallback((term) => {
        const trimmed = (term ?? '').trim();
        if (menuSearchTimerRef.current) clearTimeout(menuSearchTimerRef.current);
        if (trimmed === menuSearchRef.current) return;
        menuSearchTimerRef.current = setTimeout(() => {
            menuSearchRef.current = trimmed;
            setMenuSearch(trimmed);
        }, MENU_SEARCH_DEBOUNCE_MS);
    }, []);

    const handleLoadMoreMenuItems = useCallback(async () => {
        if (isEditMode || !hasMoreMenuItems || menuLoadingMoreRef.current || loadingMenuItems) {
            return;
        }

        const reqKey = menuReqKeyRef.current;
        const activeSearch = menuSearchRef.current;
        const nextPage = menuPage + 1;
        menuLoadingMoreRef.current = true;
        setLoadingMoreMenuItems(true);

        try {
            const { items, hasMore } = await fetchMenuItemsPage({
                page: nextPage,
                searchTerm: activeSearch,
                categoryId: selectedCategory,
            });
            if (menuReqKeyRef.current !== reqKey) return;

            items.forEach((it) => {
                if (it?.id != null) {
                    menuItemCacheRef.current.set(String(it.id), it);
                }
            });

            setMenuItems((prev) => mergePaginatedItems(prev, items, nextPage));
            setMenuPage(nextPage);
            setHasMoreMenuItems(hasMore);
        } catch (err) {
            console.error('Failed to load more menu items:', err);
        } finally {
            menuLoadingMoreRef.current = false;
            setLoadingMoreMenuItems(false);
        }
    }, [isEditMode, hasMoreMenuItems, loadingMenuItems, menuPage, selectedCategory, fetchMenuItemsPage]);

    const resolveMenuItemName = useCallback(
        (id) => {
            const strId = String(id);
            const fromList = menuItems.find((m) => String(m.id) === strId);
            const cached = menuItemCacheRef.current.get(strId);
            const source = fromList || cached;
            if (source) {
                return source.nameEnglish || source.name || '';
            }
            if (
                editFallbackMeta?.kitchenMenuItemId &&
                String(editFallbackMeta.kitchenMenuItemId) === strId
            ) {
                return editFallbackMeta.kitchenMenuItemName || '';
            }
            return '';
        },
        [menuItems, editFallbackMeta]
    );

    const menuItemOptions = useMemo(() => {
        const list = menuItems.map((item) => ({
            value: String(item.id),
            label: item.nameEnglish || item.name || `Item #${item.id}`,
        }));
        if (editFallbackMeta?.kitchenMenuItemId) {
            const existingIdx = list.findIndex(
                (m) => String(m.value) === String(editFallbackMeta.kitchenMenuItemId)
            );
            if (existingIdx === -1) {
                list.push({
                    value: String(editFallbackMeta.kitchenMenuItemId),
                    label:
                        editFallbackMeta.kitchenMenuItemName ||
                        `Item #${editFallbackMeta.kitchenMenuItemId}`,
                });
            } else if (
                editFallbackMeta.kitchenMenuItemName &&
                list[existingIdx].label.startsWith('Item #')
            ) {
                list[existingIdx] = {
                    ...list[existingIdx],
                    label: editFallbackMeta.kitchenMenuItemName,
                };
            }
        }
        return list;
    }, [menuItems, editFallbackMeta]);

    const unitOptions = useMemo(() => {
        const list = unitsCatalog.map((u) => ({
            value: String(u.id),
            label: `${u.nameEnglish || u.name || u.unitName || u.symbolEnglish || `Unit #${u.id}`}`,
        }));
        if (editFallbackMeta?.unitId) {
            const matchedFromAll = allUnitsCatalog.find(
                (u) => String(u.id) === String(editFallbackMeta.unitId)
            );
            const fallbackLabel =
                editFallbackMeta.unitName ||
                matchedFromAll?.nameEnglish ||
                matchedFromAll?.name ||
                matchedFromAll?.symbolEnglish ||
                '';
            if (
                fallbackLabel &&
                !list.some((u) => String(u.value) === String(editFallbackMeta.unitId))
            ) {
                list.push({
                    value: String(editFallbackMeta.unitId),
                    label: fallbackLabel,
                });
            }
        }
        return list;
    }, [unitsCatalog, allUnitsCatalog, editFallbackMeta]);

    // In Edit Mode, fetch details by ID and auto-fill the form
    useEffect(() => {
        if (!isEditMode || !editConfigId) return;

        let active = true;
        const loadConfigDetail = async () => {
            setFetchingEditData(true);
            try {
                const res = await getConsumptionConfigById(editConfigId);
                const rawData = res?.data?.data ?? res?.data;
                const data = Array.isArray(rawData) ? rawData[0] : rawData;

                if (!active || !data) return;

                const orgIdRaw = data.organizationId ?? data.orgId ?? data.organization?.id ?? '';
                const orgIdStr = orgIdRaw !== '' && orgIdRaw != null ? String(orgIdRaw) : '';
                const orgName =
                    data.organizationName || data.orgName || data.organization?.name || '';

                const menuIdRaw =
                    data.kitchenMenuItemId ?? data.menuItemId ?? data.kitchenMenuItem?.id ?? '';
                const menuIdStr = menuIdRaw !== '' && menuIdRaw != null ? String(menuIdRaw) : '';
                let menuName =
                    data.kitchenMenuItemNameEnglish ||
                    data.kitchenMenuItemName ||
                    data.menuItemNameEnglish ||
                    data.menuItemName ||
                    data.nameEnglish ||
                    data.itemName ||
                    data.kitchenMenuItem?.nameEnglish ||
                    data.kitchenMenuItem?.name ||
                    '';

                const qtyStr = String(data.quantity ?? '');
                const uIdRaw =
                    data.unitId ??
                    data.uomId ??
                    data.measurementUnitId ??
                    data.rawMaterialUnitId ??
                    data.unit?.id ??
                    data.uom?.id ??
                    '';
                const uIdStr = uIdRaw !== '' && uIdRaw != null ? String(uIdRaw) : '';
                let unitName =
                    data.unitNameEnglish ||
                    data.unitName ||
                    data.uomNameEnglish ||
                    data.uomName ||
                    data.unit?.nameEnglish ||
                    data.unit?.name ||
                    data.unitSymbolEnglish ||
                    data.uomSymbol ||
                    '';

                if (!menuName && menuIdStr) {
                    try {
                        const menuItemRes = await getKitchenMenuItemById(menuIdStr);
                        const mItem =
                            menuItemRes?.data?.data?.['Kitchen MenuItem Details'] ||
                            menuItemRes?.data?.data?.['Kitchen Menu Item Details'] ||
                            menuItemRes?.data?.data?.['Menu Item Details'] ||
                            menuItemRes?.data?.data ||
                            menuItemRes?.data;
                        const resolvedM = Array.isArray(mItem) ? mItem[0] : mItem;
                        if (resolvedM) {
                            menuName =
                                resolvedM.nameEnglish ||
                                resolvedM.kitchenMenuItemNameEnglish ||
                                resolvedM.kitchenMenuItemName ||
                                resolvedM.menuItemName ||
                                resolvedM.name ||
                                '';
                        }
                    } catch {
                        // Catalog lookup remains as fallback
                    }
                }

                if (!unitName && uIdStr) {
                    try {
                        const unitRes = await getRawMaterialUnitById(uIdStr);
                        const uRaw =
                            unitRes?.data?.data?.['Unit Details'] ||
                            unitRes?.data?.['Unit Details'] ||
                            unitRes?.data?.data ||
                            unitRes?.data;
                        const resolvedU = Array.isArray(uRaw) ? uRaw[0] : uRaw;
                        if (resolvedU) {
                            unitName =
                                resolvedU.nameEnglish ||
                                resolvedU.unitNameEnglish ||
                                resolvedU.name ||
                                resolvedU.unitName ||
                                resolvedU.symbolEnglish ||
                                '';
                        }
                    } catch {
                        // Catalog lookup remains as fallback
                    }
                }

                if (!active) return;

                setEditFallbackMeta({
                    organizationId: orgIdStr,
                    organizationName: orgName,
                    kitchenMenuItemId: menuIdStr,
                    kitchenMenuItemName: menuName,
                    unitId: uIdStr,
                    unitName,
                });

                if (orgIdStr) setSelectedOutlets([orgIdStr]);
                if (menuIdStr) setSelectedMenuItems([menuIdStr]);
                setDefaultQuantity(qtyStr);
                setDefaultUnitId(uIdStr);

                setIndividualRows([
                    {
                        rowKey: `${orgIdStr}__${menuIdStr}`,
                        id: data.id,
                        organizationId: orgIdStr,
                        organizationName: orgName,
                        kitchenMenuItemId: menuIdStr,
                        kitchenMenuItemName: menuName,
                        quantity: qtyStr,
                        unitId: uIdStr,
                        unitName,
                    },
                ]);
            } catch (err) {
                console.error('Failed to load consumption config details:', err);
                notify.error(err, 'Failed to load config details');
            } finally {
                if (active) setFetchingEditData(false);
            }
        };

        loadConfigDetail();
        return () => {
            active = false;
        };
    }, [isEditMode, editConfigId]);

    // If edit payload returned unit name without unitId, resolve matching unit ID once units load
    useEffect(() => {
        if (!isEditMode || !editFallbackMeta?.unitName || defaultUnitId || allUnitsCatalog.length === 0) {
            return;
        }
        const target = editFallbackMeta.unitName.trim().toLowerCase();
        const match = allUnitsCatalog.find((u) =>
            [u.nameEnglish, u.unitNameEnglish, u.name, u.unitName, u.symbolEnglish, u.symbol]
                .filter(Boolean)
                .some((v) => String(v).trim().toLowerCase() === target)
        );
        if (match?.id != null) {
            const matchedId = String(match.id);
            setDefaultUnitId(matchedId);
            setIndividualRows((prev) =>
                prev.map((r, idx) => (idx === 0 && !r.unitId ? { ...r, unitId: matchedId } : r))
            );
            setEditFallbackMeta((prev) => (prev ? { ...prev, unitId: matchedId } : prev));
        }
    }, [isEditMode, editFallbackMeta, defaultUnitId, allUnitsCatalog]);

    // In Create mode, keep combinations synced as selections change
    useEffect(() => {
        if (isEditMode) return;

        if (selectedOutlets.length === 0 || selectedMenuItems.length === 0) {
            setIndividualRows([]);
            return;
        }

        setIndividualRows((prev) => {
            const nextRows = [];

            selectedOutlets.forEach((orgId) => {
                selectedMenuItems.forEach((menuId) => {
                    const rowKey = `${orgId}__${menuId}`;
                    const existing = prev.find((r) => r.rowKey === rowKey);

                    if (existing) {
                        nextRows.push(existing);
                    } else {
                        nextRows.push({
                            rowKey,
                            organizationId: orgId,
                            kitchenMenuItemId: menuId,
                            quantity: defaultQuantity || '',
                            unitId: defaultUnitId || '',
                        });
                    }
                });
            });

            return nextRows;
        });
    }, [selectedOutlets, selectedMenuItems, isEditMode]);

    const handleApplyDefaultsToAll = () => {
        if (!defaultQuantity && !defaultUnitId) {
            notify.warning('Enter a default Quantity or Unit first');
            return;
        }
        setIndividualRows((prev) =>
            prev.map((r) => ({
                ...r,
                quantity: defaultQuantity || r.quantity,
                unitId: defaultUnitId || r.unitId,
            }))
        );
        notify.success('Default values applied to all individual rows');
    };

    const updateIndividualRow = (rowKey, field, value) => {
        setIndividualRows((prev) =>
            prev.map((r) => (r.rowKey === rowKey ? { ...r, [field]: value } : r))
        );
    };

    const removeIndividualRow = (rowKey) => {
        setIndividualRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
    };

    const handleSave = async () => {
        if (individualRows.length === 0) {
            notify.warning('No configuration entries to save.');
            return;
        }

        const invalidEntry = individualRows.find(
            (r) => !r.quantity || Number(r.quantity) <= 0 || !r.unitId
        );

        if (invalidEntry) {
            notify.warning('All individual rows must have a valid Quantity (> 0) and a selected Unit');
            return;
        }

        setSaving(true);
        const userId = Number(getUserIdFromToken()) || 1;

        try {
            const groupedByOrg = {};
            individualRows.forEach((row) => {
                if (!groupedByOrg[row.organizationId]) {
                    groupedByOrg[row.organizationId] = [];
                }
                groupedByOrg[row.organizationId].push({
                    ...(row.id ? { id: row.id } : {}),
                    kitchenMenuItemId: Number(row.kitchenMenuItemId),
                    quantity: Number(row.quantity),
                    unitId: Number(row.unitId),
                    isActive: true,
                });
            });

            await Promise.all(
                Object.entries(groupedByOrg).map(([orgId, items]) => {
                    const payload = {
                        organizationId: Number(orgId),
                        subOutletId: 0,
                        userId,
                        items,
                    };
                    return saveOrUpdateConsumptionConfig(payload);
                })
            );
            navigate('/menu-item/consumption');
        } catch (err) {
            console.error('Failed to save consumption configs:', err);
            notify.error(err?.response?.data?.msg || err?.response?.data?.message || 'Failed to save configurations');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Container>
            <div className="pt-2 pb-6 mx-auto space-y-4">
                <PageHeader
                    title={isEditMode ? 'Edit Menu Item Consumption' : 'Add Menu Item Per-Person Consumption'}
                    description=''
                    actions={
                        <button
                            type="button"
                            onClick={() => navigate('/menu-item/consumption')}
                            className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Back to List
                        </button>
                    }
                />

                {fetchingEditData ? (
                    <div className="flex items-center justify-center gap-2 py-20 text-gray-500 text-sm bg-white border border-[#E2E8F0] rounded-2xl">
                        <Loader2 size={18} className="animate-spin text-[#084E92]" />
                        Loading consumption configuration details…
                    </div>
                ) : (
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-6 shadow-xs">
                        {/* Single-Line Filter & Selection Bar */}
                        <div className="grid grid-cols-1 gap-3 md:flex md:items-end bg-[#F8FAFC] p-4 rounded-xl border border-gray-100">
                            <div className={isEditMode ? 'md:flex-1 min-w-0' : 'md:flex-[2] min-w-0'}>
                                <MultiSelectPopover
                                    label="Unit(s) *"
                                    placeholder="Select or search units..."
                                    options={outletOptions}
                                    selected={selectedOutlets}
                                    onChange={setSelectedOutlets}
                                    allLabelPrefix="All Units"
                                    badgeLabelPrefix="Selected Units"
                                    disabled={isEditMode || (isOutletUser && Boolean(effectiveOutletId))}
                                />
                            </div>

                            {!isEditMode && (
                                <div className="md:flex-[1.7] min-w-0">
                                    <label className="block text-xs font-semibold text-[#43474F] mb-1.5 whitespace-nowrap">
                                        Category
                                    </label>
                                    <SearchableSelect
                                        name="categoryFilter"
                                        value={selectedCategory}
                                        onChange={(e) => {
                                            setSelectedCategory(e.target.value);
                                            menuSearchRef.current = '';
                                            setMenuSearch('');
                                        }}
                                        options={categoryOptions}
                                        placeholder="All Categories"
                                        disabled={loadingCatalogs}
                                        className="h-10 text-xs"
                                    />
                                </div>
                            )}

                            <div className={isEditMode ? 'md:flex-[1.4] min-w-0' : 'md:flex-[2.5] min-w-0'}>
                                <MultiSelectPopover
                                    label="Menu Item(s) *"
                                    placeholder="Select or search menu items..."
                                    options={menuItemOptions}
                                    selected={selectedMenuItems}
                                    onChange={setSelectedMenuItems}
                                    resolveOptionLabel={resolveMenuItemName}
                                    onSearch={isEditMode ? undefined : handleMenuSearch}
                                    onLoadMore={isEditMode ? undefined : handleLoadMoreMenuItems}
                                    hasMore={!isEditMode && hasMoreMenuItems}
                                    loadingMore={loadingMoreMenuItems}
                                    allLabelPrefix="All Menu Items"
                                    badgeLabelPrefix="Selected Items"
                                    disabled={isEditMode}
                                    loading={loadingMenuItems}
                                />
                            </div>

                            <div className={isEditMode ? 'md:w-36 shrink-0' : 'md:w-32 shrink-0'}>
                                <label className="block text-xs font-semibold text-[#43474F] mb-1.5 whitespace-nowrap">
                                    {isEditMode ? 'Quantity' : 'Default Quantity'}
                                </label>
                                <input
                                    type="number"
                                    min="0.001"
                                    step="any"
                                    onKeyDown={blockNegativeKeys}
                                    value={defaultQuantity}
                                    onChange={(e) => {
                                        setDefaultQuantity(e.target.value);
                                        if (isEditMode && individualRows[0]) {
                                            updateIndividualRow(individualRows[0].rowKey, 'quantity', e.target.value);
                                        }
                                    }}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    placeholder="e.g. 10"
                                    className="w-full h-10 border border-[#C3C6D1] rounded-lg px-3.5 text-xs text-gray-800 bg-white placeholder-gray-400 outline-none focus:border-[#084E92] focus:ring-2 focus:ring-[#084E92]/15"
                                />
                            </div>

                            <div className={isEditMode ? 'md:flex-1 min-w-0' : 'md:flex-[1.8] min-w-0'}>
                                <label className="block text-xs font-semibold text-[rgb(67,71,79)] mb-1.5 whitespace-nowrap">
                                    {isEditMode ? 'Unit of measure' : 'Default Uom'}
                                </label>
                                <SearchableSelect
                                    name="defaultUnit"
                                    value={defaultUnitId}
                                    onChange={(e) => {
                                        setDefaultUnitId(e.target.value);
                                        if (isEditMode && individualRows[0]) {
                                            updateIndividualRow(individualRows[0].rowKey, 'unitId', e.target.value);
                                        }
                                    }}
                                    options={unitOptions}
                                    placeholder={isEditMode ? 'Select Unit of Measure' : 'Select Unit'}
                                    disabled={loadingCatalogs}
                                    className="h-10 text-xs"
                                />
                            </div>

                            {!isEditMode && (
                                <div className="md:shrink-0">
                                    <button
                                        type="button"
                                        onClick={handleApplyDefaultsToAll}
                                        disabled={individualRows.length === 0}
                                        className="w-full h-10 flex items-center justify-center gap-1.5 px-3.5 rounded-lg border border-[#084E92] bg-white text-[#084E92] hover:bg-blue-50 text-xs font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                                    >
                                        <RefreshCw size={13} />
                                        Apply to All Rows
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Row 3: Individual Item Breakdown Table */}
                        {individualRows.length > 0 && (
                            <div className="space-y-3 pt-2">
                                <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                                        Configurations ({individualRows.length})
                                    </h4>
                                </div>

                                <div className="border border-[#E2E8F0] rounded-xl overflow-hidden shadow-2xs">
                                    <table className="w-full text-xs text-left">
                                        <thead className="bg-[#EFF4FF] text-[#00376C] font-semibold uppercase">
                                            <tr>
                                                <th className="px-4 py-3 w-20">S No.</th>
                                                <th className="px-4 py-3">Unit</th>
                                                <th className="px-4 py-3">Menu Item</th>
                                                <th className="px-4 py-3 w-40">Quantity *</th>
                                                <th className="px-4 py-3 w-52">Unit of Measure *</th>
                                                {!isEditMode && <th className="px-4 py-3 w-16 text-center">Action</th>}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 bg-white">
                                            {individualRows.map((row, idx) => {
                                                const outletObj = outletOptions.find(
                                                    (o) => String(o.value) === String(row.organizationId)
                                                );
                                                const menuObj = menuItemOptions.find(
                                                    (m) => String(m.value) === String(row.kitchenMenuItemId)
                                                );

                                                return (
                                                    <tr key={row.rowKey} className="hover:bg-slate-50/60 transition">
                                                        <td className="px-4 py-2.5 font-mono text-gray-400">
                                                            {String(idx + 1).padStart(2, '0')}
                                                        </td>
                                                        <td className="px-4 py-2.5 font-medium text-gray-800">
                                                            {outletObj?.label || row.organizationName || `Outlet #${row.organizationId}`}
                                                        </td>
                                                        <td className="px-4 py-2.5 font-semibold text-[#084E92]">
                                                            {menuObj?.label ||
                                                                row.kitchenMenuItemName ||
                                                                resolveMenuItemName(row.kitchenMenuItemId) ||
                                                                `Item #${row.kitchenMenuItemId}`}
                                                        </td>
                                                        <td className="px-4 py-2.5">
                                                            <input
                                                                type="number"
                                                                min="0.001"
                                                                step="any"
                                                                onKeyDown={blockNegativeKeys}
                                                                onWheel={(e) => e.currentTarget.blur()}
                                                                value={row.quantity}
                                                                onChange={(e) =>
                                                                    updateIndividualRow(row.rowKey, 'quantity', e.target.value)
                                                                }
                                                                placeholder="Qty"
                                                                className="w-full h-8 px-2.5 rounded-lg border border-[#C3C6D1] bg-white text-xs outline-none focus:border-[#084E92]"
                                                            />
                                                        </td>
                                                        <td className="px-4 py-2.5">
                                                            <SearchableSelect
                                                                name={`unit_${row.rowKey}`}
                                                                value={row.unitId}
                                                                onChange={(e) =>
                                                                    updateIndividualRow(row.rowKey, 'unitId', e.target.value)
                                                                }
                                                                options={unitOptions}
                                                                placeholder="Select Unit"
                                                            />
                                                        </td>
                                                        {!isEditMode && (
                                                            <td className="px-4 py-2.5 text-center">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeIndividualRow(row.rowKey)}
                                                                    className="p-1 text-gray-400 hover:text-red-500 rounded transition cursor-pointer"
                                                                    title="Remove entry"
                                                                >
                                                                    <Trash2 size={15} />
                                                                </button>
                                                            </td>
                                                        )}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}

                        {/* Footer Actions */}
                        <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
                            <button
                                type="button"
                                onClick={() => navigate('/menu-item/consumption')}
                                className="px-6 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-gray-600 bg-white hover:bg-gray-50 cursor-pointer"
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving || orgScopeLoading || individualRows.length === 0}
                                className="px-6 py-2.5 rounded-xl bg-[#084E92] text-white text-xs font-semibold shadow-md hover:bg-[#063b6f] disabled:opacity-60 cursor-pointer"
                            >
                                {saving ? 'Saving...' : isEditMode ? 'Update Consumption' : `Save Consumption (${individualRows.length})`}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </Container>
    );
};

export default CreateMenuItemConsumption;