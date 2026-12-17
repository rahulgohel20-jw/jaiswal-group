import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ArrowRightLeft,
  Calendar,
  ClipboardCheck,
  Eye,
  Loader2,
  Pencil,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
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
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { useModuleState } from '@/hooks/useModuleState';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import {
  getAllMealTypes,
  getAllProductionExecutions,
} from '@/services/apiServices';
import { fetchShiftClosing, fetchShiftClosingList } from './shiftClosingApi';

const isApiSuccess = (res) => {
  const body = res?.data;
  if (!body) return false;
  if (body.status !== undefined) {
    return String(body.status).toUpperCase() === 'SUCCESS';
  }
  if (body.success !== undefined) {
    return Boolean(body.success);
  }
  return res.status >= 200 && res.status < 300;
};

const formatDateDot = (d) => {
  if (!d) return '—';
  const str = String(d).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return str;
};

const INITIAL_FILTERS = {
  organizationId: '',
  subOutletId: '',
  productionPlanId: '',
  mealTypeId: '',
  productionDate: '',
  fromDate: '',
  toDate: '',
  status: 'All Status',
  page: 0,
  pageSize: 10,
};

const CHILD_ROUTES = [
  '/production/shift-closing/entry',
  '/production/shift-closing/view',
];

export const ShiftClosingList = () => {
  const navigate = useNavigate();
  const {
    loading: scopeLoading,
    error: scopeError,
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
    effectiveOutletId,
    selfOrg,
    retry: retryScope,
  } = useOrgScope();

  const [filters, setFilters] = useModuleState(
    'SHIFT_CLOSING_LISTING',
    INITIAL_FILTERS,
    CHILD_ROUTES
  );

  const {
    organizationId,
    subOutletId,
    productionPlanId,
    mealTypeId,
    productionDate,
    fromDate,
    toDate,
    status: statusFilter,
    page: pageIndex,
    pageSize,
  } = filters;

  const [mealTypes, setMealTypes] = useState([]);
  const [planChoices, setPlanChoices] = useState([]);
  const [sorting, setSorting] = useState([{ id: 'closingDate', desc: true }]);
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [error, setError] = useState(null);
  const [openingRowKey, setOpeningRowKey] = useState(null);

  const requestIdRef = useRef(0);

  // Load Meal Types & Production Plans for dropdowns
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
              organizationId: Number(p.organizationId || p.outletId || 0),
              organizationName: p.organizationName || p.outletName || '',
              subOutletId: Number(p.subOutletId || 0),
              subOutletName: p.subOutletName || '',
            });
          }
        });
        setPlanChoices(Array.from(uniqueMap.values()));
      } catch (err) {
        console.error('Failed to load shift closing dropdowns:', err);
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

  const buildSubOutletOptions = useCallback(
    (selectedOrgId, emptyLabel = 'All Sub-Outlets') => {
      const list = Array.isArray(scopeSubOutlets) ? scopeSubOutlets : [];
      const filtered = selectedOrgId
        ? list.filter(
          (su) =>
            String(su.organizationId ?? su.orgId ?? su.outletId) ===
            String(selectedOrgId)
        )
        : list;
      return [
        { value: '', label: emptyLabel },
        ...filtered.map((su) => ({
          value: String(su.id),
          label: su.subOutletName || su.name || su.locationName || `Outlet #${su.id}`,
        })),
      ];
    },
    [scopeSubOutlets]
  );

  const subOutletFilterOptions = useMemo(
    () => buildSubOutletOptions(organizationId, 'All Outlets'),
    [buildSubOutletOptions, organizationId]
  );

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
          productionDate: r.productionDate || r.closingDate || '',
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
      const activeSort = sorting[0] || { id: 'closingDate', desc: true };
      const payload = {
        page: pageIndex,
        size: pageSize,
        sortBy: activeSort.id || 'closingDate',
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
      if (productionDate) {
        payload.productionDate = productionDate;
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

      const res = await fetchShiftClosingList(payload);
      if (reqId !== requestIdRef.current) return;

      if (!isApiSuccess(res)) {
        const msg =
          res?.data?.message ||
          res?.data?.msg ||
          'Failed to load shift closing history.';
        setError(msg);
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
      console.error('Failed to load shift closing history:', err);
      setRecords([]);
      setTotalCount(0);
      setError(
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        err?.message ||
        'Network error while loading shift closing history.'
      );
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
    productionDate,
    fromDate,
    toDate,
    statusFilter,
  ]);

  useEffect(() => {
    if (!scopeLoading) {
      fetchList();
    }
  }, [fetchList, scopeLoading]);

  const getRowActionKey = useCallback(
    (r) =>
      `${r?.id ?? 0}-${r?.shiftClosingId ?? 0}-${r?.productionPlanId ?? 0}-${r?.mealTypeId ?? 0}`,
    []
  );

  const handleOpenRow = useCallback(
    async (row, targetMode) => {
      if (openingRowKey) return;

      const resolvedMode =
        targetMode ||
        (String(row?.status || '').toUpperCase() === 'CLOSED' ? 'view' : 'edit');

      const hasExplicitPlanId =
        row?.productionPlanId !== undefined &&
        row?.productionPlanId !== null &&
        Number(row.productionPlanId) > 0;
      const resolvedPlanId = Number(row?.productionPlanId || row?.id || 0);
      const resolvedId = Number(
        hasExplicitPlanId ? (row?.id ?? row?.shiftClosingId ?? 0) : (row?.shiftClosingId ?? 0)
      );
      const resolvedShiftClosingId = Number(
        row?.shiftClosingId ?? (hasExplicitPlanId ? (row?.id ?? 0) : 0)
      );
      const matchedPlan = planChoices.find((p) => Number(p.id) === resolvedPlanId);

      // Resolve mealTypeId cleanly even if row has multiple comma-separated mealTypeNames or only mealTypeIds
      let resolvedMealTypeId = Number(
        row?.mealTypeId ||
          row?.mealType?.id ||
          (Array.isArray(row?.mealTypeIds) ? row.mealTypeIds[0] : 0) ||
          0
      );
      let resolvedMealTypeName = row?.mealTypeName || '';

      if (!resolvedMealTypeId && row?.mealTypeName) {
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
            resolvedMealTypeName = mtMatch.name || mtMatch.mealTypeName || namePart;
            break;
          }
        }
      }
      if (!resolvedMealTypeId && mealTypeId && Number(mealTypeId) > 0) {
        resolvedMealTypeId = Number(mealTypeId);
      }
      if (!resolvedMealTypeId && mealTypes.length > 0 && mealTypes[0]?.id) {
        resolvedMealTypeId = Number(mealTypes[0].id);
        resolvedMealTypeName =
          resolvedMealTypeName || mealTypes[0].name || mealTypes[0].mealTypeName || '';
      }

      const resolvedOrgId = Number(
        row?.organizationId ||
          row?.orgId ||
          row?.outletId ||
          matchedPlan?.organizationId ||
          organizationId ||
          effectiveOutletId ||
          selfOrg?.id ||
          getOrgIdFromToken() ||
          0
      );

      const resolvedSubOutletId = Number(
        row?.subOutletId || matchedPlan?.subOutletId || subOutletId || 0
      );

      if (
        !resolvedId &&
        !resolvedShiftClosingId &&
        (!resolvedPlanId || !resolvedMealTypeId || !resolvedOrgId)
      ) {
        notify.warning('Missing plan, meal type, or organization context on this row.');
        return;
      }

      const rowKey = getRowActionKey(row);
      setOpeningRowKey(rowKey);

      try {
        const res = await fetchShiftClosing({
          id: resolvedId,
          mealTypeId: resolvedMealTypeId,
          organizationId: resolvedOrgId,
          productionPlanId: resolvedPlanId,
          shiftClosingId: resolvedShiftClosingId,
          subOutletId: resolvedSubOutletId > 0 ? resolvedSubOutletId : 0,
        });

        if (!isApiSuccess(res)) {
          notify.error(
            res?.data?.message ||
              res?.data?.msg ||
              'Failed to load shift closing details.'
          );
          return;
        }

        const data = res?.data?.data ?? res?.data ?? {};
        const finalPlanId = Number(data.productionPlanId || resolvedPlanId || 0);
        const finalMealTypeId = Number(data.mealTypeId || resolvedMealTypeId || 0);
        const finalOrgId = Number(data.organizationId || resolvedOrgId || 0);
        const finalSubOutletId = Number(data.subOutletId ?? resolvedSubOutletId ?? 0);
        const finalId = Number(data.id ?? resolvedId ?? 0);
        const finalShiftClosingId = Number(
          data.shiftClosingId ?? data.id ?? resolvedShiftClosingId ?? 0
        );

        const targetPath =
          resolvedMode === 'view'
            ? '/production/shift-closing/view'
            : '/production/shift-closing/entry';

        navigate(targetPath, {
          state: {
            id: finalId,
            shiftClosingId: finalShiftClosingId,
            productionPlanId: finalPlanId,
            mealTypeId: finalMealTypeId,
            organizationId: finalOrgId,
            subOutletId: finalSubOutletId > 0 ? finalSubOutletId : 0,
            planCode:
              data.planCode ||
              row.planCode ||
              matchedPlan?.planCode ||
              (finalPlanId ? `PP-${finalPlanId}` : ''),
            mealTypeName:
              data.mealTypeName ||
              resolvedMealTypeName ||
              (finalMealTypeId ? `Meal #${finalMealTypeId}` : ''),
            organizationName:
              data.organizationName ||
              row.organizationName ||
              matchedPlan?.organizationName ||
              '',
            subOutletName:
              data.subOutletName ||
              row.subOutletName ||
              matchedPlan?.subOutletName ||
              '',
            prefetchedData: data,
          },
        });
      } catch (err) {
        console.error('Failed to fetch shift closing details:', err);
        notify.error(
          err?.response?.data?.message ||
            err?.response?.data?.msg ||
            err?.message ||
            'Failed to load shift closing details.'
        );
      } finally {
        setOpeningRowKey(null);
      }
    },
    [
      openingRowKey,
      getRowActionKey,
      navigate,
      planChoices,
      mealTypes,
      mealTypeId,
      organizationId,
      effectiveOutletId,
      selfOrg?.id,
      subOutletId,
    ]
  );

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="S.NO"
            column={column}
            className="py-4 text-xs uppercase text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="block px-2 text-xs text-gray-500 py-2">
            {String(pageIndex * pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 50,
      },
      {
        id: 'planCode',
        accessorFn: (row) => row.planCode,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Plan Code"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const isClosed = String(r.status || '').toUpperCase() === 'CLOSED';
          return (
            <button
              type="button"
              onClick={() => handleOpenRow(r, isClosed ? 'view' : 'edit')}
              className="px-2 font-bold text-xs text-[#084E92] hover:underline cursor-pointer text-left whitespace-nowrap"
            >
              {r.planCode || (r.productionPlanId ? `PP-${r.productionPlanId}` : '—')}
            </button>
          );
        },
        size: 115,
      },
      {
        id: 'closingDate',
        accessorFn: (row) => row.closingDate || row.productionDate,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Closing Date"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <div className="px-2 flex items-center gap-1.5 text-xs text-slate-800 font-semibold whitespace-nowrap">
            <Calendar size={13} className="text-slate-400 shrink-0" />
            <span>
              {formatDateDot(row.original.closingDate || row.original.productionDate)}
            </span>
          </div>
        ),
        size: 110,
      },
      {
        id: 'mealTypeName',
        accessorFn: (row) => row.mealTypeName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Meal Type"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const mtText =
            row.original.mealTypeName ||
            (row.original.mealTypeId ? `Meal #${row.original.mealTypeId}` : '—');
          return (
            <span
              title={mtText}
              className="block px-2 text-xs font-medium text-gray-800 truncate"
            >
              {mtText}
            </span>
          );
        },
        size: 120,
      },
      {
        id: 'subOutletName',
        accessorFn: (row) => row.subOutletName || row.organizationName,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Outlet"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="px-2 text-xs">
              <span className="font-semibold text-gray-800 block truncate">
                {r.subOutletName || r.organizationName || '—'}
              </span>
              {r.subOutletName && r.organizationName && (
                <span className="text-[11px] text-slate-400 block truncate">
                  {r.organizationName}
                </span>
              )}
            </div>
          );
        },
        size: 120,
      },
      {
        id: 'totalActualPax',
        accessorFn: (row) => row.totalActualPax ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Actual Pax"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => (
          <span className="block px-2 text-xs font-bold text-slate-800">
            {row.original.totalActualPax ?? 0}
          </span>
        ),
        size: 90,
      },
      {
        id: 'totalClosingQty',
        accessorFn: (row) => row.totalClosingQty ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Leftover Qty"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const qty = row.original.totalClosingQty;
          return (
            <span className="block px-2 text-xs font-semibold text-slate-800">
              {qty !== null && qty !== undefined ? Number(qty).toFixed(3) : '—'}
            </span>
          );
        },
        size: 100,
      },
      {
        id: 'consumptionPct',
        accessorFn: (row) => row.consumptionPct ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Consumption %"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const pct = row.original.consumptionPct;
          return (
            <span className="block px-2 text-xs font-bold text-[#084E92]">
              {pct !== null && pct !== undefined ? `${Number(pct).toFixed(2)}%` : '—'}
            </span>
          );
        },
        size: 115,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Status"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-xs"
          />
        ),
        cell: ({ row }) => {
          const rawStatus = String(row.original.status || 'DRAFT').toUpperCase();
          const color =
            rawStatus === 'CLOSED' || rawStatus === 'COMPLETED'
              ? 'text-emerald-600'
              : rawStatus === 'DRAFT' || rawStatus === 'PENDING'
                ? 'text-amber-600'
                : 'text-slate-600';
          return (
            <span className={`block px-2 text-xs font-bold uppercase tracking-wider whitespace-nowrap ${color}`}>
              {rawStatus.replace(/_/g, ' ')}
            </span>
          );
        },
        size: 90,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Actions"
            column={column}
            className="py-4 uppercase text-[#43474F] font-semibold text-center"
          />
        ),
        cell: ({ row }) => {
          const statusNorm = String(row.original.status || '').toUpperCase();
          const isClosed = statusNorm === 'CLOSED';
          const isRowLoading = openingRowKey === getRowActionKey(row.original);
          return (
            <div className="flex items-center justify-center gap-1 px-2 whitespace-nowrap">
              {!isClosed && (
                <button
                  type="button"
                  disabled={Boolean(openingRowKey)}
                  onClick={() => handleOpenRow(row.original, 'edit')}
                  title="Edit Shift Closing"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer disabled:opacity-50"
                >
                  {isRowLoading ? (
                    <Loader2 size={15} className="animate-spin text-[#084E92]" />
                  ) : (
                    <Pencil size={15} />
                  )}
                </button>
              )}
              <button
                type="button"
                disabled={Boolean(openingRowKey)}
                onClick={() => handleOpenRow(row.original, 'view')}
                title="View Shift Closing"
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#084E92] hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
              >
                {isRowLoading ? (
                  <Loader2 size={15} className="animate-spin text-[#084E92]" />
                ) : (
                  <Eye size={16} />
                )}
              </button>
            </div>
          );
        },
        size: 70,
        enableSorting: false,
      },
    ],
    [pageIndex, pageSize, handleOpenRow, openingRowKey, getRowActionKey]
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
    onSortingChange: (updater) => {
      setSorting((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return next.length > 0 ? next : [{ id: 'closingDate', desc: true }];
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
      <div className="pt-2 pb-6 mx-auto space-y-4">
        <PageHeader
          title="Shift Closing"
          description=""
          actions={
            <button
              type="button"
              onClick={() =>
                navigate('/production/leftover-transfer', {
                  state: {
                    organizationId: organizationId || undefined,
                    subOutletId: subOutletId || undefined,
                  },
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer"
            >
              <ArrowRightLeft size={14} />
              Leftover Food Transfer
            </button>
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

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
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
                setFilters((prev) => ({
                  ...prev,
                  productionPlanId: val,
                  page: 0,
                }));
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
              Production Date
            </label>
            <input
              type="date"
              value={productionDate}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  productionDate: e.target.value,
                  page: 0,
                }))
              }
              className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-medium text-slate-900 focus:border-[#084E92] focus:outline-none"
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
                <SelectItem value="CLOSED" className="text-xs">
                  Closed
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin text-[#084E92]" />
              Loading shift closing records...
            </div>
          ) : records.length === 0 ? (
            <div className="py-16 text-center space-y-2 text-slate-400">
              <ClipboardCheck size={32} className="mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">
                No Shift Closing Records Found
              </p>
              <p className="text-xs">
                Try adjusting your filters to view shift closing records.
              </p>
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalCount}
              className="rounded-2xl"
              tableLayout={{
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

export default ShiftClosingList;

