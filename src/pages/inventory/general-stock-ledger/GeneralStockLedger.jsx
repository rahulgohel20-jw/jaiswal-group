import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Package, Eye, FileSpreadsheet, CalendarRange, Loader2 } from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import {
  extractRawMaterialPage,
  mergePaginatedItems,
  RAW_MATERIAL_PAGE_SIZE,
  RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import SearchableSelect from '@/utils/SearchableSelect';
import { BrandFilterSelect, toBrandFilterParam } from '@/components/common/BrandDropdown';
import { Card, CardTable, CardFooter } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { notify } from '@/utils/toast';
import { useOrgScope } from '@/hooks/useOrgScope';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { getOrgIdFromToken } from '@/utils/auth';
import {
  getLedgerList,
  getLedgerListFiltered,
  getAllRawMaterialCategory,
  getAllRawMaterialItems,
} from '@/services/apiServices';
import {
  ITEM_TYPE_FINISHED_FOOD,
  ITEM_TYPE_RAW_MATERIAL,
  fetchFinishedFoodItemsPage,
  fetchMenuCategoryList,
} from '@/utils/finishedFoodCatalog';
import { OrgTypes } from '@/constants/orgTypes';
import { formatToDDMMYYYY } from '@/utils/dateUtils';

const formatDateShort = (val) => {
  if (!val) return '—';
  const ymdMatch = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${d.padStart(2, '0')} ${monthName} ${y}`;
  }
  const slashMatch = String(val).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const [, d, m, y] = slashMatch;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${d.padStart(2, '0')} ${monthName} ${y}`;
  }
  return val;
};

const ITEM_TYPE_OPTIONS = [
  { value: ITEM_TYPE_RAW_MATERIAL, label: 'Raw Material' },
  { value: ITEM_TYPE_FINISHED_FOOD, label: 'Finished Food' },
];

const REFERENCE_TYPE_OPTIONS = [
  { value: '', label: 'All Reference Types' },
  { value: 'GRN', label: 'GRN' },
  { value: 'STOCK_TRANSFER', label: 'Stock Transfer' },
  { value: 'OPB', label: 'Opening Balance (OPB)' },
  { value: 'MANUAL_ADJUSTMENT', label: 'Manual Adjustment' },
];

const TRANSACTION_TYPE_OPTIONS = [
  { value: '', label: 'All Transaction Types' },
  { value: 'OPB', label: 'Opening Balance (OPB)' },
  { value: 'GRN_INWARD', label: 'GRN Inward' },
  { value: 'TRANSFER_IN', label: 'Transfer In' },
  { value: 'TRANSFER_OUT', label: 'Transfer Out' },
  { value: 'CONSUMPTION', label: 'Consumption' },
  { value: 'WASTAGE', label: 'Wastage' },
  { value: 'STOCK_ADJUSTMENT', label: 'Stock Adjustment' },
  { value: 'RETURN_TO_VENDOR', label: 'Return to Vendor' },
];

const normalizeCompany = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || item.organizationName || `Company #${item.id}`,
  code: item.companyCode || item.shortCode || '',
  status: item.isActive !== false ? 'active' : 'inactive',
});

const normalizeOutlet = (item) => ({
  id: item.id,
  name: item.companyNameEnglish || item.name || item.organizationName || `Outlet #${item.id}`,
  code: item.companyCode || item.shortCode || '',
  organizationId: item.parentId || item.organizationId,
  status: item.isActive !== false ? 'active' : 'inactive',
});

const normalizeSubOutlet = (item) => ({
  id: item.id,
  name: item.subOutletName || item.name || `Sub-Outlet #${item.id}`,
  code: item.companyCode || '',
  organizationId: item.organizationId,
  status: item.isActive !== false ? 'active' : 'inactive',
});

const normalizeSubLocation = (item) => ({
  id: item.id,
  name:
    item.locationName ||
    item.subLocationName ||
    item.name ||
    item.sub_location_name ||
    item.location_name ||
    (item.id ? `Sub-Location #${item.id}` : ''),
  code: item.locationCode || item.shortCode || item.code || '',
  organizationId: item.organizationId,
  subOutletId: item.subOutletId,
  status: item.isActive !== false ? 'active' : 'inactive',
});

const GeneralStockLedger = () => {
  const navigate = useNavigate();

  // Organization Scope from logged in user token & role
  const {
    loading: scopeLoading,
    isOutletUser,
    isCompanyUser,
    isGroupUser,
    units: scopedOutlets,
    effectiveOutletId,
    selfOrg,
    companies: scopeCompanies,
    getSubOutlets,
    getSubLocations,
  } = useOrgScope();

  // Dropdown lists
  const [companies, setCompanies] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [subOutlets, setSubOutlets] = useState([]);
  const [subLocations, setSubLocations] = useState([]);
  const [rawCategories, setRawCategories] = useState([]);
  const [menuCategories, setMenuCategories] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [rawMaterialPage, setRawMaterialPage] = useState(1);
  const [hasMoreRawMaterials, setHasMoreRawMaterials] = useState(false);
  const [loadingMoreRawMaterials, setLoadingMoreRawMaterials] = useState(false);
  const [rawMaterialSearch, setRawMaterialSearch] = useState('');
  const loadingMoreRawMaterialsRef = useRef(false);
  const rawMaterialsCategoryKeyRef = useRef('');
  const rawMaterialSearchRef = useRef('');
  const rawMaterialSearchTimerRef = useRef(null);
  const rawMaterialCacheRef = useRef(new Map());

  // Selected filters
  const [company, setCompany] = useState('');
  const [outlet, setOutlet] = useState('');
  const [subOutlet, setSubOutlet] = useState('');
  const [subLocation, setSubLocation] = useState('');
  const [itemType, setItemType] = useState(ITEM_TYPE_RAW_MATERIAL);
  const isFinishedFood = itemType === ITEM_TYPE_FINISHED_FOOD;
  const categories = isFinishedFood ? menuCategories : rawCategories;
  const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
  const [selectedRawMaterialIds, setSelectedRawMaterialIds] = useState([]);
  const [appliedDateRange, setAppliedDateRange] = useState({ from: '', to: '' });
  const [tempDateRange, setTempDateRange] = useState({ from: '', to: '' });
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const [referenceType, setReferenceType] = useState('');
  const [transactionType, setTransactionType] = useState('');
  const [brandFilter, setBrandFilter] = useState('');

  // Loading states
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [loadingOutlets, setLoadingOutlets] = useState(false);
  const [loadingSubOutlets, setLoadingSubOutlets] = useState(false);
  const [loadingSubLocations, setLoadingSubLocations] = useState(false);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [loadingRawMaterials, setLoadingRawMaterials] = useState(false);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const ledgerRequestSeqRef = useRef(0);
  const lastMultiQueryRef = useRef('');

  // Search input
  const [searchInput, setSearchInput] = useState('');

  // Data & Total count
  const [ledgerData, setLedgerData] = useState([]);
  const [currentStockData, setCurrentStockData] = useState(null);
  const [totalRecords, setTotalRecords] = useState(0);
  const [committedFilters, setCommittedFilters] = useState(null);
  const [ledgerRequestTrigger, setLedgerRequestTrigger] = useState(0);

  // Pagination & Sorting
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 10,
  });
  const [sorting, setSorting] = useState([]);

  // Initialize and load companies / outlets based on user scope
  useEffect(() => {
    if (scopeLoading) return;

    if (isGroupUser) {
      setCompanies((scopeCompanies || []).map(normalizeCompany));
      setLoadingCompanies(false);
    } else if (isCompanyUser) {
      // Company user: company is fixed to user's company (Company dropdown hidden)
      const userCompanyId = selfOrg?.id || getOrgIdFromToken();
      if (userCompanyId) {
        setCompany(String(userCompanyId));
        if (selfOrg) {
          setCompanies([normalizeCompany(selfOrg)]);
        }
      }
      const mappedOutlets = scopedOutlets.map(normalizeOutlet);
      setOutlets(mappedOutlets);
      if (mappedOutlets.length === 1) {
        setOutlet(String(mappedOutlets[0].id));
      }
    } else if (isOutletUser) {
      // Outlet user: company and outlet are fixed (Company & Outlet dropdowns hidden)
      if (selfOrg?.parentId || selfOrg?.parentOrganizationId) {
        setCompany(String(selfOrg.parentId || selfOrg.parentOrganizationId));
      }
      const targetOutletId = effectiveOutletId || selfOrg?.id || getOrgIdFromToken();
      if (targetOutletId) {
        setOutlet(String(targetOutletId));
      }
      setOutlets(scopedOutlets.map(normalizeOutlet));
    }
  }, [scopeLoading, isGroupUser, isCompanyUser, isOutletUser, selfOrg, scopedOutlets, effectiveOutletId, scopeCompanies]);

  // Handle Company change (Group user only)
  const handleCompanyChange = (newCompanyId) => {
    setCompany(newCompanyId);
    setOutlet('');
    setSubOutlet('');
    setSubLocation('');

    if (!newCompanyId) {
      setOutlets([]);
      return;
    }

    const filtered = (scopedOutlets || []).filter(
      (o) => Number(o.subCompanyId || o.parentId) === Number(newCompanyId)
    );
    const mapped = filtered.map(normalizeOutlet);
    setOutlets(mapped);
    if (mapped.length === 1) {
      setOutlet(String(mapped[0].id));
    }
    setLoadingOutlets(false);
  };

  // Fetch Sub-Outlets when Outlet changes
  useEffect(() => {
    if (!outlet) {
      setSubOutlets([]);
      setSubOutlet('');
      setSubLocations([]);
      setSubLocation('');
      return;
    }

    const list = getSubOutlets(outlet);
    setSubOutlets((Array.isArray(list) ? list : []).map(normalizeSubOutlet));
    setLoadingSubOutlets(false);
  }, [outlet, getSubOutlets]);

  // Fetch Sub-Locations on selecting Sub-Outlet
  useEffect(() => {
    if (!subOutlet) {
      setSubLocations([]);
      setSubLocation('');
      return;
    }

    const list = getSubLocations(subOutlet);
    setSubLocations((Array.isArray(list) ? list : []).map(normalizeSubLocation));
    setLoadingSubLocations(false);
  }, [subOutlet, getSubLocations]);

  // Fetch Raw Material & Menu Categories on mount
  const fetchCategories = useCallback(async () => {
    setLoadingCategories(true);
    try {
      const [rmRes, ffCats] = await Promise.all([
        getAllRawMaterialCategory(0),
        fetchMenuCategoryList().catch(() => []),
      ]);
      const raw =
        rmRes?.data?.data?.['Raw Material Category Details'] ||
        rmRes?.data?.data ||
        [];
      const list = Array.isArray(raw) ? raw.filter((c) => c.isActive !== false) : [];
      setRawCategories(list);
      setMenuCategories(ffCats);
    } catch (error) {
      console.error('Failed to load categories:', error);
      setRawCategories([]);
      setMenuCategories([]);
    } finally {
      setLoadingCategories(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // Fetch Items (Raw Material or Finished Food) when categories are selected, paginated on scroll
  useEffect(() => {
    let cancelled = false;

    if (selectedCategoryIds.length === 0) {
      rawMaterialsCategoryKeyRef.current = '';
      loadingMoreRawMaterialsRef.current = false;
      setRawMaterials([]);
      setRawMaterialPage(1);
      setHasMoreRawMaterials(false);
      setLoadingRawMaterials(false);
      setLoadingMoreRawMaterials(false);
      setSelectedRawMaterialIds([]);
      return;
    }

    const categoryKey = selectedCategoryIds.map(String).join(',');
    const searchTerm = rawMaterialSearch.trim();
    const requestKey = `${itemType}::${categoryKey}::${searchTerm}`;
    rawMaterialsCategoryKeyRef.current = requestKey;
    loadingMoreRawMaterialsRef.current = false;
    setRawMaterialPage(1);
    setHasMoreRawMaterials(false);
    setLoadingMoreRawMaterials(false);

    const fetchFilterItems = async () => {
      setLoadingRawMaterials(true);
      try {
        let list = [];
        let hasMore = false;

        if (itemType === ITEM_TYPE_FINISHED_FOOD) {
          const extracted = await fetchFinishedFoodItemsPage({
            categoryIds: selectedCategoryIds,
            totalMenuCategories: menuCategories.length,
            searchTerm,
            page: 1,
            pageSize: RAW_MATERIAL_PAGE_SIZE,
          });
          list = extracted.items;
          hasMore = extracted.hasMore;
        } else {
          const res = await getAllRawMaterialItems(
            selectedCategoryIds,
            0,
            '',
            searchTerm,
            1,
            RAW_MATERIAL_PAGE_SIZE
          );
          const extracted = extractRawMaterialPage(
            res,
            1,
            RAW_MATERIAL_PAGE_SIZE
          );
          list = extracted.items;
          hasMore = extracted.hasMore;
        }

        if (cancelled || rawMaterialsCategoryKeyRef.current !== requestKey) return;

        list.forEach((item) => {
          if (item?.id != null) {
            rawMaterialCacheRef.current.set(`${itemType}:${item.id}`, item);
          }
        });

        setRawMaterials(mergePaginatedItems([], list, 1));
        setRawMaterialPage(1);
        setHasMoreRawMaterials(hasMore);

        const selectedCatSet = new Set(selectedCategoryIds.map(String));
        setSelectedRawMaterialIds((prev) => {
          const next = prev.filter((id) => {
            const cached = rawMaterialCacheRef.current.get(`${itemType}:${id}`);
            const catId =
              cached?.rawMaterialCatId ??
              cached?.rawMaterialCat?.id ??
              cached?.categoryId;
            return catId == null || selectedCatSet.has(String(catId));
          });
          return next.length === prev.length ? prev : next;
        });
      } catch (error) {
        console.error('Failed to load filter items:', error);
        if (!cancelled) {
          setRawMaterials([]);
          setHasMoreRawMaterials(false);
        }
      } finally {
        if (!cancelled) setLoadingRawMaterials(false);
      }
    };

    fetchFilterItems();
    return () => {
      cancelled = true;
    };
  }, [itemType, selectedCategoryIds, rawMaterialSearch, menuCategories.length]);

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
      selectedCategoryIds.length === 0 ||
      !hasMoreRawMaterials ||
      loadingMoreRawMaterialsRef.current ||
      loadingRawMaterials
    ) {
      return;
    }

    const requestKey = rawMaterialsCategoryKeyRef.current;
    const activeSearch = rawMaterialSearchRef.current;
    const nextPage = rawMaterialPage + 1;
    loadingMoreRawMaterialsRef.current = true;
    setLoadingMoreRawMaterials(true);

    try {
      let list = [];
      let hasMore = false;

      if (itemType === ITEM_TYPE_FINISHED_FOOD) {
        const extracted = await fetchFinishedFoodItemsPage({
          categoryIds: selectedCategoryIds,
          totalMenuCategories: menuCategories.length,
          searchTerm: activeSearch,
          page: nextPage,
          pageSize: RAW_MATERIAL_PAGE_SIZE,
        });
        list = extracted.items;
        hasMore = extracted.hasMore;
      } else {
        const res = await getAllRawMaterialItems(
          selectedCategoryIds,
          0,
          '',
          activeSearch,
          nextPage,
          RAW_MATERIAL_PAGE_SIZE
        );
        const extracted = extractRawMaterialPage(
          res,
          nextPage,
          RAW_MATERIAL_PAGE_SIZE
        );
        list = extracted.items;
        hasMore = extracted.hasMore;
      }

      if (rawMaterialsCategoryKeyRef.current !== requestKey) return;

      list.forEach((item) => {
        if (item?.id != null) {
          rawMaterialCacheRef.current.set(`${itemType}:${item.id}`, item);
        }
      });

      setRawMaterials((prev) => mergePaginatedItems(prev, list, nextPage));
      setRawMaterialPage(nextPage);
      setHasMoreRawMaterials(hasMore);
    } catch (error) {
      console.error('Failed to load more filter items:', error);
    } finally {
      loadingMoreRawMaterialsRef.current = false;
      setLoadingMoreRawMaterials(false);
    }
  }, [itemType, selectedCategoryIds, hasMoreRawMaterials, loadingRawMaterials, rawMaterialPage, menuCategories.length]);

  const handleItemTypeChange = (nextType) => {
    const resolved = nextType || ITEM_TYPE_RAW_MATERIAL;
    if (resolved === itemType) return;
    if (rawMaterialSearchTimerRef.current) {
      clearTimeout(rawMaterialSearchTimerRef.current);
    }
    rawMaterialSearchRef.current = '';
    lastMultiQueryRef.current = '';
    setItemType(resolved);
    setSelectedCategoryIds([]);
    setSelectedRawMaterialIds([]);
    setRawMaterials([]);
    setRawMaterialPage(1);
    setHasMoreRawMaterials(false);
    setRawMaterialSearch('');
    setBrandFilter('');
    setCommittedFilters(null);
    setLedgerData([]);
    setCurrentStockData(null);
    setTotalRecords(0);
  };

  // Brand options depend on the selected raw material, so reset the brand filter when it changes.
  const selectedRawMaterialKey = selectedRawMaterialIds.join(',');
  useEffect(() => {
    setBrandFilter('');
  }, [selectedRawMaterialKey]);

  // Clear committed ledger results when required filters are cleared
  useEffect(() => {
    if (!outlet || (selectedRawMaterialIds.length === 0 && selectedCategoryIds.length === 0)) {
      lastMultiQueryRef.current = '';
      setCommittedFilters(null);
      setLedgerData([]);
      setCurrentStockData(null);
      setTotalRecords(0);
    }
  }, [outlet, selectedRawMaterialIds.length, selectedCategoryIds.length]);

  // Trigger ledger fetch only when "Show Ledgers" is clicked (or paging within committed results)
  const fetchStockLedger = useCallback(async () => {
    if (!committedFilters || ledgerRequestTrigger === 0) {
      lastMultiQueryRef.current = '';
      setLedgerData([]);
      setCurrentStockData(null);
      setTotalRecords(0);
      return;
    }

    const {
      outlet: activeOutlet,
      subOutlet: activeSubOutlet,
      subLocation: activeSubLocation,
      categoryIds: activeCategoryIds,
      rawMaterialIds: activeRawMaterialIds,
      itemType: activeItemType,
      referenceType: activeReferenceType,
      transactionType: activeTransactionType,
      brandFilter: activeBrandFilter,
      fromDate: activeFromDate,
      toDate: activeToDate,
      search: activeSearch,
    } = committedFilters;

    const hasDateFilter = Boolean(activeFromDate && activeToDate);
    const buildRequestFilters = (itemIdOrIds, pageNo, pageSize) => {
      const base = {
        organizationId: Number(activeOutlet),
        itemType: activeItemType,
        pageNo,
        pageSize,
      };
      if (Array.isArray(itemIdOrIds)) {
        const normalizedIds = itemIdOrIds
          .map(Number)
          .filter((id) => !Number.isNaN(id) && id > 0);
        if (normalizedIds.length > 0) {
          base.itemId = hasDateFilter ? normalizedIds[0] : normalizedIds;
        }
      } else if (itemIdOrIds !== null && itemIdOrIds !== undefined && itemIdOrIds !== '') {
        base.itemId = Number(itemIdOrIds);
      }
      if (activeCategoryIds.length > 0) {
        base.categoryIds = hasDateFilter
          ? activeCategoryIds.map(Number)
          : activeCategoryIds.join(',');
      }
      if (hasDateFilter) {
        base.fromDate = formatToDDMMYYYY(activeFromDate);
        base.toDate = formatToDDMMYYYY(activeToDate);
      }
      if (activeSubOutlet) base.subOutletId = Number(activeSubOutlet);
      if (activeSubLocation) base.subLocationId = Number(activeSubLocation);
      if (activeReferenceType) base.referenceType = activeReferenceType;
      if (activeTransactionType) base.transactionType = activeTransactionType;
      if (activeItemType !== ITEM_TYPE_FINISHED_FOOD) {
        const brandParam = toBrandFilterParam(activeBrandFilter);
        if (brandParam !== undefined) base.brandId = brandParam;
      }
      if (activeSearch) base.search = activeSearch;
      return base;
    };

    if (!hasDateFilter || activeRawMaterialIds.length <= 1) {
      lastMultiQueryRef.current = '';
      const reqSeq = ++ledgerRequestSeqRef.current;
      setLoadingLedger(true);
      try {
        const filters = buildRequestFilters(
          activeRawMaterialIds.length > 0 ? activeRawMaterialIds : null,
          pagination.pageIndex + 1,
          pagination.pageSize
        );
        const res = hasDateFilter
          ? await getLedgerListFiltered(filters)
          : await getLedgerList(filters);

        if (reqSeq !== ledgerRequestSeqRef.current) return;

        const resData = res?.data?.data ?? res?.data?.content ?? res?.data?.list ?? [];
        const list = Array.isArray(resData) ? resData : [];
        const currentStock =
          activeRawMaterialIds.length === 1
            ? Array.isArray(res?.data?.currentStock)
              ? res?.data?.currentStock[0]
              : res?.data?.currentStock || null
            : null;

        setLedgerData(list);
        setCurrentStockData(currentStock);
        setTotalRecords(
          Number(
            res?.data?.totalElements ??
              res?.data?.totalRecords ??
              res?.data?.total ??
              list.length
          )
        );
      } catch (error) {
        if (reqSeq !== ledgerRequestSeqRef.current) return;
        console.error('Failed to load stock ledger:', error);
        notify.error(error, 'Failed to load stock ledger records');
        setLedgerData([]);
        setCurrentStockData(null);
        setTotalRecords(0);
      } finally {
        if (reqSeq === ledgerRequestSeqRef.current) setLoadingLedger(false);
      }
      return;
    }

    // Multiple raw materials selected: fetch per item in bounded batches & combine
    const multiKey = JSON.stringify([
      ledgerRequestTrigger,
      activeOutlet,
      activeSubOutlet,
      activeSubLocation,
      activeCategoryIds,
      activeRawMaterialIds,
      activeItemType,
      activeReferenceType,
      activeTransactionType,
      activeBrandFilter,
      activeFromDate,
      activeToDate,
      activeSearch,
    ]);
    if (lastMultiQueryRef.current === multiKey) {
      return;
    }

    const reqSeq = ++ledgerRequestSeqRef.current;
    setLoadingLedger(true);
    try {
      const BATCH_SIZE = 8;
      const mergedMap = new Map();
      const fallbackRows = [];

      for (let i = 0; i < activeRawMaterialIds.length; i += BATCH_SIZE) {
        if (reqSeq !== ledgerRequestSeqRef.current) return;
        const batch = activeRawMaterialIds.slice(i, i + BATCH_SIZE);
        const responses = await Promise.all(
          batch.map((matId) => {
            const filters = buildRequestFilters(matId, 1, 200);
            return (
              hasDateFilter ? getLedgerListFiltered(filters) : getLedgerList(filters)
            ).catch((err) => {
              console.error(`Failed to load ledger for material ${matId}:`, err);
              return null;
            });
          })
        );

        if (reqSeq !== ledgerRequestSeqRef.current) return;

        responses.forEach((res) => {
          if (!res) return;
          const resData = res?.data?.data ?? res?.data?.content ?? res?.data?.list ?? [];
          const list = Array.isArray(resData) ? resData : [];
          list.forEach((row) => {
            if (row?.id != null) {
              const key = String(row.id);
              if (!mergedMap.has(key)) mergedMap.set(key, row);
            } else {
              fallbackRows.push(row);
            }
          });
        });
      }

      const combined = [...Array.from(mergedMap.values()), ...fallbackRows].sort((a, b) => {
        const timeA = a?.transactionDate ? new Date(a.transactionDate).getTime() : 0;
        const timeB = b?.transactionDate ? new Date(b.transactionDate).getTime() : 0;
        if (!Number.isNaN(timeB) && !Number.isNaN(timeA) && timeB !== timeA) {
          return timeB - timeA;
        }
        return Number(b?.id || 0) - Number(a?.id || 0);
      });

      lastMultiQueryRef.current = multiKey;
      setLedgerData(combined);
      setCurrentStockData(null);
      setTotalRecords(combined.length);
    } catch (error) {
      if (reqSeq !== ledgerRequestSeqRef.current) return;
      console.error('Failed to load stock ledger:', error);
      notify.error(error, 'Failed to load stock ledger records');
      lastMultiQueryRef.current = '';
      setLedgerData([]);
      setCurrentStockData(null);
      setTotalRecords(0);
    } finally {
      if (reqSeq === ledgerRequestSeqRef.current) setLoadingLedger(false);
    }
  }, [
    committedFilters,
    ledgerRequestTrigger,
    pagination.pageIndex,
    pagination.pageSize,
  ]);

  useEffect(() => {
    fetchStockLedger();
  }, [fetchStockLedger]);

  const handleShowLedgers = () => {
    if (!outlet) {
      notify.warning('Please select Unit first');
      return;
    }
    if (selectedRawMaterialIds.length === 0 && selectedCategoryIds.length === 0) {
      notify.warning(
        isFinishedFood
          ? 'Please select a Menu Category or Menu Item'
          : 'Please select a Category or Raw Material'
      );
      return;
    }

    lastMultiQueryRef.current = '';
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
    setCommittedFilters({
      outlet,
      subOutlet,
      subLocation,
      categoryIds: [...selectedCategoryIds],
      rawMaterialIds: [...selectedRawMaterialIds],
      itemType,
      referenceType,
      transactionType,
      brandFilter,
      fromDate: appliedDateRange.from,
      toDate: appliedDateRange.to,
      search: searchInput.trim(),
    });
    setLedgerRequestTrigger((prev) => prev + 1);
  };

  // Handle viewing a ledger record details page
  const handleViewRecord = (record) => {
    if (!record?.id) return;
    navigate(`/inventory/general-stock-ledger/view/${record.id}`, {
      state: { ledgerRecord: record, id: record.id },
    });
  };

  // Dropdown options
  const companyOptions = useMemo(
    () =>
      companies
        .filter((c) => c.status === 'active')
        .map((c) => ({
          value: String(c.id),
          label: c.name,
        })),
    [companies]
  );

  const outletOptions = useMemo(
    () =>
      outlets
        .filter((o) => o.status === 'active')
        .map((o) => ({
          value: String(o.id),
          label: o.name,
        })),
    [outlets]
  );

  const subOutletOptions = useMemo(
    () =>
      subOutlets
        .filter((s) => s.status === 'active')
        .map((s) => ({
          value: String(s.id),
          label: s.name,
        })),
    [subOutlets]
  );

  const subLocationOptions = useMemo(
    () =>
      subLocations
        .filter((l) => l.status === 'active')
        .map((l) => ({
          value: String(l.id),
          label: l.name,
        })),
    [subLocations]
  );

  const categoryOptions = useMemo(
    () =>
      categories
        .map((c) => {
          const name = c.nameEnglish || c.categoryName || c.name || '';
          return {
            id: String(c.id),
            value: String(c.id),
            nameEnglish: name,
            label: name,
          };
        })
        .filter((opt) => Boolean(opt.label && opt.id)),
    [categories]
  );

  const rawMaterialOptions = useMemo(
    () =>
      rawMaterials
        .map((r) => {
          const name =
            r.nameEnglish ||
            r.name ||
            r.itemName ||
            r.rawMaterialName ||
            r.item_name ||
            r.raw_material_name ||
            (r.id ? `Item #${r.id}` : '');
          return {
            id: String(r.id),
            value: String(r.id),
            nameEnglish: name,
            label: name,
          };
        })
        .filter((opt) => Boolean(opt.label && opt.id)),
    [rawMaterials]
  );

  // Table Columns (Clean, compact font, fits without horizontal scrolling, sorting on Date, Item Name, and Expiry Date only)
  const columns = useMemo(
    () => [
      {
        id: 'transactionDate',
        accessorFn: (row) => row.transactionDate,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Date"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const raw = row.original.transactionDate || '—';
          const dateOnly = raw.includes(' ') ? raw.split(' ')[0] : raw;
          return (
            <span className="text-xs font-medium text-gray-900 whitespace-nowrap">
              {dateOnly}
            </span>
          );
        },
        enableSorting: true,
        size: 110,
      },
      {
        id: 'itemName',
        accessorFn: (row) => row.itemName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Item Name"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span
            className="text-xs font-bold text-gray-900 truncate block"
            title={row.original.itemName}
          >
            {row.original.itemName || '—'}
          </span>
        ),
        enableSorting: true,
        size: 140,
      },
      {
        id: 'brandName',
        accessorFn: (row) => row.brandName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Brand"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-700 truncate block" title={row.original.brandName || ''}>
            {row.original.brandName ||
              (row.original.brandId
                ? `Brand #${row.original.brandId}`
                : row.original.itemType === ITEM_TYPE_FINISHED_FOOD
                  ? '—'
                  : 'Without Brand')}
          </span>
        ),
        enableSorting: true,
        size: 110,
      },
      {
        id: 'expiryDate',
        accessorFn: (row) => row.expiryDate,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Expiry Date"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-600 whitespace-nowrap">
            {row.original.expiryDate || '—'}
          </span>
        ),
        enableSorting: true,
        size: 110,
      },
      {
        id: 'transactionType',
        accessorFn: (row) => row.transactionType,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Transaction Type"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-gray-900 whitespace-nowrap">
            {row.original.transactionType || '—'}
          </span>
        ),
        enableSorting: false,
        size: 140,
      },
      {
        id: 'quantity',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Quantity"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const inQty = Number(row.original.inQuantity || 0);
          const outQty = Number(row.original.outQuantity || 0);
          const unit = row.original.unitSymbol || '';

          if (inQty > 0) {
            return (
              <span className="text-xs font-bold text-emerald-600 font-mono whitespace-nowrap">
                +{inQty} {unit}
              </span>
            );
          }
          if (outQty > 0) {
            return (
              <span className="text-xs font-bold text-rose-600 font-mono whitespace-nowrap">
                -{outQty} {unit}
              </span>
            );
          }
          return <span className="text-gray-400 text-xs">—</span>;
        },
        enableSorting: false,
        size: 100,
      },
      {
        id: 'balanceAfter',
        accessorFn: (row) => row.balanceAfter,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Balance"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-bold text-[#084E92] font-mono whitespace-nowrap">
            {row.original.balanceAfter ?? 0} {row.original.unitSymbol || ''}
          </span>
        ),
        enableSorting: false,
        size: 100,
      },
      {
        id: 'pricing',
        accessorFn: (row) => row.unitRate,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Rate"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-700 font-mono whitespace-nowrap">
            ₹{Number(row.original.unitRate || 0).toFixed(2)}
            {row.original.unitSymbol ? `/${row.original.unitSymbol}` : ''}
          </span>
        ),
        enableSorting: false,
        size: 100,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Action"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => handleViewRecord(row.original)}
            className="text-gray-500 hover:text-green-600 cursor-pointer p-1 transition"
            title="View Ledger Details"
          >
            <Eye size={17} />
          </button>
        ),
        enableSorting: false,
        size: 50,
      },
    ],
    []
  );

  const displayedLedgerData = useMemo(() => {
    const usedClientPagination = Boolean(
      committedFilters?.fromDate &&
      committedFilters?.toDate &&
      committedFilters?.rawMaterialIds?.length > 1
    );
    if (!usedClientPagination) return ledgerData;
    const start = pagination.pageIndex * pagination.pageSize;
    return ledgerData.slice(start, start + pagination.pageSize);
  }, [ledgerData, committedFilters, pagination.pageIndex, pagination.pageSize]);

  // Server-side page count calculation
  const pageCount = useMemo(() => {
    return Math.max(1, Math.ceil((totalRecords || 0) / pagination.pageSize));
  }, [totalRecords, pagination.pageSize]);

  const table = useReactTable({
    data: displayedLedgerData,
    columns,
    pageCount,
    state: { pagination, sorting },
    manualPagination: true,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        {/* Page Header */}
        <PageHeader
          title="General Stock Ledger"
          description=""
          className="mb-1"
        />

        {/* Scope & Item Filter Card */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-2xs space-y-4">
          {/* Row 1: Organization / Location Scope */}
          <div
            className={`grid gap-4 items-end ${
              isGroupUser
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                : !isOutletUser
                ? 'grid-cols-1 sm:grid-cols-3'
                : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {/* 1. Company Selection (Hidden for Company & Outlet users, visible ONLY for Group user) */}
            {isGroupUser && (
              <div>
                <label className="text-xs font-medium text-gray-600 block">
                  Company <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  options={companyOptions}
                  value={company}
                  onChange={(e) => handleCompanyChange(e.target.value)}
                  disabled={loadingCompanies}
                  placeholder={
                    loadingCompanies
                      ? 'Loading companies...'
                      : 'Select Company'
                  }
                  isClearable={true}
                  className="mt-1.5 h-10! rounded-xl! border-[#C3C6D1]! text-xs!"
                />
              </div>
            )}

            {/* 2. Unit Selection (Compulsory, Hidden for Unit user, visible for Group & Company users) */}
            {!isOutletUser && (
              <CompanyScopeFilter className="w-full" />
            )}

            {!isOutletUser && (
              <div>
                <label className="text-xs font-medium text-gray-600 block">
                  Unit <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  options={outletOptions}
                  value={outlet}
                  onChange={(e) => {
                    setOutlet(e.target.value);
                    setSubOutlet('');
                    setSubLocation('');
                  }}
                  disabled={(isGroupUser && !company) || loadingOutlets}
                  placeholder={
                    loadingOutlets
                      ? 'Loading units...'
                      : isGroupUser && !company
                      ? 'Select Company first'
                      : 'Select Unit'
                  }
                  className="mt-1.5 h-10! rounded-xl! border-[#C3C6D1]! text-xs!"
                />
              </div>
            )}

            {/* 3. Sub-Unit Selection (Optional) */}
            <div>
              <label className="text-xs font-medium text-gray-600 block">
                Sub-Unit <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
              </label>
              <SearchableSelect
                options={subOutletOptions}
                value={subOutlet}
                onChange={(e) => {
                  setSubOutlet(e.target.value);
                  setSubLocation('');
                }}
                disabled={!outlet || loadingSubOutlets}
                placeholder={
                  !outlet
                    ? 'Select Unit first'
                    : loadingSubOutlets
                    ? 'Loading...'
                    : 'Select Sub-Unit'
                }
                className="mt-1.5 h-10! rounded-xl! border-[#C3C6D1]! text-xs!"
              />
            </div>

            {/* 4. Sub-Location Selection (Optional) */}
            <div>
              <label className="text-xs font-medium text-gray-600 block">
                Sub-Location <span className="text-[10px] text-gray-400 font-normal">(Optional)</span>
              </label>
              <SearchableSelect
                options={subLocationOptions}
                value={subLocation}
                onChange={(e) => {
                  setSubLocation(e.target.value);
                }}
                disabled={!subOutlet || loadingSubLocations}
                placeholder={
                  !subOutlet
                    ? 'Select Sub-Unit first'
                    : loadingSubLocations
                    ? 'Loading...'
                    : 'Select Sub-Location'
                }
                className="mt-1.5 h-10! rounded-xl! border-[#C3C6D1]! text-xs!"
              />
            </div>
          </div>

          {/* Row 2: Item Type, Category, Menu Item / Raw Material, Show Ledgers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1.35fr)_auto] gap-4 items-end">
            {/* 5. Item Type Selection */}
            <div>
              <label className="text-xs font-medium text-gray-600 block">
                Item Type <span className="text-red-500">*</span>
              </label>
              <Select
                value={itemType}
                onValueChange={handleItemTypeChange}
              >
                <SelectTrigger className="mt-1.5 h-10! w-full border-[#C3C6D1] rounded-xl bg-white px-3 text-xs font-medium text-gray-800 shadow-none">
                  <SelectValue placeholder="Select Item Type" />
                </SelectTrigger>
                <SelectContent>
                  {ITEM_TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* 6. Category Filter (Optional Multi-select) */}
            <div>
              <label className="text-xs font-medium text-gray-600 block">
                {isFinishedFood ? 'Menu Category' : 'Category'}
              </label>
              <MultiSelectFilter
                key={`cat-${itemType}`}
                className="mt-1.5"
                options={categoryOptions}
                selected={selectedCategoryIds}
                onChange={(newIds) => {
                  setSelectedCategoryIds(newIds);
                }}
                loading={loadingCategories}
                placeholder="All Categories"
                loadingPlaceholder="Loading categories..."
                allLabel="All"
                allSelectedLabel={`All Categories (${categoryOptions.length})`}
                emptyText="No categories found."
                fallbackLabelPrefix="Category"
              />
            </div>

            {/* 7. Raw Material / Menu Item Selection */}
            <div>
              <label className="text-xs font-medium text-gray-600 block">
                {isFinishedFood ? 'Menu Items' : 'Raw Material'} <span className="text-red-500">*</span>
              </label>
              <MultiSelectFilter
                key={`item-${itemType}`}
                className="mt-1.5"
                options={rawMaterialOptions}
                selected={selectedRawMaterialIds}
                onChange={(newIds) => {
                  setSelectedRawMaterialIds(newIds);
                }}
                disabled={selectedCategoryIds.length === 0}
                loading={loadingRawMaterials}
                hasMore={hasMoreRawMaterials}
                loadingMore={loadingMoreRawMaterials}
                onLoadMore={handleLoadMoreRawMaterials}
                onSearch={handleRawMaterialSearch}
                placeholder={
                  selectedCategoryIds.length === 0
                    ? 'Select Category first'
                    : isFinishedFood
                      ? 'Select Menu Items...'
                      : 'Select Raw Materials...'
                }
                loadingPlaceholder={isFinishedFood ? 'Loading menu items...' : 'Loading raw materials...'}
                allLabel="All"
                allSelectedLabel={
                  isFinishedFood
                    ? `All Menu Items (${rawMaterialOptions.length})`
                    : `All Materials (${rawMaterialOptions.length})`
                }
                emptyText={isFinishedFood ? 'No menu items found.' : 'No raw materials found.'}
                fallbackLabelPrefix="Item"
                resolveFallbackName={(id) => {
                  const cached = rawMaterialCacheRef.current.get(`${itemType}:${id}`);
                  return cached?.nameEnglish || cached?.name || '';
                }}
              />
            </div>

            <button
              type="button"
              onClick={handleShowLedgers}
              disabled={loadingLedger}
              className="h-10 w-full lg:w-auto flex items-center justify-center gap-2 bg-[#084E92] hover:bg-[#063d73] text-white px-5 text-xs font-semibold rounded-xl shadow-xs whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              {loadingLedger && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Show Ledgers
            </button>
          </div>
        </div>

        {/* Current Stock Summary Cards (When Raw Material and Outlet are loaded) */}
        {currentStockData && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full">
            <div className="bg-white border border-[#E2E8F0] rounded-2xl px-4 py-3 flex items-center justify-between shadow-2xs">
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-medium text-gray-500">Current Stock</span>
                <span className="text-sm sm:text-base font-bold text-gray-900 font-mono truncate mt-0.5">
                  {currentStockData.currentStock ?? 0} {currentStockData.unitSymbol || ''}
                </span>
              </div>
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Package className="w-4 h-4" />
              </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl px-4 py-3 flex items-center justify-between shadow-2xs">
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-medium text-gray-500">Avg Cost Rate</span>
                <span className="text-sm sm:text-base font-bold text-gray-900 font-mono truncate mt-0.5">
                  ₹{Number(currentStockData.avgCostRate || 0).toFixed(2)}
                  {currentStockData.unitSymbol ? `/${currentStockData.unitSymbol}` : ''}
                </span>
              </div>
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 font-bold text-xs">
                ₹
              </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl px-4 py-3 flex items-center justify-between shadow-2xs">
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-medium text-gray-500">Total Valuation</span>
                <span className="text-sm sm:text-base font-bold text-[#084E92] font-mono truncate mt-0.5">
                  ₹{Number(currentStockData.totalValuation || 0).toFixed(2)}
                </span>
              </div>
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 font-bold text-xs">
                ₹
              </div>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-2xl px-4 py-3 flex items-center justify-between shadow-2xs">
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-medium text-gray-500">Min Stock Alert</span>
                <span className="text-sm sm:text-base font-bold text-gray-700 font-mono truncate mt-0.5">
                  {currentStockData.minStockAlert ?? 0} {currentStockData.unitSymbol || ''}
                </span>
              </div>
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 font-bold text-xs">
                !
              </div>
            </div>
          </div>
        )}

        {/* DataGrid Table Card (with integrated Filter Toolbar) */}
        <div className="w-full border border-[#E2E8F0] rounded-2xl overflow-hidden bg-white shadow-2xs">
          {/* Table Filter Toolbar */}
          <div className="px-4 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap lg:flex-nowrap items-center gap-2.5">
            <div className="flex-1 min-w-[200px] w-full">
              <SearchBar
                isStandalone={false}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onClear={() => setSearchInput('')}
                placeholder="Search by transaction code, item, batch..."
                wrapperClassName="w-full"
                className="h-9! rounded-xl! border-[#C3C6D1]! text-xs!"
              />
            </div>

            <div className="w-full sm:w-44 shrink-0">
              <SearchableSelect
                options={REFERENCE_TYPE_OPTIONS}
                value={referenceType}
                onChange={(e) => {
                  setReferenceType(e.target.value);
                }}
                placeholder="All Reference Types"
                className="h-9! py-1! rounded-xl! border-[#C3C6D1]! text-xs!"
              />
            </div>

            <div className="w-full sm:w-44 shrink-0">
              <SearchableSelect
                options={TRANSACTION_TYPE_OPTIONS}
                value={transactionType}
                onChange={(e) => {
                  setTransactionType(e.target.value);
                }}
                placeholder="All Transaction Types"
                className="h-9! py-1! rounded-xl! border-[#C3C6D1]! text-xs!"
              />
            </div>

            {!isFinishedFood && (
              <div className="w-full sm:w-44 shrink-0">
                <BrandFilterSelect
                  rawMaterialIds={selectedRawMaterialIds}
                  outletId={outlet || undefined}
                  subOutletId={subOutlet || undefined}
                  value={brandFilter}
                  onChange={setBrandFilter}
                  className="h-9! py-1! rounded-xl! border-[#C3C6D1]! text-xs!"
                />
              </div>
            )}

            <Popover
              open={dateRangeOpen}
              onOpenChange={(open) => {
                if (open) {
                  setTempDateRange(appliedDateRange);
                }
                setDateRangeOpen(open);
              }}
            >
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="h-9 w-full sm:w-auto flex items-center justify-center gap-2 border border-[#C3C6D1] bg-white text-[#101828] px-3.5 text-xs rounded-xl font-medium hover:bg-gray-50 whitespace-nowrap cursor-pointer shrink-0 transition"
                >
                  <CalendarRange size={14} className="text-[#98A2B3]" />
                  {appliedDateRange.from && appliedDateRange.to
                    ? `${formatDateShort(appliedDateRange.from)} - ${formatDateShort(appliedDateRange.to)}`
                    : 'Date Range'}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-4 space-y-3 bg-white shadow-xl rounded-xl border border-gray-100">
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">
                    From <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={tempDateRange.from}
                    onChange={(e) => setTempDateRange((prev) => ({ ...prev, from: e.target.value }))}
                    max={tempDateRange.to || undefined}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">
                    To <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={tempDateRange.to}
                    onChange={(e) => setTempDateRange((prev) => ({ ...prev, to: e.target.value }))}
                    min={tempDateRange.from || undefined}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTempDateRange({ from: '', to: '' });
                      setAppliedDateRange({ from: '', to: '' });
                      setDateRangeOpen(false);
                    }}
                    className="text-xs text-gray-500 hover:text-gray-700 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!tempDateRange.from || !tempDateRange.to) {
                        notify.warning('Both From Date and To Date are compulsory.');
                        return;
                      }
                      if (tempDateRange.from > tempDateRange.to) {
                        notify.warning('From Date cannot be later than To Date.');
                        return;
                      }
                      setAppliedDateRange({ from: tempDateRange.from, to: tempDateRange.to });
                      setDateRangeOpen(false);
                    }}
                    className="bg-[#084E92] text-white text-xs font-medium px-3.5 py-1.5 rounded-lg hover:bg-[#063d73] cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {!outlet || (selectedRawMaterialIds.length === 0 && selectedCategoryIds.length === 0) ? (
            <div className="py-16 px-6 text-center flex flex-col items-center justify-center gap-3 text-gray-400">
              <div className="w-12 h-12 rounded-2xl bg-[#EFF4FF] text-[#084E92]/70 flex items-center justify-center">
                <Package size={24} className="stroke-[1.6]" />
              </div>
              <p className="text-sm font-semibold text-gray-700">
                {!outlet
                  ? isFinishedFood
                    ? 'Select a Unit and Menu Category or Menu Item to load the Stock Ledger'
                    : 'Select a Unit and Category or Raw Material to load the Stock Ledger'
                  : isFinishedFood
                    ? 'Select a Menu Category or Menu Item to load the Stock Ledger'
                    : 'Select a Category or Raw Material to load the Stock Ledger'}
              </p>
            </div>
          ) : !committedFilters ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2.5 text-gray-400">
              <Package size={38} className="text-gray-300 stroke-1" />
              <p className="text-sm font-semibold text-gray-700">
                Click &quot;Show Ledgers&quot; to load the Stock Ledger
              </p>
            </div>
          ) : loadingLedger ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2.5 text-gray-400">
              <div className="w-7 h-7 border-2 border-[#084E92] border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-semibold text-gray-700">
                Fetching stock ledger records...
              </p>
            </div>
          ) : ledgerData.length === 0 ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2.5 text-gray-400">
              <FileSpreadsheet size={38} className="text-gray-300 stroke-1" />
              <p className="text-sm font-semibold text-gray-700">
                No stock ledger records found
              </p>
              <p className="text-xs text-gray-400">
                Try adjusting your search query, reference type, or transaction type filters.
              </p>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalRecords || ledgerData.length}
              tableLayout={{ dense: true, width: 'fixed' }}
              className="rounded-2xl"
            >
              <Card className="rounded-2xl border-0 shadow-none">
                <CardTable className="overflow-x-hidden w-full">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#EFF4FF] border-t border-[#C3C6D1] rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
      </div>
    </Container>
  );
};

export default GeneralStockLedger;