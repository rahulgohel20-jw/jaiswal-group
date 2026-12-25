import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRightLeft,
  Loader2,
  Pencil,
  RefreshCw,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { StatusBadge } from '@/components/production/StatusBadge';
import { fetchShiftClosing } from './shiftClosingApi';
import {
  calculateShiftClosingSummary,
  hasEnteredClosingQty,
  normalizeShiftClosingItem,
} from './shiftClosingCalc';
import LeftoverTransferModal from '../leftover-transfer/LeftoverTransferModal';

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

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '—';
  const str = String(dateStr).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return str;
};

const DISPOSITION_BADGES = {
  WASTAGE: {
    label: 'Wastage (Write-Off)',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  REUSE: {
    label: 'Reuse (Leftover Batch)',
    cls: 'bg-blue-50 text-[#084E92] border-blue-200',
  },
};

const StatCard = ({ label, value, subtext, tone = 'default' }) => {
  const valueColor =
    tone === 'emerald'
      ? 'text-emerald-700'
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

export const ShiftClosingView = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = useMemo(() => location.state || {}, [location.state]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const [headerInfo, setHeaderInfo] = useState({
    id: Number(routeState?.id || routeState?.prefetchedData?.id || 0),
    shiftClosingId: Number(
      routeState?.shiftClosingId || routeState?.prefetchedData?.shiftClosingId || 0
    ),
    productionPlanId: Number(
      routeState?.productionPlanId || routeState?.prefetchedData?.productionPlanId || 0
    ),
    mealTypeId: Number(
      routeState?.mealTypeId || routeState?.prefetchedData?.mealTypeId || 0
    ),
    organizationId: Number(
      routeState?.organizationId || routeState?.prefetchedData?.organizationId || 0
    ),
    subOutletId: Number(
      routeState?.subOutletId || routeState?.prefetchedData?.subOutletId || 0
    ),
    planCode: routeState?.planCode || routeState?.prefetchedData?.planCode || '',
    mealTypeName:
      routeState?.mealTypeName || routeState?.prefetchedData?.mealTypeName || '',
    organizationName:
      routeState?.organizationName ||
      routeState?.prefetchedData?.organizationName ||
      '',
    subOutletName:
      routeState?.subOutletName || routeState?.prefetchedData?.subOutletName || '',
    productionDate: routeState?.prefetchedData?.productionDate || '',
    closingDate: routeState?.prefetchedData?.closingDate || '',
    expectedPlannedPax:
      routeState?.prefetchedData?.universalPax?.expectedPlannedPax ??
      routeState?.prefetchedData?.expectedPlannedPax ??
      null,
    status: String(routeState?.prefetchedData?.status || 'DRAFT').toUpperCase(),
  });

  const [pax, setPax] = useState({
    regularPaidPax: 0,
    visitorPaidPax: 0,
    unpaidPax: 0,
    staffPax: 0,
  });
  const [items, setItems] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [rawData, setRawData] = useState(routeState?.prefetchedData || null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferModalItems, setTransferModalItems] = useState([]);
  const [lastCreatedTransfer, setLastCreatedTransfer] = useState(null);

  const fetchSeqRef = useRef(0);

  const applyData = useCallback(
    (data) => {
      if (!data || typeof data !== 'object') return;
      setRawData(data);

      const resolvedId = Number(data.id ?? data.shiftClosingId ?? routeState?.id ?? 0);
      const resolvedShiftClosingId = Number(
        data.shiftClosingId ?? data.id ?? routeState?.shiftClosingId ?? 0
      );
      const resolvedPlanId = Number(
        data.productionPlanId || routeState?.productionPlanId || 0
      );
      const resolvedMealTypeId = Number(
        data.mealTypeId || routeState?.mealTypeId || 0
      );
      const resolvedOrgId = Number(
        data.organizationId || routeState?.organizationId || 0
      );
      const resolvedSubOutletId = Number(
        data.subOutletId ?? routeState?.subOutletId ?? 0
      );
      const isUnsavedRecord = resolvedId <= 0 && resolvedShiftClosingId <= 0;

      const uPax = data.universalPax || {};
      const expectedPlannedPax =
        uPax.expectedPlannedPax ?? data.expectedPlannedPax ?? null;

      setHeaderInfo({
        id: resolvedId,
        shiftClosingId: resolvedShiftClosingId,
        productionPlanId: resolvedPlanId,
        mealTypeId: resolvedMealTypeId,
        organizationId: resolvedOrgId,
        subOutletId: resolvedSubOutletId,
        planCode:
          data.planCode ||
          routeState?.planCode ||
          (resolvedPlanId ? `PP-${resolvedPlanId}` : '—'),
        mealTypeName:
          data.mealTypeName ||
          routeState?.mealTypeName ||
          (resolvedMealTypeId ? `Meal #${resolvedMealTypeId}` : '—'),
        organizationName:
          data.organizationName ||
          routeState?.organizationName ||
          (resolvedOrgId ? `Org #${resolvedOrgId}` : ''),
        subOutletName:
          data.subOutletName ||
          routeState?.subOutletName ||
          (resolvedSubOutletId ? `Outlet #${resolvedSubOutletId}` : ''),
        productionDate: data.productionDate || '',
        closingDate: data.closingDate || data.productionDate || '',
        expectedPlannedPax,
        status: String(data.status || 'DRAFT').toUpperCase(),
      });

      setPax({
        regularPaidPax: Number(uPax.regularPaidPax ?? data.regularPaidPax ?? 0),
        visitorPaidPax: Number(uPax.visitorPaidPax ?? data.visitorPaidPax ?? 0),
        unpaidPax: Number(uPax.unpaidPax ?? data.unpaidPax ?? 0),
        staffPax: Number(uPax.staffPax ?? data.staffPax ?? 0),
      });

      const rawItems = Array.isArray(data.items) ? data.items : [];
      setItems(
        rawItems.map((it, idx) =>
          normalizeShiftClosingItem(it, idx, { isUnsavedRecord })
        )
      );
      setRemarks(data.remarks ?? '');
    },
    [routeState]
  );

  const loadDetails = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const res = await fetchShiftClosing({
        id: headerInfo.id,
        shiftClosingId: headerInfo.shiftClosingId,
        productionPlanId: headerInfo.productionPlanId,
        mealTypeId: headerInfo.mealTypeId,
        organizationId: headerInfo.organizationId,
        subOutletId: headerInfo.subOutletId,
      });
      if (seq !== fetchSeqRef.current) return;

      if (!isApiSuccess(res)) {
        setError(res?.data?.message || res?.data?.msg || 'Failed to load shift closing details.');
        return;
      }

      const data = res?.data?.data ?? res?.data ?? {};
      applyData(data);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error('Failed to fetch shift closing view:', err);
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          err?.message ||
          'Failed to load shift closing details.'
      );
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [
    headerInfo.id,
    headerInfo.shiftClosingId,
    headerInfo.productionPlanId,
    headerInfo.mealTypeId,
    headerInfo.organizationId,
    headerInfo.subOutletId,
    applyData,
  ]);

  useEffect(() => {
    if (routeState?.prefetchedData) {
      applyData(routeState.prefetchedData);
      return;
    }
    if (
      headerInfo.id > 0 ||
      headerInfo.shiftClosingId > 0 ||
      (headerInfo.productionPlanId > 0 && headerInfo.mealTypeId > 0)
    ) {
      loadDetails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summary = useMemo(
    () => calculateShiftClosingSummary(items, pax),
    [items, pax]
  );

  const isClosed = headerInfo.status === 'CLOSED';
  const reuseItems = useMemo(
    () =>
      items.filter(
        (it) =>
          String(it.disposition || '').toUpperCase() === 'REUSE' &&
          Number(it.closingQty || 0) > 0
      ),
    [items]
  );

  const openLeftoverTransfer = useCallback(
    (targetItems) => {
      const eligible = (targetItems || []).filter(
        (it) =>
          String(it.disposition || '').toUpperCase() === 'REUSE' &&
          Number(it.closingQty || 0) > 0
      );
      if (eligible.length === 0) return;
      setTransferModalItems(eligible);
      setTransferModalOpen(true);
    },
    []
  );
  const primaryUnit = summary.hasMixedUnits ? '' : summary.unitsList[0] || '';
  const cleanOrg = headerInfo.organizationName && headerInfo.organizationName !== '-' ? headerInfo.organizationName.trim() : '';
  const cleanSub = headerInfo.subOutletName && headerInfo.subOutletName !== '-' ? headerInfo.subOutletName.trim() : '';
  const kitchenDisplay =
    cleanOrg && cleanSub && cleanOrg !== cleanSub
      ? `${cleanOrg} — ${cleanSub}`
      : cleanSub || cleanOrg || '—';

  const handleOpenEdit = () => {
    navigate('/production/shift-closing/entry', {
      state: {
        ...headerInfo,
        prefetchedData: rawData || undefined,
      },
    });
  };

  return (
    <Container>
      <div className="space-y-4 pb-12 pt-2">
        <PageHeader
          title="Shift Closing Details"
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              {isClosed && reuseItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => openLeftoverTransfer(reuseItems)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer"
                >
                  <ArrowRightLeft size={14} />
                  Transfer Leftover
                </button>
              )}
              {!isClosed && (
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
                onClick={loadDetails}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => navigate('/production/shift-closing')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to List
              </button>
            </div>
          }
        />

        <PageErrorAlert error={error} onRetry={loadDetails} />

        {lastCreatedTransfer?.id && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-800">
            <span className="font-semibold">
              Leftover transfer{' '}
              <strong>{lastCreatedTransfer.transferCode || `#${lastCreatedTransfer.id}`}</strong>{' '}
              created ({lastCreatedTransfer.status}).
            </span>
            <button
              type="button"
              onClick={() =>
                navigate(`/inventory/stock-transfer-detail/${lastCreatedTransfer.id}`)
              }
              className="px-3 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 transition cursor-pointer"
            >
              View Transfer
            </button>
          </div>
        )}

        {loading && !rawData ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl py-20 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 size={18} className="animate-spin text-[#084E92]" />
            Loading shift closing details...
          </div>
        ) : (
          <>
            {/* Summary Header Banner */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-100 gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-gray-900">
                    {headerInfo.planCode || 'Shift Closing'}
                  </h2>
                  <StatusBadge status={headerInfo.status || 'DRAFT'} />
                  {headerInfo.mealTypeName && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#EFF4FF] text-[#084E92]">
                      {headerInfo.mealTypeName}
                    </span>
                  )}
                </div>
                <div className="text-xs text-gray-500 font-medium">
                  Kitchen: <strong className="text-gray-800">{kitchenDisplay}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 pt-3.5">
                <DetailField
                  label="Production Date"
                  value={formatDisplayDate(headerInfo.productionDate)}
                />
                <DetailField
                  label="Closing Date"
                  value={formatDisplayDate(headerInfo.closingDate)}
                />
                <DetailField
                  label="Expected Pax"
                  value={headerInfo.expectedPlannedPax ?? '—'}
                />
                <DetailField
                  label="Regular Paid Pax"
                  value={summary.regularPaidPax}
                />
                <DetailField
                  label="Visitor Paid Pax"
                  value={summary.visitorPaidPax}
                />
                <DetailField
                  label="Unpaid Pax"
                  value={summary.unpaidPax}
                />
                <DetailField
                  label="Staff Pax"
                  value={summary.staffPax}
                />
              </div>
            </div>

            {/* 4 Key Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Total Actual Pax"
                value={summary.totalActualPax}
                subtext={
                  headerInfo.expectedPlannedPax != null
                    ? `/ ${headerInfo.expectedPlannedPax} planned`
                    : undefined
                }
                tone="blue"
              />
              <StatCard
                label="Total Actual Qty"
                value={`${summary.totalActualQty.toFixed(3)} ${primaryUnit}`.trim()}
              />
              <StatCard
                label="Consumed Qty"
                value={`${summary.totalConsumedQty.toFixed(3)} ${primaryUnit}`.trim()}
                subtext={`(${summary.consumptionPct.toFixed(1)}%)`}
                tone="emerald"
              />
              <StatCard
                label="Leftover Qty"
                value={`${summary.totalClosingQty.toFixed(3)} ${primaryUnit}`.trim()}
                subtext={`Reuse: ${summary.totalReusedQty.toFixed(2)} • Waste: ${summary.totalWastedQty.toFixed(2)}`}
                tone="amber"
              />
            </div>

            {/* Transferred Dishes & Leftovers Read-Only Table */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                    Transferred Dishes &amp; Leftovers
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#084E92]">
                    {items.length} {items.length === 1 ? 'Dish' : 'Dishes'}
                  </span>
                </div>
                {summary.perPaxConsumptionKg > 0 && (
                  <span className="text-xs font-medium text-gray-500">
                    Per-Pax Consumption:{' '}
                    <strong className="text-gray-900">
                      {summary.perPaxConsumptionKg} kg
                    </strong>
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-[#F9FAFC] border-b border-gray-200 text-[10.5px] font-semibold uppercase text-gray-500 whitespace-nowrap">
                      <th className="py-2.5 px-4 w-14">S.NO</th>
                      <th className="py-2.5 px-4">Dish / Recipe</th>
                      <th className="py-2.5 px-4">Batch No.</th>
                      <th className="py-2.5 px-4 text-right">Actual Qty</th>
                      <th className="py-2.5 px-4 text-right">Consumed Qty</th>
                      <th className="py-2.5 px-4 text-right">Leftover Qty</th>
                      <th className="py-2.5 px-4 text-right">Consumption %</th>
                      <th className="py-2.5 px-4">Disposition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-xs text-slate-400">
                          No transferred dishes found for this shift closing record.
                        </td>
                      </tr>
                    ) : (
                      items.map((row, idx) => {
                        const hasClosing = hasEnteredClosingQty(row.closingQty);
                        const dispKey = String(row.disposition || '').toUpperCase();
                        const dispMeta = DISPOSITION_BADGES[dispKey];

                        return (
                          <tr key={row.localKey} className="hover:bg-slate-50/50">
                            <td className="py-2.5 px-4 text-gray-500 font-medium">
                              {String(idx + 1).padStart(2, '0')}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-gray-900">{row.recipeName}</div>
                              {row.remarks && String(row.remarks).trim() && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Note: {row.remarks}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-gray-700 whitespace-nowrap">
                              {row.batchNumber || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-gray-800 whitespace-nowrap">
                              {Number(row.actualQty || 0).toFixed(3)} {row.uom}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 whitespace-nowrap">
                              {row.consumedQty !== null
                                ? `${row.consumedQty.toFixed(3)} ${row.uom}`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-gray-900 whitespace-nowrap">
                              {hasClosing
                                ? `${Number(row.closingQty).toFixed(3)} ${row.uom}`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-[#084E92] whitespace-nowrap">
                              {row.consumptionPct !== null
                                ? `${row.consumptionPct.toFixed(2)}%`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                {dispMeta ? (
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${dispMeta.cls}`}
                                  >
                                    {dispMeta.label}
                                  </span>
                                ) : (
                                  <span className="text-gray-400">—</span>
                                )}
                                {isClosed &&
                                  dispKey === 'REUSE' &&
                                  Number(row.closingQty || 0) > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => openLeftoverTransfer([row])}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-[11px] font-semibold transition cursor-pointer"
                                    >
                                      <ArrowRightLeft size={11} />
                                      Transfer Leftover
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Shift Remarks Card */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs space-y-1">
              <span className="text-[10.5px] text-gray-400 font-semibold uppercase tracking-wider block">
                Shift Remarks
              </span>
              <p className="text-xs text-gray-700 whitespace-pre-wrap leading-relaxed">
                {remarks && String(remarks).trim() ? remarks : 'No shift closing remarks recorded.'}
              </p>
            </div>
          </>
        )}
        {/* Leftover Transfer Modal (Option A — from Shift Closing) */}
        <LeftoverTransferModal
          isOpen={transferModalOpen}
          onClose={() => {
            setTransferModalOpen(false);
            setTransferModalItems([]);
          }}
          mode="SHIFT_CLOSING"
          sourceShiftClosingId={headerInfo.shiftClosingId || headerInfo.id}
          sourceContext={{
            organizationId: headerInfo.organizationId,
            organizationName: headerInfo.organizationName,
            subOutletId: headerInfo.subOutletId,
            subOutletName: headerInfo.subOutletName,
            mealTypeName: headerInfo.mealTypeName,
            planCode: headerInfo.planCode,
          }}
          items={transferModalItems}
          onSuccess={(created) => {
            setLastCreatedTransfer(created || null);
            loadDetails();
          }}
        />
      </div>
    </Container>
  );
};

export default ShiftClosingView;
