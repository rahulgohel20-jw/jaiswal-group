// ============================================
// File: src/pages/inventory/grn-listing/GRNListing.jsx
// ============================================

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  CalendarRange,
  ChevronRight,
  Download,
  Eye,
  Filter,
  Loader2,
  Plus,
  Search,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Container } from '@/components/common/container';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import SearchableSelect from '@/utils/SearchableSelect';
import { getAllGrns, getGrnById, getGrnByOutletOrStatus } from '@/services/apiServices';
import { useOrgScope } from '@/hooks/useOrgScope';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { SearchBar } from '@/components/common/SearchBar';
import { useExportReport } from '@/hooks/useExportReport';
import { useServerPagination } from '@/hooks/useServerPagination';
import { CompanyScopeFilter } from '@/components/common/CompanyScopeFilter';
import { notify } from '@/utils/toast';
import GRNDetailsViewModal from './GRNDetailsViewModal';
import { PurchaseExportReportModal } from '../../purchase-reports/PurchaseExportReportModal';

const STATUS_TEXT_COLORS = {
  OPEN: 'text-emerald-600',
  Open: 'text-emerald-600',
  open: 'text-emerald-600',
  CLOSED: 'text-gray-500',
  Closed: 'text-gray-500',
  closed: 'text-gray-500',
};

const StatusBadge = ({ status }) => {
  const display = status || 'CLOSED';
  const color = STATUS_TEXT_COLORS[status] || 'text-gray-600';
  return (
    <span className={`font-semibold text-xs whitespace-nowrap capitalize ${color}`}>
      {display.toLowerCase().replace(/_/g, ' ')}
    </span>
  );
};

const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-xs text-gray-800 font-medium',
  onClick,
}) => (
  <span title={value} onClick={onClick} className={`block truncate ${widthClass} ${className}`}>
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

const GRN_STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Status' },
  { value: 'OPEN', label: 'Open' },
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
        {GRN_STATUS_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const parseGrnDate = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatDateShort = (val) => {
  if (!val) return '—';
  const slashMatch = String(val).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const [, d, m, y] = slashMatch;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthName = months[parseInt(m, 10) - 1] || m;
    return `${d.padStart(2, '0')} ${monthName} ${y}`;
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return val;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const PAGE_SIZE = 10;

const GRNListing = () => {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete, canView } = usePagePermissions('GRN List');
  const { canAdd: canGenerateGrn } = usePagePermissions('Generate GRN');

  const {
    loading: scopeLoading,
    error: scopeError,
    isMultiCompanyMode,
    isOutletUser,
    isCompanyUser,
    companyId,
    showUnitDropdown,
    units,
    selectedCompanyIds,
    selectedUnitId,
    setSelectedUnitId,
    effectiveOutletId,
    effectiveOutletIds,
    filterRowsByScope,
    retry: retryScope,
  } = useOrgScope();

  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [grnError, setGrnError] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const {
    pagination,
    setPagination,
    totalElements,
    pageCount,
    updateFromResponse,
    resetPage,
  } = useServerPagination({ defaultPageSize: PAGE_SIZE });
  const [sorting, setSorting] = useState([]);
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [dateRangeOpen, setDateRangeOpen] = useState(false);

  const [showGrnModal, setShowGrnModal] = useState(false);
  const [grnTarget, setGrnTarget] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const { exporting: exportingGrn, exportReport: exportGrnReport } = useExportReport();

  const loadData = useCallback(async () => {
    if (scopeLoading || scopeError) return;
    setLoading(true);
    setGrnError(null);
    try {
      const outletParam = isOutletUser
        ? Number(effectiveOutletId)
        : isMultiCompanyMode && !selectedUnitId
        ? effectiveOutletIds
        : (selectedUnitId ? Number(selectedUnitId) : Number(companyId || effectiveOutletId || getOrgIdFromToken() || 0));
      const statusParam = statusFilter === 'ALL' ? '' : statusFilter;

      const params = {};
      if (outletParam) params.outletId = outletParam;
      if (statusParam) params.status = statusParam;
      if (searchQuery.trim()) params.search = searchQuery.trim();

      // Only pass page/size when navigating beyond page 0:
      if (pagination.pageIndex > 0) {
        params.page = pagination.pageIndex;
        params.size = pagination.pageSize;
      }

      let res;
      if (outletParam || statusParam || params.page !== undefined) {
        try {
          res = await getGrnByOutletOrStatus(params);
        } catch (err) {
          res = await getAllGrns();
        }
      } else {
        res = await getAllGrns();
      }

      const raw = res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
      const rawList = Array.isArray(raw) ? raw : [];

      updateFromResponse(res, rawList.length);

      const normalized = rawList.map((g) => {
        const poCodesList = Array.isArray(g.purchaseOrderCodes) && g.purchaseOrderCodes.length > 0
          ? g.purchaseOrderCodes.filter(Boolean)
          : (g.purchaseOrderCode ? [g.purchaseOrderCode] : (g.poCode ? [g.poCode] : (g.purchaseOrderId ? [`PO-${g.purchaseOrderId}`] : [])));
        const poIdsList = Array.isArray(g.purchaseOrderIds) && g.purchaseOrderIds.length > 0
          ? g.purchaseOrderIds.filter(Boolean)
          : (g.purchaseOrderId ? [g.purchaseOrderId] : []);
        const poCodeDisplay = poCodesList.length > 0 ? poCodesList.join(', ') : '—';

        return {
          id: g.id,
          grnCode: g.grnCode || g.code || `GRN-${g.id}`,
          poCode: poCodeDisplay,
          poCodes: poCodesList,
          purchaseOrderId: g.purchaseOrderId || poIdsList[0] || null,
          purchaseOrderIds: poIdsList,
          purchaseOrderCodes: poCodesList,
          grnDate: formatDateShort(g.grnDate || g.date || g.createdAt),
          rawDate: g.grnDate || g.date || g.createdAt,
          raisedBy: g.createdByName || g.raisedBy || g.userName || g.createdBy || '—',
          outlet: g.organizationName || g.outletName || g.orgName || (g.orgId ? `Outlet #${g.orgId}` : '—'),
          outletId: g.orgId || g.outletId,
          subOutletName: g.subOutletName || g.subOutlet?.subOutletName || g.subOutlet?.name || null,
          subLocationName:
            g.subLocationName ||
            g.subLocation?.subLocationName ||
            g.subLocation?.locationName ||
            g.subLocation?.name ||
            g.locationName ||
            g.details?.[0]?.subLocationName ||
            g.details?.[0]?.subLocation?.name ||
            null,
          vendorName: g.vendorName || (g.vendorId ? `Vendor #${g.vendorId}` : '—'),
          itemsReceived: Array.isArray(g.details) ? g.details.length : g.itemsReceived ?? 0,
          status: g.status || 'Verified',
          rawStatus: g.status || 'Verified',
          details: g.details || [],
        };
      });

      const scopedRows = filterRowsByScope(normalized);
      setList(scopedRows);
    } catch (err) {
      console.error('Failed to load GRN listing:', err);
      setGrnError(err?.message || 'Failed to load GRN list.');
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
    searchQuery,
    pagination.pageIndex,
    pagination.pageSize,
    filterRowsByScope,
    updateFromResponse,
  ]);

  useEffect(() => {
    resetPage();
  }, [searchQuery, statusFilter, isOutletUser, selectedUnitId, companyId, effectiveOutletId, dateRange, resetPage]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleViewGrn = async (row) => {
    setViewLoading(true);
    setShowGrnModal(true);
    try {
      const res = await getGrnById(row.id);
      const detailed = res?.data?.data ?? res?.data ?? res ?? row;

      const poCodesList = Array.isArray(detailed.purchaseOrderCodes) && detailed.purchaseOrderCodes.length > 0
        ? detailed.purchaseOrderCodes.filter(Boolean)
        : (detailed.purchaseOrderCode ? [detailed.purchaseOrderCode] : (detailed.poCode ? [detailed.poCode] : (row.poCodes || [])));
      const poIdsList = Array.isArray(detailed.purchaseOrderIds) && detailed.purchaseOrderIds.length > 0
        ? detailed.purchaseOrderIds.filter(Boolean)
        : (detailed.purchaseOrderId ? [detailed.purchaseOrderId] : (row.purchaseOrderIds || []));

      const subOutletName =
        detailed.subOutletName ||
        detailed.subOutlet?.subOutletName ||
        detailed.subOutlet?.name ||
        row.subOutletName ||
        null;

      const subLocationName =
        detailed.subLocationName ||
        detailed.subLocation?.subLocationName ||
        detailed.subLocation?.locationName ||
        detailed.subLocation?.name ||
        detailed.locationName ||
        detailed.details?.[0]?.subLocationName ||
        detailed.details?.[0]?.subLocation?.locationName ||
        detailed.details?.[0]?.subLocation?.name ||
        detailed.details?.[0]?.locationName ||
        row.subLocationName ||
        (typeof row.subLocation === 'string' ? row.subLocation : null) ||
        null;

      const items = (detailed.details || row.details || []).map((d, index) => ({
        id: d.id || index + 1,
        name: d.rawMaterialName || d.itemName || `Item #${d.rawMaterialId || d.purchaseOrderDetailId || index + 1}`,
        unit: d.unitName || d.uomName || d.unit || 'Unit',
        receivedQuantity: d.receivedQuantity ?? 0,
        acceptedQuantity: d.acceptedQuantity ?? d.receivedQuantity ?? 0,
        returnQuantity: d.returnQuantity ?? d.rejectedQuantity ?? 0,
        rejectedQuantity: d.returnQuantity ?? d.rejectedQuantity ?? 0,
        returnReplacementStatus: d.returnReplacementStatus || null,
        remarks: d.remarks || '',
        status: d.status || (Number(d.returnQuantity || d.rejectedQuantity) > 0 ? 'Partial' : 'Received'),
        poCode: d.poCode || d.purchaseOrderCode || null,
        prCode: d.prCode || d.purchaseRequisitionCode || null,
        isPoDetailClosed: Boolean(d.isPoDetailClosed),
        batchNo: d.batchNo || d.batchNumber || null,
        useByDate: d.useByDate || d.bestBeforeDate || d.expiryDate || null,
        subOutletName: d.subOutletName || d.subOutlet?.subOutletName || d.subOutlet?.name || null,
        subLocationName:
          d.subLocationName ||
          d.subLocation?.subLocationName ||
          d.subLocation?.locationName ||
          d.subLocation?.name ||
          d.locationName ||
          null,
      }));

      setGrnTarget({
        id: detailed.id || row.id,
        grnCode: detailed.grnCode || row.grnCode,
        poCode: poCodesList.length > 0 ? poCodesList.join(', ') : (detailed.purchaseOrderCode || detailed.poCode || row.poCode),
        poCodes: poCodesList,
        purchaseOrderId: detailed.purchaseOrderId || poIdsList[0] || row.purchaseOrderId,
        purchaseOrderIds: poIdsList,
        purchaseOrderCodes: poCodesList,
        date: formatDateShort(detailed.grnDate || detailed.date || row.rawDate),
        outletName: detailed.organizationName || detailed.outletName || row.outlet,
        subOutletName: subOutletName,
        subLocationName: subLocationName,
        subLocation: subLocationName,
        vendorName: detailed.vendorName || row.vendorName,
        status: detailed.status || row.status || 'Verified',
        raisedBy: detailed.createdByName || detailed.raisedBy || row.raisedBy,
        remarks: detailed.remarks || row.remarks || '',
        images: detailed.images || detailed.files || [],
        items: items,
      });
    } catch (err) {
      console.warn('Could not fetch single GRN by ID, fallback to row data:', err);
      setGrnTarget({
        id: row.id,
        grnCode: row.grnCode,
        poCode: row.poCode,
        poCodes: row.poCodes || [],
        purchaseOrderId: row.purchaseOrderId,
        purchaseOrderIds: row.purchaseOrderIds || [],
        purchaseOrderCodes: row.purchaseOrderCodes || [],
        date: row.grnDate,
        outletName: row.outlet,
        subOutletName: row.subOutletName || null,
        subLocationName: row.subLocationName || (typeof row.subLocation === 'string' ? row.subLocation : null) || null,
        subLocation: row.subLocationName || (typeof row.subLocation === 'string' ? row.subLocation : null) || null,
        vendorName: row.vendorName,
        status: row.status || 'Verified',
        raisedBy: row.raisedBy,
        remarks: row.remarks || '',
        images: row.images || [],
        items: (row.details || []).map((d, idx) => ({
          id: d.id || idx + 1,
          name: d.rawMaterialName || d.itemName || `Item #${idx + 1}`,
          unit: d.unitName || d.uomName || 'Unit',
          receivedQuantity: d.receivedQuantity ?? 0,
          acceptedQuantity: d.acceptedQuantity ?? 0,
          returnQuantity: d.returnQuantity ?? d.rejectedQuantity ?? 0,
          rejectedQuantity: d.returnQuantity ?? d.rejectedQuantity ?? 0,
          returnReplacementStatus: d.returnReplacementStatus || null,
          remarks: d.remarks || '',
          status: 'Received',
          poCode: d.poCode || d.purchaseOrderCode || null,
          prCode: d.prCode || d.purchaseRequisitionCode || null,
          isPoDetailClosed: Boolean(d.isPoDetailClosed),
          batchNo: d.batchNo || d.batchNumber || null,
          useByDate: d.useByDate || d.bestBeforeDate || d.expiryDate || null,
          subOutletName: d.subOutletName || d.subOutlet?.subOutletName || null,
          subLocationName: d.subLocationName || d.subLocation?.subLocationName || d.locationName || null,
        })),
      });
    } finally {
      setViewLoading(false);
    }
  };

  const closeGrnModal = () => {
    if (acknowledging) return;
    setShowGrnModal(false);
    setGrnTarget(null);
  };

  const handlePrintGrn = (targetGrn) => {
    const activeGrn = targetGrn || grnTarget;
    const grnId = activeGrn?.id;
    if (!grnId) {
      notify.warning('GRN ID not found.');
      return;
    }

    exportGrnReport(
      {
        type: 'GRN_TYPE_1',
        id: Number(grnId),
      },
      {
        fileName: `GRN_Report_${activeGrn?.grnCode || grnId}.pdf`,
        successMessage: 'GRN report downloaded successfully.',
        errorMessage: 'Failed to export GRN report.',
      }
    );
  };

  const handleAcknowledgeGrn = async () => {
    setAcknowledging(true);
    try {
      notify.success('GRN acknowledged successfully.');
      closeGrnModal();
    } catch (err) {
      console.error(err);
      notify.error(err, 'Failed to acknowledge GRN.');
    } finally {
      setAcknowledging(false);
    }
  };

  const filteredRows = useMemo(() => {
    const fromDate = dateRange.from ? new Date(dateRange.from) : null;
    const toDate = dateRange.to ? new Date(dateRange.to) : null;
    if (toDate) toDate.setHours(23, 59, 59, 999);

    const q = searchQuery.trim().toLowerCase();

    return list.filter((item) => {
      const matchesSearch =
        !q ||
        (item.grnCode || '').toLowerCase().includes(q) ||
        (item.poCode || '').toLowerCase().includes(q) ||
        (item.poCodes || []).some((code) => String(code).toLowerCase().includes(q)) ||
        (item.raisedBy || '').toLowerCase().includes(q) ||
        (item.vendorName || '').toLowerCase().includes(q) ||
        (item.outlet || '').toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === 'ALL' ||
        (item.rawStatus || '').toLowerCase() === statusFilter.toLowerCase();

      const itemDate = parseGrnDate(item.rawDate);
      const matchesDate =
        !itemDate ||
        ((!fromDate || itemDate >= fromDate) &&
          (!toDate || itemDate <= toDate));

      return matchesSearch && matchesStatus && matchesDate;
    });
  }, [list, searchQuery, statusFilter, dateRange]);

  useEffect(() => {
    resetPage();
  }, [searchQuery, statusFilter, selectedUnitId, effectiveOutletId, dateRange, resetPage]);

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 font-mono text-xs">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        enableSorting: false,
        size: 45,
      },
      {
        id: 'grnCode',
        accessorFn: (row) => row.grnCode,
        header: ({ column }) => (
          <DataGridColumnHeader title="GRN CODE" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <TruncatedCell
            value={row.original.grnCode}
            widthClass="max-w-full"
            onClick={() => handleViewGrn(row.original)}
            className="font-semibold text-[#084E92] text-xs cursor-pointer hover:underline"
          />
        ),
        enableSorting: false,
        size: 135,
      },
      {
        id: 'poCode',
        accessorFn: (row) => row.poCode,
        header: ({ column }) => (
          <DataGridColumnHeader title="PO CODE" column={column} className="text-xs" />
        ),
        cell: ({ row }) => {
          const poCodes = row.original.poCodes || (row.original.poCode && row.original.poCode !== '—' ? [row.original.poCode] : []);
          const poIds = row.original.purchaseOrderIds || (row.original.purchaseOrderId ? [row.original.purchaseOrderId] : []);
          if (poCodes.length === 0 || row.original.poCode === '—') {
            return <span className="text-gray-400 text-xs">—</span>;
          }
          if (poCodes.length === 1) {
            const poId = poIds[0];
            return (
              <TruncatedCell
                value={poCodes[0]}
                widthClass="max-w-full"
                onClick={poId ? () => navigate(`/purchase/purchase-order-detail/${poId}`) : undefined}
                className={
                  poId
                    ? 'font-semibold text-[#084E92] text-xs cursor-pointer hover:underline'
                    : 'font-semibold text-gray-800 text-xs'
                }
              />
            );
          }
          return (
            <div className="flex flex-wrap gap-1 max-w-full" title={poCodes.join(', ')}>
              {poCodes.map((code, idx) => {
                const poId = poIds[idx];
                return poId ? (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => navigate(`/purchase/purchase-order-detail/${poId}`)}
                    className="inline-block font-mono text-[10px] font-semibold text-[#084E92] bg-blue-50 border border-blue-200 hover:underline px-1 py-0.5 rounded cursor-pointer"
                  >
                    {code}
                  </button>
                ) : (
                  <span
                    key={idx}
                    className="inline-block font-mono text-[10px] font-semibold text-gray-800 bg-gray-100 border border-gray-200 px-1 py-0.5 rounded"
                  >
                    {code}
                  </span>
                );
              })}
            </div>
          );
        },
        enableSorting: false,
        size: 210,
      },
      {
        id: 'grnDate',
        accessorFn: (row) => row.grnDate,
        header: ({ column }) => (
          <DataGridColumnHeader title="GRN DATE" column={column} className="text-xs" />
        ),
        cell: ({ row }) => <span className="text-xs text-gray-700 font-medium whitespace-nowrap">{row.original.grnDate || '—'}</span>,
        enableSorting: false,
        size: 95,
      },
      {
        id: 'outlet',
        accessorFn: (row) => row.outlet,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="text-xs" />
        ),
        cell: ({ row }) => <TruncatedCell value={row.original.outlet} widthClass="max-w-full" />,
        enableSorting: false,
        size: 135,
      },
      {
        id: 'raisedBy',
        accessorFn: (row) => row.raisedBy,
        header: ({ column }) => (
          <DataGridColumnHeader title="RAISED BY" column={column} className="text-xs" />
        ),
        cell: ({ row }) => <TruncatedCell value={row.original.raisedBy || '—'} widthClass="max-w-full" />,
        enableSorting: false,
        size: 110,
      },
      {
        id: 'itemsReceived',
        accessorFn: (row) => row.itemsReceived,
        header: ({ column }) => (
          <DataGridColumnHeader title="ITEMS" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <span className="font-medium text-gray-800 text-xs whitespace-nowrap">{row.original.itemsReceived} Items</span>
        ),
        enableSorting: false,
        size: 85,
      },
      {
        id: 'status',
        accessorFn: (row) => row.status,
        header: ({ column }) => (
          <DataGridColumnHeader title="STATUS" column={column} className="text-xs" />
        ),
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
        enableSorting: false,
        size: 75,
      },
      {
        id: 'action',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTION" column={column} className="text-xs" />
        ),
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => handleViewGrn(row.original)}
            className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5"
            title="View Details"
          >
            <Eye size={16} />
          </button>
        ),
        enableSorting: false,
        size: 60,
      },
    ],
    [pagination.pageIndex, pagination.pageSize, handleViewGrn]
  );

  const displayRows = useMemo(() => {
    if (totalElements > 0 && totalElements === list.length && filteredRows.length > pagination.pageSize) {
      const start = pagination.pageIndex * pagination.pageSize;
      return filteredRows.slice(start, start + pagination.pageSize);
    }
    return filteredRows;
  }, [filteredRows, totalElements, list.length, pagination.pageIndex, pagination.pageSize]);

  const table = useReactTable({
    data: displayRows,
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
    return <AccessDenied pageTitle="GRN List" />;
  }

  return (
    <Container>
      <div className="pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="GRN List"
          description=""
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E7EAF0] text-[#101828] text-xs font-semibold hover:bg-gray-50 transition shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#084E92]" />
                GRN Reports
              </button>
              {(canGenerateGrn || canAdd) && (
                <HeaderActionButton to="/inventory/generate-grn">
                  Generate GRN
                </HeaderActionButton>
              )}
            </div>
          }
        />

        <PageErrorAlert
          error={scopeError || grnError}
          onRetry={scopeError ? retryScope : loadData}
        />

        {/* Search + unit dropdown + status dropdown + date range */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search GRN Code, PO Code, Unit..."
            />
          </div>

          <CompanyScopeFilter />

          {showUnitDropdown && (
            <UnitDropdown units={units} selectedUnitId={selectedUnitId} onChange={setSelectedUnitId} />
          )}

          <StatusDropdown value={statusFilter} onChange={setStatusFilter} />

          <Popover open={dateRangeOpen} onOpenChange={setDateRangeOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="h-10 flex items-center justify-center gap-2 border border-[#C3C6D1] bg-white text-[#101828] px-3.5 text-xs rounded-xl font-medium hover:bg-gray-50 whitespace-nowrap cursor-pointer"
              >
                <CalendarRange size={14} className="text-[#98A2B3]" />
                {dateRange.from || dateRange.to
                  ? `${formatDateShort(dateRange.from) || '...'} - ${formatDateShort(dateRange.to) || '...'}`
                  : 'Date Range'}
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-4 space-y-3 bg-white shadow-xl rounded-xl border border-gray-100">
              <div>
                <label className="text-xs font-medium text-gray-500 mb-1 block">From</label>
                <input
                  type="date"
                  value={dateRange.from}
                  onChange={(e) => setDateRange((prev) => ({ ...prev, from: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500 mb-1 block">To</label>
                <input
                  type="date"
                  value={dateRange.to}
                  onChange={(e) => setDateRange((prev) => ({ ...prev, to: e.target.value }))}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs outline-none"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setDateRange({ from: '', to: '' })}
                  className="text-xs text-gray-500 hover:text-gray-700 cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setDateRangeOpen(false)}
                  className="bg-[#084E92] text-white text-xs font-medium px-3.5 py-1.5 rounded-lg hover:bg-[#063d73] cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Table card (Maximized height for comfortable viewing) */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden shadow-xs">
          {loading || scopeLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading goods received notes…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={totalElements || filteredRows.length}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'fixed',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="rounded-2xl border-0 shadow-none">
                <CardTable className="w-full overflow-x-hidden">
                  <DataGridTable />
                </CardTable>
                <CardFooter className="bg-[#F9FAFC] rounded-b-2xl border-t border-[#E7EAF0] py-2.5">
                  <DataGridPagination />
                </CardFooter>
              </Card>
            </DataGrid>
          )}
        </div>

        <GRNDetailsViewModal
          isOpen={showGrnModal}
          onClose={closeGrnModal}
          grn={grnTarget}
          onPrint={handlePrintGrn}
          onAcknowledge={handleAcknowledgeGrn}
          acknowledging={acknowledging}
          loading={viewLoading}
          exporting={exportingGrn}
        />

        <PurchaseExportReportModal
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          categoryKey="GRN"
        />
      </div>
    </Container>
  );
};

export default GRNListing;
