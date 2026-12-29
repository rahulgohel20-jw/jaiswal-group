import { numberToWords } from '@/pages/purchase-order-requests/utils/taxUtils';

export const MANUAL_PURCHASE_STATUS = {
  PENDING: 'PENDING',
  SENT_FOR_APPROVAL: 'SENT_FOR_APPROVAL',
  IN_PROGRESS: 'IN_PROGRESS',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
};

export const MANUAL_PURCHASE_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Draft' },
  { value: 'SENT_FOR_APPROVAL', label: 'Sent for Approval' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

const MANUAL_PURCHASE_STATUS_LABELS = {
  PENDING: 'Draft',
  DRAFT: 'Draft',
  SENT_FOR_APPROVAL: 'Sent for Approval',
  IN_PROGRESS: 'In Progress',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  CLOSED: 'Closed',
};

export const normalizeManualPurchaseStatus = (status) => {
  const upper = String(status || 'PENDING').trim().toUpperCase();
  if (!upper || upper === 'DRAFT') return MANUAL_PURCHASE_STATUS.PENDING;
  return upper;
};

export const getManualPurchaseStatusLabel = (status) => {
  const upper = String(status || '').trim().toUpperCase();
  if (!upper) return 'Draft';
  return MANUAL_PURCHASE_STATUS_LABELS[upper] || formatEnumLabel(upper);
};

export const PURCHASE_TYPES = [
  { value: 'CREDIT_PURCHASE', label: 'Credit Purchase' },
  { value: 'CASH_PURCHASE', label: 'Cash Purchase' },
  { value: 'PETTY_CASH', label: 'Petty Cash' },
];

export const PAYMENT_STATUSES = [
  { value: 'UNPAID', label: 'Unpaid' },
  { value: 'PARTIAL', label: 'Partial' },
  { value: 'PAID', label: 'Paid' },
];

export const MANUAL_PURCHASE_ITEM_TYPES = [
  { value: 'RAW_MATERIAL', label: 'Raw Material' },
  { value: 'ASSET', label: 'Asset' },
  { value: 'MENU_ITEM', label: 'Menu Item' },
  { value: 'FINISHED_FOOD', label: 'Finished Food' },
  { value: 'JOB_WORK_SERVICE', label: 'Job Work / Repair Line' },
];

export const DEFAULT_PAYMENT_MODES = [
  { value: 'BANK_TRANSFER', label: 'Bank Transfer / NEFT' },
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'CARD', label: 'Card' },
  { value: 'CREDIT', label: 'Credit' },
];

export const ITEM_TYPE_BADGE_COLORS = {
  RAW_MATERIAL: 'bg-blue-50 text-blue-700 border-blue-200',
  ASSET: 'bg-amber-50 text-amber-700 border-amber-200',
  SEMI_FINISHED: 'bg-purple-50 text-purple-700 border-purple-200',
  PACKAGING: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  KITCHEN_CONSUMABLE: 'bg-orange-50 text-orange-700 border-orange-200',
  MENU_ITEM: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  FINISHED_FOOD: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  JOB_WORK_SERVICE: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const STATUS_COLORS = {
  PENDING: { text: 'text-amber-600', badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  DRAFT: { text: 'text-amber-600', badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  SENT_FOR_APPROVAL: { text: 'text-blue-600', badge: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
  IN_PROGRESS: { text: 'text-indigo-600', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-500' },
  APPROVED: { text: 'text-emerald-600', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  REJECTED: { text: 'text-rose-600', badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500' },
  CANCELLED: { text: 'text-gray-500', badge: 'bg-gray-100 text-gray-600 border-gray-200', dot: 'bg-gray-400' },
};

export const PAYMENT_STATUS_COLORS = {
  UNPAID: 'bg-rose-50 text-rose-700 border-rose-200',
  PARTIAL: 'bg-amber-50 text-amber-700 border-amber-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const formatEnumLabel = (val) => {
  if (!val) return '—';
  return String(val)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

export const getItemTypeLabel = (itemType) => {
  const found = MANUAL_PURCHASE_ITEM_TYPES.find((t) => t.value === itemType);
  return found ? found.label : formatEnumLabel(itemType);
};

export const getPurchaseTypeLabel = (purchaseType) => {
  const found = PURCHASE_TYPES.find((t) => t.value === purchaseType);
  return found ? found.label : formatEnumLabel(purchaseType);
};

export const getPaymentStatusLabel = (paymentStatus) => {
  const found = PAYMENT_STATUSES.find((t) => t.value === paymentStatus);
  return found ? found.label : formatEnumLabel(paymentStatus);
};

export const todayISODate = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const parseDateToInput = (val) => {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (trimmed.includes('T')) {
      const part = trimmed.split('T')[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(part)) return part;
    }
    const slashMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (slashMatch) {
      const [, d, m, y] = slashMatch;
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }
  const dt = new Date(val);
  if (!isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return '';
};

export const formatDisplayDate = (val) => {
  if (!val) return '—';
  const iso = parseDateToInput(val);
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-');
    const dt = new Date(Number(y), Number(m) - 1, Number(d));
    if (!isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    }
    return `${d}/${m}/${y}`;
  }
  return String(val);
};

export const extractArrayEnvelope = (res, preferredKey = null) => {
  if (!res) return [];
  const root = res?.data?.data ?? res?.data ?? res;
  if (Array.isArray(root)) return root;
  if (!root || typeof root !== 'object') return [];
  if (preferredKey && Array.isArray(root[preferredKey])) {
    return root[preferredKey];
  }
  for (const key of [
    'Unit Details',
    'Asset Unit Details',
    'content',
    'items',
    'data',
    'list',
    'results',
    'files',
    'documents',
    'attachments',
    'Raw Material Details',
    'Menu Item Details',
    'Kitchen Menu Item Details',
  ]) {
    if (Array.isArray(root[key])) return root[key];
  }
  const firstArr = Object.values(root).find((v) => Array.isArray(v));
  return Array.isArray(firstArr) ? firstArr : [];
};

export const normalizeLookupItems = (res, fallbackItemType = 'RAW_MATERIAL') => {
  const rawList = extractArrayEnvelope(res, fallbackItemType);
  return rawList
    .map((item) => {
      const id =
        item?.itemId ??
        item?.rawMaterialId ??
        item?.assetId ??
        item?.menuItemId ??
        item?.kitchenMenuItemId ??
        item?.id;
      if (id == null) return null;

      const itemType = item?.itemType || fallbackItemType;
      const name =
        item?.itemName ||
        item?.nameEnglish ||
        item?.assetName ||
        item?.menuItemName ||
        item?.kitchenMenuItemName ||
        item?.rawMaterialName ||
        item?.name ||
        `Item #${id}`;

      const code =
        item?.itemCode ||
        item?.assetCode ||
        item?.code ||
        item?.sku ||
        '';

      const unitObj =
        (item?.unit && typeof item.unit === 'object' ? item.unit : null) ||
        (item?.uom && typeof item.uom === 'object' ? item.uom : null) ||
        (item?.assetUnit && typeof item.assetUnit === 'object' ? item.assetUnit : null);

      const unitId =
        item?.defaultUnitId ??
        item?.unitId ??
        item?.uomId ??
        item?.assetUnitId ??
        item?.unitOfMeasureId ??
        unitObj?.id ??
        item?.currentStock?.unitId ??
        null;

      const unitSymbol =
        item?.defaultUnitSymbol ||
        item?.unitSymbol ||
        item?.uomSymbol ||
        unitObj?.symbolEnglish ||
        unitObj?.symbol ||
        item?.currentStock?.unitSymbol ||
        '';

      const unitName =
        item?.defaultUnitName ||
        item?.unitName ||
        item?.uomName ||
        item?.assetUnitName ||
        item?.unitOfMeasureName ||
        unitObj?.nameEnglish ||
        unitObj?.name ||
        unitObj?.unitName ||
        unitSymbol ||
        (typeof item?.unit === 'string' ? item.unit : '') ||
        item?.currentStock?.unitName ||
        '';

      const allowedUnits = Array.isArray(item?.allowedUnits)
        ? item.allowedUnits
        : Array.isArray(item?.units)
          ? item.units
          : unitObj
            ? [unitObj]
            : unitId && (unitName || unitSymbol)
              ? [
                  {
                    id: Number(unitId),
                    nameEnglish: unitName || unitSymbol,
                    symbolEnglish: unitSymbol || unitName,
                  },
                ]
              : [];

      const igstRate = Number(item?.igstRate ?? item?.igst ?? 0) || 0;
      const cgstRate = Number(item?.cgstRate ?? item?.cgst ?? 0) || 0;
      const sgstRate = Number(item?.sgstRate ?? item?.sgst ?? 0) || 0;
      const gstRate =
        item?.gstRate != null && item.gstRate !== ''
          ? Number(item.gstRate)
          : item?.tax != null && item.tax !== ''
            ? Number(item.tax)
            : igstRate > 0
              ? igstRate
              : cgstRate + sgstRate > 0
                ? cgstRate + sgstRate
                : 0;

      const cessRate = Number(item?.cessRate ?? item?.cess ?? 0) || 0;
      const isCessApplicable =
        item?.isCessApplicable !== undefined
          ? Boolean(item.isCessApplicable)
          : cessRate > 0;

      const unitPrice =
        item?.defaultRate ??
        item?.unitPrice ??
        item?.supplierRate ??
        item?.unitRate ??
        item?.purchasePrice ??
        item?.price ??
        item?.rate ??
        '';

      const brandId = item?.brandId ?? item?.brand?.id ?? null;
      const brandName = item?.brandName ?? item?.brand?.name ?? item?.brand?.brandName ?? '';

      return {
        ...item,
        itemId: Number(id),
        itemType,
        itemName: name,
        itemCode: code,
        unitId: unitId != null ? Number(unitId) : null,
        unitName,
        unitSymbol,
        allowedUnits,
        hsnCode: item?.hsnCode || item?.hsn || '',
        gstRate,
        cessRate,
        isCessApplicable,
        unitPrice: unitPrice !== '' && unitPrice != null ? Number(unitPrice) : '',
        supportsExpiry:
          item?.supportsExpiry !== undefined ? Boolean(item.supportsExpiry) : true,
        supportsSerialNumber:
          item?.supportsSerialNumber !== undefined
            ? Boolean(item.supportsSerialNumber)
            : true,
        brandId: brandId != null && Number(brandId) > 0 ? Number(brandId) : null,
        brandName,
      };
    })
    .filter(Boolean);
};

export const normalizeManualPurchaseFile = (f, idx = 0) => {
  if (!f) return null;
  if (typeof f === 'string') {
    const parts = f.split('/');
    return {
      id: idx,
      fileName: parts[parts.length - 1] || `Document_${idx + 1}`,
      fileUrl: f,
      fileSize: null,
      contentType: '',
      raw: f,
    };
  }
  const url = f.fileUrl || f.url || f.path || f.downloadUrl || f.filePath || '';
  const nameFromUrl = url ? String(url).split('/').pop() : '';
  return {
    id: f.id ?? f.fileId ?? idx,
    fileName: f.fileName || f.originalFileName || f.name || nameFromUrl || `Document_${idx + 1}`,
    fileUrl: url,
    fileSize: f.fileSize ?? f.size ?? null,
    contentType: f.contentType || f.mimeType || '',
    uploadedAt: f.uploadedAt || f.createdAt || null,
    raw: f,
  };
};

export const extractFilesList = (res) => {
  return extractArrayEnvelope(res).map(normalizeManualPurchaseFile).filter(Boolean);
};

export const calculateRowMetrics = (row, { isGstApplicable, isInterState }) => {
  const qty = Number(row.quantity) || 0;
  const unitPrice = Number(row.unitPrice) || 0;
  const discountPct = Math.max(0, Math.min(100, Number(row.discountPercentage) || 0));

  const baseAmount = qty * unitPrice;
  const discountAmount = (baseAmount * discountPct) / 100;
  const taxableAmount = Math.max(0, baseAmount - discountAmount);

  const gstPct = isGstApplicable ? Math.max(0, Number(row.gstRate) || 0) : 0;
  const cessRate = isGstApplicable ? Math.max(0, Number(row.cessRate) || 0) : 0;

  let cgstRate = 0;
  let sgstRate = 0;
  let igstRate = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let gstAmount = 0;

  if (isGstApplicable) {
    if (isInterState) {
      igstRate = gstPct;
      igstAmount = (taxableAmount * igstRate) / 100;
      gstAmount = igstAmount;
    } else {
      cgstRate = gstPct / 2;
      sgstRate = gstPct / 2;
      cgstAmount = (taxableAmount * cgstRate) / 100;
      sgstAmount = (taxableAmount * sgstRate) / 100;
      gstAmount = cgstAmount + sgstAmount;
    }
  }

  const cessAmount = isGstApplicable ? (taxableAmount * cessRate) / 100 : 0;
  const totalTax = gstAmount + cessAmount;
  const lineTotal = taxableAmount + totalTax;

  return {
    qty,
    unitPrice,
    discountPct,
    baseAmount,
    discountAmount,
    taxableAmount,
    gstPct,
    cgstRate,
    sgstRate,
    igstRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    gstAmount,
    cessRate,
    cessAmount,
    totalTax,
    lineTotal,
  };
};

export const calculateManualPurchaseTotals = (
  rows,
  otherCosts = [],
  { isGstApplicable = true, isInterState = false, manualRoundOff = null } = {}
) => {
  let subtotal = 0;
  let totalDiscount = 0;
  let totalTaxable = 0;
  let totalCGST = 0;
  let totalSGST = 0;
  let totalIGST = 0;
  let totalCESS = 0;

  const rowMetricsMap = {};
  const taxRateGroups = {};

  rows.forEach((row) => {
    const calc = calculateRowMetrics(row, { isGstApplicable, isInterState });
    rowMetricsMap[row.rowKey] = calc;

    subtotal += calc.baseAmount;
    totalDiscount += calc.discountAmount;
    totalTaxable += calc.taxableAmount;
    totalCGST += calc.cgstAmount;
    totalSGST += calc.sgstAmount;
    totalIGST += calc.igstAmount;
    totalCESS += calc.cessAmount;

    if (isGstApplicable) {
      const rateKey = `${calc.gstPct}_${calc.cessRate}`;
      if (!taxRateGroups[rateKey]) {
        taxRateGroups[rateKey] = {
          gstPct: calc.gstPct,
          cessPct: calc.cessRate,
          taxable: 0,
          cgstAmt: 0,
          sgstAmt: 0,
          igstAmt: 0,
          cessAmt: 0,
        };
      }
      taxRateGroups[rateKey].taxable += calc.taxableAmount;
      taxRateGroups[rateKey].cgstAmt += calc.cgstAmount;
      taxRateGroups[rateKey].sgstAmt += calc.sgstAmount;
      taxRateGroups[rateKey].igstAmt += calc.igstAmount;
      taxRateGroups[rateKey].cessAmt += calc.cessAmount;
    }
  });

  const taxBreakdowns = Object.values(taxRateGroups).sort(
    (a, b) => b.gstPct - a.gstPct || b.cessPct - a.cessPct
  );

  const totalGST = isInterState ? totalIGST : totalCGST + totalSGST;
  const totalTax = isGstApplicable ? totalGST + totalCESS : 0;

  const totalOtherCosts = (otherCosts || []).reduce((sum, item) => {
    const val = Number(item?.cost);
    return sum + (!isNaN(val) && val > 0 ? val : 0);
  }, 0);

  const rawNet = totalTaxable + totalTax + totalOtherCosts;
  const roundOff =
    manualRoundOff !== null && manualRoundOff !== '' && !isNaN(Number(manualRoundOff))
      ? Number(manualRoundOff)
      : Number((Math.round(rawNet) - rawNet).toFixed(2));
  const netAmount = Number((rawNet + roundOff).toFixed(2));

  const effectiveDiscountPercentage =
    subtotal > 0 ? Number(((totalDiscount / subtotal) * 100).toFixed(2)) : 0;

  return {
    rowMetricsMap,
    taxBreakdowns,
    subtotal,
    totalDiscount,
    effectiveDiscountPercentage,
    totalTaxable,
    totalCGST,
    totalSGST,
    totalIGST,
    totalGST,
    totalCESS,
    totalTax,
    totalOtherCosts,
    rawNet,
    roundOff,
    netAmount,
    amountInWords: numberToWords(netAmount),
  };
};
