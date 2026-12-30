import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router';
import {
  Save,
  ArrowLeft,
  ArrowRight,
  Eye,
  Trash2,
  Plus,
  Pencil,
  X,
  ChevronDown,
  ChevronUp,
  UtensilsCrossed,
  Package,
  Sparkles,
  Loader2,
  Filter,
  PlusCircle,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { PlanStepper } from './components/PlanStepper';
import AddKitchenItemModal from '@/pages/production/menu-planning/AddKitchenItemModal';
import AddStructureCategoryModal from '@/pages/production/menu-planning/AddStructureCategoryModal';
import RightDrawerRecipeSnapshot from '@/pages/production/menu-planning/RightDrawerRecipeSnapshot';
import { fetchMenuCategoryList } from '@/utils/finishedFoodCatalog';
import { getUserIdFromToken, getUsernameFromToken } from '@/utils/auth';
import SearchableSelect from '@/utils/SearchableSelect';
import { MultiSelectFilter } from '@/components/common/MultiSelectFilter';
import {
  extractRawMaterialPage,
  mergePaginatedItems,
  RAW_MATERIAL_PAGE_SIZE,
  RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  saveProductionPlan,
  getProductionPlanById,
  getProductionPlanRawMaterials,
  generateProductionPlanStoreIndent,
  GetAllStoreByOrg,
  getAllRawMaterialItems,
  getAllRawMaterialCategoryType,
  getAllRawMaterialCategory,
  getRawMaterialByCategory,
  getRawMaterialByType,
  getAllMealTypes,
  getAllRawMaterialUnits,
  getRecipeCosting,
  calculatePortion,
} from '@/services/apiServices';
import { notify } from '@/utils/toast';
import BrandDropdown, {
  toBrandIdPayload,
  readBrandId,
  readBrandName,
  fetchDefaultBrandId,
} from '@/components/common/BrandDropdown';
import BrandSplitEditor, {
  validateBrandSplits,
  toBrandSplitsPayload,
} from '@/components/common/BrandSplitEditor';
import {
  extractCalculatedPortionPatch,
  getShortUnit,
  resolveRawMaterialUnitIdBySymbol,
} from '../menu-planning/menuPlanUtils';

const RATE_SOURCES = [
  { value: 'LAST_PURCHASE', label: 'Last Purchase' },
  { value: 'WEIGHTED_AVERAGE', label: 'Weighted Average' },
  { value: 'HIGHEST_PRICE', label: 'Highest Price' },
  { value: 'LOWEST_PRICE', label: 'Lowest Price' },
];

const destMatchesAlloc = (dest, alloc, fallbackOrgId = 0) => {
  const destOrgId = Number(
    dest?.destinationOrganizationId ||
    dest?.destinationOutletId ||
    dest?.organizationId ||
    fallbackOrgId ||
    0
  );
  const destSubId = Number(dest?.destinationSubOutletId || dest?.subOutletId || 0);
  const destLocId = Number(dest?.destinationLocationId || dest?.subLocationId || 0);

  const allocOrgId = Number(alloc?.destinationOrganizationId || fallbackOrgId || 0);
  const allocSubId = Number(alloc?.destinationSubOutletId || 0);
  const allocLocId = Number(alloc?.destinationLocationId || 0);

  return destOrgId === allocOrgId && destSubId === allocSubId && destLocId === allocLocId;
};

const buildRecipeAllocFromDest = (d, item, idx, dIdx, organizationId, organizationName) => ({
  id: `alloc-${idx}-${dIdx}-${Date.now()}`,
  rawId: 0,
  destinationOrganizationId: Number(
    d.destinationOrganizationId || d.destinationOutletId || d.organizationId || organizationId || 0
  ),
  destinationOrganizationName:
    d.destinationOrganizationName || d.unitName || d.outlet || organizationName,
  destinationSubOutletId: d.destinationSubOutletId ? Number(d.destinationSubOutletId) : null,
  destinationSubOutletName: d.destinationSubOutletId
    ? d.destinationSubOutletName || d.subUnitName || d.subLocation || null
    : null,
  destinationLocationId:
    d.destinationLocationId || d.subLocationId ? Number(d.destinationLocationId || d.subLocationId) : null,
  destinationLocationName:
    (d.destinationLocationName && d.destinationLocationName !== 'Main Kitchen'
      ? d.destinationLocationName
      : '') ||
    (d.destinationSubOutletId
      ? d.destinationSubOutletName || d.subUnitName || ''
      : d.subLocation && d.subLocation !== 'Main Kitchen'
        ? d.subLocation
        : '') ||
    '-',
  allocatedPax: 0,
  allocatedQty: 0,
  portionSize: Number(item?.portionSize ?? 0),
  portionUnitId: Number(item?.portionUnitId || item?.unitId || 0),
  unitId: Number(item?.unitId || item?.portionUnitId || 0),
  portionUnitName: item?.portionUnitName || item?.unitName || 'kg',
  isSelfProduced: true,
  requiresTransfer: d.transferRequired !== undefined ? Boolean(d.transferRequired) : true,
  remarks: d.notes || '',
});

const isCreationUnitDest = (dest, organizationId, subOutletId = 0) => {
  const destOrgId = Number(
    dest?.destinationOrganizationId || dest?.destinationOutletId || dest?.organizationId || 0
  );
  const destSubId = Number(dest?.destinationSubOutletId || dest?.subOutletId || 0);
  return destOrgId === Number(organizationId || 0) && destSubId === Number(subOutletId || 0);
};

const stripLeadingZeros = (val) => (val === '' ? '' : String(val).replace(/^0+(?=\d)/, ''));

const roundAllocValue = (num, decimals = 3) => {
  const factor = 10 ** decimals;
  return Math.round((Number(num) || 0) * factor) / factor;
};

const findDefaultAllocationIndex = (allocs = [], organizationId, subOutletId = 0) => {
  if (!Array.isArray(allocs) || allocs.length === 0) return -1;
  let idx = allocs.findIndex((a) => a?.isDefault === true);
  if (idx !== -1) return idx;
  idx = allocs.findIndex((a) => isCreationUnitDest(a, organizationId, subOutletId));
  if (idx !== -1) return idx;
  if (Number(subOutletId || 0) > 0) {
    idx = allocs.findIndex((a) => isCreationUnitDest(a, organizationId, 0));
    if (idx !== -1) return idx;
  }
  idx = allocs.findIndex(
    (a) =>
      Number(a?.destinationOrganizationId || a?.destinationOutletId || a?.organizationId || 0) ===
      Number(organizationId || 0)
  );
  return idx !== -1 ? idx : 0;
};

const syncDefaultAllocationPax = (allocs = [], totalPax, organizationId, subOutletId = 0) => {
  if (!Array.isArray(allocs) || allocs.length === 0) return allocs;
  const totalNum = Number(totalPax) || 0;
  if (totalNum <= 0) return allocs;

  const defIdx = findDefaultAllocationIndex(allocs, organizationId, subOutletId);
  if (defIdx < 0) return allocs;

  const otherPaxSum = allocs.reduce(
    (sum, a, idx) => (idx === defIdx ? sum : sum + (Number(a.allocatedPax) || 0)),
    0
  );
  const nextDefPax = Math.max(0, roundAllocValue(totalNum - otherPaxSum, 2));
  return allocs.map((a, idx) =>
    idx === defIdx ? { ...a, allocatedPax: nextDefPax } : a
  );
};

const findPoolAllocation = (allocs = [], editedAllocId, organizationId, subOutletId = 0) => {
  if (!Array.isArray(allocs) || allocs.length <= 1) return null;
  const defIdx = findDefaultAllocationIndex(allocs, organizationId, subOutletId);
  const candidate = defIdx >= 0 ? allocs[defIdx] : null;
  if (!candidate || candidate.id === editedAllocId) return null;
  return candidate;
};

const computePoolAdjustment = ({
  oldVal,
  newVal,
  otherNonPoolSum,
  oldPoolVal,
  itemTotal,
  decimals = 3,
}) => {
  if (itemTotal <= 0) return oldPoolVal;
  const totalBefore = oldPoolVal + otherNonPoolSum + oldVal;
  const nonPoolAfter = otherNonPoolSum + newVal;
  if (Math.abs(totalBefore - itemTotal) < 0.01) {
    return Math.max(0, roundAllocValue(itemTotal - nonPoolAfter, decimals));
  }
  const excess = oldPoolVal + nonPoolAfter - itemTotal;
  if (excess > 0) {
    return Math.max(0, roundAllocValue(oldPoolVal - excess, decimals));
  }
  return oldPoolVal;
};

const extractUniqueDestinationsFromItems = (items = [], fallbackOrgId = 0, fallbackOrgName = '') => {
  const list = [];
  const seen = new Set();
  (items || []).forEach((item) => {
    (item?.allocations || []).forEach((alloc) => {
      const orgId = Number(alloc.destinationOrganizationId || fallbackOrgId || 0);
      const subId = Number(alloc.destinationSubOutletId || 0);
      const locId = Number(alloc.destinationLocationId || 0);
      const key = `${orgId}_${subId}_${locId}`;
      if (orgId > 0 && !seen.has(key)) {
        seen.add(key);
        list.push({
          destinationOrganizationId: orgId,
          destinationOrganizationName: alloc.destinationOrganizationName || fallbackOrgName || 'Outlet',
          destinationSubOutletId: subId > 0 ? subId : null,
          destinationSubOutletName: alloc.destinationSubOutletName || null,
          destinationLocationId: locId > 0 ? locId : null,
          destinationLocationName:
            (alloc.destinationLocationName && alloc.destinationLocationName !== 'Main Kitchen'
              ? alloc.destinationLocationName
              : '') ||
            alloc.destinationSubOutletName ||
            '-',
          transferRequired: alloc.requiresTransfer !== undefined ? Boolean(alloc.requiresTransfer) : true,
          notes: alloc.remarks || '',
        });
      }
    });
  });
  return list;
};

const buildDefaultAdditionalAllocations = (
  totalQty,
  destList = [],
  organizationId = 0,
  organizationName = '',
  subOutletId = 0,
  subOutletName = ''
) => {
  const baseDests = Array.isArray(destList) ? [...destList] : [];
  const hasExactCreation = baseDests.some((d) =>
    isCreationUnitDest(d, organizationId, subOutletId)
  );
  const hasUnitFallback =
    !hasExactCreation &&
    Number(subOutletId || 0) > 0 &&
    baseDests.some((d) => isCreationUnitDest(d, organizationId, 0));

  if (!hasExactCreation && !hasUnitFallback && Number(organizationId || 0) > 0) {
    baseDests.unshift({
      destinationOrganizationId: Number(organizationId),
      destinationOrganizationName: organizationName || 'Outlet',
      destinationSubOutletId: Number(subOutletId || 0) > 0 ? Number(subOutletId) : null,
      destinationSubOutletName: Number(subOutletId || 0) > 0 ? subOutletName || null : null,
      destinationLocationId: null,
      destinationLocationName: subOutletName || '-',
      transferRequired: false,
      notes: '',
    });
  }

  let creationAssigned = false;
  const seen = new Set();
  const result = [];

  baseDests.forEach((d, idx) => {
    const orgId = Number(
      d.destinationOrganizationId || d.destinationOutletId || d.organizationId || organizationId || 0
    );
    const subId = d.destinationSubOutletId ? Number(d.destinationSubOutletId) : null;
    const locId = d.destinationLocationId || d.subLocationId ? Number(d.destinationLocationId || d.subLocationId) : null;
    const dedupeKey = `${orgId}_${subId || 0}_${locId || 0}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    const matchesCreation = hasExactCreation
      ? isCreationUnitDest(d, organizationId, subOutletId)
      : hasUnitFallback
        ? isCreationUnitDest(d, organizationId, 0)
        : isCreationUnitDest(d, organizationId, subOutletId);

    const assignDefault = matchesCreation && !creationAssigned;
    if (assignDefault) creationAssigned = true;

    result.push({
      id: `am-alloc-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rawId: 0,
      destinationOrganizationId: orgId,
      destinationOrganizationName:
        d.destinationOrganizationName || d.unitName || d.outlet || organizationName || 'Outlet',
      destinationSubOutletId: subId,
      destinationSubOutletName: subId
        ? d.destinationSubOutletName || d.subUnitName || d.subLocation || null
        : null,
      destinationLocationId: locId,
      destinationLocationName:
        (d.destinationLocationName && d.destinationLocationName !== 'Main Kitchen'
          ? d.destinationLocationName
          : '') ||
        (subId
          ? d.destinationSubOutletName || d.subUnitName || ''
          : d.subLocation && d.subLocation !== 'Main Kitchen'
            ? d.subLocation
            : '') ||
        '-',
      allocatedQty: assignDefault ? Number(totalQty || 0) : 0,
      requiresTransfer:
        d.transferRequired !== undefined ? Boolean(d.transferRequired) : !assignDefault,
      remarks: d.notes || '',
    });
  });

  return result;
};

const normalizeAdditionalMaterial = (
  m,
  idx = 0,
  destList = [],
  organizationId = 0,
  organizationName = '',
  subOutletId = 0,
  subOutletName = '',
  step1Destinations = null
) => {
  const parsedId = Number(m.id || m.productionPlanAdditionalMaterialId || 0);
  const parsedUomId = Number(m.uomId || m.unitId || m.displayUomId || m.canonicalUomId || 0);
  const qty = Number(m.requiredQty || m.quantity || 0);
  const name = m.materialName || m.rawMaterialName || m.itemName || m.name || '';
  const unit = m.unitName || m.uomSymbol || m.uomName || '';

  let normalizedAllocs = [];
  if (Array.isArray(m.allocations) && m.allocations.length > 0) {
    normalizedAllocs = m.allocations.map((a, aIdx) => {
      const parsedAllocId = Number(
        a.id || a.productionPlanAdditionalMaterialAllocationId || 0
      );
      return {
        ...a,
        id:
          parsedAllocId > 0
            ? parsedAllocId
            : a.id || `am-alloc-${idx}-${aIdx}-${Date.now()}`,
        rawId: parsedAllocId > 0 ? parsedAllocId : typeof a.id === 'number' ? a.id : 0,
        destinationOrganizationId: Number(
          a.destinationOrganizationId || organizationId || 0
        ),
        destinationOrganizationName:
          a.destinationOrganizationName || organizationName || 'Outlet',
        destinationSubOutletId: a.destinationSubOutletId
          ? Number(a.destinationSubOutletId)
          : null,
        destinationSubOutletName: a.destinationSubOutletName || null,
        destinationLocationId: a.destinationLocationId
          ? Number(a.destinationLocationId)
          : null,
        destinationLocationName:
          a.destinationLocationName && a.destinationLocationName !== 'Main Kitchen'
            ? a.destinationLocationName
            : a.destinationSubOutletName || '-',
        allocatedQty: Number(a.allocatedQty ?? 0),
        requiresTransfer:
          a.requiresTransfer !== undefined ? Boolean(a.requiresTransfer) : true,
        remarks: a.remarks || '',
      };
    });

    if (Array.isArray(step1Destinations) && step1Destinations.length > 0) {
      normalizedAllocs = normalizedAllocs.filter(
        (a) =>
          step1Destinations.some((d) => destMatchesAlloc(d, a, organizationId)) ||
          (isCreationUnitDest(a, organizationId, subOutletId) && Number(a.allocatedQty || 0) > 0)
      );
      step1Destinations.forEach((d, dIdx) => {
        if (d.isAddedInStep1 && !normalizedAllocs.some((a) => destMatchesAlloc(d, a, organizationId))) {
          normalizedAllocs.push({
            id: `am-alloc-step1-${idx}-${dIdx}-${Date.now()}`,
            rawId: 0,
            destinationOrganizationId: Number(
              d.destinationOrganizationId || d.destinationOutletId || d.organizationId || organizationId || 0
            ),
            destinationOrganizationName:
              d.destinationOrganizationName || d.unitName || d.outlet || organizationName || 'Outlet',
            destinationSubOutletId: d.destinationSubOutletId ? Number(d.destinationSubOutletId) : null,
            destinationSubOutletName: d.destinationSubOutletId
              ? d.destinationSubOutletName || d.subUnitName || d.subLocation || null
              : null,
            destinationLocationId:
              d.destinationLocationId || d.subLocationId ? Number(d.destinationLocationId || d.subLocationId) : null,
            destinationLocationName:
              (d.destinationLocationName && d.destinationLocationName !== 'Main Kitchen'
                ? d.destinationLocationName
                : '') ||
              (d.destinationSubOutletId
                ? d.destinationSubOutletName || d.subUnitName || ''
                : d.subLocation && d.subLocation !== 'Main Kitchen'
                  ? d.subLocation
                  : '') ||
              '-',
            allocatedQty: 0,
            requiresTransfer: d.transferRequired !== undefined ? Boolean(d.transferRequired) : true,
            remarks: d.notes || '',
          });
        }
      });
    }
  } else {
    normalizedAllocs = buildDefaultAdditionalAllocations(
      qty,
      destList,
      organizationId,
      organizationName,
      subOutletId,
      subOutletName
    );
  }

  return {
    ...m,
    clientKey: m.clientKey || (parsedId > 0 ? `am-${parsedId}` : `am-init-${idx}-${Date.now()}`),
    id: parsedId > 0 ? parsedId : typeof m.id === 'number' ? m.id : 0,
    rawId: parsedId > 0 ? parsedId : 0,
    materialName: name,
    rawMaterialName: m.rawMaterialName || name,
    unitName: unit,
    uomId: parsedUomId,
    unitId: parsedUomId,
    requiredQty: qty,
    quantity: qty,
    unitRate: Number(m.unitRate || m.rate || 0),
    totalMaterialCost: Number(m.totalMaterialCost || 0),
    mealTypeId: Number(m.mealTypeId || 0),
    mealStructureId: Number(m.mealStructureId || 0),
    allocations: normalizedAllocs,
  };
};

const extractPortionUnitId = (obj) => {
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

const extractWeightUnitSymbol = (obj) => {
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

const extractWeightUnitId = (obj) => {
  if (!obj) return null;
  const candidate =
    obj.displayScaledWeightUnitId ??
    obj.scaledWeightUnitId ??
    obj.plannedQtyUnitId ??
    obj.qtyUnitId ??
    obj.unitId ??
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

const collectSlotRecipes = (...sources) => {
  const list = [];
  sources.forEach((src) => {
    if (!src || typeof src !== 'object') return;
    const shiftsArr = [];
    if (src.shift && typeof src.shift === 'object') shiftsArr.push(src.shift);
    if (Array.isArray(src.shifts)) shiftsArr.push(...src.shifts);
    if (Array.isArray(src.slots)) shiftsArr.push({ slots: src.slots });

    shiftsArr.forEach((sh) => {
      if (!Array.isArray(sh?.slots)) return;
      sh.slots.forEach((slot) => {
        if (Array.isArray(slot?.recipes)) {
          list.push(...slot.recipes);
        }
      });
    });
  });
  return list;
};

const findMatchingSlotRecipe = (item, slotRecipes = []) => {
  if (!item || !Array.isArray(slotRecipes) || slotRecipes.length === 0) return null;
  if (item.menuPlanDayItemId) {
    const byDayItem = slotRecipes.find(
      (r) => Number(r.id) === Number(item.menuPlanDayItemId)
    );
    if (byDayItem) return byDayItem;
  }
  if (item.kitchenMenuItemId) {
    const byKitchenAndShift = slotRecipes.find(
      (r) =>
        Number(r.kitchenMenuItemId) === Number(item.kitchenMenuItemId) &&
        (!item.mealTypeId || Number(r.mealTypeId) === Number(item.mealTypeId)) &&
        (!item.mealStructureDetailId ||
          Number(r.mealStructureDetailId) === Number(item.mealStructureDetailId))
    );
    if (byKitchenAndShift) return byKitchenAndShift;

    return (
      slotRecipes.find(
        (r) => Number(r.kitchenMenuItemId) === Number(item.kitchenMenuItemId)
      ) || null
    );
  }
  return null;
};

const EMPTY_ARRAY = [];

// ---- Brand helpers for raw-material rows (recipe, captain recipe, additional material) ----
// brandSplits[] use the same qty field as the parent row in the save payload: `requiredQty`.
const BRAND_SPLIT_QTY_KEY = 'requiredQty';
const BRAND_FIELD_KEYS = ['brandId', 'brandName', 'brandSplits', 'brandSplitMode'];
const CLEARED_BRAND_FIELDS = {
  brandId: undefined,
  brandName: '',
  brandSplits: [],
  brandSplitMode: false,
};

/** Splits in UI shape: { brandId, brandName, requiredQty } (reads other qty names from the API too). */
const getRowBrandSplits = (row) =>
  (Array.isArray(row?.brandSplits) ? row.brandSplits : []).map((s) => ({
    ...s,
    brandId: s?.brandId === undefined && !s?.brand ? undefined : readBrandId(s),
    brandName: readBrandName(s),
    [BRAND_SPLIT_QTY_KEY]:
      s?.[BRAND_SPLIT_QTY_KEY] ?? s?.quantity ?? s?.qty ?? s?.allocatedQty ?? '',
  }));

/** Split mode is explicit once toggled; on load it opens when more than one split is saved. */
const isRowBrandSplit = (row) =>
  row?.brandSplitMode ?? getRowBrandSplits(row).length > 1;

/** BrandDropdown value: undefined (not chosen yet), null (Without Brand) or brand id. */
const getRowBrandValue = (row) => {
  if (row?.brandId === undefined && !row?.brand) {
    if (!isRowBrandSplit(row)) {
      const single = getRowBrandSplits(row)[0];
      if (single && single.brandId !== undefined) return single.brandId;
    }
    return undefined;
  }
  return readBrandId(row);
};

/** Row qty that brand splits must add up to. */
const getRowBrandTotalQty = (row) => Number(row?.requiredQty ?? row?.quantity ?? 0) || 0;

/**
 * brandId + brandSplits for the save payload. With splits, brandId = first split's brandId
 * (null if none). brandId stays undefined when the row never had a brand chosen; those are
 * filled with the raw material's default brand right before saving (applyDefaultBrandsToPayload).
 */
const buildRowBrandPayload = (row) => {
  if (isRowBrandSplit(row)) {
    const brandSplits = toBrandSplitsPayload(getRowBrandSplits(row), BRAND_SPLIT_QTY_KEY).map(
      (s) => ({
        ...(Number(s.id) > 0 ? { id: Number(s.id) } : {}),
        brandId: s.brandId,
        [BRAND_SPLIT_QTY_KEY]: s[BRAND_SPLIT_QTY_KEY],
      })
    );
    return { brandId: brandSplits[0]?.brandId ?? null, brandSplits };
  }
  const value = getRowBrandValue(row);
  return {
    brandId: value === undefined ? undefined : toBrandIdPayload(value),
    brandSplits: [],
  };
};

/** Keeps a row's brand fields when the same raw material is still on it; resets them otherwise. */
const carryBrandFields = (nextRow, prevRow) => {
  if (!prevRow) return nextRow;
  if (Number(prevRow.rawMaterialId || 0) === Number(nextRow?.rawMaterialId || 0)) {
    const carried = {};
    BRAND_FIELD_KEYS.forEach((k) => {
      if (prevRow[k] !== undefined) carried[k] = prevRow[k];
    });
    return { ...nextRow, ...carried };
  }
  return { ...nextRow, ...CLEARED_BRAND_FIELDS };
};

/** Finds the previous row for the same raw material (by row id first, then rawMaterialId). */
const findPrevBrandRow = (prevRows, row, idx) => {
  const list = Array.isArray(prevRows) ? prevRows : [];
  const rowId = Number(row?.id || 0);
  const rmId = Number(row?.rawMaterialId || 0);
  return (
    (rowId > 0 && list.find((p) => Number(p?.id || 0) === rowId)) ||
    list.find((p) => rmId > 0 && Number(p?.rawMaterialId || 0) === rmId) ||
    list[idx] ||
    null
  );
};

/** Patch for a single-brand selection. */
const brandSelectPatch = (brandId, brand) => () => ({
  brandId,
  brandName: brand?.name || '',
});

/** Patch for the "Split by brand" toggle. Turning it off clears brandSplits. */
const brandSplitTogglePatch = (row) => {
  if (isRowBrandSplit(row)) {
    return { brandSplitMode: false, brandSplits: [] };
  }
  const existing = getRowBrandSplits(row);
  const total = getRowBrandTotalQty(row);
  return {
    brandSplitMode: true,
    brandSplits:
      existing.length > 0
        ? existing
        : [
          {
            brandId: getRowBrandValue(row),
            brandName: row?.brandName || '',
            [BRAND_SPLIT_QTY_KEY]: total > 0 ? String(total) : '',
          },
        ],
  };
};

/** Patch for split edits: the row's brandId follows the first split (null if none). */
const brandSplitsChangePatch = (splits) => () => {
  const first = (splits || [])[0];
  return {
    brandSplits: splits || [],
    brandId: !first ? null : first.brandId === undefined ? undefined : toBrandIdPayload(first.brandId),
    brandName: first?.brandName || '',
  };
};

/** Returns the first brand-split validation error across all rows, or null. */
/**
 * Merges /production-plan/raw-materials (list of plan items) into Step 2 recipes. A recipe is matched by
 * productionPlanItemId, else by kitchenMenuItemId (+ mealTypeId). Rows the recipe already holds are kept
 * (only missing saved brand fields are filled); empty lists are taken from the response.
 */
const mergePlanRawMaterials = (recipes = [], planItems = []) => {
  if (!Array.isArray(planItems) || planItems.length === 0) return recipes;
  const findEntry = (r) => {
    const ppItemId = Number(r.productionPlanItemId || r.rawId || 0);
    if (ppItemId > 0) {
      const byId = planItems.find((e) => Number(e?.productionPlanItemId || 0) === ppItemId);
      if (byId) return byId;
    }
    const kmi = Number(r.kitchenMenuItemId || 0);
    if (!(kmi > 0)) return null;
    return (
      planItems.find(
        (e) =>
          Number(e?.kitchenMenuItemId || 0) === kmi &&
          (!r.mealTypeId || !e?.mealTypeId || Number(e.mealTypeId) === Number(r.mealTypeId))
      ) || null
    );
  };
  const fillBrands = (rows, savedRows) => {
    if (!Array.isArray(savedRows) || savedRows.length === 0) return rows;
    return rows.map((rm) => {
      if (rm.brandId !== undefined || Array.isArray(rm.brandSplits)) return rm;
      const saved = savedRows.find((s) => Number(s?.rawMaterialId || 0) === Number(rm.rawMaterialId || 0));
      if (!saved) return rm;
      return {
        ...rm,
        ...(saved.brandId !== undefined ? { brandId: saved.brandId } : {}),
        ...(saved.brandName ? { brandName: saved.brandName } : {}),
        ...(Array.isArray(saved.brandSplits) ? { brandSplits: saved.brandSplits } : {}),
        ...(Array.isArray(saved.brandMappings) ? { brandMappings: saved.brandMappings } : {}),
      };
    });
  };
  let changed = false;
  const next = recipes.map((r) => {
    const e = findEntry(r);
    if (!e) return r;
    changed = true;
    const savedRms = Array.isArray(e.rawMaterials) ? e.rawMaterials : [];
    const savedCrs = Array.isArray(e.captainRecipes) ? e.captainRecipes : [];
    const hasRms = Array.isArray(r.rawMaterials) && r.rawMaterials.length > 0;
    const hasCrs = Array.isArray(r.captainRecipes) && r.captainRecipes.length > 0;
    return {
      ...r,
      productionPlanItemId: Number(r.productionPlanItemId || e.productionPlanItemId || 0) || r.productionPlanItemId,
      rawMaterials: hasRms ? fillBrands(r.rawMaterials, savedRms) : savedRms,
      captainRecipes: hasCrs
        ? r.captainRecipes.map((cr) => {
          const savedCr = savedCrs.find(
            (s) =>
              (cr.id && Number(s?.id) === Number(cr.id)) ||
              (cr.captainRecipeId && Number(s?.captainRecipeId) === Number(cr.captainRecipeId))
          );
          const crRows = Array.isArray(cr.rawMaterials) ? cr.rawMaterials : [];
          return savedCr ? { ...cr, rawMaterials: fillBrands(crRows, savedCr.rawMaterials) } : cr;
        })
        : savedCrs,
    };
  });
  return changed ? next : recipes;
};

const findBrandSplitError = (recipes = [], additionalMaterials = []) => {
  const check = (row, label) => {
    if (!isRowBrandSplit(row)) return null;
    const err = validateBrandSplits(
      getRowBrandSplits(row),
      getRowBrandTotalQty(row),
      BRAND_SPLIT_QTY_KEY
    );
    return err ? `${label}: ${err}` : null;
  };
  for (const r of recipes) {
    for (const rm of r.rawMaterials || []) {
      const err = check(rm, `"${r.recipeName}" - ${rm.rawMaterialName || 'Raw material'}`);
      if (err) return err;
    }
    for (const cr of r.captainRecipes || []) {
      for (const crm of cr.rawMaterials || []) {
        const err = check(
          crm,
          `"${r.recipeName}" / ${cr.captainRecipeName || 'Captain recipe'} - ${crm.rawMaterialName || 'Raw material'}`
        );
        if (err) return err;
      }
    }
  }
  for (const m of additionalMaterials) {
    const err = check(m, `"${m.materialName || m.rawMaterialName || 'Additional material'}"`);
    if (err) return err;
  }
  return null;
};

/**
 * Rows with no brand chosen yet (brandId undefined, not split) get the raw material's
 * default brand in scope, or null ("Without Brand"). Mutates and returns the payload.
 */
const applyDefaultBrandsToPayload = async (payload, outletId, subOutletId) => {
  const rows = [];
  (payload.items || []).forEach((it) => {
    (it.rawMaterials || []).forEach((rm) => rows.push(rm));
    (it.captainRecipes || []).forEach((cr) => (cr.rawMaterials || []).forEach((rm) => rows.push(rm)));
  });
  (payload.additionalMaterials || []).forEach((m) => rows.push(m));
  await Promise.all(
    rows
      .filter((row) => row.brandId === undefined)
      .map(async (row) => {
        try {
          row.brandId = toBrandIdPayload(
            await fetchDefaultBrandId(row.rawMaterialId, outletId, subOutletId)
          );
        } catch {
          row.brandId = null;
        }
      })
  );
  return payload;
};

export const RecipeAllocation = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { planId = '1' } = useParams();

  const state = location.state || {};
  const prefillData = state.prefillData || {};

  const incomingPlanId = Number(
    (state.isEdit && (
      state.productionPlanId ||
      state.planId ||
      state.id ||
      state.savedPlan?.id ||
      state.fullPlan?.id ||
      prefillData?.id ||
      prefillData?.productionPlanId ||
      (planId && !isNaN(Number(planId)) ? planId : 0)
    )) ||
    (!state.isEdit && planId && planId !== '1' && planId !== 'create' && !isNaN(Number(planId)) && Number(planId) > 0 ? planId : 0) ||
    0
  );
  const [activePlanId, setActivePlanId] = useState(incomingPlanId);

  // Production Plan Header Info
  const planCode = state.planCode || prefillData.planCode || `PP-${new Date().getFullYear()}-001`;
  const productionDate = state.productionDate || prefillData.productionDate || new Date().toISOString().split('T')[0];
  const producingKitchen = state.producingKitchen || prefillData.productionLocationName || 'Main Kitchen';
  const initialIssueStore =
    state.issueStore ||
    prefillData.rawMaterialIssueStoreName ||
    prefillData.issueStoreName ||
    prefillData.issueStore ||
    '';
  const organizationId = Number(state.selectedPlan?.organizationId || prefillData.organizationId || state.organizationId || 40);
  const organizationName = state.selectedPlan?.organizationName || prefillData.organizationName || state.organizationName || 'PDEU';
  const subOutletId = Number(state.selectedPlan?.subOutletId || prefillData.subOutletId || state.subOutletId || 0);
  const subOutletName = state.selectedPlan?.subOutletName || prefillData.subOutletName || state.subOutletName || '';

  // productionsuboutletId vs productionLocationId logic based on outlet vs suboutlet menu plan:
  // - productionsuboutletId: when outlet menu plan is created (subOutletId is 0 or null), pass kitchen id from subOutletId
  // - productionLocationId: when suboutlet menu plan is created (subOutletId > 0), pass kitchen id from subLocationId
  const isSubOutletMenuPlan = Number(subOutletId) > 0;
  const rawKitchenId = Number(
    state.productionKitchenId ||
    state.productionLocationId ||
    prefillData.productionLocationId ||
    state.productionsuboutletId ||
    prefillData.productionsuboutletId ||
    0
  );

  let productionsuboutletId = 0;
  let productionLocationId = 0;

  if (isSubOutletMenuPlan) {
    productionLocationId = Number(state.productionLocationId ?? (prefillData.productionLocationId || rawKitchenId || 0));
    productionsuboutletId = Number(state.productionsuboutletId ?? (prefillData.productionsuboutletId || 0));
  } else {
    productionsuboutletId = Number(state.productionsuboutletId ?? (prefillData.productionsuboutletId || rawKitchenId || 0));
    productionLocationId = Number(state.productionLocationId ?? (prefillData.productionLocationId || 0));
  }

  // Store Resolution for stockInOrganizationId, stockInSubOutletId, stockInLocationId:
  // - When menu plan is at unit level: pass stockInSubOutletId as the store id, stockInLocationId = 0
  // - When menu plan is at subunit level: pass stockInLocationId as the store id, stockInSubOutletId = 0
  // - stockInOrganizationId = organizationId
  const [storeOptions, setStoreOptions] = useState(state.storeOptions || []);
  const [selectedStore, setSelectedStore] = useState(initialIssueStore);

  useEffect(() => {
    let isMounted = true;
    if (!state.storeOptions || state.storeOptions.length === 0) {
      const loadStores = async () => {
        try {
          const promises = [
            GetAllStoreByOrg({ orgId: organizationId, type: 'STORE' }).catch(() => null),
          ];
          if (subOutletId && Number(subOutletId) > 0) {
            promises.push(
              GetAllStoreByOrg({
                orgId: organizationId,
                subOutletId: Number(subOutletId),
                type: 'STORE',
              }).catch(() => null)
            );
          }
          const resList = await Promise.all(promises);
          const merged = [];
          const seen = new Set();
          resList.forEach((res, idx) => {
            if (!res) return;
            const raw = res?.data?.data ?? res?.data ?? [];
            const list = Array.isArray(raw) ? raw : (raw?.content || raw?.items || raw?.stores || []);
            const isSub = idx === 1;
            if (Array.isArray(list) && list.length > 0) {
              list.forEach((st) => {
                const rawId = isSub
                  ? (st.subLocationId ?? st.id ?? st.storeId ?? st.subOutletId)
                  : (st.subOutletId ?? st.id ?? st.storeId ?? st.subLocationId);
                const name = isSub
                  ? (st.subLocationName || st.name || st.storeName || st.subOutletName)
                  : (st.subOutletName || st.name || st.storeName || st.subLocationName);
                if (!name) return;
                const key = String(rawId || name);
                if (seen.has(key)) return;
                seen.add(key);
                merged.push({
                  id: rawId || key,
                  name,
                  isSubUnit: isSub,
                  subOutletId: Number(st.subOutletId ?? (!isSub ? (st.id ?? st.storeId) : 0)) || 0,
                  subLocationId: Number(st.subLocationId ?? (isSub ? (st.id ?? st.storeId) : 0)) || 0,
                  storeId: Number(rawId || 0),
                });
              });
            }
          });
          if (isMounted && merged.length > 0) {
            setStoreOptions(merged);
          }
        } catch (e) {
          console.warn('Failed to load stores in RecipeAllocation:', e);
        }
      };
      loadStores();
    }
    return () => { isMounted = false; };
  }, [organizationId, subOutletId, state.storeOptions]);

  const defaultUnitStore = useMemo(
    () => storeOptions.find((st) => !st.isSubUnit) || storeOptions[0] || null,
    [storeOptions]
  );

  useEffect(() => {
    if (storeOptions.length === 0) return;
    const hasMatch = storeOptions.some(
      (st) => st.name === selectedStore || String(st.id) === String(selectedStore)
    );
    if (!hasMatch && defaultUnitStore) {
      setSelectedStore(defaultUnitStore.name);
    }
  }, [storeOptions, selectedStore, defaultUnitStore]);

  const matchedStore =
    storeOptions.find(
      (st) => st.name === selectedStore || String(st.id) === String(selectedStore)
    ) || defaultUnitStore;

  const stockInOrganizationId = Number(
    state.stockInOrganizationId ||
    prefillData.stockInOrganizationId ||
    organizationId ||
    40
  );

  const isSubUnitStoreSelected = matchedStore ? Boolean(matchedStore.isSubUnit) : isSubOutletMenuPlan;

  let stockInSubOutletId = 0;
  let stockInLocationId = 0;

  if (isSubUnitStoreSelected) {
    // Store of subunit -> storeSubLocationIds / stockInLocationId
    stockInLocationId = Number(
      matchedStore?.subLocationId ||
      (matchedStore?.isSubUnit ? (matchedStore?.storeId || matchedStore?.id) : 0) ||
      state.stockInLocationId ||
      prefillData.stockInLocationId ||
      prefillData.rawMaterialIssueLocationId ||
      state.issueStoreId ||
      state.storeSubLocationIds?.[0] ||
      matchedStore?.id ||
      0
    );
    stockInSubOutletId = 0;
  } else {
    // Store of unit -> storeSubOutletIds / stockInSubOutletId
    stockInSubOutletId = Number(
      matchedStore?.subOutletId ||
      (!matchedStore?.isSubUnit ? (matchedStore?.storeId || matchedStore?.id) : 0) ||
      state.stockInSubOutletId ||
      prefillData.stockInSubOutletId ||
      prefillData.rawMaterialIssueSubOutletId ||
      state.issueStoreId ||
      state.storeSubOutletIds?.[0] ||
      matchedStore?.id ||
      0
    );
    stockInLocationId = 0;
  }

  // Initial Recipe Items from Prefill Response
  const initialItems = useMemo(() => {
    const rawItems = state.items || prefillData.items || [];
    const slotRecipes = collectSlotRecipes(prefillData, state.selectedPlan, state.dayPlan, state);
    if (rawItems.length > 0) {
      return rawItems.map((item, idx) => {
        const parsedItemId = Number(item.id || item.productionPlanItemId || 0);
        const resolvedId = parsedItemId > 0 ? parsedItemId : (item.id || `item-${idx + 1}`);
        const matchedSlotRecipe = findMatchingSlotRecipe(item, slotRecipes);
        const resolvedCostPerPortion = Number(
          item.costPerPortion ??
          matchedSlotRecipe?.costPerPortion ??
          (item.totalItemCost != null && Number(item.plannedPax || item.menuPlanPax) > 0
            ? Number(item.totalItemCost) / Number(item.plannedPax || item.menuPlanPax)
            : 0)
        );
        return {
          id: resolvedId,
          rawId: parsedItemId > 0 ? parsedItemId : (typeof item.id === 'number' ? item.id : 0),
          productionPlanItemId: parsedItemId > 0 ? parsedItemId : 0,
          menuPlanDayItemId: item.menuPlanDayItemId ?? 0,
          kitchenMenuItemId: item.kitchenMenuItemId || idx + 1,
          recipeHeaderId: Number(item.recipeHeaderId || matchedSlotRecipe?.recipeHeaderId || 0) || null,
          isAddedFromProduction:
            Boolean(item.isAddedFromProduction) ||
            String(item.changeType || '').toUpperCase().includes('ADDED'),
          changeType: item.changeType || '',
          mealSlotId: Number(item.mealSlotId || 0),
          mealStructureDetailId: Number(item.mealStructureDetailId || 0),
          recipeCategoryId:
            Number(
              item.recipeCategoryId ||
              item.kitchenMenuCategoryId ||
              item.menuCategoryId ||
              matchedSlotRecipe?.kitchenMenuCategoryId ||
              0
            ) || null,
          recipeName: item.recipeName || `Recipe ${idx + 1}`,
          recipeCategoryName: item.recipeCategoryName || 'Main Course',
          mealTypeId: item.mealTypeId || 1,
          mealTypeName: item.mealTypeName || 'Breakfast',
          mealStructureId: item.mealStructureId || null,
          mealStructureName: item.mealStructureName || item.shiftName || item.mealTypeName || 'Breakfast',
          shiftId: item.shiftId || item.menuPlanDayShiftId || null,
          shiftName: item.shiftName || item.mealStructureName || item.mealTypeName || 'Breakfast',
          actualPax: Number(item.plannedPax ?? item.menuPlanPax ?? 300),
          plannedPax: Number(item.plannedPax ?? item.menuPlanPax ?? 300),
          totalPlannedQty: Number(item.totalQty ?? item.expectedQty ?? item.menuPlanQty ?? 30.0),
          plannedQty: Number(item.plannedQty ?? item.totalQty ?? item.expectedQty ?? item.menuPlanQty ?? 30.0),
          expectedQty: Number(item.expectedQty ?? item.totalQty ?? item.menuPlanQty ?? 30.0),
          unitName: getShortUnit(item.unitName || item.portionUnitName || 'kg'),
          portionSize: Number(item.portionSize ?? 0),
          portionUnitId: Number(item.portionUnitId || item.unitId || 0),
          unitId: Number(item.unitId || item.portionUnitId || 0),
          portionUnitName: getShortUnit(item.portionUnitName || 'kg'),
          costPerPortion: resolvedCostPerPortion,
          rateSource: item.rateSource || matchedSlotRecipe?.rateSource || 'LAST_PURCHASE',
          status: item.status || 'PLANNED',
          remarks: item.remarks || '',
          captainRecipes: Array.isArray(item.captainRecipes) ? item.captainRecipes : [],
          rawMaterials: Array.isArray(item.rawMaterials) ? item.rawMaterials : [],
          allocations: (() => {
            const resolvedPax = Number(item.plannedPax ?? item.menuPlanPax ?? 300);
            const step1Dests = Array.isArray(state.destinations) ? state.destinations : null;
            if (Array.isArray(item.allocations) && item.allocations.length > 0) {
              let mappedAllocs = item.allocations.map((a, aIdx) => {
                const parsedAllocId = Number(a.id || a.productionPlanItemAllocationId || 0);
                const resolvedAllocId = parsedAllocId > 0 ? parsedAllocId : (a.id || `alloc-${idx}-${aIdx}`);
                return {
                  id: resolvedAllocId,
                  rawId: parsedAllocId > 0 ? parsedAllocId : (typeof a.id === 'number' ? a.id : 0),
                  destinationOrganizationId: a.destinationOrganizationId || organizationId,
                  destinationOrganizationName: a.destinationOrganizationName || organizationName,
                  destinationSubOutletId: a.destinationSubOutletId || null,
                  destinationSubOutletName: a.destinationSubOutletName || null,
                  destinationLocationId: a.destinationLocationId || null,
                  destinationLocationName:
                    a.destinationLocationName && a.destinationLocationName !== 'Main Kitchen'
                      ? a.destinationLocationName
                      : a.destinationSubOutletName || '-',
                  allocatedPax: Number(a.allocatedPax ?? 0),
                  allocatedQty: Number(a.allocatedQty ?? 0),
                  portionSize: Number(a.portionSize ?? item.portionSize ?? 0),
                  portionUnitId: Number(a.portionUnitId || item.portionUnitId || 0),
                  unitId: Number(a.unitId || item.unitId || 0),
                  portionUnitName: getShortUnit(a.portionUnitName || item.portionUnitName || item.unitName || 'kg'),
                  isSelfProduced: a.isSelfProduced !== undefined ? Boolean(a.isSelfProduced) : true,
                  requiresTransfer: a.requiresTransfer !== undefined ? Boolean(a.requiresTransfer) : true,
                  remarks: a.remarks || '',
                  ...(a.isDefault ? { isDefault: true } : {}),
                };
              });

              if (step1Dests && step1Dests.length > 0) {
                mappedAllocs = mappedAllocs.filter((a) =>
                  step1Dests.some((d) => destMatchesAlloc(d, a, organizationId))
                );
                step1Dests.forEach((d, dIdx) => {
                  if (d.isAddedInStep1 && !mappedAllocs.some((a) => destMatchesAlloc(d, a, organizationId))) {
                    mappedAllocs.push(
                      buildRecipeAllocFromDest(d, item, idx, dIdx, organizationId, organizationName)
                    );
                  }
                });
              }

              return syncDefaultAllocationPax(mappedAllocs, resolvedPax, organizationId, subOutletId);
            }

            const builtAllocs = (step1Dests || []).map((d, dIdx) =>
              buildRecipeAllocFromDest(d, item, idx, dIdx, organizationId, organizationName)
            );
            return syncDefaultAllocationPax(builtAllocs, resolvedPax, organizationId, subOutletId);
          })(),
        };
      });
    }

    // Default sample if no items passed
    return [
      {
        id: 'item-1',
        menuPlanDayItemId: 22,
        kitchenMenuItemId: 1,
        recipeName: 'Paneer Tikka',
        recipeCategoryName: 'Starter',
        mealTypeId: 1,
        mealTypeName: 'Breakfast',
        actualPax: 300,
        totalPlannedQty: 30.0,
        unitName: 'kg',
        portionSize: 0,
        portionUnitName: 'kg',
        costPerPortion: 10.0,
        rateSource: 'LAST_PURCHASE',
        status: 'PLANNED',
        remarks: '',
        allocations: [
          {
            id: 'alloc-1',
            destinationOrganizationId: 40,
            destinationOrganizationName: 'PDEU',
            destinationSubOutletId: null,
            destinationSubOutletName: null,
            destinationLocationId: null,
            destinationLocationName: '-',
            allocatedPax: 32,
            allocatedQty: 3.2,
            portionSize: 0,
            portionUnitName: 'kg',
            requiresTransfer: true,
            remarks: '',
          },
        ],
      },
    ];
  }, [state.items, prefillData.items, state.destinations, organizationId, organizationName]);

  const [recipes, setRecipes] = useState(initialItems);
  const [removedRecipes, setRemovedRecipes] = useState(() => {
    const rawRemoved = state.removedItems || prefillData.removedItems || [];
    return Array.isArray(rawRemoved) ? rawRemoved : [];
  });
  const [expandedRecipeId, setExpandedRecipeId] = useState(initialItems[0]?.id || null);

  const recipesRef = useRef(recipes);
  recipesRef.current = recipes;
  const recipeCostingTimersRef = useRef({});
  const allocPortionTimersRef = useRef({});

  useEffect(() => {
    return () => {
      Object.values(recipeCostingTimersRef.current).forEach((t) => clearTimeout(t));
      Object.values(allocPortionTimersRef.current).forEach((t) => clearTimeout(t));
    };
  }, []);

  // Meal Structure / Shift filtering state
  const [selectedMealStructure, setSelectedMealStructure] = useState('ALL');
  const [mealTypes, setMealTypes] = useState([]);

  useEffect(() => {
    let isMounted = true;
    const fetchTypes = async () => {
      try {
        const res = await getAllMealTypes();
        const data = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(data) ? data : data?.items || [];
        if (isMounted) setMealTypes(list);
      } catch (err) {
        console.warn('Failed to load meal types in RecipeAllocation:', err);
      }
    };
    fetchTypes();
    return () => {
      isMounted = false;
    };
  }, []);

  const mealTypesMap = useMemo(() => {
    const map = {};
    mealTypes.forEach((mt) => {
      if (mt && mt.id != null) {
        map[mt.id] = mt;
      }
    });
    return map;
  }, [mealTypes]);

  // Extract meal structures / shifts from day plan shifts, prefill data and recipes
  const mealStructureOptions = useMemo(() => {
    const list = [];
    const seen = new Set();

    // 1. From Day Plan / Prefill shifts
    const rawShifts =
      state?.dayPlan?.shifts ||
      state?.selectedPlan?.shifts ||
      prefillData?.shifts ||
      [];

    if (Array.isArray(rawShifts) && rawShifts.length > 0) {
      rawShifts.forEach((s) => {
        const val = String(s.mealStructureId || s.mealTypeId || s.id || s.name || '');
        const label =
          s.mealStructureName ||
          s.mealTypeName ||
          s.name ||
          (s.mealTypeId ? mealTypesMap[s.mealTypeId]?.name || `Meal #${s.mealTypeId}` : null);
        if (val && label && !seen.has(val)) {
          seen.add(val);
          list.push({
            value: val,
            label,
            mealTypeId: s.mealTypeId,
            mealStructureId: s.mealStructureId,
          });
        }
      });
    }

    // 2. From Recipe items
    recipes.forEach((r) => {
      const val = String(r.mealStructureId || r.mealTypeId || r.mealTypeName || '');
      const lookupName = r.mealTypeId && mealTypesMap[r.mealTypeId]?.name;
      const label =
        r.mealStructureName ||
        r.mealTypeName ||
        lookupName ||
        (r.mealTypeId ? `Meal #${r.mealTypeId}` : null);

      if (val && label && !seen.has(val)) {
        seen.add(val);
        list.push({
          value: val,
          label,
          mealTypeId: r.mealTypeId,
          mealStructureId: r.mealStructureId,
        });
      }
    });

    return list;
  }, [recipes, state?.dayPlan, state?.selectedPlan, prefillData?.shifts, mealTypesMap]);

  // Check if a recipe matches the selected meal structure / shift
  const isRecipeInMealStructure = (r, filterVal) => {
    if (!filterVal || filterVal === 'ALL') return true;
    const rStructureId = r.mealStructureId != null ? String(r.mealStructureId) : null;
    const rTypeId = r.mealTypeId != null ? String(r.mealTypeId) : null;
    const rStructureName = r.mealStructureName ? String(r.mealStructureName).toLowerCase().trim() : null;
    const rTypeName = r.mealTypeName ? String(r.mealTypeName).toLowerCase().trim() : null;
    const target = String(filterVal).toLowerCase().trim();

    return (
      rStructureId === filterVal ||
      rTypeId === filterVal ||
      rStructureName === target ||
      rTypeName === target
    );
  };

  const filteredRecipes = useMemo(() => {
    if (!selectedMealStructure || selectedMealStructure === 'ALL') {
      return recipes;
    }
    return recipes.filter((r) => isRecipeInMealStructure(r, selectedMealStructure));
  }, [recipes, selectedMealStructure]);

  // Recipe Snapshot Drawer State
  // Recipe Snapshot Drawer & Add Recipe Modals State
  const [selectedSnapshotRecipe, setSelectedSnapshotRecipe] = useState(null);
  const [isSnapshotOpen, setIsSnapshotOpen] = useState(false);
  const [isAddCategoryModalOpen, setIsAddCategoryModalOpen] = useState(false);
  const [customCategorySlots, setCustomCategorySlots] = useState([]);
  const [categoryAddModal, setCategoryAddModal] = useState(null);
  const [menuCategories, setMenuCategories] = useState([]);
  const [pendingRecipeRemoval, setPendingRecipeRemoval] = useState(null);
  const [removalRemarksInput, setRemovalRemarksInput] = useState('');
  const [removalRemarksError, setRemovalRemarksError] = useState('');

  const handleAddCategoryForProduction = ({
    kitchenMenuCategoryId,
    categoryName,
    slotName,
    sequence,
    shiftValue,
    mealTypeId,
    mealStructureId,
  }) => {
    const label = slotName || categoryName || 'Category';
    const resolvedShift =
      mealStructureOptions.find((o) => String(o.value) === String(shiftValue)) ||
      (selectedMealStructure !== 'ALL'
        ? mealStructureOptions.find((o) => String(o.value) === String(selectedMealStructure))
        : null) ||
      mealStructureOptions[0] ||
      null;
    const targetMealTypeId = Number(
      mealTypeId || resolvedShift?.mealTypeId || prefillData?.mealTypeId || 1
    );
    const targetMealStructureId = mealStructureId
      ? Number(mealStructureId)
      : resolvedShift?.mealStructureId
        ? Number(resolvedShift.mealStructureId)
        : null;
    const targetShiftValue = String(
      resolvedShift?.value || targetMealStructureId || targetMealTypeId || ''
    );

    const newSlot = {
      id: `prod-cat-${kitchenMenuCategoryId}-${targetShiftValue}-${Date.now()}`,
      kitchenMenuCategoryId: Number(kitchenMenuCategoryId),
      categoryName,
      slotName: label,
      sequence: Number(sequence) || customCategorySlots.length + 1,
      shiftValue: targetShiftValue,
      mealTypeId: targetMealTypeId,
      mealTypeName: resolvedShift?.label || mealTypesMap[targetMealTypeId]?.name || 'Shift',
      mealStructureId: targetMealStructureId,
    };
    setCustomCategorySlots((prev) => [...prev, newSlot]);
    notify.success(`Category "${label}" added for this production plan.`);
  };

  const handleRemoveCustomCategorySlot = (slotId) => {
    setCustomCategorySlots((prev) => prev.filter((s) => s.id !== slotId));
  };

  const visibleCustomCategorySlots = useMemo(() => {
    return customCategorySlots.filter((cs) => {
      if (selectedMealStructure !== 'ALL' && cs.shiftValue && String(cs.shiftValue) !== String(selectedMealStructure)) {
        return false;
      }
      const catLabel = String(cs.slotName || cs.categoryName || '').trim().toLowerCase();
      const hasRecipeAlready = recipes.some((r) => {
        const sameShift = cs.shiftValue
          ? isRecipeInMealStructure(r, cs.shiftValue)
          : Number(r.mealTypeId) === Number(cs.mealTypeId);
        if (!sameShift) return false;
        const rCatId = Number(r.recipeCategoryId || r.kitchenMenuCategoryId || 0);
        const rCatName = String(r.recipeCategoryName || '').trim().toLowerCase();
        return (
          (cs.kitchenMenuCategoryId > 0 && rCatId === Number(cs.kitchenMenuCategoryId)) ||
          (catLabel && rCatName === catLabel)
        );
      });
      return !hasRecipeAlready;
    });
  }, [customCategorySlots, selectedMealStructure, recipes]);

  const existingStructureSlotsForProduction = useMemo(() => {
    const fromRecipes = (recipes || []).map((r, idx) => ({
      kitchenMenuCategoryId: Number(r.recipeCategoryId || r.kitchenMenuCategoryId || 0),
      mealStructureId: r.mealStructureId ? Number(r.mealStructureId) : null,
      mealTypeId: r.mealTypeId ? Number(r.mealTypeId) : null,
      shiftValue: String(r.mealStructureId || r.mealTypeId || r.mealTypeName || ''),
      sequence: idx + 1,
    }));
    return [...fromRecipes, ...customCategorySlots];
  }, [recipes, customCategorySlots]);

  useEffect(() => {
    let mounted = true;
    fetchMenuCategoryList()
      .then((list) => {
        if (mounted && Array.isArray(list)) setMenuCategories(list);
      })
      .catch(() => { });
    return () => {
      mounted = false;
    };
  }, []);

  const handleOpenCategoryRecipeModal = async (recipe, mode = 'add') => {
    const categoryName = recipe?.recipeCategoryName || 'General';
    let resolvedCategoryId =
      Number(
        recipe?.recipeCategoryId ||
        recipe?.kitchenMenuCategoryId ||
        recipe?.menuCategoryId ||
        0
      ) || 0;

    if (!resolvedCategoryId) {
      let cats = menuCategories;
      if (!Array.isArray(cats) || cats.length === 0) {
        try {
          cats = await fetchMenuCategoryList();
          setMenuCategories(cats || []);
        } catch {
          cats = [];
        }
      }
      const normName = String(categoryName).trim().toLowerCase();
      const matchedCat = (cats || []).find(
        (c) => String(c.nameEnglish || c.label || '').trim().toLowerCase() === normName
      );
      if (matchedCat) {
        resolvedCategoryId = Number(matchedCat.id || 0);
      }
    }

    const matchedShift =
      mealStructureOptions.find((opt) => isRecipeInMealStructure(recipe, opt.value)) ||
      mealStructureOptions[0] ||
      null;
    const mealTypeId = Number(recipe?.mealTypeId || matchedShift?.mealTypeId || prefillData?.mealTypeId || 1);
    const mealTypeName =
      recipe?.mealTypeName ||
      matchedShift?.label ||
      mealTypesMap[mealTypeId]?.name ||
      prefillData?.mealTypeName ||
      'Shift';
    const paxVal = Number(recipe?.actualPax || recipe?.plannedPax || prefillData?.totalPlannedPax || 100);
    const detailId = Number(recipe?.mealStructureDetailId || 0);
    const daySlotId = Number(recipe?.mealSlotId || 0);

    const normCatName = String(categoryName).trim().toLowerCase();
    const isEditMode = mode === 'edit';
    const matchingCategoryRecipes = isEditMode
      ? recipes.filter((r) => {
        const sameShift = matchedShift
          ? isRecipeInMealStructure(r, matchedShift.value)
          : Number(r.mealTypeId) === mealTypeId;
        if (!sameShift) return false;
        const rCatId = Number(r.recipeCategoryId || r.kitchenMenuCategoryId || 0);
        const rCatName = String(r.recipeCategoryName || 'General').trim().toLowerCase();
        return (
          (resolvedCategoryId > 0 && rCatId === resolvedCategoryId) ||
          (normCatName && rCatName === normCatName)
        );
      })
      : [];

    const initialSelectedMenuItemIds = matchingCategoryRecipes
      .map((r) => r.kitchenMenuItemId)
      .filter(Boolean);
    const initialSelectedItems = matchingCategoryRecipes
      .filter((r) => r.kitchenMenuItemId)
      .map((r) => ({
        id: r.kitchenMenuItemId,
        kitchenMenuItemId: r.kitchenMenuItemId,
        recipeHeaderId: r.recipeHeaderId || null,
        nameEnglish: r.recipeName,
        categoryName: r.recipeCategoryName,
        categoryId: r.recipeCategoryId,
        price: r.costPerPortion,
        recipeCostingData: r.recipeCostingData,
      }));

    const slotObj = {
      id: 'slot-1',
      mealStructureDetailId: detailId,
      daySlotId,
      kitchenMenuCategoryId: resolvedCategoryId,
      kitchenMenuCategoryName: categoryName,
      mealSlotName: categoryName,
    };

    const preselectedSlotKey =
      detailId > 0
        ? String(detailId)
        : daySlotId > 0
          ? String(daySlotId)
          : resolvedCategoryId > 0
            ? `cat-${resolvedCategoryId}`
            : 'slot-1';

    setCategoryAddModal({
      mode: isEditMode ? 'edit' : 'add',
      slotObj,
      preselectedSlotKey,
      categoryId: resolvedCategoryId || null,
      categoryName,
      mealTypeId,
      mealTypeName,
      shiftOpt: matchedShift,
      pax: paxVal,
      rateSource: recipe?.rateSource || 'LAST_PURCHASE',
      initialSelectedMenuItemIds,
      initialSelectedItems,
    });
  };

  const categoryModalSlots = useMemo(
    () => (categoryAddModal?.slotObj ? [categoryAddModal.slotObj] : EMPTY_ARRAY),
    [categoryAddModal]
  );

  const categoryModalActiveShift = useMemo(
    () =>
      categoryAddModal
        ? {
          mealTypeId: categoryAddModal.mealTypeId,
          mealTypeName: categoryAddModal.mealTypeName,
          plannedPax: categoryAddModal.pax,
          expectedPax: categoryAddModal.pax,
        }
        : null,
    [categoryAddModal]
  );

  const categoryModalExcludedIds = useMemo(() => {
    if (!categoryAddModal) return EMPTY_ARRAY;
    return recipes
      .filter((r) =>
        categoryAddModal.shiftOpt
          ? isRecipeInMealStructure(r, categoryAddModal.shiftOpt.value)
          : Number(r.mealTypeId) === Number(categoryAddModal.mealTypeId)
      )
      .map((r) => r.kitchenMenuItemId)
      .filter(Boolean);
  }, [categoryAddModal, recipes]);

  // Callback to update raw materials for a specific recipe
  const handleUpdateRecipeRawMaterials = (recipeId, updatedRawMaterials) => {
    setRecipes((prev) =>
      prev.map((r) => {
        const match =
          r.id === recipeId ||
          r.kitchenMenuItemId === recipeId ||
          String(r.id) === String(recipeId) ||
          String(r.kitchenMenuItemId) === String(recipeId);
        if (!match) return r;
        return {
          ...r,
          // Keep brand choices for unchanged raw materials; a changed raw material resets its brand.
          rawMaterials: Array.isArray(updatedRawMaterials)
            ? updatedRawMaterials.map((rm, idx) =>
              carryBrandFields(rm, findPrevBrandRow(r.rawMaterials, rm, idx))
            )
            : updatedRawMaterials,
        };
      })
    );
    setSelectedSnapshotRecipe((prev) => {
      if (!prev) return prev;
      const match =
        prev.id === recipeId ||
        prev.kitchenMenuItemId === recipeId ||
        String(prev.id) === String(recipeId) ||
        String(prev.kitchenMenuItemId) === String(recipeId);
      if (!match) return prev;
      return {
        ...prev,
        rawMaterials: updatedRawMaterials,
      };
    });
  };

  // Applies a brand patch (fn of the current row) to a recipe raw material
  // (captainIdx === null) or to a captain recipe's raw material.
  const updateRecipeRawMaterialBrand = (recipeId, captainIdx, rmIdx, patchFn) => {
    const patchList = (list) =>
      (list || []).map((rm, i) => (i === rmIdx ? { ...rm, ...patchFn(rm) } : rm));
    setRecipes((prev) =>
      prev.map((r) => {
        if (r.id !== recipeId) return r;
        if (captainIdx === null) return { ...r, rawMaterials: patchList(r.rawMaterials) };
        return {
          ...r,
          captainRecipes: (r.captainRecipes || []).map((cr, ci) =>
            ci === captainIdx ? { ...cr, rawMaterials: patchList(cr.rawMaterials) } : cr
          ),
        };
      })
    );
  };

  // Brand selector (or brand split editor) for one raw-material row.
  const renderBrandControl = (row, applyPatch, unitSymbol = '') => {
    const splitMode = isRowBrandSplit(row);
    const rmId = Number(row?.rawMaterialId || 0);
    return (
      <div className="space-y-1 min-w-45">
        {splitMode ? (
          <BrandSplitEditor
            rawMaterialId={rmId}
            outletId={organizationId}
            subOutletId={subOutletId}
            brandMappings={row?.brandMappings}
            splits={getRowBrandSplits(row)}
            onChange={(splits) => applyPatch(brandSplitsChangePatch(splits))}
            totalQty={getRowBrandTotalQty(row)}
            qtyKey={BRAND_SPLIT_QTY_KEY}
            unitSymbol={unitSymbol}
          />
        ) : (
          <BrandDropdown
            rawMaterialId={rmId}
            outletId={organizationId}
            subOutletId={subOutletId}
            brandMappings={row?.brandMappings}
            value={getRowBrandValue(row)}
            savedBrandName={readBrandName(row)}
            onChange={(brandId, brand) => applyPatch(brandSelectPatch(brandId, brand))}
          />
        )}
        {rmId > 0 && (
          <button
            type="button"
            onClick={() => applyPatch(brandSplitTogglePatch)}
            className="text-[10px] font-semibold text-[#084E92] hover:underline bg-transparent border-0 p-0 cursor-pointer"
          >
            {splitMode ? 'Use single brand' : 'Split by brand'}
          </button>
        )}
      </div>
    );
  };

  const activeSnapshotRecipe = useMemo(() => {
    if (!selectedSnapshotRecipe) return null;
    const found = recipes.find(
      (r) =>
        r.id === selectedSnapshotRecipe.id ||
        r.kitchenMenuItemId === selectedSnapshotRecipe.kitchenMenuItemId ||
        String(r.id) === String(selectedSnapshotRecipe.id) ||
        String(r.kitchenMenuItemId) === String(selectedSnapshotRecipe.kitchenMenuItemId)
    );
    return found || selectedSnapshotRecipe;
  }, [recipes, selectedSnapshotRecipe]);

  // Category Types & Material Items
  const [categoryTypes, setCategoryTypes] = useState([
    { id: 1, name: 'Raw Material' },
    { id: 2, name: 'Consumables' },
    { id: 3, name: 'Capital Goods' },
  ]);
  const [categoryTypesLoaded, setCategoryTypesLoaded] = useState(false);
  const [categoriesList, setCategoriesList] = useState([]);
  const [categoriesByType, setCategoriesByType] = useState({});
  const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
  const [backendCategoryItems, setBackendCategoryItems] = useState([]);
  const [loadingCategoryRM, setLoadingCategoryRM] = useState(false);
  const [materialPage, setMaterialPage] = useState(1);
  const [hasMoreMaterials, setHasMoreMaterials] = useState(false);
  const [loadingMoreMaterials, setLoadingMoreMaterials] = useState(false);
  const [materialSearch, setMaterialSearch] = useState('');
  const materialSearchRef = useRef('');
  const materialSearchTimerRef = useRef(null);
  const materialFetchKeyRef = useRef('');
  const loadingMoreMaterialsRef = useRef(false);
  const [allRawMaterials, setAllRawMaterials] = useState([]);
  const [materialsByType, setMaterialsByType] = useState({});
  const [loadingMaterials, setLoadingMaterials] = useState(false);

  // Unit master list for UOM resolution
  const [allUnits, setAllUnits] = useState([]);
  const allUnitsRef = useRef([]);
  allUnitsRef.current = allUnits;

  useEffect(() => {
    let isMounted = true;
    const fetchUnits = async () => {
      try {
        const res = await getAllRawMaterialUnits();
        const data = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(data) ? data : data?.['Unit Details'] || data?.items || [];
        if (isMounted && list.length > 0) {
          setAllUnits(list);
        }
      } catch (e) {
        console.warn('getAllRawMaterialUnits note:', e);
      }
    };
    fetchUnits();
    return () => {
      isMounted = false;
    };
  }, []);

  const getUnitIdByNameOrSymbol = useCallback((nameOrSymbol) => {
    if (!nameOrSymbol) return 0;
    const target = String(nameOrSymbol).trim().toLowerCase();
    const shortTarget = getShortUnit(target).toLowerCase();
    const found = (allUnitsRef.current || []).find((u) => {
      const n = String(u.nameEnglish || u.name || u.unitName || '').trim().toLowerCase();
      const s = String(u.symbolEnglish || u.symbol || u.uomSymbol || u.unitSymbol || '').trim().toLowerCase();
      return (
        n === target ||
        s === target ||
        getShortUnit(n).toLowerCase() === shortTarget ||
        getShortUnit(s).toLowerCase() === shortTarget
      );
    });
    return Number(found?.id || found?.unitId || found?.uomId || 0);
  }, []);

  const getUnitNameById = useCallback((id) => {
    const numId = Number(id);
    if (!numId) return '';
    const found = (allUnitsRef.current || []).find(
      (u) => Number(u?.id ?? u?.unitId ?? u?.uomId ?? 0) === numId
    );
    return (
      found?.symbolEnglish ||
      found?.uomSymbol ||
      found?.unitSymbol ||
      found?.nameEnglish ||
      found?.name ||
      found?.unitName ||
      ''
    );
  }, []);

  // True while raw materials load on demand after the light plan load; save waits for it.
  const [planMaterialsLoading, setPlanMaterialsLoading] = useState(false);

  // If editing an existing plan, fetch latest plan from backend to ensure all IDs (items, allocations, additionalMaterials, uomId) are populated.
  // Step A: light load without raw materials. Step B: raw materials + captain recipes for the whole plan
  // from /production-plan/raw-materials, merged into the recipes.
  useEffect(() => {
    let isMounted = true;
    if (activePlanId > 0) {
      const fetchPlanRawMaterials = async () => {
        setPlanMaterialsLoading(true);
        try {
          const rmRes = await getProductionPlanRawMaterials({ productionPlanId: activePlanId });
          const list = rmRes?.data?.data ?? rmRes?.data;
          if (isMounted && Array.isArray(list)) {
            setRecipes((prev) => mergePlanRawMaterials(prev, list));
          }
        } catch (e) {
          console.warn('production-plan/raw-materials note in RecipeAllocation:', e);
          if (isMounted) notify.error(e, 'Failed to load raw materials for this plan');
        } finally {
          if (isMounted) setPlanMaterialsLoading(false);
        }
      };
      const fetchPlan = async () => {
        try {
          const res = await getProductionPlanById(activePlanId, { includeMaterials: false });
          const data = res?.data?.data ?? res?.data;
          if (isMounted && data) {
            if (Array.isArray(data.removedItems)) {
              setRemovedRecipes(data.removedItems);
            }
            if (Array.isArray(data.items) && data.items.length > 0) {
              const fetchedSlotRecipes = collectSlotRecipes(data, prefillData, state.selectedPlan, state.dayPlan);
              setRecipes((prev) => {
                return data.items.map((it, idx) => {
                  const existing = prev.find(
                    (p) =>
                      (p.kitchenMenuItemId && p.kitchenMenuItemId === it.kitchenMenuItemId) ||
                      (p.menuPlanDayItemId && p.menuPlanDayItemId === it.menuPlanDayItemId) ||
                      String(p.id) === String(it.id)
                  ) || prev[idx];

                  const itemId = Number(it.id || it.productionPlanItemId || existing?.rawId || 0);
                  const matchedSlotRecipe = findMatchingSlotRecipe(it, fetchedSlotRecipes);
                  const resolvedCostPerPortion = Number(
                    existing?.costPerPortion ??
                    it.costPerPortion ??
                    matchedSlotRecipe?.costPerPortion ??
                    0
                  );

                  return {
                    ...(existing || {}),
                    id: itemId > 0 ? itemId : (existing?.id || `item-${idx + 1}`),
                    rawId: itemId,
                    productionPlanItemId: itemId,
                    kitchenMenuItemId: it.kitchenMenuItemId || existing?.kitchenMenuItemId,
                    recipeHeaderId: Number(it.recipeHeaderId || existing?.recipeHeaderId || matchedSlotRecipe?.recipeHeaderId || 0) || null,
                    menuPlanDayItemId: it.menuPlanDayItemId ?? existing?.menuPlanDayItemId ?? 0,
                    isAddedFromProduction:
                      it.isAddedFromProduction !== undefined
                        ? Boolean(it.isAddedFromProduction) ||
                        String(it.changeType || '').toUpperCase().includes('ADDED')
                        : Boolean(existing?.isAddedFromProduction) ||
                        String(existing?.changeType || '').toUpperCase().includes('ADDED'),
                    changeType: it.changeType || existing?.changeType || '',
                    recipeName: it.recipeName || existing?.recipeName,
                    recipeCategoryName: it.recipeCategoryName || existing?.recipeCategoryName,
                    mealTypeId: it.mealTypeId || existing?.mealTypeId,
                    mealTypeName: it.mealTypeName || existing?.mealTypeName,
                    mealStructureId: it.mealStructureId || existing?.mealStructureId,
                    mealStructureName: it.mealStructureName || existing?.mealStructureName,
                    mealSlotId: Number(it.mealSlotId || existing?.mealSlotId || 0),
                    mealStructureDetailId: Number(it.mealStructureDetailId || existing?.mealStructureDetailId || 0),
                    actualPax: Number(existing?.actualPax ?? it.plannedPax ?? it.menuPlanPax ?? 300),
                    plannedPax: Number(existing?.plannedPax ?? it.plannedPax ?? it.menuPlanPax ?? 300),
                    totalPlannedQty: Number(existing?.totalPlannedQty ?? it.totalQty ?? it.expectedQty ?? 30.0),
                    plannedQty: Number(existing?.plannedQty ?? it.plannedQty ?? it.totalQty ?? 30.0),
                    expectedQty: Number(existing?.expectedQty ?? it.expectedQty ?? it.totalQty ?? 30.0),
                    unitName: getShortUnit(it.unitName || it.portionUnitName || existing?.unitName || 'kg'),
                    portionSize: Number(existing?.portionSize ?? it.portionSize ?? 0),
                    portionUnitId: Number(it.portionUnitId || existing?.portionUnitId || 0),
                    unitId: Number(it.unitId || existing?.unitId || 0),
                    portionUnitName: getShortUnit(it.portionUnitName || existing?.portionUnitName || 'kg'),
                    costPerPortion: resolvedCostPerPortion,
                    rateSource: existing?.rateSource || it.rateSource || matchedSlotRecipe?.rateSource || 'LAST_PURCHASE',
                    status: existing?.status || it.status || 'PLANNED',
                    remarks: existing?.remarks ?? it.remarks ?? '',
                    rawMaterials: Array.isArray(existing?.rawMaterials) && existing.rawMaterials.length > 0
                      ? existing.rawMaterials
                      : (Array.isArray(it.rawMaterials) ? it.rawMaterials : []),
                    captainRecipes: Array.isArray(it.captainRecipes) && it.captainRecipes.length > 0
                      ? it.captainRecipes
                      : (existing?.captainRecipes || []),
                    allocations: (() => {
                      const resolvedPax = Number(existing?.actualPax ?? it.plannedPax ?? it.menuPlanPax ?? 300);
                      const step1Dests = Array.isArray(state.destinations) ? state.destinations : null;
                      if (Array.isArray(it.allocations) && it.allocations.length > 0) {
                        let mappedAllocs = it.allocations.map((a, aIdx) => {
                          const existAlloc =
                            (existing?.allocations || []).find(
                              (ea) =>
                                (a.id && Number(ea.rawId || ea.id) === Number(a.id)) ||
                                destMatchesAlloc(ea, a, organizationId)
                            ) || existing?.allocations?.[aIdx];
                          const allocId = Number(a.id || a.productionPlanItemAllocationId || existAlloc?.rawId || 0);
                          return {
                            ...(existAlloc || {}),
                            id: allocId > 0 ? allocId : (existAlloc?.id || `alloc-${idx}-${aIdx}`),
                            rawId: allocId,
                            destinationOrganizationId: a.destinationOrganizationId || existAlloc?.destinationOrganizationId || organizationId,
                            destinationOrganizationName: a.destinationOrganizationName || existAlloc?.destinationOrganizationName || organizationName,
                            destinationSubOutletId: a.destinationSubOutletId ?? existAlloc?.destinationSubOutletId ?? null,
                            destinationSubOutletName: a.destinationSubOutletName ?? existAlloc?.destinationSubOutletName ?? null,
                            destinationLocationId: a.destinationLocationId ?? existAlloc?.destinationLocationId ?? null,
                            destinationLocationName:
                              a.destinationLocationName ?? existAlloc?.destinationLocationName ?? '-',
                            allocatedPax: Number(existAlloc?.allocatedPax ?? a.allocatedPax ?? 0),
                            allocatedQty: Number(existAlloc?.allocatedQty ?? a.allocatedQty ?? 0),
                            portionSize: Number(existAlloc?.portionSize ?? a.portionSize ?? it.portionSize ?? 0),
                            portionUnitId: Number(a.portionUnitId || existAlloc?.portionUnitId || 0),
                            unitId: Number(a.unitId || existAlloc?.unitId || 0),
                            portionUnitName: getShortUnit(a.portionUnitName || existAlloc?.portionUnitName || it.unitName || 'kg'),
                            requiresTransfer: existAlloc?.requiresTransfer ?? a.requiresTransfer ?? true,
                            isSelfProduced: existAlloc?.isSelfProduced ?? a.isSelfProduced ?? true,
                            remarks: existAlloc?.remarks ?? a.remarks ?? '',
                            ...(a.isDefault || existAlloc?.isDefault ? { isDefault: true } : {}),
                          };
                        });

                        if (step1Dests && step1Dests.length > 0) {
                          mappedAllocs = mappedAllocs.filter((a) =>
                            step1Dests.some((d) => destMatchesAlloc(d, a, organizationId))
                          );
                          step1Dests.forEach((d, dIdx) => {
                            if (d.isAddedInStep1 && !mappedAllocs.some((a) => destMatchesAlloc(d, a, organizationId))) {
                              mappedAllocs.push(
                                buildRecipeAllocFromDest(d, it, idx, dIdx, organizationId, organizationName)
                              );
                            }
                          });
                        }
                        return syncDefaultAllocationPax(mappedAllocs, resolvedPax, organizationId, subOutletId);
                      }
                      if (step1Dests && step1Dests.length > 0) {
                        const builtAllocs = step1Dests.map((d, dIdx) =>
                          buildRecipeAllocFromDest(d, it, idx, dIdx, organizationId, organizationName)
                        );
                        return syncDefaultAllocationPax(builtAllocs, resolvedPax, organizationId, subOutletId);
                      }
                      return syncDefaultAllocationPax(
                        existing?.allocations || [],
                        resolvedPax,
                        organizationId,
                        subOutletId
                      );
                    })(),
                  };
                });
              });
            }
            if (Array.isArray(data.additionalMaterials) && data.additionalMaterials.length > 0) {
              const step1Dests = Array.isArray(state.destinations) ? state.destinations : null;
              const fetchedDests =
                step1Dests && step1Dests.length > 0
                  ? step1Dests
                  : extractUniqueDestinationsFromItems(data.items || [], organizationId, organizationName);
              setAdditionalMaterials((prev) => {
                if (prev.length === 0) {
                  return data.additionalMaterials.map((am, idx) =>
                    normalizeAdditionalMaterial(
                      am,
                      idx,
                      fetchedDests,
                      organizationId,
                      organizationName,
                      subOutletId,
                      subOutletName,
                      step1Dests
                    )
                  );
                }
                return prev.map((m, idx) => {
                  const saved = data.additionalMaterials.find(
                    (sm) =>
                      sm.rawMaterialId === m.rawMaterialId &&
                      (!m.mealTypeId || !sm.mealTypeId || Number(sm.mealTypeId) === Number(m.mealTypeId))
                  ) || data.additionalMaterials[idx];
                  const savedId = Number(saved?.id || saved?.productionPlanAdditionalMaterialId || m.rawId || 0);
                  const savedUomId = Number(m.uomId || saved?.uomId || saved?.unitId || 0);
                  const name = m.materialName || m.rawMaterialName || saved?.rawMaterialName || saved?.materialName || saved?.itemName || saved?.name || '';
                  const unit = m.unitName || m.uomSymbol || m.uomName || saved?.unitName || saved?.uomSymbol || saved?.uomName || '';
                  const normalizedSaved = saved
                    ? normalizeAdditionalMaterial(
                      saved,
                      idx,
                      fetchedDests,
                      organizationId,
                      organizationName,
                      subOutletId,
                      subOutletName,
                      step1Dests
                    )
                    : null;
                  const resolvedAllocs =
                    Array.isArray(m.allocations) && m.allocations.length > 0
                      ? m.allocations
                      : normalizedSaved?.allocations || [];
                  return {
                    ...m,
                    id: savedId > 0 ? savedId : m.id,
                    rawId: savedId > 0 ? savedId : 0,
                    materialName: name,
                    rawMaterialName: m.rawMaterialName || name,
                    unitName: unit,
                    uomId: savedUomId,
                    unitId: savedUomId,
                    mealTypeId: Number(m.mealTypeId || saved?.mealTypeId || 0),
                    allocations: resolvedAllocs,
                    // Saved brand (get/{id}) when the row carries none yet
                    ...(saved &&
                      m.brandId === undefined &&
                      !Array.isArray(m.brandSplits) &&
                      Number(saved.rawMaterialId || 0) === Number(m.rawMaterialId || 0)
                      ? {
                        ...(saved.brandId !== undefined ? { brandId: saved.brandId } : {}),
                        ...(saved.brandName ? { brandName: saved.brandName } : {}),
                        ...(Array.isArray(saved.brandSplits) ? { brandSplits: saved.brandSplits } : {}),
                      }
                      : {}),
                  };
                });
              });
            }
          }
        } catch (e) {
          console.warn('getProductionPlanById note in RecipeAllocation:', e);
        }
        await fetchPlanRawMaterials();
      };
      fetchPlan();
    }
    return () => {
      isMounted = false;
    };
  }, [activePlanId]);

  // Active Destination list for the Production Plan (Step 1 destinations -> recipes fallback -> creation unit)
  const planDestinations = useMemo(() => {
    if (Array.isArray(state.destinations) && state.destinations.length > 0) {
      return state.destinations;
    }
    const fromRecipes = extractUniqueDestinationsFromItems(recipes, organizationId, organizationName);
    if (fromRecipes.length > 0) {
      return fromRecipes;
    }
    return [
      {
        destinationOrganizationId: organizationId,
        destinationOrganizationName: organizationName,
        destinationSubOutletId: subOutletId > 0 ? subOutletId : null,
        destinationSubOutletName: subOutletId > 0 ? subOutletName || null : null,
        destinationLocationId: null,
        destinationLocationName: subOutletName || '-',
        transferRequired: false,
        notes: '',
      },
    ];
  }, [state.destinations, recipes, organizationId, organizationName, subOutletId, subOutletName]);

  // Single Unified Additional Materials Section (Buffer RM, Consumables, Capital Goods)
  const [additionalMaterials, setAdditionalMaterials] = useState(() => {
    const rawMats =
      Array.isArray(state.additionalMaterials) && state.additionalMaterials.length > 0
        ? state.additionalMaterials
        : Array.isArray(prefillData.additionalMaterials)
          ? prefillData.additionalMaterials
          : [];
    const step1Dests = Array.isArray(state.destinations) ? state.destinations : null;
    const initDests =
      step1Dests && step1Dests.length > 0
        ? step1Dests
        : extractUniqueDestinationsFromItems(
          state.items || prefillData.items || [],
          organizationId,
          organizationName
        );
    return rawMats.map((m, idx) =>
      normalizeAdditionalMaterial(
        m,
        idx,
        initDests,
        organizationId,
        organizationName,
        subOutletId,
        subOutletName,
        step1Dests
      )
    );
  });
  const [selectedAdditionalShift, setSelectedAdditionalShift] = useState('');
  const [pendingGlobalShift, setPendingGlobalShift] = useState(null);
  const [newMatShift, setNewMatShift] = useState('');
  const [expandedAdditionalMatKey, setExpandedAdditionalMatKey] = useState(null);
  const [newMatId, setNewMatId] = useState(0);
  const [newMatCatId, setNewMatCatId] = useState(0);
  const [newMatRate, setNewMatRate] = useState(0);
  const [newMatUnitId, setNewMatUnitId] = useState(0);
  const [newMatName, setNewMatName] = useState('');
  const [newMatType, setNewMatType] = useState('Consumables');
  const [newMatQty, setNewMatQty] = useState('');
  const [newMatUom, setNewMatUom] = useState('Pcs');
  const [showAddMaterial, setShowAddMaterial] = useState(false);

  const isAdditionalMatInShift = useCallback(
    (mat, shiftVal) => {
      if (!shiftVal) return true;
      if (mat.shiftValue && mat.shiftValue === shiftVal) return true;
      const opt = mealStructureOptions.find((o) => o.value === shiftVal);
      if (
        mat.mealStructureId &&
        opt?.mealStructureId &&
        Number(mat.mealStructureId) === Number(opt.mealStructureId)
      ) {
        return true;
      }
      if (
        mat.mealTypeId &&
        opt?.mealTypeId &&
        Number(mat.mealTypeId) === Number(opt.mealTypeId)
      ) {
        return true;
      }
      if (String(mat.mealStructureId || mat.mealTypeId || '') === String(shiftVal)) {
        return true;
      }
      // Legacy fallback: items without mealTypeId/mealStructureId belong to the first shift
      if (!mat.mealTypeId && !mat.mealStructureId && mealStructureOptions[0]?.value === shiftVal) {
        return true;
      }
      return false;
    },
    [mealStructureOptions]
  );

  // Sync Additional Raw Material shift selection (no "All Shifts"; reflects common shift across all items)
  useEffect(() => {
    if (mealStructureOptions.length === 0) return;
    const hasNewShift = mealStructureOptions.some((o) => o.value === newMatShift);
    if (!newMatShift || !hasNewShift) {
      setNewMatShift(mealStructureOptions[0].value);
    }

    if (additionalMaterials.length === 0) {
      const hasSelected = mealStructureOptions.some((o) => o.value === selectedAdditionalShift);
      if (!selectedAdditionalShift || !hasSelected) {
        setSelectedAdditionalShift(mealStructureOptions[0].value);
      }
      return;
    }

    const itemShifts = new Set(
      additionalMaterials.map(
        (m) =>
          (m.shiftValue && mealStructureOptions.some((o) => o.value === m.shiftValue)
            ? m.shiftValue
            : mealStructureOptions.find((o) => isAdditionalMatInShift(m, o.value))?.value) || ''
      )
    );
    if (itemShifts.size === 1) {
      const singleShift = Array.from(itemShifts)[0];
      if (singleShift && selectedAdditionalShift !== singleShift) {
        setSelectedAdditionalShift(singleShift);
      }
    } else if (selectedAdditionalShift !== '') {
      setSelectedAdditionalShift('');
    }
  }, [
    mealStructureOptions,
    additionalMaterials,
    selectedAdditionalShift,
    newMatShift,
    isAdditionalMatInShift,
  ]);

  const [saving, setSaving] = useState(false);

  // Helper to extract raw material list from any API structure
  const extractRawMaterials = (res) => {
    if (!res) return [];
    const payload = res?.data?.data ?? res?.data ?? res;
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.["Raw Material Details"])) return payload["Raw Material Details"];
    if (Array.isArray(payload?.["rawMaterialDetails"])) return payload["rawMaterialDetails"];
    if (Array.isArray(payload?.["Raw Material Category Type Details"])) return payload["Raw Material Category Type Details"];
    if (Array.isArray(payload?.rawMaterials)) return payload.rawMaterials;
    if (Array.isArray(payload?.items)) return payload.items;
    if (Array.isArray(payload?.content)) return payload.content;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(res?.data?.["Raw Material Details"])) return res.data["Raw Material Details"];
    return [];
  };

  // Format raw material item consistently for dropdown options and payload resolution
  const formatRawMaterialItem = useCallback((item, fallbackCatName = '', fallbackTypeName = '', fallbackTypeId = 0) => {
    const id = item.id || item.rawMaterialId;
    const name = item.nameEnglish || item.rawMaterialName || item.name || item.materialName || 'Item';
    const catId = item.rawMaterialCat?.id || item.rawMaterialCatId || item.category?.id || item.catId || 0;
    const catName =
      item.rawMaterialCat?.nameEnglish ||
      item.rawMaterialCat?.name ||
      item.rawMaterialCategoryName ||
      item.categoryName ||
      item.category?.nameEnglish ||
      item.category?.name ||
      item.catName ||
      fallbackCatName ||
      '';
    const typeId =
      item.rawMaterialCatType?.id ||
      item.rawMaterialCatTypeId ||
      item.categoryTypeId ||
      item.typeId ||
      fallbackTypeId ||
      0;
    const typeName =
      item.rawMaterialCatType?.nameEnglish ||
      item.rawMaterialCatType?.name ||
      item.typeName ||
      fallbackTypeName ||
      '';
    const scalarUnitId =
      typeof item.unit === 'number' || (typeof item.unit === 'string' && /^\d+$/.test(item.unit.trim()))
        ? Number(item.unit)
        : 0;
    const uomId = Number(
      item.unit?.id ||
      item.unitId ||
      item.uomId ||
      item.displayUomId ||
      item.canonicalUomId ||
      scalarUnitId ||
      0
    );
    const explicitUomName =
      item.unit?.symbolEnglish ||
      item.unit?.nameEnglish ||
      item.unit?.name ||
      item.unitSymbol ||
      item.uomSymbol ||
      item.uomName ||
      item.unitName ||
      item.baseUom ||
      '';
    const uomName = explicitUomName || (uomId > 0 ? getUnitNameById(uomId) : '') || 'kg';
    const rate = item.supplierRate ?? item.rate ?? item.lastPurchaseRate ?? 0;

    return {
      id,
      rawMaterialId: id,
      name,
      rawMaterialName: name,
      categoryName: catName,
      catId,
      rawMaterialCatId: catId,
      typeName,
      typeId,
      rawMaterialCatTypeId: typeId,
      uomId,
      unitId: uomId,
      explicitUomName,
      uomName,
      unitName: uomName,
      rate,
    };
  }, [getUnitNameById]);

  const mapCategoryRecord = useCallback(
    (c) => ({
      id: c.id || c.rawMaterialCatId,
      name: c.nameEnglish || c.categoryName || c.name || 'Category',
      typeId:
        c.rawMaterialCatType?.id ??
        c.categoryType?.id ??
        c.categoryTypeId ??
        c.rawMaterialCatTypeId ??
        c.catTypeId ??
        0,
      typeName:
        c.rawMaterialCatType?.nameEnglish ||
        c.rawMaterialCatType?.name ||
        c.categoryType?.nameEnglish ||
        c.categoryTypeName ||
        c.typeName ||
        '',
    }),
    []
  );

  // Fetch Category Types & Categories on Mount (never call unpaginated getAllRawMaterial / getAllRawMaterialItems on mount)
  useEffect(() => {
    let isMounted = true;
    const fetchCategoryTypesAndCategories = async () => {
      try {
        setLoadingMaterials(true);
        try {
          const typesRes = await getAllRawMaterialCategoryType();
          const typesList =
            typesRes?.data?.data?.["Raw Material Category Type Details"] ||
            typesRes?.data?.["Raw Material Category Type Details"] ||
            typesRes?.data?.data ||
            typesRes?.data ||
            [];
          if (isMounted && Array.isArray(typesList) && typesList.length > 0) {
            const fetchedTypes = typesList.map((t) => ({
              id: t.id || t.rawMaterialCatTypeId || t.catTypeId,
              name: t.nameEnglish || t.name || t.categoryTypeName || t.typeName || t.categoryType || 'Type',
              nameEnglish: t.nameEnglish || t.name || 'Type',
            }));
            setCategoryTypes(fetchedTypes);
          }
        } catch (e) {
          console.warn('getAllRawMaterialCategoryType note:', e);
        } finally {
          if (isMounted) setCategoryTypesLoaded(true);
        }

        try {
          const catRes = await getAllRawMaterialCategory(0);
          const catData = catRes?.data?.data ?? catRes?.data ?? [];
          const catArr = Array.isArray(catData)
            ? catData
            : catData?.["Raw Material Category Details"] || catData?.categories || catData?.items || [];
          if (isMounted && Array.isArray(catArr) && catArr.length > 0) {
            setCategoriesList(
              catArr.filter((c) => c.isActive !== false).map(mapCategoryRecord)
            );
          }
        } catch (eCat) {
          console.warn('getAllRawMaterialCategory note:', eCat);
        }
      } catch (err) {
        console.error('Failed to load raw material categories:', err);
      } finally {
        if (isMounted) setLoadingMaterials(false);
      }
    };

    fetchCategoryTypesAndCategories();
    return () => {
      isMounted = false;
    };
  }, [mapCategoryRecord]);

  // Fetch type-scoped categories whenever the active Material Type changes
  useEffect(() => {
    if (!categoryTypesLoaded) return;
    const normNewType = String(newMatType || '').trim().toLowerCase();
    const matchedType = categoryTypes.find(
      (t) => (t.name || t.nameEnglish || '').trim().toLowerCase() === normNewType
    );
    const typeId = Number(matchedType?.id || 0);
    if (!typeId || categoriesByType[typeId]) return;

    let isMounted = true;
    const fetchCatsForType = async () => {
      try {
        const res = await getAllRawMaterialCategory(typeId);
        if (!isMounted) return;
        const catData = res?.data?.data ?? res?.data ?? [];
        const catArr = Array.isArray(catData)
          ? catData
          : catData?.["Raw Material Category Details"] || catData?.categories || catData?.items || [];
        const mapped = (Array.isArray(catArr) ? catArr : [])
          .filter((c) => c.isActive !== false)
          .map(mapCategoryRecord);
        setCategoriesByType((prev) => ({
          ...prev,
          [typeId]: mapped,
        }));
      } catch (err) {
        console.warn(`Failed to fetch categories for typeId ${typeId}:`, err);
      }
    };

    fetchCatsForType();
    return () => {
      isMounted = false;
    };
  }, [categoryTypesLoaded, categoryTypes, newMatType, categoriesByType, mapCategoryRecord]);

  // Reset category & item selection when changing material type
  const handleMaterialTypeChange = async (typeName) => {
    setNewMatType(typeName);
    setSelectedCategoryIds([]);
    setBackendCategoryItems([]);
    setMaterialPage(1);
    setHasMoreMaterials(false);
    setMaterialSearch('');
    materialSearchRef.current = '';
    setNewMatName('');
    setNewMatId(0);
    setNewMatUnitId(0);

    const isRawType = String(typeName || '').toLowerCase().includes('raw');
    const matchedType = categoryTypes.find(
      (t) => (t.name || t.nameEnglish || '').toLowerCase() === String(typeName || '').toLowerCase()
    );
    const typeId = matchedType?.id;
    if (!isRawType && typeId && !materialsByType[typeName] && !materialsByType[typeId]) {
      try {
        const res = await getRawMaterialByType(typeId);
        const items = extractRawMaterials(res);
        if (Array.isArray(items) && items.length > 0) {
          const formatted = items.map((it) => formatRawMaterialItem(it, typeName, typeName, typeId));
          setMaterialsByType((prev) => ({
            ...prev,
            [typeName]: formatted,
            [typeId]: formatted,
          }));
        }
      } catch (err) {
        console.warn(`Failed to fetch items for ${typeName}:`, err);
      }
    }
  };

  // Category options filtered strictly by active Material Type
  const distinctCategories = useMemo(() => {
    const normNewType = String(newMatType || '').trim().toLowerCase();
    const matchedType = categoryTypes.find(
      (t) => (t.name || t.nameEnglish || '').trim().toLowerCase() === normNewType
    );
    const typeId = Number(matchedType?.id || 0);

    let sourceCats = [];
    if (categoryTypesLoaded && typeId && Array.isArray(categoriesByType[typeId])) {
      sourceCats = categoriesByType[typeId];
    } else if (categoriesList.some((c) => Number(c.typeId) > 0 || Boolean(c.typeName))) {
      sourceCats = categoriesList.filter((c) => {
        if (typeId > 0 && Number(c.typeId) > 0) {
          return Number(c.typeId) === typeId;
        }
        if (c.typeName) {
          return c.typeName.trim().toLowerCase() === normNewType;
        }
        return false;
      });
    } else if (!categoryTypesLoaded) {
      sourceCats = [];
    } else {
      sourceCats = categoriesList;
    }

    const map = new Map();
    sourceCats.forEach((c) => {
      if (c.name && !map.has(String(c.id || c.name))) {
        map.set(String(c.id || c.name), { id: c.id, name: c.name });
      }
    });
    return Array.from(map.values());
  }, [categoriesList, categoriesByType, categoryTypes, categoryTypesLoaded, newMatType]);

  const isAllCategoriesSelected = useMemo(
    () =>
      distinctCategories.length > 0 &&
      distinctCategories.every((c) => selectedCategoryIds.includes(String(c.id || c.name))),
    [distinctCategories, selectedCategoryIds]
  );

  // Merge loaded items into allRawMaterials lookup cache without duplicating entries
  const cacheRawMaterials = useCallback((formattedList) => {
    if (!Array.isArray(formattedList) || formattedList.length === 0) return;
    setAllRawMaterials((prev) => mergePaginatedItems(prev, formattedList, 2, (it) => String(it?.rawMaterialId || it?.id)));
  }, []);

  // Load items when categories change:
  // - All Categories selected -> paginated getAllRawMaterialItems (for Raw Material) or getRawMaterialByCategory for active type categories
  // - Specific category/categories selected -> getRawMaterialByCategory with cat_id_list
  useEffect(() => {
    let isMounted = true;

    if (selectedCategoryIds.length === 0) {
      materialFetchKeyRef.current = '';
      loadingMoreMaterialsRef.current = false;
      setBackendCategoryItems([]);
      setMaterialPage(1);
      setHasMoreMaterials(false);
      setLoadingCategoryRM(false);
      setLoadingMoreMaterials(false);
      return;
    }

    const searchTerm = materialSearch.trim();
    const isRawType = String(newMatType || '').toLowerCase().includes('raw');
    const catKey =
      isAllCategoriesSelected && isRawType
        ? `ALL::${searchTerm}`
        : `CAT:${newMatType}:${selectedCategoryIds.join(',')}`;
    materialFetchKeyRef.current = catKey;
    loadingMoreMaterialsRef.current = false;
    setMaterialPage(1);
    setHasMoreMaterials(false);
    setLoadingMoreMaterials(false);

    const loadItems = async () => {
      setLoadingCategoryRM(true);
      try {
        if (isAllCategoriesSelected && isRawType) {
          const res = await getAllRawMaterialItems(
            0,
            0,
            true,
            searchTerm,
            1,
            RAW_MATERIAL_PAGE_SIZE,
            organizationId,
            subOutletId
          );
          if (!isMounted || materialFetchKeyRef.current !== catKey) return;

          const { items: rawPage, hasMore } = extractRawMaterialPage(res, 1, RAW_MATERIAL_PAGE_SIZE);
          const formatted = rawPage.map((item) => formatRawMaterialItem(item));
          cacheRawMaterials(formatted);
          setBackendCategoryItems(mergePaginatedItems([], formatted, 1));
          setMaterialPage(1);
          setHasMoreMaterials(hasMore);
        } else {
          const catIds = selectedCategoryIds
            .map((val) => {
              const matchedCat = distinctCategories.find(
                (c) => String(c.id || c.name) === String(val)
              );
              return matchedCat?.id || val;
            })
            .filter(Boolean);

          if (catIds.length === 0) {
            setBackendCategoryItems([]);
            return;
          }

          const res = await getRawMaterialByCategory({
            cat_id_list: catIds,
            page: 0,
            size: 200,
          });
          if (!isMounted || materialFetchKeyRef.current !== catKey) return;

          const list = extractRawMaterials(res);
          const formatted = (Array.isArray(list) ? list : []).map((item) =>
            formatRawMaterialItem(item)
          );
          cacheRawMaterials(formatted);
          setBackendCategoryItems(mergePaginatedItems([], formatted, 1));
          setHasMoreMaterials(false);
        }
      } catch (err) {
        console.warn('Error fetching materials for category filter in RecipeAllocation:', err);
        if (isMounted && materialFetchKeyRef.current === catKey) {
          setBackendCategoryItems([]);
          setHasMoreMaterials(false);
        }
      } finally {
        if (isMounted) setLoadingCategoryRM(false);
      }
    };

    loadItems();
    return () => {
      isMounted = false;
    };
  }, [
    selectedCategoryIds,
    isAllCategoriesSelected,
    materialSearch,
    newMatType,
    distinctCategories,
    organizationId,
    subOutletId,
    formatRawMaterialItem,
    cacheRawMaterials,
  ]);

  useEffect(() => {
    return () => {
      if (materialSearchTimerRef.current) {
        clearTimeout(materialSearchTimerRef.current);
      }
    };
  }, []);

  const handleMaterialSearch = useCallback((term) => {
    const trimmed = (term ?? '').trim();
    if (materialSearchTimerRef.current) {
      clearTimeout(materialSearchTimerRef.current);
    }
    if (trimmed === materialSearchRef.current) return;
    materialSearchTimerRef.current = setTimeout(() => {
      materialSearchRef.current = trimmed;
      setMaterialSearch(trimmed);
    }, RAW_MATERIAL_SEARCH_DEBOUNCE_MS);
  }, []);

  const handleLoadMoreMaterials = useCallback(async () => {
    if (
      !isAllCategoriesSelected ||
      !hasMoreMaterials ||
      loadingMoreMaterialsRef.current ||
      loadingCategoryRM
    ) {
      return;
    }

    const reqKey = materialFetchKeyRef.current;
    const activeSearch = materialSearchRef.current;
    const nextPage = materialPage + 1;
    loadingMoreMaterialsRef.current = true;
    setLoadingMoreMaterials(true);

    try {
      const res = await getAllRawMaterialItems(
        0,
        0,
        true,
        activeSearch,
        nextPage,
        RAW_MATERIAL_PAGE_SIZE,
        organizationId,
        subOutletId
      );
      if (materialFetchKeyRef.current !== reqKey) return;

      const { items: rawPage, hasMore } = extractRawMaterialPage(
        res,
        nextPage,
        RAW_MATERIAL_PAGE_SIZE
      );
      const formatted = rawPage.map((item) => formatRawMaterialItem(item));
      cacheRawMaterials(formatted);
      setBackendCategoryItems((prev) => mergePaginatedItems(prev, formatted, nextPage));
      setMaterialPage(nextPage);
      setHasMoreMaterials(hasMore);
    } catch (err) {
      console.warn('Failed to load more raw materials in RecipeAllocation:', err);
    } finally {
      loadingMoreMaterialsRef.current = false;
      setLoadingMoreMaterials(false);
    }
  }, [
    isAllCategoriesSelected,
    hasMoreMaterials,
    loadingCategoryRM,
    materialPage,
    organizationId,
    subOutletId,
    formatRawMaterialItem,
    cacheRawMaterials,
  ]);

  // Current items for selected categories / material type
  const currentAvailableItems = useMemo(() => {
    if (selectedCategoryIds.length > 0) {
      return backendCategoryItems;
    }
    const isRawType = String(newMatType || '').toLowerCase().includes('raw');
    if (isRawType) {
      return [];
    }
    const matchedType = categoryTypes.find(
      (t) => (t.name || t.nameEnglish || '').toLowerCase() === newMatType.toLowerCase()
    );
    const byName = materialsByType[newMatType];
    const byId = matchedType ? materialsByType[matchedType.id] : null;
    if (Array.isArray(byName) && byName.length > 0) return byName;
    if (Array.isArray(byId) && byId.length > 0) return byId;
    return [];
  }, [selectedCategoryIds, backendCategoryItems, materialsByType, newMatType, categoryTypes]);

  const handleMaterialNameChange = (val) => {
    setNewMatName(val);
    const matched = currentAvailableItems.find(
      (m) =>
        String(m.id) === String(val) ||
        String(m.rawMaterialId) === String(val) ||
        (m.rawMaterialName || m.name || m.materialName)?.toLowerCase() === String(val).toLowerCase()
    );
    if (matched) {
      setNewMatId(matched.id || matched.rawMaterialId || 0);
      setNewMatCatId(matched.rawMaterialCatId || matched.catId || matched.category?.id || 0);
      setNewMatRate(matched.rate || matched.supplierRate || matched.lastPurchaseRate || 0);

      let resolvedUomId = Number(
        matched.uomId ||
        matched.unitId ||
        matched.unit?.id ||
        (typeof matched.unit === 'number' ? matched.unit : 0) ||
        0
      );
      if (!resolvedUomId) {
        const foundFallback =
          allRawMaterials.find(
            (rm) => rm.rawMaterialId === (matched.id || matched.rawMaterialId) || rm.id === (matched.id || matched.rawMaterialId)
          ) ||
          backendCategoryItems.find(
            (rm) => rm.rawMaterialId === (matched.id || matched.rawMaterialId) || rm.id === (matched.id || matched.rawMaterialId)
          );
        if (foundFallback) {
          resolvedUomId = Number(foundFallback.uomId || foundFallback.unitId || 0);
        }
      }
      const resolvedUomLabel =
        matched.explicitUomName ||
        (resolvedUomId > 0 ? getUnitNameById(resolvedUomId) : '') ||
        matched.uomName ||
        matched.unitName ||
        matched.baseUom ||
        '';
      if (!resolvedUomId && resolvedUomLabel) {
        resolvedUomId = getUnitIdByNameOrSymbol(resolvedUomLabel);
      }
      setNewMatUnitId(resolvedUomId);
      if (resolvedUomLabel) {
        setNewMatUom(resolvedUomLabel);
      }
    } else {
      setNewMatId(0);
      setNewMatCatId(0);
      setNewMatRate(0);
      setNewMatUnitId(0);
    }
  };

  const handleAddMaterialItem = () => {
    if (!newMatName.trim() || !newMatQty) {
      notify.warning('Please enter material name and quantity');
      return;
    }

    const qty = Number(newMatQty) || 0;
    const rate = Number(newMatRate) || 0;
    const chosenShiftOpt =
      mealStructureOptions.find(
        (o) => o.value === (newMatShift || selectedAdditionalShift)
      ) ||
      mealStructureOptions[0] ||
      null;

    let finalUomId = Number(newMatUnitId) || 0;
    if (!finalUomId && newMatId) {
      const foundFallback =
        allRawMaterials.find((rm) => rm.rawMaterialId === Number(newMatId) || rm.id === Number(newMatId)) ||
        backendCategoryItems.find((rm) => rm.rawMaterialId === Number(newMatId) || rm.id === Number(newMatId)) ||
        currentAvailableItems.find((rm) => rm.rawMaterialId === Number(newMatId) || rm.id === Number(newMatId));
      if (foundFallback) {
        finalUomId = Number(foundFallback.uomId || foundFallback.unitId || 0);
      }
    }
    if (!finalUomId && newMatUom) {
      finalUomId = getUnitIdByNameOrSymbol(newMatUom);
    }

    const matClientKey = `am-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const defaultAllocations = buildDefaultAdditionalAllocations(
      qty,
      planDestinations,
      organizationId,
      organizationName,
      subOutletId,
      subOutletName
    );

    // All outside additional raw materials / consumables / disposables (dish, glass, packaging, etc.)
    // are tagged with materialSource "DISPOSABLE" as required by the backend API schema
    const newEntry = {
      clientKey: matClientKey,
      id: 0,
      rawId: 0,
      captainRecipeId: 0,
      productionPlanItemId: 0,
      rawMaterialId: Number(newMatId) || 0,
      rawMaterialCatId: Number(newMatCatId) || 0,
      mealTypeId: Number(chosenShiftOpt?.mealTypeId || recipes[0]?.mealTypeId || prefillData?.mealTypeId || 0),
      mealTypeName: chosenShiftOpt?.label || '',
      mealStructureId: Number(chosenShiftOpt?.mealStructureId || 0),
      mealStructureName: chosenShiftOpt?.label || '',
      shiftValue: chosenShiftOpt?.value || '',
      materialName: newMatName.trim(),
      materialType: newMatType,
      materialSource: 'DISPOSABLE',
      requiredQty: qty,
      quantity: qty,
      quantityPerPortion: 0,
      uomId: finalUomId,
      unitId: finalUomId,
      unitName: newMatUom || 'Pcs',
      unitRate: rate,
      rateSource: 'LAST_PURCHASE',
      totalMaterialCost: qty * rate,
      remarks: '',
      allocations: defaultAllocations,
    };

    setAdditionalMaterials((prev) => [...prev, newEntry]);
    if (chosenShiftOpt?.value) {
      setNewMatShift(chosenShiftOpt.value);
    }
    setExpandedAdditionalMatKey(matClientKey);
    setNewMatId(0);
    setNewMatCatId(0);
    setNewMatRate(0);
    setNewMatUnitId(0);
    setNewMatName('');
    setNewMatQty('');
    setShowAddMaterial(false);
    notify.success(`${newMatName} added to additional materials.`);
  };

  const getAdditionalMatKey = (mat, idx) =>
    mat.clientKey || (mat.id > 0 ? `am-${mat.id}` : `am-idx-${idx}`);

  const confirmApplyGlobalShift = () => {
    if (!pendingGlobalShift) return;
    setAdditionalMaterials((prev) =>
      prev.map((m) => ({
        ...m,
        shiftValue: pendingGlobalShift.value,
        mealTypeId: Number(pendingGlobalShift.mealTypeId || 0),
        mealTypeName: pendingGlobalShift.label || '',
        mealStructureId: Number(pendingGlobalShift.mealStructureId || 0),
        mealStructureName: pendingGlobalShift.label || '',
      }))
    );
    setSelectedAdditionalShift(pendingGlobalShift.value);
    setNewMatShift(pendingGlobalShift.value);
    notify.success(`Applied ${pendingGlobalShift.label} shift to all additional raw materials.`);
    setPendingGlobalShift(null);
  };

  const handleAdditionalShiftChange = (matKey, shiftVal) => {
    const chosenShiftOpt = mealStructureOptions.find((o) => o.value === shiftVal);
    if (!chosenShiftOpt) return;
    setAdditionalMaterials((prev) =>
      prev.map((m, idx) => {
        if (getAdditionalMatKey(m, idx) !== matKey) return m;
        return {
          ...m,
          shiftValue: chosenShiftOpt.value,
          mealTypeId: Number(chosenShiftOpt.mealTypeId || 0),
          mealTypeName: chosenShiftOpt.label || '',
          mealStructureId: Number(chosenShiftOpt.mealStructureId || 0),
          mealStructureName: chosenShiftOpt.label || '',
        };
      })
    );
  };

  const handleRemoveMaterialItem = (matKey) => {
    setAdditionalMaterials((prev) =>
      prev.filter((m, idx) => getAdditionalMatKey(m, idx) !== matKey)
    );
    if (expandedAdditionalMatKey === matKey) {
      setExpandedAdditionalMatKey(null);
    }
  };

  const updateAdditionalMaterialBrand = (matKey, patchFn) => {
    setAdditionalMaterials((prev) =>
      prev.map((m, idx) =>
        getAdditionalMatKey(m, idx) === matKey ? { ...m, ...patchFn(m) } : m
      )
    );
  };

  const handleAdditionalTotalQtyChange = (matKey, val) => {
    if (val !== '' && !/^\d*\.?\d*$/.test(val)) return;
    const valNum = Number(val) || 0;
    const targetMat = additionalMaterials.find(
      (m, idx) => getAdditionalMatKey(m, idx) === matKey
    );
    const allocSum = (targetMat?.allocations || []).reduce(
      (sum, a) => sum + (Number(a.allocatedQty) || 0),
      0
    );
    if (valNum > 0 && allocSum - valNum > 0.001) {
      notify.error(
        `Total Quantity (${val}) is less than total allocated quantity in destinations (${allocSum}).`
      );
    }
    setAdditionalMaterials((prev) =>
      prev.map((m, idx) => {
        if (getAdditionalMatKey(m, idx) !== matKey) return m;
        const rate = Number(m.unitRate || m.rate || 0);
        return {
          ...m,
          quantity: val,
          requiredQty: val !== '' ? valNum : 0,
          totalMaterialCost: valNum * rate,
        };
      })
    );
  };

  const handleAdditionalAllocQtyChange = (matKey, allocId, val) => {
    if (val !== '' && !/^\d*\.?\d*$/.test(val)) return;
    const valNum = Number(val) || 0;
    const targetMat = additionalMaterials.find(
      (m, idx) => getAdditionalMatKey(m, idx) === matKey
    );
    if (!targetMat) return;

    if (val !== '' && valNum > 0) {
      const totalQty = Number(targetMat.requiredQty || targetMat.quantity || 0);
      if (totalQty <= 0) {
        notify.error('Please enter Total Quantity before allocating destination quantity.');
        return;
      }
      const otherSum = (targetMat.allocations || [])
        .filter((a) => a.id !== allocId)
        .reduce((sum, a) => sum + (Number(a.allocatedQty) || 0), 0);
      const maxAllowed = Math.max(0, Number((totalQty - otherSum).toFixed(3)));
      if (valNum - maxAllowed > 0.001) {
        notify.error(
          `Remaining quantity is ${maxAllowed} ${targetMat.unitName || ''}. ${val} exceeds Total Quantity (${totalQty}).`
        );
        return;
      }
    }

    setAdditionalMaterials((prev) =>
      prev.map((m, idx) => {
        if (getAdditionalMatKey(m, idx) !== matKey) return m;
        return {
          ...m,
          allocations: (m.allocations || []).map((a) =>
            a.id === allocId ? { ...a, allocatedQty: val } : a
          ),
        };
      })
    );
  };

  const toggleAdditionalAllocTransfer = (matKey, allocId) => {
    setAdditionalMaterials((prev) =>
      prev.map((m, idx) => {
        if (getAdditionalMatKey(m, idx) !== matKey) return m;
        return {
          ...m,
          allocations: (m.allocations || []).map((a) =>
            a.id === allocId ? { ...a, requiresTransfer: !a.requiresTransfer } : a
          ),
        };
      })
    );
  };

  const handleDeleteAdditionalAlloc = (matKey, allocId) => {
    setAdditionalMaterials((prev) =>
      prev.map((m, idx) => {
        if (getAdditionalMatKey(m, idx) !== matKey) return m;
        return {
          ...m,
          allocations: (m.allocations || []).filter((a) => a.id !== allocId),
        };
      })
    );
    notify.success('Destination allocation removed.');
  };

  const toggleExpand = (id) => {
    setExpandedRecipeId((prev) => (prev === id ? null : id));
  };

  const mapRawMaterialsFromCosting = useCallback(
    (ingredients, rateSource, targetPax, existingRawMaterials = [], recipeItem = {}) => {
      if (!Array.isArray(ingredients)) return existingRawMaterials;
      const pax = Number(targetPax) || 1;
      const existingByRmId = new Map(
        (existingRawMaterials || []).map((rm) => [String(rm.rawMaterialId || rm.id), rm])
      );
      const preservedAdditionals = (existingRawMaterials || []).filter(
        (rm) => rm.materialSource === 'ADDITIONAL_RM'
      );

      const mappedIngredients = ingredients.map((ing) => {
        const rmId = Number(ing.rawMaterialId || ing.id) || 0;
        const prevRm = existingByRmId.get(String(rmId));
        const requiredQty =
          Number(ing.convertedIngredientWeight ?? ing.baseIngredientWeight ?? ing.displayQty ?? 0) || 0;
        const unitRate =
          Number(ing.baseUomRate ?? ing.unitRate ?? ing.displayUnitRate ?? ing.stockUnitRate ?? 0) || 0;
        const totalMaterialCost =
          Number(ing.amount ?? ing.totalIngredientCost ?? requiredQty * unitRate) || 0;
        const uomId =
          Number(ing.uomId ?? ing.baseUomId ?? ing.displayUomId ?? prevRm?.uomId ?? 0) ||
          getUnitIdByNameOrSymbol(ing.uomSymbol || ing.displayUomSymbol || ing.uomName);

        return {
          ...(prevRm || {}),
          id: Number(prevRm?.id || ing.id || 0),
          captainRecipeId: Number(ing.captainRecipeId || prevRm?.captainRecipeId || 0),
          productionPlanItemId: Number(
            prevRm?.productionPlanItemId || recipeItem?.productionPlanItemId || recipeItem?.rawId || 0
          ),
          materialSource: prevRm?.materialSource === 'ADDITIONAL_RM' ? 'ADDITIONAL_RM' : 'RECIPE',
          mealTypeId: Number(prevRm?.mealTypeId || recipeItem?.mealTypeId || 0),
          rawMaterialCatId: Number(
            ing.rawMaterialCatId || ing.catId || ing.categoryId || prevRm?.rawMaterialCatId || 0
          ),
          rawMaterialId: rmId,
          rawMaterialName: ing.rawMaterialName || ing.name || prevRm?.rawMaterialName || '',
          uomId,
          uomSymbol: ing.uomSymbol || ing.displayUomSymbol || ing.uomName || prevRm?.uomSymbol || '',
          quantityPerPortion:
            Number(ing.perPersonConsumptionQuantity ?? ing.quantityPerPortion) ||
            (pax > 0 ? requiredQty / pax : 0),
          requiredQty,
          unitRate,
          totalMaterialCost,
          rateSource: ing.rateSource || rateSource || 'LAST_PURCHASE',
          remarks: ing.remarks || prevRm?.remarks || '',
        };
      });

      const returnedIds = new Set(mappedIngredients.map((m) => String(m.rawMaterialId)));
      const unreturnedAdditionals = preservedAdditionals.filter(
        (p) => !returnedIds.has(String(p.rawMaterialId || p.id))
      );

      return [...mappedIngredients, ...unreturnedAdditionals];
    },
    [getUnitIdByNameOrSymbol]
  );

  const mapCaptainRecipesFromCosting = useCallback(
    (captainRecipes, rateSource, targetPax, existingCaptainRecipes = [], recipeItem = {}) => {
      if (!Array.isArray(captainRecipes)) return existingCaptainRecipes;
      const pax = Number(targetPax) || 1;
      const existingByCrId = new Map(
        (existingCaptainRecipes || []).map((cr) => [String(cr.captainRecipeId || cr.recipeId || cr.id), cr])
      );

      return captainRecipes.map((cr, crIdx) => {
        const crId = Number(cr.captainRecipeId || cr.recipeId || cr.id) || 0;
        const prevCr = existingByCrId.get(String(crId));
        const crScaledWeight =
          Number(cr.scaledWeight ?? cr.displayQty ?? cr.baseWeight ?? 0) || 0;
        const crRate =
          Number(cr.currentStockCostPerUnit ?? cr.baseUomRate ?? cr.displayUnitRate ?? cr.costPerUnit ?? 0) || 0;
        const crTotalCost =
          Number(cr.totalCost ?? cr.currentStockBatchCost ?? 0) || 0;
        const crRateSource = cr.rateSource || rateSource || 'LAST_PURCHASE';
        const crUomId =
          Number(cr.uomId ?? cr.displayUomId ?? cr.unitId ?? prevCr?.unitId ?? 0) ||
          getUnitIdByNameOrSymbol(cr.uomSymbol || cr.displayUomSymbol);

        return {
          ...(prevCr || {}),
          id: Number(prevCr?.id || cr.id) || 0,
          captainRecipeId: crId,
          captainRecipeName: cr.captainRecipeName || cr.name || prevCr?.captainRecipeName || '',
          unitId: crUomId,
          uomId: crUomId,
          uomSymbol: cr.uomSymbol || cr.displayUomSymbol || prevCr?.uomSymbol || '',
          plannedPax: pax,
          plannedQty: crScaledWeight,
          scaledWeight: crScaledWeight,
          portionSize: Number(cr.portionQuantity || cr.displayQty || cr.baseWeight || prevCr?.portionSize || 0),
          portionUnitId: Number(cr.portionUnitId || cr.displayUomId || cr.uomId || prevCr?.portionUnitId || 0),
          costPerUnit: crRate,
          unitRate: crRate,
          costPerPortion: crRate,
          totalCost: crTotalCost,
          rateSource: crRateSource,
          rawMaterials: mapRawMaterialsFromCosting(
            cr.ingredients || cr.rawMaterials,
            crRateSource,
            pax,
            prevCr?.rawMaterials || [],
            recipeItem
          ),
          remarks: cr.remarks || prevCr?.remarks || '',
          sequenceOrder: crIdx + 1,
        };
      });
    },
    [getUnitIdByNameOrSymbol, mapRawMaterialsFromCosting]
  );

  // Trigger calculatePortion when Actual PAX or Total Planned Qty is updated
  const fetchRecipeCostingScaling = useCallback(
    async (recipeId, { source, value }) => {
      const num = Number(value);
      if (!num || num <= 0) return;

      const currentRecipe = (recipesRef.current || []).find((r) => r.id === recipeId);
      if (!currentRecipe || !currentRecipe.kitchenMenuItemId) return;

      setRecipes((prev) =>
        prev.map((r) => (r.id === recipeId ? { ...r, loadingCosting: true } : r))
      );

      try {
        const portionVal =
          Number(currentRecipe.portionSize) || Number(currentRecipe.portionQuantity) || 0;
        const portionSymbol = getShortUnit(
          currentRecipe.perPersonConsumptionUnitSymbol ||
          currentRecipe.portionUnitSymbol ||
          currentRecipe.portionUnitName ||
          'g'
        );
        const weightSymbol = extractWeightUnitSymbol(currentRecipe);
        const [unitIdParam, weightUnitId] = await Promise.all([
          extractPortionUnitId(currentRecipe) ||
          getUnitIdByNameOrSymbol(portionSymbol) ||
          (portionVal > 0 ? resolveRawMaterialUnitIdBySymbol(portionSymbol) : null),
          extractWeightUnitId(currentRecipe) ||
          getUnitIdByNameOrSymbol(weightSymbol) ||
          (source !== 'pax' ? resolveRawMaterialUnitIdBySymbol(weightSymbol) : null),
        ]);

        const resolvedPax =
          source === 'pax'
            ? num
            : Number(currentRecipe.actualPax) || Number(currentRecipe.plannedPax) || 0;
        const orgId = Number(
          organizationId ||
          currentRecipe.allocations?.[0]?.destinationOrganizationId ||
          0
        );

        const payload = {
          kitchenMenuItemId: Number(currentRecipe.kitchenMenuItemId),
          ...(currentRecipe.recipeHeaderId ? { recipeHeaderId: Number(currentRecipe.recipeHeaderId) } : {}),
          ...(orgId > 0 ? { organizationId: orgId } : {}),
          ...(subOutletId && Number(subOutletId) > 0
            ? { subOutletId: Number(subOutletId) }
            : {}),
          ...(resolvedPax > 0 ? { pax: resolvedPax } : {}),
          ...(source === 'pax'
            ? portionVal > 0
              ? {
                portionQuantity: portionVal,
                ...(unitIdParam ? { portionUnitId: Number(unitIdParam) } : {}),
                portionUnitSymbol: portionSymbol,
              }
              : {}
            : {
              totalWeight: num,
              ...(weightUnitId ? { totalWeightUnitId: Number(weightUnitId) } : {}),
              totalWeightUnitSymbol: weightSymbol,
            }),
        };

        const res = await calculatePortion(payload);
        const rData = res?.data?.data ?? res?.data;
        if (!rData) {
          setRecipes((prev) =>
            prev.map((r) => (r.id === recipeId ? { ...r, loadingCosting: false } : r))
          );
          return;
        }

        const respQty = rData.totalWeight?.quantity ?? rData.scaledWeight;
        const updatedWeightUnitId =
          rData.totalWeight?.unitId ||
          rData.scaledWeightUnitId ||
          extractWeightUnitId(rData) ||
          extractWeightUnitId(currentRecipe);
        const updatedWeightSymbol = getShortUnit(
          rData.totalWeight?.unitSymbol ||
          rData.scaledWeightUnitSymbol ||
          rData.displayScaledWeightUnitSymbol ||
          rData.uomSymbol ||
          currentRecipe.uomSymbol ||
          currentRecipe.unitName
        );

        setRecipes((prev) =>
          prev.map((r) => {
            if (r.id !== recipeId) return r;

            const patch = {
              loadingCosting: false,
              ...(updatedWeightUnitId
                ? { scaledWeightUnitId: updatedWeightUnitId, unitId: updatedWeightUnitId }
                : {}),
              ...(updatedWeightSymbol
                ? { uomSymbol: updatedWeightSymbol, unitName: updatedWeightSymbol }
                : {}),
            };

            const respCost = rData.costPerPerson ?? rData.costPerPortion;
            if (respCost !== undefined && respCost !== null) {
              patch.costPerPortion = Number(respCost) || 0;
            }

            if (source === 'pax' && respQty != null) {
              const nextTotalQty = roundAllocValue(Number(respQty), 3);
              patch.totalPlannedQty = String(nextTotalQty);
              patch.plannedQty = nextTotalQty;
              patch.expectedQty = nextTotalQty;
            } else if (source !== 'pax') {
              Object.assign(
                patch,
                extractCalculatedPortionPatch(
                  rData,
                  r.perPersonConsumptionUnitSymbol || r.portionUnitSymbol || r.portionUnitName || portionSymbol
                )
              );
            }

            return { ...r, ...patch };
          })
        );
      } catch (err) {
        console.error('Failed to calculate portion:', err);
        setRecipes((prev) =>
          prev.map((r) => (r.id === recipeId ? { ...r, loadingCosting: false } : r))
        );
      }
    },
    [organizationId, subOutletId, getUnitIdByNameOrSymbol]
  );

  // Trigger calculatePortion when destination Planned PAX or Planned Qty is updated
  const fetchAllocationPortion = useCallback(
    async (recipeId, allocId, source, value) => {
      const num = Number(value) || 0;
      if (num <= 0) return;

      const currentRecipe = (recipesRef.current || []).find((r) => r.id === recipeId);
      const currentAlloc = (currentRecipe?.allocations || []).find((a) => a.id === allocId);
      if (!currentRecipe || !currentAlloc || !currentRecipe.kitchenMenuItemId) return;

      const destOrgId = Number(currentAlloc.destinationOrganizationId || organizationId);
      if (!destOrgId) return;

      const weightUnitSymbol = extractWeightUnitSymbol(currentRecipe);
      const portionQty =
        Number(currentRecipe.portionSize) || Number(currentAlloc.portionSize) || 0;
      const portionUnitSymbol = getShortUnit(
        currentRecipe.perPersonConsumptionUnitSymbol ||
        currentRecipe.portionUnitSymbol ||
        currentRecipe.portionUnitName ||
        currentAlloc.portionUnitName ||
        'g'
      );
      const [portionUnitId, weightUnitId] = await Promise.all([
        extractPortionUnitId(currentRecipe) ||
        Number(currentAlloc.portionUnitId) ||
        getUnitIdByNameOrSymbol(
          currentRecipe.perPersonConsumptionUnitSymbol ||
          currentRecipe.portionUnitSymbol ||
          currentRecipe.portionUnitName ||
          currentAlloc.portionUnitName ||
          portionUnitSymbol
        ) ||
        (portionQty > 0 ? resolveRawMaterialUnitIdBySymbol(portionUnitSymbol) : null),
        extractWeightUnitId(currentRecipe) ||
        getUnitIdByNameOrSymbol(currentRecipe.unitName || weightUnitSymbol) ||
        (source === 'plannedQty' ? resolveRawMaterialUnitIdBySymbol(weightUnitSymbol) : null),
      ]);

      const payload = {
        kitchenMenuItemId: Number(currentRecipe.kitchenMenuItemId),
        ...(currentRecipe.recipeHeaderId ? { recipeHeaderId: Number(currentRecipe.recipeHeaderId) } : {}),
        organizationId: destOrgId,
        ...(currentAlloc.destinationSubOutletId && Number(currentAlloc.destinationSubOutletId) > 0
          ? { subOutletId: Number(currentAlloc.destinationSubOutletId) }
          : {}),
        ...(portionQty > 0
          ? {
            portionQuantity: portionQty,
            ...(portionUnitId ? { portionUnitId } : {}),
            portionUnitSymbol,
          }
          : {}),
        ...(source === 'plannedQty'
          ? {
            totalWeight: num,
            ...(weightUnitId
              ? { totalWeightUnitId: weightUnitId, targetWeightUnitId: weightUnitId }
              : {}),
            totalWeightUnitSymbol: weightUnitSymbol,
            targetWeightUnitSymbol: weightUnitSymbol,
          }
          : { pax: num }),
      };

      const patchAlloc = (updater) =>
        setRecipes((prev) =>
          prev.map((r) => {
            if (r.id !== recipeId) return r;
            return {
              ...r,
              allocations: (r.allocations || []).map((a) => {
                if (a.id !== allocId) return a;
                const patch = typeof updater === 'function' ? updater(r, a) : updater;
                return { ...a, ...patch };
              }),
            };
          })
        );

      patchAlloc({ loadingCost: true });
      try {
        const res = await calculatePortion(payload);
        const rData = res?.data?.data ?? res?.data;
        if (!rData) return patchAlloc({ loadingCost: false });

        const respQty = rData.totalWeight?.quantity;

        setRecipes((prev) =>
          prev.map((r) => {
            if (r.id !== recipeId) return r;
            const allocs = r.allocations || [];
            const poolAlloc = findPoolAllocation(allocs, allocId, organizationId, subOutletId);
            const itemTotalPax = Number(r.actualPax) || Number(r.plannedPax) || 0;
            const itemTotalQty = Number(r.totalPlannedQty) || Number(r.plannedQty) || 0;

            let finalQty = null;
            let nextPoolQty = null;
            if (source !== 'plannedQty' && respQty != null) {
              const otherNonPoolQtySum = allocs
                .filter((a) => a.id !== allocId && (!poolAlloc || a.id !== poolAlloc.id))
                .reduce((sum, a) => sum + (Number(a.allocatedQty) || 0), 0);
              const maxAllowedQty =
                itemTotalQty > 0 ? Math.max(0, roundAllocValue(itemTotalQty - otherNonPoolQtySum, 3)) : null;
              finalQty =
                maxAllowedQty != null && Number(respQty) > maxAllowedQty
                  ? maxAllowedQty
                  : Number(respQty);
              if (poolAlloc && itemTotalQty > 0) {
                const oldPoolQty = Number(poolAlloc.allocatedQty) || 0;
                const totalPaxAfter = allocs.reduce(
                  (sum, a) => sum + (Number(a.allocatedPax) || 0),
                  0
                );
                const paxBalanced = itemTotalPax > 0 && Math.abs(totalPaxAfter - itemTotalPax) < 0.01;
                const qtyOverflow = oldPoolQty + otherNonPoolQtySum + finalQty > itemTotalQty;
                if (paxBalanced || qtyOverflow) {
                  nextPoolQty = Math.max(
                    0,
                    roundAllocValue(itemTotalQty - otherNonPoolQtySum - finalQty, 3)
                  );
                }
              }
            }

            const nextAllocs = allocs.map((a) => {
              if (a.id === allocId) {
                return {
                  ...a,
                  loadingCost: false,
                  ...(finalQty != null ? { allocatedQty: String(finalQty) } : {}),
                };
              }
              if (poolAlloc && a.id === poolAlloc.id) {
                return {
                  ...a,
                  ...(nextPoolQty != null ? { allocatedQty: String(nextPoolQty) } : {}),
                };
              }
              return a;
            });

            const headerPatch = {};
            if (source !== 'plannedQty' && itemTotalQty <= 0 && finalQty != null) {
              const nextAllocatedTotal = roundAllocValue(
                nextAllocs.reduce((sum, a) => sum + (Number(a.allocatedQty) || 0), 0),
                3
              );
              if (nextAllocatedTotal > 0) {
                headerPatch.totalPlannedQty = String(nextAllocatedTotal);
                headerPatch.plannedQty = nextAllocatedTotal;
                headerPatch.expectedQty = nextAllocatedTotal;
              }
            }

            return {
              ...r,
              ...headerPatch,
              allocations: nextAllocs,
            };
          })
        );
      } catch (err) {
        console.error('Failed to calculate portion:', err);
        patchAlloc({ loadingCost: false });
      }
    },
    [organizationId, subOutletId, getUnitIdByNameOrSymbol]
  );

  // Recipe attribute updates
  const handlePaxChange = (recipeId, val) => {
    if (val !== '' && !/^\d*\.?\d*$/.test(val)) return;

    const num = Number(val) || 0;
    const currentRecipe = (recipesRef.current || []).find((r) => r.id === recipeId);
    const currentAllocs = currentRecipe?.allocations || [];
    const defIdx = findDefaultAllocationIndex(currentAllocs, organizationId, subOutletId);
    const nonDefaultPaxSum = currentAllocs.reduce(
      (sum, a, idx) => (idx === defIdx ? sum : sum + (Number(a.allocatedPax) || 0)),
      0
    );

    if (num > 0 && nonDefaultPaxSum > num) {
      notify.error(
        `Actual PAX (${val}) is less than total planned PAX in other destinations (${nonDefaultPaxSum}).`
      );
    }

    setRecipes((prev) =>
      prev.map((r) => {
        if (r.id !== recipeId) return r;
        const allocs = r.allocations || [];
        const rDefIdx = findDefaultAllocationIndex(allocs, organizationId, subOutletId);
        let nextAllocs = allocs;
        if (rDefIdx >= 0) {
          const otherSum = allocs.reduce(
            (sum, a, idx) => (idx === rDefIdx ? sum : sum + (Number(a.allocatedPax) || 0)),
            0
          );
          const nextDefPax = Math.max(0, roundAllocValue(num - otherSum, 2));
          nextAllocs = allocs.map((a, idx) =>
            idx === rDefIdx ? { ...a, allocatedPax: String(nextDefPax) } : a
          );
        }
        return {
          ...r,
          actualPax: val,
          plannedPax: val !== '' ? Number(val) : 0,
          allocations: nextAllocs,
        };
      })
    );

    const paxKey = `${recipeId}-pax`;
    const qtyKey = `${recipeId}-qty`;
    if (recipeCostingTimersRef.current[paxKey]) clearTimeout(recipeCostingTimersRef.current[paxKey]);
    if (recipeCostingTimersRef.current[qtyKey]) clearTimeout(recipeCostingTimersRef.current[qtyKey]);

    if (val !== '' && num > 0) {
      recipeCostingTimersRef.current[paxKey] = setTimeout(() => {
        fetchRecipeCostingScaling(recipeId, { source: 'pax', value: val });
      }, 500);
    }
  };

  const handleTotalQtyChange = (recipeId, val) => {
    if (val !== '' && !/^\d*\.?\d*$/.test(val)) return;

    const num = Number(val) || 0;
    setRecipes((prev) =>
      prev.map((r) =>
        r.id === recipeId
          ? {
            ...r,
            totalPlannedQty: val,
            plannedQty: val !== '' ? Number(val) : 0,
            expectedQty: val !== '' ? Number(val) : 0,
          }
          : r
      )
    );

    const paxKey = `${recipeId}-pax`;
    const qtyKey = `${recipeId}-qty`;
    if (recipeCostingTimersRef.current[qtyKey]) clearTimeout(recipeCostingTimersRef.current[qtyKey]);
    if (recipeCostingTimersRef.current[paxKey]) clearTimeout(recipeCostingTimersRef.current[paxKey]);

    if (val !== '' && num > 0) {
      recipeCostingTimersRef.current[qtyKey] = setTimeout(() => {
        fetchRecipeCostingScaling(recipeId, { source: 'weight', value: val });
      }, 500);
    }
  };

  const handlePortionChange = (recipeId, val) => {
    const pSize = Number(val) || 0;
    const currentRecipe = (recipesRef.current || []).find((r) => r.id === recipeId);
    const paxVal = Number(currentRecipe?.actualPax) || Number(currentRecipe?.plannedPax) || 0;

    setRecipes((prev) =>
      prev.map((r) =>
        r.id === recipeId
          ? {
            ...r,
            portionSize: val,
            portionQuantity: val,
          }
          : r
      )
    );

    const portionKey = `${recipeId}-portion`;
    if (recipeCostingTimersRef.current[portionKey]) {
      clearTimeout(recipeCostingTimersRef.current[portionKey]);
    }

    if (val !== '' && pSize > 0 && paxVal > 0) {
      recipeCostingTimersRef.current[portionKey] = setTimeout(() => {
        fetchRecipeCostingScaling(recipeId, { source: 'pax', value: paxVal });
      }, 500);
    }
  };

  const handleRateSourceChange = (recipeId, val) => {
    setRecipes((prev) =>
      prev.map((r) => (r.id === recipeId ? { ...r, rateSource: val } : r))
    );
  };

  const handleDeleteRecipe = (recipeId) => {
    const target = (recipesRef.current || []).find((r) => r.id === recipeId);
    if (!target) return;
    setRemovalRemarksInput('');
    setRemovalRemarksError('');
    setPendingRecipeRemoval({
      type: 'single',
      recipe: target,
    });
  };

  const confirmRecipeRemoval = () => {
    const trimmedRemarks = removalRemarksInput.trim();
    if (!trimmedRemarks) {
      setRemovalRemarksError('Removal remarks are mandatory.');
      return;
    }
    if (!pendingRecipeRemoval) return;

    const nowIso = new Date().toISOString();
    const currentUserId = Number(getUserIdFromToken() || prefillData?.userId || state?.userId || 0);
    const currentUserName =
      getUsernameFromToken() || (currentUserId ? `User #${currentUserId}` : '');

    if (pendingRecipeRemoval.type === 'single') {
      const target = pendingRecipeRemoval.recipe;
      if (
        target &&
        !target.isAddedFromProduction &&
        String(target.changeType || '').toUpperCase() !== 'ADDED_IN_PRODUCTION' &&
        (Number(target.menuPlanDayItemId || 0) > 0 ||
          String(target.changeType || '').toUpperCase() === 'FROM_MENU_PLAN')
      ) {
        setRemovedRecipes((prev) => {
          const matchesTarget = (rem) =>
            (target.menuPlanDayItemId &&
              Number(rem.menuPlanDayItemId) === Number(target.menuPlanDayItemId)) ||
            (target.kitchenMenuItemId &&
              Number(rem.kitchenMenuItemId) === Number(target.kitchenMenuItemId));
          if (prev.some(matchesTarget)) {
            return prev.map((rem) =>
              matchesTarget(rem)
                ? {
                  ...rem,
                  removalRemarks: trimmedRemarks,
                  removedAt: nowIso,
                  removedBy: currentUserId,
                  removedByName: currentUserName,
                }
                : rem
            );
          }
          return [
            ...prev,
            {
              ...target,
              isRemovedInProduction: true,
              changeType: 'REMOVED_IN_PRODUCTION',
              removalRemarks: trimmedRemarks,
              removedAt: nowIso,
              removedBy: currentUserId,
              removedByName: currentUserName,
              menuPlanPax: target.menuPlanPax ?? target.plannedPax ?? target.actualPax ?? 0,
              menuPlanQty: target.menuPlanQty ?? target.expectedQty ?? target.totalPlannedQty ?? 0,
            },
          ];
        });
      }
      setRecipes((prev) => prev.filter((r) => r.id !== target.id));
      notify.info('Recipe removed from production plan');
    } else if (pendingRecipeRemoval.type === 'category_edit') {
      const { categoryName, removedNow, nextRecipes, newRecipes, chosenIdSet } =
        pendingRecipeRemoval;
      setRecipes(nextRecipes);
      setRemovedRecipes((prev) => {
        const kept = prev.filter((rem) => !chosenIdSet.has(Number(rem.kitchenMenuItemId)));
        if (!removedNow || removedNow.length === 0) return kept;
        const seenKIds = new Set(kept.map((k) => Number(k.kitchenMenuItemId)));
        const additions = removedNow
          .filter((r) => !seenKIds.has(Number(r.kitchenMenuItemId)))
          .map((r) => ({
            ...r,
            isRemovedInProduction: true,
            changeType: 'REMOVED_IN_PRODUCTION',
            removalRemarks: trimmedRemarks,
            removedAt: nowIso,
            removedBy: currentUserId,
            removedByName: currentUserName,
            menuPlanPax: r.menuPlanPax ?? r.plannedPax ?? r.actualPax ?? 0,
            menuPlanQty: r.menuPlanQty ?? r.expectedQty ?? r.totalPlannedQty ?? 0,
          }));
        return [...kept, ...additions];
      });
      if (newRecipes?.length > 0) {
        setExpandedRecipeId(newRecipes[0].id);
      }
      notify.success(`Updated recipes in ${categoryName}.`);
    }

    setPendingRecipeRemoval(null);
    setRemovalRemarksInput('');
    setRemovalRemarksError('');
  };

  const buildNewRecipesForAllocation = ({
    chosenItems = [],
    existingList = [],
    shiftOpt = null,
    pax = 0,
    rateSource = 'LAST_PURCHASE',
    mealStructureDetailId = 0,
    mealSlotId = 0,
  }) => {
    const targetMealTypeId = Number(shiftOpt?.mealTypeId || prefillData?.mealTypeId || existingList[0]?.mealTypeId || 1);
    const targetMealTypeName =
      shiftOpt?.label ||
      mealTypesMap[targetMealTypeId]?.name ||
      prefillData?.mealTypeName ||
      existingList[0]?.mealTypeName ||
      'Shift';
    const targetMealStructureId = shiftOpt?.mealStructureId ? Number(shiftOpt.mealStructureId) : null;
    const targetMealStructureName = shiftOpt?.label || targetMealTypeName;

    const baseDests =
      Array.isArray(state.destinations) && state.destinations.length > 0
        ? state.destinations
        : extractUniqueDestinationsFromItems(existingList, organizationId, organizationName);

    const destList =
      baseDests.length > 0
        ? baseDests
        : [
          {
            destinationOrganizationId: organizationId,
            destinationOrganizationName: organizationName || 'Outlet',
            destinationSubOutletId: subOutletId > 0 ? subOutletId : null,
            destinationSubOutletName: subOutletId > 0 ? subOutletName || null : null,
            destinationLocationId: null,
            destinationLocationName: subOutletName || '-',
            transferRequired: false,
            notes: '',
          },
        ];

    const newRecipes = [];
    let skippedDupCount = 0;

    chosenItems.forEach((item, idx) => {
      const kId = Number(item.id);
      const isDuplicate = existingList.some(
        (r) =>
          Number(r.kitchenMenuItemId) === kId &&
          (shiftOpt ? isRecipeInMealStructure(r, shiftOpt.value) : Number(r.mealTypeId) === targetMealTypeId)
      );
      if (isDuplicate) {
        skippedDupCount += 1;
        return;
      }

      const cData = item.costingData || {};
      const portionSize = Number(cData.perPersonConsumptionQuantity ?? 0) || 0;
      const portionUnitName = getShortUnit(
        cData.perPersonConsumptionUnitSymbol || cData.uomSymbol || 'kg'
      );
      const portionUnitId =
        Number(extractPortionUnitId(cData) || getUnitIdByNameOrSymbol(portionUnitName) || 0);

      const scaledWeight =
        cData.scaledWeight != null
          ? Number(cData.scaledWeight) || 0
          : Number((pax * portionSize).toFixed(3));
      const unitName = getShortUnit(
        cData.scaledWeightUnitSymbol ||
        cData.displayScaledWeightUnitSymbol ||
        cData.uomSymbol ||
        portionUnitName ||
        'kg'
      );
      const unitId =
        Number(extractWeightUnitId(cData) || getUnitIdByNameOrSymbol(unitName) || portionUnitId || 0);

      const costPerPortion = Number(cData.costPerPerson ?? item.price ?? 0) || 0;
      const newLocalId = `added-${kId}-${Date.now()}-${idx}`;

      const baseRecipeObj = {
        id: newLocalId,
        rawId: 0,
        productionPlanItemId: 0,
        menuPlanDayItemId: 0,
        kitchenMenuItemId: kId,
        recipeHeaderId: item.recipeHeaderId ? Number(item.recipeHeaderId) : null,
        isAddedFromProduction: true,
        changeType: 'ADDED_IN_PRODUCTION',
        mealSlotId: Number(mealSlotId || 0),
        mealStructureDetailId: Number(mealStructureDetailId || 0),
        recipeCategoryId: Number(item.recipeCategoryId || item.categoryId || 0) || null,
        recipeName: item.nameEnglish || item.name || `Recipe #${kId}`,
        recipeCategoryName: item.categoryName || 'General',
        mealTypeId: targetMealTypeId,
        mealTypeName: targetMealTypeName,
        mealStructureId: targetMealStructureId,
        mealStructureName: targetMealStructureName,
        shiftId: null,
        shiftName: targetMealStructureName,
        actualPax: String(pax),
        plannedPax: pax,
        totalPlannedQty: scaledWeight,
        plannedQty: scaledWeight,
        expectedQty: scaledWeight,
        unitName,
        uomSymbol: unitName,
        portionSize,
        portionUnitId,
        unitId,
        scaledWeightUnitId: unitId,
        portionUnitName,
        costPerPortion,
        rateSource,
        status: 'PLANNED',
        remarks: '',
        recipeCostingData: cData,
      };

      baseRecipeObj.rawMaterials = mapRawMaterialsFromCosting(
        cData?.ingredients || cData?.rawMaterials || [],
        rateSource,
        pax,
        [],
        baseRecipeObj
      );
      baseRecipeObj.captainRecipes = mapCaptainRecipesFromCosting(
        cData?.captainRecipes || [],
        rateSource,
        pax,
        [],
        baseRecipeObj
      );

      let defaultAssigned = false;
      const builtAllocs = destList.map((d, dIdx) => {
        const alloc = buildRecipeAllocFromDest(
          d,
          baseRecipeObj,
          existingList.length + idx,
          dIdx,
          organizationId,
          organizationName
        );
        const matchesDefault = isCreationUnitDest(d, organizationId, subOutletId);
        if (matchesDefault && !defaultAssigned) {
          defaultAssigned = true;
          alloc.allocatedPax = pax;
          alloc.allocatedQty = scaledWeight;
        }
        return alloc;
      });

      if (!defaultAssigned && builtAllocs.length > 0) {
        builtAllocs[0].allocatedPax = pax;
        builtAllocs[0].allocatedQty = scaledWeight;
      }

      baseRecipeObj.allocations = builtAllocs;
      newRecipes.push(baseRecipeObj);
    });

    return { newRecipes, skippedDupCount, targetMealTypeId, targetMealTypeName };
  };

  const insertRecipesIntoCategoryOrder = (list, newRecipes, shiftOpt, targetMealTypeId) => {
    const next = [...list];
    newRecipes.forEach((nr) => {
      const nrCat = String(nr.recipeCategoryName || 'General').trim().toLowerCase();
      let lastMatchIdx = -1;
      for (let i = next.length - 1; i >= 0; i -= 1) {
        const sameShift = shiftOpt
          ? isRecipeInMealStructure(next[i], shiftOpt.value)
          : Number(next[i].mealTypeId) === targetMealTypeId;
        const sameCat =
          String(next[i].recipeCategoryName || 'General').trim().toLowerCase() === nrCat;
        if (sameShift && sameCat) {
          lastMatchIdx = i;
          break;
        }
      }
      if (lastMatchIdx >= 0) {
        next.splice(lastMatchIdx + 1, 0, nr);
      } else {
        next.push(nr);
      }
    });
    return next;
  };

  const handleAddRecipes = ({
    chosenItems = [],
    shiftOpt = null,
    pax = 0,
    rateSource = 'LAST_PURCHASE',
    mealStructureDetailId = 0,
    mealSlotId = 0,
  }) => {
    if (!Array.isArray(chosenItems) || chosenItems.length === 0) return;

    const existingList = recipesRef.current || [];
    const { newRecipes, skippedDupCount, targetMealTypeId, targetMealTypeName } =
      buildNewRecipesForAllocation({
        chosenItems,
        existingList,
        shiftOpt,
        pax,
        rateSource,
        mealStructureDetailId,
        mealSlotId,
      });

    if (newRecipes.length > 0) {
      const readdedIds = new Set(newRecipes.map((nr) => Number(nr.kitchenMenuItemId)));
      setRemovedRecipes((prev) =>
        prev.filter((rem) => !readdedIds.has(Number(rem.kitchenMenuItemId)))
      );
      setRecipes((prev) =>
        insertRecipesIntoCategoryOrder(prev, newRecipes, shiftOpt, targetMealTypeId)
      );
      setExpandedRecipeId(newRecipes[0].id);
      if (
        selectedMealStructure !== 'ALL' &&
        shiftOpt &&
        String(shiftOpt.value) !== String(selectedMealStructure)
      ) {
        setSelectedMealStructure(String(shiftOpt.value));
      }
      notify.success(`Added ${newRecipes.length} recipe${newRecipes.length === 1 ? '' : 's'} to ${targetMealTypeName}.`);
    }
    if (skippedDupCount > 0) {
      notify.info(`${skippedDupCount} recipe${skippedDupCount === 1 ? ' is' : 's are'} already present in ${targetMealTypeName}.`);
    }
  };

  const handleSaveCategoryRecipes = ({
    chosenItems = [],
    modalState,
    mode = 'add',
  }) => {
    if (!modalState || !Array.isArray(chosenItems) || chosenItems.length === 0) return;

    const normalizedChosen = chosenItems.map((item) => ({
      ...item,
      categoryName: modalState.categoryName || item.categoryName || 'General',
      recipeCategoryId: modalState.categoryId || item.categoryId || null,
      costingData: item.recipeCostingData || item.costingData || {},
    }));

    if (mode !== 'edit') {
      handleAddRecipes({
        chosenItems: normalizedChosen,
        shiftOpt: modalState.shiftOpt,
        pax: modalState.pax,
        rateSource: modalState.rateSource,
        mealStructureDetailId: modalState.slotObj?.mealStructureDetailId || 0,
        mealSlotId: modalState.slotObj?.daySlotId || 0,
      });
      return;
    }

    const existingList = recipesRef.current || [];
    const shiftOpt = modalState.shiftOpt;
    const targetMealTypeId = Number(
      modalState.mealTypeId || shiftOpt?.mealTypeId || prefillData?.mealTypeId || 1
    );
    const targetCatId = Number(modalState.categoryId || 0);
    const normCatName = String(modalState.categoryName || 'General').trim().toLowerCase();
    const chosenIdSet = new Set(normalizedChosen.map((it) => Number(it.id)));

    const isInTargetCategory = (r) => {
      const sameShift = shiftOpt
        ? isRecipeInMealStructure(r, shiftOpt.value)
        : Number(r.mealTypeId) === targetMealTypeId;
      if (!sameShift) return false;
      const rCatId = Number(r.recipeCategoryId || r.kitchenMenuCategoryId || 0);
      const rCatName = String(r.recipeCategoryName || 'General').trim().toLowerCase();
      return (
        (targetCatId > 0 && rCatId === targetCatId) ||
        (normCatName && rCatName === normCatName)
      );
    };

    const chosenById = new Map(normalizedChosen.map((it) => [Number(it.id), it]));

    const retainedList = existingList
      .filter((r) => !isInTargetCategory(r) || chosenIdSet.has(Number(r.kitchenMenuItemId)))
      .map((r) => {
        if (!isInTargetCategory(r)) return r;
        const chosenIt = chosenById.get(Number(r.kitchenMenuItemId));
        const nextHeaderId = chosenIt?.recipeHeaderId ? Number(chosenIt.recipeHeaderId) : null;
        const prevHeaderId = r.recipeHeaderId ? Number(r.recipeHeaderId) : null;
        if (!nextHeaderId || nextHeaderId === prevHeaderId) return r;

        const cData = chosenIt.costingData || {};
        const portionSize = Number(cData.perPersonConsumptionQuantity ?? r.portionSize ?? 0) || 0;
        const pax = Number(r.actualPax || r.plannedPax || modalState.pax || 0);
        const scaledWeight =
          cData.scaledWeight != null
            ? Number(cData.scaledWeight) || 0
            : Number((pax * portionSize).toFixed(3));
        const costPerPortion = Number(cData.costPerPerson ?? chosenIt.price ?? r.costPerPortion ?? 0) || 0;
        const rateSource = r.rateSource || modalState.rateSource || 'LAST_PURCHASE';

        return {
          ...r,
          recipeHeaderId: nextHeaderId,
          portionSize,
          totalPlannedQty: scaledWeight,
          plannedQty: scaledWeight,
          expectedQty: scaledWeight,
          costPerPortion,
          recipeCostingData: cData,
          rawMaterials: mapRawMaterialsFromCosting(
            cData?.ingredients || cData?.rawMaterials || [],
            rateSource,
            pax,
            [],
            r
          ),
          captainRecipes: mapCaptainRecipesFromCosting(
            cData?.captainRecipes || [],
            rateSource,
            pax,
            [],
            r
          ),
        };
      });
    const removedCount = existingList.length - retainedList.length;

    const { newRecipes } = buildNewRecipesForAllocation({
      chosenItems: normalizedChosen,
      existingList: retainedList,
      shiftOpt,
      pax: modalState.pax,
      rateSource: modalState.rateSource,
      mealStructureDetailId: modalState.slotObj?.mealStructureDetailId || 0,
      mealSlotId: modalState.slotObj?.daySlotId || 0,
    });

    const headerChanged = retainedList.some((r, idx) => r !== existingList[idx]);
    if (removedCount === 0 && newRecipes.length === 0 && !headerChanged) {
      return;
    }

    const removedItemsToConfirm = existingList.filter(
      (r) => isInTargetCategory(r) && !chosenIdSet.has(Number(r.kitchenMenuItemId))
    );
    const removedNow = removedItemsToConfirm.filter(
      (r) =>
        !r.isAddedFromProduction &&
        String(r.changeType || '').toUpperCase() !== 'ADDED_IN_PRODUCTION' &&
        (Number(r.menuPlanDayItemId || 0) > 0 ||
          String(r.changeType || '').toUpperCase() === 'FROM_MENU_PLAN')
    );

    const nextRecipes = insertRecipesIntoCategoryOrder(
      retainedList,
      newRecipes,
      shiftOpt,
      targetMealTypeId
    );

    if (removedItemsToConfirm.length > 0) {
      setRemovalRemarksInput('');
      setRemovalRemarksError('');
      setPendingRecipeRemoval({
        type: 'category_edit',
        categoryName: modalState.categoryName || 'category',
        removedItemsToConfirm,
        removedNow,
        nextRecipes,
        newRecipes,
        chosenIdSet,
      });
      return;
    }

    setRecipes(nextRecipes);
    setRemovedRecipes((prev) => prev.filter((rem) => !chosenIdSet.has(Number(rem.kitchenMenuItemId))));
    if (newRecipes.length > 0) {
      setExpandedRecipeId(newRecipes[0].id);
    }
    notify.success(`Updated recipes in ${modalState.categoryName || 'category'}.`);
  };

  // Allocation updates for a specific recipe
  const handleAllocFieldChange = (recipeId, allocId, val, field) => {
    if (val !== '' && !/^\d*\.?\d*$/.test(val)) return;

    const cleanVal = stripLeadingZeros(val);
    const valNum = Number(cleanVal) || 0;
    const isPax = field === 'allocatedPax';
    const companionField = isPax ? 'allocatedQty' : 'allocatedPax';
    const decimals = isPax ? 2 : 3;
    const companionDecimals = isPax ? 3 : 2;
    const currentRecipe = (recipesRef.current || []).find((r) => r.id === recipeId);
    const currentAllocs = currentRecipe?.allocations || [];
    const defaultAllocIdx = findDefaultAllocationIndex(currentAllocs, organizationId, subOutletId);
    const isDefaultAlloc = defaultAllocIdx >= 0 && currentAllocs[defaultAllocIdx]?.id === allocId;
    if (isPax && isDefaultAlloc) return;
    const poolAlloc = findPoolAllocation(currentAllocs, allocId, organizationId, subOutletId);

    const itemTotal = isPax
      ? Number(currentRecipe?.actualPax) || Number(currentRecipe?.plannedPax) || 0
      : Number(currentRecipe?.totalPlannedQty) || Number(currentRecipe?.plannedQty) || 0;

    if (cleanVal !== '' && valNum > 0) {
      if (itemTotal <= 0) {
        if (isPax) {
          notify.warning('Please enter Actual PAX for the recipe before allocating destination PAX.');
        } else {
          notify.error(
            'Please enter Total Planned Quantity for the recipe before allocating destination quantity.'
          );
        }
        return;
      }

      const otherNonPoolSum = currentAllocs
        .filter((a) => a.id !== allocId && (!poolAlloc || a.id !== poolAlloc.id))
        .reduce((sum, a) => sum + (Number(a[field]) || 0), 0);

      const maxAllowed = Math.max(0, roundAllocValue(itemTotal - otherNonPoolSum, decimals));

      if (valNum > maxAllowed) {
        if (isPax) {
          if (otherNonPoolSum > 0) {
            notify.error(
              `Remaining PAX is ${maxAllowed}. ${cleanVal} is not valid (Actual PAX: ${itemTotal}).`
            );
          } else {
            notify.error(
              `Entered destination PAX (${cleanVal}) exceeds Actual PAX (${itemTotal}). Remaining PAX is ${maxAllowed}.`
            );
          }
        } else {
          const qtyUnit = extractWeightUnitSymbol(currentRecipe);
          if (otherNonPoolSum > 0) {
            notify.error(
              `Remaining quantity is ${maxAllowed} ${qtyUnit}. ${cleanVal} is not valid (Total Planned Quantity: ${itemTotal} ${qtyUnit}).`
            );
          } else {
            notify.error(
              `Entered destination quantity (${cleanVal} ${qtyUnit}) exceeds Total Planned Quantity (${itemTotal} ${qtyUnit}). Remaining quantity is ${maxAllowed} ${qtyUnit}.`
            );
          }
        }
        return;
      }
    }

    setRecipes((prev) =>
      prev.map((r) => {
        if (r.id !== recipeId) return r;
        const allocs = r.allocations || [];
        const latestPool = findPoolAllocation(allocs, allocId, organizationId, subOutletId);
        const targetAlloc = allocs.find((a) => a.id === allocId);
        const oldVal = Number(targetAlloc?.[field]) || 0;
        const latestItemTotal = isPax
          ? Number(r.actualPax) || Number(r.plannedPax) || 0
          : Number(r.totalPlannedQty) || Number(r.plannedQty) || 0;
        const latestCompanionTotal = isPax
          ? Number(r.totalPlannedQty) || Number(r.plannedQty) || 0
          : Number(r.actualPax) || Number(r.plannedPax) || 0;

        let nextPoolVal = null;
        let nextPoolCompanion = null;
        if (latestPool && latestItemTotal > 0) {
          const otherNonPoolSum = allocs
            .filter((a) => a.id !== allocId && a.id !== latestPool.id)
            .reduce((sum, a) => sum + (Number(a[field]) || 0), 0);
          const oldPoolVal = Number(latestPool[field]) || 0;
          const computed = isPax
            ? Math.max(0, roundAllocValue(latestItemTotal - (otherNonPoolSum + valNum), decimals))
            : computePoolAdjustment({
              oldVal,
              newVal: valNum,
              otherNonPoolSum,
              oldPoolVal,
              itemTotal: latestItemTotal,
              decimals,
            });
          if (computed !== oldPoolVal) {
            nextPoolVal = computed;
            if (isPax && latestCompanionTotal > 0) {
              const oldPoolCompanion = Number(latestPool[companionField]) || 0;
              const wasBalanced =
                Math.abs(oldPoolVal + otherNonPoolSum + oldVal - latestItemTotal) < 0.01;
              nextPoolCompanion =
                !wasBalanced && oldPoolVal > 0
                  ? Math.max(
                    0,
                    roundAllocValue(oldPoolCompanion * (computed / oldPoolVal), companionDecimals)
                  )
                  : Math.max(
                    0,
                    roundAllocValue(
                      latestCompanionTotal * (computed / latestItemTotal),
                      companionDecimals
                    )
                  );
            }
          }
        }

        return {
          ...r,
          allocations: allocs.map((a) => {
            if (a.id === allocId) {
              return {
                ...a,
                [field]: cleanVal,
                ...(isPax && valNum <= 0 ? { [companionField]: '0' } : {}),
              };
            }
            if (latestPool && a.id === latestPool.id && nextPoolVal != null) {
              return {
                ...a,
                [field]: String(nextPoolVal),
                ...(nextPoolCompanion != null
                  ? { [companionField]: String(nextPoolCompanion) }
                  : {}),
              };
            }
            return a;
          }),
        };
      })
    );

    const timerKey = `${recipeId}-${allocId}`;
    if (allocPortionTimersRef.current[timerKey]) {
      clearTimeout(allocPortionTimersRef.current[timerKey]);
    }

    if (isPax && cleanVal !== '' && valNum > 0) {
      allocPortionTimersRef.current[timerKey] = setTimeout(() => {
        fetchAllocationPortion(recipeId, allocId, 'plannedPax', cleanVal);
      }, 500);
    }
  };

  const handleAllocPaxChange = (recipeId, allocId, val) =>
    handleAllocFieldChange(recipeId, allocId, val, 'allocatedPax');

  const handleAllocQtyChange = (recipeId, allocId, val) =>
    handleAllocFieldChange(recipeId, allocId, val, 'allocatedQty');

  const toggleAllocTransfer = (recipeId, allocId) => {
    setRecipes((prev) =>
      prev.map((r) => {
        if (r.id !== recipeId) return r;
        const updatedAllocs = r.allocations.map((a) =>
          a.id === allocId ? { ...a, requiresTransfer: !a.requiresTransfer } : a
        );
        return { ...r, allocations: updatedAllocs };
      })
    );
  };

  const handleDeleteAlloc = (recipeId, allocId) => {
    const currentRecipe = (recipesRef.current || []).find((r) => r.id === recipeId);
    const currentAllocs = currentRecipe?.allocations || [];
    const defaultIdx = findDefaultAllocationIndex(currentAllocs, organizationId, subOutletId);
    const isDefaultAlloc = defaultIdx >= 0 && currentAllocs[defaultIdx]?.id === allocId;

    if (currentAllocs.length <= 1 || isDefaultAlloc) {
      notify.warning('Default destination for this production plan cannot be deleted.');
      return;
    }

    const timerKey = `${recipeId}-${allocId}`;
    if (allocPortionTimersRef.current[timerKey]) {
      clearTimeout(allocPortionTimersRef.current[timerKey]);
      delete allocPortionTimersRef.current[timerKey];
    }
    setRecipes((prev) =>
      prev.map((r) => {
        if (r.id !== recipeId) return r;
        const allocs = r.allocations || [];
        const removed = allocs.find((a) => a.id === allocId);
        const defIdx = findDefaultAllocationIndex(allocs, organizationId, subOutletId);
        const defAlloc = defIdx >= 0 ? allocs[defIdx] : null;
        const remaining = allocs.filter((a) => a.id !== allocId);

        if (defAlloc && removed && defAlloc.id !== allocId) {
          const itemTotalPax = Number(r.actualPax) || Number(r.plannedPax) || 0;
          const itemTotalQty = Number(r.totalPlannedQty) || Number(r.plannedQty) || 0;
          const otherPax = remaining
            .filter((a) => a.id !== defAlloc.id)
            .reduce((sum, a) => sum + (Number(a.allocatedPax) || 0), 0);
          const otherQty = remaining
            .filter((a) => a.id !== defAlloc.id)
            .reduce((sum, a) => sum + (Number(a.allocatedQty) || 0), 0);

          const nextDefPax = Math.max(0, roundAllocValue(itemTotalPax - otherPax, 2));
          const nextDefQty = Math.min(
            Math.max(0, roundAllocValue(itemTotalQty - otherQty, 3)),
            roundAllocValue((Number(defAlloc.allocatedQty) || 0) + (Number(removed.allocatedQty) || 0), 3)
          );

          return {
            ...r,
            allocations: remaining.map((a) =>
              a.id === defAlloc.id
                ? {
                  ...a,
                  allocatedPax: String(nextDefPax),
                  allocatedQty: String(nextDefQty),
                }
                : a
            ),
          };
        }

        return {
          ...r,
          allocations: remaining,
        };
      })
    );
    notify.success('Destination allocation removed.');
  };

  // Helper to sync updated IDs from backend response into state
  const syncSavedPlanIds = (savedData) => {
    if (!savedData) return;
    if (savedData.id) {
      setActivePlanId(Number(savedData.id));
    }

    if (Array.isArray(savedData.items) && savedData.items.length > 0) {
      setRecipes((prev) =>
        prev.map((r, idx) => {
          const savedItem = savedData.items.find(
            (si) =>
              (si.kitchenMenuItemId && si.kitchenMenuItemId === r.kitchenMenuItemId) ||
              (si.menuPlanDayItemId && si.menuPlanDayItemId === r.menuPlanDayItemId) ||
              String(si.id) === String(r.id) ||
              String(si.id) === String(r.rawId)
          ) || savedData.items[idx];

          if (!savedItem) return r;
          const savedItemId = Number(savedItem.id || savedItem.productionPlanItemId || r.rawId || 0);

          return {
            ...r,
            id: savedItemId > 0 ? savedItemId : r.id,
            rawId: savedItemId,
            productionPlanItemId: savedItemId,
            // The just-saved brand choices (incl. split mode) stay on the rows the response replaces.
            captainRecipes: Array.isArray(savedItem.captainRecipes) && savedItem.captainRecipes.length > 0
              ? savedItem.captainRecipes.map((scr, ci) => {
                const prevCr =
                  (r.captainRecipes || []).find(
                    (pc) => Number(pc.captainRecipeId || 0) === Number(scr.captainRecipeId || 0)
                  ) || (r.captainRecipes || [])[ci];
                return Array.isArray(scr.rawMaterials)
                  ? {
                    ...scr,
                    rawMaterials: scr.rawMaterials.map((srm, si) =>
                      carryBrandFields(srm, findPrevBrandRow(prevCr?.rawMaterials, srm, si))
                    ),
                  }
                  : scr;
              })
              : r.captainRecipes,
            rawMaterials: Array.isArray(savedItem.rawMaterials) && savedItem.rawMaterials.length > 0
              ? savedItem.rawMaterials.map((srm, si) =>
                carryBrandFields(srm, findPrevBrandRow(r.rawMaterials, srm, si))
              )
              : r.rawMaterials,
            allocations: Array.isArray(savedItem.allocations) && savedItem.allocations.length > 0
              ? r.allocations.map((a, aIdx) => {
                const savedAlloc =
                  savedItem.allocations.find((sa) => destMatchesAlloc(a, sa, organizationId)) ||
                  savedItem.allocations[aIdx];
                const allocId = Number(savedAlloc?.id || savedAlloc?.productionPlanItemAllocationId || a.rawId || 0);
                return savedAlloc
                  ? {
                    ...a,
                    id: allocId > 0 ? allocId : a.id,
                    rawId: allocId,
                  }
                  : a;
              })
              : r.allocations,
          };
        })
      );
    }

    if (Array.isArray(savedData.additionalMaterials) && savedData.additionalMaterials.length > 0) {
      setAdditionalMaterials((prev) =>
        prev.map((m, idx) => {
          const savedMat = savedData.additionalMaterials.find(
            (sm) =>
              sm.rawMaterialId === m.rawMaterialId &&
              (!m.mealTypeId || !sm.mealTypeId || Number(sm.mealTypeId) === Number(m.mealTypeId))
          ) || savedData.additionalMaterials[idx];

          if (!savedMat) return m;
          const matId = Number(savedMat.id || savedMat.productionPlanAdditionalMaterialId || m.rawId || 0);
          const matUomId = Number(savedMat.uomId || savedMat.unitId || m.uomId || 0);

          return {
            ...m,
            id: matId > 0 ? matId : m.id,
            rawId: matId,
            uomId: matUomId > 0 ? matUomId : m.uomId,
            unitId: matUomId > 0 ? matUomId : m.unitId,
            allocations:
              Array.isArray(savedMat.allocations) && savedMat.allocations.length > 0
                ? (m.allocations || []).map((a, aIdx) => {
                  const savedAlloc =
                    savedMat.allocations.find((sa) => destMatchesAlloc(a, sa, organizationId)) ||
                    savedMat.allocations[aIdx];
                  const allocId = Number(
                    savedAlloc?.id ||
                    savedAlloc?.productionPlanAdditionalMaterialAllocationId ||
                    a.rawId ||
                    0
                  );
                  return savedAlloc
                    ? { ...a, id: allocId > 0 ? allocId : a.id, rawId: allocId }
                    : a;
                })
                : m.allocations,
          };
        })
      );
    }
  };

  // Build Payload & Save (conforms to saveProductionPlan API schema)
  const buildSavePayload = (status = 'DRAFT') => {
    const primaryMealTypeId = Number(prefillData?.mealTypeId || recipes[0]?.mealTypeId || 0);

    const formattedItems = recipes.map((r) => {
      const itemMealTypeId = Number(r.mealTypeId || primaryMealTypeId || 0);
      const itemPortionSize = Number(r.portionSize || 0);
      const itemPortionUnitId = Number(r.portionUnitId || r.unitId || 0);
      const itemUnitId = Number(r.unitId || r.portionUnitId || 0);
      const itemId = Number(r.rawId || (typeof r.id === 'number' ? r.id : 0) || r.productionPlanItemId || 0) || 0;

      const itemRawMaterials = Array.isArray(r.rawMaterials) && r.rawMaterials.length > 0
        ? r.rawMaterials.map((rm) => {
          let rmUomId = Number(rm.uomId || rm.unitId || rm.displayUomId || 0);
          if (!rmUomId) {
            const foundRm = allRawMaterials.find(
              (m) => m.rawMaterialId === rm.rawMaterialId || m.id === rm.rawMaterialId
            );
            if (foundRm) rmUomId = Number(foundRm.uomId || foundRm.unitId || 0);
          }
          if (!rmUomId && (rm.uomSymbol || rm.uomName || rm.unitName)) {
            rmUomId = getUnitIdByNameOrSymbol(rm.uomSymbol || rm.uomName || rm.unitName);
          }

          return {
            captainRecipeId: Number(rm.captainRecipeId || 0),
            id: Number(rm.id || rm.productionPlanItemRawMaterialId || 0) || 0,
            materialSource: rm.materialSource || 'RECIPE',
            mealTypeId: Number(rm.mealTypeId || itemMealTypeId || 0),
            productionPlanItemId: Number(rm.productionPlanItemId || itemId || 0),
            quantityPerPortion: Number(rm.quantityPerPortion || 0),
            rateSource: rm.rateSource || r.rateSource || 'LAST_PURCHASE',
            rawMaterialCatId: Number(rm.rawMaterialCatId || rm.rawMaterialCategoryId || 0),
            rawMaterialId: Number(rm.rawMaterialId || 0),
            remarks: rm.remarks || '',
            requiredQty: Number(rm.requiredQty || 0),
            totalMaterialCost: Number(rm.totalMaterialCost || 0),
            unitRate: Number(rm.unitRate || 0),
            uomId: rmUomId,
            ...buildRowBrandPayload(rm),
          };
        })
        : [];

      const itemCaptainRecipes = Array.isArray(r.captainRecipes) && r.captainRecipes.length > 0
        ? r.captainRecipes.map((cr) => ({
          captainRecipeId: Number(cr.captainRecipeId || cr.recipeId || 0),
          costPerUnit: Number(cr.costPerUnit || cr.unitCost || 0),
          id: Number(cr.id || 0) || 0,
          rateSource: cr.rateSource || r.rateSource || 'LAST_PURCHASE',
          remarks: cr.remarks || '',
          scaledWeight: Number(cr.scaledWeight || 0),
          totalCost: Number(cr.totalCost || 0),
          unitId: Number(cr.unitId || cr.uomId || 0),
          rawMaterials: Array.isArray(cr.rawMaterials)
            ? cr.rawMaterials.map((crm) => {
              let crmUomId = Number(crm.uomId || crm.unitId || 0);
              if (!crmUomId && (crm.uomSymbol || crm.uomName || crm.unitName)) {
                crmUomId = getUnitIdByNameOrSymbol(crm.uomSymbol || crm.uomName || crm.unitName);
              }
              return {
                captainRecipeId: Number(crm.captainRecipeId || cr.captainRecipeId || 0),
                id: Number(crm.id || 0) || 0,
                materialSource: crm.materialSource || 'RECIPE',
                mealTypeId: Number(crm.mealTypeId || itemMealTypeId || 0),
                productionPlanItemId: Number(crm.productionPlanItemId || itemId || 0),
                quantityPerPortion: Number(crm.quantityPerPortion || 0),
                rateSource: crm.rateSource || cr.rateSource || r.rateSource || 'LAST_PURCHASE',
                rawMaterialCatId: Number(crm.rawMaterialCatId || crm.rawMaterialCategoryId || 0),
                rawMaterialId: Number(crm.rawMaterialId || 0),
                remarks: crm.remarks || '',
                requiredQty: Number(crm.requiredQty || 0),
                totalMaterialCost: Number(crm.totalMaterialCost || 0),
                unitRate: Number(crm.unitRate || 0),
                uomId: crmUomId,
                ...buildRowBrandPayload(crm),
              };
            })
            : [],
        }))
        : [];

      return {
        allocations: (r.allocations || []).map((a) => ({
          allocatedPax: Number(a.allocatedPax || 0),
          allocatedQty: Number(a.allocatedQty || 0),
          destinationLocationId: Number(a.destinationLocationId || 0),
          destinationOrganizationId: Number(a.destinationOrganizationId || organizationId || 0),
          destinationSubOutletId: Number(a.destinationSubOutletId || 0),
          id: Number(a.rawId || (typeof a.id === 'number' ? a.id : 0) || a.productionPlanItemAllocationId || 0) || 0,
          isSelfProduced: a.isSelfProduced !== undefined ? Boolean(a.isSelfProduced) : true,
          portionSize: Number(a.portionSize || itemPortionSize),
          portionUnitId: Number(a.portionUnitId || itemPortionUnitId),
          remarks: a.remarks || '',
          requiresTransfer: a.requiresTransfer !== undefined ? Boolean(a.requiresTransfer) : true,
          unitId: Number(a.unitId || itemUnitId),
        })),
        captainRecipes: itemCaptainRecipes,
        expectedQty: Number(r.expectedQty || r.totalPlannedQty || 0),
        id: itemId,
        isAddedFromProduction:
          Boolean(r.isAddedFromProduction) ||
          String(r.changeType || '').toUpperCase().includes('ADDED'),
        isRemovedInProduction: Boolean(r.isRemovedInProduction),
        kitchenMenuItemId: Number(r.kitchenMenuItemId || 0),
        ...(Number(r.recipeHeaderId) > 0 ? { recipeHeaderId: Number(r.recipeHeaderId) } : {}),
        mealSlotId: Number(r.mealSlotId || 0),
        mealStructureDetailId: Number(r.mealStructureDetailId || 0),
        mealStructureId: Number(r.mealStructureId || 0),
        mealTypeId: itemMealTypeId,
        menuPlanDayItemId: Number(r.menuPlanDayItemId || 0),
        menuPlanPax: Number(r.menuPlanPax || r.actualPax || 0),
        menuPlanQty: Number(r.menuPlanQty || r.totalPlannedQty || 0),
        plannedPax: Number(r.actualPax || r.plannedPax || 0),
        plannedQty: Number(r.totalPlannedQty || r.plannedQty || 0),
        portionSize: itemPortionSize,
        portionUnitId: itemPortionUnitId,
        rawMaterials: itemRawMaterials,
        remarks: r.remarks || '',
        totalQty: Number(r.totalPlannedQty || r.totalQty || 0),
        unitId: itemUnitId,
      };
    });

    const formattedAdditionalMaterials = additionalMaterials.map((m) => {
      const reqQty = Number(m.requiredQty || m.quantity || 0);
      const rate = Number(m.unitRate || m.rate || 0);
      const cost = Number(m.totalMaterialCost || (reqQty * rate));
      const matchedShift =
        mealStructureOptions.find((o) => o.value === m.shiftValue) ||
        mealStructureOptions[0] ||
        null;
      const matMealType = Number(
        m.mealTypeId || matchedShift?.mealTypeId || primaryMealTypeId || 0
      );
      const source = m.materialSource || 'DISPOSABLE';

      let resolvedUomId = Number(m.uomId || m.unitId || m.displayUomId || m.canonicalUomId || 0);
      if (!resolvedUomId) {
        const found =
          allRawMaterials.find((rm) => rm.rawMaterialId === m.rawMaterialId || rm.id === m.rawMaterialId) ||
          backendCategoryItems.find((rm) => rm.rawMaterialId === m.rawMaterialId || rm.id === m.rawMaterialId);
        if (found) {
          resolvedUomId = Number(found.uomId || found.unitId || 0);
        }
      }
      if (!resolvedUomId && (m.unitName || m.uomName || m.uomSymbol)) {
        resolvedUomId = getUnitIdByNameOrSymbol(m.unitName || m.uomName || m.uomSymbol);
      }

      return {
        allocations: (m.allocations || []).map((a) => ({
          allocatedQty: Number(a.allocatedQty || 0),
          destinationLocationId: Number(a.destinationLocationId || 0),
          destinationOrganizationId: Number(a.destinationOrganizationId || organizationId || 0),
          destinationSubOutletId: Number(a.destinationSubOutletId || 0),
          id: Number(a.rawId || (typeof a.id === 'number' ? a.id : 0) || a.productionPlanAdditionalMaterialAllocationId || 0) || 0,
          remarks: a.remarks || '',
          requiresTransfer: a.requiresTransfer !== undefined ? Boolean(a.requiresTransfer) : true,
        })),
        captainRecipeId: Number(m.captainRecipeId || 0),
        id: Number(m.rawId || (typeof m.id === 'number' ? m.id : 0) || m.productionPlanAdditionalMaterialId || 0) || 0,
        materialSource: source,
        mealStructureId: Number(m.mealStructureId || matchedShift?.mealStructureId || 0),
        mealTypeId: matMealType,
        productionPlanItemId: Number(m.productionPlanItemId || 0),
        quantityPerPortion: Number(m.quantityPerPortion || 0),
        rateSource: m.rateSource || 'LAST_PURCHASE',
        rawMaterialCatId: Number(m.rawMaterialCatId || m.rawMaterialCategoryId || 0),
        rawMaterialId: Number(m.rawMaterialId || 0),
        remarks: m.remarks || '',
        requiredQty: reqQty,
        totalMaterialCost: cost,
        unitRate: rate,
        uomId: resolvedUomId,
        ...buildRowBrandPayload(m),
      };
    });

    const rawIndents = Array.isArray(state.storeIndents)
      ? state.storeIndents
      : Array.isArray(prefillData?.storeIndents)
        ? prefillData.storeIndents
        : [];

    const formattedStoreIndents = rawIndents.map((si) => {
      let indentUomId = Number(si.canonicalUomId || si.uomId || si.unitId || 0);
      if (!indentUomId && (si.uomSymbol || si.uomName || si.unitName)) {
        indentUomId = getUnitIdByNameOrSymbol(si.uomSymbol || si.uomName || si.unitName);
      }

      return {
        additionalRequiredQty: Number(si.additionalRequiredQty || 0),
        canonicalUomId: indentUomId,
        disposableRequiredQty: Number(si.disposableRequiredQty || 0),
        estimatedShortfallCost: Number(si.estimatedShortfallCost || 0),
        estimatedTotalCost: Number(si.estimatedTotalCost || si.estimatedCost || 0),
        estimatedUnitRate: Number(si.estimatedUnitRate || si.unitRate || si.rate || 0),
        id: Number(si.id || si.productionPlanStoreIndentId || 0) || 0,
        isShortfall: si.isShortfall !== undefined ? Boolean(si.isShortfall) : Number(si.shortfallQty || si.shortfall || 0) > 0,
        mealTypeId: Number(si.mealTypeId || primaryMealTypeId || 0),
        rawMaterialId: Number(si.rawMaterialId || 0),
        recipeRequiredQty: Number(si.recipeRequiredQty || 0),
        remarks: si.remarks || '',
        shortfallQty: Number(si.shortfallQty || si.shortfall || 0),
        storeAllocations: Array.isArray(si.storeAllocations)
          ? si.storeAllocations.map((sa) => ({
            allocatedIssueQty: Number(sa.allocatedIssueQty || sa.issueQty || 0),
            availableQtySnapshot: Number(sa.availableQtySnapshot || sa.availableQty || 0),
            id: Number(sa.id || sa.productionPlanStoreAllocationId || 0) || 0,
            remarks: sa.remarks || '',
            storeOrganizationId: Number(sa.storeOrganizationId || organizationId || 0),
            storeSubLocationId: Number(sa.storeSubLocationId || 0),
            storeSubOutletId: Number(sa.storeSubOutletId || subOutletId || 0),
            storeType: sa.storeType || 'STORE',
            // Step 3 owns this structure; only keep brand fields already present.
            ...(sa.brandId !== undefined ? { brandId: sa.brandId } : {}),
            ...(Array.isArray(sa.brandSplits) ? { brandSplits: sa.brandSplits } : {}),
          }))
          : [],
        totalAllocatedIssueQty: Number(si.totalAllocatedIssueQty || si.issueQty || 0),
        totalAvailableQty: Number(si.totalAvailableQty || si.availableStore || si.availableQty || 0),
        totalRequiredQty: Number(si.totalRequiredQty || si.requiredQty || 0),
        // Step 3 owns this structure; only keep brand fields already present.
        ...(si.brandId !== undefined ? { brandId: si.brandId } : {}),
        ...(Array.isArray(si.brandSplits) ? { brandSplits: si.brandSplits } : {}),
      };
    });

    const resolvedPlanId = Number(
      activePlanId ||
      (state.isEdit && (
        state.productionPlanId ||
        state.planId ||
        state.id ||
        state.savedPlan?.id ||
        state.fullPlan?.id ||
        prefillData?.id ||
        prefillData?.productionPlanId ||
        (planId && !isNaN(Number(planId)) ? Number(planId) : 0)
      )) ||
      (!state.isEdit && planId && planId !== '1' && planId !== 'create' && !isNaN(Number(planId)) && Number(planId) > 0 ? Number(planId) : 0) ||
      0
    );

    const currentUserId = Number(getUserIdFromToken() || prefillData?.userId || state?.userId || 0);
    const currentUserName =
      getUsernameFromToken() || (currentUserId ? `User #${currentUserId}` : '');

    const formattedRemovedItems = removedRecipes.map((rem) => {
      const remItemId =
        Number(rem.rawId || (typeof rem.id === 'number' ? rem.id : 0) || rem.productionPlanItemId || 0) || 0;
      const remMealTypeId = Number(rem.mealTypeId || primaryMealTypeId || 0);
      const remUnitId = Number(rem.unitId || rem.portionUnitId || 0);
      const resolvedRemovedBy = rem.removedBy != null ? Number(rem.removedBy) : currentUserId;
      return {
        changeType: rem.changeType || 'REMOVED_IN_PRODUCTION',
        id: remItemId,
        isRemovedInProduction: true,
        kitchenMenuItemId: Number(rem.kitchenMenuItemId || 0),
        mealSlotId: Number(rem.mealSlotId || 0),
        mealStructureDetailId: Number(rem.mealStructureDetailId || 0),
        mealStructureId: Number(rem.mealStructureId || 0),
        mealTypeId: remMealTypeId,
        menuPlanDayItemId: Number(rem.menuPlanDayItemId || 0),
        menuPlanPax: Number(rem.menuPlanPax ?? rem.plannedPax ?? rem.actualPax ?? 0),
        menuPlanQty: Number(rem.menuPlanQty ?? rem.expectedQty ?? rem.totalPlannedQty ?? 0),
        removalRemarks: rem.removalRemarks || '',
        remarks: rem.removalRemarks || rem.remarks || '',
        removedAt: rem.removedAt || null,
        removedBy: resolvedRemovedBy,
        removedByName:
          rem.removedByName ||
          currentUserName ||
          (resolvedRemovedBy ? `User #${resolvedRemovedBy}` : ''),
        unitId: remUnitId,
      };
    });

    return {
      additionalMaterials: formattedAdditionalMaterials,
      ...(resolvedPlanId > 0 ? { id: resolvedPlanId } : {}),
      items: formattedItems,
      ...(formattedRemovedItems.length > 0 ? { removedItems: formattedRemovedItems } : {}),
      mealStructureId: Number(recipes[0]?.mealStructureId || prefillData?.mealStructureId || state.mealStructureId || 0),
      mealTypeId: primaryMealTypeId,
      menuPlanDayId: Number(prefillData?.menuPlanDayId || state.selectedPlan?.menuPlanDayId || state.dayPlan?.id || 0),
      menuPlanDayShiftId: Number(prefillData?.menuPlanDayShiftId || recipes[0]?.shiftId || 0),
      menuPlanId: Number(prefillData?.menuPlanId || state.selectedPlan?.menuPlanId || 0),
      organizationId: Number(organizationId || prefillData?.organizationId || 0),
      priority: state.priority || prefillData?.priority || 'High',
      producingKitchenId: Number(rawKitchenId || 0),
      productionCompletionTime: state.expectedCompletion || prefillData?.expectedCompletion || prefillData?.productionCompletionTime || '14:00',
      productionDate: productionDate || prefillData?.productionDate || new Date().toISOString().split('T')[0],
      productionKitchenId: Number(rawKitchenId || 0),
      productionLocationId: Number(productionLocationId || 0),
      productionNotes: state.notes || prefillData?.productionNotes || prefillData?.notes || '',
      productionStartTime: state.startTime || prefillData?.startTime || prefillData?.productionStartTime || '08:00',
      productionsuboutletId: Number(productionsuboutletId || 0),
      rawMaterialIssueLocationId: Number(stockInLocationId || 0),
      rawMaterialIssueStoreId: Number(state.issueStoreId || stockInSubOutletId || stockInLocationId || 0),
      rawMaterialIssueStoreName: selectedStore || matchedStore?.name || initialIssueStore || '',
      rawMaterialIssueSubOutletId: Number(stockInSubOutletId || 0),
      remarks: state.notes || prefillData?.remarks || '',
      servingDate: productionDate || prefillData?.servingDate || new Date().toISOString().split('T')[0],
      status: status,
      stockInLocationId: Number(stockInLocationId || 0),
      stockInOrganizationId: Number(stockInOrganizationId || 0),
      stockInSubOutletId: Number(stockInSubOutletId || 0),
      storeIndents: formattedStoreIndents,
      subOutletId: Number(subOutletId || prefillData?.subOutletId || 0),
      supervisorId: Number(state.supervisorId || prefillData?.supervisorId || 0),
      supervisorName: state.supervisorName || prefillData?.supervisorName || state.supervisor || '',
      userId: Number(prefillData?.userId || currentUserId || 0),
    };
  };

  const validateAdditionalAllocations = () => {
    for (const m of additionalMaterials) {
      const totalQty = Number(m.requiredQty || m.quantity || 0);
      const allocQtySum = (m.allocations || []).reduce(
        (sum, a) => sum + (Number(a.allocatedQty) || 0),
        0
      );
      if (totalQty > 0 && allocQtySum - totalQty > 0.001) {
        notify.error(
          `Cannot save: For "${m.materialName || m.rawMaterialName}", Total Quantity (${totalQty}) is less than total allocated quantity in destinations (${allocQtySum}).`
        );
        return false;
      }
    }
    return true;
  };

  const handleSaveDraft = async () => {
    // Validation: Destination planned PAX sum cannot exceed Actual PAX
    for (const r of recipes) {
      const actualPaxNum = Number(r.actualPax) || 0;
      const allocPaxSum = (r.allocations || []).reduce(
        (sum, a) => sum + (Number(a.allocatedPax) || 0),
        0
      );
      if (actualPaxNum > 0 && allocPaxSum > actualPaxNum) {
        notify.error(
          `Cannot save: For "${r.recipeName}", Actual PAX (${actualPaxNum}) is less than total planned PAX in destinations (${allocPaxSum}).`
        );
        return;
      }
    }
    if (!validateAdditionalAllocations()) return;
    if (planMaterialsLoading) {
      notify.warning('Raw materials are still loading. Please wait a moment and try again.');
      return;
    }
    const brandSplitError = findBrandSplitError(recipes, additionalMaterials);
    if (brandSplitError) {
      notify.error(`Cannot save: ${brandSplitError}`);
      return;
    }

    setSaving(true);
    try {
      const payload = await applyDefaultBrandsToPayload(
        buildSavePayload('DRAFT'),
        organizationId,
        subOutletId
      );
      const res = await saveProductionPlan(payload);
      const savedData = res?.data?.data ?? res?.data;
      if (savedData) {
        syncSavedPlanIds(savedData);
      }
      notify.success('Production plan recipe allocations saved as draft.');
      navigate('/production/plans');
    } catch (err) {
      console.error('Failed to save draft:', err);
      notify.error(err?.response?.data?.message || 'Failed to save production plan draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleContinue = async () => {
    if (recipes.length === 0) {
      notify.warning('Please configure at least one recipe.');
      return;
    }

    // Validation: Destination planned PAX sum cannot exceed Actual PAX
    for (const r of recipes) {
      const actualPaxNum = Number(r.actualPax) || 0;
      const allocPaxSum = (r.allocations || []).reduce(
        (sum, a) => sum + (Number(a.allocatedPax) || 0),
        0
      );
      if (actualPaxNum > 0 && allocPaxSum > actualPaxNum) {
        notify.error(
          `Cannot proceed: For "${r.recipeName}", Actual PAX (${actualPaxNum}) is less than total planned PAX in destinations (${allocPaxSum}).`
        );
        return;
      }
    }
    if (!validateAdditionalAllocations()) return;
    if (planMaterialsLoading) {
      notify.warning('Raw materials are still loading. Please wait a moment and try again.');
      return;
    }
    const brandSplitError = findBrandSplitError(recipes, additionalMaterials);
    if (brandSplitError) {
      notify.error(`Cannot save: ${brandSplitError}`);
      return;
    }

    setSaving(true);
    try {
      const payload = await applyDefaultBrandsToPayload(
        buildSavePayload('DRAFT'),
        organizationId,
        subOutletId
      );
      const res = await saveProductionPlan(payload);
      const savedData = res?.data?.data ?? res?.data ?? payload;
      const resolvedPlanId = savedData?.id || activePlanId || payload.id || planId;
      if (savedData) {
        syncSavedPlanIds(savedData);
      }
      const mealTypeId = recipes[0]?.mealTypeId || 1;

      // 1. Check if store indent is in response
      let storeIndentsData =
        savedData?.storeIndents ||
        savedData?.storeIndent ||
        savedData?.indents ||
        null;

      let indentSelectedStores = [];
      // Always call GenerateStoreIndent API on Save & Continue with strict schema
      try {
        const unitStoreId =
          stockInSubOutletId > 0
            ? stockInSubOutletId
            : !isSubUnitStoreSelected && Array.isArray(state.storeSubOutletIds) && Number(state.storeSubOutletIds[0]) > 0
              ? Number(state.storeSubOutletIds[0])
              : !isSubUnitStoreSelected
                ? Number(matchedStore?.subOutletId || matchedStore?.storeId || matchedStore?.id || 0)
                : 0;
        const subUnitStoreId =
          stockInLocationId > 0
            ? stockInLocationId
            : isSubUnitStoreSelected && Array.isArray(state.storeSubLocationIds) && Number(state.storeSubLocationIds[0]) > 0
              ? Number(state.storeSubLocationIds[0])
              : isSubUnitStoreSelected
                ? Number(matchedStore?.subLocationId || matchedStore?.storeId || matchedStore?.id || 0)
                : 0;

        const indentPayload = {
          includePipelineStock: false,
          includePriorCommitments: true,
          mealTypeId: Number(mealTypeId || 0),
          productionPlanId: Number(resolvedPlanId || 0),
          storeSubLocationIds: subUnitStoreId > 0 ? [subUnitStoreId] : [0],
          storeSubOutletIds: unitStoreId > 0 ? [unitStoreId] : [0],
        };
        const indentRes = await generateProductionPlanStoreIndent(indentPayload);
        const indentResult = indentRes?.data?.data ?? indentRes?.data;
        if (Array.isArray(indentResult?.selectedStores)) {
          indentSelectedStores = indentResult.selectedStores;
        }
        const extractedIndents = Array.isArray(indentResult)
          ? indentResult
          : indentResult?.storeIndents ||
          indentResult?.items ||
          indentResult?.indents ||
          indentResult?.data ||
          null;
        if (Array.isArray(extractedIndents)) {
          storeIndentsData = extractedIndents;
        }
      } catch (indentErr) {
        console.warn('generateProductionPlanStoreIndent note:', indentErr);
      }

      const enrichedAdditionalMaterials = (additionalMaterials || []).map((am, idx) => ({
        ...am,
        ...(payload.additionalMaterials?.[idx] || {}),
        rawMaterialName: am.rawMaterialName || am.materialName || am.itemName || am.name || '',
        materialName: am.materialName || am.rawMaterialName || am.itemName || am.name || '',
        categoryName: am.categoryName || am.rawMaterialCategoryName || am.materialType || '',
        uomSymbol: am.uomSymbol || am.uomName || am.unitName || '',
        unitName: am.unitName || am.uomSymbol || am.uomName || '',
      }));

      notify.success('Step 2 saved. Moving to Material Sourcing & Store Indent.');
      navigate(`/production/plans/${resolvedPlanId || 1}/sourcing`, {
        state: {
          ...state,
          planCode,
          productionDate,
          producingKitchen,
          productionLocationId,
          productionsuboutletId,
          issueStore: selectedStore || matchedStore?.name || initialIssueStore || '',
          issueStoreId: isSubUnitStoreSelected ? stockInLocationId : stockInSubOutletId,
          stockInOrganizationId,
          stockInSubOutletId,
          stockInLocationId,
          storeOptions,
          storeSubLocationIds: stockInLocationId > 0 ? [stockInLocationId] : [0],
          storeSubOutletIds: stockInSubOutletId > 0 ? [stockInSubOutletId] : [0],
          productionPlanId: resolvedPlanId,
          planId: resolvedPlanId,
          id: resolvedPlanId,
          isEdit: true,
          savedPlan: {
            ...savedData,
            id: resolvedPlanId,
            planCode,
            productionDate,
            producingKitchen,
            productionLocationId,
            productionsuboutletId,
            stockInOrganizationId,
            stockInSubOutletId,
            stockInLocationId,
            issueStore: selectedStore || matchedStore?.name || initialIssueStore || '',
            issueStoreId: isSubUnitStoreSelected ? stockInLocationId : stockInSubOutletId,
            organizationId,
            subOutletId,
            items:
              Array.isArray(savedData?.items) && savedData.items.length > 0
                ? savedData.items
                : payload.items,
            removedItems:
              Array.isArray(savedData?.removedItems) && savedData.removedItems.length > 0
                ? savedData.removedItems
                : (payload.removedItems || []),
            additionalMaterials:
              Array.isArray(savedData?.additionalMaterials) &&
                savedData.additionalMaterials.length > 0 &&
                savedData.additionalMaterials.some((m) => m.rawMaterialName || m.materialName)
                ? savedData.additionalMaterials
                : enrichedAdditionalMaterials,
            storeIndents:
              Array.isArray(storeIndentsData) && storeIndentsData.length > 0
                ? storeIndentsData
                : Array.isArray(savedData?.storeIndents)
                  ? savedData.storeIndents
                  : [],
          },
          recipes,
          mealTypeId,
          additionalMaterials: enrichedAdditionalMaterials,
          storeIndents: storeIndentsData,
          selectedStores: indentSelectedStores,
        },
      });
    } catch (err) {
      console.error('Failed to save plan:', err);
      notify.warning('Saved locally. Proceeding to Material Sourcing.');
      const mealTypeId = recipes[0]?.mealTypeId || 1;
      navigate(`/production/plans/${planId}/sourcing`, {
        state: {
          ...state,
          planCode,
          productionDate,
          producingKitchen,
          productionLocationId: Number(productionLocationId || 0),
          productionsuboutletId: Number(productionsuboutletId || 0),
          issueStore: selectedStore || matchedStore?.name || initialIssueStore || '',
          issueStoreId: isSubUnitStoreSelected ? stockInLocationId : stockInSubOutletId,
          stockInOrganizationId,
          stockInSubOutletId,
          stockInLocationId,
          storeOptions,
          recipes,
          additionalMaterials,
          mealTypeId,
        },
      });
    } finally {
      setSaving(false);
    }
  };

  // Selected Shift/Meal Structure Info
  const activeShiftOption = mealStructureOptions.find((o) => o.value === selectedMealStructure);
  const activeMealType =
    selectedMealStructure === 'ALL'
      ? (mealStructureOptions.length > 1 ? 'All Shifts' : (recipes[0]?.mealTypeName || 'All'))
      : activeShiftOption?.label || recipes[0]?.mealTypeName || 'Shift';

  const displayedPlannedPaxSum = filteredRecipes.reduce(
    (sum, r) => sum + (Number(r.actualPax) || 0),
    0
  );

  return (
    <Container>
      <div className="space-y-6 pb-16 pt-2">
        {/* Page Header */}
        <PageHeader
          title="Recipe and Outlet Allocation"
          description=""
          actions={
            <button
              type="button"
              onClick={() => {
                const pId = Number(
                  activePlanId || prefillData?.id || state.productionPlanId || (planId !== '1' ? planId : 0) || 0
                );
                if (pId > 0) {
                  navigate(`/production/plans/edit/${pId}`, {
                    state: { ...state, planId: pId, isEdit: true },
                  });
                } else {
                  navigate('/production/plans/create', { state });
                }
              }}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
          }
        />

        {/* Stepper */}
        <PlanStepper
          currentStep={2}
          onStepClick={(num) => {
            const pId = Number(activePlanId || prefillData?.id || state.productionPlanId || (planId !== '1' ? planId : 0) || 0);
            if (num === 1) {
              if (pId > 0) {
                navigate(`/production/plans/edit/${pId}`, { state: { ...state, planId: pId, isEdit: true } });
              } else {
                navigate('/production/plans/create', {
                  state: {
                    ...state,
                    dayPlan: state.dayPlan || state.selectedPlan || prefillData,
                    items: recipes,
                    additionalMaterials,
                  },
                });
              }
            }
            if (num === 3 && !saving) {
              handleContinue();
            }
          }}
        />

        {/* Shift Header Card with Meal Structure / Shift Dropdown */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
              <UtensilsCrossed size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold text-gray-900">
                  {(() => {
                    const ymd = String(productionDate || '').split('T')[0].split('-').map(Number);
                    const dt =
                      ymd.length === 3 && !ymd.some(Number.isNaN)
                        ? new Date(ymd[0], ymd[1] - 1, ymd[2])
                        : new Date(productionDate);
                    return Number.isNaN(dt.getTime())
                      ? ''
                      : dt.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
                  })()} – {activeMealType} Meal Items
                </h3>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                  DRAFT
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Producing Kitchen: <strong className="text-gray-800">{producingKitchen}</strong> | Showing: <strong className="text-gray-800">{filteredRecipes.length} of {recipes.length} Recipes</strong> | Planned PAX: <strong className="text-[#084E92]">{displayedPlannedPaxSum}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Meal Structure / Shift Filter Dropdown */}
            <div className="flex items-center gap-2">
              <Select
                value={selectedMealStructure}
                onValueChange={(val) => {
                  setSelectedMealStructure(val);
                  const matching = val === 'ALL' ? recipes : recipes.filter((r) => isRecipeInMealStructure(r, val));
                  if (matching.length > 0) {
                    setExpandedRecipeId(matching[0].id);
                  }
                }}
              >
                <SelectTrigger className="w-[190px] h-9 border-[#C3C6D1] rounded-xl bg-white text-xs font-medium">
                  <SelectValue placeholder="All Shifts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL" className="text-xs font-medium">
                    All Shifts ({recipes.length})
                  </SelectItem>
                  {mealStructureOptions.map((opt) => {
                    const count = recipes.filter((r) => isRecipeInMealStructure(r, opt.value)).length;
                    return (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs">
                        {opt.label} ({count})
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <button
              type="button"
              onClick={() => setIsAddCategoryModalOpen(true)}
              title="Add a category to this shift structure (won't affect master structure)"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#084E92] bg-blue-50 border border-blue-200 hover:bg-blue-100 transition cursor-pointer"
            >
              <Plus size={14} />
              Add Category
            </button>
          </div>
        </div>

        {/* Recipe Allocation Table matching Screenshot 2 */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-gray-100 text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                  <th className="py-3 px-3 text-left">Category</th>
                  <th className="py-3 px-3 text-left">Meal Items</th>
                  <th className="py-3 px-3 text-center">Actual Pax</th>
                  <th className="py-3 px-3 text-center">Total Planned Qty</th>
                  <th className="py-3 px-3 text-center">Allocated Qty</th>
                  <th className="py-3 px-3 text-center">Portion</th>
                  <th className="py-3 px-3 text-center">Cost / Portion (₹)</th>
                  <th className="py-3 px-3 text-left">Rate Source</th>
                  <th className="py-3 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredRecipes.length === 0 && visibleCustomCategorySlots.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-gray-400 text-xs">
                      No recipes configured for {activeMealType}.
                    </td>
                  </tr>
                ) : (
                  <>
                    {filteredRecipes.map((recipe) => {
                      const isExpanded = expandedRecipeId === recipe.id;
                      const allocatedQtySum = (recipe.allocations || []).reduce(
                        (sum, a) => sum + (Number(a.allocatedQty) || 0),
                        0
                      );
                      const allocPaxSum = (recipe.allocations || []).reduce(
                        (sum, a) => sum + (Number(a.allocatedPax) || 0),
                        0
                      );
                      const actualPaxNum = Number(recipe.actualPax) || 0;
                      const isPaxExceeded = actualPaxNum > 0 && allocPaxSum > actualPaxNum;

                      return (
                        <React.Fragment key={recipe.id}>
                          <tr
                            className={`transition ${recipe.isAddedFromProduction ||
                              String(recipe.changeType || '').toUpperCase().includes('ADDED')
                              ? 'bg-emerald-50/35 hover:bg-emerald-50/60'
                              : 'hover:bg-slate-50/50'
                              }`}
                          >
                            {/* Category Badge */}
                            <td className="py-3.5 px-3">
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-blue-50 text-[#084E92] border-blue-200">
                                {recipe.recipeCategoryName || 'General'}
                              </span>
                            </td>

                            {/* Recipe Name + Expand Toggle */}
                            <td className="py-3.5 px-3">
                              <button
                                type="button"
                                onClick={() => toggleExpand(recipe.id)}
                                className="group flex items-center gap-2 text-left bg-transparent border-0 p-0 cursor-pointer focus:outline-none"
                                title="Click to view destination allocations"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-gray-900 group-hover:text-[#084E92] transition-colors text-xs">
                                      {recipe.recipeName}
                                    </span>
                                    {(recipe.isAddedFromProduction ||
                                      String(recipe.changeType || '').toUpperCase().includes('ADDED')) && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                                          <PlusCircle size={10} />
                                          Added at Production
                                        </span>
                                      )}
                                  </div>
                                  <span className="text-[10px] text-gray-400">
                                    {isExpanded ? '[-] Hide allocations' : '[+] View allocations'}
                                  </span>
                                </div>
                                <span className="text-slate-400 group-hover:text-[#084E92] ml-1">
                                  {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                </span>
                              </button>
                            </td>

                            {/* Actual Pax */}
                            <td className="py-3.5 px-3 text-center">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={recipe.actualPax ?? ''}
                                onChange={(e) => handlePaxChange(recipe.id, e.target.value)}
                                placeholder="0"
                                className={`w-16 h-7 px-2 text-xs font-semibold text-center bg-white rounded-lg border focus:outline-none ${isPaxExceeded
                                  ? 'border-rose-400 text-rose-600 focus:border-rose-500 ring-1 ring-rose-300'
                                  : 'border-slate-200 text-slate-800 focus:border-[#084E92]'
                                  }`}
                                title={
                                  isPaxExceeded
                                    ? `Actual PAX (${actualPaxNum}) is less than total destination PAX (${allocPaxSum})`
                                    : ''
                                }
                              />
                            </td>

                            {/* Total Planned Qty */}
                            <td className="py-3.5 px-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={recipe.totalPlannedQty ?? ''}
                                  onChange={(e) => handleTotalQtyChange(recipe.id, e.target.value)}
                                  placeholder="0"
                                  className="w-16 h-7 px-2 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                                />
                                <span className="text-[11px] font-medium text-slate-500">
                                  {recipe.unitName}
                                </span>
                                {recipe.loadingCosting && (
                                  <Loader2 size={12} className="animate-spin text-[#084E92] shrink-0" />
                                )}
                              </div>
                            </td>

                            {/* Allocated Qty */}
                            <td className="py-3.5 px-3 text-center">
                              <span className="text-xs font-bold text-slate-800">
                                {allocatedQtySum.toFixed(2)} {recipe.unitName}
                              </span>
                            </td>

                            {/* Portion Size */}
                            <td className="py-3.5 px-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={recipe.portionSize}
                                  onChange={(e) => handlePortionChange(recipe.id, e.target.value)}
                                  className="w-14 h-7 px-1.5 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                                />
                                <span className="text-[11px] font-medium text-slate-500">
                                  {recipe.portionUnitName}
                                </span>
                              </div>
                            </td>

                            {/* Cost / Portion */}
                            <td className="py-3.5 px-3 text-center font-semibold text-slate-800">
                              ₹{Number(recipe.costPerPortion || 0).toFixed(2)}
                            </td>

                            {/* Rate Source */}
                            <td className="py-3.5 px-3">
                              <select
                                value={recipe.rateSource}
                                onChange={(e) => handleRateSourceChange(recipe.id, e.target.value)}
                                className="h-7 px-2 text-[11px] font-medium text-slate-700 bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                              >
                                {RATE_SOURCES.map((s) => (
                                  <option key={s.value} value={s.value}>
                                    {s.label}
                                  </option>
                                ))}
                              </select>
                            </td>

                            {/* Actions */}
                            <td className="py-3.5 px-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenCategoryRecipeModal(recipe, 'edit')}
                                  className="p-1 text-slate-500 hover:text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer"
                                  title={`Edit recipes in ${recipe.recipeCategoryName || 'General'}`}
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSnapshotRecipe(recipe);
                                    setIsSnapshotOpen(true);
                                  }}
                                  className="p-1 text-slate-500 hover:text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer"
                                  title="View Recipe Details & Snapshot"
                                >
                                  <Eye size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecipe(recipe.id)}
                                  className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                                  title="Remove Recipe"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Expandable Per-Outlet Splits Table (Destination Allocations Only) */}
                          {isExpanded && (
                            <tr className="bg-slate-50/50">
                              <td colSpan={9} className="px-4 py-3.5 border-b border-gray-100">
                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between text-xs font-bold text-[#084E92] flex-wrap gap-2">
                                    <span className="flex items-center gap-1.5">
                                      Destination Splits for {recipe.recipeName}
                                    </span>
                                    <div className="flex items-center gap-3 text-[11px]">
                                      <span className={isPaxExceeded ? 'text-rose-600 font-bold' : 'text-gray-500 font-normal'}>
                                        Total Planned PAX:{' '}
                                        <strong className={isPaxExceeded ? 'text-rose-600 font-bold' : 'text-gray-800'}>
                                          {allocPaxSum} / {actualPaxNum}
                                        </strong>
                                      </span>
                                      <span className="text-gray-500 font-normal">
                                        Total Split Quantity:{' '}
                                        <strong className="text-gray-800">
                                          {allocatedQtySum.toFixed(2)} {recipe.unitName}
                                        </strong>
                                      </span>
                                    </div>
                                  </div>

                                  {isPaxExceeded && (
                                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center justify-between">
                                      <span>
                                        ⚠️ Actual PAX ({actualPaxNum}) is less than total planned PAX in destinations ({allocPaxSum}).
                                      </span>
                                    </div>
                                  )}

                                  <div className="bg-white border border-gray-200/80 rounded-xl overflow-hidden">
                                    {(recipe.allocations || []).length === 0 ? (
                                      <div className="p-4 text-center text-xs text-slate-400">
                                        No destination allocations for this item.
                                      </div>
                                    ) : (
                                      <table className="w-full text-xs">
                                        <thead>
                                          <tr className="bg-slate-50 text-[10px] font-bold text-gray-400 uppercase border-b border-gray-100">
                                            <th className="py-2 px-3 text-left">Destination Outlet</th>
                                            <th className="py-2 px-3 text-left">Sub-Unit</th>
                                            <th className="py-2 px-3 text-center">Planned PAX</th>
                                            <th className="py-2 px-3 text-center">Planned Quantity</th>
                                            <th className="py-2 px-3 text-center">Transfer Required</th>
                                            <th className="py-2 px-3 text-center">Action</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                          {(() => {
                                            const defaultAllocIdx = findDefaultAllocationIndex(
                                              recipe.allocations,
                                              organizationId,
                                              subOutletId
                                            );
                                            return (recipe.allocations || []).map((alloc, allocIdx) => {
                                              const isDefaultAllocRow =
                                                allocIdx === defaultAllocIdx ||
                                                (recipe.allocations || []).length <= 1;
                                              return (
                                            <tr key={alloc.id} className="hover:bg-slate-50/50">
                                              <td className="py-2.5 px-3 font-semibold text-gray-900">
                                                {alloc.destinationOrganizationName || alloc.destinationSubOutletName || 'Outlet'}
                                              </td>
                                              <td className="py-2.5 px-3 text-gray-500">
                                                {alloc.destinationSubOutletName ||
                                                  (alloc.destinationLocationName &&
                                                    alloc.destinationLocationName !== 'Main Kitchen'
                                                    ? alloc.destinationLocationName
                                                    : '') ||
                                                  '-'}
                                              </td>
                                              <td className="py-2.5 px-3 text-center">
                                                <input
                                                  type="text"
                                                  inputMode="numeric"
                                                  disabled={isDefaultAllocRow}
                                                  value={alloc.allocatedPax ?? ''}
                                                  onChange={(e) =>
                                                    handleAllocPaxChange(recipe.id, alloc.id, e.target.value)
                                                  }
                                                  title={
                                                    isDefaultAllocRow
                                                      ? 'Default unit planned PAX is auto-calculated (Actual PAX minus sum of other units)'
                                                      : undefined
                                                  }
                                                  placeholder="0"
                                                  className={`w-16 h-6 px-1 text-center border rounded text-xs font-semibold focus:outline-none disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed ${isPaxExceeded
                                                    ? 'border-rose-300 text-rose-600 focus:border-rose-500'
                                                    : 'border-slate-200 text-gray-800 focus:border-[#084E92]'
                                                    }`}
                                                />
                                              </td>
                                              <td className="py-2.5 px-3 text-center font-bold text-gray-900">
                                                <div className="flex items-center justify-center gap-1">
                                                  <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={alloc.allocatedQty ?? ''}
                                                    onChange={(e) =>
                                                      handleAllocQtyChange(recipe.id, alloc.id, e.target.value)
                                                    }
                                                    placeholder="0"
                                                    className="w-16 h-6 px-1 text-center border border-slate-200 rounded text-xs font-semibold focus:border-[#084E92] focus:outline-none"
                                                  />
                                                  <span className="text-[10px] text-gray-500">{alloc.portionUnitName}</span>
                                                  {alloc.loadingCost && (
                                                    <Loader2 size={12} className="animate-spin text-[#084E92] shrink-0" />
                                                  )}
                                                </div>
                                              </td>
                                              <td className="py-2.5 px-3 text-center">
                                                <label className="relative inline-flex items-center cursor-pointer">
                                                  <input
                                                    type="checkbox"
                                                    checked={alloc.requiresTransfer}
                                                    onChange={() => toggleAllocTransfer(recipe.id, alloc.id)}
                                                    className="sr-only peer"
                                                  />
                                                  <div className="w-7 h-3.5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#084E92]" />
                                                </label>
                                              </td>
                                              <td className="py-2.5 px-3 text-center">
                                                <button
                                                  type="button"
                                                  disabled={isDefaultAllocRow}
                                                  onClick={() => handleDeleteAlloc(recipe.id, alloc.id)}
                                                  className={`p-1 rounded-md transition ${isDefaultAllocRow
                                                    ? 'text-slate-300 cursor-not-allowed'
                                                    : 'text-red-300 hover:text-red-700 cursor-pointer hover:bg-rose-50'
                                                    }`}
                                                  title={
                                                    isDefaultAllocRow
                                                      ? 'Default destination for this production plan cannot be deleted'
                                                      : 'Delete Destination'
                                                  }
                                                >
                                                  <Trash2 size={13} />
                                                </button>
                                              </td>
                                            </tr>
                                              );
                                            });
                                          })()}
                                        </tbody>
                                      </table>
                                    )}
                                  </div>

                                  {/* Raw Material Brands (recipe + captain recipe raw materials) */}
                                  {((recipe.rawMaterials || []).length > 0 ||
                                    (recipe.captainRecipes || []).some((cr) => (cr.rawMaterials || []).length > 0)) && (
                                      <div className="space-y-1.5">
                                        <div className="text-xs font-bold text-[#084E92]">
                                          Raw Material Brands for {recipe.recipeName}
                                        </div>
                                        <div className="bg-white border border-gray-200/80 rounded-xl overflow-hidden">
                                          <table className="w-full text-xs">
                                            <thead>
                                              <tr className="bg-slate-50 text-[10px] font-bold text-gray-400 uppercase border-b border-gray-100">
                                                <th className="py-2 px-3 text-left">Raw Material</th>
                                                <th className="py-2 px-3 text-center">Required Qty</th>
                                                <th className="py-2 px-3 text-left">Brand</th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                              {[
                                                ...(recipe.rawMaterials || []).map((rm, rmIdx) => ({
                                                  rm,
                                                  rmIdx,
                                                  captainIdx: null,
                                                  captainName: '',
                                                })),
                                                ...(recipe.captainRecipes || []).flatMap((cr, crIdx) =>
                                                  (cr.rawMaterials || []).map((rm, rmIdx) => ({
                                                    rm,
                                                    rmIdx,
                                                    captainIdx: crIdx,
                                                    captainName: cr.captainRecipeName || 'Captain Recipe',
                                                  }))
                                                ),
                                              ].map(({ rm, rmIdx, captainIdx, captainName }) => {
                                                const rmUnit = getShortUnit(rm.uomSymbol || rm.uomName || rm.unitName || '');
                                                return (
                                                  <tr
                                                    key={`brand-${captainIdx ?? 'r'}-${rmIdx}-${rm.rawMaterialId || rm.id || ''}`}
                                                    className="hover:bg-slate-50/50 align-top"
                                                  >
                                                    <td className="py-2.5 px-3">
                                                      <span className="font-semibold text-gray-900 block">
                                                        {rm.rawMaterialName || rm.name || '—'}
                                                      </span>
                                                      {captainName && (
                                                        <span className="text-[10px] text-gray-400">{captainName}</span>
                                                      )}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-center text-gray-800">
                                                      {Number(rm.requiredQty || 0).toFixed(3)} {rmUnit}
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                      {renderBrandControl(
                                                        rm,
                                                        (patchFn) =>
                                                          updateRecipeRawMaterialBrand(recipe.id, captainIdx, rmIdx, patchFn),
                                                        rmUnit
                                                      )}
                                                    </td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      </div>
                                    )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                    {visibleCustomCategorySlots.map((cs) => (
                      <tr key={cs.id} className="hover:bg-slate-50/50 bg-slate-50/20">
                        <td className="py-3.5 px-3">
                          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-blue-50 text-[#084E92] border-blue-200">
                            {cs.slotName || cs.categoryName}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-slate-400 italic whitespace-nowrap">
                          Not Added
                        </td>
                        <td className="py-3.5 px-3 text-center text-slate-400">-</td>
                        <td className="py-3.5 px-3 text-center text-slate-400">-</td>
                        <td className="py-3.5 px-3 text-center text-slate-400">-</td>
                        <td className="py-3.5 px-3 text-center text-slate-400">-</td>
                        <td className="py-3.5 px-3 text-center text-slate-400">-</td>
                        <td className="py-3.5 px-3 text-slate-400">-</td>
                        <td className="py-3.5 px-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenCategoryRecipeModal({
                                  recipeCategoryId: cs.kitchenMenuCategoryId,
                                  kitchenMenuCategoryId: cs.kitchenMenuCategoryId,
                                  recipeCategoryName: cs.slotName || cs.categoryName,
                                  mealTypeId: cs.mealTypeId,
                                  mealTypeName: cs.mealTypeName,
                                  mealStructureDetailId: 0,
                                  mealSlotId: 0,
                                }, 'add')
                              }
                              className="p-1 text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer"
                              title={`Add recipe in ${cs.slotName || cs.categoryName}`}
                            >
                              <Plus size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomCategorySlot(cs.id)}
                              className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title={`Remove category ${cs.slotName || cs.categoryName}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Deleted in Production Recipes (Audit Visibility) */}
        {removedRecipes.length > 0 && (
          <div className="bg-rose-50/40 border border-rose-200 rounded-2xl p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <Trash2 size={14} />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-rose-800 uppercase tracking-wider">
                    Deleted from Production
                  </h4>
                  <p className="text-[11px] text-rose-600">
                    Recipes from the original Menu Plan that have been deleted in this Production Plan.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {removedRecipes.map((rem, rIdx) => (
                <div
                  key={rem.id ?? `rem-${rIdx}`}
                  className="flex flex-col gap-1.5 bg-white border border-rose-200/80 border-l-4 border-l-rose-500 rounded-xl px-3.5 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-bold text-rose-900/80 line-through">
                        {rem.recipeName || 'Unnamed Recipe'}
                      </span>
                      {rem.recipeCategoryName && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {rem.recipeCategoryName}
                        </span>
                      )}
                      {rem.mealSlotName && (
                        <span className="text-[11px] text-slate-500">
                          Slot: <strong className="text-slate-700">{rem.mealSlotName}</strong>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 shrink-0">
                      <span>
                        Menu Plan PAX:{' '}
                        <strong className="text-slate-800">{rem.menuPlanPax ?? '—'}</strong>
                      </span>
                      <span>
                        Menu Plan Qty:{' '}
                        <strong className="text-slate-800">
                          {rem.menuPlanQty ?? '—'} {rem.unitSymbol || rem.unitName || ''}
                        </strong>
                      </span>
                      {rem.removedByName && (
                        <span>
                          By: <strong className="text-slate-800">{rem.removedByName}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                  {rem.removalRemarks && (
                    <div className="pt-1 border-t border-rose-100 text-[11px] text-rose-700">
                      <span className="font-semibold">Removal Remarks:</span> {rem.removalRemarks}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Single Unified Additional Materials Section (Buffer RM, Consumables, Capital Goods) */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                <Package size={20} />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 flex-wrap">
                  <span>Additional Raw Materials & Consumables</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#084E92] border border-blue-200">
                    {additionalMaterials.length} Items
                  </span>
                </h4>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  By default, full quantity is allocated to <strong className="text-gray-700">{organizationName}{subOutletName ? ` • ${subOutletName}` : ''}</strong>. Click any material to split across destinations.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 flex-nowrap">
              {/* Global Shift Selection (applies to all additional raw materials after confirmation) */}
              {mealStructureOptions.length > 0 && (
                <Select
                  value={selectedAdditionalShift}
                  onValueChange={(val) => {
                    const chosenOpt = mealStructureOptions.find((o) => o.value === val);
                    if (!chosenOpt) return;
                    if (additionalMaterials.length === 0) {
                      setSelectedAdditionalShift(val);
                      setNewMatShift(val);
                      return;
                    }
                    setPendingGlobalShift(chosenOpt);
                  }}
                >
                  <SelectTrigger className="w-[180px] h-9 border-[#C3C6D1] rounded-xl bg-white text-xs font-medium shrink-0">
                    <SelectValue placeholder="Select Shift" />
                  </SelectTrigger>
                  <SelectContent>
                    {mealStructureOptions.map((opt) => {
                      const count = additionalMaterials.filter((m) =>
                        isAdditionalMatInShift(m, opt.value)
                      ).length;
                      return (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs">
                          {opt.label} ({count})
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!showAddMaterial) {
                    setNewMatShift(
                      selectedAdditionalShift || mealStructureOptions[0]?.value || ''
                    );
                  }
                  setShowAddMaterial(!showAddMaterial);
                }}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus size={14} />
                Add Material / Consumable
              </button>
            </div>
          </div>

          {/* Add Material Input Form */}
          {showAddMaterial && (
            <div className="p-4 bg-slate-50/90 border border-slate-200 rounded-2xl shadow-xs space-y-3.5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                <div className="text-xs font-bold text-gray-800 flex items-center gap-2">
                  <div className="p-1 rounded-md bg-[#084E92]/10 text-[#084E92]">
                    <Sparkles size={13} />
                  </div>
                  <span>Add Material, Consumable or Disposable</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddMaterial(false)}
                  className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-slate-200/50 transition cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Row 1: Material Type, Category Filter, Item Name */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                {/* Material Category Type Dropdown */}
                <div className="sm:col-span-3">
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Material Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={newMatType}
                    onChange={(e) => handleMaterialTypeChange(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none"
                  >
                    {categoryTypes.map((t) => (
                      <option key={t.id || t.name} value={t.name}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Multi-select Category Filter Dropdown with All Categories option */}
                <div className="sm:col-span-4">
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Category Filter
                  </label>
                  <MultiSelectFilter
                    options={distinctCategories.map((c) => ({
                      value: String(c.id || c.name),
                      label: c.name,
                    }))}
                    selected={selectedCategoryIds}
                    onChange={(newIds) => {
                      setSelectedCategoryIds(newIds);
                      setMaterialSearch('');
                      materialSearchRef.current = '';
                      setNewMatName('');
                      setNewMatId(0);
                      setNewMatUnitId(0);
                    }}
                    loading={loadingMaterials}
                    placeholder="Select categories..."
                    loadingPlaceholder="Loading categories..."
                    allLabel="All Categories"
                    allSelectedLabel={`All Categories (${distinctCategories.length})`}
                    emptyText="No categories found."
                    fallbackLabelPrefix="Category"
                    className="h-9! rounded-lg! border-slate-200!"
                  />
                </div>

                {/* Material Item Selector with SearchableSelect (paginated when All Categories is selected) */}
                <div className="sm:col-span-5">
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Item Name <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    value={newMatName}
                    loading={loadingCategoryRM}
                    disabled={
                      selectedCategoryIds.length === 0 &&
                      String(newMatType || '').toLowerCase().includes('raw')
                    }
                    hasMore={isAllCategoriesSelected && hasMoreMaterials}
                    loadingMore={loadingMoreMaterials}
                    onLoadMore={handleLoadMoreMaterials}
                    onSearch={isAllCategoriesSelected ? handleMaterialSearch : undefined}
                    onChange={(e) => handleMaterialNameChange(e.target.value)}
                    options={currentAvailableItems.map((item) => {
                      const itemUomId = Number(
                        item.uomId ||
                        item.unitId ||
                        item.unit?.id ||
                        (typeof item.unit === 'number' ? item.unit : 0) ||
                        0
                      );
                      const resolvedUom =
                        item.explicitUomName ||
                        (itemUomId > 0 ? getUnitNameById(itemUomId) : '') ||
                        item.uomName ||
                        item.unitName ||
                        '';
                      const displayName = item.rawMaterialName || item.name || item.materialName;
                      return {
                        value: displayName,
                        label: `${displayName}${resolvedUom ? ` (${resolvedUom})` : ''}`,
                      };
                    })}
                    placeholder={
                      selectedCategoryIds.length === 0 &&
                        String(newMatType || '').toLowerCase().includes('raw')
                        ? 'Select category or All Categories first...'
                        : loadingCategoryRM
                          ? 'Loading items...'
                          : `Select ${newMatType}...`
                    }
                    className="h-9"
                  />
                </div>
              </div>

              {/* Row 2: Shift (No All Shifts), Quantity and Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end pt-1">
                <div className="sm:col-span-4">
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Shift <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={
                      newMatShift ||
                      selectedAdditionalShift ||
                      mealStructureOptions[0]?.value ||
                      ''
                    }
                    onChange={(e) => setNewMatShift(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none"
                  >
                    {mealStructureOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Quantity <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Qty"
                      value={newMatQty}
                      onChange={(e) => setNewMatQty(e.target.value)}
                      className="w-full h-9 pl-3 pr-14 rounded-lg border border-slate-200 bg-white text-xs font-semibold focus:border-[#084E92] focus:outline-none"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-500 bg-slate-100 px-1.5 py-0.5 rounded">
                      {newMatUom || 'Pcs'}
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddMaterial(false);
                      setNewMatName('');
                      setNewMatQty('');
                    }}
                    className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-gray-600 hover:bg-slate-100 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleAddMaterialItem}
                    className="h-9 px-5 bg-[#084E92] text-white text-xs font-semibold rounded-lg hover:bg-[#063c70] transition shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    Add Material
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Table of Added Additional Materials */}
          {additionalMaterials.length === 0 ? (
            <div className="pt-5 pb-2 text-center text-xs text-gray-400 border-t border-gray-100">
              No additional materials added yet.
            </div>
          ) : (
            <div className="border-t border-gray-100 pt-2 overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-gray-100 text-[10px] font-bold uppercase text-slate-400">
                    <th className="py-2.5 px-3">Material Name</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Shift</th>
                    <th className="py-2.5 px-3">Brand</th>
                    <th className="py-2.5 px-3 text-center">Total Qty</th>
                    <th className="py-2.5 px-3 text-center">Allocated Qty</th>
                    <th className="py-2.5 px-3 text-center w-12">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {additionalMaterials.map((mat, actualIdx) => {
                    const matKey = getAdditionalMatKey(mat, actualIdx);
                    const isMatExpanded = expandedAdditionalMatKey === matKey;
                    const matchedRm =
                      Number(mat.rawMaterialId || 0) > 0
                        ? allRawMaterials.find(
                          (rm) => Number(rm.rawMaterialId || rm.id) === Number(mat.rawMaterialId)
                        )
                        : null;
                    const resolvedName =
                      mat.materialName ||
                      mat.rawMaterialName ||
                      mat.itemName ||
                      mat.name ||
                      matchedRm?.rawMaterialName ||
                      matchedRm?.name ||
                      '—';
                    const resolvedUomId = Number(mat.uomId || mat.unitId || 0);
                    const matchedUnit =
                      resolvedUomId > 0
                        ? allUnits.find(
                          (u) => Number(u.id || u.unitId || u.uomId) === resolvedUomId
                        )
                        : null;
                    const resolvedUnit =
                      mat.unitName ||
                      mat.uomSymbol ||
                      mat.uomName ||
                      matchedUnit?.symbolEnglish ||
                      matchedUnit?.nameEnglish ||
                      matchedUnit?.name ||
                      matchedRm?.uomName ||
                      matchedRm?.unitName ||
                      '—';
                    const shiftLabel =
                      mat.mealTypeName ||
                      mat.mealStructureName ||
                      mealStructureOptions.find((o) => isAdditionalMatInShift(mat, o.value))?.label ||
                      'Shift';
                    const currentMatShiftValue =
                      (mat.shiftValue && mealStructureOptions.some((o) => o.value === mat.shiftValue)
                        ? mat.shiftValue
                        : mealStructureOptions.find((o) => isAdditionalMatInShift(mat, o.value))?.value) ||
                      mealStructureOptions[0]?.value ||
                      '';
                    const matAllocs = mat.allocations || [];
                    const matAllocQtySum = matAllocs.reduce(
                      (sum, a) => sum + (Number(a.allocatedQty) || 0),
                      0
                    );
                    const matTotalQty = Number(mat.requiredQty ?? mat.quantity) || 0;
                    const isMatQtyExceeded =
                      matTotalQty > 0 && matAllocQtySum - matTotalQty > 0.001;
                    const remainingMatQty = Math.max(
                      0,
                      Number((matTotalQty - matAllocQtySum).toFixed(3))
                    );

                    return (
                      <React.Fragment key={matKey}>
                        <tr className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAdditionalMatKey((prev) =>
                                  prev === matKey ? null : matKey
                                )
                              }
                              className="group flex items-center gap-2 text-left bg-transparent border-0 p-0 cursor-pointer focus:outline-none"
                              title="Click to view destination allocations"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-gray-900 group-hover:text-[#084E92] transition-colors block text-xs">
                                  {resolvedName}
                                </span>
                                <span className="text-[10px] text-gray-400">
                                  {isMatExpanded ? '[-] Hide allocations' : '[+] View allocations'}
                                </span>
                              </div>
                              <span className="text-slate-400 group-hover:text-[#084E92] ml-1">
                                {isMatExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                              </span>
                            </button>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`text-[11px] font-semibold ${mat.materialSource === 'CONSUMABLE'
                                ? 'text-amber-700'
                                : mat.materialSource === 'CAPITAL_GOODS'
                                  ? 'text-purple-700'
                                  : 'text-[#084E92]'
                                }`}
                            >
                              {mat.materialType || (mat.materialSource === 'CONSUMABLE' ? 'Consumable' : 'Raw Material')}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            {mealStructureOptions.length > 0 ? (
                              <select
                                value={currentMatShiftValue}
                                onChange={(e) => handleAdditionalShiftChange(matKey, e.target.value)}
                                aria-label={`Select shift for ${resolvedName}`}
                                className="h-7 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 focus:border-[#084E92] focus:outline-none cursor-pointer"
                              >
                                {mealStructureOptions.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                {shiftLabel}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            {Number(mat.rawMaterialId || 0) > 0
                              ? renderBrandControl(
                                mat,
                                (patchFn) => updateAdditionalMaterialBrand(matKey, patchFn),
                                resolvedUnit !== '—' ? resolvedUnit : ''
                              )
                              : <span className="text-[11px] text-slate-400">—</span>}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={mat.quantity ?? ''}
                                onChange={(e) => handleAdditionalTotalQtyChange(matKey, e.target.value)}
                                placeholder="0"
                                className={`w-16 h-7 px-2 text-xs font-semibold text-center bg-white rounded-lg border focus:outline-none ${isMatQtyExceeded
                                  ? 'border-rose-400 text-rose-600 focus:border-rose-500 ring-1 ring-rose-300'
                                  : 'border-slate-200 text-slate-800 focus:border-[#084E92]'
                                  }`}
                              />
                              <span className="text-[11px] font-medium text-slate-500">
                                {resolvedUnit}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`text-xs font-bold ${isMatQtyExceeded ? 'text-rose-600' : 'text-slate-800'}`}
                            >
                              {Number.isInteger(matAllocQtySum)
                                ? matAllocQtySum
                                : matAllocQtySum.toFixed(2)}{' '}
                              {resolvedUnit}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveMaterialItem(matKey)}
                              className="p-1 text-gray-400 hover:text-rose-500 transition cursor-pointer"
                              title="Remove Material"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>

                        {isMatExpanded && (
                          <tr className="bg-slate-50/50">
                            <td colSpan={7} className="px-4 py-3.5 border-b border-gray-100">
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between text-xs font-bold text-[#084E92] flex-wrap gap-2">
                                  <span className="flex items-center gap-1.5">
                                    Destination Splits for {resolvedName}
                                  </span>
                                  <div className="flex items-center gap-3 text-[11px]">
                                    <span className={isMatQtyExceeded ? 'text-rose-600 font-bold' : 'text-gray-500 font-normal'}>
                                      Total Split Quantity:{' '}
                                      <strong className={isMatQtyExceeded ? 'text-rose-600 font-bold' : 'text-gray-800'}>
                                        {Number.isInteger(matAllocQtySum) ? matAllocQtySum : matAllocQtySum.toFixed(2)} / {matTotalQty} {resolvedUnit}
                                      </strong>
                                    </span>
                                    <span className="text-gray-500 font-normal">
                                      Rem:{' '}
                                      <strong className="text-gray-800">
                                        {remainingMatQty} {resolvedUnit}
                                      </strong>
                                    </span>
                                  </div>
                                </div>

                                {isMatQtyExceeded && (
                                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                                    ⚠️ Total Quantity ({matTotalQty} {resolvedUnit}) is less than total allocated quantity in destinations ({matAllocQtySum} {resolvedUnit}).
                                  </div>
                                )}

                                <div className="bg-white border border-gray-200/80 rounded-xl overflow-hidden">
                                  {matAllocs.length === 0 ? (
                                    <div className="p-4 text-center text-xs text-slate-400">
                                      No destination allocations for this material.
                                    </div>
                                  ) : (
                                    <table className="w-full text-xs">
                                      <thead>
                                        <tr className="bg-slate-50 text-[10px] font-bold text-gray-400 uppercase border-b border-gray-100">
                                          <th className="py-2 px-3 text-left">Destination Outlet</th>
                                          <th className="py-2 px-3 text-left">Sub-Unit</th>
                                          <th className="py-2 px-3 text-center">Allocated Quantity</th>
                                          <th className="py-2 px-3 text-center">Transfer Required</th>
                                          <th className="py-2 px-3 text-center">Action</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-100">
                                        {matAllocs.map((alloc) => {
                                          const isCreation = isCreationUnitDest(
                                            alloc,
                                            organizationId,
                                            subOutletId
                                          );
                                          return (
                                            <tr key={alloc.id} className="hover:bg-slate-50/50">
                                              <td className="py-2.5 px-3 font-semibold text-gray-900">
                                                <div className="flex items-center gap-1.5">
                                                  <span>
                                                    {alloc.destinationOrganizationName ||
                                                      alloc.destinationSubOutletName ||
                                                      'Outlet'}
                                                  </span>
                                                  {isCreation && (
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-50 text-[#084E92] border border-blue-200">
                                                      Default Unit
                                                    </span>
                                                  )}
                                                </div>
                                              </td>
                                              <td className="py-2.5 px-3 text-gray-500">
                                                {alloc.destinationSubOutletName ||
                                                  (alloc.destinationLocationName &&
                                                    alloc.destinationLocationName !== 'Main Kitchen'
                                                    ? alloc.destinationLocationName
                                                    : '') ||
                                                  '-'}
                                              </td>
                                              <td className="py-2.5 px-3 text-center font-bold text-gray-900">
                                                <div className="flex items-center justify-center gap-1">
                                                  <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={alloc.allocatedQty ?? ''}
                                                    onChange={(e) =>
                                                      handleAdditionalAllocQtyChange(
                                                        matKey,
                                                        alloc.id,
                                                        e.target.value
                                                      )
                                                    }
                                                    placeholder="0"
                                                    className={`w-20 h-6 px-1.5 text-center border rounded text-xs font-semibold focus:outline-none ${isMatQtyExceeded
                                                      ? 'border-rose-300 text-rose-600 focus:border-rose-500'
                                                      : 'border-slate-200 text-gray-800 focus:border-[#084E92]'
                                                      }`}
                                                  />
                                                  <span className="text-[10px] text-gray-500">
                                                    {resolvedUnit}
                                                  </span>
                                                </div>
                                              </td>
                                              <td className="py-2.5 px-3 text-center">
                                                <label className="relative inline-flex items-center cursor-pointer">
                                                  <input
                                                    type="checkbox"
                                                    checked={Boolean(alloc.requiresTransfer)}
                                                    onChange={() =>
                                                      toggleAdditionalAllocTransfer(matKey, alloc.id)
                                                    }
                                                    className="sr-only peer"
                                                  />
                                                  <div className="w-7 h-3.5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[1px] after:left-[1px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#084E92]" />
                                                </label>
                                              </td>
                                              <td className="py-2.5 px-3 text-center">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleDeleteAdditionalAlloc(matKey, alloc.id)
                                                  }
                                                  className="text-red-300 hover:text-red-700 cursor-pointer p-1 rounded-md transition hover:bg-rose-50"
                                                  title="Delete Destination"
                                                >
                                                  <Trash2 size={13} />
                                                </button>
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gray-200">
          <button
            type="button"
            onClick={() => {
              const pId = Number(activePlanId || prefillData?.id || state.productionPlanId || (planId !== '1' ? planId : 0) || 0);
              if (pId > 0) {
                navigate(`/production/plans/edit/${pId}`, { state: { ...state, planId: pId, isEdit: true } });
              } else {
                navigate('/production/plans/create', { state });
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 transition cursor-pointer"
          >
            <ArrowLeft size={14} />
            Back to General Setup
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#084E92] text-xs font-semibold text-[#084E92] bg-white hover:bg-blue-50/60 transition cursor-pointer"
            >
              <Save size={14} />
              Save Draft
            </button>
            <button
              type="button"
              onClick={handleContinue}
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Production Plan & Continue'}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Right Drawer Recipe Snapshot */}
      {isSnapshotOpen && activeSnapshotRecipe && (
        <RightDrawerRecipeSnapshot
          isOpen={isSnapshotOpen}
          onClose={() => {
            setIsSnapshotOpen(false);
            setSelectedSnapshotRecipe(null);
          }}
          item={{
            ...activeSnapshotRecipe,
            id: activeSnapshotRecipe.kitchenMenuItemId || activeSnapshotRecipe.id,
            itemName: activeSnapshotRecipe.recipeName || activeSnapshotRecipe.itemName,
            categoryName: activeSnapshotRecipe.recipeCategoryName || activeSnapshotRecipe.categoryName,
            rawMaterials: activeSnapshotRecipe.rawMaterials || [],
          }}
          unitId={organizationId}
          subUnitId={subOutletId}
          unitName={organizationName}
          subUnitName={matchedStore?.name || ''}
          targetPax={Number(activeSnapshotRecipe.actualPax || activeSnapshotRecipe.plannedPax || 1)}
          productionPlanId={Number(prefillData?.id || state.selectedPlan?.id || state.productionPlanId || 0)}
          productionPlanContext={
            activePlanId > 0
              ? {
                productionPlanId: activePlanId,
                productionPlanItemId: Number(
                  activeSnapshotRecipe.productionPlanItemId || activeSnapshotRecipe.rawId || 0
                ),
              }
              : null
          }
          showBrand
          onUpdateRecipeRawMaterials={handleUpdateRecipeRawMaterials}
          categoryTypes={categoryTypes}
          allRawMaterials={allRawMaterials}
          materialsByType={materialsByType}
        />
      )}
      {/* Category-Wise Add / Edit Recipe Modal */}
      <AddKitchenItemModal
        isOpen={Boolean(categoryAddModal)}
        onClose={() => setCategoryAddModal(null)}
        onSaveSlotRecipes={({ chosenItems, mode }) =>
          handleSaveCategoryRecipes({
            chosenItems,
            modalState: categoryAddModal,
            mode,
          })
        }
        slots={categoryModalSlots}
        unitId={organizationId}
        subUnitId={subOutletId}
        activeShift={categoryModalActiveShift}
        preselectedSlotDetailId={categoryAddModal?.preselectedSlotKey || null}
        initialSelectedMenuItemIds={categoryAddModal?.initialSelectedMenuItemIds || EMPTY_ARRAY}
        initialSelectedItems={categoryAddModal?.initialSelectedItems || EMPTY_ARRAY}
        mode={categoryAddModal?.mode || 'add'}
        excludeMenuItemIds={categoryModalExcludedIds}
      />

      <AddStructureCategoryModal
        isOpen={isAddCategoryModalOpen}
        onClose={() => setIsAddCategoryModalOpen(false)}
        onConfirm={handleAddCategoryForProduction}
        shiftLabel={activeMealType}
        existingSlots={existingStructureSlotsForProduction}
        shiftOptions={mealStructureOptions}
        defaultShiftValue={
          selectedMealStructure !== 'ALL'
            ? selectedMealStructure
            : mealStructureOptions[0]?.value || ''
        }
      />

      {/* Mandatory Remarks Modal for Removing Recipe(s) */}
      {pendingRecipeRemoval && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-100 shadow-2xl p-6 space-y-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-recipe-remarks-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Trash2 size={18} />
                </div>
                <div className="space-y-1">
                  <h3 id="remove-recipe-remarks-title" className="text-sm font-bold text-slate-900">
                    Remove Recipe from Production Plan
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {pendingRecipeRemoval.type === 'single' ? (
                      <>
                        Please provide mandatory remarks for removing{' '}
                        <strong className="text-slate-900">
                          {pendingRecipeRemoval.recipe?.recipeName || 'this recipe'}
                        </strong>
                        .
                      </>
                    ) : (
                      <>
                        Please provide mandatory remarks for removing{' '}
                        <strong className="text-slate-900">
                          {pendingRecipeRemoval.removedItemsToConfirm?.length} recipe
                          {pendingRecipeRemoval.removedItemsToConfirm?.length === 1 ? '' : 's'}
                        </strong>{' '}
                        from <strong className="text-slate-900">{pendingRecipeRemoval.categoryName}</strong>.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingRecipeRemoval(null);
                  setRemovalRemarksInput('');
                  setRemovalRemarksError('');
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                aria-label="Close removal confirmation"
              >
                <X size={16} />
              </button>
            </div>

            {pendingRecipeRemoval.type === 'category_edit' &&
              pendingRecipeRemoval.removedItemsToConfirm?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-rose-50/70 border border-rose-100 max-h-24 overflow-y-auto">
                  {pendingRecipeRemoval.removedItemsToConfirm.map((item, idx) => (
                    <span
                      key={item.id ?? idx}
                      className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white text-rose-700 border border-rose-200"
                    >
                      {item.recipeName}
                    </span>
                  ))}
                </div>
              )}

            <div className="space-y-1.5">
              <label
                htmlFor="recipe-removal-remarks"
                className="block text-xs font-semibold text-slate-700"
              >
                Removal Remarks <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="recipe-removal-remarks"
                rows={3}
                value={removalRemarksInput}
                onChange={(e) => {
                  setRemovalRemarksInput(e.target.value);
                  if (removalRemarksError && e.target.value.trim()) {
                    setRemovalRemarksError('');
                  }
                }}
                placeholder="Enter reason for removing this recipe..."
                autoFocus
                className={`w-full px-3 py-2 text-xs rounded-xl border bg-white focus:outline-none transition resize-none ${removalRemarksError
                  ? 'border-rose-400 focus:border-rose-500 ring-1 ring-rose-200'
                  : 'border-slate-200 focus:border-[#084E92]'
                  }`}
              />
              {removalRemarksError && (
                <p className="text-[11px] font-medium text-rose-600">{removalRemarksError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setPendingRecipeRemoval(null);
                  setRemovalRemarksInput('');
                  setRemovalRemarksError('');
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmRecipeRemoval}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition shadow-xs cursor-pointer"
              >
                Remove Recipe
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Global Shift Change on Additional Raw Materials */}
      {pendingGlobalShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-100 shadow-2xl p-6 space-y-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-global-shift-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 border border-blue-200">
                  <Package size={18} />
                </div>
                <div className="space-y-1">
                  <h3 id="confirm-global-shift-title" className="text-sm font-bold text-slate-900">
                    Apply Shift to All Additional Raw Materials
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Are you sure you want to set the shift to{' '}
                    <strong className="text-slate-900">{pendingGlobalShift.label}</strong> for all{' '}
                    <strong className="text-slate-900">{additionalMaterials.length}</strong>{' '}
                    additional raw material item{additionalMaterials.length === 1 ? '' : 's'}?
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingGlobalShift(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                aria-label="Close confirmation"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingGlobalShift(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmApplyGlobalShift}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer"
              >
                Confirm & Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </Container>
  );
};

export default RecipeAllocation;
