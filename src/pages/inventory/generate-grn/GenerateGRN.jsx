// ============================================
// File: src/pages/inventory/generate-grn/GenerateGRN.jsx
// ============================================

import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  FileText,
  Filter,
  Loader2,
  Eye,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { notify } from '@/utils/toast';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import SearchableSelect from '@/utils/SearchableSelect';
import { getPurchaseOrdersByOutlet } from '@/services/apiServices';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken } from '@/utils/auth';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { CodeCell } from '@/components/common/CodeCell';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { SearchBar } from '@/components/common/SearchBar';
import { useServerPagination } from '@/hooks/useServerPagination';

const STATUS_TEXT_COLORS = {
  Approved: 'text-emerald-600',
  APPROVED: 'text-emerald-600',
  'In Progress': 'text-blue-600',
  IN_PROGRESS: 'text-blue-600',
  'Partially Received': 'text-amber-600',
  PARTIALLY_RECEIVED: 'text-amber-600',
  Closed: 'text-gray-500',
  CLOSED: 'text-gray-500',
  Pending: 'text-rose-600',
};

const StatusBadge = ({ status }) => {
  const displayStatus = status || 'Approved';
  const color = STATUS_TEXT_COLORS[status] || 'text-gray-600';
  return (
    <span className={`font-semibold text-xs whitespace-nowrap capitalize ${color}`}>
      {displayStatus.toLowerCase().replace(/_/g, ' ')}
    </span>
  );
};

const TruncatedCell = ({
  value,
  widthClass = 'max-w-[180px]',
  className = 'text-gray-600',
}) => (
  <span title={value} className={`block truncate ${widthClass} ${className}`}>
    {value}
  </span>
);

function UnitDropdown({ units, selectedUnitId, onChange }) {
  const options = [
    { value: '', label: 'All Units' },
    ...units.map((u) => ({ value: String(u.id), label: u.name })),
  ];
  return (
    <div className="min-w-[220px]">
      <SearchableSelect
        name="unit"
        value={selectedUnitId ? String(selectedUnitId) : ''}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        options={options}
        placeholder={units.length === 0 ? 'No units available' : 'All Units'}
        disabled={units.length === 0}
      />
    </div>
  );
}

const PO_STATUS_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Status' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'CLOSED', label: 'Closed' },
];

function StatusDropdown({ value, onChange }) {
  return (
    <div className="relative min-w-[170px]">
      <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none" />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full pl-8 pr-7 rounded-xl border border-[#C3C6D1] bg-white text-xs text-[#101828] font-semibold appearance-none focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]"
      >
        {PO_STATUS_FILTER_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const formatDate = (val) => {
  if (!val) return '—';
  const str = String(val).trim();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Match YYYY-MM-DD (e.g. "2026-10-29" or "2026-10-29T...")
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${d.padStart(2, '0')} ${monthName} ${y}`;
  }

  // Match DD/MM/YYYY
  const slashMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const [, d, m, y] = slashMatch;
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${d.padStart(2, '0')} ${monthName} ${y}`;
  }

  // Match DD-MM-YYYY
  const dashMatch = str.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (dashMatch) {
    const [, d, m, y] = dashMatch;
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${d.padStart(2, '0')} ${monthName} ${y}`;
  }

  const parsed = new Date(val);
  if (isNaN(parsed.getTime())) return str.split(' ')[0] || val;
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const PAGE_SIZE = 10;

const GenerateGRN = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions('Generate GRN');

  const {
    loading: scopeLoading,
    error: scopeError,
    isMultiCompanyMode,
    isOutletUser,
    isCompanyUser,
    companyId,
    showUnitDropdown,
    units,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    effectiveOutletIds,
    filterRowsByScope,
    retry: retryScope,
  } = useOrgScope();

  const [list, setList] = useState([]);
  const [selectedPos, setSelectedPos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [poError, setPoError] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sorting, setSorting] = useState([]);

  const {
    pagination,
    setPagination,
    totalElements,
    pageCount,
    updateFromResponse,
    resetPage,
  } = useServerPagination({ defaultPageSize: PAGE_SIZE });

  const loadData = useCallback(async () => {
    if (scopeLoading || scopeError) return;
    setLoading(true);
    setPoError(null);
    try {
      const outletId = isOutletUser
        ? Number(effectiveOutletId)
        : isMultiCompanyMode && !selectedUnitId
        ? effectiveOutletIds
        : (selectedUnitId ? Number(selectedUnitId) : Number(companyId || effectiveOutletId || getOrgIdFromToken() || 0));
      const statusParam = statusFilter === 'ALL' ? 'APPROVED,CLOSED' : statusFilter;
      const res = await getPurchaseOrdersByOutlet({
        outletId,
        status: statusParam,
        page: pagination.pageIndex,
        size: pagination.pageSize,
        search: searchQuery.trim() || undefined,
      });
      const responseBody = res?.data || {};
      const rawList = Array.isArray(responseBody.data)
        ? responseBody.data
        : Array.isArray(responseBody)
        ? responseBody
        : [];

      updateFromResponse(res, rawList.length);

      const normalized = rawList.map((item) => {
        const prCode =
          item.prcode ||
          item.prCode ||
          item.purchaseRequisitionCode ||
          item.details?.[0]?.prcode ||
          item.details?.[0]?.prCode ||
          item.prPoMapping?.[0]?.prcode ||
          '—';

        const prId =
          item.prId ??
          item.purchaseRequisitionId ??
          item.purchaseRequisition?.id ??
          item.prPoMapping?.[0]?.prId ??
          item.prPoMapping?.[0]?.purchaseRequisitionId ??
          item.details?.[0]?.prId ??
          item.details?.[0]?.purchaseRequisitionId ??
          null;

        const deliveryDateRaw =
          item.expectedDeliveryDate ||
          item.deliveryDate ||
          item.targetDeliveryDate ||
          item.deliveryScheduleDate ||
          '';

        const vendorName =
          item.vendorName ||
          item.vendor?.name ||
          item.vendor?.companyName ||
          item.vendor?.tradeName ||
          item.details?.[0]?.vendorName ||
          item.poVendorName ||
          (item.vendorId ? `Vendor #${item.vendorId}` : '—');

        return {
          id: item.id,
          prId: prId ? Number(prId) : null,
          prCode: prCode,
          poCode: item.purchaseOrderCode || item.poCode || `PO-${item.id}`,
          date: formatDate(item.poDate || item.date || item.createdAt),
          rawDate: item.poDate || item.date || item.createdAt,
          deliveryDate: formatDate(deliveryDateRaw),
          outlet: item.organizationName || item.outletName || item.outlet || (item.outletId ? `Outlet #${item.outletId}` : '—'),
          outletId: item.outletId || item.orgId,
          raisedBy: item.createdByName || item.raisedBy || item.createdBy || '—',
          status: item.status || 'APPROVED',
          rawStatus: item.status || 'APPROVED',
          vendorId: item.vendorId || item.vendor?.id || item.details?.[0]?.vendorId,
          vendorName: vendorName,
          details: item.details || [],
        };
      });

      const scopedRows = filterRowsByScope(normalized);
      setList(scopedRows);
    } catch (err) {
      setPoError(err?.message || 'Failed to load purchase orders.');
    } finally {
      setLoading(false);
    }
  }, [
    scopeLoading,
    scopeError,
    isOutletUser,
    effectiveOutletId,
    selectedUnitId,
    companyId,
    isCompanyUser,
    statusFilter,
    pagination.pageIndex,
    pagination.pageSize,
    searchQuery,
    updateFromResponse,
    filterRowsByScope,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredRows = useMemo(() => {
    let rows = list;
    if (statusFilter !== 'ALL') {
      rows = rows.filter(
        (r) => (r.rawStatus || '').toUpperCase() === statusFilter.toUpperCase()
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (r) =>
          (r.prCode || '').toLowerCase().includes(q) ||
          (r.poCode || '').toLowerCase().includes(q) ||
          (r.outlet || '').toLowerCase().includes(q) ||
          (r.raisedBy || '').toLowerCase().includes(q) ||
          (r.vendorName || '').toLowerCase().includes(q)
      );
    }
    return rows;
  }, [list, statusFilter, searchQuery]);

  const selectableRows = useMemo(() => {
    return filteredRows.filter((r) => String(r.rawStatus).toUpperCase() === 'APPROVED');
  }, [filteredRows]);

  useEffect(() => {
    resetPage();
  }, [searchQuery, statusFilter, isOutletUser, selectedUnitId, companyId, effectiveOutletId, resetPage]);

  const toggleSelectPo = useCallback((item) => {
    setSelectedPos((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      if (exists) {
        return prev.filter((p) => p.id !== item.id);
      }
      if (prev.length > 0) {
        const first = prev[0];
        const outletMatch = item.outletId && first.outletId ? item.outletId === first.outletId : item.outlet === first.outlet;
        const vendorMatch = item.vendorId && first.vendorId ? item.vendorId === first.vendorId : item.vendorName === first.vendorName;
        if (!outletMatch || !vendorMatch) {
          notify.warning('Only Purchase Orders from the same Unit and Vendor can be combined into a single GRN.');
          return prev;
        }
      }
      return [...prev, item];
    });
  }, []);

  const handleBulkGenerateGRN = () => {
    if (selectedPos.length === 0) {
      notify.warning('Please select at least one Purchase Order.');
      return;
    }
    const ids = selectedPos.map((p) => p.id);
    navigate('/inventory/generate-grn/generate', {
      state: { poIds: ids, pos: selectedPos },
    });
  };

  const columns = useMemo(() => {
    const isAllApprovedSelected =
      selectableRows.length > 0 &&
      selectableRows.every((r) => selectedPos.some((p) => p.id === r.id));
    const isSomeSelected = selectedPos.length > 0 && !isAllApprovedSelected;
    const firstSelected = selectedPos[0];

    const cols = [];
    if (canAdd) {
      cols.push({
        id: 'select',
        header: () => (
          <div className="flex items-center justify-center px-1">
            <input
              type="checkbox"
              checked={isAllApprovedSelected}
              ref={(input) => {
                if (input) input.indeterminate = isSomeSelected;
              }}
              onChange={() => {
                if (isAllApprovedSelected) {
                  setSelectedPos([]);
                } else {
                  if (selectableRows.length === 0) return;
                  const first = selectableRows[0];
                  const matching = selectableRows.filter(
                    (r) =>
                      (r.outletId && first.outletId ? r.outletId === first.outletId : r.outlet === first.outlet) &&
                      (r.vendorId && first.vendorId ? r.vendorId === first.vendorId : r.vendorName === first.vendorName)
                  );
                  setSelectedPos(matching);
                }
              }}
              className="w-4 h-4 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer"
              title="Select all matching Approved Purchase Orders"
            />
          </div>
        ),
        cell: ({ row }) => {
          const item = row.original;
          const isApproved = String(item.rawStatus).toUpperCase() === 'APPROVED';
          if (!isApproved) return <span className="text-gray-300 text-center block">—</span>;

          const isSelected = selectedPos.some((p) => p.id === item.id);
          const isMismatch =
            firstSelected &&
            ((item.outletId && firstSelected.outletId ? item.outletId !== firstSelected.outletId : item.outlet !== firstSelected.outlet) ||
             (item.vendorId && firstSelected.vendorId ? item.vendorId !== firstSelected.vendorId : item.vendorName !== firstSelected.vendorName));

          return (
            <div className="flex items-center justify-center px-0.5">
              <input
                type="checkbox"
                checked={isSelected}
                disabled={Boolean(isMismatch)}
                onChange={() => toggleSelectPo(item)}
                title={
                  isMismatch
                    ? 'Only Purchase Orders from the same Outlet and Vendor can be merged into a single GRN'
                    : 'Select for combined GRN'
                }
                className={`w-3.5 h-3.5 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 ${
                  isMismatch ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'
                }`}
              />
            </div>
          );
        },
        size: 36,
        enableSorting: false,
      });
    }

    cols.push(
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 font-mono text-xs"> {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}</span>
        ),
        enableSorting: false,
        size: 38,
      },
      {
        id: 'poCode',
        accessorFn: (row) => row.poCode,
        header: ({ column }) => (
          <DataGridColumnHeader title="PO CODE" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <CodeCell
            code={row.original.poCode}
            maxWidth="max-w-full"
            className="font-semibold text-[#084E92] text-xs cursor-pointer hover:underline"
            onClick={() => navigate(`/purchase/purchase-order-detail/${row.original.id}`)}
          />
        ),
        enableSorting: true,
        size: 115,
      },
      {
        id: 'prCode',
        accessorFn: (row) => row.prCode,
        header: ({ column }) => (
          <DataGridColumnHeader title="PR CODE" column={column} className="text-xs" />
        ),
        cell: ({ row }) => {
          const canOpenPr = Boolean(row.original.prId && row.original.prCode && row.original.prCode !== '—');
          return (
            <CodeCell
              code={row.original.prCode}
              maxWidth="max-w-full"
              className={
                canOpenPr
                  ? 'font-semibold text-[#084E92] text-xs cursor-pointer hover:underline'
                  : 'font-semibold text-[#084E92] text-xs'
              }
              onClick={canOpenPr ? () => navigate(`/purchase-requisition/view/${row.original.prId}`) : undefined}
            />
          );
        },
        enableSorting: true,
        size: 110,
      },
      {
        id: 'date',
        accessorFn: (row) => row.date,
        header: ({ column }) => (
          <DataGridColumnHeader title="PO DATE" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-600 font-medium whitespace-nowrap">
            {row.original.date || '—'}
          </span>
        ),
        enableSorting: true,
        size: 78,
      },
      {
        id: 'deliveryDate',
        accessorFn: (row) => row.deliveryDate,
        header: ({ column }) => (
          <DataGridColumnHeader title="DELIVERY" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-600 font-medium whitespace-nowrap">
            {row.original.deliveryDate || '—'}
          </span>
        ),
        enableSorting: false,
        size: 78,
      },
      {
        id: 'outlet',
        accessorFn: (row) => row.outlet,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-800 font-medium block truncate max-w-full" title={row.original.outlet}>
            {row.original.outlet || '—'}
          </span>
        ),
        enableSorting: false,
        size: 105,
      },
      {
        id: 'vendorName',
        accessorFn: (row) => row.vendorName,
        header: ({ column }) => (
          <DataGridColumnHeader title="VENDOR" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-800 font-medium block truncate max-w-full" title={row.original.vendorName}>
            {row.original.vendorName || '—'}
          </span>
        ),
        enableSorting: false,
        size: 110,
      },
      {
        id: 'raisedBy',
        accessorFn: (row) => row.raisedBy,
        header: ({ column }) => (
          <DataGridColumnHeader title="RAISED BY" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-xs text-gray-700 font-medium block truncate max-w-full" title={row.original.raisedBy}>
            {row.original.raisedBy || '—'}
          </span>
        ),
        enableSorting: false,
        size: 90,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="text-xs" />
        ),
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
        enableSorting: false,
        size: 70,
      },
      {
        id: 'action',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTION" column={column} className="text-xs" />
        ),
        cell: ({ row }) => {
          const original = row.original;
          const isApproved = String(original.rawStatus).toUpperCase() === 'APPROVED';
          if (!isApproved || !canAdd) {
            return (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => navigate(`/purchase/purchase-order-detail/${original.id}`)}
                  className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                  title="View Order"
                >
                  <Eye size={16} />
                </button>
              </div>
            );
          }
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <button
                type="button"
                onClick={() =>
                  navigate('/inventory/generate-grn/generate', {
                    state: { poIds: [original.id], pos: [original] },
                  })
                }
                className="text-[#084E92] hover:text-[#063d73] cursor-pointer p-0.5 rounded hover:bg-blue-50 transition"
                title="Generate GRN"
              >
                <FileText size={16} />
              </button>
              <button
                type="button"
                onClick={() => navigate(`/purchase/purchase-order-detail/${original.id}`)}
                className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
                title="View Order"
              >
                <Eye size={16} />
              </button>
            </div>
          );
        },
        enableSorting: false,
        size: 60,
      }
    );

    return cols;
  }, [navigate, canAdd, selectableRows, selectedPos, toggleSelectPo]);

  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { pagination, sorting },
    manualPagination: true,
    pageCount,
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!canView) {
    return <AccessDenied pageTitle="Generate GRN" />;
  }

  return (
    <Container className="overflow-x-hidden">
      <div className="pt-2 pb-6 mx-auto space-y-3.5 max-w-full min-w-0">
        {/* Page header */}
        <PageHeader
          title="Generate GRN"
          description=""
          actions={
            canAdd && (
              <button
                type="button"
                onClick={handleBulkGenerateGRN}
                disabled={selectedPos.length === 0}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition shadow-2xs ${
                  selectedPos.length > 0
                    ? 'bg-[#084E92] text-white hover:bg-[#073e77] cursor-pointer'
                    : 'bg-gray-100 text-gray-400 cursor-not-allowed border border-gray-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>
                  {selectedPos.length > 0
                    ? `Generate GRN (${selectedPos.length})`
                    : 'Generate GRN'}
                </span>
              </button>
            )
          }
        />

        {/* Selected POs Info Banner */}
        {selectedPos.length > 0 && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-[#084E92] font-medium animate-in fade-in duration-200">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#084E92] shrink-0" />
              <span className="truncate">
                <strong>{selectedPos.length}</strong> PO{selectedPos.length > 1 ? 's' : ''} selected ({selectedPos[0].outlet} &bull; {selectedPos[0].vendorName})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPos([])}
              className="text-blue-700 hover:text-blue-900 font-semibold underline cursor-pointer bg-transparent border-0 text-xs shrink-0"
            >
              Clear
            </button>
          </div>
        )}

        <PageErrorAlert
          error={scopeError || poError}
          onRetry={scopeError ? retryScope : loadData}
        />

        {/* Search + unit dropdown + status dropdown */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search PO Code, Unit, Raised By..."
            />
          </div>

          <CompanyScopeFilter />

          {showUnitDropdown && (
            <UnitDropdown units={units} selectedUnitId={selectedUnitId} onChange={setSelectedUnitId} />
          )}

          <StatusDropdown value={statusFilter} onChange={setStatusFilter} />
        </div>

        {/* Table card (Maximized height for comfortable viewing) */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden shadow-xs min-w-0">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading purchase orders…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalElements}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'fixed',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="rounded-2xl border-0 shadow-none min-w-0">
                <CardTable className="w-full overflow-x-hidden min-w-0">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl border-t border-[#E7EAF0] py-2.5">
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

export default GenerateGRN;
