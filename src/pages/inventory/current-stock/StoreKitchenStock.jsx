import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ArrowRightLeft,
  ChefHat,
  Info,
  Loader2,
  Package,
  RefreshCw,
  Store,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import SearchableSelect from '@/utils/SearchableSelect';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useOrgScope } from '@/hooks/useOrgScope';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { useServerPagination } from '@/hooks/useServerPagination';
import { getOrgIdFromToken } from '@/utils/auth';
import {
  extractRawMaterialPage,
  mergePaginatedItems,
  RAW_MATERIAL_PAGE_SIZE,
  RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import {
  getAllKitchenMenuCategory,
  getAllKitchenMenuItem,
  getAllRawMaterialCategory,
  getAllRawMaterialItems,
  getAllRecipesByFilter,
  getCurrentStockListGet,
} from '@/services/apiServices';
import { formatItemTypeLabel } from '@/pages/inventory/stock-transfer/itemTypeUtils';
import {
  extractCurrentStockResponse,
  normalizeCompanyOption,
  normalizeCurrentStockRow,
  normalizeOutletOption,
  normalizeSubLocationOption,
  normalizeSubOutletOption,
} from '@/utils/currentStockUtils';

const STOCK_ITEM_TYPE_OPTIONS = [
  { value: 'ALL', label: 'All Item Types' },
  { value: 'RAW_MATERIAL', label: 'Raw Material' },
  { value: 'FINISHED_FOOD', label: 'Finished Food' },
];

const mergeCategoryMapFromItems = (prevMap, list) => {
  if (!Array.isArray(list) || list.length === 0) return prevMap;
  let nextMap = null;
  list.forEach((item) => {
    const idVal = item?.menuItemId ?? item?.id;
    if (idVal == null) return;
    const key = String(idVal);
    if ((nextMap || prevMap).has(key)) return;
    const catId = Number(
      item.rawMaterialCatId ??
        item.rawMaterialCat?.id ??
        item.menuCatId ??
        item.menuCategoryId ??
        item.menuCategory?.id ??
        item.categoryId ??
        0
    );
    const catName =
      item.rawMaterialCat?.nameEnglish ||
      item.rawMaterialCat?.name ||
      item.rawMaterialCategoryName ||
      item.menuCategoryName ||
      item.menuCategory?.nameEnglish ||
      item.menuCategory?.name ||
      item.menuItemCategoryName ||
      (typeof item.category === 'string' ? item.category : '') ||
      item.categoryName ||
      '';
    if (catId > 0 || catName) {
      if (!nextMap) nextMap = new Map(prevMap);
      nextMap.set(key, { categoryId: catId, categoryName: catName });
    }
  });
  return nextMap || prevMap;
};

const extractFinishedFoodPage = (res, page = 1, pageSize = RAW_MATERIAL_PAGE_SIZE) => {
  const payload = res?.data?.data ?? res?.data ?? {};
  const rawList = Array.isArray(payload?.headers)
    ? payload.headers
    : Array.isArray(payload?.['Menu Item Details'])
      ? payload['Menu Item Details']
      : Array.isArray(payload?.items)
        ? payload.items
        : Array.isArray(payload?.content)
          ? payload.content
          : Array.isArray(payload?.data)
            ? payload.data
            : Array.isArray(payload)
              ? payload
              : [];

  const items = rawList
    .filter((item) => item?.isActive !== false)
    .map((item) => {
      const id = item?.menuItemId ?? item?.id;
      const name =
        item.menuItemName ||
        item.itemName ||
        item.nameEnglish ||
        item.name ||
        (id != null ? `Item #${id}` : '');
      return {
        ...item,
        id,
        name,
        nameEnglish: name,
        categoryId: Number(
          item.categoryId ?? item.menuCatId ?? item.menuCategoryId ?? item.menuCategory?.id ?? 0
        ),
      };
    })
    .filter((item) => item.id != null);

  const totalPages = Number(payload?.totalPages ?? 0);
  const totalCount = Number(
    payload?.total ?? payload?.totalElements ?? payload?.totalCount ?? payload?.totalRecords ?? 0
  );
  const hasMore =
    totalPages > 0
      ? page < totalPages
      : totalCount > 0
        ? page * pageSize < totalCount
        : rawList.length >= pageSize;

  return { items, hasMore };
};

export const StoreKitchenStock = () => {
  const navigate = useNavigate();
  const {
    loading: scopeLoading,
    error: scopeError,
    isGroupUser,
    isCompanyUser,
    isOutletUser,
    companies: scopeCompanies,
    units: scopeUnits,
    subOutlets: scopeSubOutlets,
    effectiveOutletId,
    selfOrg,
    getSubOutlets,
    getSubLocations,
    getStores,
    getKitchens,
    retry: retryScope,
  } = useOrgScope();

  // Hierarchy & location filters
  const [companyId, setCompanyId] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [subOutletId, setSubOutletId] = useState('');
  const [subLocationId, setSubLocationId] = useState('');

  // Item type (defaults to ALL so both Raw Material & Finished Food load automatically) & Category / Raw Material filters
  const [itemType, setItemType] = useState('ALL');
  const [categories, setCategories] = useState([]);
  const [menuCategories, setMenuCategories] = useState([]);
  const [rmItemCategoryMap, setRmItemCategoryMap] = useState(() => new Map());
  const [ffItemCategoryMap, setFfItemCategoryMap] = useState(() => new Map());
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);

  const [rawMaterials, setRawMaterials] = useState([]);
  const [selectedRawMaterialIds, setSelectedRawMaterialIds] = useState([]);
  const [rawMaterialPage, setRawMaterialPage] = useState(1);
  const [hasMoreRawMaterials, setHasMoreRawMaterials] = useState(false);
  const [loadingRawMaterials, setLoadingRawMaterials] = useState(false);
  const [loadingMoreRawMaterials, setLoadingMoreRawMaterials] = useState(false);
  const [rawMaterialSearch, setRawMaterialSearch] = useState('');
  const loadingMoreRawMaterialsRef = useRef(false);
  const rawMaterialRequestKeyRef = useRef('');
  const rawMaterialSearchRef = useRef('');
  const rawMaterialSearchTimerRef = useRef(null);
  const rawMaterialCacheRef = useRef(new Map());
  const rmLookupLoadedRef = useRef(false);
  const ffLookupLoadedRef = useRef(false);

  // Server-side itemName search & pagination
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sorting, setSorting] = useState([]);
  const [allTotalElements, setAllTotalElements] = useState(0);
  const [allTotalPages, setAllTotalPages] = useState(1);
  const {
    pagination,
    setPagination,
    totalElements,
    updateFromResponse,
    resetPage,
  } = useServerPagination({ defaultPageSize: 20 });

  // Stock table state
  const [rows, setRows] = useState([]);
  const [loadingStock, setLoadingStock] = useState(false);
  const [error, setError] = useState(null);
  const [selectedStockRow, setSelectedStockRow] = useState(null);
  const requestSeqRef = useRef(0);

  const isAllItemTypes = itemType === 'ALL';
  const isRawMaterial = itemType === 'RAW_MATERIAL';
  const isFinishedFood = itemType === 'FINISHED_FOOD';
  const showCategoryAndItemFilters = isRawMaterial || isFinishedFood;
  const hasLocationSelected = Boolean(organizationId || subOutletId || subLocationId);

  // Initialize organization scope
  useEffect(() => {
    if (scopeLoading) return;

    if (isOutletUser) {
      const targetOrg = effectiveOutletId || selfOrg?.id || getOrgIdFromToken();
      if (targetOrg) {
        setOrganizationId((prev) => prev || String(targetOrg));
      }
      const parentId = selfOrg?.parentId || selfOrg?.parentOrganizationId;
      if (parentId) setCompanyId(String(parentId));
      return;
    }

    if (isCompanyUser) {
      const userComp = selfOrg?.id || getOrgIdFromToken();
      if (userComp) setCompanyId(String(userComp));
      if (!organizationId && scopeUnits.length === 1) {
        setOrganizationId(String(scopeUnits[0].id));
      }
    }
  }, [scopeLoading, isOutletUser, isCompanyUser, effectiveOutletId, selfOrg, scopeUnits, organizationId]);

  // Debounce itemName search
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      if (trimmed !== searchQuery) {
        setSearchQuery(trimmed);
        resetPage();
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput, searchQuery, resetPage]);

  // Load raw material categories only when itemType === RAW_MATERIAL (items are fetched via paginated effect below)
  useEffect(() => {
    if (!isRawMaterial || rmLookupLoadedRef.current) return;
    let mounted = true;
    rmLookupLoadedRef.current = true;

    const loadRawMaterialLookups = async () => {
      setLoadingCategories(true);
      try {
        const rmCatRes = await getAllRawMaterialCategory(0);
        if (!mounted) return;

        const raw =
          rmCatRes?.data?.data?.['Raw Material Category Details'] ||
          rmCatRes?.data?.data ||
          [];
        setCategories(Array.isArray(raw) ? raw.filter((c) => c.isActive !== false) : []);
      } catch (err) {
        console.error('Failed to load raw material categories:', err);
        rmLookupLoadedRef.current = false;
      } finally {
        if (mounted) setLoadingCategories(false);
      }
    };

    loadRawMaterialLookups();
    return () => {
      mounted = false;
    };
  }, [isRawMaterial]);

  // Load kitchen menu categories only when itemType === FINISHED_FOOD (items load via paginated effect below)
  useEffect(() => {
    if (!isFinishedFood || ffLookupLoadedRef.current) return;
    let mounted = true;
    ffLookupLoadedRef.current = true;

    const loadFinishedFoodLookups = async () => {
      setLoadingCategories(true);
      try {
        const ffCatRes = await getAllKitchenMenuCategory();
        if (!mounted) return;

        const raw =
          ffCatRes?.data?.data?.['Menu Category Details'] ||
          ffCatRes?.data?.data ||
          [];
        setMenuCategories(Array.isArray(raw) ? raw.filter((c) => c.isActive !== false) : []);
      } catch (err) {
        console.error('Failed to load finished food categories:', err);
        ffLookupLoadedRef.current = false;
      } finally {
        if (mounted) setLoadingCategories(false);
      }
    };

    loadFinishedFoodLookups();
    return () => {
      mounted = false;
    };
  }, [isFinishedFood]);

  const fetchFilterItemsPage = useCallback(
    async ({ mode, catIds, searchTerm, page }) => {
      if (mode === 'RAW_MATERIAL') {
        const catArg =
          catIds.length > 0 ? catIds.map((id) => String(id).replace(/^RM:/, '')) : 0;
        const res = await getAllRawMaterialItems(
          catArg,
          0,
          '',
          searchTerm,
          page,
          RAW_MATERIAL_PAGE_SIZE
        );
        return extractRawMaterialPage(res, page, RAW_MATERIAL_PAGE_SIZE);
      }

      const cleanCatIds = catIds.map((id) => String(id).replace(/^FF:/, ''));
      const res = await getAllRecipesByFilter({
        page,
        size: RAW_MATERIAL_PAGE_SIZE,
        ...(searchTerm ? { itemName: searchTerm } : {}),
        ...(cleanCatIds.length === 1 ? { menuCatId: Number(cleanCatIds[0]) } : {}),
      });
      let extracted = extractFinishedFoodPage(res, page, RAW_MATERIAL_PAGE_SIZE);

      if (page === 1 && !searchTerm && cleanCatIds.length === 0 && extracted.items.length === 0) {
        const fallbackRes = await getAllKitchenMenuItem({
          page: 1,
          size: RAW_MATERIAL_PAGE_SIZE,
          isAsc: true,
        });
        extracted = extractFinishedFoodPage(fallbackRes, 1, RAW_MATERIAL_PAGE_SIZE);
      }

      if (cleanCatIds.length > 1) {
        const catSet = new Set(cleanCatIds.map(String));
        return {
          ...extracted,
          items: extracted.items.filter((it) => catSet.has(String(it.categoryId))),
        };
      }
      return extracted;
    },
    []
  );

  // Load filter items (paginated) when itemType === RAW_MATERIAL or FINISHED_FOOD
  useEffect(() => {
    let cancelled = false;
    if (!showCategoryAndItemFilters) {
      rawMaterialRequestKeyRef.current = '';
      setRawMaterials([]);
      setRawMaterialPage(1);
      setHasMoreRawMaterials(false);
      setLoadingRawMaterials(false);
      setLoadingMoreRawMaterials(false);
      return;
    }

    const activeMode = isFinishedFood ? 'FINISHED_FOOD' : 'RAW_MATERIAL';
    const catKey = selectedCategoryIds.length > 0 ? selectedCategoryIds.map(String).join(',') : 'ALL';
    const searchTerm = rawMaterialSearch.trim();
    const reqKey = `${activeMode}::${catKey}::${searchTerm}`;
    rawMaterialRequestKeyRef.current = reqKey;
    loadingMoreRawMaterialsRef.current = false;
    setRawMaterialPage(1);
    setHasMoreRawMaterials(false);
    setLoadingMoreRawMaterials(false);

    const loadItems = async () => {
      setLoadingRawMaterials(true);
      try {
        const { items: list, hasMore } = await fetchFilterItemsPage({
          mode: activeMode,
          catIds: selectedCategoryIds,
          searchTerm,
          page: 1,
        });
        if (cancelled || rawMaterialRequestKeyRef.current !== reqKey) return;

        list.forEach((item) => {
          if (item?.id != null) {
            rawMaterialCacheRef.current.set(`${activeMode}:${item.id}`, item);
          }
        });

        if (isFinishedFood) {
          setFfItemCategoryMap((prev) => mergeCategoryMapFromItems(prev, list));
        } else {
          setRmItemCategoryMap((prev) => mergeCategoryMapFromItems(prev, list));
        }
        setRawMaterials(mergePaginatedItems([], list, 1));
        setRawMaterialPage(1);
        setHasMoreRawMaterials(hasMore);

        if (selectedCategoryIds.length > 0) {
          const prefixRe = isFinishedFood ? /^FF:/ : /^RM:/;
          const selectedCatSet = new Set(
            selectedCategoryIds.map((id) => String(id).replace(prefixRe, ''))
          );
          setSelectedRawMaterialIds((prev) =>
            prev.filter((id) => {
              const cached = rawMaterialCacheRef.current.get(`${activeMode}:${id}`);
              const cId =
                cached?.rawMaterialCatId ??
                cached?.rawMaterialCat?.id ??
                cached?.categoryId ??
                cached?.menuCatId;
              return cId == null || Number(cId) === 0 || selectedCatSet.has(String(cId));
            })
          );
        }
      } catch (err) {
        console.error('Failed to load filter items:', err);
        if (!cancelled) {
          setRawMaterials([]);
          setHasMoreRawMaterials(false);
        }
      } finally {
        if (!cancelled) setLoadingRawMaterials(false);
      }
    };

    loadItems();
    return () => {
      cancelled = true;
    };
  }, [showCategoryAndItemFilters, isFinishedFood, selectedCategoryIds, rawMaterialSearch, fetchFilterItemsPage]);

  useEffect(() => {
    return () => {
      if (rawMaterialSearchTimerRef.current) {
        clearTimeout(rawMaterialSearchTimerRef.current);
      }
    };
  }, []);

  const handleRawMaterialSearch = useCallback((term) => {
    const trimmed = (term ?? '').trim();
    if (rawMaterialSearchTimerRef.current) {
      clearTimeout(rawMaterialSearchTimerRef.current);
    }
    if (trimmed === rawMaterialSearchRef.current) return;
    rawMaterialSearchTimerRef.current = setTimeout(() => {
      rawMaterialSearchRef.current = trimmed;
      setRawMaterialSearch(trimmed);
    }, RAW_MATERIAL_SEARCH_DEBOUNCE_MS);
  }, []);

  const handleLoadMoreRawMaterials = useCallback(async () => {
    if (
      !showCategoryAndItemFilters ||
      !hasMoreRawMaterials ||
      loadingMoreRawMaterialsRef.current ||
      loadingRawMaterials
    ) {
      return;
    }

    const reqKey = rawMaterialRequestKeyRef.current;
    const activeMode = isFinishedFood ? 'FINISHED_FOOD' : 'RAW_MATERIAL';
    const activeSearch = rawMaterialSearchRef.current;
    const nextPage = rawMaterialPage + 1;
    loadingMoreRawMaterialsRef.current = true;
    setLoadingMoreRawMaterials(true);

    try {
      const { items: list, hasMore } = await fetchFilterItemsPage({
        mode: activeMode,
        catIds: selectedCategoryIds,
        searchTerm: activeSearch,
        page: nextPage,
      });
      if (rawMaterialRequestKeyRef.current !== reqKey) return;

      list.forEach((item) => {
        if (item?.id != null) {
          rawMaterialCacheRef.current.set(`${activeMode}:${item.id}`, item);
        }
      });

      if (isFinishedFood) {
        setFfItemCategoryMap((prev) => mergeCategoryMapFromItems(prev, list));
      } else {
        setRmItemCategoryMap((prev) => mergeCategoryMapFromItems(prev, list));
      }
      setRawMaterials((prev) => mergePaginatedItems(prev, list, nextPage));
      setRawMaterialPage(nextPage);
      setHasMoreRawMaterials(hasMore);
    } catch (err) {
      console.error('Failed to load more filter items:', err);
    } finally {
      loadingMoreRawMaterialsRef.current = false;
      setLoadingMoreRawMaterials(false);
    }
  }, [
    showCategoryAndItemFilters,
    isFinishedFood,
    selectedCategoryIds,
    hasMoreRawMaterials,
    loadingRawMaterials,
    rawMaterialPage,
    fetchFilterItemsPage,
  ]);

  // Hierarchy options
  const companyOptions = useMemo(
    () =>
      (scopeCompanies || []).map(normalizeCompanyOption).map((c) => ({
        value: String(c.id),
        label: c.code ? `${c.name} (${c.code})` : c.name,
      })),
    [scopeCompanies]
  );

  const allOutlets = useMemo(() => (scopeUnits || []).map(normalizeOutletOption), [scopeUnits]);

  const filteredOutlets = useMemo(() => {
    if (isGroupUser && companyId) {
      return allOutlets.filter((o) => String(o.parentId) === String(companyId));
    }
    return allOutlets;
  }, [allOutlets, isGroupUser, companyId]);

  const outletOptions = useMemo(
    () =>
      filteredOutlets.map((u) => ({
        value: String(u.id),
        label: u.code ? `${u.name} (${u.code})` : u.name,
      })),
    [filteredOutlets]
  );

  const outletMap = useMemo(() => {
    const map = new Map();
    allOutlets.forEach((u) => {
      if (u?.id != null) map.set(String(u.id), u);
    });
    return map;
  }, [allOutlets]);

  const subOutletsList = useMemo(() => {
    if (!organizationId) return [];
    const list = getSubOutlets(organizationId);
    const fallback = (scopeSubOutlets || []).filter(
      (s) => String(s.organizationId ?? s.outletId) === String(organizationId)
    );
    const raw = Array.isArray(list) && list.length > 0 ? list : fallback;
    return raw.map(normalizeSubOutletOption);
  }, [organizationId, getSubOutlets, scopeSubOutlets]);

  const subOutletMap = useMemo(() => {
    const map = new Map();
    (scopeSubOutlets || []).forEach((s) => {
      const norm = normalizeSubOutletOption(s);
      if (norm?.id != null) map.set(String(norm.id), norm);
    });
    subOutletsList.forEach((s) => {
      if (s?.id != null) map.set(String(s.id), s);
    });
    return map;
  }, [scopeSubOutlets, subOutletsList]);

  const subOutletOptions = useMemo(
    () =>
      subOutletsList.map((s) => ({
        value: String(s.id),
        label: s.code ? `${s.name} (${s.code})` : s.name,
      })),
    [subOutletsList]
  );

  const allUnitSubLocations = useMemo(() => {
    if (!organizationId) return [];
    const merged = [];
    const seenIds = new Set();
    const pushRaw = (items) => {
      (Array.isArray(items) ? items : []).forEach((item) => {
        const norm = normalizeSubLocationOption(item);
        const key = String(norm.id);
        if (norm.id != null && !seenIds.has(key)) {
          seenIds.add(key);
          const parentSub = norm.subOutletId ? subOutletMap.get(String(norm.subOutletId)) : null;
          merged.push({
            ...norm,
            subOutletName: norm.subOutletName || parentSub?.name || '',
          });
        }
      });
    };

    subOutletsList.forEach((s) => {
      pushRaw(getSubLocations(s.id));
    });
    pushRaw(getStores(organizationId));
    pushRaw(getKitchens(organizationId));
    return merged;
  }, [organizationId, subOutletsList, subOutletMap, getSubLocations, getStores, getKitchens]);

  const subLocationMap = useMemo(() => {
    const map = new Map();
    allUnitSubLocations.forEach((l) => {
      if (l?.id != null) map.set(String(l.id), l);
    });
    return map;
  }, [allUnitSubLocations]);

  const subLocationsList = useMemo(() => {
    if (!organizationId) return [];
    if (subOutletId) {
      return (getSubLocations(subOutletId) || []).map((item) => {
        const norm = normalizeSubLocationOption(item);
        const parentSub = norm.subOutletId ? subOutletMap.get(String(norm.subOutletId)) : null;
        return {
          ...norm,
          subOutletName: norm.subOutletName || parentSub?.name || '',
        };
      });
    }
    return allUnitSubLocations;
  }, [organizationId, subOutletId, getSubLocations, subOutletMap, allUnitSubLocations]);

  const subLocationOptions = useMemo(
    () =>
      subLocationsList.map((l) => ({
        value: String(l.id),
        label:
          !subOutletId && l.subOutletName
            ? `${l.name} — ${l.subOutletName} (${l.locationType})`
            : `${l.name} (${l.locationType})`,
      })),
    [subLocationsList, subOutletId]
  );

  const rmCategoryMap = useMemo(() => {
    const map = new Map();
    categories.forEach((c) => {
      if (c?.id != null) {
        map.set(String(c.id), c.nameEnglish || c.name || '');
      }
    });
    return map;
  }, [categories]);

  const ffCategoryMap = useMemo(() => {
    const map = new Map();
    menuCategories.forEach((c) => {
      if (c?.id != null) {
        map.set(String(c.id), c.nameEnglish || c.name || '');
      }
    });
    return map;
  }, [menuCategories]);

  const enrichStockRow = useCallback(
    (row) => {
      const resolvedOrgId = row.organizationId || (organizationId ? Number(organizationId) : 0);
      const outletEntry = resolvedOrgId ? outletMap.get(String(resolvedOrgId)) : null;
      const locEntry = row.subLocationId ? subLocationMap.get(String(row.subLocationId)) : null;
      const resolvedSubOutletId = row.subOutletId || Number(locEntry?.subOutletId || 0);
      const subOutletEntry = resolvedSubOutletId ? subOutletMap.get(String(resolvedSubOutletId)) : null;

      const isFinished = row.itemType === 'FINISHED_FOOD';
      const itemCat = row.itemId
        ? isFinished
          ? ffItemCategoryMap.get(String(row.itemId))
          : rmItemCategoryMap.get(String(row.itemId))
        : null;
      const resolvedCatId = row.categoryId || itemCat?.categoryId || 0;
      const catNameFromMaster = resolvedCatId
        ? isFinished
          ? ffCategoryMap.get(String(resolvedCatId))
          : rmCategoryMap.get(String(resolvedCatId))
        : '';
      const resolvedCatName = row.categoryName || catNameFromMaster || itemCat?.categoryName || '';

      return {
        ...row,
        categoryId: resolvedCatId,
        categoryName: resolvedCatName,
        organizationId: resolvedOrgId,
        organizationName:
          row.organizationName ||
          outletEntry?.name ||
          (selfOrg && String(selfOrg.id) === String(resolvedOrgId)
            ? selfOrg.name || selfOrg.companyNameEnglish || ''
            : ''),
        subOutletId: resolvedSubOutletId,
        subOutletName:
          row.subOutletName || subOutletEntry?.name || locEntry?.subOutletName || '',
        subLocationName: row.subLocationName || locEntry?.name || '',
        locationType: row.locationType || (row.subLocationId ? locEntry?.locationType || '' : ''),
      };
    },
    [
      organizationId,
      outletMap,
      subOutletMap,
      subLocationMap,
      selfOrg,
      rmItemCategoryMap,
      ffItemCategoryMap,
      rmCategoryMap,
      ffCategoryMap,
    ]
  );

  const categoryOptions = useMemo(() => {
    if (itemType === 'FINISHED_FOOD') {
      return menuCategories.map((c) => ({
        value: String(c.id),
        label: c.nameEnglish || c.name || `Category #${c.id}`,
      }));
    }
    if (itemType === 'ALL') {
      const rmOpts = categories.map((c) => ({
        value: `RM:${c.id}`,
        label: c.nameEnglish || c.name || `Category #${c.id}`,
      }));
      const rmLabelSet = new Set(rmOpts.map((o) => o.label.toLowerCase()));
      const ffOpts = menuCategories.map((c) => {
        const base = c.nameEnglish || c.name || `Menu Category #${c.id}`;
        return {
          value: `FF:${c.id}`,
          label: rmLabelSet.has(base.toLowerCase()) ? `${base} (Finished Food)` : base,
        };
      });
      return [...rmOpts, ...ffOpts];
    }
    return categories.map((c) => ({
      value: String(c.id),
      label: c.nameEnglish || c.name || `Category #${c.id}`,
    }));
  }, [itemType, categories, menuCategories]);

  const rawMaterialOptions = useMemo(
    () =>
      rawMaterials.map((rm) => ({
        value: String(rm.id),
        label: rm.nameEnglish || rm.name || `Item #${rm.id}`,
      })),
    [rawMaterials]
  );

  const useClientPagination = false;
  const serverPageIndex = pagination.pageIndex;
  const serverPageSize = pagination.pageSize;

  // Fetch current stock from GET /current-stock/list
  const fetchCurrentStock = useCallback(async () => {
    if (!organizationId || !itemType) {
      setRows([]);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoadingStock(true);
    setError(null);

    try {
      const baseParams = {
        organizationId: Number(organizationId),
      };
      if (subOutletId) baseParams.subOutletId = Number(subOutletId);
      if (subLocationId) baseParams.subLocationId = Number(subLocationId);
      if (searchQuery) baseParams.search = searchQuery;

      if (itemType === 'ALL') {
        const selectedRmCats = selectedCategoryIds
          .filter((id) => String(id).startsWith('RM:'))
          .map((id) => Number(String(id).slice(3)))
          .filter((n) => n > 0);
        const selectedFfCats = selectedCategoryIds
          .filter((id) => String(id).startsWith('FF:'))
          .map((id) => Number(String(id).slice(3)))
          .filter((n) => n > 0);
        const hasCatFilter = selectedCategoryIds.length > 0;

        const rmPromise =
          !hasCatFilter || selectedRmCats.length > 0
            ? getCurrentStockListGet({
                ...baseParams,
                itemType: 'RAW_MATERIAL',
                ...(selectedRmCats.length > 0 ? { categoryIds: selectedRmCats } : {}),
                pageNo: serverPageIndex + 1,
                pageSize: serverPageSize,
              })
            : Promise.resolve(null);
        const ffPromise =
          !hasCatFilter || selectedFfCats.length > 0
            ? getCurrentStockListGet({
                ...baseParams,
                itemType: 'FINISHED_FOOD',
                ...(selectedFfCats.length > 0 ? { categoryIds: selectedFfCats } : {}),
                pageNo: serverPageIndex + 1,
                pageSize: serverPageSize,
              })
            : Promise.resolve(null);

        const [rmResult, ffResult] = await Promise.allSettled([rmPromise, ffPromise]);
        if (seq !== requestSeqRef.current) return;

        if (rmResult.status === 'rejected' && ffResult.status === 'rejected') {
          throw rmResult.reason || ffResult.reason;
        }

        const rmExtracted =
          rmResult.status === 'fulfilled' && rmResult.value
            ? extractCurrentStockResponse(rmResult.value)
            : { list: [], totalElements: 0 };
        const ffExtracted =
          ffResult.status === 'fulfilled' && ffResult.value
            ? extractCurrentStockResponse(ffResult.value)
            : { list: [], totalElements: 0 };

        const rmRows = rmExtracted.list.map((raw, idx) =>
          normalizeCurrentStockRow(raw, idx, 'RAW_MATERIAL')
        );
        const ffRows = ffExtracted.list.map((raw, idx) =>
          normalizeCurrentStockRow(raw, idx, 'FINISHED_FOOD')
        );

        const rmPages = Math.ceil((rmExtracted.totalElements || 0) / (serverPageSize || 20));
        const ffPages = Math.ceil((ffExtracted.totalElements || 0) / (serverPageSize || 20));
        setAllTotalElements((rmExtracted.totalElements || 0) + (ffExtracted.totalElements || 0));
        setAllTotalPages(Math.max(1, rmPages, ffPages));
        setRows([...rmRows, ...ffRows]);
        return;
      }

      const params = {
        ...baseParams,
        itemType,
        pageNo: useClientPagination ? 1 : serverPageIndex + 1,
        pageSize: useClientPagination ? 500 : serverPageSize,
      };

      if (itemType === 'RAW_MATERIAL' || itemType === 'FINISHED_FOOD') {
        if (selectedCategoryIds.length > 0) {
          params.categoryIds = selectedCategoryIds.map(Number);
        }
        if (selectedRawMaterialIds.length > 0) {
          params.itemIds = selectedRawMaterialIds.map(Number);
        }
      }

      const res = await getCurrentStockListGet(params);
      if (seq !== requestSeqRef.current) return;

      const { list } = extractCurrentStockResponse(res);
      if (!useClientPagination) {
        updateFromResponse(res, list.length);
      }

      const normalized = list.map((raw, idx) =>
        normalizeCurrentStockRow(raw, idx, itemType)
      );
      setRows(normalized);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      console.error('Failed to fetch current stock:', err);
      setError(err?.response?.data?.message || err?.message || 'Failed to load current stock');
      setRows([]);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoadingStock(false);
      }
    }
  }, [
    organizationId,
    subOutletId,
    subLocationId,
    itemType,
    selectedCategoryIds,
    selectedRawMaterialIds,
    searchQuery,
    useClientPagination,
    serverPageIndex,
    serverPageSize,
    updateFromResponse,
  ]);

  useEffect(() => {
    if (scopeLoading) return;
    fetchCurrentStock();
  }, [scopeLoading, fetchCurrentStock]);

  const handleItemTypeChange = (nextType) => {
    setItemType(nextType || 'ALL');
    setSelectedCategoryIds([]);
    setSelectedRawMaterialIds([]);
    setRawMaterialSearch('');
    rawMaterialSearchRef.current = '';
    resetPage();
  };

  const columns = useMemo(() => {
    const baseCols = [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
      },
      {
        id: 'itemName',
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title={
              isRawMaterial
                ? 'RAW MATERIAL'
                : itemType === 'FINISHED_FOOD'
                  ? 'FINISHED FOOD'
                  : 'ITEM'
            }
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const meta = [
            isAllItemTypes ? formatItemTypeLabel(r.itemType) : '',
            r.itemCode,
            r.batchNumber ? `Batch: ${r.batchNumber}` : '',
          ]
            .filter(Boolean)
            .join(' • ');
          return (
            <div className="min-w-0">
              <div className="text-xs font-semibold text-gray-900 truncate">{r.itemName}</div>
              {meta && <div className="text-[11px] text-gray-500 truncate">{meta}</div>}
            </div>
          );
        },
      },
      {
        id: 'categoryName',
        accessorFn: (row) => row.categoryName,
        header: ({ column }) => (
          <DataGridColumnHeader title="CATEGORY" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-700 truncate block">
            {row.original.categoryName || '—'}
          </span>
        ),
      },
      {
        id: 'unitName',
        accessorFn: (row) => row.organizationName,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-800 truncate block">
            {row.original.organizationName || '—'}
          </span>
        ),
      },
      {
        id: 'subOutletName',
        accessorFn: (row) =>
          [row.subOutletName, row.subLocationName].filter(Boolean).join(' • '),
        header: ({ column }) => (
          <DataGridColumnHeader title="SUB-UNIT" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const isKitchen = r.locationType === 'KITCHEN';
          if (!r.subOutletName && !r.subLocationName) {
            return <span className="text-xs text-gray-400">—</span>;
          }
          return (
            <div className="min-w-0">
              <div className="text-xs font-medium text-gray-800 truncate">
                {r.subOutletName || '—'}
              </div>
              {r.subLocationName && (
                <div className="flex items-center gap-1 text-[11px] text-gray-500 truncate">
                  {isKitchen ? (
                    <ChefHat size={11} className="text-amber-600 shrink-0" />
                  ) : (
                    <Store size={11} className="text-[#084E92] shrink-0" />
                  )}
                  <span className="truncate">{r.subLocationName}</span>
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'currentStock',
        accessorFn: (row) => row.currentStock,
        header: ({ column }) => (
          <DataGridColumnHeader title="AVAILABLE STOCK" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const qty = Number(r.currentStock || 0);
          return (
            <span
              className={`text-xs font-bold whitespace-nowrap ${
                qty <= 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {qty.toFixed(3)} {r.uomSymbol}
            </span>
          );
        },
      },
      {
        id: 'unitRate',
        accessorFn: (row) => row.unitRate,
        header: ({ column }) => (
          <DataGridColumnHeader title="RATE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="text-xs font-medium text-gray-700 whitespace-nowrap">
              ₹{Number(r.unitRate || 0).toFixed(2)}/{r.uomSymbol}
            </span>
          );
        },
      },
      {
        id: 'totalValue',
        accessorFn: (row) => row.totalValue,
        header: ({ column }) => (
          <DataGridColumnHeader title="STOCK VALUE" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-bold text-gray-900 whitespace-nowrap">
            ₹{Number(row.original.totalValue || 0).toFixed(2)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTION" column={column} className="my-2 text-xs text-center" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setSelectedStockRow(row.original)}
              title="View brand-wise stock breakdown"
              aria-label="View brand-wise stock breakdown"
              className="w-8 h-8 rounded-lg border border-blue-100 bg-blue-50/70 text-[#084E92] hover:bg-blue-100 inline-flex items-center justify-center transition cursor-pointer"
            >
              <Info size={15} />
            </button>
          </div>
        ),
        enableSorting: false,
      },
    ];

    return baseCols;
  }, [isAllItemTypes, isRawMaterial, itemType, pagination.pageIndex, pagination.pageSize]);

  const displayRows = useMemo(() => {
    const enriched = rows.map(enrichStockRow);
    if (selectedCategoryIds.length === 0) return enriched;
    if (itemType === 'ALL') {
      const rmSet = new Set(
        selectedCategoryIds
          .filter((id) => String(id).startsWith('RM:'))
          .map((id) => String(id).slice(3))
      );
      const ffSet = new Set(
        selectedCategoryIds
          .filter((id) => String(id).startsWith('FF:'))
          .map((id) => String(id).slice(3))
      );
      return enriched.filter((r) =>
        r.itemType === 'FINISHED_FOOD'
          ? ffSet.has(String(r.categoryId))
          : rmSet.has(String(r.categoryId))
      );
    }
    return enriched;
  }, [rows, enrichStockRow, itemType, selectedCategoryIds]);

  const effectiveRecordCount = useClientPagination
    ? displayRows.length
    : isAllItemTypes
      ? allTotalElements || displayRows.length
      : totalElements || displayRows.length;
  const pageCount = isAllItemTypes
    ? allTotalPages
    : Math.max(1, Math.ceil((effectiveRecordCount || 0) / pagination.pageSize));

  const table = useReactTable({
    data: displayRows,
    columns,
    ...(useClientPagination ? {} : { pageCount }),
    state: { pagination, sorting },
    manualPagination: !useClientPagination,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="View Current Stock"
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    itemType === 'FINISHED_FOOD'
                      ? '/production/leftover-transfer'
                      : '/inventory/stock-transfer-request',
                    {
                      state:
                        itemType === 'FINISHED_FOOD'
                          ? {
                              organizationId,
                              subOutletId,
                              subLocationId,
                            }
                          : {
                              prefill: true,
                              companyId: companyId || undefined,
                              fromOrganizationId: organizationId || undefined,
                              fromSubOutletId: subOutletId || undefined,
                              fromSubLocationId: subLocationId || undefined,
                              itemType: 'RAW_MATERIAL',
                              from: '/inventory/current-stock',
                            },
                    }
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer"
              >
                <ArrowRightLeft size={14} />
                {itemType === 'FINISHED_FOOD' ? 'Transfer Leftover Food' : 'New Stock Transfer'}
              </button>
              <button
                type="button"
                onClick={fetchCurrentStock}
                disabled={loadingStock || !organizationId || !itemType}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C3C6D1] bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={loadingStock ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>
          }
        />

        <PageErrorAlert
          error={scopeError || error}
          onRetry={() => {
            if (scopeError) retryScope?.();
            else fetchCurrentStock();
          }}
        />

        {/* Filter Controls (no outer border container to avoid double borders) */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr gap-3 items-end">
            <div>
              <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                Item Type <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                options={STOCK_ITEM_TYPE_OPTIONS}
                value={itemType}
                onChange={(e) => handleItemTypeChange(e.target.value)}
                placeholder="Select Item Type"
                isClearable={false}
              />
            </div>

            {isGroupUser && (
              <div>
                <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                  Company
                </label>
                <SearchableSelect
                  options={companyOptions}
                  value={companyId}
                  onChange={(e) => {
                    setCompanyId(e.target.value);
                    setOrganizationId('');
                    setSubOutletId('');
                    setSubLocationId('');
                    setSelectedCategoryIds([]);
                    resetPage();
                  }}
                  placeholder="Select Company"
                  isClearable={true}
                />
              </div>
            )}

            {!isOutletUser && (
              <CompanyScopeFilter className="w-full" />
            )}

            {!isOutletUser && (
              <div>
                <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                  Unit <span className="text-rose-500">*</span>
                </label>
                <SearchableSelect
                  options={outletOptions}
                  value={organizationId}
                  onChange={(e) => {
                    const nextOrg = e.target.value;
                    setOrganizationId(nextOrg);
                    setSubOutletId('');
                    setSubLocationId('');
                    if (!nextOrg) {
                      setSelectedCategoryIds([]);
                    }
                    resetPage();
                  }}
                  placeholder="Select Unit"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                Sub-Unit
              </label>
              <SearchableSelect
                options={subOutletOptions}
                value={subOutletId}
                onChange={(e) => {
                  setSubOutletId(e.target.value);
                  setSubLocationId('');
                  resetPage();
                }}
                disabled={!organizationId}
                placeholder={!organizationId ? 'Select Unit first' : 'All Sub-Units'}
                isClearable={true}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                Sub-Location
              </label>
              <SearchableSelect
                options={subLocationOptions}
                value={subLocationId}
                onChange={(e) => {
                  const nextLocId = e.target.value;
                  setSubLocationId(nextLocId);
                  if (nextLocId && !subOutletId) {
                    const matchedLoc = subLocationMap.get(String(nextLocId));
                    if (matchedLoc?.subOutletId) {
                      setSubOutletId(String(matchedLoc.subOutletId));
                    }
                  }
                  resetPage();
                }}
                disabled={!organizationId || subLocationOptions.length === 0}
                placeholder={
                  !organizationId
                    ? 'Select Unit first'
                    : subLocationOptions.length === 0
                      ? 'No sub-locations'
                      : 'All Sub-Locations'
                }
                isClearable={true}
              />
            </div>
          </div>

          {showCategoryAndItemFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                  Category
                </label>
                <MultiSelectFilter
                  options={categoryOptions}
                  selected={selectedCategoryIds}
                  onChange={(newIds) => {
                    setSelectedCategoryIds(newIds);
                    resetPage();
                  }}
                  disabled={!hasLocationSelected}
                  loading={loadingCategories}
                  placeholder={
                    !hasLocationSelected
                      ? 'Select Unit, Sub-Unit or Sub-Location first'
                      : 'All Categories'
                  }
                  loadingPlaceholder="Loading categories..."
                  allLabel="All"
                  allSelectedLabel={`All Categories (${categoryOptions.length})`}
                  emptyText="No categories found."
                  fallbackLabelPrefix="Category"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                  {isFinishedFood ? 'Finished Food Item' : 'Raw Material'}
                </label>
                <MultiSelectFilter
                  options={rawMaterialOptions}
                  selected={selectedRawMaterialIds}
                  onChange={(newIds) => {
                    setSelectedRawMaterialIds(newIds);
                    resetPage();
                  }}
                  loading={loadingRawMaterials}
                  hasMore={hasMoreRawMaterials}
                  loadingMore={loadingMoreRawMaterials}
                  onLoadMore={handleLoadMoreRawMaterials}
                  onSearch={handleRawMaterialSearch}
                  placeholder={isFinishedFood ? 'All Finished Foods' : 'All Raw Materials'}
                  loadingPlaceholder={isFinishedFood ? 'Loading finished foods...' : 'Loading raw materials...'}
                  allLabel="All"
                  allSelectedLabel={`All ${isFinishedFood ? 'Finished Foods' : 'Materials'} (${rawMaterialOptions.length})`}
                  emptyText={isFinishedFood ? 'No finished food items found.' : 'No raw materials found.'}
                  fallbackLabelPrefix="Item"
                  resolveFallbackName={(id) => {
                    const activeMode = isFinishedFood ? 'FINISHED_FOOD' : 'RAW_MATERIAL';
                    const cached = rawMaterialCacheRef.current.get(`${activeMode}:${id}`);
                    return cached?.nameEnglish || cached?.name || '';
                  }}
                />
              </div>
            </div>
          )}

          {/* Search Bar (100% width) */}
          <div className="w-full">
            <SearchBar
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onClear={() => setSearchInput('')}
              placeholder={
                isRawMaterial
                  ? 'Search raw material name...'
                  : itemType === 'FINISHED_FOOD'
                    ? `Search ${formatItemTypeLabel(itemType).toLowerCase()} name...`
                    : 'Search item name...'
              }
            />
          </div>
        </div>

        {/* Listing Table (single border matching PurchaseRequisitionList) */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {!organizationId || !itemType ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2 text-gray-400">
              <Package size={36} className="text-gray-300 stroke-1" />
              <p className="text-sm font-semibold text-gray-700">
                {!organizationId && !itemType
                  ? 'Select a Unit and Item Type to view Current Stock'
                  : !organizationId
                    ? 'Select a Unit to view Current Stock'
                    : 'Select an Item Type (Raw Material or Finished Food) to load stock'}
              </p>
            </div>
          ) : loadingStock || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              {isAllItemTypes
                ? 'Loading stock…'
                : `Loading ${formatItemTypeLabel(itemType).toLowerCase()} stock…`}
            </div>
          ) : displayRows.length === 0 ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2 text-gray-400">
              <Package size={36} className="text-gray-300 stroke-1" />
              <p className="text-sm font-semibold text-gray-700">
                {isAllItemTypes
                  ? 'No stock found'
                  : `No ${formatItemTypeLabel(itemType).toLowerCase()} stock found`}
              </p>
              <p className="text-xs text-gray-400">
                Try adjusting your Unit, Sub-Unit, Sub-Location, Category, or search filters.
              </p>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={effectiveRecordCount}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'auto',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="border-0 shadow-none rounded-2xl">
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl">
                  <DataGridPagination sizes={[10, 20, 50, 100]} />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
      </div>

      {/* Brand-Wise Stock Breakdown Modal */}
      <Dialog
        open={Boolean(selectedStockRow)}
        onOpenChange={(open) => {
          if (!open) setSelectedStockRow(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl p-0 overflow-hidden bg-white rounded-2xl">
          {selectedStockRow && (() => {
            const r = selectedStockRow;
            const breakdownRows =
              Array.isArray(r.brandWiseStock) && r.brandWiseStock.length > 0
                ? r.brandWiseStock
                : [
                    {
                      brandId: r.brandId ?? null,
                      brandName: r.brandName || 'Without Brand',
                      currentStock: Number(r.currentStock || 0),
                      reservedQuantity: 0,
                      unitRate: Number(r.unitRate || 0),
                      lastPurchaseRate: Number(r.unitRate || 0),
                      totalValue: Number(r.totalValue || 0),
                      uomSymbol: r.uomSymbol,
                    },
                  ];
            const totalQty = breakdownRows.reduce(
              (sum, b) => sum + Number(b.currentStock || 0),
              0
            );
            const totalReserved = breakdownRows.reduce(
              (sum, b) => sum + Number(b.reservedQuantity || 0),
              0
            );
            const totalVal = breakdownRows.reduce(
              (sum, b) => sum + Number(b.totalValue || 0),
              0
            );
            const locationParts = [
              r.organizationName,
              r.subOutletName,
              r.subLocationName,
            ].filter(Boolean);

            return (
              <>
                <DialogHeader className="px-6 pt-5 pb-4 border-b border-gray-100">
                  <div className="flex items-center gap-2 flex-wrap pr-6">
                    <DialogTitle className="text-base font-bold text-gray-900">
                      {r.itemName}
                    </DialogTitle>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                        r.itemType === 'FINISHED_FOOD'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-blue-50 text-[#084E92]'
                      }`}
                    >
                      {formatItemTypeLabel(r.itemType)}
                    </span>
                  </div>
                  <DialogDescription className="text-xs text-gray-500 mt-1">
                    {[
                      r.categoryName ? `Category: ${r.categoryName}` : '',
                      locationParts.length > 0 ? locationParts.join(' • ') : '',
                    ]
                      .filter(Boolean)
                      .join('  |  ')}
                  </DialogDescription>
                </DialogHeader>

                <div className="px-6 py-4 space-y-4 max-h-[65vh] overflow-y-auto">
                  {/* Brand-Wise Breakdown Table */}
                  <div>
                    <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                      Brand-Wise Stock Breakdown
                    </h4>
                    <div className="rounded-xl border border-gray-200 overflow-hidden">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase">
                            <th className="py-2.5 px-3 text-left">Brand</th>
                            <th className="py-2.5 px-3 text-right">Available</th>
                            <th className="py-2.5 px-3 text-right">Reserved</th>
                            <th className="py-2.5 px-3 text-right">Avg Rate</th>
                            <th className="py-2.5 px-3 text-right">Last Rate</th>
                            <th className="py-2.5 px-3 text-right">Stock Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 bg-white">
                          {breakdownRows.map((b, idx) => {
                            const label = b.brandName || 'Without Brand';
                            const isUnbranded =
                              !b.brandId || label.toLowerCase() === 'without brand';
                            const uom = b.uomSymbol || r.uomSymbol;
                            const qtyVal = Number(b.currentStock || 0);
                            return (
                              <tr
                                key={`${b.brandId ?? 'nobrand'}-${idx}`}
                                className="hover:bg-gray-50/60"
                              >
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                      isUnbranded
                                        ? 'bg-gray-100 text-gray-700'
                                        : 'bg-blue-50 text-[#084E92]'
                                    }`}
                                  >
                                    {label}
                                  </span>
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right font-bold whitespace-nowrap ${
                                    qtyVal <= 0 ? 'text-rose-600' : 'text-emerald-700'
                                  }`}
                                >
                                  {qtyVal.toFixed(3)} {uom}
                                </td>
                                <td className="py-2.5 px-3 text-right text-gray-600 whitespace-nowrap">
                                  {Number(b.reservedQuantity || 0).toFixed(3)} {uom}
                                </td>
                                <td className="py-2.5 px-3 text-right text-gray-700 whitespace-nowrap">
                                  ₹{Number(b.unitRate || 0).toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-gray-700 whitespace-nowrap">
                                  ₹{Number(b.lastPurchaseRate || 0).toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold text-gray-900 whitespace-nowrap">
                                  ₹{Number(b.totalValue || 0).toFixed(2)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        {breakdownRows.length > 1 && (
                          <tfoot>
                            <tr className="bg-gray-50 border-t border-gray-200 font-bold text-gray-900">
                              <td className="py-2.5 px-3 text-left uppercase text-[11px]">
                                Total ({breakdownRows.length} entries)
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {totalQty.toFixed(3)} {r.uomSymbol}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                {totalReserved.toFixed(3)} {r.uomSymbol}
                              </td>
                              <td className="py-2.5 px-3 text-right text-gray-500">—</td>
                              <td className="py-2.5 px-3 text-right text-gray-500">—</td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                ₹{totalVal.toFixed(2)}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  </div>

                  {/* Batch Details (if present) */}
                  {Array.isArray(r.batches) && r.batches.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
                        Batch Details
                      </h4>
                      <div className="rounded-xl border border-gray-200 overflow-hidden">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-bold text-gray-600 uppercase">
                              <th className="py-2 px-3 text-left">Batch No</th>
                              <th className="py-2 px-3 text-left">Expiry Date</th>
                              <th className="py-2 px-3 text-right">Quantity</th>
                              <th className="py-2 px-3 text-right">Rate</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 bg-white">
                            {r.batches.map((bt, idx) => (
                              <tr key={`${bt.sourceStockBatchId || bt.batchNumber || idx}`}>
                                <td className="py-2 px-3 font-medium text-gray-800">
                                  {bt.batchNumber || '—'}
                                </td>
                                <td className="py-2 px-3 text-gray-600">
                                  {bt.expiryDate || '—'}
                                </td>
                                <td className="py-2 px-3 text-right font-semibold text-gray-800">
                                  {Number(bt.quantity || 0).toFixed(3)} {r.uomSymbol}
                                </td>
                                <td className="py-2 px-3 text-right text-gray-700">
                                  ₹{Number(bt.unitRate || 0).toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                <DialogFooter className="px-6 py-3.5 bg-gray-50/70 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => setSelectedStockRow(null)}
                    className="px-4 py-2 rounded-xl border border-[#C3C6D1] bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer"
                  >
                    Close
                  </button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </Container>
  );
};

export default StoreKitchenStock;
