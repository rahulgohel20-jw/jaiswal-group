import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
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
import { GetPrepWaste } from '@/services/apiServices';

const WASTE_TYPE_LABELS = {
  PEELING: 'Peeling',
  TRIMMING: 'Trimming',
  SPOILED: 'Spoiled',
  CLEANING: 'Cleaning',
  CUTTING: 'Cutting',
  EXCESS: 'Excess',
  OTHER: 'Other',
};

const normalizeImageList = (rawValue) => {
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    return trimmed ? [trimmed] : [];
  }
  if (!Array.isArray(rawValue)) return [];
  return rawValue
    .map((img) => {
      if (typeof img === 'string') return img.trim();
      if (img && typeof img === 'object') {
        return String(
          img.url || img.imageUrl || img.path || img.filePath || img.dataUrl || ''
        ).trim();
      }
      return '';
    })
    .filter(Boolean);
};

const normalizeIncomingEntry = (item, idx) => {
  const issued = Number(item.issuedQuantity ?? item.totalQty ?? 0);
  const waste = Number(item.wasteQuantity ?? item.wasteQty ?? 0);
  const actual = Number(item.actualUsedQuantity ?? 0);
  const wastePct =
    item.wastePercentage !== undefined && item.wastePercentage !== null
      ? Number(item.wastePercentage)
      : issued > 0
        ? Number(((waste / issued) * 100).toFixed(2))
        : 0;
  const rawType = String(item.wasteType || 'PEELING').toUpperCase();

  return {
    localKey: `entry-${item.id || idx}-${idx}`,
    id: Number(item.id) || 0,
    rawMaterialId: Number(item.rawMaterialId) || 0,
    rawMaterialName:
      item.rawMaterialName ||
      item.ingredient ||
      (item.rawMaterialId ? `Material #${item.rawMaterialId}` : '—'),
    uom: item.uomSymbol || item.unitSymbol || item.unitName || item.uomName || item.uom || 'kg',
    materialSource: item.materialSource || '',
    issuedQuantity: issued,
    wasteQuantity: waste,
    actualUsedQuantity: actual,
    wastePercentage: wastePct,
    wasteType: rawType,
    remarks: item.remarks ?? '',
    images: normalizeImageList(
      item.imageUrl ?? item.images ?? item.imageList ?? item.imageUrls ?? item.photoUrls
    ),
  };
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

const formatQtyValue = (val) => {
  const num = Number(val || 0);
  return Number.isFinite(num) ? Number(num.toFixed(3)).toString() : '0';
};

const StatCard = ({ label, value, subtext, tone = 'default' }) => {
  const valueColor =
    tone === 'rose'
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

export const PreparationWasteView = () => {
  const navigate = useNavigate();
  const { planId } = useParams();
  const location = useLocation();
  const navState = useMemo(() => location.state || {}, [location.state]);
  const existingRecord = navState.prepWasteRecord || null;

  const productionPlanId = Number(
    navState.productionPlanId ?? existingRecord?.productionPlanId ?? planId ?? 0
  );
  const mealTypeId = Number(navState.mealTypeId ?? existingRecord?.mealTypeId ?? 0);

  const [planCode, setPlanCode] = useState(
    navState.planCode || existingRecord?.planCode || (productionPlanId ? `PP-${productionPlanId}` : '')
  );
  const [productionDate, setProductionDate] = useState(
    navState.productionDate || existingRecord?.productionDate || ''
  );
  const [mealTypeName, setMealTypeName] = useState(
    navState.mealTypeName || existingRecord?.mealTypeName || (mealTypeId ? `Meal #${mealTypeId}` : '—')
  );
  const [kitchenName, setKitchenName] = useState(
    navState.kitchenLocationName || existingRecord?.kitchenLocationName || existingRecord?.kitchenName || '—'
  );
  const [status, setStatus] = useState(
    String(navState.status || existingRecord?.status || 'DRAFT').toUpperCase()
  );
  const [summaryUom, setSummaryUom] = useState('kg');
  const [entries, setEntries] = useState(() => {
    const incoming = Array.isArray(navState.entries)
      ? navState.entries
      : Array.isArray(existingRecord?.entries)
        ? existingRecord.entries
        : [];
    return incoming.map(normalizeIncomingEntry);
  });
  const [notes, setNotes] = useState(navState.notes || existingRecord?.notes || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);

  const fetchSeqRef = useRef(0);

  const fetchDetails = useCallback(async () => {
    if (!productionPlanId || !mealTypeId) return;
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const res = await GetPrepWaste({
        mealTypeId,
        productionPlanId,
      });
      if (seq !== fetchSeqRef.current) return;

      const data = res?.data?.data ?? res?.data;
      if (!data || typeof data !== 'object') return;

      const ctx = data.productionContext || {};
      if (ctx.planCode || data.planCode) setPlanCode(ctx.planCode || data.planCode);
      if (ctx.productionDate || data.productionDate) {
        setProductionDate(String(ctx.productionDate || data.productionDate).split('T')[0]);
      }
      if (ctx.mealTypeName || data.mealTypeName) {
        setMealTypeName(ctx.mealTypeName || data.mealTypeName);
      }
      if (ctx.kitchenName || data.kitchenLocationName || data.kitchenName) {
        setKitchenName(ctx.kitchenName || data.kitchenLocationName || data.kitchenName);
      }
      if (data.status) {
        setStatus(String(data.status).toUpperCase());
      }
      if (data.quickSummary?.uomSymbol) {
        setSummaryUom(data.quickSummary.uomSymbol);
      }
      if (Array.isArray(data.entries)) {
        setEntries(data.entries.map((item, idx) => normalizeIncomingEntry(item, idx)));
      }
      if (data.notes !== undefined && data.notes !== null) {
        setNotes(String(data.notes));
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error('Failed to fetch preparation waste details:', err);
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          err?.message ||
          'Failed to load preparation waste details.'
      );
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [productionPlanId, mealTypeId]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  const totals = useMemo(() => {
    const issued = entries.reduce((sum, item) => sum + (Number(item.issuedQuantity) || 0), 0);
    const actualUsed = entries.reduce((sum, item) => sum + (Number(item.actualUsedQuantity) || 0), 0);
    const waste = entries.reduce((sum, item) => sum + (Number(item.wasteQuantity) || 0), 0);
    const wasteEntriesCount = entries.filter((item) => (Number(item.wasteQuantity) || 0) > 0).length;
    const wastePct = issued > 0 ? Number(((waste / issued) * 100).toFixed(2)) : 0;
    return {
      issued: formatQtyValue(issued),
      actualUsed: formatQtyValue(actualUsed),
      waste: formatQtyValue(waste),
      wasteEntriesCount,
      wastePct,
    };
  }, [entries]);

  const isLocked = ['SUBMITTED', 'APPROVED', 'COMPLETED'].includes(
    String(status || '').trim().toUpperCase()
  );

  const handleOpenEdit = () => {
    navigate(`/production/plans/${productionPlanId || 0}/prep-waste`, {
      state: {
        mode: 'edit',
        prepWasteRecord: existingRecord,
        productionPlanId,
        planCode,
        mealTypeId,
        mealTypeName,
        productionDate,
        kitchenLocationName: kitchenName,
        entries,
        notes,
        status,
      },
    });
  };

  return (
    <Container>
      <div className="space-y-4 pb-12 pt-2">
        <PageHeader
          title="Preparation Waste Details"
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              {!isLocked && (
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
                onClick={() => navigate('/production/prep-waste')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to List
              </button>
            </div>
          }
        />

        <PageErrorAlert error={error} onRetry={fetchDetails} />

        {loading && entries.length === 0 ? (
          <div className="bg-white border border-[#E5E7EB] rounded-2xl py-20 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 size={18} className="animate-spin text-[#084E92]" />
            Loading preparation waste details...
          </div>
        ) : (
          <>
            {/* Summary Header Banner */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-100 gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-gray-900">
                    {planCode || 'Preparation Waste'}
                  </h2>
                  <StatusBadge status={status} />
                  {mealTypeName && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#EFF4FF] text-[#084E92]">
                      {mealTypeName}
                    </span>
                  )}
                </div>
                <div className="text-xs text-gray-500 font-medium">
                  Kitchen: <strong className="text-gray-800">{kitchenName || '—'}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3.5">
                <DetailField label="Production Plan" value={planCode || '—'} />
                <DetailField
                  label="Production Date"
                  value={formatDisplayDate(productionDate)}
                />
                <DetailField label="Meal Type" value={mealTypeName || '—'} />
                <DetailField label="Kitchen" value={kitchenName || '—'} />
              </div>
            </div>

            {/* Quick Summary Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                label="Total Issued Qty"
                value={`${totals.issued} ${summaryUom}`}
                tone="blue"
              />
              <StatCard
                label="Waste Entries"
                value={totals.wasteEntriesCount}
                subtext={`of ${entries.length} ingredients`}
                tone="amber"
              />
              <StatCard
                label="Total Prep Waste"
                value={`${totals.waste} ${summaryUom}`}
                subtext={`(${totals.wastePct}%)`}
                tone="rose"
              />
            </div>

            {/* Preparation Waste Entries Read-Only Table */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden shadow-2xs">
              <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                    Preparation Waste Entries
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#084E92]">
                    {entries.length} {entries.length === 1 ? 'Record' : 'Records'}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-[#F9FAFC] border-b border-gray-200 text-[10.5px] font-semibold uppercase text-gray-500 whitespace-nowrap">
                      <th className="py-2.5 px-4 w-14">S.NO</th>
                      <th className="py-2.5 px-4">Ingredient</th>
                      <th className="py-2.5 px-4">Waste Type</th>
                      <th className="py-2.5 px-4 text-right">Issued Qty</th>
                      <th className="py-2.5 px-4 text-right">Actual Used Qty</th>
                      <th className="py-2.5 px-4 text-right">Waste Qty</th>
                      <th className="py-2.5 px-4 text-right">Waste %</th>
                      <th className="py-2.5 px-4">Remarks</th>
                      <th className="py-2.5 px-4 text-center">Images</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {entries.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-xs text-slate-400">
                          No preparation waste entries found.
                        </td>
                      </tr>
                    ) : (
                      entries.map((item, idx) => {
                        const typeLabel =
                          WASTE_TYPE_LABELS[item.wasteType] || item.wasteType || '—';
                        return (
                          <tr key={item.localKey} className="hover:bg-slate-50/50">
                            <td className="py-2.5 px-4 text-gray-500 font-medium">
                              {String(idx + 1).padStart(2, '0')}
                            </td>
                            <td className="py-2.5 px-4">
                              <div className="font-semibold text-gray-900">
                                {item.rawMaterialName}
                              </div>
                              {item.materialSource && (
                                <div className="text-[10px] text-slate-400 uppercase font-medium">
                                  {item.materialSource}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 whitespace-nowrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                {typeLabel}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-gray-800 whitespace-nowrap">
                              {formatQtyValue(item.issuedQuantity)} {item.uom}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-gray-800 whitespace-nowrap">
                              {formatQtyValue(item.actualUsedQuantity)} {item.uom}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-rose-600 whitespace-nowrap">
                              {formatQtyValue(item.wasteQuantity)} {item.uom}
                            </td>
                            <td className="py-2.5 px-4 text-right font-semibold text-amber-700 whitespace-nowrap">
                              {Number(item.wastePercentage || 0).toFixed(2)}%
                            </td>
                            <td className="py-2.5 px-4 text-gray-600 max-w-[220px]">
                              {item.remarks && String(item.remarks).trim() ? (
                                <span className="break-words">{item.remarks}</span>
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-center whitespace-nowrap">
                              {Array.isArray(item.images) && item.images.length > 0 ? (
                                <div className="inline-flex items-center gap-1.5">
                                  {item.images.map((imgUrl, imgIdx) => (
                                    <button
                                      key={imgIdx}
                                      type="button"
                                      onClick={() =>
                                        setPreviewImage({
                                          url: imgUrl,
                                          title: `${item.rawMaterialName} — Photo ${imgIdx + 1}`,
                                        })
                                      }
                                      className="w-8 h-8 rounded-lg border border-gray-200 overflow-hidden hover:ring-2 hover:ring-[#084E92]/40 transition cursor-pointer"
                                      title="View photo"
                                    >
                                      <img
                                        src={imgUrl}
                                        alt={item.rawMaterialName}
                                        className="w-full h-full object-cover"
                                      />
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-gray-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Notes Card */}
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 shadow-2xs space-y-1">
              <span className="text-[10.5px] text-gray-400 font-semibold uppercase tracking-wider block">
                Notes
              </span>
              <p className="text-xs text-gray-700 whitespace-pre-wrap leading-relaxed">
                {notes && String(notes).trim() ? notes : 'No additional notes recorded.'}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Image Preview Modal */}
      <Dialog open={Boolean(previewImage)} onOpenChange={(open) => !open && setPreviewImage(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <ImageIcon size={15} className="text-[#084E92]" />
              {previewImage?.title || 'Waste Photo'}
            </DialogTitle>
          </DialogHeader>
          {previewImage?.url && (
            <div className="rounded-xl overflow-hidden border border-gray-200 bg-slate-50 flex items-center justify-center max-h-[65vh]">
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="max-h-[62vh] w-auto object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Container>
  );
};

export default PreparationWasteView;
