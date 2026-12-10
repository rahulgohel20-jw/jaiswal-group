export const isApiSuccess = (res) => {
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

export const getApiMessage = (res, err, fallback) => {
  return (
    res?.data?.message ||
    res?.data?.msg ||
    err?.response?.data?.message ||
    err?.response?.data?.msg ||
    err?.message ||
    fallback
  );
};

export const getTodayDateString = () => {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const formatDateDot = (d) => {
  if (!d) return '—';
  const str = String(d).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return str;
};

export const MEAL_WASTE_STATUS_OPTIONS = [
  { value: 'ACCEPTABLE', label: 'Acceptable' },
  { value: 'MODERATE', label: 'Moderate' },
  { value: 'HIGH', label: 'High' },
  { value: 'CRITICAL', label: 'Critical' },
];

export const PRIMARY_REASON_OPTIONS = [
  'Uneaten Food',
  'Food Quality',
  'Over Portioning',
  'Over Preparation',
  'Customer Preference',
  'Cold Food',
  'Other',
];

export const COLLECTION_METHOD_OPTIONS = [
  'Manual Collection',
  'Weighing Bin',
  'Automated Scale',
  'Plate Scrape Audit',
];

export const DETAILED_REASON_TAGS = [
  'Food Quality',
  'Over Preparation',
  'Customer Preference',
  'Cold Food',
  'Wrong Flavor',
  'Over Portioning',
  'Menu Mismatch',
];

export const calculatePlateWasteMetrics = ({
  totalMealDispatchedKg = 0,
  serviceLeftoverQty = 0,
  totalPlateWasteKg = 0,
  totalPaxServed = 0,
}) => {
  const dispatched = Math.max(0, Number(totalMealDispatchedKg) || 0);
  const leftover = Math.max(0, Number(serviceLeftoverQty) || 0);
  const plateWaste = Math.max(0, Number(totalPlateWasteKg) || 0);
  const paxServed = Math.max(0, Number(totalPaxServed) || 0);

  const estimatedServedQtyKg = Math.max(0, Number((dispatched - leftover).toFixed(3)));
  const estimatedConsumedQtyKg = Math.max(
    0,
    Number((estimatedServedQtyKg - plateWaste).toFixed(3))
  );
  const plateWastePct =
    estimatedServedQtyKg > 0
      ? Number(((plateWaste / estimatedServedQtyKg) * 100).toFixed(2))
      : 0;
  const wastePerPersonKg =
    paxServed > 0 ? Number((plateWaste / paxServed).toFixed(4)) : 0;
  const wastePerPersonGram =
    paxServed > 0 ? Number(((plateWaste * 1000) / paxServed).toFixed(2)) : 0;

  return {
    estimatedServedQtyKg,
    estimatedConsumedQtyKg,
    plateWastePct,
    wastePerPersonKg,
    wastePerPersonGram,
  };
};

export const buildPlateWastePayload = ({
  id = 0,
  plateWasteId = 0,
  productionPlanId = 0,
  mealTypeId = 0,
  organizationId = 0,
  subOutletId = 0,
  subLocationId = 0,
  userId = 0,
  recordingDate = '',
  totalProductionPax = 0,
  paxPlanned = 0,
  totalPaxServed = 0,
  totalMealDispatchedKg = 0,
  kitchenNotUsedQty = 0,
  serviceLeftoverQty = 0,
  totalPlateWasteKg = 0,
  mealWasteStatus = 'ACCEPTABLE',
  primaryReason = '',
  collectionMethod = '',
  detailedReasons = [],
  remarks = '',
  photoUrl = '',
}) => {
  const metrics = calculatePlateWasteMetrics({
    totalMealDispatchedKg,
    serviceLeftoverQty,
    totalPlateWasteKg,
    totalPaxServed,
  });

  return {
    collectionMethod: collectionMethod || '',
    detailedReasons: Array.isArray(detailedReasons) ? detailedReasons : [],
    estimatedConsumedQtyKg: metrics.estimatedConsumedQtyKg,
    estimatedServedQtyKg: metrics.estimatedServedQtyKg,
    id: Number(id) || 0,
    kitchenNotUsedQty: Number(kitchenNotUsedQty) || 0,
    mealTypeId: Number(mealTypeId) || 0,
    mealWasteStatus: mealWasteStatus || 'ACCEPTABLE',
    organizationId: Number(organizationId) || 0,
    paxPlanned: Number(paxPlanned) || 0,
    photoUrl: photoUrl || '',
    plateWasteId: Number(plateWasteId) || 0,
    plateWastePct: metrics.plateWastePct,
    primaryReason: primaryReason || '',
    productionPlanId: Number(productionPlanId) || 0,
    recordingDate: recordingDate || getTodayDateString(),
    remarks: remarks || '',
    serviceLeftoverQty: Number(serviceLeftoverQty) || 0,
    subLocationId: Number(subLocationId) || 0,
    subOutletId: Number(subOutletId) || 0,
    totalMealDispatchedKg: Number(totalMealDispatchedKg) || 0,
    totalPaxServed: Number(totalPaxServed) || 0,
    totalPlateWasteKg: Number(totalPlateWasteKg) || 0,
    totalProductionPax: Number(totalProductionPax) || 0,
    userId: Number(userId) || 0,
    wastePerPersonGram: metrics.wastePerPersonGram,
    wastePerPersonKg: metrics.wastePerPersonKg,
  };
};

export { extractMealTypesForPlan } from '../utils/planShiftUtils';
