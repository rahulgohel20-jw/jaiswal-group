import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Download,
  Eye,
  Loader2,
  Package,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { useOrgScope } from '@/hooks/useOrgScope';
import {
  getAllAssetAuditEventsPaginated,
  getAssetUnitLocationsByOrganization,
} from '@/services/apiServices';
import {
  fetchAuditUserMap,
  formatDateOnly,
  parseAuditDateTime,
  resolveAuditUserName,
} from './auditEventHelpers';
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
import { SearchBar } from '@/components/common/SearchBar';
import SearchableSelect from '@/utils/SearchableSelect';
import { notify } from '@/utils/toast';
import { AssetExportReportModal } from '../asset-reports/AssetExportReportModal';

const extractArray = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.content)) return res.data.content;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  return [];
};

const AssetAuditApproval = () => {
  const navigate = useNavigate();
  const auditEventPerms = usePagePermissions('Asset Audit Event');
  const approvalPerms = usePagePermissions(['Asset Audit Approval', 'Approve Asset Audit']);
  const canApproveAudit = Boolean(
    auditEventPerms.isAdmin ||
      auditEventPerms.canApprove ||
      approvalPerms.canView ||
      approvalPerms.canAdd ||
      approvalPerms.canEdit ||
      approvalPerms.canApprove
  );

  const { isOutletUser, isCompanyUser, units, effectiveOutletId } = useOrgScope();

  const [auditEvents, setAuditEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const [sorting, setSorting] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRecords, setTotalRecords] = useState(0);

  const [outletInput, setOutletInput] = useState('All');
  const [locationInput, setLocationInput] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [unitLocations, setUnitLocations] = useState([]);
  const [loadingLocations, setLoadingLocations] = useState(false);
  const [userNameMap, setUserNameMap] = useState({});
  const [exportModalOpen, setExportModalOpen] = useState(false);

  useEffect(() => {
    if (isOutletUser) {
      const targetOutletId = effectiveOutletId || units?.[0]?.id;
      if (targetOutletId) setOutletInput(String(targetOutletId));
    } else if (isCompanyUser && units?.length === 1) {
      setOutletInput(String(units[0].id));
    }
  }, [isOutletUser, isCompanyUser, effectiveOutletId, units]);

  useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [outletInput, locationInput]);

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
        if (!cancelled) setUnitLocations(extractArray(res));
      } catch {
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

  const fetchPendingAudits = useCallback(async () => {
    if (!scopeReady) return;
    try {
      setLoading(true);

      const params = {
        page: pagination.pageIndex,
        size: pagination.pageSize,
        status: 'PENDING_APPROVAL',
      };

      if (outletInput && outletInput !== 'All') {
        params.organizationId = Number(outletInput);
      }
      if (locationInput && locationInput !== 'All') {
        params.assetUnitLocationId = Number(locationInput);
      }

      const res = await getAllAssetAuditEventsPaginated(params);
      const responseData = res?.data?.data || res?.data || res;
      const content = responseData?.content || extractArray(res);

      setAuditEvents(content);
      setTotalPages(responseData?.totalPages ?? 0);
      setTotalRecords(responseData?.totalElements ?? content.length ?? 0);

      const userIds = content.flatMap((ev) => [ev?.submittedBy, ev?.assignedApproverId]);
      fetchAuditUserMap(userIds).then(setUserNameMap).catch(() => {});
    } catch (err) {
      if (!err?.isHandled) {
        notify.error(err, 'Failed to load pending approval audits.');
      }
    } finally {
      setLoading(false);
    }
  }, [scopeReady, pagination.pageIndex, pagination.pageSize, outletInput, locationInput]);

  useEffect(() => {
    if (canApproveAudit) {
      fetchPendingAudits();
    }
  }, [canApproveAudit, fetchPendingAudits]);

  const handleOpenApprovalReview = useCallback(
    (event) => {
      if (!event?.id) return;
      navigate(`/assets/asset-audit-approval/view/${event.id}`, {
        state: {
          returnTo: '/assets/asset-audit-approval',
          auditEvent: event,
        },
      });
    },
    [navigate]
  );

  const outletOptions = useMemo(() => {
    if (!units || units.length === 0) return [];
    return units.map((u) => ({
      value: String(u.id),
      label: u.name || u.companyNameEnglish || `Unit #${u.id}`,
    }));
  }, [units]);

  const locationOptions = useMemo(() => {
    return (unitLocations ?? []).map((loc) => ({
      value: String(loc.id),
      label: loc.locationName || `Location #${loc.id}`,
    }));
  }, [unitLocations]);

  const filteredAuditEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return auditEvents;
    return auditEvents.filter((ev) => {
      const eventCode = String(
        ev.eventCode || `EVT-${String(ev.id).padStart(4, '0')}`
      ).toLowerCase();
      const unitName = String(ev.organizationName || ev.subOutletName || '').toLowerCase();
      const locationName = String(ev.assetUnitLocationName || '').toLowerCase();
      const submitter = resolveAuditUserName(
        ev.submittedBy,
        ev.submittedByName,
        userNameMap,
        ''
      ).toLowerCase();
      return (
        eventCode.includes(q) ||
        unitName.includes(q) ||
        locationName.includes(q) ||
        submitter.includes(q)
      );
    });
  }, [auditEvents, searchQuery, userNameMap]);

  const pendingStats = useMemo(() => {
    const withDiscrepancies = auditEvents.filter(
      (e) => Number(e.totalDiscrepancyQty ?? 0) > 0
    ).length;
    const cleanCount = auditEvents.filter(
      (e) => Number(e.totalDiscrepancyQty ?? 0) === 0
    ).length;
    const totalDiscrepancyQty = auditEvents.reduce(
      (sum, e) => sum + (Number(e.totalDiscrepancyQty ?? 0) || 0),
      0
    );
    return {
      totalPending: totalRecords,
      withDiscrepancies,
      cleanCount,
      totalDiscrepancyQty,
    };
  }, [auditEvents, totalRecords]);

  const columns = useMemo(
    () => [
      {
        id: 'sno',
        header: ({ column }) => (
          <DataGridColumnHeader title="S.NO" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <span className="text-gray-500 py-1.5 text-xs tabular-nums">
            {String(pagination.pageIndex * pagination.pageSize + row.index + 1).padStart(2, '0')}
          </span>
        ),
        size: 40,
        enableSorting: false,
      },
      {
        id: 'id',
        accessorFn: (row) => row.id,
        header: ({ column }) => (
          <DataGridColumnHeader title="EVENT ID" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => handleOpenApprovalReview(row.original)}
            className="font-semibold text-xs text-[#084E92] hover:underline cursor-pointer whitespace-nowrap"
          >
            {row.original.eventCode || `EVT-${String(row.original.id).padStart(4, '0')}`}
          </button>
        ),
        size: 100,
      },
      {
        id: 'organizationName',
        accessorFn: (row) => row.organizationName || row.subOutletName,
        header: ({ column }) => (
          <DataGridColumnHeader title="UNIT" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <span
            className="text-xs font-medium text-gray-800 whitespace-nowrap"
            title={row.original.organizationName || row.original.subOutletName || ''}
          >
            {row.original.organizationName || row.original.subOutletName || `Unit #${row.original.organizationId}`}
          </span>
        ),
        size: 100,
        enableSorting: false,
      },
      {
        id: 'assetUnitLocationName',
        accessorFn: (row) => row.assetUnitLocationName,
        header: ({ column }) => (
          <DataGridColumnHeader title="LOCATION" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <span
            className="text-xs text-gray-700 block max-w-64 break-words"
            title={row.original.assetUnitLocationName || 'All Locations'}
          >
            {row.original.assetUnitLocationName || 'All Locations'}
          </span>
        ),
        size: 200,
        enableSorting: false,
      },
      {
        id: 'auditStartDateTime',
        accessorFn: (row) => row.auditStartDateTime,
        header: ({ column }) => (
          <DataGridColumnHeader title="START DATE" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-800 whitespace-nowrap tabular-nums">
            {formatDateOnly(row.original.auditStartDateTime)}
          </span>
        ),
        size: 90,
        sortingFn: (rowA, rowB, columnId) => {
          const dateA = parseAuditDateTime(rowA.getValue(columnId))?.getTime() || 0;
          const dateB = parseAuditDateTime(rowB.getValue(columnId))?.getTime() || 0;
          return dateA - dateB;
        },
      },
      {
        id: 'auditEndDateTime',
        accessorFn: (row) => row.auditEndDateTime,
        header: ({ column }) => (
          <DataGridColumnHeader title="END DATE" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-gray-800 whitespace-nowrap tabular-nums">
            {formatDateOnly(row.original.auditEndDateTime)}
          </span>
        ),
        size: 90,
        sortingFn: (rowA, rowB, columnId) => {
          const dateA = parseAuditDateTime(rowA.getValue(columnId))?.getTime() || 0;
          const dateB = parseAuditDateTime(rowB.getValue(columnId))?.getTime() || 0;
          return dateA - dateB;
        },
      },
      {
        id: 'submittedBy',
        accessorFn: (row) =>
          resolveAuditUserName(row.submittedBy, row.submittedByName, userNameMap, ''),
        header: ({ column }) => (
          <DataGridColumnHeader title="SUBMITTED BY" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <div className="text-xs leading-tight py-0.5">
            <span className="font-semibold text-gray-800 block truncate max-w-44">
              {resolveAuditUserName(
                row.original.submittedBy,
                row.original.submittedByName,
                userNameMap
              )}
            </span>
            {row.original.submittedAt && (
              <span className="text-[10px] text-gray-500 block mt-0.5 whitespace-nowrap">
                {row.original.submittedAt}
              </span>
            )}
          </div>
        ),
        size: 130,
        enableSorting: false,
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataGridColumnHeader title="ACTIONS" column={column} className="my-1.5 text-[11px]" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-1 whitespace-nowrap">
            <button
              type="button"
              onClick={() => navigate(`/assets/asset-audit-event/view/${row.original.id}`)}
              title="Open Full Audit Report"
              className="text-gray-500 hover:text-blue-600 cursor-pointer p-1 rounded-lg hover:bg-blue-50 transition"
            >
              <Eye size={15} />
            </button>
            <button
              type="button"
              onClick={() => handleOpenApprovalReview(row.original)}
              title="Review & Decide"
              className="text-purple-600 hover:text-purple-800 cursor-pointer p-1 rounded-lg hover:bg-purple-50 transition"
            >
              <ClipboardCheck size={15} />
            </button>
          </div>
        ),
        size: 64,
        enableSorting: false,
      },
    ],
    [pagination.pageIndex, pagination.pageSize, navigate, handleOpenApprovalReview, userNameMap]
  );

  const table = useReactTable({
    data: filteredAuditEvents,
    columns,
    pageCount: totalPages,
    state: { pagination, sorting },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    manualPagination: true,
    manualSorting: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!canApproveAudit) {
    return <AccessDenied pageTitle="Asset Audit Approval" />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-4">
        <PageHeader
          title="Asset Audit Approval"
          actions={
            <HeaderActionButton
              variant="outline"
              onClick={() => setExportModalOpen(true)}
              icon={<Download className="w-3.5 h-3.5" />}
              label="Export"
            />
          }
        />

        {/* Pending Approval Stats Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 text-[#43474F]">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
            <div className="w-9 h-9 rounded-xl bg-[#F3E8FF] text-[#7E22CE] flex items-center justify-center shrink-0">
              <Clock3 size={18} />
            </div>
            <div className="flex flex-col items-end text-right">
              <span className="text-xs font-semibold text-[#00376C]">Pending Approval</span>
              <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
                {pendingStats.totalPending}
              </span>
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
            <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div className="flex flex-col items-end text-right">
              <span className="text-xs font-semibold text-[#00376C]">With Discrepancies</span>
              <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
                {pendingStats.withDiscrepancies}
              </span>
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
            <div className="w-9 h-9 rounded-xl bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0">
              <CheckCircle2 size={18} />
            </div>
            <div className="flex flex-col items-end text-right">
              <span className="text-xs font-semibold text-[#00376C]">Zero Discrepancies</span>
              <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
                {pendingStats.cleanCount}
              </span>
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex items-center justify-between shadow-2xs">
            <div className="w-9 h-9 rounded-xl bg-[#EEF2FE] text-[#2952E3] flex items-center justify-center shrink-0">
              <Package size={18} />
            </div>
            <div className="flex flex-col items-end text-right">
              <span className="text-xs font-semibold text-[#00376C]">Total Discrepancy Qty</span>
              <span className="text-sm sm:text-base font-bold text-gray-900 mt-0.5">
                {pendingStats.totalDiscrepancyQty}
              </span>
            </div>
          </div>
        </div>

        {/* Search + Unit + Location in single row like PurchaseRequisitionList */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <SearchBar
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search Event ID, Unit, Location..."
            />
          </div>
          {!isOutletUser && (
            <div className="min-w-[220px]">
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
          <div className="min-w-[220px]">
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
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-[#E7EAF0] overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[#98A2B3] text-sm">
              <Loader2 size={16} className="animate-spin" />
              Loading pending approvals...
            </div>
          ) : (
            <DataGrid
              table={table}
              recordCount={searchQuery.trim() ? filteredAuditEvents.length : totalRecords}
              className="rounded-2xl"
              tableLayout={{
                dense: true,
                width: 'auto',
                cellBorder: true,
                headerBorder: true,
                rowBorder: true,
              }}
              tableClassNames={{
                headerRow: '[&>th]:!px-2',
                bodyRow: '[&>td]:!px-2',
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
            format: 'PDF',
            organizationId: outletInput !== 'All' ? outletInput : '',
            locationId: locationInput !== 'All' ? locationInput : '',
            auditStatus: 'PENDING_APPROVAL',
          }}
        />
      </div>
    </Container>
  );
};

export default AssetAuditApproval;
