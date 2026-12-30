import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Calendar, CheckSquare, Plus, Trash2 } from 'lucide-react';
import { notify } from '@/utils/toast';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import SearchableSelect from '@/utils/SearchableSelect';
import BrandDropdown, { toBrandIdPayload } from '@/components/common/BrandDropdown';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from 'react-router';
import {
    getAllRawMaterialCategory,
    getAllRawMaterialItems,
    getAllRawMaterialUnits,
    saveOpb,
} from '@/services/apiServices';
import AddRawMaterialCategoryModal from '../../raw-material/row-material-categories/AddRowMaterialCategoryModel';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import {
    extractRawMaterialPage,
    mergePaginatedItems,
    RAW_MATERIAL_PAGE_SIZE,
    RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import {
    ITEM_TYPE_FINISHED_FOOD,
    ITEM_TYPE_RAW_MATERIAL,
    extractUnitList,
    fetchFinishedFoodItemsPage,
    fetchMenuCategoryList,
    mapCatalogCategory as mapCategory,
} from '@/utils/finishedFoodCatalog';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getUserIdFromToken } from '../../../utils/auth';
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
    const [activeItemType, setActiveItemType] = useState(ITEM_TYPE_RAW_MATERIAL);
    const [selectedRawCategoryIds, setSelectedRawCategoryIds] = useState([]);
    const [selectedMenuCategoryIds, setSelectedMenuCategoryIds] = useState([]);
    const [rawCategories, setRawCategories] = useState([]);
    const [menuCategories, setMenuCategories] = useState([]);
    const [allUnits, setAllUnits] = useState([]);
    const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
    const [categoriesLoading, setCategoriesLoading] = useState(false);
    const [menuCategoriesLoading, setMenuCategoriesLoading] = useState(false);
    const [categoriesError, setCategoriesError] = useState(null);
    const [menuCategoriesError, setMenuCategoriesError] = useState(null);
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
    const [checkedRowIds, setCheckedRowIds] = useState([]);
    const [bulkQty, setBulkQty] = useState('');
    const [bulkPrice, setBulkPrice] = useState('');
    const [bulkExpiryDate, setBulkExpiryDate] = useState('');
    const [saving, setSaving] = useState(false);

    const isFinishedFoodMode = activeItemType === ITEM_TYPE_FINISHED_FOOD;
    const activeCategories = isFinishedFoodMode ? menuCategories : rawCategories;
    const activeSelectedCategoryIds = isFinishedFoodMode
        ? selectedMenuCategoryIds
        : selectedRawCategoryIds;
    const activeCategoriesLoading = isFinishedFoodMode
        ? menuCategoriesLoading
        : categoriesLoading;
    const activeCategoriesError = isFinishedFoodMode
        ? menuCategoriesError
        : categoriesError;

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

            setRawCategories(mapped);
        } catch (err) {
            console.error('Failed to load categories:', err);
            setCategoriesError('Failed to load categories');
            notify.error(err, 'Failed to load categories');
            setRawCategories([]);
        } finally {
            setCategoriesLoading(false);
        }
    }, []);

    const fetchMenuCategories = useCallback(async () => {
        setMenuCategoriesLoading(true);
        setMenuCategoriesError(null);

        try {
            const mapped = await fetchMenuCategoryList();
            setMenuCategories(mapped);
        } catch (err) {
            console.error('Failed to load menu categories:', err);
            setMenuCategoriesError('Failed to load menu categories');
            notify.error(err, 'Failed to load menu categories');
            setMenuCategories([]);
        } finally {
            setMenuCategoriesLoading(false);
        }
    }, []);

    const fetchAllUnits = useCallback(async () => {
        try {
            const res = await getAllRawMaterialUnits();
            setAllUnits(extractUnitList(res));
        } catch (err) {
            console.error('Failed to load units:', err);
            setAllUnits([]);
        }
    }, []);

    useEffect(() => {
        fetchCategories();
        fetchMenuCategories();
        fetchAllUnits();
    }, [fetchCategories, fetchMenuCategories, fetchAllUnits]);

    useEffect(() => {
        if (!allUnits.length) return;
        const defaultUnit =
            allUnits.find((u) => /^(kg|kilogram)/i.test(u.name)) || allUnits[0];
        if (!defaultUnit) return;

        setSelectedItems((prev) =>
            prev.map((row) => {
                if (row.itemType !== ITEM_TYPE_FINISHED_FOOD) return row;
                const nextAllowed =
                    row.allowedUnits?.length > 0 ? row.allowedUnits : allUnits;
                if (row.unitId && row.unit) {
                    return row.allowedUnits?.length
                        ? row
                        : { ...row, allowedUnits: nextAllowed.map((u) => ({ ...u })) };
                }
                return {
                    ...row,
                    allowedUnits: nextAllowed.map((u) => ({ ...u })),
                    unit: row.unit || defaultUnit.name,
                    unitId: row.unitId || defaultUnit.id,
                };
            })
        );
    }, [allUnits]);

    const menuCategoryNameMap = useMemo(() => {
        const map = new Map();
        menuCategories.forEach((cat) => {
            if (cat?.id != null) {
                map.set(String(cat.id), cat.label || cat.nameEnglish || '');
            }
        });
        return map;
    }, [menuCategories]);

    const handleCategorySaved = async (newCategory) => {
        await fetchCategories();

        if (newCategory?.id != null) {
            const newId = String(newCategory.id);
            setSelectedRawCategoryIds((prev) =>
                prev.includes(newId) ? prev : [...prev, newId]
            );
        }
    };

    const mapRawMaterialItem = (item) => ({
        id: item.id,
        itemType: ITEM_TYPE_RAW_MATERIAL,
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

    const mapFinishedFoodItem = useCallback(
        (item) => {
            const catId = item?.categoryId != null ? String(item.categoryId) : '';
            const categoryLabel =
                item?.categoryName ||
                item?.menuCategoryName ||
                item?.menuCategory?.nameEnglish ||
                item?.menuCategory?.name ||
                (catId ? menuCategoryNameMap.get(catId) : '') ||
                '';

            return {
                id: item.id,
                itemType: ITEM_TYPE_FINISHED_FOOD,
                itemName: item.nameEnglish || item.name || '',
                nameEnglish: item.nameEnglish || item.name || '',
                itemCode: item.itemCode || item.code || '',
                code: item.itemCode || item.code || '',
                category: categoryLabel,
                unit: item.unitName || item.unit?.nameEnglish || '',
                unitId: item.unitId ?? item.uomId ?? item.unit?.id ?? null,
                allowedUnits: allUnits,
                opbStock: null,
                currentStock: 0,
                minStock: 1,
                price: item.costPrice ?? item.unitRate ?? item.rate ?? item.price ?? 0,
                expiryDate: null,
                originalData: item,
            };
        },
        [allUnits, menuCategoryNameMap]
    );

    const fetchItemPageForMode = useCallback(
        async ({ mode, catIds, searchTerm, page }) => {
            if (mode === ITEM_TYPE_RAW_MATERIAL) {
                const res = await getAllRawMaterialItems(
                    catIds,
                    0,
                    '',
                    searchTerm,
                    page,
                    RAW_MATERIAL_PAGE_SIZE
                );
                const { items: rawItems, hasMore } = extractRawMaterialPage(
                    res,
                    page,
                    RAW_MATERIAL_PAGE_SIZE
                );
                return {
                    items: rawItems.map(mapRawMaterialItem),
                    hasMore,
                };
            }

            const extracted = await fetchFinishedFoodItemsPage({
                categoryIds: catIds,
                totalMenuCategories: menuCategories.length,
                searchTerm,
                page,
                pageSize: RAW_MATERIAL_PAGE_SIZE,
            });
            return {
                items: extracted.items.map(mapFinishedFoodItem),
                hasMore: extracted.hasMore,
            };
        },
        [mapFinishedFoodItem, menuCategories.length]
    );

    useEffect(() => {
        let cancelled = false;

        if (activeSelectedCategoryIds.length === 0) {
            itemsCategoryKeyRef.current = '';
            loadingMoreItemsRef.current = false;
            setItems([]);
            setItemsPage(1);
            setHasMoreItems(false);
            setItemsLoading(false);
            setLoadingMoreItems(false);
            return;
        }

        const categoryKey = activeSelectedCategoryIds.map(String).join(',');
        const searchTerm = itemsSearch.trim();
        const requestKey = `${activeItemType}::${categoryKey}::${searchTerm}`;
        itemsCategoryKeyRef.current = requestKey;
        loadingMoreItemsRef.current = false;
        setItemsPage(1);
        setHasMoreItems(false);
        setLoadingMoreItems(false);

        const fetchItems = async () => {
            setItemsLoading(true);
            try {
                const { items: mapped, hasMore } = await fetchItemPageForMode({
                    mode: activeItemType,
                    catIds: activeSelectedCategoryIds,
                    searchTerm,
                    page: 1,
                });

                if (cancelled || itemsCategoryKeyRef.current !== requestKey) return;
                mapped.forEach((m) => {
                    if (m?.id != null) {
                        itemsCacheRef.current.set(`${activeItemType}:${m.id}`, m);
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
    }, [activeItemType, activeSelectedCategoryIds, itemsSearch, fetchItemPageForMode]);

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
            activeSelectedCategoryIds.length === 0 ||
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
            const { items: mapped, hasMore } = await fetchItemPageForMode({
                mode: activeItemType,
                catIds: activeSelectedCategoryIds,
                searchTerm: activeSearch,
                page: nextPage,
            });
            if (itemsCategoryKeyRef.current !== requestKey) return;

            mapped.forEach((m) => {
                if (m?.id != null) {
                    itemsCacheRef.current.set(`${activeItemType}:${m.id}`, m);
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
    }, [
        activeItemType,
        activeSelectedCategoryIds,
        hasMoreItems,
        itemsLoading,
        itemsPage,
        fetchItemPageForMode,
    ]);

    const handleItemTypeChange = (nextType) => {
        if (nextType === activeItemType) return;
        if (itemsSearchTimerRef.current) {
            clearTimeout(itemsSearchTimerRef.current);
        }
        itemsSearchRef.current = '';
        setItemsSearch('');
        setItems([]);
        setItemsPage(1);
        setHasMoreItems(false);
        setActiveItemType(nextType);
    };

    const buildOpbItemRow = (item) => {
        const isFinishedFood = item.itemType === ITEM_TYPE_FINISHED_FOOD;
        const fallbackUnits = isFinishedFood ? allUnits : [];
        const allowedUnits = item.allowedUnits?.length
            ? item.allowedUnits.map((unit) => ({
                id: unit.id,
                name: unit.name,
            }))
            : item.unit
                ? [{ id: item.unitId ?? null, name: item.unit }]
                : fallbackUnits.map((unit) => ({ ...unit }));

        const preferredDefaultUnit = isFinishedFood
            ? allowedUnits.find((u) => /^(kg|kilogram)/i.test(u.name)) || allowedUnits[0]
            : allowedUnits[0];

        return {
            rowId: rowIdCounter++,
            itemId: item.id,
            itemType: item.itemType || ITEM_TYPE_RAW_MATERIAL,
            category: item.category || '',
            itemName: item.itemName || '',
            allowedUnits: allowedUnits.map((unit) => ({ ...unit })),
            unit: item.unit || preferredDefaultUnit?.name || '',
            unitId: item.unitId ?? preferredDefaultUnit?.id ?? null,
            opb: item.opbStock != null ? String(item.opbStock) : '',
            minQty: item.minStock != null ? String(item.minStock) : '1',
            price: item.price ?? 0,
            expiryDate: item.expiryDate || '',
            batchNumber: '',
            brandId: isFinishedFood ? null : undefined,
            brandName: '',
        };
    };

    const activeSelectedItemIds = useMemo(
        () =>
            selectedItems
                .filter((r) => r.itemType === activeItemType)
                .map((r) => String(r.itemId)),
        [selectedItems, activeItemType]
    );

    const handleItemSelectionChange = (newIds) => {
        if (!hasSelectedUnit) {
            notify.warning(
                isFinishedFoodMode
                    ? 'Please select unit first for adding finished food'
                    : 'Please select unit first for adding raw material'
            );
            return;
        }

        const nextIdSet = new Set((newIds || []).map(String));
        setSelectedItems((prev) => {
            const otherTypeRows = prev.filter((row) => row.itemType !== activeItemType);
            const sameTypeRetained = prev.filter(
                (row) => row.itemType === activeItemType && nextIdSet.has(String(row.itemId))
            );
            const retainedIds = new Set(sameTypeRetained.map((row) => String(row.itemId)));
            const addedRows = [];

            (newIds || []).forEach((id) => {
                const strId = String(id);
                if (retainedIds.has(strId)) return;
                const itemObj =
                    items.find((it) => String(it.id) === strId) ||
                    itemsCacheRef.current.get(`${activeItemType}:${strId}`);
                if (itemObj) {
                    addedRows.push(buildOpbItemRow(itemObj));
                    retainedIds.add(strId);
                }
            });

            return [...otherTypeRows, ...sameTypeRetained, ...addedRows];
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
        setCheckedRowIds((prev) => prev.filter((id) => id !== rowId));
    };

    const validCheckedRowIds = useMemo(() => {
        const existingRowIds = new Set(selectedItems.map((r) => r.rowId));
        return checkedRowIds.filter((id) => existingRowIds.has(id));
    }, [checkedRowIds, selectedItems]);

    const checkedRowIdSet = useMemo(
        () => new Set(validCheckedRowIds),
        [validCheckedRowIds]
    );

    const isAllRowsSelected =
        selectedItems.length > 0 && validCheckedRowIds.length === selectedItems.length;
    const isSomeRowsSelected =
        validCheckedRowIds.length > 0 && validCheckedRowIds.length < selectedItems.length;

    const handleToggleSelectAllRows = (checked) => {
        if (checked) {
            setCheckedRowIds(selectedItems.map((r) => r.rowId));
        } else {
            setCheckedRowIds([]);
        }
    };

    const handleToggleRowSelection = (rowId) => {
        setCheckedRowIds((prev) =>
            prev.includes(rowId) ? prev.filter((id) => id !== rowId) : [...prev, rowId]
        );
    };

    const handleApplyBulkValues = (scope) => {
        if (selectedItems.length === 0) {
            notify.warning('Add at least one item first.');
            return;
        }
        if (scope === 'selected' && validCheckedRowIds.length === 0) {
            notify.warning('Select at least one row or use Apply to All.');
            return;
        }

        const hasQty = bulkQty !== '';
        const hasPrice = bulkPrice !== '';
        const hasExpiry = bulkExpiryDate !== '';

        if (!hasQty && !hasPrice && !hasExpiry) {
            notify.warning('Enter OPB Qty, Price, or Expiry Date to apply.');
            return;
        }

        const applyToAll = scope === 'all' || isAllRowsSelected;
        const nextQty = hasQty ? sanitizeNonNegative(bulkQty) : null;
        const nextPrice = hasPrice ? sanitizeNonNegative(bulkPrice) : null;

        setSelectedItems((prev) =>
            prev.map((row) => {
                if (!applyToAll && !checkedRowIdSet.has(row.rowId)) {
                    return row;
                }
                return {
                    ...row,
                    ...(hasQty ? { opb: nextQty } : {}),
                    ...(hasPrice ? { price: nextPrice } : {}),
                    ...(hasExpiry ? { expiryDate: bulkExpiryDate } : {}),
                };
            })
        );

        const updatedFields = [
            hasQty ? 'OPB Qty' : null,
            hasPrice ? 'Price' : null,
            hasExpiry ? 'Expiry Date' : null,
        ].filter(Boolean);
        const count = applyToAll ? selectedItems.length : validCheckedRowIds.length;
        notify.success(
            `Updated ${updatedFields.join(', ')} for ${count} ${count === 1 ? 'item' : 'items'}.`
        );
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

        const missingUnitRow = selectedItems.find((row) => !Number(row.unitId));
        if (missingUnitRow) {
            notify.warning(`Please select unit for ${missingUnitRow.itemName || 'item'}`);
            return;
        }

        setSaving(true);

        try {
            const payload = {
                items: selectedItems.map((row) => ({
                    batchNumber: row.batchNumber || '',
                    expiryDate: row.expiryDate || '',
                    itemId: Number(row.itemId),
                    itemType: row.itemType || ITEM_TYPE_RAW_MATERIAL,
                    brandId:
                        row.itemType === ITEM_TYPE_FINISHED_FOOD
                            ? null
                            : toBrandIdPayload(row.brandId),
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
                    <div className="px-6 py-5 space-y-5">
                        <div className={`grid grid-cols-1 sm:grid-cols-2 ${isOutletUser ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
                            <div>
                                <label className="text-xs font-medium text-gray-600 block">
                                    Created Date
                                </label>

                                <div className="relative mt-1.5">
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
                                    <label className="text-xs font-medium text-gray-600 block">
                                        Unit <span className="text-red-500">*</span>
                                    </label>

                                    <SearchableSelect
                                        className="mt-1.5 h-10"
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
                                <label className="text-xs font-medium text-gray-600 block">
                                    Sub-Unit <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                                </label>

                                <SearchableSelect
                                    className="mt-1.5 h-10"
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
                                <label className="text-xs font-medium text-gray-600 block">
                                    Sub-Location <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                                </label>

                                <SearchableSelect
                                    className="mt-1.5 h-10"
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

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className="text-xs font-medium text-gray-600 block">
                                    Item Type
                                </label>
                                <Select
                                    value={activeItemType}
                                    onValueChange={handleItemTypeChange}
                                >
                                    <SelectTrigger className="mt-1.5 h-10! w-full border-[#C3C6D1] rounded-xl bg-white px-3 text-sm text-gray-800 shadow-none">
                                        <SelectValue placeholder="Select Item Type" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={ITEM_TYPE_RAW_MATERIAL}>
                                            Raw Material
                                        </SelectItem>
                                        <SelectItem value={ITEM_TYPE_FINISHED_FOOD}>
                                            Finished Food
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div>
                                <label className="text-xs font-medium text-gray-600 block">
                                    {isFinishedFoodMode ? 'Select Menu Category' : 'Select Raw Material Category'}
                                </label>

                                <MultiSelectFilter
                                    key={`cat-${activeItemType}`}
                                    className="mt-1.5"
                                    options={activeCategories}
                                    selected={activeSelectedCategoryIds}
                                    onChange={(nextIds) => {
                                        if (isFinishedFoodMode) {
                                            setSelectedMenuCategoryIds(nextIds);
                                        } else {
                                            setSelectedRawCategoryIds(nextIds);
                                        }
                                    }}
                                    loading={activeCategoriesLoading}
                                    placeholder="All Categories"
                                    loadingPlaceholder="Loading categories..."
                                    allLabel="All"
                                    allSelectedLabel={`All Categories (${activeCategories.length})`}
                                    emptyText="No categories found."
                                    fallbackLabelPrefix="Category"
                                />

                                {activeCategoriesError && (
                                    <p className="text-xs text-red-500 mt-1">
                                        {activeCategoriesError}
                                    </p>
                                )}
                            </div>

                            <div className="w-full">
                                <label className="text-xs font-medium text-gray-600 block">
                                    {isFinishedFoodMode ? 'Select Menu Items' : 'Select Raw Material'}
                                </label>
                                <div className="relative mt-1.5">
                                    <MultiSelectFilter
                                        key={`item-${activeItemType}`}
                                        options={hasSelectedUnit ? items : []}
                                        selected={activeSelectedItemIds}
                                        onChange={handleItemSelectionChange}
                                        disabled={!hasSelectedUnit || activeSelectedCategoryIds.length === 0}
                                        loading={itemsLoading}
                                        hasMore={hasMoreItems}
                                        loadingMore={loadingMoreItems}
                                        onLoadMore={handleLoadMoreItems}
                                        onSearch={handleItemsSearch}
                                        placeholder={
                                            !hasSelectedUnit
                                                ? 'Select Unit first'
                                                : activeSelectedCategoryIds.length === 0
                                                    ? 'Select Category first'
                                                    : isFinishedFoodMode
                                                        ? 'Select Menu Items...'
                                                        : 'Select Raw Materials...'
                                        }
                                        loadingPlaceholder="Loading items..."
                                        allLabel="All"
                                        allSelectedLabel={
                                            isFinishedFoodMode
                                                ? `All Menu Items (${items.length})`
                                                : `All Materials (${items.length})`
                                        }
                                        emptyText={
                                            isFinishedFoodMode
                                                ? 'No menu items found.'
                                                : 'No raw materials found.'
                                        }
                                        fallbackLabelPrefix="Item"
                                        resolveFallbackName={(id) =>
                                            selectedItems.find(
                                                (r) =>
                                                    r.itemType === activeItemType &&
                                                    String(r.itemId) === String(id)
                                            )?.itemName || ''
                                        }
                                    />
                                    {!hasSelectedUnit && (
                                        <div
                                            className="absolute inset-0 z-10 cursor-pointer"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                notify.warning(
                                                    isFinishedFoodMode
                                                        ? 'Please select unit first for adding finished food'
                                                        : 'Please select unit first for adding raw material'
                                                );
                                            }}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="bg-white border border-[#E2E8F0] rounded-2xl mt-4 overflow-hidden">
                    {selectedItems.length > 0 && (
                        <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-end justify-between gap-3">
                            <div className="flex flex-wrap items-end gap-3">
                                <label className="inline-flex items-center gap-2 h-8 px-2.5 rounded-lg border border-[#C3C6D1] bg-white text-xs font-semibold text-slate-700 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={isAllRowsSelected}
                                        ref={(el) => {
                                            if (el) el.indeterminate = isSomeRowsSelected;
                                        }}
                                        onChange={(e) => handleToggleSelectAllRows(e.target.checked)}
                                        className="w-3.5 h-3.5 accent-[#084E92] rounded cursor-pointer"
                                    />
                                    <span>
                                        Select All ({validCheckedRowIds.length}/{selectedItems.length})
                                    </span>
                                </label>

                                <div>
                                    <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                                        Set OPB Qty
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={bulkQty}
                                        onKeyDown={blockNegativeKeys}
                                        onWheel={(e) => e.currentTarget.blur()}
                                        onChange={(e) => setBulkQty(sanitizeNonNegative(e.target.value))}
                                        placeholder="Qty"
                                        className="w-24 h-8 bg-white border border-[#C3C6D1] rounded-lg px-2.5 text-xs outline-none focus:border-[#084E92]"
                                    />
                                </div>

                                <div>
                                    <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                                        Set Price (₹)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={bulkPrice}
                                        onKeyDown={blockNegativeKeys}
                                        onWheel={(e) => e.currentTarget.blur()}
                                        onChange={(e) => setBulkPrice(sanitizeNonNegative(e.target.value))}
                                        placeholder="Price"
                                        className="w-24 h-8 bg-white border border-[#C3C6D1] rounded-lg px-2.5 text-xs outline-none focus:border-[#084E92]"
                                    />
                                </div>

                                <div>
                                    <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                                        Set Expiry Date
                                    </label>
                                    <input
                                        type="date"
                                        value={bulkExpiryDate}
                                        onChange={(e) => setBulkExpiryDate(e.target.value)}
                                        className="w-36 h-8 bg-white border border-[#C3C6D1] rounded-lg px-2 text-xs outline-none text-gray-700 focus:border-[#084E92]"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => handleApplyBulkValues('selected')}
                                    disabled={validCheckedRowIds.length === 0}
                                    title={
                                        validCheckedRowIds.length === 0
                                            ? 'Select rows in the table first'
                                            : `Apply entered values to ${validCheckedRowIds.length} selected row(s)`
                                    }
                                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#084E92] bg-white text-[#084E92] hover:bg-blue-50 text-xs font-semibold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                >
                                    <CheckSquare size={13} />
                                    <span>
                                        Apply to Selected ({validCheckedRowIds.length})
                                    </span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => handleApplyBulkValues('all')}
                                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#084E92] text-white hover:bg-[#063c70] text-xs font-semibold transition cursor-pointer"
                                >
                                    <span>Apply to All ({selectedItems.length})</span>
                                </button>
                            </div>
                        </div>
                    )}

                    <div className="w-full overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="text-gray-500 text-[11px] border-b border-[#E2E8F0] bg-[#F8FAFC]">
                                    <th className="pl-3 pr-1 py-2.5 w-8 text-center">
                                        <input
                                            type="checkbox"
                                            checked={isAllRowsSelected}
                                            disabled={selectedItems.length === 0}
                                            ref={(el) => {
                                                if (el) el.indeterminate = isSomeRowsSelected;
                                            }}
                                            onChange={(e) => handleToggleSelectAllRows(e.target.checked)}
                                            title="Select all items"
                                            className="w-3.5 h-3.5 accent-[#084E92] rounded cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                        />
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        Category
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        Item Name
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        Brand
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        OPB
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        Unit
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        Price (₹)
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        Expiry Date
                                    </th>
                                    <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                                        Batch Number
                                    </th>
                                    <th className="pl-2 pr-3 py-2.5 text-center font-semibold whitespace-nowrap">
                                        Action
                                    </th>
                                </tr>
                            </thead>

                            <tbody>
                                {selectedItems.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={10}
                                            className="px-6 py-8 text-center text-gray-400 text-sm"
                                        >
                                            No items selected yet — search and add items above.
                                        </td>
                                    </tr>
                                ) : (
                                    selectedItems.map((row) => {
                                        const isFinishedRow = row.itemType === ITEM_TYPE_FINISHED_FOOD;
                                        const isRowChecked = checkedRowIdSet.has(row.rowId);
                                        const rowUnitOptions =
                                            row.allowedUnits?.length
                                                ? row.allowedUnits
                                                : isFinishedRow && allUnits.length
                                                    ? allUnits
                                                    : row.unit
                                                        ? [{ id: row.unitId, name: row.unit }]
                                                        : [];

                                        return (
                                        <tr
                                            key={row.rowId}
                                            className={`border-t border-[#F1F5F9] ${isRowChecked ? 'bg-blue-50/30' : ''}`}
                                        >
                                            <td className="pl-3 pr-1 py-2.5 text-center">
                                                <input
                                                    type="checkbox"
                                                    checked={isRowChecked}
                                                    onChange={() => handleToggleRowSelection(row.rowId)}
                                                    aria-label={`Select ${row.itemName || 'item'}`}
                                                    className="w-3.5 h-3.5 accent-[#084E92] rounded cursor-pointer"
                                                />
                                            </td>
                                            <td className="px-2 py-2.5 text-gray-700 leading-tight max-w-[95px]">
                                                {row.category || '-'}
                                            </td>

                                                <td className="px-2 py-2.5 text-[#084E92] font-medium whitespace-nowrap">
                                                    <div className="whitespace-nowrap">{row.itemName}</div>
                                                    <span
                                                        className={`inline-flex items-center mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${isFinishedRow
                                                            ? 'bg-emerald-50 text-emerald-700'
                                                            : 'bg-blue-50 text-[#084E92]'
                                                            }`}
                                                    >
                                                        {isFinishedRow ? 'Finished Food' : 'Raw Material'}
                                                    </span>
                                                </td>

                                                <td className="px-2 py-2.5 min-w-[140px] w-[140px]">
                                                    {isFinishedRow ? (
                                                        <span className="text-xs text-gray-400">N/A</span>
                                                    ) : (
                                                        <BrandDropdown
                                                            rawMaterialId={row.itemId}
                                                            outletId={Number(outlet || effectiveOutletId) || undefined}
                                                            subOutletId={Number(subOutlet) || undefined}
                                                            value={row.brandId}
                                                            savedBrandName={row.brandName}
                                                            className="h-8 !px-2.5 !pr-10 !text-xs"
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
                                                    )}
                                                </td>

                                                <td className="px-2 py-2.5">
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
                                                        className="w-14 h-8 border border-[#C3C6D1] rounded-lg px-2 text-xs outline-none"
                                                    />
                                                </td>

                                                <td className="px-2 py-2.5">
                                                    <Select
                                                        value={row.unit || undefined}
                                                        onValueChange={(value) => {
                                                            setSelectedItems((prev) =>
                                                                prev.map((r) => {
                                                                    if (r.rowId !== row.rowId) {
                                                                        return r;
                                                                    }

                                                                    const selectedUnit = rowUnitOptions.find(
                                                                        (u) => u.name === value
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
                                                        <SelectTrigger className="h-8 w-20 border-[#C3C6D1] rounded-lg px-2 text-xs">
                                                            <SelectValue placeholder="Unit" />
                                                        </SelectTrigger>

                                                        <SelectContent>
                                                            {rowUnitOptions.map((u) => (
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

                                                <td className="px-2 py-2.5">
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
                                                        className="w-16 h-8 border border-[#C3C6D1] rounded-lg px-2 text-xs outline-none"
                                                    />
                                                </td>

                                                <td className="px-2 py-2.5">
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
                                                        className="w-[116px] h-8 border border-[#C3C6D1] rounded-lg px-1.5 text-xs outline-none text-gray-600"
                                                    />
                                                </td>

                                                <td className="px-2 py-2.5">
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
                                                        className="w-20 h-8 border border-[#C3C6D1] rounded-lg px-2 text-xs outline-none"
                                                    />
                                                </td>

                                                <td className="pl-2 pr-4 py-2.5 text-center">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleDeleteItem(row.rowId)
                                                        }
                                                        className="inline-flex items-center justify-center text-red-400 hover:text-red-600 cursor-pointer"
                                                        title="Delete item"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })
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