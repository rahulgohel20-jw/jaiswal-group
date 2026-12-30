import { readBrandId, readBrandName, toBrandIdPayload } from '@/components/common/BrandDropdown';
import { getAllRawMaterialUnits } from '@/services/apiServices';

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
  kgs: 'kg',
  kg: 'kg',
  gram: 'g',
  grams: 'g',
  gm: 'g',
  gms: 'g',
  g: 'g',
  milligram: 'mg',
  milligrams: 'mg',
  mg: 'mg',
  liter: 'L',
  litre: 'L',
  liters: 'L',
  litres: 'L',
  ltr: 'L',
  ltrs: 'L',
  l: 'L',
  milliliter: 'ml',
  millilitre: 'ml',
  milliliters: 'ml',
  millilitres: 'ml',
  mls: 'ml',
  ml: 'ml',
  numbers: 'nos',
  number: 'nos',
  nos: 'nos',
  no: 'nos',
  pieces: 'pcs',
  piece: 'pcs',
  pcs: 'pcs',
  pc: 'pcs',
  packet: 'pkt',
  packets: 'pkt',
  pkts: 'pkt',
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
  const cleaned = String(unit).trim().replace(/\./g, '').toLowerCase();
  return UNIT_SHORT_FORMS[cleaned] || unit;
};

let cachedRawMaterialUnitsPromise = null;

/**
 * Resolves a unit master ID from a unit name or symbol (e.g. "g", "kg", "pcs")
 * using a cached GET /unit/getall lookup.
 */
export const resolveRawMaterialUnitIdBySymbol = async (symbol) => {
  const cleanSym = String(symbol || '').trim().replace(/\./g, '');
  const target = getShortUnit(cleanSym).toLowerCase();
  if (!target) return null;

  if (!cachedRawMaterialUnitsPromise) {
    cachedRawMaterialUnitsPromise = getAllRawMaterialUnits()
      .then((res) => {
        const raw = res?.data?.data;
        const list = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.['Unit Details'])
            ? raw['Unit Details']
            : Array.isArray(raw?.content)
              ? raw.content
              : Array.isArray(raw?.items)
                ? raw.items
                : Array.isArray(res?.data?.['Unit Details'])
                  ? res.data['Unit Details']
                  : Array.isArray(res?.data)
                    ? res.data
                    : [];
        if (list.length === 0) cachedRawMaterialUnitsPromise = null;
        return list;
      })
      .catch((err) => {
        cachedRawMaterialUnitsPromise = null;
        console.error('Failed to fetch unit master list:', err);
        return [];
      });
  }

  const list = await cachedRawMaterialUnitsPromise;
  const matched = list.find((u) => {
    const rawSym = String(u.symbolEnglish || u.uomSymbol || u.unitSymbol || u.symbol || '')
      .trim()
      .replace(/\./g, '');
    const rawName = String(u.nameEnglish || u.uomName || u.unitName || u.name || '')
      .trim()
      .replace(/\./g, '');
    const sym = getShortUnit(rawSym).toLowerCase();
    const name = getShortUnit(rawName).toLowerCase();
    return (
      sym === target ||
      name === target ||
      rawSym.toLowerCase() === target ||
      rawName.toLowerCase() === target
    );
  });

  const resolvedId = matched?.id ?? matched?.unitId ?? matched?.uomId;
  return resolvedId && Number(resolvedId) > 0 ? Number(resolvedId) : null;
};

/**
 * Extracts per-portion fields from POST /recipe-costing/portion-calculator response.
 */
export const extractCalculatedPortionPatch = (rData, fallbackUnitSym = 'g') => {
  if (!rData) return {};
  const portionObj =
    rData.portion || rData.perPortion || rData.perPersonPortion || rData.perPersonConsumption || null;

  const rawQty =
    rData.portionQuantity ??
    rData.portionSize ??
    rData.perPersonConsumptionQuantity ??
    rData.perPersonPortionQuantity ??
    portionObj?.quantity ??
    null;

  if (rawQty === null || rawQty === undefined || Number.isNaN(Number(rawQty))) {
    return {};
  }

  const formattedQty = Number(Number(rawQty).toFixed(3));
  const rawUnitId =
    rData.portionUnitId ??
    rData.perPersonConsumptionUnitId ??
    rData.perPersonPortionUnitId ??
    portionObj?.unitId ??
    null;
  const rawUnitSym =
    rData.portionUnitSymbol ??
    rData.perPersonConsumptionUnitSymbol ??
    rData.portionUnitName ??
    portionObj?.unitSymbol ??
    fallbackUnitSym ??
    'g';
  const unitSym = getShortUnit(rawUnitSym) || getShortUnit(fallbackUnitSym) || 'g';

  return {
    portionQuantity: String(formattedQty),
    portionSize: formattedQty,
    perPersonConsumptionUnitSymbol: unitSym,
    portionUnitSymbol: unitSym,
    portionUnitName: unitSym,
    portion: unitSym ? `${formattedQty} ${unitSym}` : String(formattedQty),
    ...(rawUnitId && Number(rawUnitId) > 0
      ? {
          perPersonConsumptionUnitId: Number(rawUnitId),
          perPersonPortionUnitId: Number(rawUnitId),
          portionUnitId: Number(rawUnitId),
        }
      : {}),
  };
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

/**
 * Brand selections for one planned recipe row, kept per list so the same raw material
 * in the recipe and in a captain recipe can carry different brands:
 *   { direct: { [rawMaterialId]: { brandId, brandName } },
 *     captain: { [captainRecipeKey]: { [rawMaterialId]: { brandId, brandName } } } }
 * brandId follows the BrandDropdown contract (null = Without Brand, number = brand id).
 */
export const getCaptainRecipeBrandKey = (cr) => String(cr?.captainRecipeId || cr?.id || 0);

const hasSavedBrand = (rm) =>
  Boolean(rm) &&
  (rm.brandId !== undefined ||
    Boolean(rm.brand) ||
    (Array.isArray(rm.brandSplits) && rm.brandSplits.length > 0) ||
    Boolean(rm.brandSplitMode));

/** Builds the brand selections from saved rows (GET /menu-plan/day/get/{dayId}). */
export const buildRawMaterialBrandMap = (item) => {
  const toEntry = (rm) => ({
    brandId: rm.brandId === undefined && !rm.brand ? undefined : readBrandId(rm),
    brandName: readBrandName(rm),
    ...(Array.isArray(rm.brandSplits) && rm.brandSplits.length > 0
      ? { brandSplits: rm.brandSplits }
      : {}),
    ...(rm.brandSplitMode !== undefined
      ? { brandSplitMode: Boolean(rm.brandSplitMode) }
      : {}),
  });
  const direct = {};
  (Array.isArray(item?.rawMaterials) ? item.rawMaterials : []).forEach((rm) => {
    const rmId = Number(rm?.rawMaterialId) || 0;
    if (rmId > 0 && hasSavedBrand(rm)) direct[rmId] = toEntry(rm);
  });
  const captain = {};
  const crList = Array.isArray(item?.captainRecipes)
    ? item.captainRecipes
    : Array.isArray(item?.captainReceipes)
      ? item.captainReceipes
      : [];
  crList.forEach((cr) => {
    const crKey = getCaptainRecipeBrandKey(cr);
    const list = Array.isArray(cr?.rawMaterials)
      ? cr.rawMaterials
      : Array.isArray(cr?.ingredients)
        ? cr.ingredients
        : [];
    list.forEach((rm) => {
      const rmId = Number(rm?.rawMaterialId) || 0;
      if (rmId > 0 && hasSavedBrand(rm)) {
        captain[crKey] = { ...(captain[crKey] || {}), [rmId]: toEntry(rm) };
      }
    });
  });
  return { direct, captain };
};

/** Returns the brand selection { brandId, brandName } for a row, or undefined if none chosen yet. */
export const getRawMaterialBrand = (brandMap, rawMaterialId, captainRecipeKey) => {
  const rmId = Number(rawMaterialId) || 0;
  if (!brandMap || !(rmId > 0)) return undefined;
  if (captainRecipeKey !== undefined && captainRecipeKey !== null) {
    return brandMap.captain?.[String(captainRecipeKey)]?.[rmId];
  }
  return brandMap.direct?.[rmId];
};

/** Immutably sets (or clears, when brandId is undefined and no split state) a row's brand selection. */
export const setRawMaterialBrand = (
  brandMap,
  { rawMaterialId, captainRecipeKey, brandId, brandName, brandSplits, brandSplitMode }
) => {
  const rmId = Number(rawMaterialId) || 0;
  if (!(rmId > 0)) return brandMap;
  const current = getRawMaterialBrand(brandMap, rmId, captainRecipeKey);
  const hasSplitMeta = brandSplits !== undefined || brandSplitMode !== undefined;
  const isClear =
    brandId === undefined &&
    !brandSplitMode &&
    !(Array.isArray(brandSplits) && brandSplits.length > 0);
  const unchanged = isClear
    ? current === undefined
    : !hasSplitMeta &&
      Boolean(current) &&
      current.brandId === brandId &&
      current.brandName === (brandName || '');
  if (unchanged) return brandMap;
  const applyTo = (list = {}) => {
    const next = { ...list };
    if (isClear) delete next[rmId];
    else {
      next[rmId] = {
        brandId,
        brandName: brandName || '',
        ...(brandSplits !== undefined
          ? { brandSplits }
          : current?.brandSplits !== undefined
            ? { brandSplits: current.brandSplits }
            : {}),
        ...(brandSplitMode !== undefined
          ? { brandSplitMode: Boolean(brandSplitMode) }
          : current?.brandSplitMode !== undefined
            ? { brandSplitMode: Boolean(current.brandSplitMode) }
            : {}),
      };
    }
    return next;
  };
  const base = { direct: brandMap?.direct || {}, captain: brandMap?.captain || {} };
  if (captainRecipeKey !== undefined && captainRecipeKey !== null) {
    const crKey = String(captainRecipeKey);
    return { ...base, captain: { ...base.captain, [crKey]: applyTo(base.captain[crKey]) } };
  }
  return { ...base, direct: applyTo(base.direct) };
};

/** Resolves the payload brandId for a row: the chosen brand if any, else the row's saved brand. */
export const resolveRawMaterialBrandId = (ing, brandSelections) => {
  const sel = brandSelections?.[Number(ing?.rawMaterialId) || 0];
  return sel ? toBrandIdPayload(sel.brandId) : readBrandId(ing);
};

export const mapRawMaterials = (ingredients, rateSource, targetPax, brandSelections) => {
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
      brandId: resolveRawMaterialBrandId(ing, brandSelections),
    };
  });
};

export const mapCaptainRecipes = (captainRecipes, rateSource, targetPax, captainBrandSelections) => {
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
      rawMaterials: mapRawMaterials(
        cr.ingredients || cr.rawMaterials,
        crRateSource,
        pax,
        captainBrandSelections?.[getCaptainRecipeBrandKey(cr)]
      ),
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

export const getSlotKey = (slot) => {
  if (!slot) return '';
  if (slot.mealStructureDetailId && Number(slot.mealStructureDetailId) > 0) {
    return String(slot.mealStructureDetailId);
  }
  if (slot.daySlotId && Number(slot.daySlotId) > 0) {
    return String(slot.daySlotId);
  }
  if (slot.kitchenMenuCategoryId && Number(slot.kitchenMenuCategoryId) > 0) {
    return `cat-${Number(slot.kitchenMenuCategoryId)}`;
  }
  return slot.id ? String(slot.id) : '';
};

const defaultSlotKeyResolver = getSlotKey;

/**
 * Merges master-structure slots for a shift with ad-hoc category slots found
 * in saved day items or added locally for the active day/shift.
 */
export const mergeShiftSlotsWithItemsAndCustom = ({
  baseSlots = [],
  dayItems = [],
  mealTypeId,
  customSlots = [],
}) => {
  const merged = Array.isArray(baseSlots) ? [...baseSlots] : [];
  const mealTypeNum = Number(mealTypeId || 0);
  const shiftItems = (Array.isArray(dayItems) ? dayItems : []).filter(
    (it) => Number(it?.mealTypeId) === mealTypeNum
  );

  const hasMatch = (catId, detailId, daySlotId) =>
    merged.some(
      (s) =>
        (detailId > 0 && Number(s?.mealStructureDetailId) === detailId) ||
        (daySlotId > 0 && Number(s?.daySlotId) === daySlotId) ||
        (catId > 0 &&
          !(Number(s?.mealStructureDetailId) > 0) &&
          Number(s?.kitchenMenuCategoryId) === catId)
    );

  shiftItems.forEach((it) => {
    const detailId = Number(it?.mealStructureDetailId || 0);
    const daySlotId = Number(it?.daySlotId || 0);
    const catId = Number(it?.kitchenMenuCategoryId || it?.recipeCategoryId || 0);
    if (detailId <= 0 && (daySlotId > 0 || catId > 0) && !hasMatch(catId, detailId, daySlotId)) {
      const label =
        it?.slotName ||
        it?.mealSlotName ||
        it?.kitchenMenuCategoryName ||
        it?.recipeCategoryName ||
        'Category';
      merged.push({
        daySlotId,
        mealStructureDetailId: 0,
        kitchenMenuCategoryId: catId,
        kitchenMenuCategoryName: label,
        mealSlotName: label,
        slotName: label,
        sequence: Number(it?.sequence || it?.sequenceOrder || merged.length + 1),
        isCustomSlot: true,
      });
    }
  });

  (Array.isArray(customSlots) ? customSlots : []).forEach((cs) => {
    const catId = Number(cs?.kitchenMenuCategoryId || 0);
    const daySlotId = Number(cs?.daySlotId || 0);
    if (!hasMatch(catId, 0, daySlotId)) {
      merged.push(cs);
    }
  });

  return merged;
};

/**
 * Formats a shift slot payload entry for /menu-plan/day/shift-recipes/save.
 * Master structure slots send mealStructureDetailId; ad-hoc category slots send
 * kitchenMenuCategoryId, slotName, and sequence so master structure stays untouched.
 */
export const buildShiftSlotSaveEntry = (slot, mappedSlotRecipes, slotIdx = 0) => {
  const detailIdNum = Number(slot?.mealStructureDetailId || 0);
  const daySlotIdNum = Number(slot?.daySlotId || 0);
  const catIdNum = Number(slot?.kitchenMenuCategoryId || 0);

  if (detailIdNum > 0) {
    return {
      ...(daySlotIdNum > 0 ? { daySlotId: daySlotIdNum } : {}),
      mealStructureDetailId: detailIdNum,
      ...(catIdNum > 0 ? { kitchenMenuCategoryId: catIdNum } : {}),
      recipes: mappedSlotRecipes,
    };
  }

  return {
    ...(daySlotIdNum > 0 ? { daySlotId: daySlotIdNum } : {}),
    ...(catIdNum > 0 ? { kitchenMenuCategoryId: catIdNum } : {}),
    slotName:
      slot?.slotName ||
      slot?.mealSlotName ||
      slot?.kitchenMenuCategoryName ||
      'Category',
    sequence: Number(slot?.sequence || slot?.sequenceOrder || slotIdx + 1),
    recipes: mappedSlotRecipes,
  };
};

export const countActiveShiftRecipes = (
  activeShiftSlots,
  slotRecipes,
  getSlotKeyFn = defaultSlotKeyResolver
) => {
  if (!Array.isArray(activeShiftSlots) || activeShiftSlots.length === 0) return 0;
  return activeShiftSlots.reduce((sum, slot) => {
    const slotKey = getSlotKeyFn(slot);
    const list =
      slotKey !== undefined && slotKey !== null && slotKey !== ''
        ? slotRecipes?.[slotKey]
        : null;
    return sum + (Array.isArray(list) ? list.length : 0);
  }, 0);
};

const formatApprovalDayLabel = (dayData, fallbackIndex = 0) => {
  const name = dayData?.dayOfWeekName || dayData?.dayOfWeek || '';
  const date = dayData?.planDate ? formatDateDisplay(dayData.planDate) : '';
  if (name && date) return `${name} (${date})`;
  return name || date || `Day ${fallbackIndex + 1}`;
};

const doesShiftHaveRecipes = (dayData, shiftObj, activeContext) => {
  if (
    activeContext &&
    Number(dayData?.id || 0) > 0 &&
    Number(dayData?.id) === Number(activeContext.activeDayId) &&
    Number(shiftObj?.mealTypeId || 0) === Number(activeContext.activeMealTypeId)
  ) {
    return (
      countActiveShiftRecipes(
        activeContext.activeShiftSlots,
        activeContext.slotRecipes,
        activeContext.getSlotKeyFn
      ) > 0
    );
  }

  const dayItems = Array.isArray(dayData?.items) ? dayData.items : [];
  const shiftMealTypeId = Number(shiftObj?.mealTypeId || 0);
  const shiftId = Number(shiftObj?.id ?? shiftObj?.menuPlanShiftId ?? 0);

  if (
    dayItems.some((it) => {
      if (shiftMealTypeId > 0 && Number(it?.mealTypeId) === shiftMealTypeId) return true;
      if (shiftId > 0 && Number(it?.menuPlanShiftId) === shiftId) return true;
      return false;
    })
  ) {
    return true;
  }

  const slots = Array.isArray(shiftObj?.slots) ? shiftObj.slots : [];
  if (
    slots.some(
      (slot) =>
        (Array.isArray(slot?.recipes) && slot.recipes.length > 0) ||
        (Array.isArray(slot?.items) && slot.items.length > 0) ||
        Number(slot?.recipesCount ?? slot?.itemsCount ?? 0) > 0
    )
  ) {
    return true;
  }

  if (Array.isArray(shiftObj?.items) && shiftObj.items.length > 0) return true;
  if (Array.isArray(shiftObj?.recipes) && shiftObj.recipes.length > 0) return true;
  if (Number(shiftObj?.totalItemsCount ?? shiftObj?.itemsCount ?? shiftObj?.recipesCount ?? 0) > 0) {
    return true;
  }

  return false;
};

export const validateShiftSlotItemLimits = (
  slots = [],
  slotRecipes = {},
  getSlotKeyFn = defaultSlotKeyResolver
) => {
  for (const slot of slots || []) {
    const slotKey = getSlotKeyFn(slot);
    const count = Array.isArray(slotRecipes?.[slotKey]) ? slotRecipes[slotKey].length : 0;
    const minItems = Number(slot?.minimumItems) || 0;
    const maxItems = Number(slot?.maximumItems) || 0;
    const label =
      slot?.slotName ||
      slot?.kitchenMenuCategoryName ||
      slot?.mealSlotName ||
      'Category';

    if (maxItems > 0 && count > maxItems) {
      return {
        valid: false,
        message: `"${label}" allows a maximum of ${maxItems} recipe${maxItems > 1 ? 's' : ''} (currently ${count}).`,
      };
    }
    if (minItems > 0 && count < minItems) {
      return {
        valid: false,
        message: `"${label}" requires at least ${minItems} recipe${minItems > 1 ? 's' : ''} (currently ${count}).`,
      };
    }
  }
  return { valid: true };
};

const countDaySlotRecipes = (dayData, shiftObj, slot) => {
  const dayItems = Array.isArray(dayData?.items) ? dayData.items : [];
  const shiftMealTypeId = Number(shiftObj?.mealTypeId || 0);
  const currentShiftDayItems = dayItems.filter(
    (item) => Number(item?.mealTypeId) === shiftMealTypeId
  );

  const matchingFromDayItems = currentShiftDayItems.filter((it) => {
    if (slot?.mealStructureDetailId && Number(slot.mealStructureDetailId) > 0) {
      return Number(it?.mealStructureDetailId) === Number(slot.mealStructureDetailId);
    }
    if (slot?.daySlotId && Number(slot.daySlotId) > 0) {
      return Number(it?.daySlotId) === Number(slot.daySlotId);
    }
    if (slot?.kitchenMenuCategoryId) {
      return (
        !(Number(it?.mealStructureDetailId) > 0) &&
        Number(it?.kitchenMenuCategoryId || it?.recipeCategoryId) ===
          Number(slot.kitchenMenuCategoryId)
      );
    }
    return false;
  });

  if (matchingFromDayItems.length > 0) {
    const seen = new Set();
    return matchingFromDayItems.filter((r) => {
      const kId = Number(r?.kitchenMenuItemId || r?.id);
      if (seen.has(kId)) return false;
      seen.add(kId);
      return true;
    }).length;
  }

  if (Array.isArray(slot?.recipes) && slot.recipes.length > 0) return slot.recipes.length;
  if (Array.isArray(slot?.items) && slot.items.length > 0) return slot.items.length;
  return Number(slot?.recipesCount ?? slot?.itemsCount ?? 0) || 0;
};

const getShiftSlotLimitError = (dayData, shiftObj, activeContext) => {
  if (
    activeContext &&
    Number(dayData?.id || 0) > 0 &&
    Number(dayData?.id) === Number(activeContext.activeDayId) &&
    Number(shiftObj?.mealTypeId || 0) === Number(activeContext.activeMealTypeId)
  ) {
    const check = validateShiftSlotItemLimits(
      activeContext.activeShiftSlots,
      activeContext.slotRecipes,
      activeContext.getSlotKeyFn
    );
    return check.valid ? null : check.message;
  }

  const slots = Array.isArray(shiftObj?.slots) ? shiftObj.slots : [];
  for (const slot of slots) {
    const minItems = Number(slot?.minimumItems) || 0;
    const maxItems = Number(slot?.maximumItems) || 0;
    if (minItems <= 0 && maxItems <= 0) continue;

    const count = countDaySlotRecipes(dayData, shiftObj, slot);
    const label =
      slot?.slotName ||
      slot?.kitchenMenuCategoryName ||
      slot?.mealSlotName ||
      'Category';

    if (maxItems > 0 && count > maxItems) {
      return `"${label}" allows a maximum of ${maxItems} recipe${maxItems > 1 ? 's' : ''} (currently ${count}).`;
    }
    if (minItems > 0 && count < minItems) {
      return `"${label}" requires at least ${minItems} recipe${minItems > 1 ? 's' : ''} (currently ${count}).`;
    }
  }
  return null;
};

/**
 * Validates that every shift being approved (SHIFT, selected DAYS, or whole PLAN)
 * has at least one recipe configured before allowing approval.
 */
export const validateMenuPlanApprovalRecipes = async ({
  scope,
  activeDay,
  activeShift,
  activeShiftSlots,
  slotRecipes,
  selectedDayIds = [],
  allDaysList = [],
  fetchDayById,
  getSlotKeyFn = defaultSlotKeyResolver,
}) => {
  if (scope === 'SHIFT') {
    if (!activeShift) {
      return { valid: false, message: 'No active shift selected.' };
    }
    const recipeCount = countActiveShiftRecipes(activeShiftSlots, slotRecipes, getSlotKeyFn);
    if (recipeCount === 0) {
      const shiftName = activeShift?.mealTypeName || 'this';
      return {
        valid: false,
        message: `Cannot approve ${shiftName} shift without a recipe. Please add at least one recipe before approving.`,
      };
    }
    return validateShiftSlotItemLimits(activeShiftSlots, slotRecipes, getSlotKeyFn);
  }

  const targetDays =
    scope === 'DAYS'
      ? (allDaysList || []).filter((d) =>
          (selectedDayIds || []).some((id) => Number(id) === Number(d?.id))
        )
      : allDaysList || [];

  if (targetDays.length === 0) {
    return {
      valid: false,
      message:
        scope === 'DAYS'
          ? 'Please select at least one day to approve.'
          : 'No days configured in this menu plan to approve.',
    };
  }

  const activeContext = {
    activeDayId: activeDay?.id,
    activeMealTypeId: activeShift?.mealTypeId,
    activeShiftSlots,
    slotRecipes,
    getSlotKeyFn,
  };

  let hydratedDays;
  try {
    hydratedDays = await Promise.all(
      targetDays.map(async (d, idx) => {
        const dId = Number(d?.id || 0);
        if (dId > 0 && dId === Number(activeDay?.id)) {
          return { dayData: activeDay, idx };
        }
        if (Array.isArray(d?.shifts) && d.shifts.length > 0) {
          return { dayData: d, idx };
        }
        if (dId > 0 && typeof fetchDayById === 'function') {
          const res = await fetchDayById(dId);
          const fetched = res?.data?.data ?? res?.data;
          if (fetched) {
            return { dayData: { ...d, ...fetched }, idx };
          }
        }
        return { dayData: d, idx };
      })
    );
  } catch (err) {
    console.error('Failed to validate recipes across menu plan days:', err);
    return {
      valid: false,
      message: 'Failed to verify shift recipes before approval. Please try again.',
    };
  }

  const missingShifts = [];
  const slotLimitErrors = [];
  let validRecipeShiftCount = 0;

  for (const { dayData, idx } of hydratedDays) {
    const dayStatus = String(dayData?.status || '').toUpperCase();
    if (scope === 'PLAN' && dayStatus === 'REJECTED') {
      continue;
    }

    const dayLabel = formatApprovalDayLabel(dayData, idx);
    const rawShifts = Array.isArray(dayData?.shifts) ? dayData.shifts : [];
    const activeShifts = rawShifts.filter(
      (s) => String(s?.status || '').toUpperCase() !== 'REJECTED'
    );

    if (activeShifts.length === 0) {
      if (rawShifts.length === 0) {
        missingShifts.push(`${dayLabel} (no shifts configured)`);
      }
      continue;
    }

    for (const shiftObj of activeShifts) {
      if (doesShiftHaveRecipes(dayData, shiftObj, activeContext)) {
        validRecipeShiftCount += 1;
        const limitErr = getShiftSlotLimitError(dayData, shiftObj, activeContext);
        if (limitErr) {
          slotLimitErrors.push(`${dayLabel} – ${shiftObj?.mealTypeName || 'Shift'}: ${limitErr}`);
        }
      } else {
        missingShifts.push(`${dayLabel} – ${shiftObj?.mealTypeName || 'Shift'}`);
      }
    }
  }

  if (missingShifts.length > 0) {
    const preview = missingShifts.slice(0, 3).join(', ');
    const extra = missingShifts.length > 3 ? ` (+${missingShifts.length - 3} more)` : '';
    const targetLabel = scope === 'DAYS' ? 'selected days' : 'Menu Plan';
    return {
      valid: false,
      message: `Cannot approve ${targetLabel} because ${preview}${extra} has no recipe. Every shift must have at least one recipe before approval.`,
    };
  }

  if (slotLimitErrors.length > 0) {
    return {
      valid: false,
      message: slotLimitErrors[0],
    };
  }

  if (validRecipeShiftCount === 0) {
    return {
      valid: false,
      message: `Cannot approve ${scope === 'DAYS' ? 'selected days' : 'Menu Plan'} without at least one recipe.`,
    };
  }

  return { valid: true };
};
