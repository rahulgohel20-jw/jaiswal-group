import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Layers,
  Loader2,
  Package,
  PackageCheck,
  PlayCircle,
  RefreshCw,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { AccessDenied } from '@/components/common/AccessDenied';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { usePagePermissions } from '@/utils/permissions';
import { getApiErrorMessage } from '@/utils/toast';
import { getScanReportById } from '@/services/apiServices';
import {
  AUDIT_STATUS_CONFIG,
  fetchUnscannedAssetsForEvent,
  isAuditWindowExpired,
} from './auditEventHelpers';
import AuditAssetsBreakdown from './AuditAssetsBreakdown';

const ViewAssetAuditEvent = () => {
  const { id: eventId } = useParams();
  const navigate = useNavigate();
  const { canView } = usePagePermissions('Asset Audit Event');

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [unscannedAssets, setUnscannedAssets] = useState([]);
  const [totalUnscannedAssets, setTotalUnscannedAssets] = useState(0);
  const [totalUnscannedItems, setTotalUnscannedItems] = useState(0);
  const [loadingUnscanned, setLoadingUnscanned] = useState(false);
  const [unscannedError, setUnscannedError] = useState('');
  const [activeTab, setActiveTab] = useState('scanned');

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
        const resolvedEventId = Number(data.auditEventId || data.id || eventId);
        setLoadingUnscanned(true);
        try {
          const unscanned = await fetchUnscannedAssetsForEvent(resolvedEventId);
          setUnscannedAssets(unscanned.items);
          setTotalUnscannedAssets(unscanned.totalAssets);
          setTotalUnscannedItems(unscanned.totalItems);
        } catch (err) {
          setUnscannedError(getApiErrorMessage(err, 'Failed to load remaining assets.'));
          setUnscannedAssets([]);
          setTotalUnscannedAssets(0);
          setTotalUnscannedItems(0);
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
  const isExpired = isAuditWindowExpired(report.auditEndDateTime);
  const isCancelledOrDone = report.status === 'COMPLETED' || report.status === 'CANCELLED';
  const canStartOrResume =
    !isCancelledOrDone &&
    !isExpired &&
    (report.status === 'NOT_STARTED' || report.status === 'PAUSED' || report.status === 'STARTED');

  const itemsScannedCount = Number(report.totalItemsScanned ?? 0);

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
              disabled={loading || loadingUnscanned}
              onClick={loadAuditDetails}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingUnscanned ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {isExpired && report.status === 'NOT_STARTED' && (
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
                  {report.status === 'PAUSED'
                    ? 'Resume Scanning'
                    : report.status === 'STARTED'
                      ? 'Open Scanner'
                      : 'Start Audit'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Expired Window Alert */}
        {isExpired && !isCancelledOrDone && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-900">
                <p className="font-bold">Audit Window Expired</p>
                <p className="text-amber-700 mt-0.5">
                  {report.status === 'NOT_STARTED'
                    ? 'This event reached its scheduled end time. Extend the end date to start scanning.'
                    : 'This event reached its scheduled end time. Dates cannot be edited once an audit has started.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('scanned')}
            className="bg-white border border-blue-100 rounded-2xl p-4 flex items-center justify-between shadow-2xs hover:border-blue-300 transition text-left cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold text-blue-700 uppercase block">Unique Scanned</span>
              <span className="text-xl font-bold text-gray-900">{report.totalAssetsScanned ?? 0}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('scanned')}
            className="bg-white border border-emerald-100 rounded-2xl p-4 flex items-center justify-between shadow-2xs hover:border-emerald-300 transition text-left cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold text-emerald-700 uppercase block">Items Scanned</span>
              <span className="text-xl font-bold text-emerald-800">{itemsScannedCount}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('remaining')}
            className="bg-white border border-amber-200 rounded-2xl p-4 flex items-center justify-between shadow-2xs hover:border-amber-400 transition text-left cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold text-amber-800 uppercase block">Remaining Assets</span>
              <span className="text-xl font-bold text-amber-900">
                {loadingUnscanned ? '...' : totalUnscannedAssets}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('remaining')}
            className="bg-white border border-orange-200 rounded-2xl p-4 flex items-center justify-between shadow-2xs hover:border-orange-400 transition text-left cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center shrink-0">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div className="text-right">
              <span className="text-[11px] font-semibold text-orange-800 uppercase block">Remaining Items</span>
              <span className="text-xl font-bold text-orange-900">
                {loadingUnscanned ? '...' : totalUnscannedItems}
              </span>
            </div>
          </button>
        </div>

        {/* Scanned & Remaining Assets Breakdown */}
        <AuditAssetsBreakdown
          scannedAssets={scannedAssets}
          unscannedAssets={unscannedAssets}
          totalUnscannedAssets={totalUnscannedAssets}
          loadingUnscanned={loadingUnscanned}
          unscannedError={unscannedError}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
      </div>
    </Container>
  );
};

export default ViewAssetAuditEvent;
