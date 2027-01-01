import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CalendarClock,
  Download,
  History,
  Loader2,
  PlayCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { usePagePermissions } from '@/utils/permissions';
import { getUserIdFromToken } from '@/utils/auth';
import { getApiErrorMessage, notify } from '@/utils/toast';
import { AssetExportReportModal } from '../asset-reports/AssetExportReportModal';
import {
  getScanReportById,
  updateAssetAuditStatus,
} from '@/services/apiServices';
import {
  AUDIT_STATUS_CONFIG,
  fetchAuditUserMap,
  fetchUnscannedAssetsForEvent,
  isAuditWindowExpired,
  resolveAuditUserName,
} from './auditEventHelpers';
import AuditAssetsBreakdown from './AuditAssetsBreakdown';

const ViewAssetAuditEvent = () => {
  const { id: eventId } = useParams();
  const navigate = useNavigate();
  const { canView } = usePagePermissions('Asset Audit Event');
  const currentUserId = useMemo(() => Number(getUserIdFromToken() || 0) || null, []);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [unscannedAssets, setUnscannedAssets] = useState([]);
  const [totalUnscannedAssets, setTotalUnscannedAssets] = useState(0);
  const [totalUnscannedItems, setTotalUnscannedItems] = useState(0);
  const [totalUnaccountedQty, setTotalUnaccountedQty] = useState(0);
  const [loadingUnscanned, setLoadingUnscanned] = useState(false);
  const [unscannedError, setUnscannedError] = useState('');
  const [activeTab, setActiveTab] = useState('scanned');

  // Cancel modal & activity drawer state
  const [cancellingAudit, setCancellingAudit] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [activityDrawerOpen, setActivityDrawerOpen] = useState(false);
  const [userNameMap, setUserNameMap] = useState({});
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const loadAuditDetails = useCallback(async () => {
    if (!eventId) return;
    try {
      setLoading(true);
      setError('');
      setUnscannedError('');

      const res = await getScanReportById(eventId);
      const data = res?.data?.data || res?.data;
      setReport(data || null);

      if (data) {
        fetchAuditUserMap([
          data.submittedBy,
          data.approvedBy,
          data.rejectedBy,
          data.assignedApproverId,
        ])
          .then(setUserNameMap)
          .catch(() => {});

        const resolvedEventId = Number(data.auditEventId || data.id || eventId);
        setLoadingUnscanned(true);
        try {
          const unscanned = await fetchUnscannedAssetsForEvent(resolvedEventId);
          setUnscannedAssets(unscanned.items);
          setTotalUnscannedAssets(unscanned.totalAssets);
          setTotalUnscannedItems(unscanned.totalItems);
          setTotalUnaccountedQty(unscanned.totalUnaccountedQty);
        } catch (err) {
          setUnscannedError(getApiErrorMessage(err, 'Failed to load remaining assets.'));
          setUnscannedAssets([]);
          setTotalUnscannedAssets(0);
          setTotalUnscannedItems(0);
          setTotalUnaccountedQty(0);
        } finally {
          setLoadingUnscanned(false);
        }
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load audit event details.'));
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadAuditDetails();
  }, [loadAuditDetails]);

  const scannedAssets = useMemo(
    () => (Array.isArray(report?.assetDetails) ? report.assetDetails : []),
    [report]
  );

  if (!canView) return <AccessDenied pageTitle="Asset Audit Event" />;

  if (loading && !report) {
    return (
      <Container>
        <div className="mx-auto max-w-6xl py-24 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-[#084E92] animate-spin" />
          <p className="text-sm font-medium text-gray-500">Loading audit event details...</p>
        </div>
      </Container>
    );
  }

  if (error && !report) {
    return (
      <Container>
        <div className="mx-auto max-w-6xl py-6 space-y-4">
          <button
            type="button"
            onClick={() => navigate('/assets/asset-audit-event')}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-gray-700 bg-white border border-[#C3C6D1] hover:bg-gray-50 rounded-xl transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Events</span>
          </button>
          <PageErrorAlert error={error} onRetry={loadAuditDetails} />
        </div>
      </Container>
    );
  }

  if (!report) return null;

  const resolvedEventId = Number(report.auditEventId || report.id || eventId);
  const statusConfig = AUDIT_STATUS_CONFIG[report.status] || {
    label: report.status || 'Unknown',
    className: 'text-gray-700 border-gray-200 bg-gray-50',
  };
  const statusUpper = String(report.status || '').toUpperCase();
  const isExpired = isAuditWindowExpired(report.auditEndDateTime);
  const isCancelledOrDone = statusUpper === 'COMPLETED' || statusUpper === 'CANCELLED';
  const isPendingApproval = statusUpper === 'PENDING_APPROVAL';
  const canStartOrResume =
    !isCancelledOrDone &&
    !isPendingApproval &&
    !isExpired &&
    (statusUpper === 'NOT_STARTED' || statusUpper === 'PAUSED' || statusUpper === 'STARTED');

  const itemsScannedCount = Number(report.totalItemsScanned ?? 0);
  const discrepanciesList = Array.isArray(report?.discrepancies) ? report.discrepancies : undefined;
  const totalDiscrepancyCount = Number(
    report.totalDiscrepancyQty ??
      (Array.isArray(discrepanciesList)
        ? discrepanciesList.reduce((sum, d) => sum + (Number(d?.qty ?? 1) || 1), 0)
        : 0)
  );
  const totalLocMismatches = Number(report.totalLocationMismatches ?? 0);
  const totalCustMismatches = Number(report.totalCustodianMismatches ?? 0);

  const handleCancelAudit = async () => {
    setCancellingAudit(true);
    try {
      await updateAssetAuditStatus(resolvedEventId, {
        status: 'CANCELLED',
        remarks: 'Cancelled by user',
        updatedBy: currentUserId || 1,
      });
      setConfirmCancelOpen(false);
      await loadAuditDetails();
    } catch (err) {
      if (!err?.isHandled) {
        notify.error(err, 'Failed to cancel audit event.');
      }
    } finally {
      setCancellingAudit(false);
    }
  };

  const hasApprovalTrail = Boolean(
    report.submittedAt ||
      report.submittedBy ||
      report.approvedAt ||
      report.approvedBy ||
      report.rejectedAt ||
      report.rejectedBy ||
      (Array.isArray(report.approvalHistory) && report.approvalHistory.length > 0)
  );

  return (
    <Container>
      <div className="mx-auto max-w-6xl pt-2 pb-10 space-y-4">
        {/* Hero Header */}
        <div className="rounded-2xl bg-gradient-to-r from-[#084E92] to-[#0B65BD] px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-4 flex-wrap shadow-sm">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/assets/asset-audit-event')}
              className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-white hover:bg-white/25 transition cursor-pointer shrink-0"
              title="Back to Events"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  {report.eventCode || `EVT-${String(resolvedEventId).padStart(4, '0')}`}
                </h1>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusConfig.className}`}>
                  {statusConfig.label}
                </span>
              </div>
              <p className="text-blue-100/85 text-xs mt-0.5">
                {report.organizationName ? `${report.organizationName} • ` : ''}
                Physical Verification &amp; Asset Audit Report
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition cursor-pointer"
              title="Export Audit Report (PDF / CSV & Filters)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>

            <button
              type="button"
              disabled={loading || loadingUnscanned}
              onClick={loadAuditDetails}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingUnscanned ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {!isCancelledOrDone && (
              <button
                type="button"
                disabled={cancellingAudit}
                onClick={() => setConfirmCancelOpen(true)}
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-red-500/90 hover:bg-red-600 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            )}

            {hasApprovalTrail && (
              <button
                type="button"
                onClick={() => setActivityDrawerOpen(true)}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition cursor-pointer"
                title="View Approval Activity"
              >
                <History className="w-3.5 h-3.5" />
                <span>Approval Activity</span>
              </button>
            )}

            {isExpired &&
              (statusUpper === 'NOT_STARTED' ||
                statusUpper === 'STARTED' ||
                statusUpper === 'PAUSED') && (
                <button
                  type="button"
                  onClick={() => navigate(`/assets/asset-audit-event/create/${resolvedEventId}?mode=edit-date`)}
                  className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-amber-950 text-xs font-bold transition cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Extend End Date</span>
                </button>
              )}

            {canStartOrResume && (
              <button
                type="button"
                onClick={() => navigate(`/assets/asset-audit-event/create/${resolvedEventId}`)}
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-white hover:bg-blue-50 text-[#084E92] text-xs font-bold transition cursor-pointer shadow-xs"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                <span>
                  {statusUpper === 'PAUSED'
                    ? 'Resume Audit'
                    : statusUpper === 'STARTED'
                      ? 'Continue Audit'
                      : 'Start Audit'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Expired Window Alert */}
        {isExpired && !isCancelledOrDone && !isPendingApproval && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-900">
                <p className="font-bold">Audit Window Expired</p>
                <p className="text-amber-700 mt-0.5">
                  {statusUpper === 'NOT_STARTED'
                    ? 'This event reached its scheduled end time. Extend the end date to start scanning.'
                    : 'This event reached its scheduled end time. Extend the end date to continue scanning.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Compact Icon-Free 4x2 KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('scanned')}
            className="bg-white border border-blue-100 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs hover:border-blue-300 transition text-left cursor-pointer"
          >
            <span className="text-[10px] font-semibold text-blue-700 uppercase truncate">Total Unique Assets Scanned</span>
            <span className="text-base font-bold text-gray-900 mt-0.5 tabular-nums">{report.totalAssetsScanned ?? 0}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('scanned')}
            className="bg-white border border-emerald-100 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs hover:border-emerald-300 transition text-left cursor-pointer"
          >
            <span className="text-[10px] font-semibold text-emerald-700 uppercase truncate">Total Assets Item Scanned</span>
            <span className="text-base font-bold text-emerald-800 mt-0.5 tabular-nums">{itemsScannedCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('remaining')}
            className="bg-white border border-amber-200 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs hover:border-amber-400 transition text-left cursor-pointer"
          >
            <span className="text-[10px] font-semibold text-amber-800 uppercase truncate">Total Unaccounted Assets</span>
            <span className="text-base font-bold text-amber-900 mt-0.5 tabular-nums">
              {loadingUnscanned ? '...' : totalUnaccountedQty}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('discrepancies')}
            className="bg-white border border-purple-200 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs hover:border-purple-400 transition text-left cursor-pointer"
          >
            <span className="text-[10px] font-semibold text-purple-800 uppercase truncate">Total Discrepancies</span>
            <span className="text-base font-bold text-purple-900 mt-0.5 tabular-nums">{totalDiscrepancyCount}</span>
          </button>

          <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs">
            <span className="text-[10px] font-semibold text-slate-600 uppercase truncate">Total Assets Assigned</span>
            <span className="text-base font-bold text-gray-900 mt-0.5 tabular-nums">
              {report.totalAssignedQty ?? itemsScannedCount + totalUnscannedItems}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('remaining')}
            className="bg-white border border-yellow-200 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs hover:border-yellow-400 transition text-left cursor-pointer"
          >
            <span className="text-[10px] font-semibold text-yellow-800 uppercase truncate">Total Remaining Assets</span>
            <span className="text-base font-bold text-yellow-900 mt-0.5 tabular-nums">
              {loadingUnscanned ? '...' : totalUnscannedAssets}
            </span>
          </button>

          <div className="bg-white border border-orange-200 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs">
            <span className="text-[10px] font-semibold text-orange-700 uppercase truncate">Total Location Mismatches</span>
            <span className="text-base font-bold text-orange-900 mt-0.5 tabular-nums">{totalLocMismatches}</span>
          </div>

          <div className="bg-white border border-rose-200 rounded-xl px-3 py-2 flex flex-col justify-between shadow-2xs">
            <span className="text-[10px] font-semibold text-rose-700 uppercase truncate">Total Custodian Mismatches</span>
            <span className="text-base font-bold text-rose-900 mt-0.5 tabular-nums">{totalCustMismatches}</span>
          </div>
        </div>

        {/* Scanned, Remaining & Discrepancy Breakdown */}
        <AuditAssetsBreakdown
          scannedAssets={scannedAssets}
          unscannedAssets={unscannedAssets}
          discrepancies={discrepanciesList}
          totalUnscannedAssets={totalUnscannedAssets}
          loadingUnscanned={loadingUnscanned}
          unscannedError={unscannedError}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onRefreshRemaining={loadAuditDetails}
        />
      </div>

      {/* Right Drawer: Approval Activity */}
      {activityDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => setActivityDrawerOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white h-full shadow-2xl border-l border-gray-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div className="flex items-center gap-2">
                <History size={16} className="text-[#084E92]" />
                <h3 className="text-sm font-bold text-gray-900">Approval Activity</h3>
              </div>
              <button
                type="button"
                onClick={() => setActivityDrawerOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
                aria-label="Close drawer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
              {!hasApprovalTrail ? (
                <p className="text-gray-500 italic">No approval activity recorded yet.</p>
              ) : (
                <>
                  {(report.submittedAt || report.submittedBy) && (
                    <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#084E92]">Submitted</span>
                        <span className="text-[11px] text-gray-500">{report.submittedAt || '-'}</span>
                      </div>
                      <p className="text-gray-800 font-semibold">
                        {resolveAuditUserName(report.submittedBy, report.submittedByName, userNameMap)}
                      </p>
                      {report.submissionComment && (
                        <p className="text-[11px] text-gray-600 italic pt-0.5">
                          "{report.submissionComment}"
                        </p>
                      )}
                    </div>
                  )}

                  {(report.rejectedAt || report.rejectedBy) && (
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-800">Rejected / Sent Back</span>
                        <span className="text-[11px] text-gray-500">{report.rejectedAt || '-'}</span>
                      </div>
                      <p className="text-gray-800 font-semibold">
                        {resolveAuditUserName(report.rejectedBy, report.rejectedByName, userNameMap)}
                      </p>
                      {report.rejectionComment && (
                        <p className="text-[11px] text-amber-900 italic pt-0.5">
                          "{report.rejectionComment}"
                        </p>
                      )}
                    </div>
                  )}

                  {(report.approvedAt || report.approvedBy) && (
                    <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-emerald-800">Approved</span>
                        <span className="text-[11px] text-gray-500">{report.approvedAt || '-'}</span>
                      </div>
                      <p className="text-gray-800 font-semibold">
                        {resolveAuditUserName(report.approvedBy, report.approvedByName, userNameMap)}
                      </p>
                      {report.approvalComment && (
                        <p className="text-[11px] text-emerald-900 italic pt-0.5">
                          "{report.approvalComment}"
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancel Modal */}
      {confirmCancelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-gray-900">Cancel Asset Audit Event?</h3>
            <p className="text-xs text-gray-600">
              Cancelling moves this audit permanently to <span className="font-semibold">CANCELLED</span>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={cancellingAudit}
                onClick={() => setConfirmCancelOpen(false)}
                className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
              >
                Keep Open
              </button>
              <button
                type="button"
                disabled={cancellingAudit}
                onClick={handleCancelAudit}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {cancellingAudit ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      <AssetExportReportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        categoryKey="AUDIT_QR"
        initialReportType="ASSET_AUDIT_EVENT_REPORT"
        allowedReportTypes={['ASSET_AUDIT_EVENT_REPORT', 'ASSET_AUDIT_DISCREPANCY_REPORT']}
        initialFilters={{
          format: 'PDF',
          auditEventId: String(resolvedEventId),
          auditEventLabel: `${report.eventCode || `EVT-${String(resolvedEventId).padStart(4, '0')}`}${
            report.organizationName ? ` • ${report.organizationName}` : ''
          }${report.assetUnitLocationName ? ` (${report.assetUnitLocationName})` : ''}`,
          organizationId: report.organizationId ? String(report.organizationId) : '',
          locationId: report.assetUnitLocationId ? String(report.assetUnitLocationId) : '',
        }}
      />
    </Container>
  );
};

export default ViewAssetAuditEvent;
