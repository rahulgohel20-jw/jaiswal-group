export const PRICING_BASIS_OPTIONS = [
  { value: 'LAST_PURCHASE', label: 'Last Purchase' },
  { value: 'WEIGHTED_AVERAGE', label: 'Weighted Average' },
  { value: 'HIGHEST_PRICE', label: 'Highest Price' },
  { value: 'LOWEST_PRICE', label: 'Lowest Price' },
];

export const REQUIRES_DATE_BASIS = ['WEIGHTED_AVERAGE', 'HIGHEST_PRICE', 'LOWEST_PRICE'];

export const UNIT_SHORT_FORMS = {
  kilogram: 'kg',
  kilograms: 'kg',
  kg: 'kg',
  gram: 'g',
  grams: 'g',
  g: 'g',
  milligram: 'mg',
  milligrams: 'mg',
  mg: 'mg',
  liter: 'L',
  litre: 'L',
  liters: 'L',
  litres: 'L',
  l: 'L',
  milliliter: 'ml',
  millilitre: 'ml',
  milliliters: 'ml',
  millilitres: 'ml',
  ml: 'ml',
  numbers: 'nos',
  number: 'nos',
  nos: 'nos',
  pieces: 'pcs',
  piece: 'pcs',
  pcs: 'pcs',
  packet: 'pkt',
  packets: 'pkt',
  pkt: 'pkt',
};

export const getStatusBadgeClasses = (status, isSelectedCard = false) => {
  const s = (status || '').toUpperCase();
  if (isSelectedCard) {
    if (s === 'APPROVED') return 'bg-emerald-400/30 text-white border-emerald-300/40';
    if (s === 'REJECTED') return 'bg-rose-400/30 text-white border-rose-300/40';
    if (s === 'PARTIALLY_APPROVED') return 'bg-amber-400/30 text-white border-amber-300/40';
    return 'bg-white/20 text-white border-white/30';
  }
  if (s === 'APPROVED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'REJECTED') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (s === 'PARTIALLY_APPROVED') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (s === 'SEND_FOR_APPROVAL' || s === 'SUBMITTED') {
    return 'bg-blue-50 text-[#084E92] border-blue-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
};

export const getTodayDateString = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const normalizeToIsoDate = (dateStr) => {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
    const [day, month, year] = str.split('/');
    return `${year}-${month}-${day}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  return str;
};

export const formatDateDisplay = (dateStr) => {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  if (str.includes('/')) return str;
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return str;
};

export const formatForBackend = (dateStr) => {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [year, month, day] = str.split('-');
    return `${day}/${month}/${year}`;
  }
  return str;
};

export const formatDisplayTime = (time24) => {
  if (!time24) return '—';
  const [hStr, mStr] = String(time24).split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${mStr || '00'} ${ampm}`;
};

export const getShortUnit = (unit) => {
  if (!unit) return '';
  const cleaned = String(unit).trim().toLowerCase();
  return UNIT_SHORT_FORMS[cleaned] || unit;
};

export const extractPortionUnitId = (obj) => {
  if (!obj) return null;
  const candidate =
    obj.perPersonConsumptionUnitId ??
    obj.perPersonPortionUnitId ??
    obj.portionUnitId ??
    obj.consumptionUnitId ??
    obj.uomId ??
    obj.baseRecipeUnitId ??
    obj.recipeCostingData?.perPersonConsumptionUnitId ??
    obj.recipeCostingData?.perPersonPortionUnitId ??
    obj.recipeCostingData?.portionUnitId ??
    obj.recipeCostingData?.uomId ??
    obj.recipeCostingData?.baseRecipeUnitId ??
    null;

  return candidate !== null && candidate !== undefined && !isNaN(Number(candidate)) && Number(candidate) > 0
    ? Number(candidate)
    : null;
};

export const extractWeightUnitSymbol = (obj) => {
  if (!obj) return 'kg';
  const raw =
    obj.recipeCostingData?.scaledWeightUnitSymbol ||
    obj.recipeCostingData?.displayScaledWeightUnitSymbol ||
    obj.recipeCostingData?.uomSymbol ||
    obj.recipeCostingData?.baseRecipeUnitSymbol ||
    obj.recipeCostingData?.unitSymbol ||
    obj.recipeCostingData?.unitName ||
    obj.scaledWeightUnitSymbol ||
    obj.displayScaledWeightUnitSymbol ||
    obj.uomSymbol ||
    obj.unitSymbol ||
    obj.unitName ||
    obj.baseRecipeUnitSymbol ||
    'kg';
  return getShortUnit(raw) || 'kg';
};

export const extractWeightUnitId = (obj) => {
  if (!obj) return null;
  const candidate =
    obj.displayScaledWeightUnitId ??
    obj.scaledWeightUnitId ??
    obj.plannedQtyUnitId ??
    obj.qtyUnitId ??
    obj.uomId ??
    obj.baseRecipeUnitId ??
    obj.unit?.id ??
    obj.recipeCostingData?.displayScaledWeightUnitId ??
    obj.recipeCostingData?.scaledWeightUnitId ??
    obj.recipeCostingData?.plannedQtyUnitId ??
    obj.recipeCostingData?.qtyUnitId ??
    obj.recipeCostingData?.uomId ??
    obj.recipeCostingData?.baseRecipeUnitId ??
    obj.recipeCostingData?.unitId ??
    obj.recipeCostingData?.unit?.id ??
    null;
  return candidate !== null && !isNaN(Number(candidate)) && Number(candidate) > 0
    ? Number(candidate)
    : null;
};

export const parsePortion = (portionStr, fallbackUnit = 'g') => {
  if (!portionStr && portionStr !== 0) {
    return { quantity: '', unit: getShortUnit(fallbackUnit) };
  }

  const str = String(portionStr)
    .replace(/1\s*portion/gi, '')
    .replace(/portion/gi, '')
    .trim();

  const match = str.match(/^([\d.]+)\s*(.*)$/);
  if (match) {
    return {
      quantity: match[1] || '',
      unit: getShortUnit(match[2]?.trim() || fallbackUnit),
    };
  }
  return { quantity: str, unit: getShortUnit(fallbackUnit) };
};

export const resolveItemImage = (item) => {
  if (Array.isArray(item?.files) && item.files.length > 0) {
    const validFiles = item.files.filter((f) => f && f.path);
    if (validFiles.length > 0) {
      return validFiles[validFiles.length - 1].path;
    }
  }
  return item?.recipeImageUrl || item?.imageUrl || item?.image || '';
};

export const buildShiftSnapshot = (recipesMap) => {
  const normalized = {};
  Object.keys(recipesMap || {})
    .sort()
    .forEach((slotKey) => {
      normalized[slotKey] = (recipesMap[slotKey] || []).map((r) => ({
        kitchenMenuItemId: Number(r.kitchenMenuItemId || 0),
        actualPax: String(r.actualPax ?? ''),
        totalPlannedQty: String(r.totalPlannedQty ?? ''),
        portionQuantity: String(r.portionQuantity ?? ''),
        rateSource: String(r.rateSource || 'LAST_PURCHASE'),
        rateFromDate: String(r.rateFromDate || ''),
        rateToDate: String(r.rateToDate || ''),
        remarks: String(r.remarks || ''),
        destinations: (Array.isArray(r.destinations) ? r.destinations : []).map((d) => ({
          destinationOutletId: Number(d.destinationOutletId || 0),
          destinationSubOutletId: Number(d.destinationSubOutletId || 0),
          plannedPax: String(d.plannedPax ?? ''),
          plannedQty: String(d.plannedQty ?? ''),
          portionSize: String(d.portionSize ?? ''),
          transferRequired: Boolean(d.transferRequired),
          remarks: String(d.remarks || ''),
        })),
      }));
    });
  return JSON.stringify(normalized);
};

export const mapRawMaterials = (ingredients, rateSource, targetPax) => {
  if (!Array.isArray(ingredients)) return [];
  const pax = Number(targetPax) || 1;

  return ingredients.map((ing) => {
    const requiredQty =
      Number(
        ing.requiredQty ??
          ing.convertedIngredientWeight ??
          ing.baseIngredientWeight ??
          ing.displayQty ??
          0
      ) || 0;

    return {
      id: Number(ing.id) || 0,
      rawMaterialId: Number(ing.rawMaterialId) || 0,
      uomId: Number(ing.uomId ?? ing.baseUomId ?? ing.displayUomId ?? 0) || 0,
      materialSource: ing.materialSource || (ing.isAddOn ? 'ADDITIONAL_RM' : 'RECIPE'),
      quantityPerPortion:
        Number(ing.quantityPerPortion) || (pax > 0 ? requiredQty / pax : 0),
      requiredQty,
      unitRate:
        Number(
          ing.unitRate ??
            ing.baseUomRate ??
            ing.displayUnitRate ??
            ing.stockUnitRate ??
            0
        ) || 0,
      totalMaterialCost:
        Number(ing.totalMaterialCost ?? ing.amount ?? ing.totalIngredientCost ?? 0) || 0,
      rateSource: ing.rateSource || rateSource || 'LAST_PURCHASE',
      remarks: ing.remarks || '',
    };
  });
};

export const mapCaptainRecipes = (captainRecipes, rateSource, targetPax) => {
  if (!Array.isArray(captainRecipes)) return [];
  const pax = Number(targetPax) || 1;

  return captainRecipes.map((cr, crIdx) => {
    const crScaledWeight =
      Number(cr.scaledWeight ?? cr.displayQty ?? cr.baseWeight ?? 0) || 0;
    const crRate =
      Number(
        cr.currentStockCostPerUnit ??
          cr.baseUomRate ??
          cr.displayUnitRate ??
          0
      ) || 0;
    const crTotalCost = Number(cr.totalCost ?? cr.currentStockBatchCost ?? 0) || 0;
    const crRateSource = cr.rateSource || rateSource || 'LAST_PURCHASE';
    const crUomId = Number(cr.uomId ?? cr.displayUomId ?? 0) || 0;

    return {
      id: Number(cr.id) || 0,
      captainRecipeId: Number(cr.captainRecipeId || cr.id) || 0,
      captainRecipeName: cr.captainRecipeName || cr.name || '',
      uomId: crUomId,
      uomSymbol: cr.uomSymbol || cr.displayUomSymbol || '',
      plannedPax: pax,
      plannedQty: crScaledWeight,
      scaledWeight: crScaledWeight,
      portionSize: Number(cr.portionQuantity || cr.displayQty || cr.baseWeight || 0),
      portionUnitId: Number(cr.portionUnitId || cr.displayUomId || cr.uomId || 0),
      unitRate: crRate,
      costPerPortion: crRate,
      totalCost: crTotalCost,
      rateSource: crRateSource,
      rawMaterials: mapRawMaterials(cr.ingredients || cr.rawMaterials, crRateSource, pax),
      remarks: cr.remarks || '',
      sequenceOrder: crIdx + 1,
    };
  });
};

/**
 * Resolves display name for a unit object.
 */
export const getUnitDisplayName = (unit, fallbackId = '') => {
  return (
    unit?.name ||
    unit?.companyNameEnglish ||
    unit?.companyName ||
    unit?.organizationName ||
    (fallbackId ? `Unit #${fallbackId}` : '')
  );
};

/**
 * Resolves display name for a sub-unit object.
 */
export const getSubUnitDisplayName = (subUnit, fallbackId = '') => {
  return (
    subUnit?.subOutletName ||
    subUnit?.name ||
    subUnit?.locationName ||
    (fallbackId ? `Sub-Unit #${fallbackId}` : '')
  );
};

/**
 * Computes total scaled cost for a planned menu item / recipe row.
 */
export const getItemTotalRecipeCost = (item, fallbackShiftPax = 0) => {
  if (!item) return 0;

  const rawMaterials = Array.isArray(item.rawMaterials) ? item.rawMaterials : [];
  const captainRecipes = Array.isArray(item.captainRecipes)
    ? item.captainRecipes
    : Array.isArray(item.captainReceipes)
      ? item.captainReceipes
      : [];

  const sumMaterialsAndCaptain = () => {
    const rmCost = rawMaterials.reduce(
      (sum, ing) =>
        sum +
        (Number(
          ing?.totalMaterialCost ?? ing?.amount ?? ing?.totalIngredientCost ?? 0
        ) || 0),
      0
    );
    const crCost = captainRecipes.reduce(
      (sum, cr) =>
        sum + (Number(cr?.totalCost ?? cr?.currentStockBatchCost ?? 0) || 0),
      0
    );
    return rmCost + crCost;
  };

  if (item.hasModifiedRawMaterials) {
    const modifiedTotal = sumMaterialsAndCaptain();
    if (modifiedTotal > 0) return modifiedTotal;
  }

  const costingTotal = item.recipeCostingData?.totalRecipeCost;
  if (costingTotal !== undefined && costingTotal !== null && Number(costingTotal) > 0) {
    return Number(costingTotal);
  }

  const storedBreakdownCost = sumMaterialsAndCaptain();
  if (storedBreakdownCost > 0) {
    return storedBreakdownCost;
  }

  if (item.totalCost !== undefined && item.totalCost !== null && Number(item.totalCost) > 0) {
    return Number(item.totalCost);
  }

  if (
    item.totalRecipeCost !== undefined &&
    item.totalRecipeCost !== null &&
    Number(item.totalRecipeCost) > 0
  ) {
    return Number(item.totalRecipeCost);
  }

  const pax =
    Number(item.actualPax) ||
    Number(item.plannedPax) ||
    Number(fallbackShiftPax) ||
    0;
  return (Number(item.costPerPortion) || 0) * pax;
};
