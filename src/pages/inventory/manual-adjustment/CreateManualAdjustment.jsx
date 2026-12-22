import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Trash2,
  Loader2,
  AlertTriangle,
  FileText
} from 'lucide-react';
import { notify } from '@/utils/toast';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import SearchableSelect from '@/utils/SearchableSelect';
import BrandDropdown, { toBrandIdPayload, readBrandId } from '@/components/common/BrandDropdown';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import { useNavigate } from 'react-router';
import { useOrgScope } from '@/hooks/useOrgScope';
import {
  getAllRawMaterialCategory,
  getAllRawMaterialItems,
  getAllRawMaterialUnits,
  saveAdjustment,
  getCurrentStockListGet,
  getCurrentStockBrandWise,
} from '@/services/apiServices';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ITEM_TYPE_FINISHED_FOOD,
  ITEM_TYPE_RAW_MATERIAL,
  extractUnitList,
  fetchFinishedFoodItemsPage,
  fetchMenuCategoryList,
} from '@/utils/finishedFoodCatalog';
import {
  extractCurrentStockResponse,
  normalizeCurrentStockRow,
} from '@/utils/currentStockUtils';
import { getUserIdFromToken } from '@/utils/auth';
import {
  extractRawMaterialPage,
  mergePaginatedItems,
  RAW_MATERIAL_PAGE_SIZE,
  RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import { formatRemarks } from '@/utils/textUtils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';

// ---- Per-line, brand-aware actual stock ----
// Key identifying the stock a row shows: scope + item + brand (null = Without Brand).
const lineStockKey = (orgId, subOutletId, subLocationId, itemId, brandId) =>
  `${Number(orgId) || 0}|${Number(subOutletId) || 0}|${Number(subLocationId) || 0}|${Number(itemId) || 0}|${
    brandId === null ? 'none' : Number(brandId) || 0
  }`;

const stockListFromResponse = (res) => {
  const data = res?.data?.data ?? res?.data ?? [];
  if (Array.isArray(data)) return data;
  for (const key of ['content', 'list', 'items', 'Current Stock Details']) {
    if (Array.isArray(data?.[key])) return data[key];
  }
  return [];
};

const stockQtyOf = (s) => {
  if (typeof s?.currentStock === 'object' && s.currentStock !== null) return Number(s.currentStock.currentStock ?? 0);
  if (s?.currentStock != null) return Number(s.currentStock);
  if (s?.availableStock != null) return Number(s.availableStock);
  if (s?.stock != null) return Number(s.stock);
  if (s?.quantity != null) return Number(s.quantity);
  return 0;
};

const brandStockInFlight = new Map();

/**
 * Stock of one item for one brand in the selected scope.
 * brandId number → /current-stock/list?brandId=N; null (Without Brand) → /current-stock/brand-wise?brandId=0.
 * Concurrent requests for the same item+brand+scope are deduped.
 */
const fetchItemBrandStock = ({ itemId, brandId, organizationId, subOutletId, subLocationId }) => {
  const key = lineStockKey(organizationId, subOutletId, subLocationId, itemId, brandId);
  if (brandStockInFlight.has(key)) return brandStockInFlight.get(key);
  const withoutBrand = brandId === null;
  const params = {
    itemIds: [Number(itemId)],
    itemType: 'RAW_MATERIAL',
    organizationId: Number(organizationId),
    ...(subOutletId ? { subOutletId: Number(subOutletId) } : {}),
    ...(subLocationId ? { subLocationId: Number(subLocationId) } : {}),
    brandId: withoutBrand ? 0 : Number(brandId),
  };
  const request = (withoutBrand ? getCurrentStockBrandWise({ ...params, itemId: Number(itemId) }) : getCurrentStockListGet(params))
    .then((res) => {
      let rows = stockListFromResponse(res).filter(
        (s) => Number(s.itemId || s.rawMaterialId || s.rawMaterial?.id || s.id) === Number(itemId)
      );
      // The server filters by brand; if it still returns rows for several brands, keep the requested one.
      if (new Set(rows.map(readBrandId)).size > 1) {
        const target = withoutBrand ? null : Number(brandId);
        rows = rows.filter((s) => readBrandId(s) === target);
      }
      return { stock: rows.reduce((sum, s) => sum + stockQtyOf(s), 0), row: rows[0] || null };
    })
    .finally(() => brandStockInFlight.delete(key));
  brandStockInFlight.set(key, request);
  return request;
};

const extractStockInfo = (item) => {
  const stockObj = item?.currentStock;
  let currentStock = 0;
  let unitName =
    item?.currentStock?.unitName ||
    item?.currentStock?.unitSymbol ||
    item?.unit?.nameEnglish ||
    item?.unitName ||
    item?.unit ||
    'Units';
  let unitId =
    item?.currentStock?.unitId ??
    item?.unitId ??
    item?.unit?.id ??
    0;

  if (typeof stockObj === 'object' && stockObj !== null) {
    currentStock = Number(stockObj.currentStock ?? 0);
  } else if (typeof stockObj === 'number') {
    currentStock = stockObj;
  } else if (item?.availableStock != null) {
    currentStock = Number(item.availableStock);
  } else if (item?.actualStock != null) {
    currentStock = Number(item.actualStock);
  } else {
    currentStock = 0;
  }

  return { currentStock, unitName, unitId };
};

const extractRateInfo = (item) => {
  const rate =
    item?.unitRate ??
    item?.supplierRate ??
    item?.rate ??
    item?.price ??
    item?.currentStock?.unitRate ??
    item?.currentStock?.rate ??
    '';
  return rate !== '' && rate !== null && rate !== undefined ? Number(rate) : '';
};

const mapCategory = (item) => ({
  value: String(item.id),
  label: item.nameEnglish || item.categoryName || item.name || item.label,
});

const normalizeUnit = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || `Outlet #${item.id}`,
  code: item.companyCode || item.code || '',
  originalData: item,
});

const normalizeSubUnit = (item) => ({
  id: item.id,
  name: item.subOutletName || item.name || `Sub-Outlet #${item.id}`,
  code: item.subOutletCode || item.companyCode || item.code || '',
  organizationId: item.organizationId ?? item.outletId ?? item.outlet?.id,
  status: item.status || (item.isActive !== false ? 'active' : 'inactive'),
  originalData: item,
});

const formatQty = (value) =>
  Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const CreateManualAdjustment = () => {
  const navigate = useNavigate();

  // Role Scoping & Permissions
  const { canAdd, canView } = usePagePermissions('Manual Adjustment');
  const {
    loading: scopeLoading,
    isOutletUser,
    isCompanyUser,
    units: scopeUnits,
    effectiveOutletId,
    getSubOutlets,
    getSubLocations,
  } = useOrgScope();

  /* Header fields */
  const [manageDate, setManageDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [outlet, setOutlet] = useState('');
  const [subOutlet, setSubOutlet] = useState('');
  const [subLocation, setSubLocation] = useState('');
  const [activeItemType, setActiveItemType] = useState(ITEM_TYPE_RAW_MATERIAL);
  const [selectedRawCategoryIds, setSelectedRawCategoryIds] = useState([]);
  const [selectedMenuCategoryIds, setSelectedMenuCategoryIds] = useState([]);

  /* Auxiliary data */
  const [allOutlets, setAllOutlets] = useState([]);
  const [subUnits, setSubUnits] = useState([]);
  const [subLocations, setSubLocations] = useState([]);
  const [unitsLoading, setUnitsLoading] = useState(false);
  const [subUnitsLoading, setSubUnitsLoading] = useState(false);
  const [subLocationsLoading, setSubLocationsLoading] = useState(false);

  const [rawCategories, setRawCategories] = useState([]);
  const [menuCategories, setMenuCategories] = useState([]);
  const [allUnits, setAllUnits] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState(null);

  const isFinishedFoodMode = activeItemType === ITEM_TYPE_FINISHED_FOOD;
  const categories = isFinishedFoodMode ? menuCategories : rawCategories;
  const activeSelectedCategoryIds = isFinishedFoodMode
    ? selectedMenuCategoryIds
    : selectedRawCategoryIds;

  /* Raw Material Items for category (paginated) */
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemsPage, setItemsPage] = useState(1);
  const [hasMoreItems, setHasMoreItems] = useState(false);
  const [loadingMoreItems, setLoadingMoreItems] = useState(false);
  const [itemsSearch, setItemsSearch] = useState('');
  const loadingMoreItemsRef = useRef(false);
  const itemsRequestKeyRef = useRef('');
  const itemsSearchRef = useRef('');
  const itemsSearchTimerRef = useRef(null);
  const itemsCacheRef = useRef(new Map());

  /* Adjustment rows in manifest */
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);

  /* Pending Location Change Confirmation Modal */
  const [pendingOrgChange, setPendingOrgChange] = useState(null);

  // Auto-set Outlet for Outlet User once scope is resolved
  useEffect(() => {
    if (!scopeLoading) {
      if (isOutletUser && effectiveOutletId) {
        setOutlet(String(effectiveOutletId));
      } else if (!isOutletUser) {
        setOutlet('');
      }
    }
  }, [isOutletUser, effectiveOutletId, scopeLoading]);

  /* 1. Outlets from scope */
  useEffect(() => {
    if (Array.isArray(scopeUnits)) {
      setAllOutlets(scopeUnits.map(normalizeUnit));
      setUnitsLoading(false);
    }
  }, [scopeUnits]);

  /* 2. Sub-Outlets from scope */
  useEffect(() => {
    if (!outlet) {
      setSubUnits([]);
      return;
    }
    const list = getSubOutlets(outlet);
    setSubUnits((Array.isArray(list) ? list : []).map(normalizeSubUnit));
    setSubUnitsLoading(false);
  }, [outlet, getSubOutlets]);

  /* 3. Sub-Locations when Sub-Outlet changes */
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

  /* Outlet Options based on Role Scope */
  const outletOptions = useMemo(() => {
    if (isCompanyUser) {
      return (scopeUnits || []).map((u) => ({
        value: String(u.id),
        label: `${u.name}${u.code ? ` (${u.code})` : ''}`,
      }));
    }
    if (scopeUnits && scopeUnits.length > 0) {
      return scopeUnits.map((u) => ({
        value: String(u.id),
        label: `${u.name}${u.code ? ` (${u.code})` : ''}`,
      }));
    }
    return allOutlets.map((unit) => ({
      value: String(unit.id),
      label: `${unit.name}${unit.code ? ` (${unit.code})` : ''}`,
    }));
  }, [isCompanyUser, scopeUnits, allOutlets]);

  /* Sub-Outlet Options based on selected Outlet / Logged-in Outlet */
  const subOutletOptions = useMemo(() => {
    const targetOutletId = outlet || (isOutletUser ? effectiveOutletId : null);
    if (!targetOutletId) return [];
    return subUnits
      .filter(
        (sub) =>
          sub.status === 'active' &&
          String(sub.organizationId) === String(targetOutletId)
      )
      .map((sub) => ({
        value: String(sub.id),
        label: `${sub.name}${sub.code ? ` (${sub.code})` : ''}`,
      }));
  }, [subUnits, outlet, isOutletUser, effectiveOutletId]);

  /* Sub-Location Options based on selected Sub-Outlet */
  const subLocationOptions = useMemo(() => {
    return subLocations.map((loc) => ({
      value: String(loc.id),
      label: `${loc.subLocationName || loc.locationName || loc.name || `Sub Location #${loc.id}`}${loc.locationType || loc.type ? ` (${loc.locationType || loc.type})` : ''
        }`,
    }));
  }, [subLocations]);

  /* 3. Fetch Categories & Units only when Outlet is selected/resolved */
  const fetchCategories = useCallback(async () => {
    const activeOutlet = outlet || (isOutletUser ? effectiveOutletId : '');
    if (!isOutletUser && !activeOutlet) {
      setRawCategories([]);
      setMenuCategories([]);
      return;
    }

    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      const [rmRes, ffCats, unitsRes] = await Promise.all([
        getAllRawMaterialCategory(0),
        fetchMenuCategoryList(),
        getAllRawMaterialUnits().catch(() => null),
      ]);
      const raw = rmRes?.data?.data?.['Raw Material Category Details'] || rmRes?.data?.data || rmRes?.data || [];
      const list = Array.isArray(raw) ? raw : [];
      setRawCategories(list.map(mapCategory));
      setMenuCategories(ffCats);
      if (unitsRes) {
        setAllUnits(extractUnitList(unitsRes));
      }
    } catch (err) {
      console.error('Failed to load categories:', err);
      setCategoriesError('Failed to load categories');
      setRawCategories([]);
      setMenuCategories([]);
    } finally {
      setCategoriesLoading(false);
    }
  }, [outlet, isOutletUser, effectiveOutletId]);

  useEffect(() => {
    const activeOutlet = outlet || (isOutletUser ? effectiveOutletId : '');
    if (activeOutlet) {
      fetchCategories();
    } else {
      setRawCategories([]);
      setMenuCategories([]);
      setSelectedRawCategoryIds([]);
      setSelectedMenuCategoryIds([]);
      setItems([]);
    }
  }, [outlet, isOutletUser, effectiveOutletId, fetchCategories]);

  useEffect(() => {
    if (!allUnits.length) return;
    const defaultUnit =
      allUnits.find((u) => /^(kg|kilogram)/i.test(u.name)) || allUnits[0];
    if (!defaultUnit) return;

    setRows((prev) =>
      prev.map((row) => {
        if (row.itemType !== ITEM_TYPE_FINISHED_FOOD || (row.unitId && row.unit)) {
          return row;
        }
        return {
          ...row,
          unit: row.unit || defaultUnit.name,
          unitId: row.unitId || defaultUnit.id,
        };
      })
    );
  }, [allUnits]);

  const menuCategoryNameMap = useMemo(() => {
    const map = new Map();
    menuCategories.forEach((cat) => {
      if (cat?.value != null) {
        map.set(String(cat.value), cat.label || '');
      }
    });
    return map;
  }, [menuCategories]);

  const loadCatalogItems = useCallback(
    async ({ mode, catIds = [], targetOrg, targetSub, targetSubLoc, searchTerm = '', page = 1 }) => {
      const normalizedIds = (Array.isArray(catIds) ? catIds : []).map(String).filter(Boolean);
      const isAllRawCats =
        mode === ITEM_TYPE_RAW_MATERIAL &&
        rawCategories.length > 0 &&
        normalizedIds.length >= rawCategories.length;

      if (mode === ITEM_TYPE_FINISHED_FOOD) {
        const { items: ffRaw, hasMore } = await fetchFinishedFoodItemsPage({
          categoryIds: normalizedIds,
          totalMenuCategories: menuCategories.length,
          searchTerm,
          page,
          pageSize: RAW_MATERIAL_PAGE_SIZE,
        });

        const stockMap = new Map();
        if (targetOrg && ffRaw.length > 0) {
          try {
            const params = {
              itemIds: ffRaw.map((r) => Number(r.id)),
              itemType: ITEM_TYPE_FINISHED_FOOD,
              organizationId: Number(targetOrg),
              pageNo: 1,
              pageSize: RAW_MATERIAL_PAGE_SIZE,
            };
            if (targetSub) params.subOutletId = Number(targetSub);
            if (targetSubLoc) params.subLocationId = Number(targetSubLoc);

            const stockRes = await getCurrentStockListGet(params);
            const { list: stockList } = extractCurrentStockResponse(stockRes);
            stockList.forEach((raw, idx) => {
              const norm = normalizeCurrentStockRow(raw, idx, ITEM_TYPE_FINISHED_FOOD);
              if (norm.itemId <= 0) return;
              const existing = stockMap.get(norm.itemId);
              if (existing) {
                existing.currentStock += Number(norm.currentStock || 0);
              } else {
                stockMap.set(norm.itemId, {
                  currentStock: Number(norm.currentStock || 0),
                  unitId: norm.unitId || 0,
                  unitName: norm.uomSymbol || '',
                  unitRate: norm.unitRate || 0,
                });
              }
            });
          } catch (stockErr) {
            console.error('Failed to fetch finished food stock:', stockErr);
          }
        }

        const defaultUnit =
          allUnits.find((u) => /^(kg|kilogram)/i.test(u.name)) || allUnits[0];

        return {
          items: ffRaw.map((item) => {
            const id = Number(item.id);
            const stockInfo = stockMap.get(id);
            const catLabel =
              item?.categoryName ||
              item?.menuCategoryName ||
              item?.menuCategory?.nameEnglish ||
              item?.menuCategory?.name ||
              (item?.categoryId != null ? menuCategoryNameMap.get(String(item.categoryId)) : '') ||
              '';
            const resolvedUnitId =
              stockInfo?.unitId ||
              item?.unitId ||
              item?.uomId ||
              item?.unit?.id ||
              defaultUnit?.id ||
              0;
            const resolvedUnit =
              stockInfo?.unitName ||
              item?.unitName ||
              item?.unit?.nameEnglish ||
              defaultUnit?.name ||
              'KG';
            const resolvedRate =
              stockInfo?.unitRate ||
              item?.costPrice ||
              item?.unitRate ||
              item?.rate ||
              item?.price ||
              '';

            return {
              id,
              itemType: ITEM_TYPE_FINISHED_FOOD,
              sku: item.itemCode || item.code || `FF-${String(id).padStart(4, '0')}`,
              itemName: item.nameEnglish || item.name || `Item #${id}`,
              nameEnglish: item.nameEnglish || item.name || `Item #${id}`,
              itemCode: item.itemCode || item.code || '',
              code: item.itemCode || item.code || '',
              category: catLabel,
              unit: resolvedUnit,
              unitId: resolvedUnitId,
              unitRate: resolvedRate !== '' && resolvedRate != null ? Number(resolvedRate) : '',
              price: resolvedRate !== '' && resolvedRate != null ? Number(resolvedRate) : '',
              actualStock: Number(stockInfo?.currentStock || 0),
              currentStock: Number(stockInfo?.currentStock || 0),
              originalData: item,
            };
          }),
          hasMore,
        };
      }

      const res = await getAllRawMaterialItems(
        isAllRawCats ? 0 : normalizedIds,
        0,
        true,
        searchTerm,
        page,
        RAW_MATERIAL_PAGE_SIZE,
        targetOrg || '',
        targetSub || ''
      );
      const { items: rawItems, hasMore } = extractRawMaterialPage(
        res,
        page,
        RAW_MATERIAL_PAGE_SIZE
      );
      let rawList = Array.isArray(rawItems) ? rawItems : [];

      if (targetOrg && rawList.length > 0) {
        try {
          const params = {
            itemIds: rawList.map((r) => r.id),
            itemType: ITEM_TYPE_RAW_MATERIAL,
            organizationId: Number(targetOrg),
          };
          if (targetSub) params.subOutletId = Number(targetSub);
          if (targetSubLoc) params.subLocationId = Number(targetSubLoc);

          const stockRes = await getCurrentStockListGet(params);
          const { list: stockList } = extractCurrentStockResponse(stockRes);
          if (stockList.length > 0) {
            rawList = rawList.map((item) => {
              const matched = stockList.find((s) => Number(s.itemId || s.id) === Number(item.id));
              return matched ? { ...item, currentStock: matched } : item;
            });
          }
        } catch (stockErr) {
          console.error('Failed to fetch stock list in fetchItems:', stockErr);
        }
      }

      return {
        items: rawList.map((item) => {
          const { currentStock, unitName, unitId } = extractStockInfo(item);
          const rate = extractRateInfo(item);
          return {
            id: item.id,
            itemType: ITEM_TYPE_RAW_MATERIAL,
            sku: item.sku || item.itemCode || item.code || `RM-${String(item.id).padStart(4, '0')}`,
            itemName: item.nameEnglish || item.name || `Item #${item.id}`,
            nameEnglish: item.nameEnglish || item.name || `Item #${item.id}`,
            itemCode: item.sku || item.itemCode || item.code || '',
            code: item.sku || item.itemCode || item.code || '',
            category: item.rawMaterialCat?.nameEnglish || item.rawMaterialCategoryName || '',
            unit: unitName,
            unitId,
            unitRate: rate,
            price: rate,
            supplierRate: rate,
            actualStock: currentStock,
            currentStock,
            originalData: item,
          };
        }),
        hasMore,
      };
    },
    [allUnits, menuCategories.length, menuCategoryNameMap, rawCategories.length]
  );

  /* 4. Fetch Items only when Unit AND at least one Category (or All) are selected */
  const hasSelectedUnit = Boolean(outlet || (isOutletUser && effectiveOutletId));

  useEffect(() => {
    let cancelled = false;
    const targetOrg = outlet || (isOutletUser ? effectiveOutletId : '');

    if (!targetOrg || activeSelectedCategoryIds.length === 0) {
      itemsRequestKeyRef.current = '';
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
    const requestKey = `${activeItemType}::${categoryKey}::${targetOrg}::${subOutlet || ''}::${subLocation || ''}::${searchTerm}`;
    itemsRequestKeyRef.current = requestKey;
    loadingMoreItemsRef.current = false;
    setItemsPage(1);
    setHasMoreItems(false);
    setLoadingMoreItems(false);

    const fetchItems = async () => {
      setItemsLoading(true);
      try {
        const { items: mapped, hasMore } = await loadCatalogItems({
          mode: activeItemType,
          catIds: activeSelectedCategoryIds,
          targetOrg,
          targetSub: subOutlet || '',
          targetSubLoc: subLocation || '',
          searchTerm,
          page: 1,
        });

        if (cancelled || itemsRequestKeyRef.current !== requestKey) return;

        mapped.forEach((m) => {
          if (m?.id != null) {
            itemsCacheRef.current.set(`${activeItemType}:${m.id}`, m);
          }
        });
        setItems(mergePaginatedItems([], mapped, 1));
        setItemsPage(1);
        setHasMoreItems(hasMore);

        setRows((prevRows) => {
          if (prevRows.length === 0) return prevRows;
          return prevRows.map((r) => {
            if (r.itemType !== activeItemType) return r;
            const matching = mapped.find((m) => Number(m.id) === Number(r.id));
            if (matching) {
              return {
                ...r,
                actualStock:
                  r.itemType === ITEM_TYPE_RAW_MATERIAL && r.brandId !== undefined
                    ? r.actualStock
                    : matching.actualStock,
                unit: matching.unit || r.unit,
                unitId: matching.unitId || r.unitId,
                unitRate: r.unitRate !== '' && r.unitRate !== undefined ? r.unitRate : matching.unitRate,
              };
            }
            return r;
          });
        });
      } catch (err) {
        console.error('Failed to load items:', err);
        if (!cancelled) {
          setItems([]);
          setHasMoreItems(false);
        }
      } finally {
        if (!cancelled) setItemsLoading(false);
      }
    };

    fetchItems();
    return () => {
      cancelled = true;
    };
  }, [activeItemType, activeSelectedCategoryIds, outlet, subOutlet, subLocation, isOutletUser, effectiveOutletId, itemsSearch, loadCatalogItems]);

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
    const targetOrg = outlet || (isOutletUser ? effectiveOutletId : '');
    if (
      !targetOrg ||
      activeSelectedCategoryIds.length === 0 ||
      !hasMoreItems ||
      loadingMoreItemsRef.current ||
      itemsLoading
    ) {
      return;
    }

    const requestKey = itemsRequestKeyRef.current;
    const activeSearch = itemsSearchRef.current;
    const nextPage = itemsPage + 1;
    loadingMoreItemsRef.current = true;
    setLoadingMoreItems(true);

    try {
      const { items: mapped, hasMore } = await loadCatalogItems({
        mode: activeItemType,
        catIds: activeSelectedCategoryIds,
        targetOrg,
        targetSub: subOutlet || '',
        targetSubLoc: subLocation || '',
        searchTerm: activeSearch,
        page: nextPage,
      });
      if (itemsRequestKeyRef.current !== requestKey) return;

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
    outlet,
    isOutletUser,
    effectiveOutletId,
    activeSelectedCategoryIds,
    hasMoreItems,
    itemsLoading,
    itemsPage,
    activeItemType,
    subOutlet,
    subLocation,
    loadCatalogItems,
  ]);

  /* Brand-aware actual stock per raw-material row */
  const rowStockRequestRef = useRef({}); // rowKey -> stock key requested last
  const stockOrgId = outlet || (isOutletUser ? effectiveOutletId : '') || '';
  useEffect(() => {
    if (!stockOrgId) return;
    rows.forEach((line) => {
      if (line.itemType === ITEM_TYPE_FINISHED_FOOD || line.brandId === undefined || !line.id) return;
      const key = lineStockKey(stockOrgId, subOutlet, subLocation, line.id, line.brandId);
      const lineKey = line.rowKey || `${line.itemType}:${line.id}`;
      if (line.brandStockKey === key || rowStockRequestRef.current[lineKey] === key) return;
      rowStockRequestRef.current[lineKey] = key;
      fetchItemBrandStock({
        itemId: line.id,
        brandId: line.brandId,
        organizationId: stockOrgId,
        subOutletId: subOutlet,
        subLocationId: subLocation,
      })
        .then(({ stock, row: stockRow }) => {
          if (rowStockRequestRef.current[lineKey] !== key) return;
          setRows((prev) =>
            prev.map((r) =>
              (r.rowKey || `${r.itemType}:${r.id}`) === lineKey && r.brandId === line.brandId
                ? {
                    ...r,
                    actualStock: stock,
                    brandStockKey: key,
                    unit: r.unit || stockRow?.unitName || stockRow?.unitSymbol,
                    unitId: r.unitId || stockRow?.unitId,
                  }
                : r
            )
          );
        })
        .catch((err) => {
          console.warn('Failed to fetch brand-wise stock for item:', line.id, err);
        });
    });
  }, [rows, stockOrgId, subOutlet, subLocation]);

  /* Dynamic stock recalculation when source organization, sub-outlet, or sub-location changes */
  const handleSourceOrgChange = async (targetOrgId, targetSubOutletId, targetSubLocationId) => {
    if (!targetOrgId) {
      setItems([]);
      return;
    }
    try {
      let mapped = [];
      if (activeSelectedCategoryIds.length > 0) {
        setItemsLoading(true);
        const res = await loadCatalogItems({
          mode: activeItemType,
          catIds: activeSelectedCategoryIds,
          targetOrg: targetOrgId || '',
          targetSub: targetSubOutletId || '',
          targetSubLoc: targetSubLocationId || '',
          searchTerm: itemsSearchRef.current,
          page: 1,
        });
        mapped = res.items || [];
        mapped.forEach((m) => {
          if (m?.id != null) {
            itemsCacheRef.current.set(`${activeItemType}:${m.id}`, m);
          }
        });
        setItems(mapped);
        setItemsPage(1);
        setHasMoreItems(Boolean(res.hasMore));
      } else {
        setItems([]);
      }

      if (rows.length > 0 && targetOrgId) {
        const fetchTypeStock = async (type) => {
          const typeIds = rows.filter((r) => r.itemType === type).map((r) => r.id).filter(Boolean);
          if (typeIds.length === 0) return [];
          const params = {
            itemIds: typeIds,
            itemType: type,
            organizationId: Number(targetOrgId),
          };
          if (targetSubOutletId) params.subOutletId = Number(targetSubOutletId);
          if (targetSubLocationId) params.subLocationId = Number(targetSubLocationId);
          const stockRes = await getCurrentStockListGet(params);
          return extractCurrentStockResponse(stockRes).list;
        };

        try {
          const [rmStockList, ffStockList] = await Promise.all([
            fetchTypeStock(ITEM_TYPE_RAW_MATERIAL),
            fetchTypeStock(ITEM_TYPE_FINISHED_FOOD),
          ]);

          setRows((prevRows) =>
            prevRows.map((r) => {
              const isFinished = r.itemType === ITEM_TYPE_FINISHED_FOOD;
              const stockList = isFinished ? ffStockList : rmStockList;
              const matchedStock = stockList.find(
                (s) =>
                  Number(
                    isFinished
                      ? s.kitchenMenuItemId ?? s.itemId ?? s.menuItemId ?? s.id
                      : s.itemId ?? s.rawMaterialId ?? s.id
                  ) === Number(r.id)
              );
              if (matchedStock) {
                return {
                  ...r,
                  actualStock:
                    !isFinished && r.brandId !== undefined
                      ? r.actualStock
                      : Number(matchedStock.currentStock ?? 0),
                  unit: matchedStock.unitName || matchedStock.unitSymbol || r.unit,
                  unitId: matchedStock.unitId || r.unitId,
                };
              }
              const matchedCatalog = mapped.find(
                (m) => m.itemType === r.itemType && Number(m.id) === Number(r.id)
              );
              if (matchedCatalog) {
                return {
                  ...r,
                  actualStock:
                    !isFinished && r.brandId !== undefined
                      ? r.actualStock
                      : matchedCatalog.actualStock,
                  unit: matchedCatalog.unit || r.unit,
                  unitId: matchedCatalog.unitId || r.unitId,
                  unitRate: r.unitRate !== '' && r.unitRate !== undefined ? r.unitRate : matchedCatalog.unitRate,
                };
              }
              return r;
            })
          );
        } catch (stockErr) {
          console.error('Failed to fetch current stock list:', stockErr);
          setRows((prevRows) =>
            prevRows.map((r) => {
              const matchedCatalog = mapped.find(
                (m) => m.itemType === r.itemType && Number(m.id) === Number(r.id)
              );
              return matchedCatalog && (r.itemType === ITEM_TYPE_FINISHED_FOOD || r.brandId === undefined)
                ? { ...r, actualStock: matchedCatalog.actualStock }
                : r;
            })
          );
        }
      }
    } catch (err) {
      console.error('Failed to update items and stock for new location:', err);
    } finally {
      setItemsLoading(false);
    }
  };

  const handleOutletChange = (newOutlet) => {
    if (String(newOutlet) === String(outlet)) return;
    const unitObj = allOutlets.find((u) => String(u.id) === String(newOutlet));
    const targetName = unitObj?.name || 'selected outlet';

    if (rows.length > 0) {
      setPendingOrgChange({
        type: 'outlet',
        targetOrgId: newOutlet,
        targetSubOutletId: '',
        targetSubLocationId: '',
        targetName,
      });
    } else {
      setOutlet(newOutlet);
      setSubOutlet('');
      setSubLocation('');
      handleSourceOrgChange(newOutlet, '', '');
    }
  };

  const handleSubOutletChange = (newSub) => {
    if (String(newSub) === String(subOutlet)) return;
    const subObj = subUnits.find((s) => String(s.id) === String(newSub));
    const parentOrg = outlet || (isOutletUser ? effectiveOutletId : '');
    const targetName = subObj?.name || (newSub ? 'selected sub-outlet' : 'main store');

    if (rows.length > 0) {
      setPendingOrgChange({
        type: 'subOutlet',
        targetOrgId: parentOrg,
        targetSubOutletId: newSub,
        targetSubLocationId: '',
        targetName,
      });
    } else {
      setSubOutlet(newSub);
      setSubLocation('');
      handleSourceOrgChange(parentOrg, newSub, '');
    }
  };

  const handleSubLocationChange = (newSubLoc) => {
    if (String(newSubLoc) === String(subLocation)) return;
    const parentOrg = outlet || (isOutletUser ? effectiveOutletId : '');
    const locObj = subLocations.find((l) => String(l.id) === String(newSubLoc));
    const targetName = locObj?.subLocationName || locObj?.locationName || locObj?.name || (newSubLoc ? 'selected sub-location' : 'all sub-locations');

    if (rows.length > 0) {
      setPendingOrgChange({
        type: 'subLocation',
        targetOrgId: parentOrg,
        targetSubOutletId: subOutlet,
        targetSubLocationId: newSubLoc,
        targetName,
      });
    } else {
      setSubLocation(newSubLoc);
      handleSourceOrgChange(parentOrg, subOutlet, newSubLoc);
    }
  };

  const handleConfirmOrgChange = async () => {
    if (!pendingOrgChange) return;
    const { type, targetOrgId, targetSubOutletId, targetSubLocationId } = pendingOrgChange;
    if (type === 'outlet') {
      setOutlet(targetOrgId);
      setSubOutlet('');
      setSubLocation('');
      await handleSourceOrgChange(targetOrgId, '', '');
    } else if (type === 'subOutlet') {
      setSubOutlet(targetSubOutletId);
      setSubLocation('');
      await handleSourceOrgChange(targetOrgId, targetSubOutletId, '');
    } else if (type === 'subLocation') {
      setSubLocation(targetSubLocationId);
      await handleSourceOrgChange(targetOrgId, targetSubOutletId, targetSubLocationId);
    }
    setPendingOrgChange(null);
  };

  const handleCancelOrgChange = () => {
    setPendingOrgChange(null);
  };

  const handleItemTypeChange = (nextType) => {
    if (nextType === activeItemType) return;
    if (itemsSearchTimerRef.current) {
      clearTimeout(itemsSearchTimerRef.current);
    }
    itemsSearchRef.current = '';
    setItemsSearch('');
    setActiveItemType(nextType);
    setItems([]);
    setItemsPage(1);
    setHasMoreItems(false);
  };

  const buildManifestRow = (item) => {
    const itemType = item.itemType || activeItemType;
    const isFinished = itemType === ITEM_TYPE_FINISHED_FOOD;
    return {
      rowKey: `${itemType}:${item.id}`,
      id: item.id,
      itemType,
      sku: item.sku,
      itemName: item.itemName,
      category: item.category,
      unit: item.unit,
      unitId: item.unitId,
      actualStock: item.actualStock,
      unitRate: item.unitRate !== undefined && item.unitRate !== null ? item.unitRate : '',
      physicalStock: '',
      remarks: '',
      brandId: isFinished ? null : undefined,
      brandName: '',
    };
  };

  const activeSelectedItemIds = useMemo(
    () => rows.filter((r) => r.itemType === activeItemType).map((r) => String(r.id)),
    [rows, activeItemType]
  );

  const handleItemSelectionChange = (newIds) => {
    if (!hasSelectedUnit) {
      notify.warning('Please select a Unit first');
      return;
    }

    const nextIdSet = new Set((newIds || []).map(String));
    setRows((prev) => {
      const otherTypeRows = prev.filter((row) => row.itemType !== activeItemType);
      const sameTypeRetained = prev.filter(
        (row) => row.itemType === activeItemType && nextIdSet.has(String(row.id))
      );
      const retainedIds = new Set(sameTypeRetained.map((row) => String(row.id)));
      const addedRows = [];

      (newIds || []).forEach((id) => {
        const strId = String(id);
        if (retainedIds.has(strId)) return;
        const itemObj =
          items.find((it) => String(it.id) === strId) ||
          itemsCacheRef.current.get(`${activeItemType}:${strId}`);
        if (itemObj) {
          addedRows.push(buildManifestRow(itemObj));
          retainedIds.add(strId);
        }
      });

      return [...otherTypeRows, ...sameTypeRetained, ...addedRows];
    });
  };

  /* Remove an item from adjustment manifest */
  const handleRemoveItem = (rowKey) => {
    delete rowStockRequestRef.current[rowKey];
    setRows((prev) =>
      prev.filter((row) => (row.rowKey || `${row.itemType}:${row.id}`) !== rowKey)
    );
  };

  /* Update physicalStock, unitRate, remarks, or unit in a row */
  const updateRow = (rowKey, field, value) => {
    setRows((prev) =>
      prev.map((row) => {
        if ((row.rowKey || `${row.itemType}:${row.id}`) !== rowKey) return row;
        if (field === 'physicalStock' && value !== '') {
          const numVal = Number(value);
          if (isNaN(numVal) || numVal < 0) {
            notify.warning('Physical stock quantity cannot be negative');
            return row;
          }
          const actual = Number(row.actualStock || 0);
          if (actual <= 0 && numVal < actual) {
            notify.warning(`Cannot decrease stock for ${row.itemName} when current stock is 0`);
            return row;
          }
        }
        return { ...row, [field]: value };
      })
    );
  };

  /* Single Adjustment Delta Calculation: Physical Stock - Actual Stock */
  const getAdjustmentDelta = (row) => {
    if (row.physicalStock === '' || row.physicalStock === null || row.physicalStock === undefined) {
      return null;
    }
    const physical = Number(row.physicalStock);
    const actual = Number(row.actualStock || 0);
    return physical - actual;
  };

  /* Cancel Action */
  const handleCancel = () => {
    navigate('/inventory/manual-adjustment-listing');
  };

  /* Save / Post Directly Action */
  const handleSave = async (postDirectly = false) => {
    const targetOutletId = outlet || (isOutletUser ? effectiveOutletId : null);
    if (!targetOutletId) {
      notify.warning('Please select an Outlet');
      return;
    }

    if (rows.length === 0) {
      notify.warning('Please add at least one item to adjust');
      return;
    }

    const adjustedRows = rows.filter(
      (row) => row.physicalStock !== '' && row.physicalStock !== null && row.physicalStock !== undefined
    );

    if (adjustedRows.length === 0) {
      notify.warning('Please enter physical stock quantity for at least one item');
      return;
    }

    // Validate non-negative quantities, decrease on zero stock, and rates
    for (const r of adjustedRows) {
      const actual = Number(r.actualStock || 0);
      const physical = Number(r.physicalStock);
      const delta = physical - actual;

      if (actual <= 0 && delta < 0) {
        notify.warning(`Cannot decrease stock for ${r.itemName} as current stock is 0`);
        return;
      }
      if (physical < 0) {
        notify.warning(`Physical stock quantity cannot be negative for ${r.itemName}`);
        return;
      }
      if (r.unitRate !== '' && r.unitRate !== null && Number(r.unitRate) < 0) {
        notify.warning(`Unit rate cannot be negative for ${r.itemName}`);
        return;
      }
      if (r.itemType === ITEM_TYPE_FINISHED_FOOD && !Number(r.unitId)) {
        notify.warning(`Please select unit for ${r.itemName}`);
        return;
      }
    }

    setSaving(true);
    try {
      const currentUserId = Number(getUserIdFromToken() || localStorage.getItem('userId') || 0);

      const payload = {
        organizationId: Number(targetOutletId),
        subOutletId: subOutlet ? Number(subOutlet) : null,
        subLocationId: subLocation ? Number(subLocation) : null,
        adjustmentDate: manageDate,
        remarks: 'Manual Stock Adjustment',
        postDirectly: Boolean(postDirectly),
        userId: currentUserId || undefined,
        createdBy: currentUserId || undefined,
        items: adjustedRows.map((row) => {
          const isFinished = row.itemType === ITEM_TYPE_FINISHED_FOOD;
          const actualStockVal = Number(row.actualStock ?? row.currentStock ?? 0);
          const physicalStockVal = Number(row.physicalStock ?? 0);
          const delta = physicalStockVal - actualStockVal;
          const absDelta = Math.abs(delta);
          return {
            adjustmentType: delta >= 0 ? 'ADDITION' : 'DEDUCTION',
            ...(isFinished ? {} : { rawMaterialId: Number(row.id) }),
            itemId: Number(row.id),
            itemType: isFinished ? ITEM_TYPE_FINISHED_FOOD : ITEM_TYPE_RAW_MATERIAL,
            brandId: isFinished ? null : toBrandIdPayload(row.brandId),
            unitId: Number(row.unitId || 0),
            unitRate: Number(row.unitRate || 0),
            currentStock: actualStockVal,
            afterAdjustmentStock: physicalStockVal,
            adjustmentQuantity: absDelta,
            remarks: formatRemarks(row.remarks || ''),
          };
        }),
      };

      await saveAdjustment(payload);
      if (postDirectly) {
        notify.success('Manual stock adjustment created and stock updated directly');
      } else {
        notify.success('Manual stock adjustment saved successfully as draft');
      }

      navigate('/inventory/manual-adjustment-listing');
    } catch (err) {
      console.error('Failed to save manual adjustment:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to save manual stock adjustment';
      notify.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  if (!canAdd) {
    return <AccessDenied pageTitle="Manual Adjustment" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Manual Adjustment Creation"
          actions={
            <button
              type="button"
              onClick={() => navigate('/inventory/manual-adjustment-listing')}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Listing
            </button>
          }
          className="mb-2"
        />

        {/* Adjustment Details Card */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl mt-4 relative">

          <div className="px-6 py-5 space-y-5">
            {/* Row 1: Date, Outlet, Sub-Outlet, Sub-Location */}
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 ${isOutletUser ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
                } gap-4`}
            >
              <div>
                <label className="text-xs font-medium text-gray-600 block">
                  Manage Date <span className="text-red-500">*</span>
                </label>
                <div className="relative mt-1.5">
                  <Calendar
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="date"
                    value={manageDate}
                    onChange={(e) => setManageDate(e.target.value)}
                    className="w-full h-10 border border-[#C3C6D1] rounded-lg pl-9 pr-3 outline-none text-sm text-gray-700"
                  />
                </div>
              </div>

              {/* Unit: Only rendered for non-unit users */}
              {!isOutletUser && (
                <div>
                  <label className="text-xs font-medium text-gray-600 block">
                    Unit <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    className="mt-1.5 h-10"
                    options={outletOptions}
                    value={outlet}
                    onChange={(e) => handleOutletChange(e.target.value)}
                    placeholder={unitsLoading ? 'Loading units...' : 'Select Unit *'}
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-gray-600 block">
                  Sub-Unit <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
                </label>
                <SearchableSelect
                  className="mt-1.5 h-10"
                  options={subOutletOptions}
                  value={subOutlet}
                  onChange={(e) => handleSubOutletChange(e.target.value)}
                  disabled={(!isOutletUser && !outlet) || subUnitsLoading}
                  placeholder={
                    !isOutletUser && !outlet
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
                  onChange={(e) => handleSubLocationChange(e.target.value)}
                  disabled={!subOutlet || subLocationsLoading}
                  placeholder={
                    !subOutlet
                      ? 'Select Sub-Unit first'
                      : subLocationsLoading
                        ? 'Loading sub locations...'
                        : 'Select Sub-Location'
                  }
                />
              </div>
            </div>

            {/* Row 2: Item Type + Category + Item Selection */}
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
                  options={categories}
                  selected={activeSelectedCategoryIds}
                  onChange={(nextIds) => {
                    if (itemsSearchTimerRef.current) {
                      clearTimeout(itemsSearchTimerRef.current);
                    }
                    itemsSearchRef.current = '';
                    setItemsSearch('');
                    if (isFinishedFoodMode) {
                      setSelectedMenuCategoryIds(nextIds);
                    } else {
                      setSelectedRawCategoryIds(nextIds);
                    }
                  }}
                  disabled={!hasSelectedUnit}
                  loading={categoriesLoading}
                  placeholder={hasSelectedUnit ? 'All Categories' : 'Select Unit first'}
                  loadingPlaceholder="Loading categories..."
                  allLabel="All"
                  allSelectedLabel={`All Categories (${categories.length})`}
                  emptyText="No categories found."
                  fallbackLabelPrefix="Category"
                />
                {categoriesError && <p className="text-xs text-red-500 mt-1">{categoriesError}</p>}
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
                      rows.find(
                        (r) =>
                          r.itemType === activeItemType &&
                          String(r.id) === String(id)
                      )?.itemName || ''
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Manual Adjustment Details Table Card */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl mt-4 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E8F0]">
            <span className="font-semibold text-[#0F172A]">
              Manual Adjustment Details
            </span>

            <span className="px-3 py-1 rounded-full border border-blue-200 bg-blue-50 text-[#084E92] text-xs font-medium">
              {rows.length} {rows.length === 1 ? 'Item' : 'Items'} Selected
            </span>
          </div>

          <div className="w-full overflow-x-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-500 text-[11px] border-b border-[#E2E8F0] bg-[#F8FAFC]">
                  <th className="pl-4 pr-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Category
                  </th>
                  <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Item Name
                  </th>
                  <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Brand
                  </th>
                  <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Unit
                  </th>
                  <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Actual
                  </th>
                  <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Unit Rate (₹)
                  </th>
                  <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Physical
                  </th>
                  <th className="px-2 py-2.5 text-center font-semibold whitespace-nowrap">
                    Adjustment
                  </th>
                  <th className="px-2 py-2.5 text-left font-semibold whitespace-nowrap">
                    Remarks
                  </th>
                  <th className="pl-2 pr-4 py-2.5 text-center font-semibold whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-8 text-center text-gray-400 text-sm">
                      No items selected yet — search and add items above.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => {
                    const rowKey = row.rowKey || `${row.itemType}:${row.id}`;
                    const isFinishedRow = row.itemType === ITEM_TYPE_FINISHED_FOOD;
                    const delta = getAdjustmentDelta(row);
                    return (
                      <tr key={rowKey} className="hover:bg-slate-50/70 transition">
                        <td className="pl-4 pr-2 py-2.5 text-gray-700 leading-tight max-w-[85px]">
                          {row.category || '—'}
                        </td>
                        <td className="px-2 py-2.5 text-[#084E92] font-medium whitespace-nowrap">
                          <div className="whitespace-nowrap">{row.itemName}</div>
                          <span
                            className={`inline-flex items-center mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap ${
                              isFinishedRow
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-blue-50 text-[#084E92]'
                            }`}
                          >
                            {isFinishedRow ? 'Finished Food' : 'Raw Material'}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 w-[125px]">
                          {isFinishedRow ? (
                            <span className="text-xs text-gray-400">N/A</span>
                          ) : (
                            <BrandDropdown
                              rawMaterialId={row.id}
                              outletId={Number(outlet || (isOutletUser ? effectiveOutletId : '')) || undefined}
                              subOutletId={Number(subOutlet) || undefined}
                              value={row.brandId}
                              savedBrandName={row.brandName}
                              onChange={(brandId, brand) =>
                                setRows((prev) =>
                                  prev.map((r) =>
                                    (r.rowKey || `${r.itemType}:${r.id}`) === rowKey
                                      ? { ...r, brandId, brandName: brand?.name || '' }
                                      : r
                                  )
                                )
                              }
                            />
                          )}
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          {isFinishedRow && allUnits.length > 0 ? (
                            <Select
                              value={row.unit || undefined}
                              onValueChange={(value) => {
                                const selectedUnit = allUnits.find((u) => u.name === value);
                                setRows((prev) =>
                                  prev.map((r) =>
                                    (r.rowKey || `${r.itemType}:${r.id}`) === rowKey
                                      ? {
                                          ...r,
                                          unit: value,
                                          unitId: selectedUnit?.id ?? r.unitId,
                                        }
                                      : r
                                  )
                                );
                              }}
                            >
                              <SelectTrigger className="h-8 w-20 border-[#C3C6D1] rounded-lg px-2 text-xs">
                                <SelectValue placeholder="Unit" />
                              </SelectTrigger>
                              <SelectContent>
                                {allUnits.map((u) => (
                                  <SelectItem key={u.id ?? u.name} value={u.name}>
                                    {u.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <span className="text-xs font-semibold text-gray-700 whitespace-nowrap">
                              {row.unit || 'Units'}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 font-semibold text-gray-800 tabular-nums whitespace-nowrap">
                          {formatQty(row.actualStock)}
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="relative w-20">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-semibold pointer-events-none">₹</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0.00"
                              value={row.unitRate ?? ''}
                              onChange={(e) => updateRow(rowKey, 'unitRate', e.target.value)}
                              className="w-full h-8 border border-[#C3C6D1] rounded-lg pl-5 pr-1.5 outline-none text-xs font-medium focus:border-[#084E92]"
                            />
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={row.physicalStock}
                            onChange={(e) => updateRow(rowKey, 'physicalStock', e.target.value)}
                            className="w-20 h-8 border border-[#C3C6D1] rounded-lg px-2 outline-none text-xs font-medium focus:border-[#084E92]"
                          />
                        </td>
                        <td className="px-2 py-2.5 text-center whitespace-nowrap">
                          {delta === null ? (
                            <span className="text-xs font-semibold text-gray-300">
                              —
                            </span>
                          ) : delta > 0 ? (
                            <span className="text-xs font-semibold text-emerald-600 tabular-nums">
                              {formatQty(delta)}
                            </span>
                          ) : delta < 0 ? (
                            <span className="text-xs font-semibold text-rose-600 tabular-nums">
                              {formatQty(Math.abs(delta))}
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-gray-500 tabular-nums">
                              0.00
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5">
                          <input
                            type="text"
                            placeholder="Remarks..."
                            value={row.remarks}
                            onChange={(e) => updateRow(rowKey, 'remarks', e.target.value)}
                            onBlur={() => updateRow(rowKey, 'remarks', formatRemarks(row.remarks || ''))}
                            className="w-28 h-8 border border-[#C3C6D1] rounded-lg px-2 outline-none text-xs text-gray-700 focus:border-[#084E92]"
                          />
                        </td>
                        <td className="pl-2 pr-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(rowKey)}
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

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 pt-4 flex-wrap">
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="px-6 py-2.5 rounded-xl border border-[#E2E8F0] text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 transition shadow-xs cursor-pointer disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl border border-[#084E92] text-[#084E92] bg-white hover:bg-blue-50 text-xs font-semibold shadow-xs transition disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />}
            Save as Draft
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#084E92] text-white text-xs font-semibold shadow-md hover:bg-[#073e77] transition disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            Update Stock Directly
          </button>
        </div>

        {/* Confirmation Dialog for Location Change */}
        <Dialog open={Boolean(pendingOrgChange)} onOpenChange={(open) => !open && handleCancelOrgChange()}>
          <DialogContent className="max-w-md rounded-2xl p-6">
            <DialogHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-gray-900">Change Warehouse Location?</DialogTitle>
                </div>
              </div>
            </DialogHeader>
            <div className="py-2 text-xs text-gray-600 leading-relaxed">
              Changing the location to <strong className="text-gray-900">{pendingOrgChange?.targetName}</strong> will recalculate and update the current available stock for the <strong className="text-gray-900">{rows.length} item{rows.length > 1 ? 's' : ''}</strong> in your adjustment manifest. Do you want to proceed?
            </div>
            <DialogFooter className="flex items-center justify-end gap-2 pt-4">
              <button
                type="button"
                onClick={handleCancelOrgChange}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmOrgChange}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#073e77] rounded-xl transition shadow-sm cursor-pointer"
              >
                Proceed & Update Stock
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Container>
  );
};

export default CreateManualAdjustment;
