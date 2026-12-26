import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Filter, Loader2, Eye, ClipboardPlus } from 'lucide-react';
import { Container } from '@/components/common/container';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import SearchableSelect from '@/utils/SearchableSelect';
import { getAllMenuPlans } from '@/services/apiServices';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken } from '@/utils/auth';
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { CodeCell } from '@/components/common/CodeCell';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchBar } from '@/components/common/SearchBar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const ELIGIBLE_STATUSES = ['APPROVED', 'PARTIALLY_PRODUCTION_PLANNED'];
const ALL_ELIGIBLE = 'ALL';

const STATUS_FILTER_OPTIONS = [
  { value: ALL_ELIGIBLE, label: 'All Status' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'PARTIALLY_PRODUCTION_PLANNED', label: 'Partially Production Planned' },
];

const STATUS_META = {
  APPROVED: {
    label: 'Approved',
    textClass: 'text-[#14804A]',
  },
  PARTIALLY_PRODUCTION_PLANNED: {
    label: 'Partially Production Planned',
    textClass: 'text-indigo-600',
  },
};

const formatDateDot = (d) => {
  if (!d) return '';
  if (typeof d === 'string') {
    const parts = d.split('T')[0].split('-');
    if (parts.length === 3) {
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
  }
  const dateObj = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dateObj.getTime())) return '';
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();
  return `${day}.${month}.${year}`;
};

const extractPlanRows = (res) => {
  const payload = res?.data?.data ?? res?.data ?? {};
  if (Array.isArray(payload.content)) return { rows: payload.content, payload };
  if (Array.isArray(payload.items)) return { rows: payload.items, payload };
  if (Array.isArray(payload)) return { rows: payload, payload };
  return { rows: [], payload };
};

const mapMenuPlan = (mp) => ({
  id: mp.id,
  planCode: mp.planCode || `#${mp.id}`,
  fromDate: mp.fromDate,
  toDate: mp.toDate,
  totalDays: mp.totalDays ?? (Array.isArray(mp.days) ? mp.days.length : 0),
  avgFoodCostPerMeal: mp.avgFoodCostPerMeal ?? 0,
  status: String(mp.status || '').trim().toUpperCase(),
  organizationId: mp.organizationId,
  organizationName: mp.organizationName ?? `Unit #${mp.organizationId}`,
  subOutletId: mp.subOutletId,
  subOutletName: mp.subOutletName ?? '',
  raw: mp,
});

const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-xs text-gray-800 font-medium',
}) => (
  <span title={value} className={`block truncate ${widthClass} ${className}`}>
    {value}
  </span>
);

function StatusPill({ status }) {
  const upper = String(status || '').toUpperCase();
  const meta = STATUS_META[upper] ?? {
    label: status ? String(status).replace(/_/g, ' ') : '—',
    textClass: 'text-slate-600',
  };

  return (
    <span
      title={meta.label}
      className={`block truncate max-w-[140px] text-xs font-semibold ${meta.textClass}`}
    >
      {meta.label}
    </span>
  );
}

function UnitDropdown({ units, selectedUnitId, onChange }) {
  const options = [
    { value: '', label: 'All Units' },
    ...units
      .filter((u) => u?.id != null && String(u.id).toUpperCase() !== 'ALL')
      .map((u) => ({
        value: String(u.id),
        label: u.name || u.companyName,
      })),
  ];

  return (
    <div className="w-48 shrink-0">
      <SearchableSelect
        name="unit"
        value={selectedUnitId ?? ''}
        onChange={(e) => onChange(e?.target?.value ?? e?.value ?? '')}
        options={options}
        placeholder={units.length === 0 ? 'No units available' : 'Select unit...'}
        disabled={units.length === 0}
        isClearable={true}
      />
    </div>
  );
}

function StatusDropdown({ value, onChange }) {
  const activeOption = STATUS_FILTER_OPTIONS.find((o) => o.value === value);
  return (
    <div className="w-52 shrink-0">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-[38px] w-full rounded-xl border-gray-200 bg-white text-xs text-gray-800 hover:border-gray-300 shadow-2xs">
          <div className="flex items-center gap-2 truncate">
            <Filter size={13} className="text-[#084E92] shrink-0" />
            <SelectValue placeholder="All Status">{activeOption?.label}</SelectValue>
          </div>
        </SelectTrigger>
        <SelectContent>
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value} className="text-xs">
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const PAGE_SIZE = 10;

export function StoreIndentListView() {
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(ALL_ELIGIBLE);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: PAGE_SIZE });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  const handlePaginationChange = useCallback((updater) => {
    setPagination((old) => {
      const next = typeof updater === 'function' ? updater(old) : updater;
      if (next.pageSize !== old.pageSize) {
        return { ...next, pageIndex: 0 };
      }
      return next;
    });
  }, []);

  const {
    loading: scopeLoading,
    error: scopeError,
    isOutletUser,
    showUnitDropdown,
    units,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    selfOrg,
    filterRowsByScope,
    retry: retryScope,
  } = useOrgScope();

  const resolvedOrgId = useMemo(() => {
    if (selectedUnitId && Number.isFinite(Number(selectedUnitId))) {
      return Number(selectedUnitId);
    }
    if (isOutletUser && effectiveOutletId) {
      return Number(effectiveOutletId);
    }
    const fallback = selfOrg?.id ?? effectiveOutletId ?? getOrgIdFromToken();
    return fallback ? Number(fallback) : null;
  }, [selectedUnitId, isOutletUser, effectiveOutletId, selfOrg]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [menuPlans, setMenuPlans] = useState([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const fetchEligibleMenuPlans = useCallback(async () => {
    if (scopeLoading || scopeError) return;
    setLoading(true);
    setError(null);
    try {
      const baseCriteria = {
        ...(resolvedOrgId ? { organizationId: Number(resolvedOrgId) } : {}),
        ...(debouncedQuery ? { planCode: debouncedQuery } : {}),
      };

      if (statusFilter !== ALL_ELIGIBLE) {
        const res = await getAllMenuPlans({
          ...baseCriteria,
          pageNo: pagination.pageIndex,
          pageSize: pagination.pageSize,
          status: statusFilter,
        });
        const { rows: rawList, payload } = extractPlanRows(res);
        const mapped = rawList
          .map(mapMenuPlan)
          .filter((mp) => ELIGIBLE_STATUSES.includes(mp.status));
        const scoped = filterRowsByScope ? filterRowsByScope(mapped) : mapped;

        const resolvedTotal = Number(payload.totalElements ?? payload.total ?? scoped.length);
        const resolvedPages = Number(
          payload.totalPages ?? Math.max(1, Math.ceil(resolvedTotal / pagination.pageSize))
        );

        setMenuPlans(scoped);
        setTotalElements(resolvedTotal);
        setTotalPages(resolvedPages);
      } else {
        const responses = await Promise.all(
          ELIGIBLE_STATUSES.map((st) =>
            getAllMenuPlans({
              ...baseCriteria,
              pageNo: 0,
              pageSize: 200,
              status: st,
            }).catch(() => null)
          )
        );

        let combined = responses.flatMap((res) => (res ? extractPlanRows(res).rows : []));
        if (responses.some((r) => !r)) {
          const allRes = await getAllMenuPlans({
            ...baseCriteria,
            pageNo: 0,
            pageSize: 200,
          }).catch(() => null);
          if (allRes) {
            combined = [...combined, ...extractPlanRows(allRes).rows];
          }
        }

        const uniqueMap = new Map();
        combined.forEach((raw) => {
          const mp = mapMenuPlan(raw);
          if (mp.id && ELIGIBLE_STATUSES.includes(mp.status) && !uniqueMap.has(mp.id)) {
            uniqueMap.set(mp.id, mp);
          }
        });

        const sorted = Array.from(uniqueMap.values()).sort(
          (a, b) => Number(b.id) - Number(a.id)
        );
        const scoped = filterRowsByScope ? filterRowsByScope(sorted) : sorted;

        const start = pagination.pageIndex * pagination.pageSize;
        const paged = scoped.slice(start, start + pagination.pageSize);

        setMenuPlans(paged);
        setTotalElements(scoped.length);
        setTotalPages(Math.max(1, Math.ceil(scoped.length / pagination.pageSize)));
      }
    } catch (err) {
      console.error('Failed to load eligible menu plans for store indent:', err);
      setMenuPlans([]);
      setTotalElements(0);
      setTotalPages(1);
      setError(err?.message || 'Failed to load menu plans.');
    } finally {
      setLoading(false);
    }
  }, [
    scopeLoading,
    scopeError,
    pagination.pageIndex,
    pagination.pageSize,
    resolvedOrgId,
    debouncedQuery,
    statusFilter,
    filterRowsByScope,
  ]);

  useEffect(() => {
    fetchEligibleMenuPlans();
  }, [fetchEligibleMenuPlans]);

  useEffect(() => {
    setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, [debouncedQuery, statusFilter, selectedUnitId]);

  const handleOpenGenerateIndent = useCallback(
    (mp) => {
      navigate(`/production/store-indent/generate/${mp.id}`, {
        state: {
          planId: mp.id,
          menuPlan: mp.raw || mp,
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
          <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-2 text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 46,
      },
      {
        id: 'planCode',
        accessorFn: (row) => row.planCode,
        header: ({ column }) => (
          <DataGridColumnHeader title="PLAN CODE" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <CodeCell
            code={row.original.planCode}
            maxWidth="max-w-[120px]"
            className="text-xs"
            onClick={() =>
              navigate(`/production/menu-planning/details/${row.original.id}`, {
                state: { planId: row.original.id },
              })
            }
          />
        ),
        enableSorting: false,
        size: 120,
      },
      {
        id: 'organizationName',
        accessorFn: (row) => row.organizationName,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT NAME" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <TruncatedCell value={row.original.organizationName} widthClass="max-w-[110px]" />
        ),
        enableSorting: false,
        size: 110,
      },
      {
        id: 'subOutletName',
        accessorFn: (row) => row.subOutletName,
        header: ({ column }) => (
          <DataGridColumnHeader title="SUB UNIT" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <TruncatedCell value={row.original.subOutletName || '-'} widthClass="max-w-[105px]" />
        ),
        enableSorting: false,
        size: 105,
      },
      {
        id: 'dateRange',
        header: ({ column }) => (
          <DataGridColumnHeader title="DATE RANGE" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-800 font-medium whitespace-nowrap text-xs">
            {row.original.fromDate && row.original.toDate
              ? `${formatDateDot(row.original.fromDate)} - ${formatDateDot(row.original.toDate)}`
              : '—'}
          </span>
        ),
        enableSorting: false,
        size: 145,
      },
      {
        id: 'totalDays',
        accessorFn: (row) => row.totalDays,
        header: ({ column }) => (
          <DataGridColumnHeader title="DAYS" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">
            {row.original.totalDays} Days
          </span>
        ),
        enableSorting: false,
        size: 65,
      },
      {
        id: 'avgFoodCostPerMeal',
        accessorFn: (row) => row.avgFoodCostPerMeal,
        header: ({ column }) => (
          <DataGridColumnHeader title="AVG COST/MEAL" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-bold text-emerald-700 whitespace-nowrap">
            ₹{Number(row.original.avgFoodCostPerMeal || 0).toFixed(2)}
          </span>
        ),
        enableSorting: false,
        size: 95,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => <StatusPill status={row.original.status} />,
        enableSorting: false,
        size: 145,
      },
      {
        id: 'action',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs whitespace-nowrap" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-1 whitespace-nowrap">
            <button
              type="button"
              onClick={() =>
                navigate(`/production/menu-planning/details/${row.original.id}`, {
                  state: { planId: row.original.id },
                })
              }
              className="p-1 bg-transparent border-0 text-gray-500 hover:text-[#084E92] transition cursor-pointer"
              title="View Menu Plan Details"
              aria-label="View Menu Plan Details"
            >
              <Eye size={16} />
            </button>
            <button
              type="button"
              onClick={() => handleOpenGenerateIndent(row.original)}
              className="p-1 bg-transparent border-0 text-[#084E92] hover:text-[#063c70] transition cursor-pointer"
              title="Generate Store Indent"
              aria-label="Generate Store Indent"
            >
              <ClipboardPlus size={16} />
            </button>
          </div>
        ),
        enableSorting: false,
        size: 75,
      },
    ],
    [pagination.pageIndex, pagination.pageSize, navigate, handleOpenGenerateIndent]
  );

  const pageCount = useMemo(() => {
    if (totalPages > 0) return totalPages;
    return Math.max(1, Math.ceil((totalElements || menuPlans.length) / pagination.pageSize));
  }, [totalPages, totalElements, menuPlans.length, pagination.pageSize]);

  const table = useReactTable({
    data: menuPlans,
    columns,
    state: { pagination },
    manualPagination: true,
    pageCount,
    onPaginationChange: handlePaginationChange,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  return (
    <Container>
      <div className="mx-auto pt-2 pb-10 space-y-4">
        <PageHeader
          title="Store Indent"
          actions=''
        />

        {(scopeError || error) && (
          <div>
            <PageErrorAlert
              error={scopeError || error}
              onRetry={scopeError ? retryScope : fetchEligibleMenuPlans}
            />
          </div>
        )}

        {/* Search + Unit + Status Filter Row */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-55">
            <SearchBar
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onClear={() => setQuery('')}
              placeholder="Search by plan code..."
            />
          </div>
          {showUnitDropdown && (
            <UnitDropdown
              units={units}
              selectedUnitId={selectedUnitId}
              onChange={setSelectedUnitId}
            />
          )}
          <StatusDropdown value={statusFilter} onChange={setStatusFilter} />
        </div>

        {/* DataGrid Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {scopeLoading || loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin text-[#084E92]" />
              Loading menu plans…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalElements || menuPlans.length}
              className="w-full rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'auto',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
              tableClassNames={{
                headerRow: '[&>th]:px-2',
                bodyRow: '[&>td]:px-2',
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl w-full shadow-none border-0">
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
}

const StoreIndentList = () => {
  const { canView } = usePagePermissions('Store Indent');

  if (canView === false) {
    return <AccessDenied pageTitle="Store Indent" />;
  }

  return <StoreIndentListView />;
};

export default StoreIndentList;
