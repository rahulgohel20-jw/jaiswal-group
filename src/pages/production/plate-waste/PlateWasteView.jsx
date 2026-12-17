import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Image as ImageIcon,
  Loader2,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { StatusBadge } from '@/components/production/StatusBadge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getPlateWaste } from '@/services/apiServices';
import {
  calculatePlateWasteMetrics,
  getApiMessage,
  isApiSuccess,
} from './plateWasteUtils';

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '—';
  const str = String(dateStr).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return str;
};

const WASTE_STATUS_BADGE_MAP = {
  ACCEPTABLE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  MODERATE: 'bg-amber-50 text-amber-700 border-amber-200',
  HIGH: 'bg-orange-50 text-orange-700 border-orange-200',
  CRITICAL: 'bg-rose-50 text-rose-700 border-rose-200',
};

const StatCard = ({ label, value, subtext, tone = 'default' }) => {
  const valueColor =
    tone === 'emerald'
      ? 'text-emerald-700'
      : tone === 'rose'
        ? 'text-rose-600'
        : tone === 'amber'
          ? 'text-amber-700'
          : tone === 'blue'
            ? 'text-[#084E92]'
            : 'text-gray-900';

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-xl p-3.5 flex flex-col justify-between shadow-2xs">
      <span className="text-[11px] font-medium text-gray-500">{label}</span>
      <div className="flex items-baseline gap-1.5 mt-1 flex-wrap">
        <span className={`text-sm sm:text-base font-bold ${valueColor}`}>
          {value}
        </span>
        {subtext && (
          <span className="text-[11px] font-medium text-gray-400">{subtext}</span>
        )}
      </div>
    </div>
  );
};

const DetailField = ({ label, value }) => (
  <div className="min-w-0">
    <span className="text-[10.5px] text-gray-400 font-semibold uppercase tracking-wider block">
      {label}
    </span>
    <span
      className="text-xs font-semibold text-gray-800 block mt-0.5 truncate"
      title={typeof value === 'string' ? value : undefined}
    >
      {value ?? '—'}
    </span>
  </div>
);

export const PlateWasteView = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = useMemo(() => location.state || {}, [location.state]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [record, setRecord] = useState(() => ({
    id: Number(routeState?.id || 0),
    plateWasteId: Number(routeState?.plateWasteId || routeState?.id || 0),
    plateWasteCode: routeState?.plateWasteCode || '',
    productionPlanId: Number(routeState?.productionPlanId || 0),
    planCode: routeState?.planCode || '',
    mealTypeId: Number(routeState?.mealTypeId || 0),
    mealTypeName: routeState?.mealTypeName || '',
    organizationId: Number(routeState?.organizationId || 0),
    organizationName: routeState?.organizationName || '',
    subOutletId: Number(routeState?.subOutletId || 0),
    subOutletName: routeState?.subOutletName || '',
    subLocationId: Number(routeState?.subLocationId || 0),
    subLocationName: routeState?.subLocationName || '',
    recordingDate: routeState?.recordingDate || '',
    productionDate: routeState?.productionDate || '',
    status: String(routeState?.status || 'DRAFT').trim().toUpperCase(),
    totalProductionPax: 0,
    paxPlanned: 0,
    totalPaxServed: 0,
    totalMealDispatchedKg: 0,
    kitchenNotUsedQty: 0,
    serviceLeftoverQty: 0,
    totalPlateWasteKg: 0,
    mealWasteStatus: 'ACCEPTABLE',
    primaryReason: '',
    collectionMethod: '',
    detailedReasons: [],
    remarks: '',
    photoUrl: '',
  }));

  const fetchSeqRef = useRef(0);

  const fetchDetails = useCallback(async () => {
    const hasIdentity = record.id > 0 || record.plateWasteId > 0;
    const hasContext =
      record.productionPlanId > 0 && record.mealTypeId > 0 && record.organizationId > 0;
    if (!hasIdentity && !hasContext) return;

    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const res = await getPlateWaste({
        id: record.id || 0,
        plateWasteId: record.plateWasteId || 0,
        productionPlanId: record.productionPlanId || 0,
        mealTypeId: record.mealTypeId || 0,
        organizationId: record.organizationId || 0,
        subOutletId: record.subOutletId || 0,
        subLocationId: record.subLocationId || 0,
      });

      if (seq !== fetchSeqRef.current) return;

      if (!isApiSuccess(res)) {
        setError(getApiMessage(res, null, 'Failed to load plate waste details.'));
        return;
      }

      const data = res?.data?.data ?? res?.data ?? {};
      setRecord((prev) => ({
        ...prev,
        id: Number(data.id ?? prev.id ?? 0),
        plateWasteId: Number(data.plateWasteId ?? data.id ?? prev.plateWasteId ?? 0),
        plateWasteCode:
          data.plateWasteCode ||
          data.wasteNo ||
          prev.plateWasteCode ||
          (data.plateWasteId || data.id ? `PW-${data.plateWasteId || data.id}` : ''),
        productionPlanId: Number(data.productionPlanId ?? prev.productionPlanId ?? 0),
        planCode:
          data.planCode ||
          prev.planCode ||
          (data.productionPlanId ? `PP-${data.productionPlanId}` : ''),
        mealTypeId: Number(data.mealTypeId ?? prev.mealTypeId ?? 0),
        mealTypeName: data.mealTypeName || prev.mealTypeName || '',
        organizationId: Number(data.organizationId ?? prev.organizationId ?? 0),
        organizationName: data.organizationName || prev.organizationName || '',
        subOutletId: Number(data.subOutletId ?? prev.subOutletId ?? 0),
        subOutletName: data.subOutletName || prev.subOutletName || '',
        subLocationId: Number(data.subLocationId ?? prev.subLocationId ?? 0),
        subLocationName: data.subLocationName || prev.subLocationName || '',
        recordingDate: data.recordingDate || data.productionDate || prev.recordingDate || '',
        productionDate: data.productionDate || prev.productionDate || '',
        status: String(
          data.status ?? (data.isDraft === false ? 'SUBMITTED' : prev.status || 'DRAFT')
        )
          .trim()
          .toUpperCase(),
        totalProductionPax: Number(data.totalProductionPax ?? data.totalProduction ?? 0),
        paxPlanned: Number(data.paxPlanned ?? data.plannedPax ?? 0),
        totalPaxServed: Number(data.totalPaxServed ?? data.paxServed ?? 0),
        totalMealDispatchedKg: Number(
          data.totalMealDispatchedKg ?? data.dispatchedQtyKg ?? 0
        ),
        kitchenNotUsedQty: Number(data.kitchenNotUsedQty ?? 0),
        serviceLeftoverQty: Number(
          data.serviceLeftoverQty ?? data.unservedLeftover ?? 0
        ),
        totalPlateWasteKg: Number(data.totalPlateWasteKg ?? 0),
        mealWasteStatus: String(data.mealWasteStatus || 'ACCEPTABLE').toUpperCase(),
        primaryReason: data.primaryReason || '',
        collectionMethod: data.collectionMethod || '',
        detailedReasons: Array.isArray(data.detailedReasons) ? data.detailedReasons : [],
        remarks: data.remarks || '',
        photoUrl: data.photoUrl || '',
      }));
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error('Failed to fetch plate waste view:', err);
      setError(getApiMessage(null, err, 'Failed to load plate waste details.'));
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [
    record.id,
    record.plateWasteId,
    record.productionPlanId,
    record.mealTypeId,
    record.organizationId,
    record.subOutletId,
    record.subLocationId,
  ]);

  useEffect(() => {
    fetchDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const metrics = useMemo(
    () =>
      calculatePlateWasteMetrics({
        totalMealDispatchedKg: record.totalMealDispatchedKg,
        serviceLeftoverQty: record.serviceLeftoverQty,
        totalPlateWasteKg: record.totalPlateWasteKg,
        totalPaxServed: record.totalPaxServed,
      }),
    [
      record.totalMealDispatchedKg,
      record.serviceLeftoverQty,
      record.totalPlateWasteKg,
      record.totalPaxServed,
    ]
  );

  const normalizedStatus = String(record.status || '').trim().toUpperCase();
  const isLocked =
    normalizedStatus === 'SUBMITTED' ||
    normalizedStatus === 'COMPLETED' ||
    normalizedStatus === 'APPROVED';

  const outletKitchenDisplay =
    Array.from(
      new Set(
        [record.organizationName, record.subOutletName, record.subLocationName]
          .map((v) => (v && String(v).trim() !== '-' ? String(v).trim() : ''))
          .filter(Boolean)
      )
    ).join(' • ') || '—';

  const displayCode =
    record.plateWasteCode ||
    (record.plateWasteId ? `PW-${record.plateWasteId}` : '') ||
    record.planCode ||
    'Plate Waste Entry';

  const handleOpenEdit = () => {
    navigate('/production/plate-waste/create', {
      state: {
        mode: 'edit',
        id: record.id,
        plateWasteId: record.plateWasteId,
        productionPlanId: record.productionPlanId,
        mealTypeId: record.mealTypeId,
        organizationId: record.organizationId,
        subOutletId: record.subOutletId,
        subLocationId: record.subLocationId,
        planCode: record.planCode,
        mealTypeName: record.mealTypeName,
        organizationName: record.organizationName,
        subOutletName: record.subOutletName,
        subLocationName: record.subLocationName,
      },
    });
  };

  return (
    <Container>
      <div className="space-y-4 pb-12 pt-2">
        <PageHeader
          title="Plate Waste Details"
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              {!loading && !isLocked && (
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer"
                >
                  <Pencil size={13} />
                  Edit
                </button>
              )}
              <button
                type="button"
                onClick={fetchDetails}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => navigate('/production/plate-waste')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to List
              </button>
            </div>
          }
        />

        <PageErrorAlert error={error} onRetry={fetchDetails} />

        {loading && !record.planCode && !record.totalPlateWasteKg ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl py-20 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 size={18} className="animate-spin text-[#084E92]" />
            Loading plate waste details...
          </div>
        ) : (
          <>
            {/* Summary Header Banner */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-100 gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-gray-900">
                    {displayCode}
                  </h2>
                  <StatusBadge status={record.status} />
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      WASTE_STATUS_BADGE_MAP[record.mealWasteStatus] ||
                      'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {record.mealWasteStatus}
                  </span>
                </div>
                <div className="text-xs text-gray-500 font-medium">
                  Location: <strong className="text-gray-800">{outletKitchenDisplay}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3.5">
                <DetailField
                  label="Production Plan"
                  value={record.planCode || (record.productionPlanId ? `PP-${record.productionPlanId}` : '—')}
                />
                <DetailField
                  label="Recording Date"
                  value={formatDisplayDate(record.recordingDate || record.productionDate)}
                />
                <DetailField
                  label="Meal Type"
                  value={record.mealTypeName || (record.mealTypeId ? `Meal #${record.mealTypeId}` : '—')}
                />
                <DetailField
                  label="Waste Level"
                  value={record.mealWasteStatus}
                />
              </div>
            </div>

            {/* 4 Key Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Total Meal Dispatched"
                value={`${Number(record.totalMealDispatchedKg || 0).toFixed(3)} kg`}
                tone="blue"
              />
              <StatCard
                label="Pax Served / Planned"
                value={`${record.totalPaxServed} / ${record.paxPlanned}`}
                subtext="Pax"
                tone="emerald"
              />
              <StatCard
                label="Total Plate Waste"
                value={`${Number(record.totalPlateWasteKg || 0).toFixed(3)} kg`}
                subtext={`(${metrics.plateWastePct}%)`}
                tone="rose"
              />
              <StatCard
                label="Waste Per Person"
                value={`${metrics.wastePerPersonKg} kg`}
                subtext={`(${metrics.wastePerPersonGram} g)`}
                tone="amber"
              />
            </div>

            {/* Meal & Plate Waste Quantities */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs space-y-3.5">
              <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider pb-2.5 border-b border-gray-100">
                Meal &amp; Quantity Breakdown
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                <DetailField
                  label="Production Pax"
                  value={`${record.totalProductionPax} Pax`}
                />
                <DetailField
                  label="Pax Served"
                  value={`${record.totalPaxServed} Pax`}
                />
                <DetailField
                  label="Kitchen Not Used"
                  value={`${Number(record.kitchenNotUsedQty || 0).toFixed(3)} kg`}
                />
                <DetailField
                  label="Service Leftover"
                  value={`${Number(record.serviceLeftoverQty || 0).toFixed(3)} kg`}
                />
                <DetailField
                  label="Est. Served Qty"
                  value={`${metrics.estimatedServedQtyKg} kg`}
                />
                <DetailField
                  label="Est. Consumed Qty"
                  value={`${metrics.estimatedConsumedQtyKg} kg`}
                />
              </div>
            </div>

            {/* Assessment, Remarks & Optional Photo */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs space-y-3.5">
              <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider pb-2.5 border-b border-gray-100">
                Assessment &amp; Remarks
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <DetailField
                  label="Primary Reason"
                  value={record.primaryReason || '—'}
                />
                <DetailField
                  label="Waste Collection Method"
                  value={record.collectionMethod || '—'}
                />
                <div>
                  <span className="text-[10.5px] text-gray-400 font-semibold uppercase tracking-wider block">
                    Photo
                  </span>
                  {record.photoUrl ? (
                    <button
                      type="button"
                      onClick={() => setPreviewOpen(true)}
                      className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-gray-200 hover:border-[#084E92] bg-slate-50 text-xs font-semibold text-[#084E92] cursor-pointer transition"
                    >
                      <ImageIcon size={13} />
                      View Attached Photo
                    </button>
                  ) : (
                    <span className="text-xs font-medium text-gray-400 block mt-0.5">
                      No photo attached
                    </span>
                  )}
                </div>
              </div>

              {Array.isArray(record.detailedReasons) && record.detailedReasons.length > 0 && (
                <div className="pt-1">
                  <span className="text-[10.5px] text-gray-400 font-semibold uppercase tracking-wider block mb-1.5">
                    Detailed Reasons
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {record.detailedReasons.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-[#084E92] border border-blue-100"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2.5 border-t border-gray-100">
                <span className="text-[10.5px] text-gray-400 font-semibold uppercase tracking-wider block mb-1">
                  Remarks
                </span>
                <p className="text-xs text-gray-700 whitespace-pre-wrap leading-relaxed">
                  {record.remarks && String(record.remarks).trim()
                    ? record.remarks
                    : 'No remarks recorded.'}
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Photo Preview Modal */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-gray-900">
              Plate Waste Photo
            </DialogTitle>
          </DialogHeader>
          {record.photoUrl && (
            <div className="rounded-xl overflow-hidden border border-gray-200 bg-slate-50 flex items-center justify-center max-h-[65vh]">
              <img
                src={record.photoUrl}
                alt="Plate waste enlarged"
                className="max-h-[62vh] w-auto object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Container>
  );
};

export default PlateWasteView;
