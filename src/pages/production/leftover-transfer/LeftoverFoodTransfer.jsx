import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ArrowRightLeft,
  CheckCircle2,
  ChefHat,
  Loader2,
  Package,
  RefreshCw,
  Send,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import SearchableSelect from '@/utils/SearchableSelect';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { useOrgScope } from '@/hooks/useOrgScope';
import { useServerPagination } from '@/hooks/useServerPagination';
import { getOrgIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import { getAvailableLeftovers } from '@/services/apiServices';
import {
  extractCurrentStockResponse,
  normalizeCompanyOption,
  normalizeOutletOption,
  normalizeSubLocationOption,
  normalizeSubOutletOption,
} from '@/utils/currentStockUtils';
import LeftoverTransferModal from './LeftoverTransferModal';

const formatDisplayDate = (val) => {
  if (!val) return '—';
  const str = String(val).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return str;
};

export const LeftoverFoodTransfer = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state || {};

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

  // Source scope filters
  const [companyId, setCompanyId] = useState('');
  const [organizationId, setOrganizationId] = useState(
    routeState?.organizationId ? String(routeState.organizationId) : ''
  );
  const [subOutletId, setSubOutletId] = useState(
    routeState?.subOutletId ? String(routeState.subOutletId) : ''
  );
  const [subLocationId, setSubLocationId] = useState(
    routeState?.subLocationId ? String(routeState.subLocationId) : ''
  );

  // Search & server pagination
  const [searchInput, setSearchInput] = useState(routeState?.search || '');
  const [searchQuery, setSearchQuery] = useState(routeState?.search || '');
  const [sorting, setSorting] = useState([]);
  const {
    pagination,
    setPagination,
    totalElements,
    updateFromResponse,
    resetPage,
  } = useServerPagination({ defaultPageSize: 10 });

  // Stock list state
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const requestSeqRef = useRef(0);

  // Multi-select state: Map<rowKey, row>
  const [selectedMap, setSelectedMap] = useState(() => new Map());
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferModalItems, setTransferModalItems] = useState([]);
  const [lastCreatedTransfer, setLastCreatedTransfer] = useState(null);

  // Debounce search input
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

  const companyOptions = useMemo(
    () => (scopeCompanies || []).map(normalizeCompanyOption).map((c) => ({
      value: String(c.id),
      label: c.code ? `${c.name} (${c.code})` : c.name,
    })),
    [scopeCompanies]
  );

  const allOutlets = useMemo(() => (scopeUnits || []).map(normalizeOutletOption), [scopeUnits]);

  const sourceOutlets = useMemo(() => {
    if (isGroupUser && companyId) {
      return allOutlets.filter((o) => String(o.parentId) === String(companyId));
    }
    return allOutlets;
  }, [allOutlets, isGroupUser, companyId]);

  const sourceOutletOptions = useMemo(
    () =>
      sourceOutlets.map((u) => ({
        value: String(u.id),
        label: u.code ? `${u.name} (${u.code})` : u.name,
      })),
    [sourceOutlets]
  );

  const sourceSubOutlets = useMemo(() => {
    if (!organizationId) return [];
    const list = getSubOutlets(organizationId);
    const fallback = (scopeSubOutlets || []).filter(
      (s) => String(s.organizationId ?? s.outletId) === String(organizationId)
    );
    const raw = Array.isArray(list) && list.length > 0 ? list : fallback;
    return raw.map(normalizeSubOutletOption);
  }, [organizationId, getSubOutlets, scopeSubOutlets]);

  const sourceSubOutletOptions = useMemo(
    () =>
      sourceSubOutlets.map((s) => ({
        value: String(s.id),
        label: s.code ? `${s.name} (${s.code})` : s.name,
      })),
    [sourceSubOutlets]
  );

  const sourceSubOutletMap = useMemo(() => {
    const map = new Map();
    sourceSubOutlets.forEach((s) => {
      if (s?.id != null) map.set(String(s.id), s);
    });
    return map;
  }, [sourceSubOutlets]);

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
          const parentSub = norm.subOutletId ? sourceSubOutletMap.get(String(norm.subOutletId)) : null;
          merged.push({
            ...norm,
            subOutletName: norm.subOutletName || parentSub?.name || '',
          });
        }
      });
    };

    sourceSubOutlets.forEach((s) => {
      pushRaw(getSubLocations(s.id));
    });
    pushRaw(getStores(organizationId));
    pushRaw(getKitchens(organizationId));
    return merged;
  }, [organizationId, sourceSubOutlets, sourceSubOutletMap, getSubLocations, getStores, getKitchens]);

  const subLocationMap = useMemo(() => {
    const map = new Map();
    allUnitSubLocations.forEach((l) => {
      if (l?.id != null) map.set(String(l.id), l);
    });
    return map;
  }, [allUnitSubLocations]);

  const sourceSubLocationsList = useMemo(() => {
    if (!organizationId) return [];
    if (subOutletId) {
      return (getSubLocations(subOutletId) || []).map((item) => {
        const norm = normalizeSubLocationOption(item);
        const parentSub = norm.subOutletId ? sourceSubOutletMap.get(String(norm.subOutletId)) : null;
        return {
          ...norm,
          subOutletName: norm.subOutletName || parentSub?.name || '',
        };
      });
    }
    return allUnitSubLocations;
  }, [organizationId, subOutletId, getSubLocations, sourceSubOutletMap, allUnitSubLocations]);

  const sourceSubLocationOptions = useMemo(
    () =>
      sourceSubLocationsList.map((l) => ({
        value: String(l.id),
        label:
          !subOutletId && l.subOutletName
            ? `${l.name} — ${l.subOutletName} (${l.locationType})`
            : `${l.name} (${l.locationType})`,
      })),
    [sourceSubLocationsList, subOutletId]
  );

  // Auto-select Sub-Unit if the Unit has exactly 1 Sub-Unit
  useEffect(() => {
    if (!organizationId) {
      setSubOutletId('');
      setSubLocationId('');
      return;
    }
    if (sourceSubOutlets.length === 1 && !subOutletId) {
      setSubOutletId(String(sourceSubOutlets[0].id));
    }
  }, [organizationId, sourceSubOutlets, subOutletId]);

  // Clear selections when source scope changes
  const resetSelection = useCallback(() => {
    setSelectedMap(new Map());
  }, []);

  const fetchLeftoverStock = useCallback(async () => {
    if (!organizationId) {
      setRows([]);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const payload = {
        organizationId: Number(organizationId),
        page: pagination.pageIndex,
        size: pagination.pageSize,
      };
      if (subOutletId) payload.subOutletId = Number(subOutletId);
      if (subLocationId) payload.subLocationId = Number(subLocationId);
      if (searchQuery) payload.search = searchQuery;

      const res = await getAvailableLeftovers(payload);
      if (seq !== requestSeqRef.current) return;

      const { list } = extractCurrentStockResponse(res);
      updateFromResponse(res, list.length);

      const normalized = list
        .map((raw, idx) => {
          const kitchenMenuItemId = Number(
            raw?.kitchenMenuItemId ?? raw?.itemId ?? raw?.menuItemId ?? 0
          );
          const availableQty = Number(
            raw?.availableQty ?? raw?.availableQuantity ?? raw?.currentStock ?? 0
          );
          const unitId = Number(raw?.unitId ?? raw?.uomId ?? raw?.unit?.id ?? 0);
          const batchNumber = raw?.batchNumber ?? raw?.batchNo ?? '';
          const sourceMealTypeId = Number(
            raw?.sourceMealTypeId ?? raw?.originatingMealTypeId ?? raw?.mealTypeId ?? 0
          );
          const sourceProductionPlanId = Number(
            raw?.sourceProductionPlanId ?? raw?.productionPlanId ?? 0
          );
          const rowOrgId = Number(raw?.organizationId ?? organizationId ?? 0);
          const rowSubOutletId = Number(raw?.subOutletId ?? subOutletId ?? 0);
          const rowSubLocationId = Number(raw?.subLocationId ?? subLocationId ?? 0);

          return {
            ...raw,
            rowKey: `${kitchenMenuItemId}-${batchNumber || 'nobatch'}-${sourceProductionPlanId}-${sourceMealTypeId}-${rowSubLocationId}-${raw?.sourceStockBatchId ?? raw?.leftoverId ?? idx}`,
            leftoverId: Number(raw?.leftoverId ?? raw?.sourceLeftoverId ?? 0),
            kitchenMenuItemId,
            itemId: kitchenMenuItemId,
            recipeName:
              raw?.recipeName ||
              raw?.itemName ||
              raw?.kitchenMenuItemName ||
              `Dish #${kitchenMenuItemId || idx + 1}`,
            recipeCategoryName: raw?.recipeCategoryName || raw?.categoryName || '',
            availableQty,
            currentStock: availableQty,
            unitId,
            unitSymbol: raw?.unitSymbol || raw?.uomSymbol || raw?.unitName || 'kg',
            batchNumber,
            unitRate:
              raw?.unitRate !== undefined && raw?.unitRate !== null
                ? Number(raw.unitRate)
                : null,
            expiryDate: raw?.expiryDate || '',
            organizationId: rowOrgId,
            subOutletId: rowSubOutletId,
            subOutletName: raw?.subOutletName || '',
            subLocationId: rowSubLocationId,
            subLocationName:
              raw?.subLocationName ||
              (rowSubLocationId ? subLocationMap.get(String(rowSubLocationId))?.name : '') ||
              '',
            sourceMealTypeId,
            sourceMealTypeName:
              raw?.sourceMealTypeName ||
              raw?.originatingMealTypeName ||
              raw?.mealTypeName ||
              '',
            sourceProductionPlanId,
            sourceProductionPlanCode:
              raw?.sourceProductionPlanCode ||
              raw?.planCode ||
              (sourceProductionPlanId ? `PP-${sourceProductionPlanId}` : ''),
          };
        })
        .filter((r) => r.kitchenMenuItemId > 0);

      setRows(normalized);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      console.error('Failed to load available leftovers stock:', err);
      setError(
        err?.response?.data?.message ||
        err?.message ||
        'Failed to load available leftover stock'
      );
      setRows([]);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    organizationId,
    subOutletId,
    subLocationId,
    searchQuery,
    pagination.pageIndex,
    pagination.pageSize,
    subLocationMap,
    updateFromResponse,
  ]);

  useEffect(() => {
    if (scopeLoading) return;
    fetchLeftoverStock();
  }, [scopeLoading, fetchLeftoverStock]);

  // Row selection helpers
  const selectablePageRows = useMemo(
    () => rows.filter((r) => Number(r.availableQty) > 0),
    [rows]
  );

  const allPageSelected =
    selectablePageRows.length > 0 &&
    selectablePageRows.every((r) => selectedMap.has(r.rowKey));

  const toggleRowSelection = useCallback((row) => {
    if (Number(row.availableQty) <= 0) return;
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(row.rowKey)) {
        next.delete(row.rowKey);
      } else {
        next.set(row.rowKey, row);
      }
      return next;
    });
  }, []);

  const toggleAllOnPage = useCallback(() => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (allPageSelected) {
        selectablePageRows.forEach((r) => next.delete(r.rowKey));
      } else {
        selectablePageRows.forEach((r) => {
          if (!next.has(r.rowKey)) {
            next.set(r.rowKey, r);
          }
        });
      }
      return next;
    });
  }, [allPageSelected, selectablePageRows]);

  const openTransferModalForRows = useCallback((selectedRows) => {
    if (!selectedRows || selectedRows.length === 0) return;

    const distinctScopes = new Set(
      selectedRows.map(
        (r) =>
          `${Number(r.organizationId || 0)}-${Number(r.subOutletId || 0)}-${Number(r.subLocationId || 0)}`
      )
    );
    if (distinctScopes.size > 1) {
      notify.warning(
        'Selected items belong to different source locations. Please select items from one source location per transfer.'
      );
      return;
    }

    setTransferModalItems(selectedRows);
    setTransferModalOpen(true);
  }, []);

  const handleOpenSingleTransfer = useCallback(
    (row) => {
      if (Number(row.availableQty) <= 0) {
        notify.warning('No available leftover stock for this item.');
        return;
      }
      openTransferModalForRows([row]);
    },
    [openTransferModalForRows]
  );

  const handleOpenBulkTransfer = useCallback(() => {
    const selectedRows = Array.from(selectedMap.values());
    if (selectedRows.length === 0) {
      notify.warning('Select at least one leftover item to transfer.');
      return;
    }
    openTransferModalForRows(selectedRows);
  }, [selectedMap, openTransferModalForRows]);

  const columns = useMemo(
    () => [
      {
        id: 'select',
        header: () => (
          <div className="flex items-center justify-center">
            <input
              type="checkbox"
              checked={allPageSelected}
              disabled={selectablePageRows.length === 0}
              onChange={toggleAllOnPage}
              aria-label="Select all leftover items on page"
              className="w-4 h-4 rounded border-gray-300 text-[#084E92] focus:ring-[#084E92] cursor-pointer disabled:opacity-40"
            />
          </div>
        ),
        cell: ({ row }) => {
          const r = row.original;
          const disabled = Number(r.availableQty) <= 0;
          const checked = selectedMap.has(r.rowKey);
          return (
            <div className="flex items-center justify-center">
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => toggleRowSelection(r)}
                aria-label={`Select ${r.recipeName}`}
                className="w-4 h-4 rounded border-gray-300 text-[#084E92] focus:ring-[#084E92] cursor-pointer disabled:opacity-40"
              />
            </div>
          );
        },
        size: 46,
        enableSorting: false,
      },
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
        size: 50,
      },
      {
        id: 'recipeName',
        accessorFn: (row) => row.recipeName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="DISH / FINISHED FOOD"
            column={column}
            className="my-2 text-xs"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0">
              <div className="text-xs font-semibold text-gray-900 truncate" title={r.recipeName}>
                {r.recipeName}
              </div>
              {r.recipeCategoryName && (
                <div className="text-[11px] text-gray-500 truncate" title={r.recipeCategoryName}>
                  {r.recipeCategoryName}
                </div>
              )}
            </div>
          );
        },
        size: 220,
      },
      {
        id: 'batchNumber',
        accessorFn: (row) => row.batchNumber,
        header: ({ column }) => (
          <DataGridColumnHeader title="BATCH & COST" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5">
              <span className="text-xs font-medium text-gray-800 font-mono block">
                {r.batchNumber || '—'}
              </span>
              <div className="text-[10.5px] text-gray-500 flex items-center gap-2 flex-wrap">
                {r.unitRate != null && r.unitRate > 0 && (
                  <span className="font-semibold text-gray-700">
                    ₹{r.unitRate.toFixed(2)}/{r.unitSymbol}
                  </span>
                )}
                {r.expiryDate && <span>Exp: {formatDisplayDate(r.expiryDate)}</span>}
              </div>
            </div>
          );
        },
        size: 165,
      },
      {
        id: 'originatingShift',
        header: ({ column }) => (
          <DataGridColumnHeader title="ORIGINATING SHIFT" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const shiftText = [r.sourceMealTypeName, r.sourceProductionPlanCode]
            .filter(Boolean)
            .join(' • ');
          return (
            <div className="space-y-1 min-w-0">
              {shiftText ? (
                <span
                  title={shiftText}
                  className="block text-xs font-semibold text-[#084E92] max-w-full truncate"
                >
                  {shiftText}
                </span>
              ) : (
                <span className="text-xs text-gray-400">—</span>
              )}
              {(r.subOutletName || r.subLocationName) && (
                <div className="text-[10.5px] text-gray-500 truncate">
                  {[r.subOutletName, r.subLocationName].filter(Boolean).join(' • ')}
                </div>
              )}
            </div>
          );
        },
        size: 205,
        enableSorting: false,
      },
      {
        id: 'availableQty',
        accessorFn: (row) => row.availableQty,
        header: ({ column }) => (
          <DataGridColumnHeader title="AVAILABLE LEFTOVER" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
              {Number(r.availableQty || 0).toFixed(3)} {r.unitSymbol}
            </span>
          );
        },
        size: 140,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const disabled = Number(r.availableQty) <= 0;
          return (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={disabled}
                onClick={() => handleOpenSingleTransfer(r)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ArrowRightLeft size={13} />
                Transfer
              </button>
            </div>
          );
        },
        size: 110,
        enableSorting: false,
      },
    ],
    [allPageSelected, selectablePageRows.length, selectedMap, toggleAllOnPage, toggleRowSelection, handleOpenSingleTransfer, pagination.pageIndex, pagination.pageSize]
  );

  const pageCount = Math.max(1, Math.ceil((totalElements || rows.length || 0) / pagination.pageSize));

  const table = useReactTable({
    data: rows,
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

  const selectedEntries = useMemo(() => Array.from(selectedMap.values()), [selectedMap]);

  return (
    <Container>
      <div className="pt-2 pb-10 mx-auto space-y-5">
        <PageHeader
          title="Leftover Food Transfer"
          description=""
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={fetchLeftoverStock}
                disabled={loading || !organizationId}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>
          }
        />

        <PageErrorAlert
          error={scopeError || error}
          onRetry={() => {
            if (scopeError) retryScope?.();
            else fetchLeftoverStock();
          }}
        />

        {/* Source Scope Filters (no outer border container to avoid double borders) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-flow-col lg:auto-cols-fr gap-3 items-end">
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
                  resetPage();
                  resetSelection();
                }}
                placeholder="Select Company"
                isClearable={true}
              />
            </div>
          )}

          {!isOutletUser && (
            <div>
              <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
                Source Unit <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                options={sourceOutletOptions}
                value={organizationId}
                onChange={(e) => {
                  setOrganizationId(e.target.value);
                  setSubOutletId('');
                  setSubLocationId('');
                  resetPage();
                  resetSelection();
                }}
                placeholder="Select Source Unit"
              />
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
              Source Sub-Unit
            </label>
            <SearchableSelect
              options={sourceSubOutletOptions}
              value={subOutletId}
              onChange={(e) => {
                setSubOutletId(e.target.value);
                setSubLocationId('');
                resetPage();
                resetSelection();
              }}
              disabled={!organizationId}
              placeholder={!organizationId ? 'Select Unit first' : 'All Sub-Units'}
              isClearable={true}
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[#43474F] block mb-1.5">
              Source Sub-Location
            </label>
            <SearchableSelect
              options={sourceSubLocationOptions}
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
                resetSelection();
              }}
              disabled={!organizationId || sourceSubLocationOptions.length === 0}
              placeholder={
                !organizationId
                  ? 'Select Unit first'
                  : sourceSubLocationOptions.length === 0
                    ? 'No sub-locations'
                    : 'All Sub-Locations'
              }
              isClearable={true}
            />
          </div>
        </div>

        {/* Search Bar (100% width) */}
        <div className="w-full">
          <SearchBar
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onClear={() => setSearchInput('')}
            placeholder="Search dish name..."
          />
        </div>

        {/* Multi-select Bulk Transfer Action Bar */}
        {selectedEntries.length > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[#084E92] font-semibold">
              <CheckCircle2 size={16} className="shrink-0" />
              <span>
                <strong>{selectedEntries.length}</strong> leftover{' '}
                {selectedEntries.length === 1 ? 'item' : 'items'} selected for transfer
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetSelection}
                className="px-3 py-1.5 rounded-lg border border-blue-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Clear Selection
              </button>
              <button
                type="button"
                onClick={handleOpenBulkTransfer}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Send size={13} />
                Transfer ({selectedEntries.length})
              </button>
            </div>
          </div>
        )}

        {/* Last Created Transfer Banner */}
        {lastCreatedTransfer?.id && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-800">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              <span>
                Transfer <strong>{lastCreatedTransfer.transferCode || `#${lastCreatedTransfer.id}`}</strong> created with status{' '}
                <strong>{lastCreatedTransfer.status}</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(`/inventory/stock-transfer-detail/${lastCreatedTransfer.id}`, {
                  state: { from: '/production/leftover-transfer' },
                })
              }
              className="px-3 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 transition cursor-pointer"
            >
              View Transfer
            </button>
          </div>
        )}

        {/* Leftover Stock DataGrid (single border matching PurchaseRequisitionList) */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {!organizationId ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2 text-gray-400">
              <ChefHat size={38} className="text-gray-300 stroke-1" />
              <p className="text-sm font-semibold text-gray-700">
                Select a Source Unit to view available leftover food batches
              </p>
            </div>
          ) : loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading leftover finished food stock…
            </div>
          ) : rows.length === 0 ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2 text-gray-400">
              <Package size={38} className="text-gray-300 stroke-1" />
              <p className="text-sm font-semibold text-gray-700">
                No leftover finished food stock found
              </p>
              <p className="text-xs text-gray-400">
                Close a shift with &quot;Reuse (Leftover Batch)&quot; disposition or adjust your Kitchen/search filters.
              </p>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalElements || rows.length}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'auto',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
              tableClassNames={{
                base: 'w-full',
                headerRow: '[&>th]:px-2 [&>th]:whitespace-nowrap',
                bodyRow: '[&>td]:px-2',
              }}
            >
              <Card className="border-0 shadow-none rounded-2xl">
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>
        {/* Leftover Transfer Modal (Option B — from Available Leftovers Stock) */}
        <LeftoverTransferModal
          isOpen={transferModalOpen}
          onClose={() => {
            setTransferModalOpen(false);
            setTransferModalItems([]);
          }}
          mode="AVAILABLE_LEFTOVERS"
          sourceContext={{
            organizationId: Number(organizationId || 0),
            organizationName:
              allOutlets.find((o) => String(o.id) === String(organizationId))?.name || '',
            subOutletId: subOutletId ? Number(subOutletId) : 0,
            subOutletName:
              (subOutletId ? sourceSubOutletMap.get(String(subOutletId))?.name : '') || '',
            subLocationId: subLocationId ? Number(subLocationId) : 0,
            subLocationName:
              (subLocationId ? subLocationMap.get(String(subLocationId))?.name : '') || '',
          }}
          items={transferModalItems}
          onSuccess={(created) => {
            setLastCreatedTransfer(created || null);
            resetSelection();
            fetchLeftoverStock();
          }}
        />
      </div>
    </Container>
  );
};

export default LeftoverFoodTransfer;
