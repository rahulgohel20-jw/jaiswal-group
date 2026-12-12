import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Calendar, Plus, Trash2 } from 'lucide-react';
import { notify } from '@/utils/toast';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import SearchableSelect from '@/utils/SearchableSelect';
import BrandDropdown, { toBrandIdPayload } from '@/components/common/BrandDropdown';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from 'react-router';
import { getAllRawMaterialCategory, getAllRawMaterialItems, saveOpb } from '@/services/apiServices';
import AddRawMaterialCategoryModal from '../../raw-material/row-material-categories/AddRowMaterialCategoryModel';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import {
    extractRawMaterialPage,
    mergePaginatedItems,
    RAW_MATERIAL_PAGE_SIZE,
    RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getUserIdFromToken } from '../../../utils/auth';

const mapCategory = (item) => {
    const label = item.nameEnglish || item.categoryName || item.name || item.label || '';
    return {
        id: String(item.id),
        value: String(item.id),
        nameEnglish: label,
        label,
    };
};
const userId = getUserIdFromToken();
const normalizeSubUnit = (item) => ({
    id: item.id,
    name: item.subOutletName || item.name || '',
    code: item.companyCode || item.code || '',
    organizationId: item.organizationId || item.outletId,
    status: item.isActive !== false ? 'active' : 'inactive',
    originalData: item,
});

let rowIdCounter = 1;
// Disallow negative numbers and prevent typing '-' or 'e'
const sanitizeNonNegative = (val) => {
    if (val === '') return '';
    const num = Number(val);
    if (isNaN(num) || num < 0) return '0';
    return String(val);
};

const blockNegativeKeys = (e) => {
    if (e.key === '-' || e.key === 'e' || e.key === 'E') {
        e.preventDefault();
    }
};

const OpbStockCreateRequest = () => {
    const navigate = useNavigate();

    const {
        loading: orgScopeLoading,
        error: orgScopeError,
        isOutletUser,
        showUnitDropdown,
        units,
        selectedUnitId,
        setSelectedUnitId,
        effectiveOutletId,
        getSubOutlets,
        getSubLocations,
    } = useOrgScope();

    const [createdDate, setCreatedDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [outlet, setOutlet] = useState('');
    const [subOutlet, setSubOutlet] = useState('');
    const [subLocation, setSubLocation] = useState('');
    const [unitError, setUnitError] = useState('');
    const [subUnits, setSubUnits] = useState([]);
    const [subLocations, setSubLocations] = useState([]);
    const [subUnitsLoading, setSubUnitsLoading] = useState(false);
    const [subLocationsLoading, setSubLocationsLoading] = useState(false);
    const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
    const [categories, setCategories] = useState([]);
    const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
    const [categoriesLoading, setCategoriesLoading] = useState(false);
    const [categoriesError, setCategoriesError] = useState(null);
    const [items, setItems] = useState([]);
    const [itemsLoading, setItemsLoading] = useState(false);
    const [itemsPage, setItemsPage] = useState(1);
    const [hasMoreItems, setHasMoreItems] = useState(false);
    const [loadingMoreItems, setLoadingMoreItems] = useState(false);
    const [itemsSearch, setItemsSearch] = useState('');
    const loadingMoreItemsRef = useRef(false);
    const itemsCategoryKeyRef = useRef('');
    const itemsSearchRef = useRef('');
    const itemsSearchTimerRef = useRef(null);
    const itemsCacheRef = useRef(new Map());
    const [selectedItems, setSelectedItems] = useState([]);
    const [saving, setSaving] = useState(false);

    const outletOptions = useMemo(
        () =>
            (units || [])
                .filter((unit) => unit?.id != null && String(unit.id).toUpperCase() !== 'ALL')
                .map((unit) => ({
                    value: String(unit.id),
                    label: `${unit.name}${unit.code ? ` (${unit.code})` : ''}`,
                })),
        [units]
    );

    // Check if current outlet value exists in the options list
    const isOutletValid = useMemo(() => {
        return outletOptions.some((opt) => opt.value === String(outlet));
    }, [outletOptions, outlet]);

    const hasSelectedUnit = Boolean(isOutletUser ? effectiveOutletId : outlet);

    useEffect(() => {
        if (orgScopeLoading) return;

        if (isOutletUser && effectiveOutletId) {
            setOutlet(String(effectiveOutletId));
        } else {
            // Group & Company users start with an empty string
            setOutlet('');
        }
    }, [isOutletUser, effectiveOutletId, orgScopeLoading]);

    const fetchSubUnits = useCallback(() => {
        if (!outlet) {
            setSubUnits([]);
            return;
        }
        const list = getSubOutlets(outlet);
        const safeList = Array.isArray(list) ? list : [];
        setSubUnits(safeList.map(normalizeSubUnit));
        setSubUnitsLoading(false);
    }, [outlet, getSubOutlets]);

    useEffect(() => {
        fetchSubUnits();
    }, [fetchSubUnits]);

    const subOutletOptions = useMemo(
        () =>
            subUnits.map((sub) => ({
                value: String(sub.id),
                label: `${sub.name}${sub.code ? ` (${sub.code})` : ''}`,
            })),
        [subUnits]
    );

    /* Fetch Sub-Locations when Sub-Outlet changes */
    useEffect(() => {
        if (!subOutlet) {
            setSubLocations([]);
            setSubLocation('');
            return;
        }
        const locs = getSubLocations(subOutlet);
        setSubLocations(Array.isArray(locs) ? locs : []);
        setSubLocationsLoading(false);
    }, [subOutlet, getSubLocations]);

    const subLocationOptions = useMemo(
        () =>
            subLocations.map((loc) => ({
                value: String(loc.id),
                label: `${loc.subLocationName || loc.locationName || loc.name || `Sub Location #${loc.id}`}${loc.locationType || loc.type ? ` (${loc.locationType || loc.type})` : ''
                    }`,
            })),
        [subLocations]
    );

    const fetchCategories = useCallback(async () => {
        setCategoriesLoading(true);
        setCategoriesError(null);

        try {
            const res = await getAllRawMaterialCategory(0);
            const raw =
                res?.data?.data?.['Raw Material Category Details'] || [];

            const mapped = Array.isArray(raw)
                ? raw.filter((c) => c?.id != null && c.isActive !== false).map(mapCategory)
                : [];

            setCategories(mapped);
        } catch (err) {
            console.error('Failed to load categories:', err);
            setCategoriesError('Failed to load categories');
            notify.error(err, 'Failed to load categories');
            setCategories([]);
        } finally {
            setCategoriesLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchCategories();
    }, [fetchCategories]);

    const handleCategorySaved = async (newCategory) => {
        await fetchCategories();

        if (newCategory?.id != null) {
            const newId = String(newCategory.id);
            setSelectedCategoryIds((prev) =>
                prev.includes(newId) ? prev : [...prev, newId]
            );
        }
    };

    const mapRawMaterialItem = (item) => ({
        id: item.id,
        itemType: 'Raw Material',
        itemName: item.nameEnglish || item.name || '',
        nameEnglish: item.nameEnglish || item.name || '',
        itemCode: item.itemCode || item.code || item.sku || '',
        code: item.itemCode || item.code || item.sku || '',
        category: item.rawMaterialCat?.nameEnglish || item.rawMaterialCategoryName || '',
        unit: item.unit?.nameEnglish || item.unitName || '',
        unitId: item.unitId ?? item.unit?.id ?? null,
        allowedUnits: (item.allowedUnits || []).map((u) => ({
            id: u.id,
            name: u.nameEnglish,
        })),
        opbStock: item.opbStock ?? 0,
        currentStock: item.currentStock || item.opbStock || 0,
        minStock: item.minStock ?? 0,
        price: item.supplierRate ?? item.unitRate ?? item.price ?? 0,
        supplierRate: item.supplierRate ?? item.unitRate ?? item.price ?? 0,
        expiryDate: item.expiryDate ?? null,
        originalData: item,
    });

    useEffect(() => {
        let cancelled = false;

        if (selectedCategoryIds.length === 0) {
            itemsCategoryKeyRef.current = '';
            loadingMoreItemsRef.current = false;
            setItems([]);
            setItemsPage(1);
            setHasMoreItems(false);
            setItemsLoading(false);
            setLoadingMoreItems(false);
            return;
        }

        const categoryKey = selectedCategoryIds.map(String).join(',');
        const searchTerm = itemsSearch.trim();
        const requestKey = `${categoryKey}::${searchTerm}`;
        itemsCategoryKeyRef.current = requestKey;
        loadingMoreItemsRef.current = false;
        setItemsPage(1);
        setHasMoreItems(false);
        setLoadingMoreItems(false);

        const fetchItems = async () => {
            setItemsLoading(true);
            try {
                const res = await getAllRawMaterialItems(
                    selectedCategoryIds,
                    0,
                    '',
                    searchTerm,
                    1,
                    RAW_MATERIAL_PAGE_SIZE
                );
                const { items: rawItems, hasMore } = extractRawMaterialPage(
                    res,
                    1,
                    RAW_MATERIAL_PAGE_SIZE
                );

                if (cancelled || itemsCategoryKeyRef.current !== requestKey) return;
                const mapped = rawItems.map(mapRawMaterialItem);
                mapped.forEach((m) => {
                    if (m?.id != null) {
                        itemsCacheRef.current.set(String(m.id), m);
                    }
                });
                setItems(mergePaginatedItems([], mapped, 1));
                setItemsPage(1);
                setHasMoreItems(hasMore);
            } catch (err) {
                console.error('Failed to load items:', err);
                if (!cancelled) {
                    setItems([]);
                    setHasMoreItems(false);
                    notify.error(err, 'Failed to load items');
                }
            } finally {
                if (!cancelled) setItemsLoading(false);
            }
        };

        fetchItems();
        return () => {
            cancelled = true;
        };
    }, [selectedCategoryIds, itemsSearch]);

    useEffect(() => {
        return () => {
            if (itemsSearchTimerRef.current) {
                clearTimeout(itemsSearchTimerRef.current);
            }
        };
    }, []);

    const handleItemsSearch = useCallback((term) => {
        const trimmed = (term ?? '').trim();
        if (itemsSearchTimerRef.current) {
            clearTimeout(itemsSearchTimerRef.current);
        }
        if (trimmed === itemsSearchRef.current) return;
        itemsSearchTimerRef.current = setTimeout(() => {
            itemsSearchRef.current = trimmed;
            setItemsSearch(trimmed);
        }, RAW_MATERIAL_SEARCH_DEBOUNCE_MS);
    }, []);

    const handleLoadMoreItems = useCallback(async () => {
        if (
            selectedCategoryIds.length === 0 ||
            !hasMoreItems ||
            loadingMoreItemsRef.current ||
            itemsLoading
        ) {
            return;
        }

        const requestKey = itemsCategoryKeyRef.current;
        const activeSearch = itemsSearchRef.current;
        const nextPage = itemsPage + 1;
        loadingMoreItemsRef.current = true;
        setLoadingMoreItems(true);

        try {
            const res = await getAllRawMaterialItems(
                selectedCategoryIds,
                0,
                '',
                activeSearch,
                nextPage,
                RAW_MATERIAL_PAGE_SIZE
            );
            if (itemsCategoryKeyRef.current !== requestKey) return;

            const { items: rawItems, hasMore } = extractRawMaterialPage(
                res,
                nextPage,
                RAW_MATERIAL_PAGE_SIZE
            );
            const mapped = rawItems.map(mapRawMaterialItem);
            mapped.forEach((m) => {
                if (m?.id != null) {
                    itemsCacheRef.current.set(String(m.id), m);
                }
            });
            setItems((prev) => mergePaginatedItems(prev, mapped, nextPage));
            setItemsPage(nextPage);
            setHasMoreItems(hasMore);
        } catch (err) {
            console.error('Failed to load more items:', err);
        } finally {
            loadingMoreItemsRef.current = false;
            setLoadingMoreItems(false);
        }
    }, [selectedCategoryIds, hasMoreItems, itemsLoading, itemsPage]);

    const buildOpbItemRow = (item) => {
        const allowedUnits = item.allowedUnits?.length
            ? item.allowedUnits.map((unit) => ({
                id: unit.id,
                name: unit.name,
            }))
            : item.unit
                ? [{ id: item.unitId ?? null, name: item.unit }]
                : [];

        return {
            rowId: rowIdCounter++,
            itemId: item.id,
            itemType: 'Raw Material',
            category: item.category || '',
            itemName: item.itemName || '',
            allowedUnits: allowedUnits.map((unit) => ({ ...unit })),
            unit: item.unit || allowedUnits[0]?.name || '',
            unitId: item.unitId ?? allowedUnits[0]?.id ?? null,
            opb: item.opbStock != null ? String(item.opbStock) : '',
            minQty: item.minStock != null ? String(item.minStock) : '1',
            price: item.price ?? 0,
            expiryDate: item.expiryDate || '',
            batchNumber: '',
            brandId: undefined,
            brandName: '',
        };
    };

    const handleRawMaterialSelectionChange = (newIds) => {
        if (!hasSelectedUnit) {
            notify.warning('Please select unit first for adding raw material');
            return;
        }

        const nextIdSet = new Set((newIds || []).map(String));
        setSelectedItems((prev) => {
            const retained = prev.filter((row) => nextIdSet.has(String(row.itemId)));
            const retainedIds = new Set(retained.map((row) => String(row.itemId)));
            const addedRows = [];

            (newIds || []).forEach((id) => {
                const strId = String(id);
                if (retainedIds.has(strId)) return;
                const itemObj = items.find((it) => String(it.id) === strId) || itemsCacheRef.current.get(strId);
                if (itemObj) {
                    addedRows.push(buildOpbItemRow(itemObj));
                    retainedIds.add(strId);
                }
            });

            return [...retained, ...addedRows];
        });
    };

    const updateItemField = (rowId, field, value) => {
        let sanitizedValue = value;

        if (['opb', 'price', 'minQty'].includes(field)) {
            sanitizedValue = sanitizeNonNegative(value);
        }

        setSelectedItems((prev) =>
            prev.map((row) =>
                row.rowId === rowId
                    ? { ...row, [field]: sanitizedValue }
                    : row
            )
        );
    };

    const handleDeleteItem = (rowId) => {
        setSelectedItems((prev) => prev.filter((row) => row.rowId !== rowId));
    };

    const handleCancel = () => {
        navigate('/inventory/opb-stock-create-request-list');
    };

    const handleSave = async () => {
        const selectedOutletId = Number(outlet || effectiveOutletId);

        if (!selectedOutletId) {
            notify.warning('Please select unit first for adding raw material');
            setUnitError('Please select unit');
            return;
        }

        if (!selectedItems.length) {
            notify.warning('Add at least one item to the OPB stock details');
            return;
        }

        setSaving(true);

        try {
            const payload = {
                items: selectedItems.map((row) => ({
                    batchNumber: row.batchNumber || '',
                    expiryDate: row.expiryDate || '',
                    itemId: Number(row.itemId),
                    itemType: 'RAW_MATERIAL',
                    brandId: toBrandIdPayload(row.brandId),
                    // minStockAlert: Number(row.minQty) || 0,
                    quantity: Number(row.opb) || 1,
                    remarks: '',
                    unitId: Number(row.unitId) || 0,
                    unitRate: Number(row.price) || 0,
                })),
                opbDate: createdDate,
                organizationId: selectedOutletId,
                postDirectly: true,
                subOutletId: Number(subOutlet) || '',
                subLocationId: subLocation ? Number(subLocation) : null,
            };

            await saveOpb(payload, Number(getUserIdFromToken()));
            navigate('/inventory/opb-stock-create-request-list');
        } catch (err) {
            console.error('Failed to save OPB stock:', err);
            notify.error(
                err?.response?.data?.message ||
                'Failed to save OPB stock request'
            );
        } finally {
            setSaving(false);
        }
    };


    return (
        <Container>
            <div className="mx-auto pt-2 pb-6 space-y-3.5">
                <PageHeader
                    title="OPB Stock Create Request"
                    actions={
                        <button
                            type="button"
                            onClick={() => navigate('/inventory/opb-stock-create-request-list')}
                            className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Back to List
                        </button>
                    }
                    className="mb-2"
                />

                <div className="bg-white border border-[#E2E8F0] rounded-2xl mt-4 relative">
                    <div className="px-6 py-4 border-b border-[#E2E8F0]">
                        <span className="font-semibold text-[#0F172A]">
                            Details
                        </span>
                    </div>

                    <div className="px-6 py-5 space-y-5">
                        <div className={`grid grid-cols-1 sm:grid-cols-2 ${isOutletUser ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
                            <div>
                                <label className="text-xs font-medium text-gray-600">
                                    Created Date
                                </label>

                                <div className="relative">
                                    <Calendar
                                        size={16}
                                        className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                                    />

                                    <input
                                        type="date"
                                        value={createdDate}
                                        onChange={(e) => setCreatedDate(e.target.value)}
                                        className="w-full h-10 border border-[#C3C6D1] rounded-lg pl-9 pr-3 outline-none text-gray-700"
                                    />
                                </div>
                            </div>
                            {
                                !isOutletUser && <div>
                                    <label className="text-xs font-medium text-gray-600">
                                        Unit <span className="text-red-500">*</span>
                                    </label>

                                    <SearchableSelect
                                        className="mt-1.5"
                                        options={outletOptions}
                                        value={isOutletValid ? outlet : ''}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setOutlet(val);
                                            setSubOutlet('');
                                            setSubLocation('');
                                            if (val) {
                                                setUnitError('');
                                            }
                                        }}
                                        placeholder={'Select Unit *'}
                                    />

                                    {unitError && (
                                        <p className="text-xs text-red-500 mt-1">
                                            {unitError}
                                        </p>
                                    )}

                                    {orgScopeError && (
                                        <p className="text-xs text-red-500 mt-1">
                                            {orgScopeError}
                                        </p>
                                    )}
                                </div>
                            }


                            <div>
                                <label className="text-xs font-medium text-gray-600">
                                    Sub-Unit <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                                </label>

                                <SearchableSelect
                                    className="mt-1.5"
                                    options={subOutletOptions}
                                    value={subOutlet}
                                    onChange={(e) => {
                                        setSubOutlet(e.target.value);
                                        setSubLocation('');
                                    }}
                                    disabled={!outlet || subUnitsLoading}
                                    placeholder={
                                        !outlet
                                            ? 'Select Unit first'
                                            : subUnitsLoading
                                                ? 'Loading sub-units...'
                                                : 'Select Sub-Unit'
                                    }
                                />
                            </div>

                            <div>
                                <label className="text-xs font-medium text-gray-600">
                                    Sub-Location <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                                </label>

                                <SearchableSelect
                                    className="mt-1.5"
                                    options={subLocationOptions}
                                    value={subLocation}
                                    onChange={(e) => setSubLocation(e.target.value)}
                                    disabled={!subOutlet || subLocationsLoading}
                                    placeholder={
                                        !subOutlet
                                            ? 'Select Sub-Outlet first'
                                            : subLocationsLoading
                                                ? 'Loading sub locations...'
                                                : 'Select Sub-Location'
                                    }
                                />
                            </div>
                        </div>

                        <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
                            <div>
                                <label className="text-xs font-medium text-gray-600">
                                    Select Raw Material Category
                                </label>

                                <MultiSelectFilter
                                    className="mt-1.5"
                                    options={categories}
                                    selected={selectedCategoryIds}
                                    onChange={setSelectedCategoryIds}
                                    loading={categoriesLoading}
                                    placeholder="All Categories"
                                    loadingPlaceholder="Loading categories..."
                                    allLabel="All"
                                    allSelectedLabel={`All Categories (${categories.length})`}
                                    emptyText="No categories found."
                                    fallbackLabelPrefix="Category"
                                />

                                {categoriesError && (
                                    <p className="text-xs text-red-500 mt-1">
                                        {categoriesError}
                                    </p>
                                )}
                            </div>

                            <div className="self-end w-full">
                                <label className="text-xs font-medium text-gray-600">
                                    Select Raw Material
                                </label>
                                <div className="relative mt-1.5">
                                    <MultiSelectFilter
                                        options={hasSelectedUnit ? items : []}
                                        selected={selectedItems.map((r) => String(r.itemId))}
                                        onChange={handleRawMaterialSelectionChange}
                                        disabled={!hasSelectedUnit || selectedCategoryIds.length === 0}
                                        loading={itemsLoading}
                                        hasMore={hasMoreItems}
                                        loadingMore={loadingMoreItems}
                                        onLoadMore={handleLoadMoreItems}
                                        onSearch={handleItemsSearch}
                                        placeholder={
                                            !hasSelectedUnit
                                                ? 'Please select unit first for adding raw material'
                                                : selectedCategoryIds.length === 0
                                                    ? 'Select Category first'
                                                    : 'Select Raw Materials...'
                                        }
                                        loadingPlaceholder="Loading items..."
                                        allLabel="All"
                                        allSelectedLabel={`All Materials (${items.length})`}
                                        emptyText="No raw materials found."
                                        fallbackLabelPrefix="Item"
                                        resolveFallbackName={(id) =>
                                            selectedItems.find((r) => String(r.itemId) === String(id))?.itemName || ''
                                        }
                                    />
                                    {!hasSelectedUnit && (
                                        <div
                                            className="absolute inset-0 z-10 cursor-pointer"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                notify.warning('Please select unit first for adding raw material');
                                            }}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-2xl mt-4 overflow-hidden">
                    <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0]">
                        <span className="font-semibold text-[#0F172A]">
                            OPB Stock Details
                        </span>

                        <span className="px-3 py-1 rounded-full border border-blue-200 bg-blue-50 text-[#084E92] text-xs font-medium">
                            {selectedItems.length}{' '}
                            {selectedItems.length === 1 ? 'Item' : 'Items'} Selected
                        </span>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-gray-500 text-xs">
                                    <th className="px-6 py-3 text-left font-medium">
                                        Category
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        Item Name
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        Brand
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        Unit
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        OPB
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        Min Qty
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        Price (₹)
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        Expiry Date
                                    </th>
                                    <th className="px-3 py-3 text-left font-medium">
                                        Batch Number
                                    </th>
                                    <th className="px-3 py-3 text-center font-medium">
                                        Action
                                    </th>
                                </tr>
                            </thead>

                            <tbody>
                                {selectedItems.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={10}
                                            className="px-6 py-8 text-center text-gray-400"
                                        >
                                            No items selected yet — search and add items above.
                                        </td>
                                    </tr>
                                ) : (
                                    selectedItems.map((row) => (
                                        <tr
                                            key={row.rowId}
                                            className="border-t border-[#F1F5F9]"
                                        >
                                            <td className="px-6 py-3 text-gray-700">
                                                {row.category}
                                            </td>

                                            <td className="px-3 py-3 text-[#084E92] font-medium">
                                                {row.itemName}
                                            </td>

                                            <td className="px-3 py-3 min-w-[160px]">
                                                <BrandDropdown
                                                    rawMaterialId={row.itemId}
                                                    outletId={Number(outlet || effectiveOutletId) || undefined}
                                                    subOutletId={Number(subOutlet) || undefined}
                                                    value={row.brandId}
                                                    savedBrandName={row.brandName}
                                                    onChange={(brandId, brand) =>
                                                        setSelectedItems((prev) =>
                                                            prev.map((r) =>
                                                                r.rowId === row.rowId
                                                                    ? { ...r, brandId, brandName: brand?.name || '' }
                                                                    : r
                                                            )
                                                        )
                                                    }
                                                />
                                            </td>

                                            <td className="px-3 py-3">
                                                <Select
                                                    value={row.unit}
                                                    onValueChange={(value) => {
                                                        setSelectedItems((prev) =>
                                                            prev.map((r) => {
                                                                if (r.rowId !== row.rowId) {
                                                                    return r;
                                                                }

                                                                const selectedUnit =
                                                                    (r.allowedUnits || []).find(
                                                                        (u) =>
                                                                            u.name === value
                                                                    );

                                                                return {
                                                                    ...r,
                                                                    unit: value,
                                                                    unitId:
                                                                        selectedUnit?.id ??
                                                                        r.unitId,
                                                                };
                                                            })
                                                        );
                                                    }}
                                                >
                                                    <SelectTrigger className="h-9 w-28 border-[#C3C6D1] rounded-lg">
                                                        <SelectValue />
                                                    </SelectTrigger>

                                                    <SelectContent>
                                                        {(
                                                            row.allowedUnits?.length
                                                                ? row.allowedUnits
                                                                : [
                                                                    {
                                                                        id: row.unitId,
                                                                        name: row.unit,
                                                                    },
                                                                ]
                                                        ).map((u) => (
                                                            <SelectItem
                                                                key={u.id ?? u.name}
                                                                value={u.name}
                                                            >
                                                                {u.name}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </td>

                                            <td className="px-3 py-3">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={row.opb}
                                                    onKeyDown={blockNegativeKeys}
                                                    onWheel={e => e.currentTarget.blur()}
                                                    onChange={(e) =>
                                                        updateItemField(
                                                            row.rowId,
                                                            'opb',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="w-20 h-9 border border-[#C3C6D1] rounded-lg px-2.5 outline-none"
                                                />
                                            </td>

                                            <td className="px-3 py-3">
                                                <input
                                                    type="number"
                                                    min="1"
                                                    value={row.minQty}
                                                    onKeyDown={blockNegativeKeys}
                                                    onWheel={e => e.currentTarget.blur()}
                                                    onChange={(e) =>
                                                        updateItemField(
                                                            row.rowId,
                                                            'minQty',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="w-20 h-9 border border-[#C3C6D1] rounded-lg px-2.5 outline-none"
                                                />
                                            </td>

                                            <td className="px-3 py-3">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={row.price}
                                                    onKeyDown={blockNegativeKeys}
                                                    onWheel={e => e.currentTarget.blur()}
                                                    onChange={(e) =>
                                                        updateItemField(
                                                            row.rowId,
                                                            'price',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="w-20 h-9 border border-[#C3C6D1] rounded-lg px-2.5 outline-none"
                                                />
                                            </td>

                                            <td className="px-3 py-3">
                                                <input
                                                    type="date"
                                                    value={row.expiryDate}
                                                    onChange={(e) =>
                                                        updateItemField(
                                                            row.rowId,
                                                            'expiryDate',
                                                            e.target.value
                                                        )
                                                    }
                                                    className="w-36 h-9 border border-[#C3C6D1] rounded-lg px-2.5 outline-none text-gray-600"
                                                />
                                            </td>

                                            <td className="px-3 py-3">
                                                <input
                                                    type="text"
                                                    value={row.batchNumber}
                                                    onChange={(e) =>
                                                        updateItemField(
                                                            row.rowId,
                                                            'batchNumber',
                                                            e.target.value
                                                        )
                                                    }
                                                    placeholder="BAT-XXX"
                                                    className="w-28 h-9 border border-[#C3C6D1] rounded-lg px-2.5 outline-none"
                                                />
                                            </td>

                                            <td className="px-3 py-3 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleDeleteItem(row.rowId)
                                                    }
                                                    className="inline-flex items-center justify-center text-red-400 hover:text-red-600 cursor-pointer"
                                                    title="Delete item"
                                                >
                                                    <Trash2 size={18} />
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="flex items-center justify-end gap-3 mt-5">
                    <button
                        type="button"
                        onClick={handleCancel}
                        className="px-6 py-2.5 rounded-xl border border-[#E2E8F0] text-sm text-gray-600 bg-white hover:bg-gray-50 cursor-pointer"
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving || orgScopeLoading}
                        className="px-6 py-2.5 rounded-xl bg-[#084E92] text-white text-sm shadow-md hover:bg-[#084E92]/90 disabled:opacity-60 cursor-pointer"
                    >
                        {saving ? 'Saving...' : 'Save'}
                    </button>
                </div>

                {isCategoryModalOpen && (
                    <AddRawMaterialCategoryModal
                        isOpen={isCategoryModalOpen}
                        onClose={() => setIsCategoryModalOpen(false)}
                        onSaved={handleCategorySaved}
                    />
                )}
            </div>
        </Container>
    );
};

export default OpbStockCreateRequest;