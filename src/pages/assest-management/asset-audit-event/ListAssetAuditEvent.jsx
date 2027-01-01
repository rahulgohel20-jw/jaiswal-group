import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useOrgScope } from '@/hooks/useOrgScope';
import {
  Calendar,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  Filter,
  PauseCircle,
  PlayCircle,
  CalendarClock,
  XCircle,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  getAllAssetAuditEventsPaginated,
  getAssetUnitLocationsByOrganization,
} from '@/services/apiServices.js';
import {
  AUDIT_STATUS_CONFIG,
  formatDateOnly,
  isAuditWindowExpired,
  parseAuditDateTime,
} from './auditEventHelpers';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardFooter, CardTable } from '@/components/ui/card';
import { DataGrid } from '@/components/ui/data-grid';
import { DataGridColumnHeader } from '@/components/ui/data-grid-column-header';
import { DataGridPagination } from '@/components/ui/data-grid-pagination';
import { DataGridTable } from '@/components/ui/data-grid-table';
import { Container } from '@/components/common/container';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageHeader } from '@/components/common/PageHeader';
import { CodeCell } from '@/components/common/CodeCell';
import { SearchBar } from '@/components/common/SearchBar';
import SearchableSelect from '@/utils/SearchableSelect';
import { notify } from '@/utils/toast';
import { AssetExportReportModal } from '../asset-reports/AssetExportReportModal';

// Helper to normalize backend response arrays
const extractArray = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.content)) return res.data.content;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  return [];
};

const AuditStatusBadge = ({ status }) => {
  const config = AUDIT_STATUS_CONFIG[status] || {
    label: status || 'Unknown',
    className: 'text-gray-600',
  };
  return (
    <span
      title={config.label}
      className={`font-semibold text-xs block truncate max-w-full ${config.className.replace(/\bbg-\S+|\bborder-\S+/g, '').trim()}`}
    >
      {config.label}
    </span>
  );
};

const TruncatedCell = ({
  value,
  widthClass = 'max-w-full',
  className = 'text-gray-800 font-medium',
}) => (
  <span title={value || '—'} className={`block truncate text-xs ${className} ${widthClass}`}>
    {value || '—'}
  </span>
);

const ListAssetAuditEvent = () => {
  const { canAdd, canView } = usePagePermissions('Asset Audit Event');
  const { isOutletUser, isCompanyUser, units, effectiveOutletId } = useOrgScope();

  const [auditEvents, setAuditEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  // Pagination & Sorting States
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRecords, setTotalRecords] = useState(0);

  // Filters State
  const [searchQuery, setSearchQuery] = useState('');
  const [outletInput, setOutletInput] = useState('All');
  const [statusInput, setStatusInput] = useState('All');
  const [locationInput, setLocationInput] = useState('All');
  const [unitLocations, setUnitLocations] = useState([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const navigate = useNavigate();

  // Outlet Scope Initialization
  useEffect(() => {
    if (isOutletUser) {
      const targetOutletId = effectiveOutletId || units?.[0]?.id;
      if (targetOutletId) setOutletInput(String(targetOutletId));
    } else if (isCompanyUser && units?.length === 1) {
      setOutletInput(String(units[0].id));
    }
  }, [isOutletUser, isCompanyUser, effectiveOutletId, units]);

  // Reset page index on filter change (not needed on client-side sort)
  useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [outletInput, locationInput, statusInput]);

  // Fetch Locations dropdown when Outlet changes
  useEffect(() => {
    setLocationInput('All');
    if (!outletInput || outletInput === 'All') {
      setUnitLocations([]);
      return;
    }

    let cancelled = false;
    const fetchLocations = async () => {
      try {
        setLoadingLocations(true);
        const res = await getAssetUnitLocationsByOrganization(outletInput);
        if (!cancelled) {
          setUnitLocations(extractArray(res));
        }
      } catch (err) {
        if (!cancelled) setUnitLocations([]);
      } finally {
        if (!cancelled) setLoadingLocations(false);
      }
    };
    fetchLocations();
    return () => {
      cancelled = true;
    };
  }, [outletInput]);

  const scopeReady = useMemo(() => {
    if (isOutletUser) return outletInput !== 'All';
    if (isCompanyUser) {
      if (!units || units.length === 0) return false;
      if (units.length === 1) return outletInput !== 'All';
    }
    return true;
  }, [isOutletUser, isCompanyUser, units, outletInput]);
  // Server-side fetching for paginated records and server-side filters
  const fetchAuditEvents = useCallback(async () => {
    if (!scopeReady) return;
    try {
      setLoading(true);

      const params = {
        page: pagination.pageIndex,
        size: pagination.pageSize,
      };

      if (outletInput && outletInput !== 'All') {
        params.organizationId = Number(outletInput);
      }

      if (locationInput && locationInput !== 'All') {
        params.assetUnitLocationId = Number(locationInput);
      }

      if (statusInput && statusInput !== 'All') {
        params.status = statusInput;
      }

      const res = await getAllAssetAuditEventsPaginated(params);
      const responseData = res?.data?.data || res?.data || res;
      const content = responseData?.content || extractArray(res);

      setAuditEvents(content);
      setTotalPages(responseData?.totalPages ?? 0);
      setTotalRecords(responseData?.totalElements ?? 0);
    } catch (err) {
      if (!err?.isHandled) {
        notify.error(err, 'Failed to load audit events.');
      }
    } finally {
      setLoading(false);
    }
  }, [
    scopeReady,
    pagination.pageIndex,
    pagination.pageSize,
    outletInput,
    locationInput,
    statusInput,
  ]);

  useEffect(() => {
    fetchAuditEvents();
  }, [fetchAuditEvents]);

  // Options memoization
  const outletOptions = useMemo(() => {
    if (!units || units.length === 0) return [];
    return units.map((u) => ({
      value: String(u.id),
      label: u.name || u.companyNameEnglish || `Outlet #${u.id}`,
    }));
  }, [units]);

  const locationOptions = useMemo(() => {
    return (unitLocations ?? []).map((loc) => ({
      value: String(loc.id),
      label: loc.locationName || `Location #${loc.id}`,
    }));
  }, [unitLocations]);

  // Client-side search filtering over loaded events
  const filteredAuditEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return auditEvents;
    return auditEvents.filter((event) => {
      const eventCode = String(
        event.eventCode || `EVT-${String(event.id).padStart(4, '0')}`
      ).toLowerCase();
      const unitName = String(
        event.organizationName || event.subOutletName || ''
      ).toLowerCase();
      const locationName = String(event.assetUnitLocationName || '').toLowerCase();
      return (
        eventCode.includes(q) ||
        unitName.includes(q) ||
        locationName.includes(q)
      );
    });
  }, [auditEvents, searchQuery]);

  // Top Statistics Counters
  const stats = useMemo(() => {
    const startedCount = auditEvents.filter((e) => String(e.status || '').toUpperCase() === 'STARTED').length;
    const pausedCount = auditEvents.filter((e) => String(e.status || '').toUpperCase() === 'PAUSED').length;
    const pendingApprovalCount = auditEvents.filter((e) => String(e.status || '').toUpperCase() === 'PENDING_APPROVAL').length;
    const completedCount = auditEvents.filter((e) => String(e.status || '').toUpperCase() === 'COMPLETED').length;
    const cancelledCount = auditEvents.filter((e) => String(e.status || '').toUpperCase() === 'CANCELLED').length;

    return [
      {
        title: 'Total Audits',
        value: String(totalRecords),
        icon: <Calendar size={18} />,
        iconBg: 'bg-[#D5E3FF]',
        iconColor: 'text-[#00376C]',
      },
      {
        title: 'Started',
        value: String(startedCount),
        icon: <PlayCircle size={18} />,
        iconBg: 'bg-[#E0F2FE]',
        iconColor: 'text-[#0369A1]',
      },
      {
        title: 'Paused',
        value: String(pausedCount),
        icon: <PauseCircle size={18} />,
        iconBg: 'bg-[#FFEDD5]',
        iconColor: 'text-[#C2410C]',
      },
      {
        title: 'Pending Approval',
        value: String(pendingApprovalCount),
        icon: <Clock3 size={18} />,
        iconBg: 'bg-[#F3E8FF]',
        iconColor: 'text-[#7E22CE]',
      },
      {
        title: 'Completed',
        value: String(completedCount),
        icon: <CheckCircle2 size={18} />,
        iconBg: 'bg-[#DCFCE7]',
        iconColor: 'text-[#15803D]',
      },
      {
        title: 'Cancelled',
        value: String(cancelledCount),
        icon: <XCircle size={18} />,
        iconBg: 'bg-[#FEE2E2]',
        iconColor: 'text-[#B91C1C]',
      },
    ];
  }, [totalRecords, auditEvents]);

  const columns = useMemo(() => [
    {
      id: 'sno',
      header: ({ column }) => <DataGridColumnHeader title="S.NO" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => (
        <span className="text-gray-500 py-2 text-xs">
          {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
        </span>
      ),
      size: 45,
      enableSorting: false,
    },
    {
      id: 'id',
      accessorFn: (row) => row.id,
      header: ({ column }) => <DataGridColumnHeader title="EVENT ID" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => (
        <CodeCell
          code={row.original.eventCode || `EVT-${String(row.original.id).padStart(4, '0')}`}
          maxWidth="max-w-full"
          className="text-xs"
          onClick={() => navigate(`/assets/asset-audit-event/view/${row.original.id}`)}
        />
      ),
      size: 130,
      enableSorting: true,
      sortingFn: 'basic',
    },
    {
      id: 'subOutletName',
      accessorFn: (row) => row.organizationName || row.subOutletName || row.subOutletId,
      header: ({ column }) => <DataGridColumnHeader title="UNIT" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => (
        <TruncatedCell
          value={row.original.organizationName || row.original.subOutletName || `Unit #${row.original.organizationId}`}
        />
      ),
      size: 115,
      enableSorting: false,
    },
    {
      id: 'assetUnitLocationName',
      accessorFn: (row) => row.assetUnitLocationName || row.assetUnitLocationId,
      header: ({ column }) => <DataGridColumnHeader title="LOCATION" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => (
        <TruncatedCell value={row.original.assetUnitLocationName} />
      ),
      size: 180,
      enableSorting: false,
    },
    {
      id: 'auditStartDateTime',
      accessorFn: (row) => row.auditStartDateTime,
      header: ({ column }) => <DataGridColumnHeader title="START DATE" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => (
        <span className="text-gray-800 font-medium whitespace-nowrap text-xs">
          {formatDateOnly(row.original.auditStartDateTime)}
        </span>
      ),
      size: 105,
      enableSorting: true,
      // Date comparator for chronological sorting
      sortingFn: (rowA, rowB, columnId) => {
        const dateA = parseAuditDateTime(rowA.getValue(columnId))?.getTime() || 0;
        const dateB = parseAuditDateTime(rowB.getValue(columnId))?.getTime() || 0;
        return dateA - dateB;
      },
    },
    {
      id: 'auditEndDateTime',
      accessorFn: (row) => row.auditEndDateTime,
      header: ({ column }) => <DataGridColumnHeader title="END DATE" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => {
        const isExpired = isAuditWindowExpired(row.original.auditEndDateTime);
        return (
          <div className="flex flex-col leading-tight">
            <span className="text-xs font-medium text-gray-800 whitespace-nowrap">
              {formatDateOnly(row.original.auditEndDateTime)}
            </span>
            {isExpired && (
              <span className="text-[10px] font-semibold text-red-500 whitespace-nowrap mt-0.5">
                (Expired)
              </span>
            )}
          </div>
        );
      },
      size: 110,
      enableSorting: true,
      // Date comparator for chronological sorting
      sortingFn: (rowA, rowB, columnId) => {
        const dateA = parseAuditDateTime(rowA.getValue(columnId))?.getTime() || 0;
        const dateB = parseAuditDateTime(rowB.getValue(columnId))?.getTime() || 0;
        return dateA - dateB;
      },
    },
    {
      id: 'status',
      accessorFn: (row) => row.status,
      header: ({ column }) => <DataGridColumnHeader title="STATUS" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => <AuditStatusBadge status={row.original.status || 'NOT_STARTED'} />,
      size: 135,
      enableSorting: false,
    },
    {
      id: 'actions',
      header: ({ column }) => <DataGridColumnHeader title="ACTIONS" column={column} className="my-2 text-xs" />,
      cell: ({ row }) => {
        const event = row.original;
        const statusUpper = String(event.status || '').toUpperCase();
        const isExpired = isAuditWindowExpired(event.auditEndDateTime);
        const isCancelledOrDone =
          statusUpper === 'CANCELLED' ||
          statusUpper === 'COMPLETED' ||
          statusUpper === 'PENDING_APPROVAL';

        return (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <button
              type="button"
              onClick={() => navigate(`/assets/asset-audit-event/view/${event.id}`)}
              title="View Report & Scans"
              className="text-gray-500 hover:text-green-600 cursor-pointer p-0.5 rounded hover:bg-green-50 transition"
            >
              <Eye size={16} />
            </button>

            {!isCancelledOrDone &&
              !isExpired &&
              (statusUpper === 'PAUSED' ||
                statusUpper === 'NOT_STARTED' ||
                statusUpper === 'STARTED') && (
                <button
                  type="button"
                  onClick={() => navigate(`/assets/asset-audit-event/create/${event.id}`)}
                  title={
                    statusUpper === 'PAUSED'
                      ? 'Resume Audit'
                      : statusUpper === 'STARTED'
                        ? 'Continue Audit'
                        : 'Start Audit'
                  }
                  className="text-gray-500 hover:text-blue-600 cursor-pointer p-0.5 rounded hover:bg-blue-50 transition"
                >
                  <PlayCircle size={16} />
                </button>
              )}

            {isExpired &&
              (statusUpper === 'NOT_STARTED' ||
                statusUpper === 'STARTED' ||
                statusUpper === 'PAUSED') && (
                <button
                  type="button"
                  onClick={() => navigate(`/assets/asset-audit-event/create/${event.id}?mode=edit-date`)}
                  title={
                    statusUpper === 'NOT_STARTED'
                      ? 'Expired: Extend End Date to Start'
                      : 'Expired: Extend End Date to Continue'
                  }
                  className="text-amber-500 hover:text-amber-600 cursor-pointer p-0.5 rounded hover:bg-amber-50 transition"
                >
                  <CalendarClock size={16} />
                </button>
              )}
          </div>
        );
      },
      size: 75,
      enableSorting: false,
    },
  ], [pagination.pageIndex, pagination.pageSize, navigate]);

  const table = useReactTable({
    data: filteredAuditEvents,
    columns,
    pageCount: totalPages,
    state: {
      pagination,
      sorting,
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    manualPagination: true,
    manualSorting: false, // Enables TanStack client-side sorting on table data
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!canView) return <AccessDenied pageTitle="Asset Audit Event" />;

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title="Asset Audit Events"
          actions={
            <div className="flex items-center gap-2 flex-wrap">
              <HeaderActionButton
                variant="outline"
                onClick={() => setExportModalOpen(true)}
                icon={<Download className="w-3.5 h-3.5" />}
                label="Export"
              />
              {canAdd && (
                <HeaderActionButton to="/assets/asset-audit-event/create">
                  Create New Audit Event
                </HeaderActionButton>
              )}
            </div>
          }
        />

        {/* 1. Statistics Cards Row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-[#43474F]">
          {stats.map((item) => (
            <div
              key={item.title}
              className="bg-white border border-[#E7EAF0] rounded-2xl p-3 flex items-center justify-between shadow-2xs"
            >
              <div className={`w-8 h-8 rounded-xl ${item.iconBg} ${item.iconColor} flex items-center justify-center shrink-0`}>
                {item.icon}
              </div>
              <div className="flex flex-col items-end text-right">
                <span className="text-[11px] font-semibold text-[#00376C] truncate">{item.title}</span>
                <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">{item.value}</span>
              </div>
            </div>
          ))}
        </div>

        {/* 2. Search + Unit + Location + Status aligned in one row */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex-1 min-w-[280px]">
            <SearchBar
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search Event ID, Unit, Location..."
            />
          </div>

          {!isOutletUser && (
            <div className="w-[160px] shrink-0">
              <SearchableSelect
                name="outletFilter"
                value={outletInput === 'All' ? '' : outletInput}
                onChange={(e) => setOutletInput(e.target.value || 'All')}
                placeholder="All Units"
                options={outletOptions}
                isClearable={true}
              />
            </div>
          )}

          <div className="w-[175px] shrink-0">
            <SearchableSelect
              name="locationFilter"
              value={locationInput === 'All' ? '' : locationInput}
              onChange={(e) => setLocationInput(e.target.value || 'All')}
              placeholder={
                loadingLocations
                  ? 'Loading...'
                  : outletInput === 'All'
                    ? 'Select Unit First'
                    : 'All Locations'
              }
              options={locationOptions}
              disabled={outletInput === 'All' || loadingLocations}
              isClearable={true}
            />
          </div>

          <div className="relative w-[165px] shrink-0">
            <Filter size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#98A2B3] pointer-events-none" />
            <Select value={statusInput} onValueChange={(val) => setStatusInput(val)}>
              <SelectTrigger className="h-10 w-full pl-10 pr-8 rounded-xl border border-[#C3C6D1] bg-white text-sm text-[#101828] font-medium focus:outline-none focus:ring-2 focus:ring-[#084E92]/15 focus:border-[#084E92]">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent className="rounded-xl border border-gray-200 bg-white shadow-lg text-xs">
                <SelectItem value="All" className="text-xs cursor-pointer">All Status</SelectItem>
                <SelectItem value="NOT_STARTED" className="text-xs cursor-pointer">Not Started</SelectItem>
                <SelectItem value="STARTED" className="text-xs cursor-pointer">Started</SelectItem>
                <SelectItem value="PAUSED" className="text-xs cursor-pointer">Paused</SelectItem>
                <SelectItem value="PENDING_APPROVAL" className="text-xs cursor-pointer">Pending Approval</SelectItem>
                <SelectItem value="COMPLETED" className="text-xs cursor-pointer">Completed</SelectItem>
                <SelectItem value="CANCELLED" className="text-xs cursor-pointer">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* 3. DataGrid Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading audit events…
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={searchQuery.trim() ? filteredAuditEvents.length : totalRecords}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'fixed',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
            >
              <Card className="rounded-t-none border-t-0 rounded-2xl">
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

        <AssetExportReportModal
          isOpen={exportModalOpen}
          onClose={() => setExportModalOpen(false)}
          categoryKey="AUDIT_QR"
          initialReportType="ASSET_AUDIT_EVENT_REPORT"
          allowedReportTypes={['ASSET_AUDIT_EVENT_REPORT', 'ASSET_AUDIT_DISCREPANCY_REPORT']}
          initialFilters={{
            format: 'CSV',
            organizationId: outletInput !== 'All' ? outletInput : '',
            locationId: locationInput !== 'All' ? locationInput : '',
            auditStatus: statusInput !== 'All' ? statusInput : '',
          }}
        />

      </div>
    </Container>
  );
};

export default ListAssetAuditEvent;