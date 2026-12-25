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
  Search,
  Send,
  Truck,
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
import {
  getTransferList,
  getAllMealTypes,
  normalizeStockTransferReferenceType,
} from '@/services/apiServices';
import {
  extractTransferShiftMeta,
  OriginatingShiftCell,
} from '@/pages/inventory/stock-transfer/itemTypeUtils';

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

const formatDateDisplay = (d) => {
  if (!d) return '—';
  const str = String(d).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return str;
};

const getStatusColorClass = (status) => {
  const norm = String(status || '').toUpperCase().replace(/[\s-]/g, '_');
  if (['COMPLETED', 'CONFIRMED', 'APPROVED', 'DISPATCHED'].includes(norm)) {
    return 'text-emerald-600';
  }
  if (['IN_PROGRESS', 'IN_TRANSIT', 'READY_TO_DISPATCH'].includes(norm)) {
    return 'text-[#084E92]';
  }
  if (['PENDING', 'PENDING_ISSUE', 'DRAFT', 'DRAFT_PR'].includes(norm)) {
    return 'text-amber-600';
  }
  if (['CANCELLED', 'REJECTED'].includes(norm)) {
    return 'text-rose-600';
  }
  return 'text-slate-600';
};

const VALID_TRANSFER_STATUSES = new Set([
  'All Status',
  'PENDING',
  'APPROVED',
  'IN_TRANSIT',
  'REJECTED',
  'CLOSED',
]);

const INITIAL_FILTERS = {
  search: '',
  referenceType: 'PRODUCTION_PLAN',
  productionPlanId: '',
  dispatchDate: '',
  mealTypeId: '',
  sourceKitchenLocationId: '',
  destinationOrganizationId: '',
  destinationSubOutletId: '',
  destinationLocationId: '',
  status: 'All Status',
  page: 0,
  pageSize: 10,
};

const CHILD_ROUTES = [
  '/production/transfers/:stockTransferId',
  '/production/plans/view',
  '/inventory/stock-transfer-detail/:id',
  '/inventory/stock-transfer-request',
];

export const FoodTransferListing = () => {
  const navigate = useNavigate();
  const {
    loading: scopeLoading,
    error: scopeError,
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
    subLocations,
    retry: retryScope,
  } = useOrgScope();

  const [filters, setFilters] = useModuleState(
    'FOOD_TRANSFER_DISPATCH_LISTING',
    INITIAL_FILTERS,
    CHILD_ROUTES
  );

  const {
    search,
    referenceType = 'PRODUCTION_PLAN',
    productionPlanId,
    dispatchDate,
    mealTypeId,
    sourceKitchenLocationId,
    destinationOrganizationId,
    destinationSubOutletId,
    destinationLocationId,
    status: rawStatusFilter,
    page: pageIndex,
    pageSize,
  } = filters;

  const statusFilter = VALID_TRANSFER_STATUSES.has(rawStatusFilter)
    ? rawStatusFilter
    : 'All Status';

  const [searchInput, setSearchInput] = useState(search);
  const [mealTypes, setMealTypes] = useState([]);
  const [sorting, setSorting] = useState([{ id: 'createdAt', desc: true }]);
  const [loading, setLoading] = useState(false);
  const [dispatches, setDispatches] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [error, setError] = useState(null);

  const requestIdRef = useRef(0);

  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== search) {
        setFilters((prev) => ({
          ...prev,
          search: searchInput,
          page: 0,
        }));
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput, search, setFilters]);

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

  const kitchenLocationOptions = useMemo(() => {
    const list = Array.isArray(subLocations) ? subLocations : [];
    return [
      { value: '', label: 'All Locations' },
      ...list.map((loc) => ({
        value: String(loc.id),
        label: loc.name || loc.subLocationName || loc.locationName || `Location #${loc.id}`,
      })),
    ];
  }, [subLocations]);

  const orgOptions = useMemo(() => {
    const raw = scopeOutlets && scopeOutlets.length > 0 ? scopeOutlets : scopeUnits || [];
    return [
      { value: '', label: 'All Units / Outlets' },
      ...raw.map((u) => ({
        value: String(u.id),
        label: u.name || u.companyNameEnglish || u.companyName || `Unit #${u.id}`,
      })),
    ];
  }, [scopeOutlets, scopeUnits]);

  const subOutletOptions = useMemo(() => {
    const list = Array.isArray(scopeSubOutlets) ? scopeSubOutlets : [];
    const filtered = destinationOrganizationId
      ? list.filter(
          (su) =>
            String(su.organizationId ?? su.orgId ?? su.outletId) ===
            String(destinationOrganizationId)
        )
      : list;
    return [
      { value: '', label: 'All Sub-Outlets' },
      ...filtered.map((su) => ({
        value: String(su.id),
        label: su.subOutletName || su.name || su.locationName || `Sub-Unit #${su.id}`,
      })),
    ];
  }, [scopeSubOutlets, destinationOrganizationId]);

  const fetchDispatches = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const activeSort = sorting[0] || { id: 'createdAt', desc: true };
      const params = {
        page: pageIndex,
        size: pageSize,
        sortBy: activeSort.id || 'createdAt',
        sortDirection: activeSort.desc ? 'DESC' : 'ASC',
      };
      if (referenceType === 'FINISHED_FOOD') {
        params.itemType = 'FINISHED_FOOD';
      } else {
        params.referenceType = referenceType || 'PRODUCTION_PLAN';
      }

      if (search && search.trim() !== '') {
        params.search = search.trim();
      }
      if (productionPlanId && String(productionPlanId).trim() !== '') {
        const parsedPlanId = Number(productionPlanId);
        if (!Number.isNaN(parsedPlanId) && parsedPlanId > 0) {
          params.productionPlanId = parsedPlanId;
        }
      }
      if (dispatchDate) {
        params.dispatchDate = dispatchDate;
      }
      if (mealTypeId && Number(mealTypeId) > 0) {
        if (referenceType === 'LEFTOVER_TRANSFER' || referenceType === 'FINISHED_FOOD') {
          params.originatingMealTypeId = Number(mealTypeId);
        } else {
          params.mealTypeId = Number(mealTypeId);
        }
      }
      if (sourceKitchenLocationId && Number(sourceKitchenLocationId) > 0) {
        params.fromSubLocationId = Number(sourceKitchenLocationId);
      }
      if (destinationOrganizationId && Number(destinationOrganizationId) > 0) {
        params.toOrganizationId = Number(destinationOrganizationId);
      }
      if (destinationSubOutletId && Number(destinationSubOutletId) > 0) {
        params.toSubOutletId = Number(destinationSubOutletId);
      }
      if (destinationLocationId && Number(destinationLocationId) > 0) {
        params.toSubLocationId = Number(destinationLocationId);
      }
      if (statusFilter && statusFilter !== 'All Status') {
        params.status = statusFilter;
      }

      const res = await getTransferList(params);
      if (reqId !== requestIdRef.current) return;

      if (!isApiSuccess(res)) {
        const msg =
          res?.data?.message ||
          res?.data?.msg ||
          'Failed to load dispatch list.';
        setError(msg);
        setDispatches([]);
        setTotalCount(0);
        return;
      }

      const bodyObj =
        res?.data?.data && typeof res.data.data === 'object' && !Array.isArray(res.data.data)
          ? res.data.data
          : res?.data || {};
      const data = res?.data?.data ?? res?.data ?? {};
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data.content)
          ? data.content
          : Array.isArray(data.items)
            ? data.items
            : Array.isArray(res?.data?.content)
              ? res.data.content
              : [];
      const total = Number(
        bodyObj?.totalElements ??
          bodyObj?.totalRecords ??
          bodyObj?.totalCount ??
          bodyObj?.total ??
          res?.data?.totalElements ??
          res?.data?.totalRecords ??
          res?.data?.totalCount ??
          res?.data?.total ??
          list.length
      );

      setDispatches(list);
      setTotalCount(total);
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      console.error('Failed to load dispatches:', err);
      setDispatches([]);
      setTotalCount(0);
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          err?.message ||
          'Failed to load food dispatch list.'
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
    search,
    referenceType,
    productionPlanId,
    dispatchDate,
    mealTypeId,
    sourceKitchenLocationId,
    destinationOrganizationId,
    destinationSubOutletId,
    destinationLocationId,
    statusFilter,
  ]);

  useEffect(() => {
    if (!scopeLoading) {
      fetchDispatches();
    }
  }, [fetchDispatches, scopeLoading]);

  const handleApplyFilters = () => {
    setFilters((prev) => ({
      ...prev,
      search: searchInput.trim(),
      page: 0,
    }));
  };

  const handleOpenDispatch = useCallback(
    (row) => {
      const targetId = row?.stockTransferRequestId ?? row?.stockTransferId ?? row?.id;
      if (!targetId) return;
      navigate(`/inventory/stock-transfer-detail/${targetId}`, {
        state: {
          from: '/production/transfers',
          stockTransferId: Number(targetId),
          dispatchSummary: row,
        },
      });
    },
    [navigate]
  );

  const handleDispatchTransfer = useCallback(
    (row) => {
      const targetId = row?.stockTransferRequestId ?? row?.stockTransferId ?? row?.id;
      if (!targetId) return;
      navigate(`/inventory/stock-transfer-request?id=${targetId}&mode=dispatch`, {
        state: {
          ...(row?.raw || row),
          from: '/production/transfers',
        },
      });
    },
    [navigate]
  );

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="#"
            column={column}
            className="py-2.5 text-[10.5px] uppercase text-[#43474F] font-semibold"
          />
        ),
        cell: ({ row }) => (
          <span className="block text-xs text-gray-500 py-1.5 whitespace-nowrap">
            {String(pageIndex * pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        enableSorting: false,
        size: 34,
      },
      {
        id: 'transferCode',
        accessorFn: (row) =>
          row.transferCode || row.code || row.transferNumber || row.transferNo || row.stockTransferId || row.id,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Transfer Code"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const transferLabel =
            r.transferCode ||
            r.code ||
            r.transferNumber ||
            r.transferNo ||
            r.dispatchNumber ||
            `STR-${r.stockTransferRequestId ?? r.stockTransferId ?? r.id}`;
          return (
            <button
              type="button"
              title={transferLabel}
              onClick={() => handleOpenDispatch(r)}
              className="block max-w-[115px] truncate whitespace-nowrap font-bold text-xs text-[#084E92] hover:underline cursor-pointer text-left bg-transparent border-0 p-0"
            >
              {transferLabel}
            </button>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 120,
      },
      {
        id: 'transferDate',
        accessorFn: (row) => row.transferDate || row.dispatchDate || row.productionDate,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Date"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const dateText = formatDateDisplay(
            r.transferDate || r.dispatchDate || r.productionDate || r.createdAt
          );
          const tooltipText = r.scheduledDispatchTime
            ? `${dateText} (${r.scheduledDispatchTime})`
            : dateText;
          return (
            <div
              title={tooltipText}
              className="flex items-center gap-1 text-xs text-slate-800 font-semibold whitespace-nowrap overflow-hidden"
            >
              <Calendar size={11} className="text-slate-400 shrink-0" />
              <span className="truncate">{dateText}</span>
            </div>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 88,
      },
      {
        id: 'planCode',
        accessorFn: (row) => row.planCode || row.productionPlanCode || row.referenceCode || row.productionPlanId || row.referenceId,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Plan"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const itemsArr = Array.isArray(r.items)
            ? r.items
            : Array.isArray(r.transferItems)
              ? r.transferItems
              : Array.isArray(r.details)
                ? r.details
                : [];
          const firstPlanItem = itemsArr.find(
            (it) => it?.sourceProductionPlanCode || it?.sourceProductionPlanId
          );
          const planId = Number(
            r.productionPlanId ||
              r.referenceId ||
              firstPlanItem?.sourceProductionPlanId ||
              0
          );
          const planLabel =
            r.planCode ||
            r.productionPlanCode ||
            r.referenceCode ||
            firstPlanItem?.sourceProductionPlanCode ||
            (planId > 0 ? `PP-${planId}` : '—');
          if (planId > 0) {
            return (
              <button
                type="button"
                title={planLabel}
                onClick={() =>
                  navigate(`/production/plans/view/${planId}`, {
                    state: { returnTo: '/production/transfers' },
                  })
                }
                className="block max-w-[85px] truncate whitespace-nowrap text-xs font-bold text-[#084E92] hover:underline cursor-pointer text-left bg-transparent border-0 p-0"
              >
                {planLabel}
              </button>
            );
          }
          return (
            <span
              title={planLabel}
              className="block max-w-[85px] truncate whitespace-nowrap text-xs font-semibold text-slate-900"
            >
              {planLabel}
            </span>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 85,
      },
      {
        id: 'originatingShift',
        accessorFn: (row) => row.originatingShiftsSummary || row.originatingMealTypeName || '',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Orig. Shift"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const itemsArr = Array.isArray(r.items)
            ? r.items
            : Array.isArray(r.transferItems)
              ? r.transferItems
              : Array.isArray(r.details)
                ? r.details
                : [];
          const shiftMeta = extractTransferShiftMeta(r, itemsArr);
          const refType = normalizeStockTransferReferenceType(r.referenceType) || '';
          return (
            <div className="max-w-[95px]">
              <OriginatingShiftCell
                originatingShiftsSummary={shiftMeta.originatingShiftsSummary}
                originatingMealTypeName={shiftMeta.originatingMealTypeName}
                referenceType={refType}
              />
            </div>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 95,
        enableSorting: false,
      },
      {
        id: 'destinationShift',
        accessorFn: (row) =>
          row.destinationMealTypeName ||
          row.targetMealTypeName ||
          row.toMealTypeName ||
          row.mealTypeName ||
          '',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Dest. Shift"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const destShiftLabel =
            r.destinationMealTypeName ||
            r.targetMealTypeName ||
            r.toMealTypeName ||
            r.mealTypeName ||
            (r.destinationMealTypeId
              ? `Meal #${r.destinationMealTypeId}`
              : r.mealTypeId
                ? `Meal #${r.mealTypeId}`
                : '—');
          return (
            <span
              title={destShiftLabel}
              className="block max-w-[85px] truncate whitespace-nowrap text-xs font-medium text-slate-700"
            >
              {destShiftLabel}
            </span>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 85,
      },
      {
        id: 'destinationName',
        accessorFn: (row) =>
          row.destinationName ||
          row.destinationOrganizationName ||
          row.destinationOutletName ||
          row.toOrganizationName ||
          row.toOutletName ||
          row.toOutlet,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Destination"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const orgLabel =
            r.destinationName ||
            r.destinationOrganizationName ||
            r.destinationOutletName ||
            r.toOrganizationName ||
            r.toOutletName ||
            r.toOutlet ||
            '';
          const subLabel =
            r.destinationSubOutletName ||
            r.toSubOutletName ||
            r.destinationLocationName ||
            r.toSubLocationName ||
            r.subLocationName ||
            '';
          const destLabel =
            orgLabel && subLabel
              ? `${orgLabel} - ${subLabel}`
              : orgLabel || subLabel || '—';
          return (
            <span
              title={destLabel}
              className="block max-w-[110px] truncate whitespace-nowrap text-xs font-semibold text-gray-800"
            >
              {destLabel}
            </span>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 115,
      },
      {
        id: 'itemsCount',
        accessorFn: (row) => row.itemsCount ?? row.itemCount ?? row.totalItems ?? 0,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Qty"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const r = row.original;
          const itemsArr = Array.isArray(r.items)
            ? r.items
            : Array.isArray(r.transferItems)
              ? r.transferItems
              : Array.isArray(r.details)
                ? r.details
                : [];
          const count =
            r.itemsCount ??
            r.itemCount ??
            r.totalItems ??
            (itemsArr.length > 0 ? itemsArr.length : null);
          const computedQty =
            itemsArr.length > 0
              ? Number(
                  itemsArr
                    .reduce(
                      (acc, it) =>
                        acc + Number(it.requestedQuantity ?? it.transferQty ?? it.quantity ?? 0),
                      0
                    )
                    .toFixed(3)
                )
              : null;
          const qty =
            r.totalQuantity ?? r.totalTransferQuantity ?? r.totalQty ?? r.qty ?? computedQty;
          const unit =
            r.uomSymbol ||
            r.unitSymbol ||
            r.unitName ||
            itemsArr[0]?.unitSymbol ||
            itemsArr[0]?.unitName ||
            itemsArr[0]?.unit ||
            '';
          const itemsSuffix =
            count != null ? ` (${count} ${count === 1 ? 'item' : 'items'})` : '';
          const label =
            qty != null
              ? `${qty}${unit ? ` ${unit}` : ''}${itemsSuffix}`
              : count != null
                ? `${count} ${count === 1 ? 'item' : 'items'}`
                : '—';
          return (
            <span
              title={label}
              className="block max-w-[95px] truncate whitespace-nowrap text-xs font-bold text-slate-800"
            >
              {label}
            </span>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 95,
        enableSorting: false,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Status"
            column={column}
            className="text-[#43474F] font-semibold uppercase text-[10.5px]"
          />
        ),
        cell: ({ row }) => {
          const rawStatus = String(row.original.status || 'DRAFT');
          const label = rawStatus.replace(/_/g, ' ');
          return (
            <span
              title={label}
              className={`block truncate whitespace-nowrap text-[11px] font-bold uppercase tracking-wide ${getStatusColorClass(rawStatus)}`}
            >
              {label}
            </span>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden', cellClassName: 'px-1.5 overflow-hidden' },
        size: 80,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader
            title="Action"
            column={column}
            className="py-2.5 uppercase text-[#43474F] font-semibold text-[10.5px] justify-center"
          />
        ),
        cell: ({ row }) => {
          const item = row.original;
          const normStatus = String(item?.status || '')
            .trim()
            .toUpperCase()
            .replace(/[\s_]/g, '');
          const isApproved = normStatus === 'APPROVED';

          return (
            <div className="flex items-center justify-center gap-1 whitespace-nowrap">
              <button
                type="button"
                onClick={() => handleOpenDispatch(item)}
                title="View"
                aria-label="View Transfer"
                className="p-1 text-slate-600 hover:text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer"
              >
                <Eye size={15} />
              </button>
              {isApproved && (
                <button
                  type="button"
                  onClick={() => handleDispatchTransfer(item)}
                  title="Dispatch Transfer"
                  aria-label="Dispatch Transfer"
                  className="p-1 text-[#084E92] hover:text-[#063b6f] hover:bg-blue-50 rounded-lg transition cursor-pointer"
                >
                  <Send size={14} />
                </button>
              )}
            </div>
          );
        },
        meta: { headerClassName: 'px-1.5 overflow-hidden text-center', cellClassName: 'px-1.5 overflow-hidden' },
        size: 62,
        enableSorting: false,
      },
    ],
    [pageIndex, pageSize, navigate, handleOpenDispatch, handleDispatchTransfer]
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
        const pageSizeChanged = next.pageSize !== current.pageSize;
        return {
          ...prev,
          page: pageSizeChanged ? 0 : next.pageIndex,
          pageSize: next.pageSize,
        };
      });
    },
    [setFilters]
  );

  const displayDispatches = useMemo(() => {
    if (totalCount === dispatches.length && dispatches.length > pageSize) {
      const start = pageIndex * pageSize;
      return dispatches.slice(start, start + pageSize);
    }
    return dispatches;
  }, [dispatches, totalCount, pageIndex, pageSize]);

  const table = useReactTable({
    data: displayDispatches,
    columns,
    state: { pagination, sorting },
    onPaginationChange: handlePaginationChange,
    onSortingChange: (updater) => {
      setSorting((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return next.length > 0 ? next : [{ id: 'createdAt', desc: true }];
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
          title="Food Transfers"
          description=""
        />

        <PageErrorAlert
          error={scopeError || error}
          onRetry={() => {
            if (scopeError) {
              retryScope?.();
            } else {
              fetchDispatches();
            }
          }}
          className="my-2"
        />

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            {/* Search */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Search
              </label>
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyFilters();
                  }}
                  placeholder="Transfer no., plan, destination..."
                  className="w-full h-10 pl-8 pr-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-medium text-slate-900 focus:border-[#084E92] focus:outline-none"
                />
              </div>
            </div>

            {/* Transfer Type */}
            <div className="lg:col-span-2">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Transfer Type
              </label>
              <Select
                value={referenceType}
                onValueChange={(val) =>
                  setFilters((prev) => ({ ...prev, referenceType: val, page: 0 }))
                }
              >
                <SelectTrigger className="w-full h-10 border-[#C3C6D1] rounded-xl bg-white text-xs">
                  <SelectValue placeholder="Production Plan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PRODUCTION_PLAN" className="text-xs">
                    Production Plan
                  </SelectItem>
                  <SelectItem value="LEFTOVER_TRANSFER" className="text-xs">
                    Leftover Transfer
                  </SelectItem>
                  <SelectItem value="FINISHED_FOOD" className="text-xs">
                    All Finished Food
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Dispatch Date */}
            <div className="lg:col-span-2">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Dispatch Date
              </label>
              <input
                type="date"
                value={dispatchDate}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    dispatchDate: e.target.value,
                    page: 0,
                  }))
                }
                className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-medium text-slate-900 focus:border-[#084E92] focus:outline-none"
              />
            </div>

            {/* Meal Type */}
            <div className="lg:col-span-2">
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

            {/* Source Kitchen */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Source Kitchen
              </label>
              <SearchableSelect
                name="sourceKitchenLocationId"
                value={sourceKitchenLocationId}
                onChange={(e) => {
                  const val = e?.target?.value ?? e?.value ?? '';
                  setFilters((prev) => ({
                    ...prev,
                    sourceKitchenLocationId: val,
                    page: 0,
                  }));
                }}
                options={kitchenLocationOptions}
                placeholder="All Kitchens"
                isClearable={true}
              />
            </div>

            {/* Destination Unit */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Destination Unit
              </label>
              <SearchableSelect
                name="destinationOrganizationId"
                value={destinationOrganizationId}
                onChange={(e) => {
                  const val = e?.target?.value ?? e?.value ?? '';
                  setFilters((prev) => ({
                    ...prev,
                    destinationOrganizationId: val,
                    destinationSubOutletId: '',
                    page: 0,
                  }));
                }}
                options={orgOptions}
                placeholder="All Units / Outlets"
                isClearable={true}
              />
            </div>

            {/* Destination Sub-Outlet */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Destination Sub-Unit
              </label>
              <SearchableSelect
                name="destinationSubOutletId"
                value={destinationSubOutletId}
                onChange={(e) => {
                  const val = e?.target?.value ?? e?.value ?? '';
                  setFilters((prev) => ({
                    ...prev,
                    destinationSubOutletId: val,
                    page: 0,
                  }));
                }}
                options={subOutletOptions}
                placeholder="All Sub-Outlets"
                isClearable={true}
              />
            </div>

            {/* Destination Location */}
            <div className="lg:col-span-3">
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Destination Location
              </label>
              <SearchableSelect
                name="destinationLocationId"
                value={destinationLocationId}
                onChange={(e) => {
                  const val = e?.target?.value ?? e?.value ?? '';
                  setFilters((prev) => ({
                    ...prev,
                    destinationLocationId: val,
                    page: 0,
                  }));
                }}
                options={kitchenLocationOptions}
                placeholder="All Locations"
                isClearable={true}
              />
            </div>

            {/* Status */}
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
                  <SelectItem value="PENDING" className="text-xs">
                    Pending
                  </SelectItem>
                  <SelectItem value="APPROVED" className="text-xs">
                    Approved
                  </SelectItem>
                  <SelectItem value="IN_TRANSIT" className="text-xs">
                    In Transit
                  </SelectItem>
                  <SelectItem value="REJECTED" className="text-xs">
                    Rejected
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
              Loading food dispatches...
            </div>
          ) : dispatches.length === 0 ? (
            <div className="py-16 text-center space-y-2 text-slate-400">
              <Truck size={32} className="mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">
                No Food Dispatches Found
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
                headerRow: '[&>th]:px-1.5 [&>th]:whitespace-nowrap',
                bodyRow: '[&>td]:px-1.5',
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl shadow-none border-0">
                <CardTable className="w-full overflow-x-hidden">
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

export default FoodTransferListing;

