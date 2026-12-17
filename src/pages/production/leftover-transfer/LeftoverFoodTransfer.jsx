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
import { getCurrentStockListGet } from '@/services/apiServices';
import {
  expandStockRowsByBatch,
  extractCurrentStockResponse,
  normalizeCompanyOption,
  normalizeCurrentStockRow,
  normalizeOutletOption,
  normalizeSubLocationOption,
  normalizeSubOutletOption,
} from '@/utils/currentStockUtils';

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

  // Multi-select state: Map<rowKey, { row, transferQty, remarks }>
  const [selectedMap, setSelectedMap] = useState(() => new Map());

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
      const params = {
        itemType: 'FINISHED_FOOD',
        organizationId: Number(organizationId),
        pageNo: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
      };
      if (subOutletId) params.subOutletId = Number(subOutletId);
      if (subLocationId) params.subLocationId = Number(subLocationId);
      if (searchQuery) params.search = searchQuery;

      const res = await getCurrentStockListGet(params);
      if (seq !== requestSeqRef.current) return;

      const { list } = extractCurrentStockResponse(res);
      updateFromResponse(res, list.length);

      const normalized = list
        .map((raw, idx) => normalizeCurrentStockRow(raw, idx, 'FINISHED_FOOD'))
        .filter((r) => r.itemId > 0);
      const expanded = expandStockRowsByBatch(normalized);
      setRows(expanded);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      console.error('Failed to load finished food leftover stock:', err);
      setError(err?.response?.data?.message || err?.message || 'Failed to load leftover stock');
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
    updateFromResponse,
  ]);

  useEffect(() => {
    if (scopeLoading) return;
    fetchLeftoverStock();
  }, [scopeLoading, fetchLeftoverStock]);

  // Row selection helpers
  const selectablePageRows = useMemo(
    () => rows.filter((r) => Number(r.currentStock) > 0),
    [rows]
  );

  const allPageSelected =
    selectablePageRows.length > 0 &&
    selectablePageRows.every((r) => selectedMap.has(r.rowKey));

  const toggleRowSelection = useCallback((row) => {
    if (Number(row.currentStock) <= 0) return;
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(row.rowKey)) {
        next.delete(row.rowKey);
      } else {
        next.set(row.rowKey, {
          row,
          transferQty: String(row.currentStock),
          remarks: '',
        });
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
            next.set(r.rowKey, {
              row: r,
              transferQty: String(r.currentStock),
              remarks: '',
            });
          }
        });
      }
      return next;
    });
  }, [allPageSelected, selectablePageRows]);

  // Redirect to StockTransferRequest with prefilled leftover FINISHED_FOOD items & batch selections
  const redirectToStockTransfer = useCallback(
    (entries) => {
      if (!entries || entries.length === 0) return;

      const distinctLocs = new Set(
        entries.map((e) => Number(e.row.subLocationId || 0)).filter(Boolean)
      );
      if (distinctLocs.size > 1) {
        notify.warning(
          'Selected items belong to different source locations. Please select items from one source location per transfer.'
        );
        return;
      }

      const firstRow = entries[0]?.row || {};
      const resolvedSubOutletId = Number(subOutletId || firstRow.subOutletId || 0) || undefined;
      const resolvedSubLocationId =
        Number(firstRow.subLocationId || subLocationId || 0) || undefined;
      const resolvedSubLocationName =
        firstRow.subLocationName ||
        (resolvedSubLocationId ? subLocationMap.get(String(resolvedSubLocationId))?.name : '') ||
        '';

      // Merge multiple selected batch rows of the same dish into 1 manifest line with combined selectedBatches
      const groupedMap = new Map();
      entries.forEach((entry) => {
        const r = entry.row;
        const itemId = Number(r.kitchenMenuItemId || r.itemId);
        const key = `${itemId}|${r.brandId != null && r.brandId > 0 ? Number(r.brandId) : 0}`;
        const qty =
          entry.transferQty !== undefined && entry.transferQty !== ''
            ? Number(entry.transferQty)
            : Number(r.currentStock || 0);

        const rowBatch =
          Number(r.sourceStockBatchId || 0) > 0 && qty > 0
            ? {
                sourceStockBatchId: Number(r.sourceStockBatchId),
                batchNumber: r.batchNumber || '',
                expiryDate: r.expiryDate || '',
                quantity: qty,
              }
            : null;

        const existing = groupedMap.get(key);
        if (existing) {
          existing.requestedQuantity += qty;
          existing.currentStock += Number(r.currentStock || 0);
          if (rowBatch) {
            existing.selectedBatches.push(rowBatch);
          }
          if (!existing.remarks && entry.remarks) {
            existing.remarks = entry.remarks;
          }
        } else {
          groupedMap.set(key, {
            itemId,
            itemType: 'FINISHED_FOOD',
            itemName: r.itemName,
            unit: r.uomSymbol || 'kg',
            unitId: Number(r.unitId || 0),
            requestedQuantity: qty,
            currentStock: Number(r.currentStock || 0),
            brandId: r.brandId != null && r.brandId > 0 ? Number(r.brandId) : null,
            brandName: r.brandName || '',
            batchNumber: r.batchNumber || '',
            expiryDate: r.expiryDate || '',
            remarks: entry.remarks || '',
            selectedBatches: rowBatch ? [rowBatch] : [],
          });
        }
      });

      navigate('/inventory/stock-transfer-request', {
        state: {
          from: '/production/leftover-transfer',
          prefill: true,
          itemType: 'FINISHED_FOOD',
          companyId: companyId ? Number(companyId) : undefined,
          fromOrganizationId: Number(organizationId),
          fromSubOutletId: resolvedSubOutletId,
          fromSubLocationId: resolvedSubLocationId,
          fromSubLocationName: resolvedSubLocationName,
          items: Array.from(groupedMap.values()),
        },
      });
    },
    [companyId, organizationId, subOutletId, subLocationId, subLocationMap, navigate]
  );

  const handleOpenSingleTransfer = useCallback(
    (row) => {
      if (Number(row.currentStock) <= 0) {
        notify.warning('No available leftover stock for this item.');
        return;
      }
      const existing = selectedMap.get(row.rowKey);
      redirectToStockTransfer([
        existing || { row, transferQty: String(row.currentStock), remarks: '' },
      ]);
    },
    [selectedMap, redirectToStockTransfer]
  );

  const handleOpenBulkTransfer = useCallback(() => {
    const entries = Array.from(selectedMap.values());
    if (entries.length === 0) {
      notify.warning('Select at least one leftover item to transfer.');
      return;
    }
    redirectToStockTransfer(entries);
  }, [selectedMap, redirectToStockTransfer]);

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
          const disabled = Number(r.currentStock) <= 0;
          const checked = selectedMap.has(r.rowKey);
          return (
            <div className="flex items-center justify-center">
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => toggleRowSelection(r)}
                aria-label={`Select ${r.itemName}`}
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
        id: 'itemName',
        accessorFn: (row) => row.itemName,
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
              <div className="text-xs font-semibold text-gray-900 truncate">{r.itemName}</div>
              {(r.itemCode || r.categoryName) && (
                <div className="text-[11px] text-gray-500 truncate">
                  {[r.itemCode, r.categoryName].filter(Boolean).join(' • ')}
                </div>
              )}
            </div>
          );
        },
        size: 230,
      },
      {
        id: 'batchNumber',
        accessorFn: (row) => row.batchNumber,
        header: ({ column }) => (
          <DataGridColumnHeader title="BATCH & EXPIRY" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5">
              <span className="text-xs font-medium text-gray-800 block">
                {r.batchNumber || '—'}
              </span>
              {r.expiryDate && (
                <span className="text-[10px] text-gray-500 block">
                  Exp: {formatDisplayDate(r.expiryDate)}
                </span>
              )}
            </div>
          );
        },
        size: 150,
      },
      {
        id: 'sourceContext',
        header: ({ column }) => (
          <DataGridColumnHeader title="SHIFT / LOCATION" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-semibold text-gray-700 truncate">
                {r.subLocationName || 'Kitchen'}
              </div>
              {(r.planCode || r.mealTypeName || r.sourceShiftClosingId > 0) && (
                <div className="text-[11px] text-[#084E92] font-medium truncate">
                  {[
                    r.planCode || (r.sourceProductionPlanId ? `PP-${r.sourceProductionPlanId}` : ''),
                    r.mealTypeName,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              )}
            </div>
          );
        },
        size: 190,
        enableSorting: false,
      },
      {
        id: 'currentStock',
        accessorFn: (row) => row.currentStock,
        header: ({ column }) => (
          <DataGridColumnHeader title="AVAILABLE LEFTOVER" column={column} className="my-2 text-xs" />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
              {Number(r.currentStock || 0).toFixed(3)} {r.uomSymbol}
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
          const disabled = Number(r.currentStock) <= 0;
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
                Transfer Selected ({selectedEntries.length})
              </button>
            </div>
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
                width: 'fixed',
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

export default LeftoverFoodTransfer;
