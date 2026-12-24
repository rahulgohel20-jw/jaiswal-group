import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Calendar,
  Eye,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { SearchBar } from '@/components/common/SearchBar';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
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
import {
  getAllMealTypes,
  getAllPlateWastes,
  getAllProductionExecutions,
} from '@/services/apiServices';
import { formatDateDot, getApiMessage, isApiSuccess } from './plateWasteUtils';

const INITIAL_FILTERS = {
  searchQuery: '',
  organizationId: '',
  subOutletId: '',
  productionPlanId: '',
  mealTypeId: '',
  fromDate: '',
  toDate: '',
  status: 'All Status',
  page: 0,
  pageSize: 10,
};

const CHILD_ROUTES = [
  '/production/plate-waste/create',
  '/production/plate-waste/view',
  '/production/plans/view',
];

export const PlateWasteRegister = () => {
  const navigate = useNavigate();
  const {
    loading: scopeLoading,
    error: scopeError,
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
    retry: retryScope,
  } = useOrgScope();

  const [filters, setFilters] = useModuleState(
    'PLATE_WASTE_REGISTER',
    INITIAL_FILTERS,
    CHILD_ROUTES
  );

  const {
    searchQuery,
    organizationId,
    subOutletId,
    productionPlanId,
    mealTypeId,
    fromDate,
    toDate,
    status: statusFilter,
    page: pageIndex,
    pageSize,
  } = filters;

  const [searchInput, setSearchInput] = useState(searchQuery || '');
  const [mealTypes, setMealTypes] = useState([]);
  const [planChoices, setPlanChoices] = useState([]);
  const [sorting, setSorting] = useState([{ id: 'recordingDate', desc: true }]);
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [error, setError] = useState(null);

  const requestIdRef = useRef(0);

  useEffect(() => {
    setSearchInput(searchQuery || '');
  }, [searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== searchQuery) {
        setFilters((prev) => ({
          ...prev,
          searchQuery: searchInput,
          page: 0,
        }));
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, searchQuery, setFilters]);

  // Load Meal Types & Production Plans for filter dropdowns
  useEffect(() => {
    let isMounted = true;
    const loadDropdowns = async () => {
      try {
        const [mtRes, execRes] = await Promise.all([
          getAllMealTypes(),
          getAllProductionExecutions({
            page: 0,
            size: 100,
            sortBy: 'createdAt',
            sortDirection: 'DESC',
          }).catch(() => null),
        ]);

        if (!isMounted) return;

        const mtData = mtRes?.data?.data ?? mtRes?.data ?? [];
        const mtList = Array.isArray(mtData) ? mtData : mtData?.items || [];
        setMealTypes(mtList);

        const execData = execRes?.data?.data ?? execRes?.data ?? {};
        const execList = Array.isArray(execData.content)
          ? execData.content
          : Array.isArray(execData.items)
            ? execData.items
            : Array.isArray(execData)
              ? execData
              : [];

        const uniqueMap = new Map();
        execList.forEach((p) => {
          const id = Number(p.productionPlanId ?? p.id ?? 0);
          if (id > 0 && !uniqueMap.has(id)) {
            uniqueMap.set(id, {
              id,
              planCode: p.planCode || `PP-${id}`,
              productionDate: p.productionDate || '',
            });
          }
        });
        setPlanChoices(Array.from(uniqueMap.values()));
      } catch (err) {
        console.error('Failed to load plate waste filter dropdowns:', err);
      }
    };
    loadDropdowns();
    return () => {
      isMounted = false;
    };
  }, []);

  const orgOptions = useMemo(() => {
    const raw = scopeOutlets && scopeOutlets.length > 0 ? scopeOutlets : scopeUnits || [];
    return [
      { value: '', label: 'All Organizations' },
      ...raw.map((u) => ({
        value: String(u.id),
        label: u.name || u.companyNameEnglish || u.companyName || `Org #${u.id}`,
      })),
    ];
  }, [scopeOutlets, scopeUnits]);

  const subOutletFilterOptions = useMemo(() => {
    const list = Array.isArray(scopeSubOutlets) ? scopeSubOutlets : [];
    const filtered = organizationId
      ? list.filter(
          (su) =>
            String(su.organizationId ?? su.orgId ?? su.outletId) ===
            String(organizationId)
        )
      : list;
    return [
      { value: '', label: 'All Outlets' },
      ...filtered.map((su) => ({
        value: String(su.id),
        label: su.subOutletName || su.name || su.locationName || `Outlet #${su.id}`,
      })),
    ];
  }, [scopeSubOutlets, organizationId]);

  const mealTypeOptions = useMemo(
    () => [
      { value: '', label: 'All Meal Types' },
      ...mealTypes.map((mt) => ({
        value: String(mt.id),
        label: mt.name || mt.mealTypeName || `Meal #${mt.id}`,
      })),
    ],
    [mealTypes]
  );

  const planOptions = useMemo(() => {
    const map = new Map();
    planChoices.forEach((p) => map.set(String(p.id), p));
    records.forEach((r) => {
      const id = Number(r.productionPlanId ?? 0);
      if (id > 0 && !map.has(String(id))) {
        map.set(String(id), {
          id,
          planCode: r.planCode || `PP-${id}`,
          productionDate: r.recordingDate || r.productionDate || '',
        });
      }
    });
    return [
      { value: '', label: 'All Production Plans' },
      ...Array.from(map.values()).map((p) => ({
        value: String(p.id),
        label: p.productionDate ? `${p.planCode} (${formatDateDot(p.productionDate)})` : p.planCode,
      })),
    ];
  }, [planChoices, records]);

  const fetchList = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const activeSort = sorting[0] || { id: 'recordingDate', desc: true };
      const payload = {
        page: pageIndex,
        size: pageSize,
        sortBy: activeSort.id || 'recordingDate',
        sortDirection: activeSort.desc ? 'DESC' : 'ASC',
      };

      if (organizationId && Number(organizationId) > 0) {
        payload.organizationId = Number(organizationId);
      }
      if (subOutletId && Number(subOutletId) > 0) {
        payload.subOutletId = Number(subOutletId);
      }
      if (productionPlanId && Number(productionPlanId) > 0) {
        payload.productionPlanId = Number(productionPlanId);
      }
      if (mealTypeId && Number(mealTypeId) > 0) {
        payload.mealTypeId = Number(mealTypeId);
      }
      if (fromDate) {
        payload.fromDate = fromDate;
      }
      if (toDate) {
        payload.toDate = toDate;
      }
      if (statusFilter && statusFilter !== 'All Status') {
        payload.status = statusFilter;
      }

      const res = await getAllPlateWastes(payload);
      if (reqId !== requestIdRef.current) return;

      if (!isApiSuccess(res)) {
        setError(getApiMessage(res, null, 'Failed to load plate waste register.'));
        setRecords([]);
        setTotalCount(0);
        return;
      }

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
      if (reqId !== requestIdRef.current) return;
      console.error('Failed to load plate waste list:', err);
      setRecords([]);
      setTotalCount(0);
      setError(getApiMessage(null, err, 'Network error while loading plate waste register.'));
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [
    pageIndex,
    pageSize,
    sorting,
    organizationId,
    subOutletId,
    productionPlanId,
    mealTypeId,
    fromDate,
    toDate,
    statusFilter,
  ]);

  useEffect(() => {
    if (!scopeLoading) {
      fetchList();
    }
  }, [fetchList, scopeLoading]);

  const displayedRecords = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => {
      const wasteNo = String(
        r.plateWasteCode || r.wasteNo || r.plateWasteId || r.id || ''
      ).toLowerCase();
      const plan = String(r.planCode || r.productionPlanId || '').toLowerCase();
      const outlet = String(
        r.subOutletName || r.subLocationName || r.organizationName || ''
      ).toLowerCase();
      const recordedBy = String(r.recordedBy || r.createdByName || r.userName || '').toLowerCase();
      return (
        wasteNo.includes(q) ||
        plan.includes(q) ||
        outlet.includes(q) ||
        recordedBy.includes(q)
      );
    });
  }, [records, searchQuery]);

  const handleOpenRow = useCallback(
    (row, mode = 'edit') => {
      const recordId = Number(row?.id ?? 0);
      const plateWasteId = Number(row?.plateWasteId ?? row?.id ?? 0);
      const targetPath =
        mode === 'view'
          ? '/production/plate-waste/view'
          : '/production/plate-waste/create';

      navigate(targetPath, {
        state: {
          mode,
          id: recordId,
          plateWasteId,
          productionPlanId: Number(row?.productionPlanId || 0),
          mealTypeId: Number(row?.mealTypeId || 0),
          organizationId: Number(row?.organizationId || row?.outletId || 0),
          subOutletId: row?.subOutletId ? Number(row.subOutletId) : 0,
          subLocationId: row?.subLocationId ? Number(row.subLocationId) : 0,
          planCode: row?.planCode || '',
          mealTypeName: row?.mealTypeName || '',
          organizationName: row?.organizationName || '',
          subOutletName: row?.subOutletName || '',
          subLocationName: row?.subLocationName || '',
          status: row?.status || '',
        },
      });
    },
    [navigate]
  );

  const handleResetFilters = () => {
    setSearchInput('');
    setFilters(INITIAL_FILTERS);
  };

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
          <span className="block text-xs text-gray-500 py-1.5">
            {String(pageIndex * pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 46,
      },
      {
        id: 'plateWasteId',
        accessorFn: (row) => row.plateWasteCode || row.wasteNo || row.plateWasteId || row.id,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Waste No."
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const refId = r.plateWasteId || r.id;
          const label =
            r.plateWasteCode || r.wasteNo || (refId ? `PW-${refId}` : '—');
          const rawStatus = String(r.status || 'DRAFT').trim().toUpperCase();
          const isLocked =
            rawStatus === 'SUBMITTED' ||
            rawStatus === 'COMPLETED' ||
            rawStatus === 'APPROVED';
          return (
            <button
              type="button"
              title={label}
              onClick={() => handleOpenRow(r, isLocked ? 'view' : 'edit')}
              className="block max-w-full truncate font-bold text-xs text-[#084E92] hover:underline cursor-pointer text-left"
            >
              {label}
            </button>
          );
        },
        size: 96,
      },
      {
        id: 'recordingDate',
        accessorFn: (row) => row.recordingDate || row.productionDate || row.createdAt,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Date"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-1 text-xs text-slate-800 font-semibold whitespace-nowrap overflow-hidden">
            <Calendar size={12} className="text-slate-400 shrink-0" />
            <span className="truncate">
              {formatDateDot(
                row.original.recordingDate ||
                  row.original.productionDate ||
                  row.original.createdAt
              )}
            </span>
          </div>
        ),
        size: 96,
      },
      {
        id: 'planCode',
        accessorFn: (row) => row.planCode || row.productionPlanId,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Plan Code"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const planId = Number(r.productionPlanId || 0);
          const code = r.planCode || (r.productionPlanId ? `PP-${r.productionPlanId}` : '—');
          if (planId > 0) {
            return (
              <button
                type="button"
                title={code}
                onClick={() =>
                  navigate(`/production/plans/view/${planId}`, {
                    state: { returnTo: '/production/plate-waste' },
                  })
                }
                className="block w-full truncate text-xs font-bold text-[#084E92] hover:underline cursor-pointer text-left bg-transparent border-0 p-0"
              >
                {code}
              </button>
            );
          }
          return (
            <span title={code} className="block truncate text-xs font-semibold text-gray-900">
              {code}
            </span>
          );
        },
        size: 108,
      },
      {
        id: 'subOutletName',
        accessorFn: (row) => row.subOutletName || row.subLocationName || row.organizationName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Outlet"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const primary = r.subOutletName || r.organizationName || '—';
          const secondary = r.subLocationName || (r.subOutletName ? r.organizationName : '');
          return (
            <div className="text-xs min-w-0 overflow-hidden">
              <span title={primary} className="font-semibold text-gray-800 block truncate">
                {primary}
              </span>
              {secondary && (
                <span title={secondary} className="text-[11px] text-slate-400 block truncate">
                  {secondary}
                </span>
              )}
            </div>
          );
        },
        size: 125,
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
          const mtText =
            row.original.mealTypeName ||
            (row.original.mealTypeId ? `Meal #${row.original.mealTypeId}` : '—');
          return (
            <span
              title={mtText}
              className="block text-xs font-medium text-gray-800 truncate"
            >
              {mtText}
            </span>
          );
        },
        size: 112,
      },
      {
        id: 'totalPlateWasteKg',
        accessorFn: (row) => row.totalPlateWasteKg ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Waste Qty"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const qty = Number(r.totalPlateWasteKg ?? 0);
          const pct = r.plateWastePct;
          return (
            <div className="text-xs truncate">
              <span className="font-bold text-rose-600">{qty} kg</span>
              {pct !== null && pct !== undefined && (
                <span className="ml-1 text-[11px] text-slate-400">({pct}%)</span>
              )}
            </div>
          );
        },
        size: 102,
      },
      {
        id: 'totalPaxServed',
        accessorFn: (row) => row.totalPaxServed ?? row.paxPlanned ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Pax"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[11px]"
          />
        ),
        cell: ({ row }) => (
          <span className="block text-xs font-semibold text-slate-800 truncate">
            {row.original.totalPaxServed ?? 0}
          </span>
        ),
        size: 72,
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
          const color =
            rawStatus === 'SUBMITTED' || rawStatus === 'COMPLETED' || rawStatus === 'APPROVED'
              ? 'text-emerald-600'
              : rawStatus === 'DRAFT'
                ? 'text-amber-600'
                : 'text-slate-600';
          return (
            <span
              className={`block text-[11px] font-bold uppercase tracking-wide truncate ${color}`}
            >
              {rawStatus.replace(/_/g, ' ')}
            </span>
          );
        },
        size: 88,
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
          const r = row.original;
          const rawStatus = String(r.status || 'DRAFT').trim().toUpperCase();
          const isSubmitted =
            rawStatus === 'SUBMITTED' || rawStatus === 'COMPLETED' || rawStatus === 'APPROVED';
          return (
            <div className="flex items-center justify-center gap-1 whitespace-nowrap">
              {!isSubmitted && (
                <button
                  type="button"
                  onClick={() => handleOpenRow(r, 'edit')}
                  title="Edit Plate Waste"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
                >
                  <Pencil size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenRow(r, 'view')}
                title="View Plate Waste"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-slate-100 transition cursor-pointer"
              >
                <Eye size={15} />
              </button>
            </div>
          );
        },
        size: 75,
        enableSorting: false,
      },
    ],
    [pageIndex, pageSize, navigate, handleOpenRow]
  );

  const pagination = useMemo(() => ({ pageIndex, pageSize }), [pageIndex, pageSize]);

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
    data: displayedRecords,
    columns,
    state: { pagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: (updater) => {
      setSorting((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return next.length > 0 ? next : [{ id: 'recordingDate', desc: true }];
      });
    },
    manualPagination: true,
    manualSorting: true,
    rowCount: totalCount,
    pageCount: Math.ceil(totalCount / pageSize) || 1,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <Container>
      <div className="pt-2 pb-12 mx-auto space-y-4">
        <PageHeader
          title="Plate Waste"
          description=""
          actions={
            <HeaderActionButton
              to="/production/plate-waste/create"
              icon={Plus}
              label="New Plate Waste"
            />
          }
        />

        <PageErrorAlert
          error={scopeError || error}
          onRetry={() => {
            if (scopeError) {
              retryScope?.();
            } else {
              fetchList();
            }
          }}
          className="my-2"
        />

        {/* Filter Bar (no outer border container to avoid double borders) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Search
            </label>
            <SearchBar
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onClear={() => {
                setSearchInput('');
                setFilters((prev) => ({ ...prev, searchQuery: '', page: 0 }));
              }}
              placeholder="Search waste no, plan, outlet..."
            />
          </div>

          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Organization
            </label>
            <SearchableSelect
              name="organizationId"
              value={organizationId}
              onChange={(e) => {
                const val = e?.target?.value ?? e?.value ?? '';
                setFilters((prev) => ({
                  ...prev,
                  organizationId: val,
                  subOutletId: '',
                  page: 0,
                }));
              }}
              options={orgOptions}
              placeholder="All Organizations"
              isClearable={true}
            />
          </div>

          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Outlet / Sub-Unit
            </label>
            <SearchableSelect
              name="subOutletId"
              value={subOutletId}
              onChange={(e) => {
                const val = e?.target?.value ?? e?.value ?? '';
                setFilters((prev) => ({ ...prev, subOutletId: val, page: 0 }));
              }}
              options={subOutletFilterOptions}
              placeholder="All Outlets"
              isClearable={true}
            />
          </div>

          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Production Plan
            </label>
            <SearchableSelect
              name="productionPlanId"
              value={productionPlanId}
              onChange={(e) => {
                const val = e?.target?.value ?? e?.value ?? '';
                setFilters((prev) => ({ ...prev, productionPlanId: val, page: 0 }));
              }}
              options={planOptions}
              placeholder="All Production Plans"
              isClearable={true}
            />
          </div>

          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Meal Type
            </label>
            <SearchableSelect
              name="mealTypeId"
              value={mealTypeId}
              onChange={(e) => {
                const val = e?.target?.value ?? e?.value ?? '';
                setFilters((prev) => ({ ...prev, mealTypeId: val, page: 0 }));
              }}
              options={mealTypeOptions}
              placeholder="All Meal Types"
              isClearable={true}
            />
          </div>

          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  fromDate: e.target.value,
                  toDate:
                    prev.toDate && e.target.value && e.target.value > prev.toDate
                      ? ''
                      : prev.toDate,
                  page: 0,
                }))
              }
              className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-medium text-slate-900 focus:border-[#084E92] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  toDate: e.target.value,
                  page: 0,
                }))
              }
              className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-medium text-slate-900 focus:border-[#084E92] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Status
            </label>
            <div className="flex items-center gap-2">
              <Select
                value={statusFilter}
                onValueChange={(val) =>
                  setFilters((prev) => ({ ...prev, status: val, page: 0 }))
                }
              >
                <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl bg-white text-xs">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All Status" className="text-xs">
                    All Status
                  </SelectItem>
                  <SelectItem value="DRAFT" className="text-xs">
                    Draft
                  </SelectItem>
                  <SelectItem value="SUBMITTED" className="text-xs">
                    Submitted
                  </SelectItem>
                </SelectContent>
              </Select>
              <button
                type="button"
                onClick={handleResetFilters}
                title="Reset Filters"
                className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-xl border border-[#C3C6D1] bg-white text-slate-600 hover:bg-slate-50 hover:text-[#084E92] transition cursor-pointer"
              >
                <RotateCw size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* DataGrid Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin text-[#084E92]" />
              Loading plate waste records...
            </div>
          ) : displayedRecords.length === 0 ? (
            <div className="py-16 text-center space-y-2 text-slate-400">
              <Trash2 size={32} className="mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">
                No Plate Waste Records Found
              </p>
              <p className="text-xs">
                Try adjusting your filters or record a new plate waste entry.
              </p>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalCount}
              className="rounded-2xl"
              tableLayout={{
                width: 'fixed',
                dense: true,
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

export default PlateWasteRegister;
