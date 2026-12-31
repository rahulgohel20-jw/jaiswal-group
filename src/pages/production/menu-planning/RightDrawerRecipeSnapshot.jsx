import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  X,
  FileText,
  Calendar,
  Building2,
  Tag,
  Loader2,
  UtensilsCrossed,
  Scale,
  Coins,
  ChevronDown,
  ChevronUp,
  ChefHat,
  Plus,
  Trash2,
  Info,
  Sparkles,
  Package,
  Layers,
  Pencil,
  Check,
  AlertTriangle,
} from 'lucide-react';
import SearchableSelect from '@/utils/SearchableSelect';
import BrandDropdown, { readBrandId, readBrandName, toBrandIdPayload } from '@/components/common/BrandDropdown';
import BrandSplitEditor from '@/components/common/BrandSplitEditor';
import {
  getRecipeCosting,
  getKitchenMenuItemRecipe,
  calculateRecipeCosting,
  getRawMaterialUsage,
  getAllRawMaterialItems,
  getAllRawMaterialCategory,
  getRawMaterialByCategory,
  getRawMaterialById,
  getAllRawMaterialUnits,
  getMenuPlanRecipeRawMaterials,
  getProductionPlanRawMaterials,
  getRawMaterialEffectivePrices,
} from '@/services/apiServices';
import { notify } from '@/utils/toast';
import { QuickAddIcon } from '@/components/common/QuickAddIcon';
import QuickAddRawMaterialModal from '../../menu-item/item-recipe/QuickAddRawMaterialModal';
import {
  extractRawMaterialPage,
  mergePaginatedItems,
  RAW_MATERIAL_PAGE_SIZE,
  RAW_MATERIAL_SEARCH_DEBOUNCE_MS,
} from '@/utils/rawMaterialPagination';
import {
  buildRawMaterialBrandMap,
  getCaptainRecipeBrandKey,
  getRawMaterialBrand,
  getShortUnit,
} from './menuPlanUtils';

const resolveItemImage = (item) => {
  if (Array.isArray(item?.files) && item.files.length > 0) {
    const validFiles = item.files.filter((f) => f && f.path);
    if (validFiles.length > 0) {
      return validFiles[validFiles.length - 1].path;
    }
  }
  return item?.recipeImageUrl || item?.imageUrl || item?.image || '';
};

const extractPortionUnitId = (obj) => {
  if (!obj) return null;
  const candidate =
    obj.perPersonConsumptionUnitId ??
    obj.perPersonPortionUnitId ??
    obj.portionUnitId ??
    obj.consumptionUnitId ??
    obj.recipeCostingData?.perPersonConsumptionUnitId ??
    obj.recipeCostingData?.perPersonPortionUnitId ??
    obj.recipeCostingData?.portionUnitId ??
    null;

  return candidate !== null && candidate !== undefined && !isNaN(Number(candidate)) && Number(candidate) > 0
    ? Number(candidate)
    : null;
};

// Formats YYYY-MM-DD -> dd/MM/yyyy for backend Spring requirements
const formatForBackend = (dateStr) => {
  if (!dateStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }
  return dateStr;
};

// ---- Menu-plan raw materials (/menu-plan/raw-materials) + brand pricing (effective-price) ----
// Rate methods that use a From / To date range (same list as Menu Planning's costing).
const DATE_BASED_PRICING = ['WEIGHTED_AVERAGE', 'HIGHEST_PRICE', 'LOWEST_PRICE'];

const localTodayDmy = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const positiveOrUndefined = (v) => (Number(v) > 0 ? Number(v) : undefined);

/** Any supported date string → dd/MM/yyyy (what the effective-prices API expects), or ''. */
const toDmyDate = (v) => {
  if (!v) return '';
  const str = String(v).trim();
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  m = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (m) return `${m[1]}/${m[2]}/${m[3]}`;
  return '';
};

const firstArray = (obj, keys) => {
  for (const k of keys) if (Array.isArray(obj?.[k])) return obj[k];
  return null;
};
const RM_LIST_KEYS = ['rawMaterials', 'ingredients', 'materials', 'recipeRawMaterials'];
const CR_LIST_KEYS = ['captainRecipes', 'captainReceipes', 'captainRecipeList', 'captainRecipeResponses'];
const firstNumber = (...vals) => {
  for (const v of vals) {
    if (v === undefined || v === null || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
};

/** Raw-material row from /menu-plan/raw-materials → the field names this drawer renders. */
const normalizeMenuPlanRmRow = (rm) => {
  const qty = firstNumber(
    rm?.convertedIngredientWeight,
    rm?.requiredQty,
    rm?.quantity,
    rm?.displayQty,
    rm?.baseIngredientWeight
  ) ?? 0;
  const rate = firstNumber(rm?.baseUomRate, rm?.unitRate, rm?.rate, rm?.effectiveUnitRate, rm?.displayUnitRate);
  const amount = firstNumber(rm?.amount, rm?.totalMaterialCost, rm?.totalIngredientCost) ??
    (rate !== null ? Number((qty * rate).toFixed(2)) : 0);
  return {
    ...rm,
    rawMaterialId: rm?.rawMaterialId ?? rm?.id,
    rawMaterialName: rm?.rawMaterialName || rm?.name || rm?.nameEnglish || 'Ingredient',
    convertedIngredientWeight: qty,
    requiredQty: qty,
    ...(rate !== null ? { baseUomRate: rate, unitRate: rate, rate } : {}),
    amount,
    totalIngredientCost: amount,
    uomSymbol: rm?.uomSymbol || rm?.unitSymbol || rm?.displayUomSymbol || rm?.uomName || 'kg',
    hasApiRate: rate !== null,
  };
};

/**
 * Reads the /menu-plan/raw-materials response into { ingredients, rawMaterials, captainRecipes }.
 * Accepts the data object, a list of day items (picks the one for this item) or a plain RM list.
 */
const normalizeMenuPlanRawMaterials = (payload, item) => {
  let src = payload?.data ?? payload;
  if (Array.isArray(src)) {
    const isItemList = src.some((e) => e && (firstArray(e, RM_LIST_KEYS) || firstArray(e, CR_LIST_KEYS)));
    if (isItemList) {
      const dayItemId = Number(item?.dayItemId) || 0;
      const kmiId = Number(item?.kitchenMenuItemId) || 0;
      const ppItemId = Number(item?.productionPlanItemId) || 0;
      src =
        (ppItemId > 0 && src.find((e) => Number(e?.productionPlanItemId) === ppItemId)) ||
        (dayItemId > 0 &&
          src.find((e) => Number(e?.menuPlanDayItemId ?? e?.dayItemId ?? e?.id) === dayItemId)) ||
        (kmiId > 0 && src.find((e) => Number(e?.kitchenMenuItemId) === kmiId)) ||
        src[0];
    } else {
      src = { rawMaterials: src };
    }
  } else if (src && typeof src === 'object' && !firstArray(src, RM_LIST_KEYS) && !firstArray(src, CR_LIST_KEYS)) {
    const nested = Object.values(src).find((v) => Array.isArray(v) || (v && typeof v === 'object'));
    if (nested) return normalizeMenuPlanRawMaterials(nested, item);
  }
  const rows = (firstArray(src, RM_LIST_KEYS) || []).map(normalizeMenuPlanRmRow);
  const captainRecipes = (firstArray(src, CR_LIST_KEYS) || []).map((cr) => {
    const subs = (firstArray(cr, ['ingredients', 'rawMaterials', 'materials']) || []).map(normalizeMenuPlanRmRow);
    const subTotal = subs.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
    return {
      ...cr,
      captainRecipeName: cr?.captainRecipeName || cr?.name || cr?.recipeName || cr?.itemName,
      ingredients: subs,
      totalCost: firstNumber(cr?.totalCost, cr?.amount) ?? Number(subTotal.toFixed(2)),
    };
  });
  return {
    ...(src && typeof src === 'object' ? src : {}),
    ingredients: rows,
    rawMaterials: rows,
    captainRecipes,
    isMenuPlanRawMaterials: true,
  };
};

/** Rate from one effective-price entry (number or object). Returns null when none. */
const extractEffectivePrice = (payload) => {
  const d = payload?.data ?? payload;
  if (typeof d === 'number' || typeof d === 'string') return firstNumber(d);
  if (!d || typeof d !== 'object') return null;
  return firstNumber(
    d.effectivePrice,
    d.effectiveRate,
    d.effectiveUnitRate,
    d.price,
    d.rate,
    d.unitRate,
    d.baseUomRate,
    d.ratePerUnit,
    d.data?.effectivePrice,
    d.data?.rate
  );
};

const PRICE_LIST_KEYS = ['items', 'prices', 'effectivePrices', 'results', 'rawMaterials', 'content', 'data'];

/** Entries of the effective-prices (bulk) response: a list, a wrapped list, or a map keyed by rawMaterialId. */
const extractEffectivePriceEntries = (payload) => {
  let d = payload;
  for (let i = 0; i < 3 && d && !Array.isArray(d); i += 1) {
    const list = PRICE_LIST_KEYS.map((k) => d?.[k]).find(Array.isArray);
    if (list) return list;
    if (d?.data && typeof d.data === 'object') d = d.data;
    else break;
  }
  if (Array.isArray(d)) return d;
  if (d && typeof d === 'object') {
    return Object.entries(d)
      .filter(([k]) => Number(k) > 0)
      .map(([k, v]) => (v && typeof v === 'object' ? { rawMaterialId: Number(k), ...v } : { rawMaterialId: Number(k), effectivePrice: v }));
  }
  return [];
};

/** Rate for (rawMaterialId, brandId) from the bulk response entries; null brand = Without Brand. */
const findEffectivePrice = (entries, rawMaterialId, brandId) => {
  const rmId = Number(rawMaterialId) || 0;
  const want = toBrandIdPayload(brandId);
  const sameRm = entries.filter((e) => Number(e?.rawMaterialId ?? e?.id) === rmId);
  if (sameRm.length === 0) return null;
  const exact = sameRm.find((e) => {
    if (e?.brandId === undefined) return false;
    return toBrandIdPayload(e.brandId) === want;
  });
  const hit = exact || (sameRm.length === 1 && sameRm[0]?.brandId === undefined ? sameRm[0] : null);
  return hit ? extractEffectivePrice(hit) : null;
};

const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

const BRAND_SPLIT_QTY_KEY = 'requiredQty';

const normalizeDrawerBrandSplits = (splits) =>
  (Array.isArray(splits) ? splits : []).map((s) => ({
    ...s,
    brandId: s?.brandId === undefined && !s?.brand ? undefined : readBrandId(s),
    brandName: readBrandName(s),
    [BRAND_SPLIT_QTY_KEY]:
      s?.[BRAND_SPLIT_QTY_KEY] ?? s?.quantity ?? s?.qty ?? s?.allocatedQty ?? '',
  }));

const RightDrawerRecipeSnapshot = ({
  isOpen,
  onClose,
  item,
  unitId,
  subUnitId,
  unitName,
  subUnitName,
  targetPax = 1,
  onCostingCalculated,
  productionPlanId = 0,
  onUpdateRecipeRawMaterials,
  categoryTypes = EMPTY_ARRAY,
  allRawMaterials = EMPTY_ARRAY,
  materialsByType = EMPTY_OBJECT,
  readOnly = false,
  showBrand = false,
  allowBrandSplit = false,
  onUpdateRawMaterialBrand,
  onTargetPaxChange,
  // Menu Planning: { dayId, shiftId, mealTypeId }. When set, View loads rows from
  // /menu-plan/raw-materials (not recipe costing) and a brand selection re-prices the row.
  menuPlanContext = null,
  // Production Plan: { productionPlanId, productionPlanItemId }. When set (saved plan), View loads rows
  // from /production-plan/raw-materials instead of recipe costing.
  productionPlanContext = null,
}) => {
  const [loadingCosting, setLoadingCosting] = useState(false);
  const [costingData, setCostingData] = useState(() => item?.recipeCostingData || null);
  const [imageError, setImageError] = useState(false);
  const [expandedCaptainRecipes, setExpandedCaptainRecipes] = useState({});
  const lastCostingKeyRef = useRef('');
  const isProductionPlanMode =
    !menuPlanContext &&
    (Number(productionPlanContext?.productionPlanItemId) > 0 || Number(productionPlanContext?.productionPlanId) > 0);
  // Rows come from a raw-materials API (menu plan or production plan), not recipe costing.
  const isMenuPlanMode = Boolean(menuPlanContext) || isProductionPlanMode;
  // Captain-recipe raw-material rates from effective-price, keyed `${captainKey}|${rawMaterialId}`.
  const [captainPriceOverrides, setCaptainPriceOverrides] = useState({});
  const priceReqSeqRef = useRef({});
  const paxRecalcTimerRef = useRef(null);
  const paxEditedInDrawerRef = useRef(false);
  const paxRecalcPendingRef = useRef(false);
  const lastSentPaxRef = useRef(null);
  const wasOpenForPaxRef = useRef(false);
  const lastItemKeyForPaxRef = useRef(null);
  const [paxDraft, setPaxDraft] = useState(() => {
    const init = item?.actualPax ?? item?.plannedPax ?? targetPax;
    return init !== undefined && init !== null && init !== '' ? String(init) : '';
  });

  // Local state for recipe raw materials (master recipe + additional RM)
  const [recipeRawMaterials, setRecipeRawMaterials] = useState(() => {
    return Array.isArray(item?.rawMaterials) && item.rawMaterials.length > 0
      ? item.rawMaterials
      : [];
  });
  const [hasModifiedMaterials, setHasModifiedMaterials] = useState(
    Boolean(item?.hasModifiedRawMaterials)
  );
  const [removedMaterialIds, setRemovedMaterialIds] = useState(() =>
    Array.isArray(item?.removedRawMaterialIds) ? item.removedRawMaterialIds.map(String) : []
  );
  const removedIdsRef = useRef(
    new Set(Array.isArray(item?.removedRawMaterialIds) ? item.removedRawMaterialIds.map(String) : [])
  );
  const hasModifiedRef = useRef(Boolean(item?.hasModifiedRawMaterials));

  // Additional RM form state
  const [showAddRM, setShowAddRM] = useState(false);
  const [isQuickAddRMModalOpen, setIsQuickAddRMModalOpen] = useState(false);
  const [newRMCatId, setNewRMCatId] = useState('');
  const [newRMId, setNewRMId] = useState('');
  const [newRMName, setNewRMName] = useState('');
  const [newRMQty, setNewRMQty] = useState('');
  const [newRMUom, setNewRMUom] = useState('kg');
  const [newRMUnitId, setNewRMUnitId] = useState(0);
  const [newRMRate, setNewRMRate] = useState(0);
  const [newRMRemarks, setNewRMRemarks] = useState('');

  // Editing state for recipe raw materials
  const [editingRMId, setEditingRMId] = useState(null);
  const [editQty, setEditQty] = useState('');
  const [editRate, setEditRate] = useState('');
  const [editRemarks, setEditRemarks] = useState('');

  // Category-based backend raw material extraction & All-Category search pagination
  const [backendCategoryItems, setBackendCategoryItems] = useState([]);
  const [allCategoriesItems, setAllCategoriesItems] = useState([]);
  const [loadingCategoryRM, setLoadingCategoryRM] = useState(false);
  const [snapshotCategoriesList, setSnapshotCategoriesList] = useState([]);
  const [rmSearch, setRmSearch] = useState('');
  const [rmPage, setRmPage] = useState(1);
  const [rmHasMore, setRmHasMore] = useState(false);
  const [rmLoadingMore, setRmLoadingMore] = useState(false);
  const rmSearchRef = useRef('');
  const rmSearchTimerRef = useRef(null);
  const rmLoadingMoreRef = useRef(false);
  const rmHasMoreRef = useRef(false);
  const rmFetchKeyRef = useRef('');
  const rmCacheRef = useRef(new Map());
  const rmSelectReqRef = useRef('');

  // Local Master Data states for category types and raw materials if not passed via props
  const [localCategoryTypes, setLocalCategoryTypes] = useState(categoryTypes || []);
  const [localRawMaterials, setLocalRawMaterials] = useState(allRawMaterials || []);

  // Usage Modal state
  const [showUsageModal, setShowUsageModal] = useState(false);
  const [usageItem, setUsageItem] = useState(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageList, setUsageList] = useState([]);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);

  const currentItemId = item?.kitchenMenuItemId || item?.id;
  const currentItemIdRef = useRef(currentItemId);

  const itemId = item?.kitchenMenuItemId || item?.id || 0;

  const recipeHeadersCacheRef = useRef(new Map());
  const [recipeHeadersForItem, setRecipeHeadersForItem] = useState([]);

  useEffect(() => {
    if (!isOpen || !itemId) {
      setRecipeHeadersForItem([]);
      return;
    }
    const idKey = String(itemId);
    if (recipeHeadersCacheRef.current.has(idKey)) {
      setRecipeHeadersForItem(recipeHeadersCacheRef.current.get(idKey));
      return;
    }
    let cancelled = false;
    getKitchenMenuItemRecipe({ menuItemId: Number(itemId) })
      .then((res) => {
        const payload = res?.data?.data ?? res?.data ?? {};
        const headers = Array.isArray(payload.headers)
          ? payload.headers
          : Array.isArray(payload)
            ? payload
            : [];
        recipeHeadersCacheRef.current.set(idKey, headers);
        if (!cancelled) setRecipeHeadersForItem(headers);
      })
      .catch(() => {
        if (!cancelled) setRecipeHeadersForItem([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, itemId]);

  const effectiveOrgId =
    Number(unitId) ||
    Number(item?.organizationId) ||
    Number(item?.materialCenterOrgId) ||
    0;

  const effectivePax =
    Number(item?.actualPax) ||
    Number(item?.plannedPax) ||
    Number(targetPax) ||
    Number(item?.recipeCostingData?.scaledPax) ||
    Number(item?.recipeCostingData?.targetPax) ||
    1;

  const portionQty =
    Number(item?.portionQuantity) ||
    Number(item?.recipeCostingData?.perPersonConsumptionQuantity) ||
    Number(item?.perPersonConsumptionQuantity) ||
    Number(item?.portionSize) ||
    0;

  const portionUnitIdVal = extractPortionUnitId(item);
  const rateBasis = item?.rateSource || item?.recipeCostingData?.pricingBasis || 'LAST_PURCHASE';

  const fromDateStr = item?.rateFromDate || '';
  const toDateStr = item?.rateToDate || '';

  const handleCheckUsage = async (rm) => {
    const rmId = rm.rawMaterialId || rm.id;
    setUsageItem(rm);
    setShowUsageModal(true);
    setUsageLoading(true);
    try {
      const res = await getRawMaterialUsage({
        productionPlanId: Number(productionPlanId || 0),
        rawMaterialId: Number(rmId || 0),
      });
      const data = res?.data?.data ?? res?.data ?? [];
      const list = Array.isArray(data)
        ? data
        : data?.usages || data?.items || (data && typeof data === 'object' && Object.keys(data).length > 0 ? [data] : []);
      setUsageList(list);
    } catch (err) {
      console.warn('Failed to fetch RM usage:', err);
      setUsageList([]);
    } finally {
      setUsageLoading(false);
    }
  };

  const handleStartEditRM = (ing) => {
    const rawId = ing.rawMaterialId || ing.id;
    setEditingRMId(rawId);
    const grossQty =
      ing.convertedIngredientWeight !== undefined && ing.convertedIngredientWeight !== null
        ? Number(ing.convertedIngredientWeight)
        : Number(ing.requiredQty ?? ing.baseIngredientWeight ?? 0);
    setEditQty(grossQty);
    setEditRate(Number(ing.baseUomRate ?? ing.unitRate ?? ing.rate ?? 0));
    setEditRemarks(ing.remarks || '');
  };

  const handleCancelEditRM = () => {
    setEditingRMId(null);
    setEditQty('');
    setEditRate('');
    setEditRemarks('');
  };

  const handleSaveEditRM = (ing) => {
    const qty = Number(editQty);
    if (isNaN(qty) || qty < 0) {
      notify.warning('Please enter a valid quantity');
      return;
    }
    const rate = Number(editRate) || 0;
    const cost = Number((qty * rate).toFixed(2));
    const rawId = ing.rawMaterialId || ing.id;

    let updatedList = [];
    setRecipeRawMaterials((prev) => {
      const updated = prev.map((rm) => {
        const match =
          String(rm.rawMaterialId || rm.id) === String(rawId) ||
          (rm.rawMaterialName && ing.rawMaterialName && rm.rawMaterialName.trim().toLowerCase() === ing.rawMaterialName.trim().toLowerCase());
        if (!match) return rm;
        return {
          ...rm,
          requiredQty: qty,
          convertedIngredientWeight: qty,
          baseIngredientWeight: qty,
          unitRate: rate,
          baseUomRate: rate,
          rate: rate,
          totalMaterialCost: cost,
          amount: cost,
          remarks: editRemarks,
          isEdited: true,
        };
      });

      updatedList = updated;
      hasModifiedRef.current = true;
      setHasModifiedMaterials(true);
      if (typeof onUpdateRecipeRawMaterials === 'function') {
        const directSum = Number(
          updated.reduce((sum, r) => sum + (Number(r.totalMaterialCost) || 0), 0).toFixed(2)
        );
        const capSum = Number(totalCaptainRecipeCost) || 0;
        const nextPerPerson =
          effectivePax > 0 ? Number(((directSum + capSum) / effectivePax).toFixed(2)) : 0;
        onUpdateRecipeRawMaterials(item.rowKey || item.id || item.kitchenMenuItemId, updated, {
          removedRawMaterialIds: Array.from(removedIdsRef.current),
          directCost: directSum,
          costPerPortion: nextPerPerson,
        });
      }
      return updated;
    });

    notify.success(`Updated ${ing.rawMaterialName} quantity and rate.`);
    setEditingRMId(null);

    const currentAdditionals = updatedList.filter((m) => m.materialSource === 'ADDITIONAL_RM');
    // Menu Planning prices rows by brand (effective-prices), so it skips the full recipe re-costing.
    if (!isMenuPlanMode && currentAdditionals.length > 0) {
      recalculateWithAddons(currentAdditionals);
    }
  };

  const recalculateWithAddons = async (additionals, paxOverride = null) => {
    if (!itemId) {
      console.warn('Cannot calculate recipe costing: itemId is missing');
      return;
    }
    const resolvedReqPax =
      paxOverride !== null && paxOverride !== undefined && Number(paxOverride) > 0
        ? Number(paxOverride)
        : effectivePax;
    setLoadingCosting(true);
    try {
      const addOnList = (additionals || []).map((m) => ({
        isScaled: Boolean(m.isScaled ?? false),
        quantity: Number(m.requiredQty ?? m.quantity ?? 0),
        rawMaterialId: Number(m.rawMaterialId ?? m.id ?? 0),
        unitId: Number(m.uomId ?? m.unitId ?? 0),
        unitRate: Number(m.unitRate ?? m.rate ?? 0),
      }));

      const costingPayload = {
        addOnRawMaterials: addOnList,
        asOfDate: formatForBackend(fromDateStr || new Date().toISOString().split('T')[0]),
        customFuelUtilityCost: 0,
        fromDate: formatForBackend(fromDateStr || ''),
        ingredientRateOverrides: [],
        isLpgRequired: true,
        isOtherCostRequired: true,
        isPerPersonConsumptionBasedCalculate: true,
        kitchenMenuItemId: Number(itemId),
        materialCenterOrgId: effectiveOrgId,
        materialCenterSubLocationId: 0,
        materialCenterSubOutletId: Number(subUnitId || 0),
        organizationId: effectiveOrgId,
        ...(portionQty > 0
          ? {
              perPersonPortionQuantity: portionQty,
              perPersonPortionUnitId: Number(portionUnitIdVal || 0),
              portionSize: 1,
            }
          : {}),
        pricingBasis: rateBasis || 'LAST_PURCHASE',
        ...(item?.recipeHeaderId ? { recipeHeaderId: Number(item.recipeHeaderId) } : {}),
        subOutletId: Number(subUnitId || 0),
        targetPax: resolvedReqPax,
        targetWeight: Number(item?.targetWeight || 0),
        targetWeightUnitId: Number(item?.targetWeightUnitId || 0),
        toDate: formatForBackend(toDateStr || ''),
      };

      const res = await calculateRecipeCosting(costingPayload);
      const d = res?.data?.data ?? res?.data;
      if (d) {
        setCostingData((prev) =>
          isMenuPlanMode && prev
            ? {
                ...prev,
                ...d,
                captainRecipes:
                  Array.isArray(d.captainRecipes) && d.captainRecipes.length > 0
                    ? d.captainRecipes
                    : prev.captainRecipes,
              }
            : d
        );
        if (typeof onCostingCalculated === 'function') {
          onCostingCalculated(item, d);
        }

        // Response contains all calculated raw materials, including the raw materials added in addOnIngredients / addOnRawMaterials
        const returnedList = Array.isArray(d.ingredients)
          ? d.ingredients
          : Array.isArray(d.materials)
            ? d.materials
            : Array.isArray(d.rawMaterials)
              ? d.rawMaterials
              : Array.isArray(d.items)
                ? d.items
                : [];

        const returnedAddons = Array.isArray(d.addOnIngredients)
          ? d.addOnIngredients
          : Array.isArray(d.addOnRawMaterials)
            ? d.addOnRawMaterials
            : Array.isArray(d.additionalMaterials)
              ? d.additionalMaterials
              : [];

        const allReturned = [...returnedList, ...returnedAddons];

        if (allReturned.length > 0) {
          const additionalsMap = new Map((additionals || []).map((a) => [String(a.rawMaterialId || a.id), a]));
          returnedAddons.forEach((addon) => {
            const idStr = String(addon.rawMaterialId || addon.materialId || addon.id);
            if (!additionalsMap.has(idStr)) {
              additionalsMap.set(idStr, addon);
            }
          });

          setRecipeRawMaterials((prev) => {
            const updated = prev.map((rm) => {
              const matched = allReturned.find(
                (m) =>
                  String(m.rawMaterialId || m.materialId || m.id) === String(rm.rawMaterialId || rm.id) ||
                  (m.rawMaterialName && rm.rawMaterialName && m.rawMaterialName.trim().toLowerCase() === rm.rawMaterialName.trim().toLowerCase())
              );
              if (matched) {
                const isAddOn = Boolean(
                  matched.isAddOn ||
                  rm.materialSource === 'ADDITIONAL_RM' ||
                  additionalsMap.has(String(matched.rawMaterialId || matched.materialId || matched.id))
                );
                const keepExistingPrice = Boolean(rm.isEdited || rm.isBrandPriced);
                const r = keepExistingPrice
                  ? Number(rm.unitRate ?? rm.baseUomRate ?? 0)
                  : Number(
                      matched.baseUomRate ??
                      matched.effectiveUnitRate ??
                      matched.displayUnitRate ??
                      matched.stockUnitRate ??
                      matched.unitRate ??
                      matched.rate ??
                      rm.unitRate ??
                      0
                    );
                const q = Number(
                  rm.isEdited
                    ? rm.requiredQty
                    : (matched.convertedIngredientWeight ??
                      matched.displayQty ??
                      matched.baseIngredientWeight ??
                      matched.quantity ??
                      matched.requiredQty ??
                      rm.requiredQty ??
                      0)
                );
                const c = keepExistingPrice
                  ? Number((q * r).toFixed(2))
                  : Number(
                      matched.amount ??
                      matched.totalIngredientCost ??
                      matched.totalMaterialCost ??
                      (q * r) ??
                      rm.totalMaterialCost ??
                      0
                    );
                return {
                  ...rm,
                  materialSource: isAddOn ? 'ADDITIONAL_RM' : rm.materialSource || 'RECIPE',
                  ...(isAddOn ? { isScaled: Boolean(rm.isScaled ?? matched.isScaled ?? false) } : {}),
                  ...(Array.isArray(rm.brandMappings)
                    ? { brandMappings: rm.brandMappings }
                    : Array.isArray(matched.brandMappings)
                      ? { brandMappings: matched.brandMappings }
                      : {}),
                  unitRate: r,
                  baseUomRate: r,
                  rate: r,
                  requiredQty: q,
                  convertedIngredientWeight: q,
                  totalMaterialCost: c,
                  amount: c,
                  uomSymbol: matched.uomSymbol || matched.displayUomSymbol || matched.unitSymbol || matched.uomName || rm.uomSymbol,
                };
              }
              return rm;
            });

            // If any additional RM returned in response wasn't already in prev, append it
            returnedAddons.forEach((retItem) => {
              const retId = String(retItem.rawMaterialId || retItem.materialId || retItem.id);
              const alreadyExists = updated.some(
                (u) =>
                  String(u.rawMaterialId || u.id) === retId ||
                  (u.rawMaterialName && retItem.rawMaterialName && u.rawMaterialName.trim().toLowerCase() === retItem.rawMaterialName.trim().toLowerCase())
              );
              if (!alreadyExists) {
                const addOnDef = additionalsMap.get(retId) || {};
                const r = Number(retItem.baseUomRate ?? retItem.effectiveUnitRate ?? retItem.displayUnitRate ?? retItem.unitRate ?? addOnDef.unitRate ?? 0);
                const q = Number(retItem.convertedIngredientWeight ?? retItem.displayQty ?? retItem.quantity ?? addOnDef.requiredQty ?? 0);
                const c = Number(retItem.amount ?? retItem.totalIngredientCost ?? retItem.totalMaterialCost ?? (q * r));
                updated.push({
                  id: 0,
                  captainRecipeId: 0,
                  productionPlanItemId: Number(item?.id || 0),
                  rawMaterialId: Number(retId),
                  rawMaterialName: retItem.rawMaterialName || retItem.name || addOnDef.rawMaterialName,
                  rawMaterialCode: retItem.rawMaterialCode || '',
                  rawMaterialCatId: Number(retItem.rawMaterialCatId || addOnDef.rawMaterialCatId || 0),
                  mealTypeId: Number(item?.mealTypeId || 0),
                  materialSource: 'ADDITIONAL_RM',
                  requiredQty: q,
                  convertedIngredientWeight: q,
                  baseIngredientWeight: Number(retItem.baseIngredientWeight ?? q),
                  quantityPerPortion: addOnDef.quantityPerPortion || 0,
                  rateSource: item?.rateSource || 'LAST_PURCHASE',
                  unitRate: r,
                  baseUomRate: r,
                  rate: r,
                  totalMaterialCost: c,
                  amount: c,
                  uomId: Number(retItem.uomId || retItem.displayUomId || retItem.unitId || addOnDef.uomId || 0),
                  uomSymbol: retItem.uomSymbol || retItem.displayUomSymbol || retItem.uomName || addOnDef.uomSymbol || 'kg',
                  remarks: retItem.remarks || addOnDef.remarks || '',
                  isScaled: Boolean(retItem.isScaled ?? addOnDef.isScaled ?? false),
                  isAddOn: true,
                });
              }
            });

            if (typeof onUpdateRecipeRawMaterials === 'function') {
              const directSum = Number(
                updated.reduce((sum, r) => sum + (Number(r.totalMaterialCost) || 0), 0).toFixed(2)
              );
              const capSum = Number(totalCaptainRecipeCost) || 0;
              const nextPerPerson =
                effectivePax > 0 ? Number(((directSum + capSum) / effectivePax).toFixed(2)) : 0;
              onUpdateRecipeRawMaterials(item.rowKey || item.id || item.kitchenMenuItemId, updated, {
                removedRawMaterialIds: Array.from(removedIdsRef.current),
                directCost: directSum,
                costPerPortion: nextPerPerson,
              });
            }
            return updated;
          });
        }
      }
    } catch (err) {
      console.warn('Failed to calculate recipe costing with addons:', err);
    } finally {
      setLoadingCosting(false);
    }
  };

  const handleAddRMToRecipe = async () => {
    if (!newRMId && !newRMName) {
      notify.warning('Please select a raw material');
      return;
    }
    const qty = Number(newRMQty) || 0;
    if (qty <= 0) {
      notify.warning('Please enter a valid quantity greater than 0');
      return;
    }
    const rate = Number(newRMRate) || 0;
    const cost = Number((qty * rate).toFixed(2));
    const effectivePax = Number(item?.actualPax || item?.plannedPax || targetPax || 1);
    const perPortion = effectivePax > 0 ? Number((qty / effectivePax).toFixed(4)) : 0;

    const newRM = {
      id: 0,
      captainRecipeId: 0,
      productionPlanItemId: Number(item?.id || 0),
      rawMaterialId: Number(newRMId) || 0,
      rawMaterialName: newRMName || 'Raw Material',
      rawMaterialCatId: Number(newRMCatId) || 0,
      mealTypeId: Number(item?.mealTypeId || 0),
      materialSource: 'ADDITIONAL_RM',
      requiredQty: qty,
      quantityPerPortion: perPortion,
      rateSource: item?.rateSource || 'LAST_PURCHASE',
      unitRate: rate,
      totalMaterialCost: cost,
      uomId: Number(newRMUnitId) || 0,
      uomSymbol: newRMUom || 'kg',
      remarks: newRMRemarks || '',
      isScaled: false,
    };

    // Get current master ingredients from displayIngredients (or recipeRawMaterials)
    const masterIngs = displayIngredients.filter((m) => m.materialSource !== 'ADDITIONAL_RM');
    const existingAdditionals = (recipeRawMaterials || []).filter((m) => m.materialSource === 'ADDITIONAL_RM');
    const allAdditionals = [...existingAdditionals, newRM];
    const updated = [...masterIngs, ...allAdditionals];

    hasModifiedRef.current = true;
    setHasModifiedMaterials(true);
    setRecipeRawMaterials(updated);
    if (typeof onUpdateRecipeRawMaterials === 'function') {
      const directSum = Number(
        updated.reduce((sum, r) => sum + (Number(r.totalMaterialCost) || 0), 0).toFixed(2)
      );
      const capSum = Number(totalCaptainRecipeCost) || 0;
      const nextPerPerson =
        effectivePax > 0 ? Number(((directSum + capSum) / effectivePax).toFixed(2)) : 0;
      onUpdateRecipeRawMaterials(item.rowKey || item.id || item.kitchenMenuItemId, updated, {
        removedRawMaterialIds: Array.from(removedIdsRef.current),
        directCost: directSum,
        costPerPortion: nextPerPerson,
      });
    }
    notify.success(`${newRMName} added to recipe as Additional Raw Material.`);
    setNewRMCatId('');
    setNewRMId('');
    setNewRMName('');
    setNewRMQty('');
    setNewRMRate(0);
    setNewRMRemarks('');
    rmSearchRef.current = '';
    setRmSearch('');
    setShowAddRM(false);

    await recalculateWithAddons(allAdditionals);
    if (isMenuPlanMode) {
      const sel = getRawMaterialBrand(brandMapRef.current, newRM.rawMaterialId, undefined);
      if (sel) applyBrandPrices([{ rawMaterialId: newRM.rawMaterialId, brandId: sel.brandId }]);
    }
  };

  const handleRemoveIngredient = (ing, rowIdx) => {
    const rmId = ing?.rawMaterialId ?? ing?.id;
    const nextRemovedSet = new Set(removedIdsRef.current);
    if (rmId != null) nextRemovedSet.add(String(rmId));
    removedIdsRef.current = nextRemovedSet;
    const nextRemovedList = Array.from(nextRemovedSet);
    setRemovedMaterialIds(nextRemovedList);
    if (rmId != null && typeof onUpdateRawMaterialBrand === 'function') {
      // Row removed: drop its brand so a re-added material starts from its default brand
      onUpdateRawMaterialBrand(item.rowKey || item.id || item.kitchenMenuItemId, {
        rawMaterialId: rmId,
        brandId: undefined,
      });
    }

    const updated = displayIngredients.filter((m, idx) => {
      if (rmId != null && (m.rawMaterialId != null || m.id != null)) {
        return String(m.rawMaterialId ?? m.id) !== String(rmId);
      }
      return idx !== rowIdx;
    });

    hasModifiedRef.current = true;
    setHasModifiedMaterials(true);
    setRecipeRawMaterials(updated);

    const directSum = Number(
      updated.reduce((sum, r) => sum + (Number(r.totalMaterialCost) || 0), 0).toFixed(2)
    );
    const capSum = Number(totalCaptainRecipeCost) || 0;
    const nextTotal = Number((directSum + capSum).toFixed(2));
    const nextPerPerson = effectivePax > 0 ? Number((nextTotal / effectivePax).toFixed(2)) : 0;

    setCostingData((prev) => {
      if (!prev) return prev;
      const filterRaw = (arr) =>
        Array.isArray(arr)
          ? arr.filter((r) => !nextRemovedSet.has(String(r.rawMaterialId ?? r.id)))
          : arr;
      return {
        ...prev,
        ingredients: filterRaw(prev.ingredients),
        addOnIngredients: filterRaw(prev.addOnIngredients),
        addOnRawMaterials: filterRaw(prev.addOnRawMaterials),
        totalIngredientCost: directSum,
        totalRecipeCost: nextTotal,
        costPerPerson: nextPerPerson,
      };
    });

    if (typeof onUpdateRecipeRawMaterials === 'function') {
      onUpdateRecipeRawMaterials(item.rowKey || item.id || item.kitchenMenuItemId, updated, {
        removedRawMaterialIds: nextRemovedList,
        directCost: directSum,
        costPerPortion: nextPerPerson,
      });
    }

    notify.info(`${ing?.rawMaterialName || 'Raw material'} removed from recipe for this menu plan.`);
  };

  const formatSnapshotRawMaterial = useCallback((m, fallbackCatName = '', fallbackCatId = 0) => {
    const id = m.id || m.rawMaterialId;
    const name = m.nameEnglish || m.rawMaterialName || m.name || m.materialName || 'Item';
    const catId =
      Number(
        m.rawMaterialCat?.id ??
          m.rawMaterialCategory?.id ??
          m.rawMaterialCatId ??
          m.rawMaterialCategoryId ??
          m.category?.id ??
          m.categoryId ??
          m.catId ??
          fallbackCatId ??
          0
      ) || 0;
    const catName =
      m.rawMaterialCat?.nameEnglish ||
      m.rawMaterialCat?.name ||
      m.rawMaterialCategory?.nameEnglish ||
      m.rawMaterialCategory?.name ||
      m.rawMaterialCatNameEnglish ||
      m.rawMaterialCategoryName ||
      m.rawMaterialCatName ||
      m.categoryName ||
      m.catName ||
      m.category?.nameEnglish ||
      m.category?.name ||
      fallbackCatName ||
      '';
    const typeId =
      Number(
        m.rawMaterialCatType?.id ??
          m.rawMaterialCatTypeId ??
          m.typeId ??
          0
      ) || 0;
    const typeName =
      m.rawMaterialCatType?.nameEnglish ||
      m.rawMaterialCatType?.name ||
      m.typeName ||
      '';
    const uomId =
      Number(
        m.unit?.id ||
          m.unitId ||
          m.uomId ||
          (typeof m.unit === 'number' || typeof m.unit === 'string' ? m.unit : 0)
      ) || 0;
    const uomName =
      m.unit?.nameEnglish ||
      m.unit?.name ||
      m.unit?.symbolEnglish ||
      m.UOMName ||
      m.uomName ||
      m.uomSymbol ||
      m.unitSymbol ||
      m.unitName ||
      'kg';
    const rate = m.supplierRate ?? m.rate ?? m.lastPurchaseRate ?? 0;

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
      uomId,
      unitId: uomId,
      uomName,
      unitName: uomName,
      rate,
    };
  }, []);

  const cacheSnapshotRawMaterials = useCallback((list) => {
    (list || []).forEach((item) => {
      const id = item?.id ?? item?.rawMaterialId;
      if (id != null && id !== '') {
        rmCacheRef.current.set(String(id), item);
      }
    });
  }, []);

  const snapshotCategories = useMemo(() => {
    const map = new Map();
    const registerCat = (cId, cName) => {
      if (!cName) return;
      const key = String(cName).trim().toLowerCase();
      const numericId = Number(cId) || 0;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { id: numericId > 0 ? numericId : cName, name: cName });
      } else if (numericId > 0 && !(Number(existing.id) > 0)) {
        map.set(key, { id: numericId, name: existing.name });
      }
    };
    (snapshotCategoriesList || []).forEach((c) => {
      registerCat(c.id, c.name);
    });
    (localRawMaterials || []).forEach((m) => {
      registerCat(m.catId || m.rawMaterialCatId, m.categoryName || m.category);
    });
    (allCategoriesItems || []).forEach((m) => {
      registerCat(m.catId || m.rawMaterialCatId, m.categoryName || m.category);
    });
    if (map.size === 0 && Array.isArray(localCategoryTypes) && localCategoryTypes.length > 0) {
      localCategoryTypes.forEach((t) => {
        registerCat(t.id, t.name);
      });
    }
    return Array.from(map.values());
  }, [localRawMaterials, allCategoriesItems, snapshotCategoriesList, localCategoryTypes]);

  const snapshotCategoriesRef = useRef([]);
  snapshotCategoriesRef.current = snapshotCategories;

  // Load category masters for snapshot dropdown when open
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    getAllRawMaterialCategory()
      .then((res) => {
        const catData = res?.data?.data ?? res?.data ?? [];
        const catArr = Array.isArray(catData)
          ? catData
          : catData?.["Raw Material Category Details"] || catData?.categories || catData?.items || [];
        if (isMounted && Array.isArray(catArr) && catArr.length > 0) {
          setSnapshotCategoriesList(
            catArr.map((c) => ({
              id: c.id || c.rawMaterialCatId,
              name: c.nameEnglish || c.categoryName || c.name || 'Category',
            }))
          );
        }
      })
      .catch((err) => console.warn('getAllRawMaterialCategory error in snapshot:', err));
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Direct paginated search across All Categories when no specific category is selected
  useEffect(() => {
    if (!isOpen || !showAddRM || newRMCatId) return;

    let isMounted = true;
    const searchTerm = rmSearch.trim();
    const reqKey = `ALL::${searchTerm}::${unitId || 0}::${subUnitId || 0}`;
    rmFetchKeyRef.current = reqKey;
    rmLoadingMoreRef.current = false;
    rmHasMoreRef.current = false;
    setRmPage(1);
    setRmHasMore(false);
    setRmLoadingMore(false);

    const fetchAllCategoriesItems = async () => {
      setLoadingCategoryRM(true);
      try {
        const res = await getAllRawMaterialItems(
          0,
          0,
          true,
          searchTerm,
          1,
          RAW_MATERIAL_PAGE_SIZE,
          unitId,
          subUnitId
        );
        if (!isMounted || rmFetchKeyRef.current !== reqKey) return;

        const { items: rawPage, hasMore } = extractRawMaterialPage(
          res,
          1,
          RAW_MATERIAL_PAGE_SIZE
        );
        const formatted = rawPage.map((m) => formatSnapshotRawMaterial(m));
        cacheSnapshotRawMaterials(formatted);
        setAllCategoriesItems(mergePaginatedItems([], formatted, 1));
        setRmPage(1);
        rmHasMoreRef.current = hasMore;
        setRmHasMore(hasMore);
      } catch (err) {
        console.warn('getAllRawMaterialItems search error in snapshot:', err);
        if (isMounted && rmFetchKeyRef.current === reqKey) {
          setAllCategoriesItems([]);
          rmHasMoreRef.current = false;
          setRmHasMore(false);
        }
      } finally {
        if (isMounted) setLoadingCategoryRM(false);
      }
    };

    fetchAllCategoriesItems();
    return () => {
      isMounted = false;
    };
  }, [
    isOpen,
    showAddRM,
    newRMCatId,
    rmSearch,
    unitId,
    subUnitId,
    formatSnapshotRawMaterial,
    cacheSnapshotRawMaterials,
  ]);

  useEffect(() => {
    return () => {
      if (rmSearchTimerRef.current) {
        clearTimeout(rmSearchTimerRef.current);
      }
    };
  }, []);

  const handleSnapshotRmSearch = useCallback((term) => {
    const trimmed = (term ?? '').trim();
    if (rmSearchTimerRef.current) {
      clearTimeout(rmSearchTimerRef.current);
    }
    if (trimmed === rmSearchRef.current) return;
    rmSearchTimerRef.current = setTimeout(() => {
      rmSearchRef.current = trimmed;
      setRmSearch(trimmed);
    }, RAW_MATERIAL_SEARCH_DEBOUNCE_MS);
  }, []);

  const handleSnapshotRmLoadMore = useCallback(async () => {
    if (
      newRMCatId ||
      !rmHasMoreRef.current ||
      rmLoadingMoreRef.current ||
      loadingCategoryRM
    ) {
      return;
    }

    const reqKey = rmFetchKeyRef.current;
    const activeSearch = rmSearchRef.current;
    const nextPage = rmPage + 1;
    rmLoadingMoreRef.current = true;
    setRmLoadingMore(true);

    try {
      const res = await getAllRawMaterialItems(
        0,
        0,
        true,
        activeSearch,
        nextPage,
        RAW_MATERIAL_PAGE_SIZE,
        unitId,
        subUnitId
      );
      if (rmFetchKeyRef.current !== reqKey) return;

      const { items: rawPage, hasMore } = extractRawMaterialPage(
        res,
        nextPage,
        RAW_MATERIAL_PAGE_SIZE
      );
      const formatted = rawPage.map((m) => formatSnapshotRawMaterial(m));
      cacheSnapshotRawMaterials(formatted);
      setAllCategoriesItems((prev) => mergePaginatedItems(prev, formatted, nextPage));
      setRmPage(nextPage);
      rmHasMoreRef.current = hasMore;
      setRmHasMore(hasMore);
    } catch (err) {
      console.warn('Failed to load more raw materials in snapshot:', err);
    } finally {
      rmLoadingMoreRef.current = false;
      setRmLoadingMore(false);
    }
  }, [
    newRMCatId,
    rmPage,
    loadingCategoryRM,
    unitId,
    subUnitId,
    formatSnapshotRawMaterial,
    cacheSnapshotRawMaterials,
  ]);

  // Fetch backend raw materials dynamically when category is selected in snapshot via getRawMaterialByCategory API
  useEffect(() => {
    if (!isOpen || !showAddRM || !newRMCatId) {
      setBackendCategoryItems([]);
      return;
    }
    let isMounted = true;
    const matchedCat = (snapshotCategoriesRef.current || []).find(
      (c) =>
        String(c.id) === String(newRMCatId) ||
        String(c.name).toLowerCase() === String(newRMCatId).toLowerCase()
    );
    const catId = matchedCat?.id || newRMCatId;
    if (!catId) return;

    const fetchCatItems = async () => {
      setLoadingCategoryRM(true);
      try {
        const res = await getRawMaterialByCategory({ cat_id_list: catId, page: 0, size: 200 });
        const data = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(data)
          ? data
          : data?.["Raw Material Details"] || data?.rawMaterials || data?.items || data?.content || [];
        if (isMounted && Array.isArray(list)) {
          const formatted = list.map((item) =>
            formatSnapshotRawMaterial(item, matchedCat?.name || '', catId)
          );
          cacheSnapshotRawMaterials(formatted);
          setBackendCategoryItems(formatted);
        }
      } catch (err) {
        console.warn('getRawMaterialByCategory error in snapshot:', err);
      } finally {
        if (isMounted) setLoadingCategoryRM(false);
      }
    };
    fetchCatItems();
    return () => {
      isMounted = false;
    };
  }, [isOpen, showAddRM, newRMCatId, formatSnapshotRawMaterial, cacheSnapshotRawMaterials]);

  const filteredSnapshotRawMaterials = useMemo(() => {
    let baseList = [];
    if (!newRMCatId) {
      baseList =
        allCategoriesItems.length > 0 || rmSearch.trim()
          ? allCategoriesItems
          : localRawMaterials;
    } else if (backendCategoryItems.length > 0) {
      baseList = backendCategoryItems;
    } else {
      const filterLower = String(newRMCatId).toLowerCase();
      baseList = localRawMaterials.filter((m) => {
        const mCatName = String(m.categoryName || m.category || '').toLowerCase();
        const mTypeName = String(m.typeName || '').toLowerCase();
        const mCatId = String(m.catId || m.rawMaterialCatId || '');
        const mTypeId = String(m.typeId || m.rawMaterialCatTypeId || '');
        return (
          mCatId === String(newRMCatId) ||
          mTypeId === String(newRMCatId) ||
          mCatName === filterLower ||
          mCatName.includes(filterLower) ||
          mTypeName === filterLower ||
          mTypeName.includes(filterLower)
        );
      });
    }

    if (newRMId) {
      const existsInBase = baseList.some(
        (m) => String(m.id || m.rawMaterialId) === String(newRMId)
      );
      if (!existsInBase) {
        const cached = rmCacheRef.current.get(String(newRMId));
        if (cached) {
          return [cached, ...baseList];
        }
      }
    }

    return baseList;
  }, [
    localRawMaterials,
    allCategoriesItems,
    rmSearch,
    newRMCatId,
    backendCategoryItems,
    newRMId,
  ]);

  useEffect(() => {
    if (categoryTypes && categoryTypes.length > 0) setLocalCategoryTypes(categoryTypes);
    if (allRawMaterials && allRawMaterials.length > 0) setLocalRawMaterials(allRawMaterials);
  }, [categoryTypes, allRawMaterials]);

  useEffect(() => {
    setImageError(false);
    setExpandedCaptainRecipes({});
    setDeleteConfirmTarget(null);

    const nextRemoved = Array.isArray(item?.removedRawMaterialIds)
      ? item.removedRawMaterialIds.map(String)
      : [];
    const nextModified = Boolean(item?.hasModifiedRawMaterials);

    if (currentItemIdRef.current !== currentItemId) {
      currentItemIdRef.current = currentItemId;
      removedIdsRef.current = new Set(nextRemoved);
      setRemovedMaterialIds(nextRemoved);
      hasModifiedRef.current = nextModified;
      setHasModifiedMaterials(nextModified);

      if (nextModified || (Array.isArray(item?.rawMaterials) && item.rawMaterials.length > 0)) {
        setRecipeRawMaterials(Array.isArray(item?.rawMaterials) ? item.rawMaterials : []);
      } else {
        setRecipeRawMaterials([]);
      }
    } else if (nextModified || (Array.isArray(item?.rawMaterials) && item.rawMaterials.length > 0)) {
      removedIdsRef.current = new Set(nextRemoved);
      setRemovedMaterialIds(nextRemoved);
      hasModifiedRef.current = nextModified;
      setHasModifiedMaterials(nextModified);
      setRecipeRawMaterials(Array.isArray(item?.rawMaterials) ? item.rawMaterials : []);
    }

    if (item?.recipeCostingData && !isMenuPlanMode) {
      setCostingData(item.recipeCostingData);
    }
  }, [currentItemId, item?.rawMaterials, item?.hasModifiedRawMaterials, item?.removedRawMaterialIds]);

  // Synchronize master and addon ingredients into recipeRawMaterials when costingData arrives
  useEffect(() => {
    if (!costingData) return;

    const rawIngredients = Array.isArray(costingData.ingredients)
      ? costingData.ingredients
      : Array.isArray(costingData.materials)
        ? costingData.materials
        : Array.isArray(costingData.rawMaterials)
          ? costingData.rawMaterials
          : [];

    const rawAddOns = Array.isArray(costingData.addOnIngredients)
      ? costingData.addOnIngredients
      : Array.isArray(costingData.addOnRawMaterials)
        ? costingData.addOnRawMaterials
        : Array.isArray(costingData.additionalMaterials)
          ? costingData.additionalMaterials
          : [];

    if (rawIngredients.length === 0 && rawAddOns.length === 0) return;

    const effectivePax =
      Number(item?.actualPax) ||
      Number(item?.plannedPax) ||
      Number(targetPax) ||
      Number(costingData.scaledPax) ||
      Number(costingData.targetPax) ||
      1;

    const mapItem = (ing, idx, forceAddOn = false) => {
      const isAddOn = Boolean(ing.isAddOn || forceAddOn);
      const qty = Number(
        ing.convertedIngredientWeight !== undefined && ing.convertedIngredientWeight !== null
          ? ing.convertedIngredientWeight
          : ing.displayQty ?? ing.baseIngredientWeight ?? ing.requiredQty ?? 0
      );
      const rate = Number(
        ing.baseUomRate ??
        ing.effectiveUnitRate ??
        ing.displayUnitRate ??
        ing.stockUnitRate ??
        ing.unitRate ??
        ing.rate ??
        0
      );
      const amount = Number(
        ing.amount ??
        ing.totalIngredientCost ??
        ing.totalMaterialCost ??
        (qty * rate) ??
        0
      );

      return {
        id: typeof ing.id === 'number' ? ing.id : 0,
        captainRecipeId: Number(ing.captainRecipeId || 0),
        productionPlanItemId: Number(item?.id || 0),
        rawMaterialId: Number(ing.rawMaterialId || ing.id || idx + 1),
        rawMaterialName: ing.rawMaterialName || ing.name || 'Ingredient',
        rawMaterialCode: ing.rawMaterialCode || '',
        rawMaterialCatId: Number(ing.rawMaterialCatId || ing.catId || ing.categoryId || 0),
        mealTypeId: Number(item?.mealTypeId || 0),
        materialSource: isAddOn ? 'ADDITIONAL_RM' : 'RECIPE',
        requiredQty: qty,
        convertedIngredientWeight: qty,
        baseIngredientWeight: Number(ing.baseIngredientWeight ?? qty),
        quantityPerPortion: Number(
          ing.perPersonConsumptionQuantity ||
          (effectivePax > 0 ? qty / effectivePax : 0)
        ),
        rateSource: ing.rateSource || item?.rateSource || 'LAST_PURCHASE',
        unitRate: rate,
        baseUomRate: rate,
        rate: rate,
        totalMaterialCost: amount,
        amount: amount,
        uomId: Number(ing.uomId || ing.displayUomId || ing.unitId || 0),
        uomSymbol: ing.uomSymbol || ing.displayUomSymbol || ing.uomName || 'kg',
        remarks: ing.remarks || '',
        isAddOn: isAddOn,
        ...(Array.isArray(ing.brandMappings) ? { brandMappings: ing.brandMappings } : {}),
      };
    };

    const derivedMaster = rawIngredients.map((ing, idx) => mapItem(ing, idx, false));
    const derivedAddOns = rawAddOns.map((ing, idx) => mapItem(ing, idx, true));
    const removedSet = removedIdsRef.current;
    const isSavedRecipe = Number(item?.dayItemId || 0) > 0 && Array.isArray(item?.rawMaterials) && item.rawMaterials.length > 0;
    const returnedAll = [...derivedMaster, ...derivedAddOns].filter(
      (r) => !removedSet.has(String(r.rawMaterialId || r.id))
    );

    const isPaxRecalc = paxRecalcPendingRef.current;
    paxRecalcPendingRef.current = false;

    setRecipeRawMaterials((prev) => {
      if (hasModifiedRef.current && !isPaxRecalc) {
        return prev;
      }
      if (prev && prev.length > 0) {
        const prevMap = new Map(
          prev.map((p) => [String(p.rawMaterialId || p.id), p])
        );

        const baseList = isSavedRecipe && !isPaxRecalc
          ? returnedAll.filter((ret) => prevMap.has(String(ret.rawMaterialId || ret.id)))
          : returnedAll;

        const updated = baseList.map((ret) => {
          const retKey = String(ret.rawMaterialId || ret.id);
          const prevItem = prevMap.get(retKey);
          if (prevItem) {
            const carriedMeta = {
              ...(prevItem.brandId !== undefined ? { brandId: prevItem.brandId } : {}),
              ...(prevItem.brandName ? { brandName: prevItem.brandName } : {}),
              ...(Array.isArray(prevItem.brandSplits) ? { brandSplits: prevItem.brandSplits } : {}),
              ...(prevItem.brandSplitMode !== undefined ? { brandSplitMode: prevItem.brandSplitMode } : {}),
            };
            if (prevItem.isEdited) {
              const q = Number(prevItem.requiredQty);
              const r = Number(prevItem.unitRate);
              const c = Number((q * r).toFixed(2));
              return {
                ...ret,
                ...carriedMeta,
                materialSource: prevItem.materialSource || ret.materialSource,
                requiredQty: q,
                convertedIngredientWeight: q,
                baseIngredientWeight: q,
                unitRate: r,
                baseUomRate: r,
                rate: r,
                totalMaterialCost: c,
                amount: c,
                remarks: prevItem.remarks || ret.remarks,
                isEdited: true,
              };
            }
            if (prevItem.isBrandPriced) {
              const r = Number(prevItem.unitRate) || 0;
              const q = Number(ret.requiredQty) || 0;
              const c = Number((q * r).toFixed(2));
              return {
                ...ret,
                ...carriedMeta,
                materialSource: prevItem.materialSource === 'ADDITIONAL_RM' ? 'ADDITIONAL_RM' : ret.materialSource,
                remarks: prevItem.remarks || ret.remarks,
                unitRate: r,
                baseUomRate: r,
                rate: r,
                totalMaterialCost: c,
                amount: c,
                isBrandPriced: true,
              };
            }
            return {
              ...ret,
              ...carriedMeta,
              materialSource: prevItem.materialSource === 'ADDITIONAL_RM' ? 'ADDITIONAL_RM' : ret.materialSource,
              remarks: prevItem.remarks || ret.remarks,
            };
          }
          return ret;
        });

        // Retain any locally added additional RM not yet returned by backend
        const returnedIds = new Set(updated.map((u) => String(u.rawMaterialId || u.id)));
        const unreturnedAdditionals = prev.filter(
          (p) => p.materialSource === 'ADDITIONAL_RM' && !returnedIds.has(String(p.rawMaterialId || p.id))
        );

        const finalResult = [...updated, ...unreturnedAdditionals];
        return finalResult;
      }

      return returnedAll;
    });
  }, [costingData, item?.id, item?.kitchenMenuItemId]);

  const toggleCaptainRecipeExpand = (crKey) => {
    setExpandedCaptainRecipes((prev) => ({
      ...prev,
      [crKey]: !prev[crKey],
    }));
  };

  useEffect(() => {
    if (!isOpen || !item) {
      setCostingData(null);
      setCaptainPriceOverrides({});
      lastCostingKeyRef.current = '';
      paxEditedInDrawerRef.current = false;
      if (paxRecalcTimerRef.current) clearTimeout(paxRecalcTimerRef.current);
      return;
    }

    if (!itemId) return;

    const currentKey = `${isMenuPlanMode ? `mp_${menuPlanContext?.dayId || 0}_${menuPlanContext?.shiftId || 0}_${item?.dayItemId || 0}_pp_${productionPlanContext?.productionPlanId || 0}_${productionPlanContext?.productionPlanItemId || 0}_` : ''}${itemId}_${item?.recipeHeaderId || 0}_${effectiveOrgId}_${subUnitId || 0}_${effectivePax}_${portionQty}_${rateBasis}_${portionUnitIdVal || 0}_${fromDateStr}_${toDateStr}`;

    // When the user edits PAX inside the drawer, the debounced recalculateCostingForPax handles scaling
    // so we do not re-fetch stale saved DB rows (/menu-plan/raw-materials or /production-plan/raw-materials).
    if (paxEditedInDrawerRef.current) {
      return;
    }

    // If already calculated or fetched for this exact key, prevent duplicate calls
    if (lastCostingKeyRef.current === currentKey) {
      return;
    }
    lastCostingKeyRef.current = currentKey;

    const hasCostingRows = (d) =>
      Boolean(d) &&
      ((Array.isArray(d.rawMaterials) && d.rawMaterials.length > 0) ||
        (Array.isArray(d.ingredients) && d.ingredients.length > 0) ||
        (Array.isArray(d.captainRecipes) && d.captainRecipes.length > 0));

    const fetchCosting = async () => {
      setLoadingCosting(true);
      try {
        const queryParams = {
          isLpgRequired: false,
          isOtherCostRequired: false,
          isPerPersonConsumptionBasedCalculate: true,
          materialCenterOrgId: effectiveOrgId,
          organizationId: effectiveOrgId,
          ...(portionQty > 0
            ? { perPersonPortionQuantity: portionQty, portionSize: 1 }
            : {}),
          pricingBasis: rateBasis,
          targetPax: effectivePax,
          ...(item?.recipeHeaderId ? { recipeHeaderId: Number(item.recipeHeaderId) } : {}),
          ...(subUnitId && Number(subUnitId) > 0
            ? {
              subOutletId: Number(subUnitId),
              materialCenterSubOutletId: Number(subUnitId),
            }
            : {}),
          ...(portionUnitIdVal ? { perPersonPortionUnitId: Number(portionUnitIdVal) } : {}),
          ...(fromDateStr
            ? {
              fromDate: formatForBackend(fromDateStr),
              toDate: formatForBackend(toDateStr || ''),
            }
            : {}),
        };

        const res = await getRecipeCosting(itemId, queryParams);
        if (lastCostingKeyRef.current !== currentKey) return;
        const d = res?.data?.data ?? res?.data;
        if (d) {
          setCostingData(d);
          if (isMenuPlanMode) {
            seedSavedBrandsAndPrices(d);
          }
          if (typeof onCostingCalculated === 'function') {
            onCostingCalculated(item, d);
          }
        }
      } catch (err) {
        console.error('Failed to load recipe snapshot costing:', err);
      } finally {
        setLoadingCosting(false);
      }
    };

    const isUnsavedPlanItem = isProductionPlanMode
      ? !(Number(productionPlanContext?.productionPlanItemId) > 0)
      : !(Number(item?.dayItemId) > 0);

    // Menu/Production Planning (saved rows): load persisted rows first; fall back to local recipeCostingData or getRecipeCosting if empty.
    if (isMenuPlanMode && !isUnsavedPlanItem) {
      setCaptainPriceOverrides({});
      const loadMenuPlanRawMaterials = async () => {
        setLoadingCosting(true);
        try {
          const ppItemId = positiveOrUndefined(productionPlanContext?.productionPlanItemId);
          const res = isProductionPlanMode
            ? await getProductionPlanRawMaterials(
              ppItemId
                ? { productionPlanItemId: ppItemId, includeBrandMappings: true }
                : {
                  productionPlanId: positiveOrUndefined(productionPlanContext?.productionPlanId),
                  mealTypeId: positiveOrUndefined(item?.mealTypeId),
                  kitchenMenuItemId: positiveOrUndefined(item?.kitchenMenuItemId) ?? positiveOrUndefined(itemId),
                  includeBrandMappings: true,
                }
            )
            : await getMenuPlanRecipeRawMaterials({
              dayId: positiveOrUndefined(menuPlanContext?.dayId),
              shiftId: positiveOrUndefined(menuPlanContext?.shiftId),
              mealTypeId: positiveOrUndefined(item?.mealTypeId) ?? positiveOrUndefined(menuPlanContext?.mealTypeId),
              kitchenMenuItemId: positiveOrUndefined(item?.kitchenMenuItemId) ?? positiveOrUndefined(itemId),
              menuPlanDayItemId: positiveOrUndefined(item?.dayItemId),
              includeBrandMappings: true,
            });
          if (lastCostingKeyRef.current !== currentKey) return;
          const normalized = normalizeMenuPlanRawMaterials(res?.data, item);
          if (normalized.rawMaterials.length > 0 || normalized.captainRecipes.length > 0) {
            setCostingData(normalized);
            seedSavedBrandsAndPrices(normalized);
            setLoadingCosting(false);
            return;
          }
          if (hasCostingRows(item.recipeCostingData)) {
            setCostingData(item.recipeCostingData);
            seedSavedBrandsAndPrices(item.recipeCostingData);
            setLoadingCosting(false);
            return;
          }
          if (!item?.hasModifiedRawMaterials) {
            await fetchCosting();
            return;
          }
          setCostingData(normalized);
          setLoadingCosting(false);
        } catch (err) {
          console.error('Failed to load recipe raw materials:', err);
          if (hasCostingRows(item.recipeCostingData)) {
            setCostingData(item.recipeCostingData);
            seedSavedBrandsAndPrices(item.recipeCostingData);
          } else {
            notify.error(err, 'Failed to load raw materials for this recipe');
          }
          setLoadingCosting(false);
        }
      };
      loadMenuPlanRawMaterials();
      return;
    }

    // If item already has valid recipeCostingData, prime state and return without API call
    if (item.recipeCostingData) {
      setCostingData(item.recipeCostingData);
      if (hasCostingRows(item.recipeCostingData)) {
        if (isMenuPlanMode) {
          seedSavedBrandsAndPrices(item.recipeCostingData);
        }
        return;
      }
    }

    fetchCosting();
  }, [
    isOpen,
    item?.kitchenMenuItemId || item?.id,
    item?.recipeHeaderId,
    item?.portionQuantity,
    item?.actualPax,
    item?.plannedPax,
    item?.rateSource,
    item?.rateFromDate,
    item?.rateToDate,
    unitId,
    subUnitId,
    targetPax,
    item?.dayItemId,
    menuPlanContext?.dayId,
    menuPlanContext?.shiftId,
    productionPlanContext?.productionPlanId,
    productionPlanContext?.productionPlanItemId,
  ]);

  const activeCostData = costingData || item?.recipeCostingData || null;

  const recipeMadeForUnit = useMemo(() => {
    const getHeaderOrgLabel = (h) =>
      h?.orgName || h?.organizationName || h?.outletName || (h?.orgId ? `Unit #${h.orgId}` : '');

    const resolvedHeaderId = Number(item?.recipeHeaderId || activeCostData?.recipeHeaderId || 0);
    if (resolvedHeaderId > 0 && recipeHeadersForItem.length > 0) {
      const matched = recipeHeadersForItem.find((h) => Number(h.id) === resolvedHeaderId);
      const label = getHeaderOrgLabel(matched);
      if (label) return label;
    }

    const explicitOrgName =
      item?.recipeOrgName ||
      item?.recipeHeaderOrgName ||
      activeCostData?.recipeOrgName ||
      activeCostData?.recipeHeaderOrgName ||
      activeCostData?.recipeHeader?.orgName ||
      '';
    if (explicitOrgName) return explicitOrgName;

    if (recipeHeadersForItem.length === 1) {
      return getHeaderOrgLabel(recipeHeadersForItem[0]);
    }
    if (recipeHeadersForItem.length > 1) {
      if (effectiveOrgId > 0) {
        const orgMatch = recipeHeadersForItem.find((h) => Number(h.orgId) === Number(effectiveOrgId));
        const orgLabel = getHeaderOrgLabel(orgMatch);
        if (orgLabel) return orgLabel;
      }
      return Array.from(
        new Set(recipeHeadersForItem.map(getHeaderOrgLabel).filter(Boolean))
      ).join(', ');
    }
    return '';
  }, [item, activeCostData, recipeHeadersForItem, effectiveOrgId]);

  const imageUrl = resolveItemImage(item);
  const ingredientsList = useMemo(() => {
    const list = Array.isArray(activeCostData?.ingredients)
      ? activeCostData.ingredients
      : Array.isArray(item?.ingredients)
        ? item.ingredients
        : Array.isArray(item?.rawMaterials)
          ? item.rawMaterials
          : [];
    const addons = Array.isArray(activeCostData?.addOnIngredients)
      ? activeCostData.addOnIngredients
      : Array.isArray(activeCostData?.addOnRawMaterials)
        ? activeCostData.addOnRawMaterials
        : [];
    return [...list, ...addons];
  }, [activeCostData, item]);

  // Accept the array itself, or any of the likely key names
  const captainRecipesList = (() => {
    const src = activeCostData || item || {};
    if (Array.isArray(src.captainRecipes)) return src.captainRecipes;
    if (Array.isArray(src.captainReceipes)) return src.captainReceipes;
    if (Array.isArray(src.captainRecipeList)) return src.captainRecipeList;
    if (Array.isArray(src.captainRecipeResponses)) return src.captainRecipeResponses;
    if (Array.isArray(costingData)) return costingData;
    return [];
  })();

  const totalIngredientCost =
    activeCostData?.totalIngredientCost !== undefined && activeCostData?.totalIngredientCost !== null
      ? Number(activeCostData.totalIngredientCost).toFixed(2)
      : ingredientsList.length > 0
        ? ingredientsList.reduce((acc, ing) => acc + (Number(ing.amount || ing.totalIngredientCost) || 0), 0).toFixed(2)
        : item?.totalIngredientCost !== undefined && item?.totalIngredientCost !== null
          ? Number(item.totalIngredientCost).toFixed(2)
          : '0.00';

  const displayIngredients = useMemo(() => {
    if (hasModifiedMaterials || (recipeRawMaterials && recipeRawMaterials.length > 0)) {
      return recipeRawMaterials;
    }
    const removedSet = new Set(removedMaterialIds);
    return ingredientsList
      .filter((ing, idx) => !removedSet.has(String(ing.rawMaterialId || ing.id || idx + 1)))
      .map((ing, idx) => ({
        id: typeof ing.id === 'number' ? ing.id : 0,
        captainRecipeId: Number(ing.captainRecipeId || 0),
        rawMaterialId: ing.rawMaterialId || ing.id || idx + 1,
        rawMaterialName: ing.rawMaterialName || ing.name || 'Ingredient',
        rawMaterialCatId: Number(ing.rawMaterialCatId || ing.catId || 0),
        materialSource: ing.isAddOn ? 'ADDITIONAL_RM' : (ing.materialSource || 'RECIPE'),
        requiredQty: Number(
          ing.convertedIngredientWeight !== undefined && ing.convertedIngredientWeight !== null
            ? ing.convertedIngredientWeight
            : ing.displayQty ?? ing.baseIngredientWeight ?? ing.requiredQty ?? 0
        ),
        unitRate: Number(ing.baseUomRate || ing.rate || 0),
        totalMaterialCost: Number(ing.amount || ing.totalIngredientCost || 0),
        uomSymbol: ing.uomSymbol || ing.uomName || 'kg',
        uomId: Number(ing.uomId || ing.unitId || 0),
        ...(Array.isArray(ing.brandMappings) ? { brandMappings: ing.brandMappings } : {}),
      }));
  }, [hasModifiedMaterials, recipeRawMaterials, ingredientsList, removedMaterialIds]);

  // Brand per raw-material row: recipe rows by rawMaterialId, captain rows by captain recipe + rawMaterialId
  const brandMap = useMemo(
    () => item?.rawMaterialBrands || buildRawMaterialBrandMap(item),
    [item]
  );
  const canEditBrand = !readOnly && typeof onUpdateRawMaterialBrand === 'function';
  const brandMapRef = useRef(brandMap);
  brandMapRef.current = brandMap;
  const itemKey = item?.rowKey || item?.id || item?.kitchenMenuItemId;

  // Sets a direct recipe row's rate from effective-price and recomputes its amount.
  const applyDirectRate = (rawMaterialId, rate) => {
    setRecipeRawMaterials((prev) => {
      let changed = false;
      const updated = prev.map((rm) => {
        if (String(rm.rawMaterialId || rm.id) !== String(rawMaterialId)) return rm;
        const q = Number(rm.convertedIngredientWeight ?? rm.requiredQty ?? 0);
        const c = Number((q * rate).toFixed(2));
        if (rm.isBrandPriced && Number(rm.unitRate) === rate && Number(rm.totalMaterialCost) === c) return rm;
        changed = true;
        return { ...rm, unitRate: rate, baseUomRate: rate, rate, totalMaterialCost: c, amount: c, isBrandPriced: true };
      });
      if (!changed) return prev;
      if (typeof onUpdateRecipeRawMaterials === 'function') {
        const directSum = Number(
          updated.reduce((sum, r) => sum + (Number(r.totalMaterialCost) || 0), 0).toFixed(2)
        );
        const capSum = Number(totalCaptainRecipeCost) || 0;
        const nextPerPerson =
          effectivePax > 0 ? Number(((directSum + capSum) / effectivePax).toFixed(2)) : 0;
        onUpdateRecipeRawMaterials(itemKey, updated, {
          removedRawMaterialIds: Array.from(removedIdsRef.current),
          directCost: directSum,
          costPerPortion: nextPerPerson,
        });
      }
      return updated;
    });
  };

  // Menu Planning: POST effective-prices for one or more (raw material, brand) rows in a single call,
  // using the page's unit, sub-unit, rate source and date range, then update each row's rate and amount.
  // entries: [{ rawMaterialId, captainRecipeKey, brandId }]
  const applyBrandPrices = async (entries) => {
    if (!isMenuPlanMode) return;
    const rows = (entries || [])
      .map((e) => {
        const rmId = Number(e?.rawMaterialId) || 0;
        const isCaptain = e?.captainRecipeKey !== undefined && e?.captainRecipeKey !== null;
        return {
          rmId,
          isCaptain,
          brandId: toBrandIdPayload(e?.brandId),
          reqKey: `${isCaptain ? e.captainRecipeKey : 'rm'}|${rmId}`,
        };
      })
      .filter((r) => r.rmId > 0);
    if (rows.length === 0) return;
    rows.forEach((r) => {
      r.seq = (priceReqSeqRef.current[r.reqKey] || 0) + 1;
      priceReqSeqRef.current[r.reqKey] = r.seq;
    });
    // pricingBasis = the rate method chosen for this recipe. Date-based methods also send the
    // chosen From / To dates (To defaults to today when only From is set), as the page's costing does.
    const pricingBasis = rateBasis || 'LAST_PURCHASE';
    const fromDmy = toDmyDate(fromDateStr);
    const useDates = DATE_BASED_PRICING.includes(pricingBasis) && Boolean(fromDmy);
    const seen = new Set();
    const items = [];
    rows.forEach((r) => {
      const k = `${r.rmId}|${r.brandId ?? 'null'}`;
      if (seen.has(k)) return;
      seen.add(k);
      items.push({ rawMaterialId: r.rmId, brandId: r.brandId });
    });
    try {
      const res = await getRawMaterialEffectivePrices({
        items,
        rawMaterialIds: Array.from(new Set(rows.map((r) => r.rmId))),
        organizationId: positiveOrUndefined(effectiveOrgId),
        subOutletId: positiveOrUndefined(subUnitId),
        pricingBasis,
        ...(useDates
          ? { fromDate: fromDmy, toDate: toDmyDate(toDateStr) || localTodayDmy() }
          : {}),
      });
      const priceEntries = extractEffectivePriceEntries(res?.data);
      const captainUpdates = {};
      rows.forEach((r) => {
        if (priceReqSeqRef.current[r.reqKey] !== r.seq) return;
        const rate = findEffectivePrice(priceEntries, r.rmId, r.brandId);
        if (rate === null) {
          console.warn('effective-prices returned no rate for raw material', r.rmId, 'brand', r.brandId, res?.data);
          return;
        }
        if (r.isCaptain) captainUpdates[r.reqKey] = rate;
        else applyDirectRate(r.rmId, rate);
      });
      if (Object.keys(captainUpdates).length > 0) {
        setCaptainPriceOverrides((prev) => {
          const changed = Object.entries(captainUpdates).some(([k, v]) => prev[k] !== v);
          return changed ? { ...prev, ...captainUpdates } : prev;
        });
      }
    } catch (err) {
      console.warn('Failed to load effective prices', items, err);
    }
  };

  const recalculateCostingForPax = async (newPaxNum) => {
    if (!itemId || !(Number(newPaxNum) > 0)) return;
    paxRecalcPendingRef.current = true;
    const additionals = (recipeRawMaterials || []).filter(
      (m) => m.materialSource === 'ADDITIONAL_RM'
    );
    if (additionals.length > 0) {
      await recalculateWithAddons(additionals, Number(newPaxNum));
      return;
    }

    setLoadingCosting(true);
    try {
      const queryParams = {
        isLpgRequired: false,
        isOtherCostRequired: false,
        isPerPersonConsumptionBasedCalculate: true,
        materialCenterOrgId: effectiveOrgId,
        organizationId: effectiveOrgId,
        ...(portionQty > 0
          ? { perPersonPortionQuantity: portionQty, portionSize: 1 }
          : {}),
        pricingBasis: rateBasis,
        targetPax: Number(newPaxNum),
        ...(item?.recipeHeaderId ? { recipeHeaderId: Number(item.recipeHeaderId) } : {}),
        ...(subUnitId && Number(subUnitId) > 0
          ? {
            subOutletId: Number(subUnitId),
            materialCenterSubOutletId: Number(subUnitId),
          }
          : {}),
        ...(portionUnitIdVal ? { perPersonPortionUnitId: Number(portionUnitIdVal) } : {}),
        ...(fromDateStr
          ? {
            fromDate: formatForBackend(fromDateStr),
            toDate: formatForBackend(toDateStr || ''),
          }
          : {}),
      };

      const res = await getRecipeCosting(itemId, queryParams);
      const d = res?.data?.data ?? res?.data;
      if (d) {
        setCostingData(d);
        if (isMenuPlanMode) {
          seedSavedBrandsAndPrices(d);
        }
        if (typeof onCostingCalculated === 'function') {
          onCostingCalculated(item, d);
        }
      }
    } catch (err) {
      console.error('Failed to recalculate recipe costing for PAX:', err);
    } finally {
      setLoadingCosting(false);
    }
  };

  useEffect(() => {
    const parentRaw = item?.actualPax ?? item?.plannedPax ?? targetPax;
    const openedNow = isOpen && !wasOpenForPaxRef.current;
    const switchedItem = isOpen && lastItemKeyForPaxRef.current !== itemKey;
    wasOpenForPaxRef.current = Boolean(isOpen);
    lastItemKeyForPaxRef.current = isOpen ? itemKey : null;

    if (!isOpen) {
      lastSentPaxRef.current = null;
      return;
    }

    if (openedNow || switchedItem) {
      paxEditedInDrawerRef.current = false;
      lastSentPaxRef.current = null;
      setPaxDraft(
        parentRaw !== undefined && parentRaw !== null && parentRaw !== ''
          ? String(parentRaw)
          : String(effectivePax || 1)
      );
      return;
    }

    if (
      lastSentPaxRef.current !== null &&
      String(parentRaw ?? '') === String(lastSentPaxRef.current)
    ) {
      return;
    }

    if (parentRaw !== undefined && parentRaw !== null) {
      setPaxDraft(String(parentRaw));
    }
  }, [isOpen, itemKey, item?.actualPax, item?.plannedPax, targetPax, effectivePax]);

  const handleDrawerPaxChange = (val) => {
    if (val !== '' && !/^\d*\.?\d*$/.test(val)) return;
    paxEditedInDrawerRef.current = true;
    lastSentPaxRef.current = val;
    setPaxDraft(val);
    onTargetPaxChange?.(val);

    if (paxRecalcTimerRef.current) clearTimeout(paxRecalcTimerRef.current);
    const num = Number(val);
    if (val !== '' && num > 0) {
      paxRecalcTimerRef.current = setTimeout(() => {
        recalculateCostingForPax(num);
      }, 450);
    }
  };

  // After /menu-plan/raw-materials loads: adopt brands saved on the rows (if none chosen yet) and
  // price every row that already has a brand in one effective-prices call. Rows without one are
  // priced when their dropdown auto-selects the default brand.
  const seedSavedBrandsAndPrices = (data) => {
    const map = brandMapRef.current;
    const toPrice = [];
    const visit = (rm, crKey) => {
      const rmId = Number(rm?.rawMaterialId) || 0;
      if (!(rmId > 0)) return;
      let sel = getRawMaterialBrand(map, rmId, crKey);
      const savedSplits = Array.isArray(rm?.brandSplits) ? normalizeDrawerBrandSplits(rm.brandSplits) : [];
      if (!sel && (rm?.brandId !== undefined || savedSplits.length > 0)) {
        sel = {
          brandId: rm?.brandId === undefined ? undefined : toBrandIdPayload(rm.brandId),
          brandName: rm?.brandName || '',
          ...(savedSplits.length > 0 ? { brandSplits: savedSplits } : {}),
          ...(savedSplits.length > 1 ? { brandSplitMode: true } : {}),
        };
        if (canEditBrand) {
          onUpdateRawMaterialBrand(itemKey, {
            rawMaterialId: rmId,
            captainRecipeKey: crKey,
            brandId: sel.brandId,
            brandName: sel.brandName,
            ...(savedSplits.length > 0 ? { brandSplits: savedSplits } : {}),
            ...(savedSplits.length > 1 ? { brandSplitMode: true } : {}),
          });
        }
      } else if (!sel && canEditBrand && Array.isArray(rm?.brandMappings)) {
        const def = rm.brandMappings.find(
          (b) => b?.isDefault && (b?.isActive === undefined || b?.isActive === null || Boolean(b.isActive))
        );
        const defId = def ? toBrandIdPayload(def.brandId ?? def.brand?.id ?? def.id) : null;
        sel = {
          brandId: defId,
          brandName: def ? (def.brandName || def.brand?.name || def.name || '') : '',
        };
        onUpdateRawMaterialBrand(itemKey, {
          rawMaterialId: rmId,
          captainRecipeKey: crKey,
          brandId: sel.brandId,
          brandName: sel.brandName,
        });
      }
      if (sel && sel.brandId !== undefined) {
        toPrice.push({ rawMaterialId: rmId, captainRecipeKey: crKey, brandId: sel.brandId });
      }
    };
    (data?.rawMaterials || data?.ingredients || []).forEach((rm) => visit(rm, undefined));
    (data?.captainRecipes || []).forEach((cr) => {
      const crKey = getCaptainRecipeBrandKey(cr);
      (cr.ingredients || []).forEach((rm) => visit(rm, crKey));
    });
    applyBrandPrices(toPrice);
  };

  const isRowInSplitMode = (rawMaterialId, captainRecipeKey) => {
    if (!allowBrandSplit) return false;
    const rmId = Number(rawMaterialId) || 0;
    const sel = getRawMaterialBrand(brandMap, rmId, captainRecipeKey);
    const existingSplits = normalizeDrawerBrandSplits(sel?.brandSplits);
    return Boolean(sel?.brandSplitMode ?? existingSplits.length > 1);
  };

  const exitSplitMode = (rawMaterialId, captainRecipeKey) => {
    const rmId = Number(rawMaterialId) || 0;
    const sel = getRawMaterialBrand(brandMap, rmId, captainRecipeKey);
    const existingSplits = normalizeDrawerBrandSplits(sel?.brandSplits);
    const firstValid = existingSplits.find((s) => s.brandId !== undefined);
    const fallbackBrandId = firstValid ? toBrandIdPayload(firstValid.brandId) : sel?.brandId;
    const fallbackBrandName = firstValid?.brandName || sel?.brandName || '';
    const targetItemKey = item.rowKey || item.id || item.kitchenMenuItemId;
    onUpdateRawMaterialBrand?.(targetItemKey, {
      rawMaterialId: rmId,
      captainRecipeKey,
      brandId: fallbackBrandId,
      brandName: fallbackBrandName,
      brandSplits: [],
      brandSplitMode: false,
    });
  };

  const renderBrandSplitSubRow = ({
    rawMaterialId,
    rawMaterialName,
    captainRecipeKey,
    brandMappings,
    totalQty = 0,
    unitSymbol = '',
    colSpan = 6,
    rowKey,
  }) => {
    if (!showBrand || !isRowInSplitMode(rawMaterialId, captainRecipeKey)) return null;
    const rmId = Number(rawMaterialId) || 0;
    const sel = getRawMaterialBrand(brandMap, rmId, captainRecipeKey);
    const existingSplits = normalizeDrawerBrandSplits(sel?.brandSplits);
    const targetItemKey = item.rowKey || item.id || item.kitchenMenuItemId;
    const shortUom = getShortUnit(unitSymbol || 'kg');

    return (
      <tr key={`${rowKey}-splits`} className="bg-blue-50/20">
        <td colSpan={colSpan} className="px-3 pb-3 pt-1">
          <div className="ml-2 rounded-xl border border-blue-200/80 bg-white p-3 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-100 pb-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-[#084E92]">
                  Brand Split — {rawMaterialName}
                </span>
                <span className="text-[10.5px] text-slate-500 font-medium">
                  Required Qty:{' '}
                  <strong className="text-slate-800">
                    {Number(totalQty || 0).toFixed(3)} {shortUom}
                  </strong>
                </span>
              </div>
              {rmId > 0 && canEditBrand && (
                <button
                  type="button"
                  onClick={() => exitSplitMode(rmId, captainRecipeKey)}
                  className="text-[10.5px] font-semibold text-[#084E92] hover:underline bg-transparent border-0 p-0 cursor-pointer"
                >
                  Use single brand
                </button>
              )}
            </div>
            <BrandSplitEditor
              rawMaterialId={rmId}
              outletId={effectiveOrgId || undefined}
              subOutletId={Number(subUnitId) || undefined}
              brandMappings={brandMappings}
              splits={existingSplits}
              onChange={(nextSplits) => {
                const list = nextSplits || [];
                if (list.length === 0) {
                  exitSplitMode(rmId, captainRecipeKey);
                  return;
                }
                const first = list[0];
                const nextBrandId = !first
                  ? null
                  : first.brandId === undefined
                    ? undefined
                    : toBrandIdPayload(first.brandId);
                const nextBrandName = first?.brandName || '';
                onUpdateRawMaterialBrand?.(targetItemKey, {
                  rawMaterialId: rmId,
                  captainRecipeKey,
                  brandId: nextBrandId,
                  brandName: nextBrandName,
                  brandSplits: list,
                  brandSplitMode: true,
                });
                if (canEditBrand && nextBrandId !== undefined) {
                  applyBrandPrices([{ rawMaterialId: rmId, captainRecipeKey, brandId: nextBrandId }]);
                }
              }}
              totalQty={Number(totalQty) || 0}
              qtyKey={BRAND_SPLIT_QTY_KEY}
              unitSymbol={shortUom}
              disabled={!canEditBrand}
            />
          </div>
        </td>
      </tr>
    );
  };

  const renderBrandSelect = (
    rawMaterialId,
    captainRecipeKey,
    brandMappings,
    totalQty = 0,
    unitSymbol = ''
  ) => {
    const rmId = Number(rawMaterialId) || 0;
    const sel = getRawMaterialBrand(brandMap, rmId, captainRecipeKey);
    const existingSplits = normalizeDrawerBrandSplits(sel?.brandSplits);
    const splitMode = isRowInSplitMode(rmId, captainRecipeKey);
    const targetItemKey = item.rowKey || item.id || item.kitchenMenuItemId;

    if (splitMode) {
      const splitCount = existingSplits.length;
      const allocatedSum = existingSplits.reduce(
        (acc, s) => acc + (Number(s?.[BRAND_SPLIT_QTY_KEY]) || 0),
        0
      );
      const totalRounded = Math.round(Number(totalQty || 0) * 1e6) / 1e6;
      const sumRounded = Math.round(allocatedSum * 1e6) / 1e6;
      const isBalanced = splitCount > 0 && Math.abs(totalRounded - sumRounded) <= 1e-6;
      const shortUom = getShortUnit(unitSymbol || 'kg');

      return (
        <div className="space-y-1 min-w-[170px]">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold border ${
              isBalanced
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <span>
              Split ({splitCount} {splitCount === 1 ? 'brand' : 'brands'}) · {sumRounded}/{totalRounded} {shortUom}
            </span>
          </div>
          {rmId > 0 && canEditBrand && (
            <button
              type="button"
              onClick={() => exitSplitMode(rmId, captainRecipeKey)}
              className="block text-[10px] font-semibold text-[#084E92] hover:underline bg-transparent border-0 p-0 cursor-pointer"
            >
              Use single brand
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-1 min-w-[170px]">
        <BrandDropdown
          name={`brand-${captainRecipeKey ?? 'rm'}-${rmId}`}
          rawMaterialId={rmId}
          outletId={effectiveOrgId || undefined}
          subOutletId={Number(subUnitId) || undefined}
          value={sel ? sel.brandId : undefined}
          savedBrandName={sel?.brandName || ''}
          brandMappings={brandMappings}
          onChange={(brandId, brand) => {
            onUpdateRawMaterialBrand?.(targetItemKey, {
              rawMaterialId: rmId,
              captainRecipeKey,
              brandId,
              brandName: brand?.name || (sel && sel.brandId === brandId ? sel.brandName : ''),
              ...(allowBrandSplit ? { brandSplits: [], brandSplitMode: false } : {}),
            });
            if (canEditBrand) applyBrandPrices([{ rawMaterialId: rmId, captainRecipeKey, brandId }]);
          }}
          autoSelectDefault={canEditBrand}
          readOnly={!canEditBrand}
          className="w-full min-w-[170px]"
        />
        {rmId > 0 && canEditBrand && allowBrandSplit && (
          <button
            type="button"
            onClick={() => {
              const total = Number(totalQty) || 0;
              const initialSplits =
                existingSplits.length > 0
                  ? existingSplits
                  : [
                      {
                        brandId: sel ? sel.brandId : undefined,
                        brandName: sel?.brandName || '',
                        [BRAND_SPLIT_QTY_KEY]: total > 0 ? String(total) : '',
                      },
                    ];
              onUpdateRawMaterialBrand?.(targetItemKey, {
                rawMaterialId: rmId,
                captainRecipeKey,
                brandId: sel ? sel.brandId : undefined,
                brandName: sel?.brandName || '',
                brandSplits: initialSplits,
                brandSplitMode: true,
              });
            }}
            className="text-[10px] font-semibold text-[#084E92] hover:underline bg-transparent border-0 p-0 cursor-pointer"
          >
            Split by brand
          </button>
        )}
      </div>
    );
  };

  const effectiveDirectCost = useMemo(() => {
    if (hasModifiedMaterials || (recipeRawMaterials && recipeRawMaterials.length > 0)) {
      return recipeRawMaterials
        .reduce((sum, ing) => sum + (Number(ing.totalMaterialCost) || 0), 0)
        .toFixed(2);
    }
    return totalIngredientCost;
  }, [hasModifiedMaterials, recipeRawMaterials, totalIngredientCost]);

  // Captain recipes with brand rates (effective-price) applied. The captain total is scaled by the
  // change in its raw-material amounts, so it stays the "used" cost rather than the batch cost.
  const hasCaptainOverrides = Object.keys(captainPriceOverrides).length > 0;
  const pricedCaptainRecipes = !hasCaptainOverrides
    ? captainRecipesList
    : captainRecipesList.map((cr) => {
      const crKey = getCaptainRecipeBrandKey(cr);
      const subs = Array.isArray(cr.ingredients) ? cr.ingredients : [];
      let touched = false;
      let oldSum = 0;
      let newSum = 0;
      const ingredients = subs.map((sub) => {
        const oldAmt = Number(sub.amount ?? sub.totalIngredientCost ?? 0) || 0;
        oldSum += oldAmt;
        const r = captainPriceOverrides[`${crKey}|${Number(sub.rawMaterialId) || 0}`];
        if (r === undefined) {
          newSum += oldAmt;
          return sub;
        }
        touched = true;
        const q = firstNumber(sub.convertedIngredientWeight, sub.baseIngredientWeight, sub.displayQty) ?? 0;
        const a = Number((q * r).toFixed(2));
        newSum += a;
        return { ...sub, baseUomRate: r, amount: a, totalIngredientCost: a };
      });
      if (!touched) return cr;
      const oldTotal = Number(cr.totalCost ?? 0) || 0;
      const totalCost = oldSum > 0 ? Number(((oldTotal * newSum) / oldSum).toFixed(2)) : Number(newSum.toFixed(2));
      return { ...cr, ingredients, totalCost };
    });

  // Uses totalCost (used amount), not the batch cost
  const totalCaptainRecipeCost =
    !hasCaptainOverrides && activeCostData?.totalCaptainRecipeCost != null
      ? Number(activeCostData.totalCaptainRecipeCost).toFixed(2)
      : pricedCaptainRecipes.reduce((acc, cr) => acc + (Number(cr.totalCost) || 0), 0).toFixed(2);

  const totalRecipeCost =
    !hasModifiedMaterials &&
    activeCostData?.totalRecipeCost !== undefined &&
    activeCostData?.totalRecipeCost !== null &&
    recipeRawMaterials.length === 0
      ? Number(activeCostData.totalRecipeCost).toFixed(2)
      : (Number(effectiveDirectCost) + Number(totalCaptainRecipeCost)).toFixed(2);

  const rateSourceDisplay = activeCostData?.pricingBasis || item?.rateSource || 'LAST_PURCHASE';

  // Resolved unit and sub-unit labels with fallback cascade
  const resolvedUnitDisplay =
    unitName ||
    item?.organizationName ||
    activeCostData?.organizationName ||
    (unitId ? `Unit #${unitId}` : '—');

  const resolvedSubUnitDisplay =
    subUnitName ||
    item?.subOutletName ||
    activeCostData?.subOutletName ||
    '';

  // Per Person Data resolution from API response
  const perPersonQty =
    activeCostData?.perPersonConsumptionQuantity !== undefined && activeCostData?.perPersonConsumptionQuantity !== null
      ? Number(activeCostData.perPersonConsumptionQuantity).toFixed(2)
      : item?.portionQuantity !== undefined && item?.portionQuantity !== ''
        ? Number(item.portionQuantity).toFixed(2)
        : activeCostData?.portionSize !== undefined && activeCostData?.portionSize !== null
          ? Number(activeCostData.portionSize).toFixed(2)
          : '—';

  const perPersonUnit = getShortUnit(
    activeCostData?.perPersonConsumptionUnitSymbol ||
    item?.perPersonConsumptionUnitSymbol ||
    item?.portionUnitSymbol ||
    'g'
  );

  const resolvedTargetPax =
    activeCostData?.scaledPax ??
    activeCostData?.targetPax ??
    item?.actualPax ??
    item?.plannedPax ??
    targetPax ??
    1;

  const costPerPersonVal = hasModifiedMaterials
    ? (Number(resolvedTargetPax) > 0
        ? (Number(totalRecipeCost) / Number(resolvedTargetPax)).toFixed(2)
        : '0.00')
    : activeCostData?.costPerPerson !== undefined && activeCostData?.costPerPerson !== null
      ? Number(activeCostData.costPerPerson).toFixed(2)
      : item?.costPerPortion !== undefined && item?.costPerPortion !== null
        ? Number(item.costPerPortion).toFixed(2)
        : '0.00';

  const resolvedScaledWeight =
    activeCostData?.scaledWeight !== undefined && activeCostData?.scaledWeight !== null
      ? Number(activeCostData.scaledWeight).toFixed(2)
      : activeCostData?.displayScaledWeight !== undefined && activeCostData?.displayScaledWeight !== null
        ? Number(activeCostData.displayScaledWeight).toFixed(2)
        : item?.totalPlannedQty !== undefined && item?.totalPlannedQty !== ''
          ? Number(item.totalPlannedQty).toFixed(2)
          : item?.plannedQty !== undefined && item?.plannedQty !== ''
            ? Number(item.plannedQty).toFixed(2)
            : '—';

  const resolvedWeightUnit =
    activeCostData?.scaledWeightUnitSymbol ||
    activeCostData?.displayScaledWeightUnitSymbol ||
    activeCostData?.uomSymbol ||
    item?.scaledWeightUnitSymbol ||
    item?.uomSymbol ||
    item?.unitSymbol ||
    item?.unitName ||
    'kg';

  if (!isOpen || !item) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex justify-end">
      <div className={`w-full ${showBrand ? 'max-w-5xl' : 'max-w-3xl'} bg-white h-full shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-200`}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <FileText size={18} className="text-[#084E92]" />
            <h3 className="text-sm font-bold text-gray-900 truncate">
              {item.itemName} – Recipe Snapshot
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs text-gray-700 flex-1">
          {/* Card Top Banner with Menu Item Image */}
          <div className="border border-gray-100 rounded-xl p-3.5 bg-gray-50/50 flex items-center gap-3">
            <div className="w-14 h-14 rounded-lg bg-gray-100 border border-slate-200/80 overflow-hidden flex items-center justify-center shrink-0">
              {imageUrl && !imageError ? (
                <img
                  src={imageUrl}
                  alt={item.itemName || 'Menu Item'}
                  className="w-full h-full object-cover"
                  loading="lazy"
                  onError={() => setImageError(true)}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-blue-50 text-[#084E92]">
                  <UtensilsCrossed size={20} />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-gray-900">{item.itemName}</h4>
              {recipeMadeForUnit && (
                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-blue-50 text-[#084E92] border border-blue-100 max-w-full"
                    title={`Recipe made for ${recipeMadeForUnit}`}
                  >
                    <Building2 size={10} className="shrink-0" />
                    <span className="truncate">Recipe Made For: {recipeMadeForUnit}</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Key Indicators */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="border border-gray-100 bg-gray-50/40 rounded-xl p-2.5">
              <span className="text-[10px] text-gray-400 font-semibold flex items-center justify-center gap-1">
                <Tag size={10} /> Rate Source
              </span>
              <span className="font-bold text-gray-800 mt-0.5 block truncate" title={rateSourceDisplay}>
                {rateSourceDisplay}
              </span>
            </div>

            <div className="border border-gray-100 bg-gray-50/40 rounded-xl p-2.5">
              <span className="text-[10px] text-gray-400 font-semibold flex items-center justify-center gap-1">
                <Building2 size={10} /> Unit
              </span>
              <span className="font-bold text-gray-800 mt-0.5 block truncate" title={resolvedUnitDisplay}>
                {resolvedUnitDisplay}
              </span>
              {resolvedSubUnitDisplay && (
                <span className="text-[10px] text-slate-500 block truncate" title={resolvedSubUnitDisplay}>
                  {resolvedSubUnitDisplay}
                </span>
              )}
            </div>

            <div className="border border-gray-100 bg-gray-50/40 rounded-xl p-2.5">
              <span className="text-[10px] text-gray-400 font-semibold flex items-center justify-center gap-1">
                <Calendar size={10} /> Target PAX
              </span>
              {!readOnly ? (
                <div className="mt-1 flex items-center justify-center gap-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={paxDraft}
                    onChange={(e) => handleDrawerPaxChange(e.target.value)}
                    placeholder="0"
                    aria-label="Target PAX"
                    className="w-20 h-7 px-2 text-center text-xs font-bold text-gray-800 bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                  />
                  <span className="text-[11px] font-bold text-gray-600">PAX</span>
                </div>
              ) : (
                <span className="font-bold text-gray-800 mt-0.5 block">
                  {resolvedTargetPax} PAX
                </span>
              )}
            </div>

            <div className="border border-gray-100 bg-gray-50/40 rounded-xl p-2.5">
              <span className="text-[10px] text-gray-400 font-semibold flex items-center justify-center gap-1">
                <Scale size={10} /> Planned Qty
              </span>
              <span className="font-bold text-gray-800 mt-0.5 block">
                {resolvedScaledWeight} {resolvedWeightUnit}
              </span>
            </div>
          </div>

          {/* A. Ingredients Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-gray-900 text-xs">A. Ingredients Breakdown</h5>
              {loadingCosting && (
                <span className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Loader2 size={11} className="animate-spin text-[#084E92]" />
                  Loading rates...
                </span>
              )}
            </div>

            {/* Direct Ingredients Sub-table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5">
                  <UtensilsCrossed size={12} className="text-[#084E92]" />
                  Direct Raw Materials ({displayIngredients.length})
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-gray-500">
                    Subtotal: ₹{effectiveDirectCost}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => setShowAddRM(!showAddRM)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-[#084E92] bg-blue-50 hover:bg-blue-100 transition cursor-pointer"
                    >
                      <Plus size={11} />
                      Add Additional RM
                    </button>
                  )}
                </div>
              </div>

              {/* Add Additional RM Form */}
              {!readOnly && showAddRM && (
                <div className="p-3.5 bg-gradient-to-br from-blue-50/70 to-slate-50 border border-blue-200/80 rounded-xl space-y-3 animate-in fade-in duration-150 shadow-xs">
                  <div className="flex items-center justify-between pb-1.5 border-b border-blue-100">
                    <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <Sparkles size={13} className="text-[#084E92]" />
                      Add Additional Raw Material to Recipe
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddRM(false)}
                      className="text-gray-400 hover:text-gray-600 cursor-pointer p-0.5 rounded"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  {/* Row 1: Category Filter & Raw Material */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-5">
                      <div className="h-5 flex items-center mb-1">
                        <label className="text-[10px] font-semibold text-gray-600 leading-none">
                          Category Filter
                        </label>
                      </div>
                      <SearchableSelect
                        value={String(newRMCatId ?? '')}
                        onChange={(e) => {
                          rmSelectReqRef.current = '';
                          setNewRMCatId(e.target.value);
                          setNewRMId('');
                          setNewRMName('');
                          if (rmSearchTimerRef.current) clearTimeout(rmSearchTimerRef.current);
                          rmSearchRef.current = '';
                          setRmSearch('');
                        }}
                        options={[
                          { value: '', label: 'All Categories' },
                          ...snapshotCategories.map((cat) => ({
                            value: String(cat.id || cat.name),
                            label: cat.name,
                          })),
                        ]}
                        placeholder="All Categories"
                        className="w-full h-9 text-xs"
                      />
                    </div>

                    <div className="sm:col-span-7">
                      <div className="h-5 flex items-center justify-between gap-2 mb-1">
                        <label className="text-[10px] font-semibold text-gray-600 leading-none">
                          Raw Material <span className="text-rose-500">*</span>
                        </label>
                        <QuickAddIcon
                          title="Add New Raw Material"
                          onClick={() => setIsQuickAddRMModalOpen(true)}
                        />
                      </div>
                      <SearchableSelect
                        value={newRMId}
                        loading={loadingCategoryRM}
                        onSearch={!newRMCatId ? handleSnapshotRmSearch : undefined}
                        onLoadMore={!newRMCatId ? handleSnapshotRmLoadMore : undefined}
                        hasMore={!newRMCatId && rmHasMore}
                        loadingMore={!newRMCatId && rmLoadingMore}
                        onChange={async (e) => {
                          const val = e.target.value;
                          rmSelectReqRef.current = String(val || '');
                          setNewRMId(val);
                          if (!val) {
                            setNewRMName('');
                            setNewRMUom('kg');
                            setNewRMUnitId(0);
                            setNewRMRate(0);
                            return;
                          }

                          const resolveCatValue = (catIdVal, catNameVal) => {
                            const numericId = Number(catIdVal) || 0;
                            const cleanName = String(catNameVal || '').trim().toLowerCase();
                            const foundCat = snapshotCategories.find(
                              (c) =>
                                (numericId > 0 && Number(c.id) === numericId) ||
                                (cleanName && String(c.name || '').trim().toLowerCase() === cleanName)
                            );
                            if (foundCat) return String(foundCat.id || foundCat.name);
                            if (numericId > 0) return String(numericId);
                            return catNameVal ? String(catNameVal) : '';
                          };

                          const matched =
                            filteredSnapshotRawMaterials.find(
                              (m) => String(m.id || m.rawMaterialId) === String(val)
                            ) || rmCacheRef.current.get(String(val));

                          if (matched) {
                            cacheSnapshotRawMaterials([matched]);
                            setNewRMName(matched.rawMaterialName || matched.name);
                            setNewRMUom(
                              matched.UOMName ||
                                matched.uomName ||
                                matched.unitName ||
                                matched.uomSymbol ||
                                'kg'
                            );
                            setNewRMUnitId(matched.uomId || matched.unitId || 0);
                            setNewRMRate(matched.rate || 0);

                            const immediateCatVal = resolveCatValue(
                              matched.catId || matched.rawMaterialCatId,
                              matched.categoryName
                            );
                            if (immediateCatVal) {
                              setNewRMCatId(immediateCatVal);
                            }

                            // If list response omitted category ID/name, auto-fetch via getRawMaterialById without disturbing newRMId
                            if (!(Number(matched.catId || matched.rawMaterialCatId) > 0)) {
                              try {
                                const detailRes = await getRawMaterialById(val);
                                if (rmSelectReqRef.current !== String(val)) return;
                                const rawDetail =
                                  detailRes?.data?.data?.['Raw Material Details']?.[0] ||
                                  detailRes?.data?.data ||
                                  detailRes?.data;
                                if (rawDetail && typeof rawDetail === 'object') {
                                  const enriched = formatSnapshotRawMaterial(rawDetail);
                                  cacheSnapshotRawMaterials([
                                    { ...matched, ...enriched },
                                  ]);
                                  const fetchedCatVal = resolveCatValue(
                                    enriched.catId || enriched.rawMaterialCatId,
                                    enriched.categoryName
                                  );
                                  if (fetchedCatVal) {
                                    setNewRMCatId(fetchedCatVal);
                                  }
                                }
                              } catch (err) {
                                console.warn('getRawMaterialById category lookup failed:', err);
                              }
                            }
                          } else {
                            setNewRMName('');
                            setNewRMUom('kg');
                            setNewRMUnitId(0);
                            setNewRMRate(0);
                          }
                        }}
                        options={filteredSnapshotRawMaterials.map((m) => {
                          const displayUom = m.UOMName || m.uomName || m.unitName || m.uomSymbol;
                          return {
                            value: String(m.id || m.rawMaterialId),
                            label: `${m.rawMaterialName || m.name}${displayUom ? ` (${displayUom})` : ''}`,
                          };
                        })}
                        placeholder={loadingCategoryRM ? "Loading items..." : "Select Raw Material..."}
                        className="w-full h-9 text-xs"
                      />
                    </div>
                  </div>

                  {/* Row 2: Quantity */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-12">
                      <label className="text-[10px] font-semibold text-gray-600 block mb-1">
                        Quantity Per Person <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Qty"
                          value={newRMQty}
                          onChange={(e) => setNewRMQty(e.target.value)}
                          className="w-full h-8 pl-2.5 pr-12 rounded-lg border border-slate-200 bg-white text-xs font-semibold focus:border-[#084E92] focus:outline-none"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {newRMUom || 'kg'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-blue-100/60">
                    <button
                      type="button"
                      onClick={() => setShowAddRM(false)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRMToRecipe}
                      className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#084E92] text-white hover:bg-[#063c70] transition shadow-xs cursor-pointer flex items-center gap-1.5"
                    >
                      <Plus size={13} />
                      Add to Recipe
                    </button>
                  </div>
                </div>
              )}

              <div className="border border-gray-200 rounded-xl overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="bg-gray-50 text-gray-500 font-semibold border-b border-gray-200">
                    <tr>
                      <th className="py-2 px-3 text-left min-w-[180px]">Ingredient</th>
                      {showBrand && (
                        <th className="py-2 px-3 text-left w-[200px] min-w-[190px]">
                          Brand
                        </th>
                      )}
                      <th className="py-2 px-3 text-left whitespace-nowrap">Gross Qty</th>
                      <th className="py-2 px-3 text-left whitespace-nowrap">Base UOM Rate</th>
                      <th className="py-2 px-3 text-right whitespace-nowrap">Amount</th>
                      <th className="py-2 px-3 text-center w-24">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {displayIngredients.length === 0 ? (
                      <tr>
                        <td colSpan={showBrand ? 6 : 5} className="py-8 text-center text-gray-400 text-xs">
                          {loadingCosting ? 'Fetching ingredient costs...' : 'No ingredients found for this recipe.'}
                        </td>
                      </tr>
                    ) : (
                      displayIngredients.map((ing, idx) => {
                        const isAdditional = ing.materialSource === 'ADDITIONAL_RM';
                        const rawId = ing.rawMaterialId || ing.id || idx;
                        const isEditing = String(editingRMId) === String(rawId);
                        const grossQtyVal =
                          ing.convertedIngredientWeight !== undefined && ing.convertedIngredientWeight !== null
                            ? Number(ing.convertedIngredientWeight)
                            : Number(ing.requiredQty ?? ing.baseIngredientWeight ?? 0);
                        const unitRateVal = Number(ing.baseUomRate ?? ing.unitRate ?? ing.rate ?? 0);
                        const amountVal = Number(ing.amount ?? ing.totalMaterialCost ?? ing.totalIngredientCost ?? 0);

                        return (
                          <React.Fragment key={ing.rawMaterialId || ing.id || idx}>
                          <tr
                            className={`hover:bg-slate-50/50 transition ${isEditing ? 'bg-blue-50/40' : ''}`}
                          >
                            <td className="py-2 px-3 font-medium text-slate-800">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{ing.rawMaterialName}</span>
                                {isAdditional ? (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Additional RM
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-blue-50 text-[#084E92] border border-blue-200">
                                    Master Recipe
                                  </span>
                                )}
                                {ing.isEdited && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                    Edited
                                  </span>
                                )}
                              </div>
                            </td>
                            {showBrand && (
                              <td className="py-2 px-3 align-top">
                                {renderBrandSelect(
                                  ing.rawMaterialId || ing.id,
                                  undefined,
                                  ing.brandMappings,
                                  grossQtyVal,
                                  ing.uomSymbol || 'kg'
                                )}
                              </td>
                            )}
                            <td className="py-2 px-3 text-gray-500 whitespace-nowrap">
                              {isEditing ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    step="0.001"
                                    min="0"
                                    value={editQty}
                                    onChange={(e) => setEditQty(e.target.value)}
                                    className="h-7 w-20 px-1.5 rounded-lg border border-[#084E92] bg-white text-xs font-semibold text-right focus:outline-none"
                                    autoFocus
                                  />
                                  <span className="text-[10px] text-gray-500 font-medium">{ing.uomSymbol || 'kg'}</span>
                                </div>
                              ) : (
                                `${grossQtyVal.toFixed(3)} ${ing.uomSymbol || 'kg'}`
                              )}
                            </td>
                            <td className="py-2 px-3 text-gray-500 whitespace-nowrap">
                              {isEditing ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-xs text-gray-400">₹</span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={editRate}
                                    onChange={(e) => setEditRate(e.target.value)}
                                    className="h-7 w-16 px-1.5 rounded-lg border border-[#084E92] bg-white text-xs font-semibold text-right focus:outline-none"
                                  />
                                  <span className="text-[10px] text-gray-500">/ {ing.uomSymbol || 'kg'}</span>
                                </div>
                              ) : (
                                `₹${unitRateVal.toFixed(2)} / ${ing.uomSymbol || 'kg'}`
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-gray-800 whitespace-nowrap">
                              {isEditing ? (
                                `₹${((Number(editQty) || 0) * (Number(editRate) || 0)).toFixed(2)}`
                              ) : (
                                `₹${amountVal.toFixed(2)}`
                              )}
                            </td>
                            <td className="py-2 px-3 text-center">
                              {isEditing ? (
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEditRM(ing)}
                                    className="p-1 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded transition cursor-pointer"
                                    title="Save changes"
                                  >
                                    <Check size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleCancelEditRM}
                                    className="p-1 text-rose-500 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                                    title="Cancel"
                                  >
                                    <X size={14} />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center gap-1">
                                  {!readOnly && (
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditRM(ing)}
                                      className="p-1 text-slate-400 hover:text-[#084E92] hover:bg-blue-50 rounded transition cursor-pointer"
                                      title="Edit quantity and rate"
                                    >
                                      <Pencil size={13} />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleCheckUsage(ing)}
                                    className="p-1 text-slate-400 hover:text-[#084E92] hover:bg-blue-50 rounded transition cursor-pointer"
                                    title="Check where this raw material is used across plan"
                                  >
                                    <Info size={13} />
                                  </button>
                                  {!readOnly && (
                                    <button
                                      type="button"
                                      onClick={() => setDeleteConfirmTarget({ ing, idx })}
                                      className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded transition cursor-pointer"
                                      title="Remove raw material from this recipe"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                          {renderBrandSplitSubRow({
                            rawMaterialId: ing.rawMaterialId || ing.id,
                            rawMaterialName: ing.rawMaterialName,
                            brandMappings: ing.brandMappings,
                            totalQty: grossQtyVal,
                            unitSymbol: ing.uomSymbol || 'kg',
                            colSpan: showBrand ? 6 : 5,
                            rowKey: `direct-${ing.rawMaterialId || ing.id || idx}`,
                          })}
                          </React.Fragment>
                        );
                      })
                    )}

                    <tr className="bg-blue-50/50 font-bold text-[#084E92]">
                      <td colSpan={showBrand ? 4 : 3} className="py-2.5 px-3">
                        Total {captainRecipesList.length > 0 ? 'Direct ' : ''}Ingredient Cost
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        ₹{effectiveDirectCost}
                      </td>
                      <td className="py-2.5 px-3"></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Captain Sub-Recipes Breakdown */}
            {captainRecipesList.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-purple-900 flex items-center gap-1.5">
                    <ChefHat size={13} className="text-purple-600" />
                    Captain Sub-Recipes ({captainRecipesList.length})
                  </span>
                  <span className="text-[10px] font-semibold text-purple-700">
                    Subtotal: ₹{totalCaptainRecipeCost}
                  </span>
                </div>

                <div className="border border-purple-200/80 rounded-xl overflow-hidden bg-white shadow-2xs">
                  <table className="w-full text-[11px]">
                    <thead className="bg-purple-50/60 text-purple-900 font-semibold border-b border-purple-100">
                      <tr>
                        <th className="py-2 px-3 text-left">Captain Recipe</th>
                        <th className="py-2 px-3 text-left">Gross Qty</th>
                        <th className="py-2 px-3 text-left">Unit Rate</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-purple-50">
                      {pricedCaptainRecipes.map((cr, idx) => {
                        const crKey = cr.captainRecipeId || cr.id || idx;
                        const isExpanded = Boolean(expandedCaptainRecipes[crKey]);
                        const subIngredients = Array.isArray(cr.ingredients) ? cr.ingredients : [];

                        const crUnit = cr.uomSymbol || cr.displayUomSymbol || 'kg';
                        const scaled = Number(cr.scaledWeight) || 0;
                        const batchQty = Number(cr.captainBatchWeight) || 0;

                        // Qty used for this menu item
                        const crQty =
                          scaled > 0 ? scaled : Number(cr.displayQty) || Number(cr.baseWeight) || 0;
                        const crRate = Number(cr.currentStockCostPerUnit ?? cr.baseUomRate ?? 0);
                        const crAmount = Number(cr.totalCost ?? 0);
                        const crBatchCost = Number(cr.currentStockBatchCost ?? 0);

                        return (
                          <React.Fragment key={crKey}>
                            <tr
                              className={`hover:bg-purple-50/30 transition-colors ${subIngredients.length > 0 ? 'cursor-pointer' : ''
                                }`}
                              onClick={() => {
                                if (subIngredients.length > 0) {
                                  toggleCaptainRecipeExpand(crKey);
                                }
                              }}
                            >
                              <td className="py-2 px-3 font-semibold text-gray-900">
                                <div className="flex items-center gap-1.5">
                                  {subIngredients.length > 0 && (
                                    <button
                                      type="button"
                                      className="p-0.5 rounded text-purple-600 hover:bg-purple-100 transition"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleCaptainRecipeExpand(crKey);
                                      }}
                                    >
                                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                    </button>
                                  )}
                                  <span className="truncate" title={cr.captainRecipeName}>
                                    {cr.captainRecipeName || `Captain Recipe #${cr.captainRecipeId || cr.id}`}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-purple-100/70 text-purple-700 shrink-0">
                                    Captain
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-3 text-gray-500">
                                <div>
                                  {crQty.toFixed(3)} {crUnit}
                                </div>
                                {batchQty > 0 && (
                                  <div className="text-[9px] text-slate-400">
                                    Batch: {batchQty.toFixed(2)} {cr.captainBatchUomSymbol || crUnit}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-gray-500">
                                <div>
                                  ₹{crRate.toFixed(2)} / {crUnit}
                                </div>
                                {cr.rateSource && (
                                  <div className="text-[9px] text-slate-400">
                                    {String(cr.rateSource).replace(/_/g, ' ')}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-bold text-gray-800">
                                <div>₹{crAmount.toFixed(2)}</div>
                                {crBatchCost > 0 && (
                                  <div className="text-[9px] font-normal text-slate-400">
                                    Batch cost ₹{crBatchCost.toFixed(2)}
                                  </div>
                                )}
                              </td>
                            </tr>

                            {/* Nested constituent raw materials if expanded */}
                            {isExpanded && subIngredients.length > 0 && (
                              <tr className="bg-slate-50/80 border-y border-purple-100">
                                <td colSpan={4} className="p-2.5">
                                  <div className="bg-white rounded-lg border border-slate-200 p-2.5 space-y-2">
                                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                                      <span className="flex items-center gap-1 text-purple-700">
                                        <UtensilsCrossed size={11} />
                                        Constituent Raw Materials ({subIngredients.length})
                                      </span>
                                      {cr.captainBatchWeight && (
                                        <span className="text-[10px] text-slate-500 font-normal">
                                          Batch: {Number(cr.captainBatchWeight).toFixed(2)}{' '}
                                          {cr.captainBatchUomSymbol || 'kg'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="overflow-x-auto">
                                    <table className="w-full text-[10px]">
                                      <thead className="text-slate-400 border-b border-slate-100">
                                        <tr>
                                          <th className="py-1 px-1.5 text-left font-semibold min-w-[150px]">Raw Material</th>
                                          {showBrand && (
                                            <th className="py-1 px-1.5 text-left font-semibold w-[200px] min-w-[190px]">
                                              Brand
                                            </th>
                                          )}
                                          <th className="py-1 px-1.5 text-left font-semibold whitespace-nowrap">Gross Qty</th>
                                          <th className="py-1 px-1.5 text-left font-semibold whitespace-nowrap">Rate</th>
                                          <th className="py-1 px-1.5 text-right font-semibold whitespace-nowrap">Amount</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-50">
                                        {subIngredients.map((sub, sIdx) => {
                                          const subQty =
                                            sub.convertedIngredientWeight !== undefined &&
                                              sub.convertedIngredientWeight !== null
                                              ? sub.convertedIngredientWeight
                                              : sub.baseIngredientWeight || sub.displayQty || 0;
                                          const subRate =
                                            sub.baseUomRate !== undefined && sub.baseUomRate !== null
                                              ? sub.baseUomRate
                                              : sub.displayUnitRate || sub.stockUnitRate || 0;
                                          const subAmt =
                                            sub.amount !== undefined && sub.amount !== null
                                              ? sub.amount
                                              : sub.totalIngredientCost || 0;

                                          return (
                                            <React.Fragment key={sub.rawMaterialId || sIdx}>
                                            <tr className="hover:bg-slate-50/60">
                                              <td className="py-1 px-1.5 font-medium text-slate-800">
                                                {sub.rawMaterialName}
                                              </td>
                                              {showBrand && (
                                                <td className="py-1 px-1.5 align-top">
                                                  {renderBrandSelect(
                                                    sub.rawMaterialId,
                                                    getCaptainRecipeBrandKey(cr),
                                                    sub.brandMappings,
                                                    Number(subQty),
                                                    sub.uomSymbol || 'kg'
                                                  )}
                                                </td>
                                              )}
                                              <td className="py-1 px-1.5 text-slate-500 whitespace-nowrap">
                                                {Number(subQty).toFixed(3)} {sub.uomSymbol || 'kg'}
                                              </td>
                                              <td className="py-1 px-1.5 text-slate-500 whitespace-nowrap">
                                                ₹{Number(subRate).toFixed(2)} / {sub.uomSymbol || 'kg'}
                                              </td>
                                              <td className="py-1 px-1.5 text-right font-semibold text-slate-700 whitespace-nowrap">
                                                ₹{Number(subAmt).toFixed(2)}
                                              </td>
                                            </tr>
                                            {renderBrandSplitSubRow({
                                              rawMaterialId: sub.rawMaterialId,
                                              rawMaterialName: sub.rawMaterialName,
                                              captainRecipeKey: getCaptainRecipeBrandKey(cr),
                                              brandMappings: sub.brandMappings,
                                              totalQty: Number(subQty),
                                              unitSymbol: sub.uomSymbol || 'kg',
                                              colSpan: showBrand ? 5 : 4,
                                              rowKey: `cr-${crKey}-${sub.rawMaterialId || sIdx}`,
                                            })}
                                            </React.Fragment>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}

                      <tr className="bg-purple-50/50 font-bold text-purple-900">
                        <td colSpan={3} className="py-2.5 px-3">
                          Total Captain Recipe Cost
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          ₹{totalCaptainRecipeCost}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Total Combined Recipe Material Cost Card */}
            {captainRecipesList.length > 0 && (
              <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold text-[#084E92] uppercase tracking-wider block">
                    Total Recipe Material Cost
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Direct (₹{effectiveDirectCost}) + Captain Sub-Recipes (₹{totalCaptainRecipeCost})
                  </span>
                </div>
                <div className="text-base font-extrabold text-[#084E92]">
                  ₹{totalRecipeCost}
                </div>
              </div>
            )}
          </div>

          {/* B. Per Person Consumption & Cost Breakdown */}
          <div className="space-y-2">
            <h5 className="font-bold text-gray-900 text-xs">B. Per Person Costing Summary</h5>
            <div className="grid grid-cols-2 gap-3">
              {/* Consumption Qty */}
              <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                    Portion Consumption
                  </span>
                  <div className="text-base font-extrabold text-slate-900 mt-0.5">
                    {perPersonQty}{' '}
                    <span className="text-xs font-semibold text-slate-500">
                      {perPersonUnit}
                    </span>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                  <Scale size={16} />
                </div>
              </div>

              {/* Cost Per Person */}
              <div className="border border-emerald-200 bg-emerald-50/50 rounded-xl p-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-emerald-600 uppercase tracking-wider block">
                    Cost Per Person
                  </span>
                  <div className="text-base font-black text-emerald-700 mt-0.5">
                    ₹{costPerPersonVal}
                  </div>
                </div>
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Coins size={16} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100 flex items-center justify-end gap-3 bg-gray-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#084E92] hover:bg-[#00376C] text-white rounded-xl text-xs font-semibold transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* Raw Material Usage Modal */}
      {showUsageModal && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center">
                  <Info size={16} />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-gray-900">
                    Raw Material Usage Breakdown
                  </h4>
                  <p className="text-[10px] text-gray-500">
                    {usageItem?.rawMaterialName || 'Raw Material'} (ID: {usageItem?.rawMaterialId || usageItem?.id})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUsageModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-3">
              {usageLoading ? (
                <div className="py-10 flex flex-col items-center justify-center text-center">
                  <Loader2 size={24} className="animate-spin text-[#084E92] mb-2" />
                  <p className="text-xs text-gray-500 font-medium">
                    Fetching recipe, shift, and sub-recipe usages...
                  </p>
                </div>
              ) : usageList.length === 0 ? (
                <div className="py-8 text-center text-gray-500 space-y-1">
                  <Package size={28} className="mx-auto text-gray-300" />
                  <p className="text-xs font-semibold text-gray-700">No Other Usages Found</p>
                  <p className="text-[11px] text-gray-400">
                    This material is only used in the current recipe or no other linked shifts/sub-recipes were returned for plan #{productionPlanId || 0}.
                  </p>
                </div>
              ) : (
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-gray-200 text-[10px] uppercase">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Recipe / Item</th>
                        <th className="py-2.5 px-3 text-left">Shift / Meal Type</th>
                        <th className="py-2.5 px-3 text-left">Source / Role</th>
                        <th className="py-2.5 px-3 text-right">Required Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[11px]">
                      {usageList.map((u, uIdx) => (
                        <tr key={u.id || uIdx} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 font-semibold text-gray-900">
                            {u.recipeName || u.kitchenMenuItemName || u.captainRecipeName || u.name || 'Recipe'}
                          </td>
                          <td className="py-2 px-3 text-gray-600">
                            {u.shiftName || u.mealTypeName || 'Primary Shift'}
                          </td>
                          <td className="py-2 px-3 text-gray-500">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-blue-50 text-[#084E92] border border-blue-100">
                              {u.source || u.type || (u.captainRecipeName ? 'Captain Sub-Recipe' : 'Direct Recipe')}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-gray-800">
                            {Number(u.quantity || u.requiredQty || u.totalQty || 0).toFixed(3)}{' '}
                            <span className="text-[10px] text-gray-400 font-normal">
                              {u.uomSymbol || u.unitName || usageItem?.uomSymbol || 'kg'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-end bg-gray-50/50">
              <button
                type="button"
                onClick={() => setShowUsageModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-700 border border-gray-300 hover:bg-gray-100 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Ingredient Confirmation Modal */}
      {deleteConfirmTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setDeleteConfirmTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl border border-gray-100 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start justify-between gap-3 p-4 border-b border-gray-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-rose-50 flex items-center justify-center text-rose-600 shrink-0">
                  <AlertTriangle size={18} />
                </div>
                <h4 className="text-sm font-bold text-gray-900">
                  Remove Raw Material
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 text-xs text-gray-600 leading-relaxed">
              Are you sure you want to remove{' '}
              <strong className="text-gray-900">
                &quot;{deleteConfirmTarget.ing?.rawMaterialName || 'this ingredient'}&quot;
              </strong>{' '}
              from{' '}
              <strong className="text-gray-900">{item?.itemName || 'this recipe'}</strong> for this
              menu plan?
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100 bg-gray-50">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="px-4 py-1.5 rounded-xl text-xs font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleRemoveIngredient(deleteConfirmTarget.ing, deleteConfirmTarget.idx);
                  setDeleteConfirmTarget(null);
                }}
                className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 transition cursor-pointer shadow-2xs"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      <QuickAddRawMaterialModal
        isOpen={isQuickAddRMModalOpen}
        onClose={() => setIsQuickAddRMModalOpen(false)}
        zIndex="z-[65]"
        onSuccess={async (created) => {
          if (!created?.id) return;
          let uomName = 'kg';
          try {
            const uRes = await getAllRawMaterialUnits();
            const uList = uRes?.data?.data?.['Unit Details'] || [];
            const uMatched = uList.find((u) => String(u.id) === String(created.unitId));
            if (uMatched) {
              uomName = uMatched.symbolEnglish || uMatched.nameEnglish || 'kg';
            }
          } catch {
            // fallback uom
          }
          const newItem = {
            id: created.id,
            rawMaterialId: created.id,
            name: created.nameEnglish || created.name,
            rawMaterialName: created.nameEnglish || created.name,
            catId: Number(created.rawMaterialCatId) || 0,
            rawMaterialCatId: Number(created.rawMaterialCatId) || 0,
            uomId: Number(created.unitId) || 0,
            unitId: Number(created.unitId) || 0,
            uomName,
            unitName: uomName,
            rate: 0,
          };
          cacheSnapshotRawMaterials([newItem]);
          setLocalRawMaterials((prev) =>
            prev.some((m) => String(m.id || m.rawMaterialId) === String(created.id))
              ? prev
              : [newItem, ...prev]
          );
          const createdCatStr = created.rawMaterialCatId ? String(created.rawMaterialCatId) : '';
          if (createdCatStr) {
            setNewRMCatId(createdCatStr);
          }
          if (newRMCatId && String(newRMCatId) === createdCatStr) {
            setBackendCategoryItems((prev) =>
              prev.some((m) => String(m.id || m.rawMaterialId) === String(created.id))
                ? prev
                : [newItem, ...prev]
            );
          }
          setNewRMId(String(created.id));
          setNewRMName(newItem.name);
          setNewRMUnitId(newItem.uomId);
          setNewRMUom(uomName);
          setNewRMRate(0);
        }}
      />
    </div>
  );
};

export default RightDrawerRecipeSnapshot;