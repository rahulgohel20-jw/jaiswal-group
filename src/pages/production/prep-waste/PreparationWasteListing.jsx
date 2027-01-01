import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Pencil,
  Eye,
  Loader2,
  Calendar,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import SearchableSelect from '@/utils/SearchableSelect';
import { useModuleState } from '@/hooks/useModuleState';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken } from '@/utils/auth';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { GetAllPrepWaste, GetAllStoreByOrg, getAllMealTypes } from '@/services/apiServices';

const STATUS_CONFIG = {
  DRAFT: {
    label: 'Draft',
    textClass: 'text-slate-600',
  },
  SUBMITTED: {
    label: 'Submitted',
    textClass: 'text-[#084E92]',
  },
  APPROVED: {
    label: 'Approved',
    textClass: 'text-emerald-700',
  },
  COMPLETED: {
    label: 'Completed',
    textClass: 'text-emerald-700',
  },
  REJECTED: {
    label: 'Rejected',
    textClass: 'text-rose-600',
  },
};

const formatDateDot = (d) => {
  if (!d) return '—';
  const str = String(d).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return str;
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();
  return `${day}.${month}.${year}`;
};

const INITIAL_FILTERS = {
  planCode: '',
  mealTypeId: '',
  kitchenLocationId: '',
  status: 'All Status',
  fromDate: '',
  toDate: '',
  page: 0,
  pageSize: 10,
};

const CHILD_ROUTES = [
  '/production/prep-waste/create',
  '/production/prep-waste/view',
  '/production/plans/:planId/prep-waste',
  '/production/plans/:planId/prep-waste/view',
];

const PreparationWasteListing = () => {
  const navigate = useNavigate();

  const {
    loading: scopeLoading,
    error: scopeError,
    subLocations,
    effectiveOutletId,
    retry: retryScope,
  } = useOrgScope();

  const [filters, setFilters] = useModuleState(
    'PREP_WASTE_LISTING',
    INITIAL_FILTERS,
    CHILD_ROUTES
  );

  const {
    planCode,
    mealTypeId,
    kitchenLocationId,
    status: statusFilter,
    fromDate,
    toDate,
    page: pageIndex,
    pageSize,
  } = filters;

  const [mealTypes, setMealTypes] = useState([]);
  const [fetchedKitchens, setFetchedKitchens] = useState([]);
  const kitchenFetchRef = useRef({ orgId: null, promise: null, data: null });
  const [sorting, setSorting] = useState([]);
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [error, setError] = useState(null);

  const [planCodeInput, setPlanCodeInput] = useState(planCode);

  useEffect(() => {
    setPlanCodeInput(planCode);
  }, [planCode]);

  useEffect(() => {
    const handler = setTimeout(() => {
      if (planCodeInput !== planCode) {
        setFilters((prev) => ({
          ...prev,
          planCode: planCodeInput,
          page: 0,
        }));
      }
    }, 400);
    return () => clearTimeout(handler);
  }, [planCodeInput, planCode, setFilters]);

  useEffect(() => {
    let isMounted = true;
    const loadMealTypes = async () => {
      try {
        const res = await getAllMealTypes();
        const data = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(data) ? data : data?.items || [];
        if (isMounted) setMealTypes(list);
      } catch (err) {
        console.error('Failed to load meal types:', err);
      }
    };
    loadMealTypes();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    const targetOrg = Number(effectiveOutletId || getOrgIdFromToken() || 0);
    if (!targetOrg || scopeLoading) return undefined;

    const loadKitchens = async () => {
      try {
        if (
          kitchenFetchRef.current.orgId === targetOrg &&
          Array.isArray(kitchenFetchRef.current.data)
        ) {
          if (isMounted) setFetchedKitchens(kitchenFetchRef.current.data);
          return;
        }

        if (
          kitchenFetchRef.current.orgId !== targetOrg ||
          !kitchenFetchRef.current.promise
        ) {
          kitchenFetchRef.current = {
            orgId: targetOrg,
            data: null,
            promise: GetAllStoreByOrg({ orgId: targetOrg, type: 'KITCHEN' })
              .then((res) => {
                const raw = res?.data?.data ?? res?.data ?? [];
                const list = Array.isArray(raw)
                  ? raw
                  : Array.isArray(raw?.content)
                    ? raw.content
                    : Array.isArray(raw?.items)
                      ? raw.items
                      : Array.isArray(raw?.stores)
                        ? raw.stores
                        : Array.isArray(raw?.subLocations)
                          ? raw.subLocations
                          : Array.isArray(raw?.subOutlets)
                            ? raw.subOutlets
                            : [];
                const map = new Map();
                list.forEach((k) => {
                  const id = k?.id ?? k?.subLocationId ?? k?.subOutletId ?? k?.storeId;
                  const name =
                    k?.name || k?.subLocationName || k?.storeName || k?.subOutletName || '';
                  if (id && name && !map.has(String(id))) {
                    map.set(String(id), { id: String(id), name });
                  }
                });
                const resolved = Array.from(map.values());
                if (kitchenFetchRef.current.orgId === targetOrg) {
                  kitchenFetchRef.current.data = resolved;
                }
                return resolved;
              })
              .catch((err) => {
                if (kitchenFetchRef.current.orgId === targetOrg) {
                  kitchenFetchRef.current.promise = null;
                }
                throw err;
              }),
          };
        }

        const resolved = await kitchenFetchRef.current.promise;
        if (isMounted && Array.isArray(resolved)) {
          setFetchedKitchens(resolved);
        }
      } catch (err) {
        console.error('Failed to load kitchens:', err);
      }
    };

    loadKitchens();
    return () => {
      isMounted = false;
    };
  }, [effectiveOutletId, scopeLoading]);

  const kitchenOptions = useMemo(() => {
    const map = new Map();
    const addKitchen = (id, name) => {
      if (!id || !name) return;
      const key = String(id);
      if (!map.has(key)) {
        map.set(key, { value: key, label: name });
      }
    };

    (Array.isArray(fetchedKitchens) ? fetchedKitchens : []).forEach((loc) => {
      addKitchen(loc.id, loc.name);
    });
    (Array.isArray(subLocations) ? subLocations : []).forEach((loc) => {
      addKitchen(loc.id, loc.name || loc.subLocationName || loc.locationName);
    });
    (Array.isArray(records) ? records : []).forEach((r) => {
      addKitchen(
        r.kitchenLocationId || r.productionLocationId,
        r.kitchenLocationName || r.kitchenName
      );
    });

    return [{ value: '', label: 'All Kitchens' }, ...Array.from(map.values())];
  }, [fetchedKitchens, subLocations, records]);

  const mealTypeOptions = useMemo(() => {
    return [
      { value: '', label: 'All Meal Types' },
      ...mealTypes.map((mt) => ({
        value: String(mt.id),
        label: mt.name || mt.mealTypeName || `Meal #${mt.id}`,
      })),
    ];
  }, [mealTypes]);

  const fetchPrepWaste = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = {
        page: pageIndex,
        size: pageSize,
      };

      if (planCode.trim()) payload.planCode = planCode.trim();
      if (fromDate) payload.fromDate = fromDate;
      if (toDate) payload.toDate = toDate;
      if (mealTypeId && Number(mealTypeId) > 0) payload.mealTypeId = Number(mealTypeId);
      if (kitchenLocationId && Number(kitchenLocationId) > 0) {
        payload.kitchenLocationId = Number(kitchenLocationId);
      }
      if (statusFilter && statusFilter !== 'All Status') {
        payload.status = statusFilter;
      }
      if (sorting.length > 0) {
        payload.sortBy = sorting[0].id;
        payload.sortDirection = sorting[0].desc ? 'DESC' : 'ASC';
      }

      const res = await GetAllPrepWaste(payload);
      const data = res?.data?.data ?? res?.data ?? {};

      const list = Array.isArray(data.content)
        ? data.content
        : Array.isArray(data.items)
          ? data.items
          : Array.isArray(data)
            ? data
            : [];

      const total = Number(data.totalElements ?? data.total ?? list.length);

      setRecords(list);
      setTotalCount(total);
    } catch (err) {
      console.error('Failed to load preparation waste list:', err);
      setRecords([]);
      setTotalCount(0);
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          err?.message ||
          'Failed to load preparation waste entries.'
      );
    } finally {
      setLoading(false);
    }
  }, [pageIndex, pageSize, planCode, fromDate, toDate, mealTypeId, kitchenLocationId, statusFilter, sorting]);

  useEffect(() => {
    if (!scopeLoading) {
      fetchPrepWaste();
    }
  }, [fetchPrepWaste, scopeLoading]);

  const handleResetFilters = () => {
    setPlanCodeInput('');
    setFilters(INITIAL_FILTERS);
  };

  const handleOpenEntry = useCallback(
    (row, mode = 'edit') => {
      const targetPlanId = row?.productionPlanId || row?.id || 0;
      let resolvedMealTypeId = Number(
        row?.mealTypeId ||
          row?.mealType?.id ||
          (Array.isArray(row?.mealTypeIds) ? row.mealTypeIds[0] : 0) ||
          0
      );
      if (!resolvedMealTypeId && row?.mealTypeName && mealTypes.length > 0) {
        const parts = String(row.mealTypeName)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        for (const namePart of parts) {
          const mtMatch = mealTypes.find(
            (mt) =>
              String(mt.name || mt.mealTypeName || '').trim().toLowerCase() ===
              namePart.toLowerCase()
          );
          if (mtMatch?.id) {
            resolvedMealTypeId = Number(mtMatch.id);
            break;
          }
        }
      }
      if (!resolvedMealTypeId && mealTypeId && Number(mealTypeId) > 0) {
        resolvedMealTypeId = Number(mealTypeId);
      }
      if (!resolvedMealTypeId && mealTypes[0]?.id) {
        resolvedMealTypeId = Number(mealTypes[0].id);
      }

      const targetPath =
        mode === 'view'
          ? `/production/plans/${targetPlanId}/prep-waste/view`
          : `/production/plans/${targetPlanId}/prep-waste`;

      navigate(targetPath, {
        state: {
          mode,
          prepWasteRecord: row,
          productionPlanId: row?.productionPlanId || 0,
          planCode: row?.planCode || '',
          mealTypeId: resolvedMealTypeId,
          mealTypeName: row?.mealTypeName || '',
          productionDate: row?.productionDate || '',
          kitchenLocationName: row?.kitchenLocationName || row?.kitchenName || '',
          entries: row?.entries || row?.items || [],
          notes: row?.notes || '',
          status: row?.status || 'DRAFT',
        },
      });
    },
    [navigate, mealTypes, mealTypeId]
  );

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="py-4 text-[11px] uppercase text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="block px-1.5 text-xs text-gray-500 py-2">
            {String(pageIndex * pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 46,
      },
      {
        id: 'planCode',
        accessorFn: (row) => row.planCode,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Plan Code"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const rawStatus = String(row.original.status || '').trim().toUpperCase();
          const isLocked = ['SUBMITTED', 'APPROVED', 'COMPLETED'].includes(rawStatus);
          return (
            <button
              type="button"
              onClick={() => handleOpenEntry(row.original, isLocked ? 'view' : 'edit')}
              className="px-1.5 font-bold text-xs text-[#084E92] hover:underline cursor-pointer text-left whitespace-nowrap truncate max-w-full"
            >
              {row.original.planCode ||
                row.original.prepWasteCode ||
                `PP-${row.original.productionPlanId || row.original.id}`}
            </button>
          );
        },
        size: 108,
      },
      {
        id: 'productionDate',
        accessorFn: (row) => row.productionDate,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Prod. Date"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => (
          <div className="px-1.5 flex items-center gap-1.5 text-xs text-slate-800 font-semibold whitespace-nowrap overflow-hidden">
            <Calendar size={12} className="text-slate-400 shrink-0" />
            <span className="truncate">{formatDateDot(row.original.productionDate || row.original.createdAt)}</span>
          </div>
        ),
        size: 105,
      },
      {
        id: 'mealTypeName',
        accessorFn: (row) => row.mealTypeName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Meal Type"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const mtLabel =
            row.original.mealTypeName ||
            (row.original.mealTypeId ? `Meal #${row.original.mealTypeId}` : '—');
          return (
            <span
              title={mtLabel}
              className="block px-1.5 text-xs font-semibold text-[#084E92] truncate"
            >
              {mtLabel}
            </span>
          );
        },
        size: 138,
        enableSorting: false,
      },
      {
        id: 'kitchenLocationName',
        accessorFn: (row) => row.kitchenLocationName || row.kitchenName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Kitchen"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const kitchenText = row.original.kitchenLocationName || row.original.kitchenName || '—';
          return (
            <span
              title={kitchenText}
              className="block px-1.5 text-xs text-gray-800 font-medium truncate"
            >
              {kitchenText}
            </span>
          );
        },
        size: 120,
        enableSorting: false,
      },
      {
        id: 'entriesCount',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Entries"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const count =
            row.original.entriesCount ??
            row.original.totalEntries ??
            (Array.isArray(row.original.entries) ? row.original.entries.length : null) ??
            1;
          return (
            <span className="block px-1.5 text-xs font-semibold text-slate-700 truncate">
              {count} {count === 1 ? 'Item' : 'Items'}
            </span>
          );
        },
        size: 72,
        enableSorting: false,
      },
      {
        id: 'wasteQuantity',
        accessorFn: (row) => row.totalWasteQuantity ?? row.wasteQuantity,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Waste Qty"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const entriesArr = Array.isArray(row.original.entries) ? row.original.entries : [];
          const computedWaste = entriesArr.reduce(
            (sum, e) => sum + (Number(e.wasteQuantity) || 0),
            0
          );
          const qty = Number(
            row.original.totalWasteQuantity ?? row.original.wasteQuantity ?? computedWaste
          );
          return (
            <span className="block px-1.5 text-xs font-bold text-rose-600 truncate">
              {Number(qty.toFixed(2))} kg
            </span>
          );
        },
        size: 104,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Status"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const rawStatus = String(row.original.status || 'DRAFT').toUpperCase();
          const meta = STATUS_CONFIG[rawStatus] || {
            label: row.original.status || 'Draft',
            textClass: 'text-slate-600',
          };
          return (
            <span
              title={meta.label}
              className={`block px-1.5 text-xs font-semibold truncate ${meta.textClass}`}
            >
              {meta.label}
            </span>
          );
        },
        size: 98,
        enableSorting: false,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Actions"
            column={column}
            className="py-4 uppercase text-[#43474F] font-semibold text-[11px] text-center"
          />
        ),
        cell: ({ row }) => {
          const rawStatus = String(row.original.status || '').trim().toUpperCase();
          const isLocked = ['SUBMITTED', 'APPROVED', 'COMPLETED'].includes(rawStatus);
          return (
            <div className="flex items-center justify-center gap-1 px-1.5 whitespace-nowrap">
              {!isLocked && (
                <button
                  type="button"
                  onClick={() => handleOpenEntry(row.original, 'edit')}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
                  title="Edit Preparation Waste"
                >
                  <Pencil size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenEntry(row.original, 'view')}
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-slate-100 transition cursor-pointer"
                title="View Preparation Waste"
              >
                <Eye size={15} />
              </button>
            </div>
          );
        },
        size: 76,
        enableSorting: false,
      },
    ],
    [pageIndex, pageSize, handleOpenEntry]
  );

  const pagination = useMemo(
    () => ({ pageIndex, pageSize }),
    [pageIndex, pageSize]
  );

  const handlePaginationChange = useCallback(
    (updater) => {
      setFilters((prev) => {
        const current = { pageIndex: prev.page, pageSize: prev.pageSize };
        const next = typeof updater === 'function' ? updater(current) : updater;
        return {
          ...prev,
          page: next.pageIndex,
          pageSize: next.pageSize,
        };
      });
    },
    [setFilters]
  );

  const table = useReactTable({
    data: records,
    columns,
    state: { pagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: setSorting,
    manualPagination: true,
    rowCount: totalCount,
    pageCount: Math.ceil(totalCount / pageSize) || 1,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        {/* Header */}
        <PageHeader
          title="Preparation Waste"
          description=""
        />

        <PageErrorAlert
          error={scopeError || error}
          onRetry={() => {
            if (scopeError) {
              retryScope?.();
            } else {
              fetchPrepWaste();
            }
          }}
          className="my-2"
        />

        {/* Filter Bar */}
        <div className="flex flex-wrap lg:flex-nowrap items-end gap-2 w-full">
          {/* Plan Code Search */}
          <div className="flex-1 min-w-[155px]">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Plan Code
            </label>
            <SearchBar
              value={planCodeInput}
              onChange={(e) => setPlanCodeInput(e.target.value)}
              onClear={() => {
                setPlanCodeInput('');
                setFilters((prev) => ({
                  ...prev,
                  planCode: '',
                  page: 0,
                }));
              }}
              placeholder="Search by plan code..."
            />
          </div>

          {/* Meal Type */}
          <div className="w-[164px] shrink-0">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Meal Type
            </label>
            <SearchableSelect
              name="mealTypeId"
              value={mealTypeId}
              onChange={(e) => {
                const val = e?.target?.value ?? e?.value ?? '';
                setFilters((prev) => ({
                  ...prev,
                  mealTypeId: val,
                  page: 0,
                }));
              }}
              options={mealTypeOptions}
              placeholder="All Meal Types"
              isClearable={true}
            />
          </div>

          {/* Kitchen Location */}
          <div className="w-[164px] shrink-0">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Kitchen
            </label>
            <SearchableSelect
              name="kitchenLocationId"
              value={kitchenLocationId}
              onChange={(e) => {
                const val = e?.target?.value ?? e?.value ?? '';
                setFilters((prev) => ({
                  ...prev,
                  kitchenLocationId: val,
                  page: 0,
                }));
              }}
              options={kitchenOptions}
              placeholder="All Kitchens"
              isClearable={true}
            />
          </div>

          {/* From Date */}
          <div className="w-[136px] shrink-0">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(e) => {
                const newFromDate = e.target.value;
                setFilters((prev) => ({
                  ...prev,
                  fromDate: newFromDate,
                  toDate:
                    prev.toDate && newFromDate && newFromDate > prev.toDate
                      ? ''
                      : prev.toDate,
                  page: 0,
                }));
              }}
              className="w-full h-10 px-2 bg-white border border-[#C3C6D1] hover:border-slate-400 focus:border-[#084E92] focus:ring-2 focus:ring-[#084E92]/20 focus:outline-none rounded-xl text-xs font-medium text-slate-900 transition-all shadow-2xs"
            />
          </div>

          {/* To Date */}
          <div className="w-[136px] shrink-0">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => {
                setFilters((prev) => ({
                  ...prev,
                  toDate: e.target.value,
                  page: 0,
                }));
              }}
              className="w-full h-10 px-2 bg-white border border-[#C3C6D1] hover:border-slate-400 focus:border-[#084E92] focus:ring-2 focus:ring-[#084E92]/20 focus:outline-none rounded-xl text-xs font-medium text-slate-900 transition-all shadow-2xs"
            />
          </div>

          {/* Status & Reset */}
          <div className="w-40 shrink-0">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Status
            </label>
            <div className="flex items-center gap-2">
              <Select
                value={statusFilter}
                onValueChange={(val) =>
                  setFilters((prev) => ({
                    ...prev,
                    status: val,
                    page: 0,
                  }))
                }
              >
                <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl bg-white text-xs">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All Status" className="text-xs">All Status</SelectItem>
                  <SelectItem value="DRAFT" className="text-xs">Draft</SelectItem>
                  <SelectItem value="SUBMITTED" className="text-xs">Submitted</SelectItem>
                  <SelectItem value="APPROVED" className="text-xs">Approved</SelectItem>
                  <SelectItem value="COMPLETED" className="text-xs">Completed</SelectItem>
                  <SelectItem value="REJECTED" className="text-xs">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* DataGrid Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin text-[#084E92]" />
              Loading preparation waste records...
            </div>
          ) : records.length === 0 ? (
            <div className="py-16 text-center space-y-2 text-slate-400">
              <Trash2 size={32} className="mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">
                No Preparation Waste Entries Found
              </p>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalCount}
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
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl shadow-none border-0">
                <CardTable className="w-full">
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

export default PreparationWasteListing;

