import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router';
import {
  Save,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Download,
  PlusCircle,
  Search,
  Eye,
  Boxes,
  Layers,
  FileCheck2,
  FileText,
  Loader2,
  Building2,
  Calendar,
  Store,
  ChevronDown,
  ChevronUp,
  Pencil,
  Utensils,
  X,
  Tag,
  Trash2,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { PlanStepper } from './components/PlanStepper';
import { KpiCard } from '@/components/production/KpiCard';
import { CreatePurchaseRequisitionModal } from './components/CreatePurchaseRequisitionModal';
import { IngredientDetailsModal } from './components/IngredientDetailsModal';
import {
  getProductionPlanById,
  saveProductionPlan,
  generateProductionPlanStoreIndent,
  saveProductionPlanStoreIndent,
  GetAllStoreByOrg,
} from '@/services/apiServices';
import { getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import BrandDropdown, {
  toBrandIdPayload,
  readBrandId,
  readBrandName,
} from '@/components/common/BrandDropdown';
import BrandSplitEditor, {
  validateBrandSplits,
  toBrandSplitsPayload,
} from '@/components/common/BrandSplitEditor';

export const MaterialSourcing = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { planId = '1' } = useParams();

  const state = location.state || {};
  const [fetchedPlan, setFetchedPlan] = useState(null);
  const savedPlan = useMemo(
    () => ({ ...(fetchedPlan || {}), ...(state.savedPlan || {}) }),
    [fetchedPlan, state.savedPlan]
  );

  const planCode = savedPlan.planCode || state.planCode || `PP-${planId}`;
  const productionDate =
    savedPlan.productionDate || state.productionDate || new Date().toISOString().split('T')[0];
  const producingKitchen =
    savedPlan.productionsuboutletName ||
    savedPlan.productionLocationName ||
    state.producingKitchen ||
    '—';
  const productionLocationId = Number(
    savedPlan.productionLocationId ||
    state.productionLocationId ||
    state.selectedPlan?.productionLocationId ||
    0
  );
  const productionsuboutletId = Number(
    savedPlan.productionsuboutletId || state.productionsuboutletId || 0
  );
  const organizationId = Number(
    savedPlan.organizationId || state.organizationId || state.selectedPlan?.organizationId || 0
  );
  const organizationName = savedPlan.organizationName || state.organizationName || '';
  const subOutletId = Number(
    savedPlan.subOutletId || state.subOutletId || state.selectedPlan?.subOutletId || 0
  );

  const isKitchenName = (val) => {
    const s = String(val || '').trim().toLowerCase();
    return Boolean(s && s.includes('kitchen') && !s.includes('store'));
  };

  const rawDefaultStoreCandidate =
    savedPlan.rawMaterialIssueStoreName ||
    savedPlan.issueStoreName ||
    state.issueStoreName ||
    state.issueStore ||
    state.selectedPlan?.storeName ||
    '';

  const defaultApprovedStoreName = isKitchenName(rawDefaultStoreCandidate)
    ? ''
    : rawDefaultStoreCandidate;

  const [mealType, setMealType] = useState(
    savedPlan.mealTypeName || state.recipes?.[0]?.mealTypeName || ''
  );
  const [issueStore, setIssueStore] = useState(defaultApprovedStoreName);
  const [selectedStoreId, setSelectedStoreId] = useState(
    savedPlan.rawMaterialIssueStoreId || state.issueStoreId || savedPlan.stockInSubOutletId || savedPlan.stockInLocationId || 0
  );
  const [storeOptions, setStoreOptions] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedShift, setSelectedShift] = useState('All');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);

  // PR generation & execution confirmation state
  const [generatedPR, setGeneratedPR] = useState(null);
  const [showExecuteConfirmModal, setShowExecuteConfirmModal] = useState(false);
  const [expandedProcurementIds, setExpandedProcurementIds] = useState(() => new Set());

  const toggleProcurementRow = (id) => {
    setExpandedProcurementIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Shortfall = max(required, issue) minus what can actually be fulfilled from available store stock
  const computeShortfall = (reqQty, issueQty, availQty) => {
    const req = Math.max(0, Number(reqQty || 0));
    const issue = Math.max(0, Number(issueQty || 0));
    const avail = Math.max(0, Number(availQty || 0));
    const demandQty = Math.max(req, issue);
    const fulfilledFromStock = Math.min(avail, issue);
    return Math.max(0, Number((demandQty - fulfilledFromStock).toFixed(3)));
  };

  // ── Brand helpers (store-indent generate / save responses) ──
  // brandId: undefined = not chosen yet (BrandDropdown may auto-select default), null = Without Brand.
  const readOptionalBrandId = (obj) =>
    obj && (Object.prototype.hasOwnProperty.call(obj, 'brandId') || obj.brand)
      ? readBrandId(obj)
      : undefined;

  const mapRecipeAllocation = (ra) => ({
    ...ra,
    brandId: readOptionalBrandId(ra),
    brandName: readBrandName(ra),
    brandSplits: Array.isArray(ra?.brandSplits)
      ? ra.brandSplits.map((bs) => ({
        ...bs,
        brandId: readBrandId(bs),
        brandName: readBrandName(bs),
        allocatedQty: bs?.allocatedQty ?? '',
      }))
      : [],
  });

  const mapStoreSplit = (sp) => ({
    ...sp,
    brandId: readOptionalBrandId(sp),
    brandName: readBrandName(sp),
  });

  const pickBrandFields = (it) => ({
    brandId: readOptionalBrandId(it),
    brandName: readBrandName(it),
    availableBrandStocks: Array.isArray(it?.availableBrandStocks) ? it.availableBrandStocks : [],
    recipeAllocations: Array.isArray(it?.recipeAllocations)
      ? it.recipeAllocations.map(mapRecipeAllocation)
      : [],
  });

  const recipeAllocQty = (ra) =>
    Number(
      ra?.allocatedQty ??
      ra?.allocatedIssueQty ??
      ra?.issueQty ??
      ra?.requiredQty ??
      ra?.quantity ??
      0
    );

  const recipeAllocName = (ra, idx) =>
    ra?.recipeName ||
    ra?.kitchenMenuItemName ||
    ra?.captainRecipeName ||
    ra?.menuItemName ||
    ra?.itemName ||
    `Recipe ${idx + 1}`;

  // Helper to map an indent item from the API response
  const mapIndentItem = (it, idx) => {
    const reqQty = Number(
      it.totalRequiredQty ??
      it.recipeRequiredQty ??
      it.requiredQty ??
      it.quantity ??
      it.plannedQty ??
      0
    );
    const liveStockQty = Number(
      it.liveStockQty ??
      it.availableQtySnapshot ??
      (Array.isArray(it.storeSplits) ? it.storeSplits[0]?.availableQtySnapshot : undefined) ??
      0
    );
    const priorCommittedQty = Number(it.priorCommittedQty ?? 0);
    const availStock =
      it.effectiveAvailableQty !== undefined && it.effectiveAvailableQty !== null
        ? Number(it.effectiveAvailableQty)
        : it.totalAvailableQty !== undefined && it.totalAvailableQty !== null
          ? Number(it.totalAvailableQty)
          : it.availableStock !== undefined && it.availableStock !== null
            ? Number(it.availableStock)
            : it.availableQty !== undefined && it.availableQty !== null
              ? Number(it.availableQty)
              : Math.max(0, Number((liveStockQty - priorCommittedQty).toFixed(3)));

    const rawShortfallQty = Number(
      it.rawShortfallQty !== undefined && it.rawShortfallQty !== null
        ? it.rawShortfallQty
        : Math.max(0, Number((reqQty - availStock).toFixed(3)))
    );

    const hasPersistedIndentId = Number(it.id || 0) > 0;
    const issueQty =
      hasPersistedIndentId && it.totalAllocatedIssueQty !== undefined && it.totalAllocatedIssueQty !== null
        ? Number(it.totalAllocatedIssueQty)
        : hasPersistedIndentId && it.issueQty !== undefined && it.issueQty !== null
          ? Number(it.issueQty)
          : reqQty;

    const shortfall = Number(
      it.shortfallQty !== undefined && it.shortfallQty !== null
        ? it.shortfallQty
        : it.rawShortfallQty !== undefined && it.rawShortfallQty !== null
          ? it.rawShortfallQty
          : rawShortfallQty
    );

    const rate = Number(it.estimatedUnitRate ?? it.unitRate ?? it.rate ?? it.price ?? 0);
    const cost = Number(it.estimatedTotalCost ?? it.estimatedCost ?? reqQty * rate);
    const shortfallCost = Number(
      it.estimatedShortfallCost ?? Number((shortfall * rate).toFixed(2))
    );
    const isShortfall = shortfall > 0;
    const firstSplit = Array.isArray(it.storeSplits) ? it.storeSplits[0] : null;
    const rawMatId = Number(it.rawMaterialId || it.kitchenMenuItemRawMaterialId || 0);

    return {
      id: it.id || (rawMatId > 0 ? `rm-${rawMatId}-${it.mealTypeId || 0}` : `indent-${idx}`),
      storeIndentId: Number(it.id || 0),
      rawMaterialId: rawMatId || idx + 1,
      ingredient:
        it.rawMaterialName || it.ingredientName || it.materialName || `Item ${idx + 1}`,
      category: it.categoryName || it.category || 'General',
      issueStore: (() => {
        const candidate =
          it.issueStore ||
          it.issueStoreName ||
          firstSplit?.storeName ||
          defaultApprovedStoreName;
        return isKitchenName(candidate) ? defaultApprovedStoreName : candidate;
      })(),
      issueStoreId: Number(
        it.issueStoreId ||
        firstSplit?.storeSubLocationId ||
        firstSplit?.storeSubOutletId ||
        selectedStoreId ||
        0
      ),
      requiredQty: reqQty,
      recipeRequiredQty: Number(it.recipeRequiredQty ?? reqQty),
      additionalRequiredQty: Number(it.additionalRequiredQty ?? 0),
      disposableRequiredQty: Number(it.disposableRequiredQty ?? 0),
      baseUom:
        it.canonicalUomSymbol ||
        it.canonicalUomName ||
        it.baseUom ||
        it.uomName ||
        it.unitName ||
        'KG',
      canonicalUomId: Number(it.canonicalUomId || it.uomId || 1),
      liveStockQty,
      priorCommittedQty,
      availableStore: availStock,
      rawShortfallQty,
      issueQty: issueQty,
      shortfall: shortfall,
      isShortfall: isShortfall,
      rate: rate,
      estimatedCost: cost,
      estimatedShortfallCost: shortfallCost,
      status: isShortfall ? 'SHORTFALL' : 'FULLY_AVAILABLE',
      mealTypeId: it.mealTypeId,
      mealTypeName: it.mealTypeName,
      openPrQty: Number(it.openPrQty ?? 0),
      openPoQty: Number(it.openPoQty ?? 0),
      pipelineInboundQty: Number(it.pipelineInboundQty ?? 0),
      openProcurementReferences: Array.isArray(it.openProcurementReferences)
        ? it.openProcurementReferences
        : [],
      storeSplits: (it.storeSplits || []).map(mapStoreSplit),
      batches: Array.isArray(it.batches) ? it.batches : [],
      ...pickBrandFields(it),
    };
  };

  // Helper to initialize ingredients from savedPlan or state (no dummy fallback data)
  const initializeIngredients = useMemo(() => {
    const apiIndents = [
      savedPlan?.storeIndents,
      state.storeIndents,
      savedPlan?.storeIndent,
      savedPlan?.indents,
    ].find((arr) => Array.isArray(arr) && arr.length > 0);
    if (apiIndents) {
      return apiIndents.map(mapIndentItem);
    }

    const additionalSource =
      (Array.isArray(state.additionalMaterials) && state.additionalMaterials.length > 0
        ? state.additionalMaterials
        : savedPlan?.additionalMaterials) || [];

    if (Array.isArray(additionalSource) && additionalSource.length > 0) {
      return additionalSource.map((am, aIdx) => {
        const qty = Number(am.quantity ?? am.requiredQty) || 0;
        const rate = Number(am.unitRate ?? am.rate) || 0;
        const uom = am.uomSymbol || am.uomName || am.unitName || 'KG';
        const avail = Number(am.availableQty ?? am.availableStore) || 0;
        const issueQty = qty;
        const shortfall = Math.max(0, Number((qty - avail).toFixed(3)));
        return {
          id: am.id || `am-${aIdx}`,
          rawMaterialId: Number(am.rawMaterialId || 0),
          ingredient:
            am.materialName ||
            am.rawMaterialName ||
            am.ingredientName ||
            am.itemName ||
            am.name ||
            `Material #${am.rawMaterialId || aIdx + 1}`,
          category: am.categoryName || am.rawMaterialCategoryName || am.materialType || am.materialSource || 'Additional RM',
          issueStore: defaultApprovedStoreName,
          issueStoreId: selectedStoreId,
          requiredQty: qty,
          baseUom: uom,
          canonicalUomId: Number(am.uomId || am.canonicalUomId || 1),
          liveStockQty: Number(am.liveStockQty ?? avail),
          priorCommittedQty: Number(am.priorCommittedQty ?? 0),
          availableStore: avail,
          issueQty,
          shortfall,
          isShortfall: shortfall > 0,
          rate,
          estimatedCost: Number(am.totalMaterialCost ?? qty * rate),
          status: shortfall > 0 ? 'SHORTFALL' : 'FULLY_AVAILABLE',
          batches: [],
        };
      });
    }

    return [];
  }, [savedPlan, state.storeIndents, state.additionalMaterials, defaultApprovedStoreName, selectedStoreId]);

  const [ingredients, setIngredients] = useState(initializeIngredients);
  const [selectedItemIds, setSelectedItemIds] = useState(
    () => new Set(initializeIngredients.map((item) => item.id))
  );

  // Modals & Recipe Usage Cache State
  const [isPRModalOpen, setIsPRModalOpen] = useState(false);
  const [isViewingPR, setIsViewingPR] = useState(false);
  const [selectedIngredientForModal, setSelectedIngredientForModal] = useState(null);
  const [ingredientModalMode, setIngredientModalMode] = useState('view');
  const [modalFetchNonce, setModalFetchNonce] = useState(0);
  const [usageByIngredient, setUsageByIngredient] = useState({});
  const hasAutoGeneratedWithStoreRef = useRef(false);

  const hasValidIncomingStoreIndent = Boolean(
    Array.isArray(state.storeIndents) &&
    state.storeIndents.length > 0 &&
    Number(
      state.issueStoreId ||
      state.stockInSubOutletId ||
      state.stockInLocationId ||
      state.savedPlan?.rawMaterialIssueStoreId ||
      state.savedPlan?.stockInSubOutletId ||
      state.savedPlan?.stockInLocationId ||
      0
    ) > 0
  );

  // Call API to generate store indents using strict 4-field payload schema
  const fetchStoreIndents = async (storeId, matchedStoreObj = null, activeStoreName = null) => {
    setLoading(true);
    try {
      const matched =
        matchedStoreObj ||
        storeOptions.find(
          (s) => String(s.id) === String(storeId) || s.name === (activeStoreName || issueStore)
        );
      const targetStoreId = Number(storeId ?? matched?.id ?? selectedStoreId ?? 0);
      const currentStoreName = activeStoreName || matched?.name || issueStore;

      const isSubOutlet = Number(subOutletId || savedPlan?.subOutletId) > 0;
      const useSubLocation = matched ? Boolean(matched.isSubUnit) : isSubOutlet;
      let targetSubOutletIds = [0];
      let targetSubLocationIds = [0];

      if (useSubLocation) {
        // Store of subunit -> storeSubLocationIds
        const locId = Number(
          matched?.subLocationId ||
          (matched?.isSubUnit ? (matched?.storeId || matched?.id) : 0) ||
          targetStoreId ||
          0
        );
        targetSubLocationIds = locId > 0 ? [locId] : [0];
        targetSubOutletIds = [0];
      } else {
        // Store of unit -> storeSubOutletIds
        const outId = Number(
          matched?.subOutletId ||
          (!matched?.isSubUnit ? (matched?.storeId || matched?.id) : 0) ||
          targetStoreId ||
          0
        );
        targetSubOutletIds = outId > 0 ? [outId] : [0];
        targetSubLocationIds = [0];
      }

      const payload = {
        includePipelineStock: false,
        includePriorCommitments: true,
        mealTypeId: Number(
          savedPlan.mealTypeId || state.mealTypeId || state.recipes?.[0]?.mealTypeId || 0
        ),
        productionPlanId: Number(savedPlan?.id || state.productionPlanId || planId || 0),
        storeSubLocationIds: targetSubLocationIds,
        storeSubOutletIds: targetSubOutletIds,
      };

      const res = await generateProductionPlanStoreIndent(payload);
      const data = res?.data?.data || res?.data;
      const apiItems = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.indents)
            ? data.indents
            : Array.isArray(data?.storeIndents)
              ? data.storeIndents
              : null;

      if (Array.isArray(apiItems)) {
        let newSelectionIds = null;
        setIngredients((prevIngredients) => {
          if (prevIngredients.length === 0 || apiItems.length > 0 && prevIngredients.every((p) => String(p.id).startsWith('am-'))) {
            const mapped = apiItems.map((it, idx) => ({
              ...mapIndentItem(it, idx),
              issueStore: currentStoreName || it.issueStore || it.issueStoreName || defaultApprovedStoreName,
              issueStoreId: targetStoreId || it.issueStoreId || selectedStoreId || 0,
            }));
            newSelectionIds = mapped.map((m) => m.id);
            return mapped;
          }

          const matchedApiSet = new Set();
          const updated = prevIngredients.map((existingItem) => {
            const existingName = String(
              existingItem.ingredient ||
              existingItem.rawMaterialName ||
              existingItem.materialName ||
              ''
            )
              .trim()
              .toLowerCase();
            const matchedApiItem = apiItems.find((it) => {
              const isMatch =
                (it.rawMaterialId && Number(it.rawMaterialId) === Number(existingItem.rawMaterialId)) ||
                (it.kitchenMenuItemRawMaterialId && Number(it.kitchenMenuItemRawMaterialId) === Number(existingItem.rawMaterialId)) ||
                (it.id && Number(it.id) === Number(existingItem.id)) ||
                (existingName && it.rawMaterialName && it.rawMaterialName.trim().toLowerCase() === existingName) ||
                (existingName && it.ingredientName && it.ingredientName.trim().toLowerCase() === existingName) ||
                (existingName && it.materialName && it.materialName.trim().toLowerCase() === existingName);
              if (isMatch) matchedApiSet.add(it);
              return isMatch;
            });

            const reqQty = Number(existingItem.requiredQty || 0);

            if (matchedApiItem) {
              const liveStockQty = Number(
                matchedApiItem.liveStockQty ??
                matchedApiItem.availableQtySnapshot ??
                (Array.isArray(matchedApiItem.storeSplits)
                  ? matchedApiItem.storeSplits[0]?.availableQtySnapshot
                  : undefined) ??
                0
              );
              const priorCommittedQty = Number(matchedApiItem.priorCommittedQty ?? 0);
              const availStock =
                matchedApiItem.effectiveAvailableQty !== undefined && matchedApiItem.effectiveAvailableQty !== null
                  ? Number(matchedApiItem.effectiveAvailableQty)
                  : matchedApiItem.totalAvailableQty !== undefined && matchedApiItem.totalAvailableQty !== null
                    ? Number(matchedApiItem.totalAvailableQty)
                    : matchedApiItem.availableStock !== undefined && matchedApiItem.availableStock !== null
                      ? Number(matchedApiItem.availableStock)
                      : matchedApiItem.availableQty !== undefined && matchedApiItem.availableQty !== null
                        ? Number(matchedApiItem.availableQty)
                        : Math.max(0, Number((liveStockQty - priorCommittedQty).toFixed(3)));

              const rawShortfallQty = Number(
                matchedApiItem.rawShortfallQty !== undefined && matchedApiItem.rawShortfallQty !== null
                  ? matchedApiItem.rawShortfallQty
                  : Math.max(0, Number((reqQty - availStock).toFixed(3)))
              );
              const hasPersistedItem = Number(matchedApiItem.id || 0) > 0;
              const issueQty =
                hasPersistedItem &&
                matchedApiItem.totalAllocatedIssueQty !== undefined &&
                matchedApiItem.totalAllocatedIssueQty !== null
                  ? Number(matchedApiItem.totalAllocatedIssueQty)
                  : hasPersistedItem &&
                      matchedApiItem.issueQty !== undefined &&
                      matchedApiItem.issueQty !== null
                    ? Number(matchedApiItem.issueQty)
                    : reqQty;
              const shortfall = Number(
                matchedApiItem.shortfallQty !== undefined && matchedApiItem.shortfallQty !== null
                  ? matchedApiItem.shortfallQty
                  : rawShortfallQty
              );
              const rateVal = Number(
                matchedApiItem.estimatedUnitRate ?? existingItem.rate ?? 0
              );
              const shortfallCost = Number(
                matchedApiItem.estimatedShortfallCost ?? Number((shortfall * rateVal).toFixed(2))
              );
              const isShortfall = shortfall > 0;

              return {
                ...existingItem,
                ingredient:
                  matchedApiItem.rawMaterialName ||
                  matchedApiItem.ingredientName ||
                  matchedApiItem.materialName ||
                  existingItem.ingredient,
                rawMaterialId: Number(matchedApiItem.rawMaterialId || existingItem.rawMaterialId || 0),
                issueStore: currentStoreName,
                issueStoreId: targetStoreId,
                liveStockQty,
                priorCommittedQty,
                availableStore: availStock,
                rawShortfallQty,
                issueQty: issueQty,
                shortfall: shortfall,
                isShortfall: isShortfall,
                pipelineInboundQty: Number(
                  matchedApiItem.pipelineInboundQty ?? existingItem.pipelineInboundQty ?? 0
                ),
                openPrQty: Number(matchedApiItem.openPrQty ?? existingItem.openPrQty ?? 0),
                openPoQty: Number(matchedApiItem.openPoQty ?? existingItem.openPoQty ?? 0),
                openProcurementReferences: Array.isArray(matchedApiItem.openProcurementReferences)
                  ? matchedApiItem.openProcurementReferences
                  : (existingItem.openProcurementReferences || []),
                estimatedShortfallCost: shortfallCost,
                status: isShortfall ? 'SHORTFALL' : 'FULLY_AVAILABLE',
                storeSplits: Array.isArray(matchedApiItem.storeSplits)
                  ? matchedApiItem.storeSplits.map(mapStoreSplit)
                  : (existingItem.storeSplits || []),
                ...pickBrandFields(matchedApiItem),
                batches:
                  Array.isArray(matchedApiItem.batches) && matchedApiItem.batches.length > 0
                    ? matchedApiItem.batches
                    : existingItem.batches,
              };
            } else {
              return {
                ...existingItem,
                issueStore: currentStoreName,
                issueStoreId: targetStoreId,
                liveStockQty: 0,
                priorCommittedQty: 0,
                availableStore: 0,
                issueQty: reqQty,
                shortfall: reqQty,
                isShortfall: reqQty > 0,
                status: reqQty > 0 ? 'SHORTFALL' : 'FULLY_AVAILABLE',
                availableBrandStocks: [],
                batches: [],
              };
            }
          });

          const extras = apiItems
            .filter((it) => !matchedApiSet.has(it))
            .map((it, idx) => ({
              ...mapIndentItem(it, updated.length + idx),
              issueStore: currentStoreName || it.issueStore || defaultApprovedStoreName,
              issueStoreId: targetStoreId || it.issueStoreId || selectedStoreId || 0,
            }));

          const finalItems = [...updated, ...extras];
          if (extras.length > 0) {
            newSelectionIds = finalItems.map((m) => m.id);
          }
          return finalItems;
        });

        if (newSelectionIds) {
          setSelectedItemIds(new Set(newSelectionIds));
        }
        if (currentStoreName) {
          notify.success(`Stock availability updated for store ${currentStoreName}.`);
        }
      }
    } catch (err) {
      console.warn('generateProductionPlanStoreIndent API response:', err);
    } finally {
      setLoading(false);
    }
  };

  // Load stores from API
  useEffect(() => {
    let isMounted = true;
    const fetchStores = async () => {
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
          const list = res?.data?.data || res?.data || [];
          const isSub = idx === 1;
          if (Array.isArray(list) && list.length > 0) {
            list.forEach((st) => {
              const rawType = String(
                st.type || st.subOutletType || st.subLocationType || st.locationType || ''
              )
                .trim()
                .toUpperCase();
              if (rawType && rawType !== 'STORE') return;

              const rawId = isSub
                ? (st.subLocationId ?? st.id ?? st.storeId ?? st.subOutletId)
                : (st.subOutletId ?? st.id ?? st.storeId ?? st.subLocationId);
              const name = isSub
                ? (st.subLocationName || st.name || st.storeName || st.subOutletName)
                : (st.subOutletName || st.name || st.storeName || st.subLocationName);
              if (!name || isKitchenName(name)) return;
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
          const defaultUnitStore = merged.find((o) => !o.isSubUnit) || merged[0];
          const preferredStoreId = Number(
            state.issueStoreId ||
            state.stockInSubOutletId ||
            state.stockInLocationId ||
            savedPlan.rawMaterialIssueStoreId ||
            savedPlan.stockInSubOutletId ||
            savedPlan.stockInLocationId ||
            0
          );
          const currentMatch =
            merged.find((o) => o.name === issueStore) ||
            (preferredStoreId > 0
              ? merged.find(
                (o) =>
                  Number(o.id) === preferredStoreId ||
                  Number(o.storeId) === preferredStoreId ||
                  Number(o.subOutletId) === preferredStoreId ||
                  Number(o.subLocationId) === preferredStoreId
              )
              : null) ||
            defaultUnitStore;
          if (currentMatch) {
            setIssueStore(currentMatch.name);
            setSelectedStoreId(currentMatch.id);
            const validNames = new Set(merged.map((m) => m.name));
            setIngredients((prev) =>
              prev.map((item) =>
                item.issueStore && validNames.has(item.issueStore)
                  ? item
                  : {
                    ...item,
                    issueStore: currentMatch.name,
                    issueStoreId: currentMatch.storeId || currentMatch.id,
                  }
              )
            );
            const activeNumericPlanId = Number(
              savedPlan?.id ||
              state.productionPlanId ||
              (planId && planId !== '1' && !isNaN(Number(planId)) ? planId : 0) ||
              0
            );
            if (
              !hasAutoGeneratedWithStoreRef.current &&
              !hasValidIncomingStoreIndent &&
              activeNumericPlanId > 0
            ) {
              hasAutoGeneratedWithStoreRef.current = true;
              fetchStoreIndents(
                currentMatch.storeId || currentMatch.id,
                currentMatch,
                currentMatch.name
              );
            }
          }
        }
      } catch (err) {
        console.error('Failed to load stores:', err);
      }
    };

    fetchStores();
    return () => {
      isMounted = false;
    };
  }, [organizationId, subOutletId]);

  // Hydrate real plan & store indents from API when state does not already contain storeIndents
  useEffect(() => {
    const existingIndents = [
      state.storeIndents,
      state.savedPlan?.storeIndents,
    ].find((arr) => Array.isArray(arr) && arr.length > 0);
    if (existingIndents) return;
    const numericPlanId = Number(state.productionPlanId || state.savedPlan?.id || planId || 0);
    if (!numericPlanId || Number.isNaN(numericPlanId)) return;

    let isMounted = true;
    const loadPlanIndents = async () => {
      setLoading(true);
      try {
        const res = await getProductionPlanById(numericPlanId);
        const rawData = res?.data?.data ?? res?.data;
        const planData =
          rawData && typeof rawData === 'object' && rawData.data && !rawData.id && !rawData.planCode
            ? rawData.data
            : rawData;
        if (!isMounted || !planData || typeof planData !== 'object') return;

        setFetchedPlan(planData);
        if (planData.mealTypeName) setMealType(planData.mealTypeName);
        if (planData.rawMaterialIssueStoreName) {
          setIssueStore(planData.rawMaterialIssueStoreName);
        }
        const resolvedStoreId = Number(
          planData.rawMaterialIssueStoreId ||
          planData.stockInSubOutletId ||
          planData.stockInLocationId ||
          0
        );
        if (resolvedStoreId > 0) {
          setSelectedStoreId(resolvedStoreId);
        }

        const planIndents =
          planData.storeIndents || planData.storeIndent || planData.indents || [];
        if (Array.isArray(planIndents) && planIndents.length > 0) {
          hasAutoGeneratedWithStoreRef.current = true;
          const mapped = planIndents.map(mapIndentItem);
          setIngredients(mapped);
          setSelectedItemIds(new Set(mapped.map((m) => m.id)));
          return;
        }

        if (hasAutoGeneratedWithStoreRef.current) return;

        // Generate store indents if plan has none persisted yet; default to unit store
        let isSub = Number(planData.subOutletId || 0) > 0;
        let locId = Number(planData.stockInLocationId || planData.rawMaterialIssueLocationId || 0);
        let outId = Number(planData.stockInSubOutletId || planData.rawMaterialIssueSubOutletId || resolvedStoreId || 0);

        if (locId === 0 && outId === 0 && Number(planData.organizationId || organizationId || 0) > 0) {
          try {
            const unitStoreRes = await GetAllStoreByOrg({
              orgId: Number(planData.organizationId || organizationId),
              type: 'STORE',
            });
            const rawUnitStores = unitStoreRes?.data?.data || unitStoreRes?.data || [];
            const unitStoreList = Array.isArray(rawUnitStores) ? rawUnitStores : [];
            const firstUnitStore = unitStoreList.find((st) => {
              const nm = st.subOutletName || st.name || st.storeName || st.subLocationName;
              const rawType = String(st.type || st.subOutletType || st.locationType || '').trim().toUpperCase();
              return nm && !isKitchenName(nm) && (!rawType || rawType === 'STORE');
            });
            if (firstUnitStore) {
              const unitStoreId = Number(firstUnitStore.subOutletId ?? firstUnitStore.id ?? firstUnitStore.storeId ?? 0);
              const unitStoreName = firstUnitStore.subOutletName || firstUnitStore.name || firstUnitStore.storeName || '';
              if (unitStoreId > 0) {
                isSub = false;
                outId = unitStoreId;
                locId = 0;
                if (isMounted) {
                  if (unitStoreName) setIssueStore(unitStoreName);
                  setSelectedStoreId(unitStoreId);
                }
              }
            }
          } catch (storeErr) {
            console.warn('Failed to resolve unit store for store indent:', storeErr);
          }
        }

        hasAutoGeneratedWithStoreRef.current = true;
        const genRes = await generateProductionPlanStoreIndent({
          includePipelineStock: false,
          includePriorCommitments: true,
          mealTypeId: Number(planData.mealTypeId || state.mealTypeId || 0),
          productionPlanId: numericPlanId,
          storeSubLocationIds: isSub && locId > 0 ? [locId] : [0],
          storeSubOutletIds: !isSub && outId > 0 ? [outId] : [0],
        });
        if (!isMounted) return;
        const genData = genRes?.data?.data ?? genRes?.data;
        const genItems = Array.isArray(genData)
          ? genData
          : Array.isArray(genData?.items)
            ? genData.items
            : Array.isArray(genData?.indents)
              ? genData.indents
              : Array.isArray(genData?.storeIndents)
                ? genData.storeIndents
                : [];
        if (genItems.length > 0) {
          const mapped = genItems.map(mapIndentItem);
          setIngredients(mapped);
          setSelectedItemIds(new Set(mapped.map((m) => m.id)));
        }
      } catch (err) {
        console.warn('Failed to load production plan store indents:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadPlanIndents();
    return () => {
      isMounted = false;
    };
  }, [planId]);

  const handleIssueStoreChange = (newStoreName) => {
    setIssueStore(newStoreName);
    const matched = storeOptions.find((s) => s.name === newStoreName);
    const newStoreId = matched ? (matched.storeId || matched.id) : selectedStoreId;
    if (matched) {
      setSelectedStoreId(matched.id);
    }
    setIngredients((prev) =>
      prev.map((item) => ({
        ...item,
        issueStore: newStoreName,
        issueStoreId: newStoreId,
      }))
    );
    setUsageByIngredient({});
    notify.info(`Issue Store switched to ${newStoreName}. Updating stock...`);
    fetchStoreIndents(newStoreId, matched, newStoreName);
  };

  const handleItemStoreChange = async (itemId, newStoreName) => {
    const matched = storeOptions.find((s) => s.name === newStoreName);
    const newStoreId = Number(matched ? (matched.storeId || matched.id) : 0);
    setIngredients((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          issueStore: newStoreName,
          issueStoreId: newStoreId || item.issueStoreId,
        };
      })
    );

    if (!matched) return;
    const useSubLocation = Boolean(matched.isSubUnit);
    const subLocationIdVal = Number(matched.subLocationId || (useSubLocation ? newStoreId : 0) || 0);
    const subOutletIdVal = Number(matched.subOutletId || (!useSubLocation ? newStoreId : 0) || 0);

    try {
      const targetItem = ingredients.find((it) => it.id === itemId);
      const res = await generateProductionPlanStoreIndent({
        includePipelineStock: false,
        includePriorCommitments: true,
        mealTypeId: Number(
          targetItem?.mealTypeId || savedPlan.mealTypeId || state.mealTypeId || 0
        ),
        productionPlanId: Number(savedPlan?.id || state.productionPlanId || planId || 0),
        storeSubLocationIds: useSubLocation && subLocationIdVal > 0 ? [subLocationIdVal] : [0],
        storeSubOutletIds: !useSubLocation && subOutletIdVal > 0 ? [subOutletIdVal] : [0],
      });
      const data = res?.data?.data || res?.data;
      const apiItems = Array.isArray(data)
        ? data
        : data?.storeIndents || data?.items || data?.indents || [];
      if (!Array.isArray(apiItems)) return;

      setIngredients((prev) =>
        prev.map((item) => {
          if (item.id !== itemId) return item;
          const itemName = String(item.ingredient || item.rawMaterialName || '')
            .trim()
            .toLowerCase();
          const matchedApiItem = apiItems.find(
            (it) =>
              (it.rawMaterialId && Number(it.rawMaterialId) === Number(item.rawMaterialId)) ||
              (itemName && it.rawMaterialName && it.rawMaterialName.trim().toLowerCase() === itemName)
          );
          const reqQty = Number(item.requiredQty || 0);
          if (!matchedApiItem) {
            return {
              ...item,
              issueStore: newStoreName,
              issueStoreId: newStoreId || item.issueStoreId,
              availableStore: 0,
              issueQty: reqQty,
              shortfall: reqQty,
              isShortfall: reqQty > 0,
              status: reqQty > 0 ? 'SHORTFALL' : 'FULLY_AVAILABLE',
              availableBrandStocks: [],
            };
          }
          const availStock =
            matchedApiItem.totalAvailableQty !== undefined && matchedApiItem.totalAvailableQty !== null
              ? Number(matchedApiItem.totalAvailableQty)
              : Number(matchedApiItem.effectiveAvailableQty ?? matchedApiItem.liveStockQty ?? 0);
          const hasPersistedItem = Number(matchedApiItem.id || 0) > 0;
          const issueQty =
            hasPersistedItem &&
            matchedApiItem.totalAllocatedIssueQty !== undefined &&
            matchedApiItem.totalAllocatedIssueQty !== null
              ? Number(matchedApiItem.totalAllocatedIssueQty)
              : hasPersistedItem &&
                  matchedApiItem.issueQty !== undefined &&
                  matchedApiItem.issueQty !== null
                ? Number(matchedApiItem.issueQty)
                : reqQty;
          const calculatedShortfall = computeShortfall(reqQty, issueQty, availStock);
          const apiShortfall =
            matchedApiItem.shortfallQty !== undefined && matchedApiItem.shortfallQty !== null
              ? Number(matchedApiItem.shortfallQty)
              : calculatedShortfall;
          const shortfall = Math.max(apiShortfall, calculatedShortfall);
          return {
            ...item,
            issueStore: newStoreName,
            issueStoreId: newStoreId || item.issueStoreId,
            availableStore: availStock,
            issueQty,
            shortfall,
            isShortfall: shortfall > 0,
            status: shortfall > 0 ? 'SHORTFALL' : 'FULLY_AVAILABLE',
            storeSplits: Array.isArray(matchedApiItem.storeSplits)
              ? matchedApiItem.storeSplits.map(mapStoreSplit)
              : (item.storeSplits || []),
            ...pickBrandFields(matchedApiItem),
          };
        })
      );
      setUsageByIngredient((prev) => {
        if (!prev[itemId]) return prev;
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      notify.success(`Stock updated for ${newStoreName}.`);
    } catch (err) {
      console.warn('Failed to refresh stock on row store change:', err);
    }
  };

  const handleRecalculateStock = () => {
    fetchStoreIndents(selectedStoreId);
  };

  const resolvedNumericPlanId = Number(
    savedPlan?.id ||
    savedPlan?.productionPlanId ||
    state.productionPlanId ||
    state.planId ||
    state.id ||
    (state.isEdit && planId && !isNaN(Number(planId)) ? planId : 0) ||
    (planId && planId !== '1' && !isNaN(Number(planId)) ? planId : 0) ||
    0
  );

  const syncIngredientIssueFromUsages = (itemId, usagesList) => {
    const totalIssueQty = Number(
      usagesList.reduce((sum, u) => sum + Math.max(0, Number(u.issueQty) || 0), 0).toFixed(3)
    );

    setIngredients((prev) =>
      prev.map((ing) => {
        if (ing.id !== itemId) return ing;
        const reqQty = Number(ing.requiredQty || 0);
        const availQty = Number(ing.availableStore || 0);
        const shortfall = Number(
          ing.shortfall ?? Math.max(0, Number((reqQty - availQty).toFixed(3)))
        );
        const rate = Number(ing.rate || 0);
        const existingSplits = Array.isArray(ing.storeSplits) ? ing.storeSplits : [];
        const updatedSplits =
          existingSplits.length > 0
            ? existingSplits.map((sp, spIdx) =>
              spIdx === 0 ? { ...sp, allocatedIssueQty: totalIssueQty } : sp
            )
            : existingSplits;
        return {
          ...ing,
          issueQty: totalIssueQty,
          shortfall,
          isShortfall: shortfall > 0,
          estimatedShortfallCost: Number((shortfall * rate).toFixed(2)),
          status: shortfall > 0 ? 'SHORTFALL' : 'FULLY_AVAILABLE',
          storeSplits: updatedSplits,
        };
      })
    );
  };

  const openIngredientModal = (item, mode = 'view') => {
    setIngredientModalMode(mode);
    setSelectedIngredientForModal(item);
    setModalFetchNonce((n) => n + 1);
  };

  const handleRecipeUsageIssueQtyChange = (itemId, usageKey, newIssueQtyStr) => {
    const rawVal = newIssueQtyStr === '' ? '' : newIssueQtyStr;

    const currentEntry = usageByIngredient[itemId];
    const existingUsages = currentEntry?.items || [];

    const updatedUsages = existingUsages.map((u) =>
      u.usageKey === usageKey
        ? {
          ...u,
          issueQty: rawVal,
        }
        : u
    );

    setUsageByIngredient((prev) => ({
      ...prev,
      [itemId]: {
        ...(prev[itemId] || {}),
        loading: false,
        error: null,
        items: updatedUsages,
        editedByKey: {
          ...(prev[itemId]?.editedByKey || {}),
          [usageKey]: rawVal,
        },
      },
    }));

    syncIngredientIssueFromUsages(itemId, updatedUsages);
  };

  // ── Brand-wise store allocation & recipe allocation ──
  const [expandedBrandItemIds, setExpandedBrandItemIds] = useState(() => new Set());
  const isSubOutletPlan = Number(subOutletId || savedPlan?.subOutletId) > 0;

  // Store ids for a store option, using the same unit / sub-unit rule as the save payload.
  const storeIdsForOption = (st) =>
    isSubOutletPlan
      ? {
        storeSubOutletId: 0,
        storeSubLocationId: Number(st?.subLocationId || (st?.isSubUnit ? (st?.storeId || st?.id) : 0) || 0),
      }
      : {
        storeSubOutletId: Number(st?.subOutletId || (!st?.isSubUnit ? (st?.storeId || st?.id) : 0) || 0),
        storeSubLocationId: 0,
      };

  const storeIdsForName = (name) => {
    const st = storeOptions.find((s) => s.name === name);
    return st ? storeIdsForOption(st) : null;
  };

  const storeNameForSplit = (sp) => {
    const so = Number(sp?.storeSubOutletId || 0);
    const sl = Number(sp?.storeSubLocationId || 0);
    const match = (so || sl)
      ? storeOptions.find((st) => {
        const ids = storeIdsForOption(st);
        return ids.storeSubOutletId === so && ids.storeSubLocationId === sl;
      })
      : null;
    return match?.name || sp?.storeName || sp?.storeSubOutletName || sp?.storeSubLocationName || '';
  };

  // Row identity in store allocation = (store, brandId). Row 0 always uses the ingredient's Issue Store.
  const splitStoreKey = (item, sp, idx) => {
    const ids = idx === 0 ? (storeIdsForName(item.issueStore) || sp) : sp;
    const so = Number(ids?.storeSubOutletId || 0);
    const sl = Number(ids?.storeSubLocationId || 0);
    if (so || sl) return `${so}|${sl}`;
    return `name:${idx === 0 ? item.issueStore || '' : storeNameForSplit(sp)}`;
  };
  const splitPairKey = (item, sp, idx) =>
    `${splitStoreKey(item, sp, idx)}#${String(toBrandIdPayload(sp?.brandId))}`;

  const findDuplicateSplitPair = (item, splits) => {
    const seen = new Set();
    for (let i = 0; i < splits.length; i += 1) {
      const key = splitPairKey(item, splits[i], i);
      if (seen.has(key)) return i;
      seen.add(key);
    }
    return -1;
  };

  const splitRowQty = (item, sp, splits) =>
    splits.length > 1 ? Number(sp?.allocatedIssueQty || 0) : Number(item.issueQty || 0);

  const brandStockFor = (item, brandId) =>
    (item.availableBrandStocks || []).find(
      (bs) => String(readBrandId(bs)) === String(toBrandIdPayload(brandId))
    ) || null;

  // Non-blocking: allocated qty per brand vs availableBrandStocks[].availableQty
  const getBrandOverAllocations = (item) => {
    const stocks = Array.isArray(item.availableBrandStocks) ? item.availableBrandStocks : [];
    if (stocks.length === 0) return [];
    const splits = Array.isArray(item.storeSplits) ? item.storeSplits : [];
    const totals = new Map();
    splits.forEach((sp) => {
      const k = String(toBrandIdPayload(sp.brandId));
      totals.set(k, (totals.get(k) || 0) + splitRowQty(item, sp, splits));
    });
    const out = [];
    totals.forEach((qty, k) => {
      if (!(qty > 0)) return;
      const stock = stocks.find((bs) => String(readBrandId(bs)) === k);
      const avail = Number(stock?.availableQty ?? 0);
      if (qty > avail + 1e-6) {
        out.push({
          brandName:
            (stock && readBrandName(stock)) ||
            splits.find((sp) => String(toBrandIdPayload(sp.brandId)) === k)?.brandName ||
            (k === 'null' ? 'Without Brand' : `Brand #${k}`),
          qty: Number(qty.toFixed(3)),
          avail,
        });
      }
    });
    return out;
  };

  const updateIngredientById = (itemId, updater) =>
    setIngredients((prev) => prev.map((it) => (it.id === itemId ? updater(it) : it)));

  const toggleBrandPanel = (item) => {
    setExpandedBrandItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
    // Materialize the default single allocation row so a brand can be chosen on it.
    if (!Array.isArray(item.storeSplits) || item.storeSplits.length === 0) {
      updateIngredientById(item.id, (it) =>
        Array.isArray(it.storeSplits) && it.storeSplits.length > 0
          ? it
          : {
            ...it,
            storeSplits: [
              {
                id: 0,
                allocatedIssueQty: Number(it.issueQty || 0),
                availableQtySnapshot: Number(it.availableStore || 0),
                remarks: String(it.allocationRemarks || ''),
                storeType: 'STORE',
                storeName: it.issueStore,
                brandId: undefined,
                brandName: '',
              },
            ],
          }
      );
    }
  };

  const handleStoreSplitChange = (itemId, splitIdx, patch) => {
    const item = ingredients.find((it) => it.id === itemId);
    if (!item) return;
    const splits = Array.isArray(item.storeSplits) ? item.storeSplits : [];
    const nextSplits = splits.map((sp, i) => (i === splitIdx ? { ...sp, ...patch } : sp));
    if (('brandId' in patch || 'storeName' in patch) && findDuplicateSplitPair(item, nextSplits) >= 0) {
      notify.warning('This store and brand combination is already allocated for this ingredient.');
      return;
    }
    updateIngredientById(itemId, (it) => ({ ...it, storeSplits: nextSplits }));
  };

  const handleStoreSplitStoreChange = (itemId, splitIdx, storeName) => {
    const ids = storeIdsForName(storeName) || { storeSubOutletId: 0, storeSubLocationId: 0 };
    handleStoreSplitChange(itemId, splitIdx, { storeName, ...ids });
  };

  const handleAddStoreSplit = (itemId) => {
    updateIngredientById(itemId, (it) => {
      const splits = Array.isArray(it.storeSplits) ? it.storeSplits : [];
      // Going from one row to many: row 0 keeps the current issue qty as its own allocation.
      const base =
        splits.length === 1
          ? [{ ...splits[0], allocatedIssueQty: Number(it.issueQty || 0) }]
          : splits;
      const allocated = base.reduce((sum, sp) => sum + Number(sp.allocatedIssueQty || 0), 0);
      const remaining = Math.max(0, Number((Number(it.issueQty || 0) - allocated).toFixed(3)));
      const ids = storeIdsForName(it.issueStore) || { storeSubOutletId: 0, storeSubLocationId: 0 };
      return {
        ...it,
        storeSplits: [
          ...base,
          {
            id: 0,
            allocatedIssueQty: remaining,
            availableQtySnapshot: 0,
            remarks: '',
            storeOrganizationId: Number(organizationId || 0),
            storeType: 'STORE',
            storeName: it.issueStore,
            ...ids,
            brandId: null,
            brandName: '',
          },
        ],
      };
    });
  };

  const handleRemoveStoreSplit = (itemId, splitIdx) => {
    if (splitIdx === 0) return;
    updateIngredientById(itemId, (it) => ({
      ...it,
      storeSplits: (it.storeSplits || []).filter((_, i) => i !== splitIdx),
    }));
  };

  const handleRecipeAllocationChange = (itemId, raIdx, patch) =>
    updateIngredientById(itemId, (it) => ({
      ...it,
      recipeAllocations: (it.recipeAllocations || []).map((ra, i) =>
        i === raIdx ? { ...ra, ...patch } : ra
      ),
    }));

  const handleRecipeSplitToggle = (itemId, raIdx, enable) =>
    updateIngredientById(itemId, (it) => ({
      ...it,
      recipeAllocations: (it.recipeAllocations || []).map((ra, i) => {
        if (i !== raIdx) return ra;
        if (enable) {
          return {
            ...ra,
            brandSplits: [
              {
                brandId: ra.brandId,
                brandName: ra.brandName || '',
                allocatedQty: String(recipeAllocQty(ra)),
              },
            ],
          };
        }
        const first = (ra.brandSplits || [])[0];
        return {
          ...ra,
          brandId: first ? first.brandId : ra.brandId,
          brandName: first ? first.brandName || '' : ra.brandName,
          brandSplits: [],
        };
      }),
    }));

  // Returns an error message that blocks saving, or null.
  const validateBrandAllocations = () => {
    for (const ing of ingredients) {
      const name = ing.ingredient || ing.rawMaterialName || 'Ingredient';
      const splits = Array.isArray(ing.storeSplits) ? ing.storeSplits : [];
      if (findDuplicateSplitPair(ing, splits) >= 0) {
        return `${name}: the same store and brand is allocated more than once.`;
      }
      if (splits.length > 1) {
        const sum = Number(
          splits.reduce((acc, sp) => acc + Number(sp.allocatedIssueQty || 0), 0).toFixed(3)
        );
        const issue = Number(Number(ing.issueQty || 0).toFixed(3));
        if (Math.abs(sum - issue) > 1e-6) {
          return `${name}: store/brand allocation total (${sum}) must equal issue qty (${issue}).`;
        }
      }
      const ras = Array.isArray(ing.recipeAllocations) ? ing.recipeAllocations : [];
      for (let i = 0; i < ras.length; i += 1) {
        const ra = ras[i];
        if (Array.isArray(ra.brandSplits) && ra.brandSplits.length > 0) {
          const err = validateBrandSplits(ra.brandSplits, recipeAllocQty(ra), 'allocatedQty');
          if (err) return `${name} – ${recipeAllocName(ra, i)}: ${err}`;
        }
      }
    }
    return null;
  };

  const shiftOptions = useMemo(() => {
    const shifts = new Set(
      ingredients
        .map((it) => it.mealTypeName || it.shiftName)
        .filter(Boolean)
    );
    if (mealType && mealType !== 'All') {
      shifts.add(mealType);
    }
    if (Array.isArray(state?.recipes)) {
      state.recipes.forEach((r) => {
        if (r.mealTypeName) shifts.add(r.mealTypeName);
      });
    }
    return Array.from(shifts);
  }, [ingredients, mealType, state?.recipes]);

  const filteredIngredients = ingredients.filter((item) => {
    const ingredientName = String(
      item?.ingredient ||
      item?.rawMaterialName ||
      item?.ingredientName ||
      item?.materialName ||
      item?.name ||
      ''
    );
    const matchesSearch = ingredientName
      .toLowerCase()
      .includes((searchQuery || '').toLowerCase());
    const matchesCategory = selectedCategory === 'All' || item?.category === selectedCategory;
    const itemShift = item?.mealTypeName || item?.shiftName || mealType || '';
    const matchesShift = selectedShift === 'All' || itemShift === selectedShift;
    return matchesSearch && matchesCategory && matchesShift;
  });

  const categoryOptions = useMemo(() => {
    const cats = new Set(ingredients.map((it) => it.category).filter(Boolean));
    return Array.from(cats);
  }, [ingredients]);

  const filteredIds = useMemo(
    () => filteredIngredients.map((it) => it.id),
    [filteredIngredients]
  );

  const isAllSelected =
    filteredIds.length > 0 && filteredIds.every((id) => selectedItemIds.has(id));
  const isIndeterminate =
    !isAllSelected && filteredIds.some((id) => selectedItemIds.has(id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedItemIds((prev) => {
        const next = new Set(prev);
        filteredIds.forEach((id) => next.delete(id));
        return next;
      });
    } else {
      setSelectedItemIds((prev) => {
        const next = new Set(prev);
        filteredIds.forEach((id) => next.add(id));
        return next;
      });
    }
  };

  const handleToggleSelectItem = (id) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleOpenPRModal = (isViewOnly = false) => {
    if (isViewOnly) {
      setIsViewingPR(true);
      setIsPRModalOpen(true);
      return;
    }
    const selectedCount = ingredients.filter((it) => selectedItemIds.has(it.id)).length;
    if (selectedCount === 0) {
      notify.warning('Please select at least one ingredient to create a purchase requisition.');
      return;
    }
    setIsViewingPR(false);
    setIsPRModalOpen(true);
  };

  const totalIngredientsCount = ingredients.length;
  const shortfallCount = ingredients.filter((item) => item.shortfall > 0).length;
  const availableCount = totalIngredientsCount - shortfallCount;
  const availabilityPct =
    totalIngredientsCount > 0 ? ((availableCount / totalIngredientsCount) * 100).toFixed(1) : '100';
  const totalBomCost =
    ingredients.length > 0
      ? ingredients.reduce((sum, item) => sum + (Number(item.estimatedCost) || 0), 0)
      : (savedPlan.totalEstimatedCost ?? 0);

  // Save Store Indents / Confirm & Execute Production
  const handleSaveStoreIndent = async (isConfirm = false) => {
    const brandError = validateBrandAllocations();
    if (brandError) {
      notify.error(brandError);
      return;
    }
    const overAllocated = ingredients.flatMap((ing) =>
      getBrandOverAllocations(ing).map(
        (o) => `${ing.ingredient}: ${o.brandName} ${o.qty} > ${o.avail}`
      )
    );
    if (overAllocated.length > 0) {
      notify.warning(`Allocated qty exceeds available brand stock — ${overAllocated.join('; ')}`);
    }
    setSaving(true);
    try {
      const isSubOutletMenuPlan = Number(subOutletId || savedPlan?.subOutletId) > 0;
      const matchedStore = storeOptions.find(
        (s) => String(s.id) === String(selectedStoreId) || s.name === issueStore
      );
      const currentStoreId = Number(selectedStoreId || matchedStore?.id || 0);

      let resolvedStockInSubOutletId = 0;
      let resolvedStockInLocationId = 0;

      if (isSubOutletMenuPlan) {
        // Subunit level: store will be at stockInLocationId for the sub unit
        resolvedStockInLocationId = Number(
          matchedStore?.subLocationId ||
          (matchedStore?.isSubUnit ? (matchedStore?.storeId || matchedStore?.id) : 0) ||
          currentStoreId ||
          savedPlan?.stockInLocationId ||
          state.stockInLocationId ||
          0
        );
        resolvedStockInSubOutletId = 0;
      } else {
        // Unit level: pass stockInSubOutletId when menu plan is at unit level, so we get stock of store of unit
        resolvedStockInSubOutletId = Number(
          matchedStore?.subOutletId ||
          (!matchedStore?.isSubUnit ? (matchedStore?.storeId || matchedStore?.id) : 0) ||
          currentStoreId ||
          savedPlan?.stockInSubOutletId ||
          state.stockInSubOutletId ||
          0
        );
        resolvedStockInLocationId = 0;
      }

      // 1. Format storeIndents strictly matching the requested payload schema
      const formattedStoreIndents = ingredients.map((ing) => {
        const matchedItemStore =
          storeOptions.find((s) => s.name === ing.issueStore) || matchedStore;
        const itemSubOutletId = isSubOutletMenuPlan
          ? 0
          : Number(
            matchedItemStore?.subOutletId ||
            (!matchedItemStore?.isSubUnit ? (matchedItemStore?.storeId || matchedItemStore?.id) : 0) ||
            resolvedStockInSubOutletId
          );
        const itemSubLocationId = isSubOutletMenuPlan
          ? Number(
            matchedItemStore?.subLocationId ||
            (matchedItemStore?.isSubUnit ? (matchedItemStore?.storeId || matchedItemStore?.id) : 0) ||
            resolvedStockInLocationId
          )
          : 0;

        const reqQty = Number(ing.requiredQty || ing.recipeRequiredQty || 0);
        const availQty = Number(ing.availableStore || 0);
        const issueQty = Number(ing.issueQty || 0);
        const shortfall = Number(
          ing.shortfall ?? Math.max(0, Number((reqQty - availQty).toFixed(3)))
        );
        const rate = Number(ing.rate || ing.estimatedUnitRate || 0);
        const totalCost = Number(ing.estimatedCost != null ? ing.estimatedCost : reqQty * rate);
        const shortfallCost = Number(
          ing.estimatedShortfallCost != null ? ing.estimatedShortfallCost : shortfall * rate
        );

        const existingSplits = Array.isArray(ing.storeSplits) ? ing.storeSplits : [];
        // One row per (store, brandId); with several rows each keeps its own allocatedIssueQty.
        const hasMultipleSplits = existingSplits.length > 1;
        const resolvedStoreSplits =
          existingSplits.length > 0
            ? existingSplits.map((sp, spIdx) =>
              spIdx === 0
                ? {
                  ...sp,
                  allocatedIssueQty: hasMultipleSplits ? Number(sp.allocatedIssueQty || 0) : issueQty,
                  availableQtySnapshot: availQty,
                  storeOrganizationId: Number(organizationId || sp.storeOrganizationId || 0),
                  storeSubLocationId: Number(itemSubLocationId || 0),
                  storeSubOutletId: Number(itemSubOutletId || 0),
                  storeType: sp.storeType || 'STORE',
                  brandId: toBrandIdPayload(sp.brandId),
                }
                : {
                  ...sp,
                  allocatedIssueQty: Number(sp.allocatedIssueQty || 0),
                  availableQtySnapshot: Number(sp.availableQtySnapshot || 0),
                  id: Number(sp.id || 0),
                  remarks: String(sp.remarks || ''),
                  storeOrganizationId: Number(sp.storeOrganizationId || organizationId || 0),
                  storeSubLocationId: Number(sp.storeSubLocationId || 0),
                  storeSubOutletId: Number(sp.storeSubOutletId || 0),
                  storeType: sp.storeType || 'STORE',
                  brandId: toBrandIdPayload(sp.brandId),
                }
            )
            : [
              {
                allocatedIssueQty: issueQty,
                availableQtySnapshot: availQty,
                brandId: null,
                id: 0,
                remarks: String(ing.allocationRemarks || ''),
                storeOrganizationId: Number(organizationId || 0),
                storeSubLocationId: Number(itemSubLocationId || 0),
                storeSubOutletId: Number(itemSubOutletId || 0),
                storeType: 'STORE',
              },
            ];

        const recipeAllocationsPayload = (Array.isArray(ing.recipeAllocations) ? ing.recipeAllocations : [])
          .map((ra) => {
            const splits = Array.isArray(ra.brandSplits) ? ra.brandSplits : [];
            const isSplit = splits.length > 0;
            return {
              ...ra,
              brandId: isSplit ? null : toBrandIdPayload(ra.brandId),
              brandSplits: isSplit ? toBrandSplitsPayload(splits, 'allocatedQty') : [],
            };
          });

        return {
          additionalRequiredQty: Number(ing.additionalRequiredQty || 0),
          brandId: toBrandIdPayload(ing.brandId),
          canonicalUomId: Number(ing.canonicalUomId || 1),
          disposableRequiredQty: Number(ing.disposableRequiredQty || 0),
          estimatedShortfallCost: shortfallCost,
          estimatedTotalCost: totalCost,
          estimatedUnitRate: rate,
          id: Number(ing.storeIndentId || 0),
          isShortfall: Boolean(shortfall > 0),
          mealTypeId: Number(
            ing.mealTypeId ||
            savedPlan.mealTypeId ||
            state.mealTypeId ||
            state.recipes?.[0]?.mealTypeId ||
            1
          ),
          rawMaterialId: Number(ing.rawMaterialId || 0),
          ...(recipeAllocationsPayload.length > 0 && { recipeAllocations: recipeAllocationsPayload }),
          recipeRequiredQty: Number(ing.recipeRequiredQty || reqQty),
          remarks: String(ing.remarks || ''),
          shortfallQty: shortfall,
          storeAllocations: resolvedStoreSplits,
          storeSplits: resolvedStoreSplits,
          totalAllocatedIssueQty: issueQty,
          totalAvailableQty: availQty,
          totalRequiredQty: reqQty,
        };
      });

      const currentUserId = Number(
        getUserIdFromToken() || savedPlan?.userId || state.userId || 0
      );
      const targetPlanId = Number(
        savedPlan?.id ||
        state.productionPlanId ||
        state.planId ||
        state.id ||
        (state.isEdit && planId && !isNaN(Number(planId)) ? planId : 0) ||
        (planId && planId !== '1' && !isNaN(Number(planId)) ? planId : 0) ||
        0
      );
      if (!isConfirm) {
        // Save Draft: only call /production-plan/store-indent/save, not /production-plan/save
        const storeIndentSavePayload = {
          productionPlanId: targetPlanId,
          storeIndents: formattedStoreIndents,
          userId: currentUserId,
        };

        await saveProductionPlanStoreIndent(storeIndentSavePayload);
        notify.success('Store indent draft saved successfully.');
        navigate('/production/plans');
        return;
      }

      // 2. Build full production plan payload matching schema for Confirm & Execute Production
      const fullPlanPayload = {
        id: targetPlanId,
        organizationId: Number(organizationId || savedPlan?.organizationId || 0),
        subOutletId: Number(subOutletId || savedPlan?.subOutletId || 0),
        productionLocationId: Number(productionLocationId || savedPlan?.productionLocationId || 0),
        productionsuboutletId: Number(
          productionsuboutletId || savedPlan?.productionsuboutletId || 0
        ),
        stockInOrganizationId: Number(savedPlan?.stockInOrganizationId || organizationId || 0),
        stockInSubOutletId: resolvedStockInSubOutletId,
        stockInLocationId: resolvedStockInLocationId,
        menuPlanId: Number(savedPlan?.menuPlanId || state.selectedPlan?.menuPlanId || 0),
        menuPlanDayId: Number(savedPlan?.menuPlanDayId || state.selectedPlan?.menuPlanDayId || 0),
        menuPlanDayShiftId: Number(savedPlan?.menuPlanDayShiftId || 0),
        mealTypeId: Number(
          savedPlan?.mealTypeId || state.mealTypeId || state.recipes?.[0]?.mealTypeId || 1
        ),
        priority: state.priority || savedPlan?.priority || 'High',
        producingKitchenId: Number(productionLocationId || productionsuboutletId || savedPlan?.producingKitchenId || 0),
        productionKitchenId: Number(productionLocationId || productionsuboutletId || savedPlan?.productionKitchenId || 0),
        productionStartTime: state.startTime || savedPlan?.productionStartTime || '08:00',
        productionCompletionTime: state.expectedCompletion || savedPlan?.productionCompletionTime || '14:00',
        productionNotes: state.notes || savedPlan?.productionNotes || '',
        rawMaterialIssueStoreId: Number(selectedStoreId || state.issueStoreId || resolvedStockInSubOutletId || resolvedStockInLocationId || 0),
        rawMaterialIssueStoreName: issueStore || '',
        rawMaterialIssueSubOutletId: resolvedStockInSubOutletId,
        rawMaterialIssueLocationId: resolvedStockInLocationId,
        supervisorId: Number(state.supervisorId || savedPlan?.supervisorId || 0),
        supervisorName: state.supervisorName || savedPlan?.supervisorName || state.supervisor || '',
        productionDate: productionDate || savedPlan?.productionDate,
        servingDate: productionDate || savedPlan?.servingDate,
        status: 'EXECUTE',
        remarks: savedPlan?.remarks || state.notes || '',
        userId: currentUserId,
        items: savedPlan?.items || [],
        ...(Array.isArray(savedPlan?.removedItems) && savedPlan.removedItems.length > 0
          ? { removedItems: savedPlan.removedItems }
          : {}),
        additionalMaterials: savedPlan?.additionalMaterials || [],
        storeIndents: formattedStoreIndents,
      };

      let savePlanRes = null;
      try {
        savePlanRes = await saveProductionPlan(fullPlanPayload);
      } catch (e) {
        console.warn('saveProductionPlan note:', e);
      }

      const resolvedPlanId = Number(
        savePlanRes?.data?.data?.id ||
        savePlanRes?.data?.id ||
        targetPlanId
      );

      const storeIndentSavePayload = {
        productionPlanId: resolvedPlanId,
        storeIndents: formattedStoreIndents,
        userId: currentUserId,
      };

      try {
        await saveProductionPlanStoreIndent(storeIndentSavePayload);
      } catch (e2) {
        console.error('saveProductionPlanStoreIndent error:', e2);
        throw e2;
      }

      notify.success('Production plan confirmed & executed successfully!');
      navigate('/production/plans');
    } catch (err) {
      console.error('Failed to save store indent / production plan:', err);
      notify.error(err?.response?.data?.message || err?.message || 'Failed to save production plan.');
    } finally {
      setSaving(false);
    }
  };

  const renderBrandPanel = (item, overAllocations) => {
    const splits = Array.isArray(item.storeSplits) ? item.storeSplits : [];
    const recipeAllocations = Array.isArray(item.recipeAllocations) ? item.recipeAllocations : [];
    const brandStocks = Array.isArray(item.availableBrandStocks) ? item.availableBrandStocks : [];
    const rawMaterialId = Number(item.rawMaterialId || 0);
    const allocatedSum = Number(
      splits.reduce((acc, sp) => acc + splitRowQty(item, sp, splits), 0).toFixed(3)
    );
    const sumMismatch =
      splits.length > 1 && Math.abs(allocatedSum - Number(item.issueQty || 0)) > 1e-6;
    const seenPairs = new Set();

    return (
      <tr className="bg-slate-50/60">
        <td colSpan={14} className="px-4 py-3">
          <div className="space-y-3">
            {brandStocks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-gray-600">Available by brand:</span>
                {brandStocks.map((bs, bIdx) => (
                  <span
                    key={`${readBrandId(bs)}-${bIdx}`}
                    className="px-1.5 py-0.5 rounded border border-gray-200 bg-white text-gray-700"
                  >
                    {readBrandName(bs) || 'Without Brand'}: <strong>{Number(bs.availableQty ?? 0)}</strong> {item.baseUom}
                  </span>
                ))}
              </div>
            )}

            {/* Store allocation: one row per (store, brand) */}
            <div>
              <div className="text-[11px] font-bold text-gray-700 mb-1.5">Store / Brand Allocation</div>
              <div className="space-y-1.5">
                {splits.map((sp, spIdx) => {
                  const pairKey = splitPairKey(item, sp, spIdx);
                  const isDuplicate = seenPairs.has(pairKey);
                  seenPairs.add(pairKey);
                  const stock = brandStockFor(item, sp.brandId);
                  const rowStoreName = spIdx === 0 ? item.issueStore : storeNameForSplit(sp);
                  return (
                    <div key={spIdx} className="flex flex-wrap items-center gap-2 text-[11px]">
                      {spIdx === 0 ? (
                        <span className="w-36 truncate font-semibold text-gray-800" title={rowStoreName}>
                          {rowStoreName || '—'}
                        </span>
                      ) : (
                        <select
                          value={rowStoreName}
                          onChange={(e) => handleStoreSplitStoreChange(item.id, spIdx, e.target.value)}
                          className="h-7 w-36 px-1 rounded-lg border border-gray-200 bg-white text-[11px] font-semibold text-gray-800 focus:border-[#084E92] focus:outline-none truncate cursor-pointer"
                        >
                          {!storeOptions.some((st) => st.name === rowStoreName) && (
                            <option value={rowStoreName}>{rowStoreName || 'Select store'}</option>
                          )}
                          {storeOptions.map((st) => (
                            <option key={st.id || st.name} value={st.name}>
                              {st.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <div className="w-48">
                        <BrandDropdown
                          rawMaterialId={rawMaterialId}
                          outletId={Number(organizationId) || undefined}
                          subOutletId={Number(subOutletId) || undefined}
                          value={sp.brandId}
                          savedBrandName={sp.brandName || ''}
                          autoSelectDefault={spIdx === 0}
                          hasError={isDuplicate}
                          onChange={(brandId, brand) =>
                            handleStoreSplitChange(item.id, spIdx, {
                              brandId,
                              brandName: brand?.name || '',
                            })
                          }
                        />
                      </div>
                      {splits.length > 1 ? (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={sp.allocatedIssueQty ?? ''}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) =>
                            handleStoreSplitChange(item.id, spIdx, { allocatedIssueQty: e.target.value })
                          }
                          className="w-20 h-7 px-2 text-[11px] border border-gray-200 rounded-lg"
                          placeholder="Qty"
                        />
                      ) : (
                        <span className="w-20 font-bold text-gray-900">{item.issueQty}</span>
                      )}
                      <span className="text-gray-500">
                        Avail ({sp.brandName || readBrandName(stock) || (toBrandIdPayload(sp.brandId) ? `Brand #${toBrandIdPayload(sp.brandId)}` : 'Without Brand')}):{' '}
                        {stock ? Number(stock.availableQty ?? 0) : brandStocks.length > 0 ? 0 : '—'} {item.baseUom}
                      </span>
                      {isDuplicate && (
                        <span className="text-rose-600 font-semibold">Duplicate store + brand</span>
                      )}
                      {spIdx > 0 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveStoreSplit(item.id, spIdx)}
                          className="p-1 text-red-500 hover:bg-red-50 rounded"
                          title="Remove allocation row"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5">
                <button
                  type="button"
                  onClick={() => handleAddStoreSplit(item.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00376C] hover:underline cursor-pointer"
                >
                  <PlusCircle size={12} /> Add store / brand row
                </button>
                {splits.length > 1 && (
                  <span className={`text-[11px] ${sumMismatch ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>
                    {allocatedSum} / {item.issueQty} {item.baseUom}
                  </span>
                )}
              </div>
              {overAllocations.length > 0 && (
                <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-700">
                  <AlertTriangle size={13} className="shrink-0 mt-px" />
                  <span>
                    Allocated qty exceeds available brand stock:{' '}
                    {overAllocations.map((o) => `${o.brandName} (${o.qty} > ${o.avail})`).join(', ')}
                  </span>
                </div>
              )}
            </div>

            {/* Recipe allocations: single brand or brand splits */}
            {recipeAllocations.length > 0 && (
              <div>
                <div className="text-[11px] font-bold text-gray-700 mb-1.5">Recipe Brand Allocation</div>
                <div className="space-y-2">
                  {recipeAllocations.map((ra, raIdx) => {
                    const qty = recipeAllocQty(ra);
                    const isSplit = Array.isArray(ra.brandSplits) && ra.brandSplits.length > 0;
                    return (
                      <div key={raIdx} className="flex flex-wrap items-start gap-2 text-[11px]">
                        <span className="w-44 truncate font-semibold text-gray-800 pt-1.5" title={recipeAllocName(ra, raIdx)}>
                          {recipeAllocName(ra, raIdx)}
                        </span>
                        <span className="w-20 text-gray-700 pt-1.5">
                          {qty} {item.baseUom}
                        </span>
                        <div className="w-72">
                          {isSplit ? (
                            <BrandSplitEditor
                              rawMaterialId={rawMaterialId}
                              outletId={Number(organizationId) || undefined}
                              subOutletId={Number(subOutletId) || undefined}
                              splits={ra.brandSplits}
                              onChange={(next) =>
                                handleRecipeAllocationChange(item.id, raIdx, { brandSplits: next })
                              }
                              totalQty={qty}
                              qtyKey="allocatedQty"
                              unitSymbol={item.baseUom}
                            />
                          ) : (
                            <BrandDropdown
                              rawMaterialId={rawMaterialId}
                              outletId={Number(organizationId) || undefined}
                              subOutletId={Number(subOutletId) || undefined}
                              value={ra.brandId}
                              savedBrandName={ra.brandName || ''}
                              onChange={(brandId, brand) =>
                                handleRecipeAllocationChange(item.id, raIdx, {
                                  brandId,
                                  brandName: brand?.name || '',
                                })
                              }
                            />
                          )}
                        </div>
                        <label className="inline-flex items-center gap-1 pt-1.5 text-gray-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isSplit}
                            onChange={(e) => handleRecipeSplitToggle(item.id, raIdx, e.target.checked)}
                            className="rounded border-gray-300 text-[#084E92] focus:ring-[#084E92] cursor-pointer"
                          />
                          Split by brand
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <Container>
      <div className="space-y-6 pb-16 pt-2">
        {/* Page Header */}
        <PageHeader
          title="Material Sourcing and BOM Explosion"
          actions={
            <button
              type="button"
              onClick={() => {
                const pId = Number(
                  savedPlan?.id || state.productionPlanId || (planId !== '1' ? planId : 0) || 0
                );
                navigate(`/production/plans/${pId || planId}/allocation`, {
                  state: {
                    ...state,
                    savedPlan,
                    prefillData: state.prefillData || fetchedPlan,
                    items: state.items || fetchedPlan?.items || [],
                    additionalMaterials: state.additionalMaterials || fetchedPlan?.additionalMaterials || [],
                    productionPlanId: pId,
                    planId: pId,
                    id: pId,
                    isEdit: pId > 0,
                    issueStore,
                    issueStoreId: selectedStoreId,
                    storeOptions,
                  },
                });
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
          currentStep={3}
          onStepClick={(num) => {
            const pId = Number(savedPlan?.id || state.productionPlanId || (planId !== '1' ? planId : 0) || 0);
            const navState = {
              ...state,
              savedPlan,
              prefillData: state.prefillData || fetchedPlan,
              items: state.items || fetchedPlan?.items || [],
              additionalMaterials: state.additionalMaterials || fetchedPlan?.additionalMaterials || [],
              productionPlanId: pId,
              planId: pId,
              id: pId,
              isEdit: pId > 0,
              issueStore,
              issueStoreId: selectedStoreId,
              storeOptions,
            };
            if (num === 1) {
              if (pId > 0) {
                navigate(`/production/plans/edit/${pId}`, { state: navState });
              } else {
                navigate('/production/plans/create', { state: navState });
              }
            }
            if (num === 2) navigate(`/production/plans/${pId || planId}/allocation`, { state: navState });
          }}
        />

        {/* BOM Summary KPIs with Kitchen & Date info */}
        <div className="space-y-3">

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              icon={Layers}
              label="Total Ingredients"
              value={totalIngredientsCount}
              tone="default"
            />
            <KpiCard
              icon={CheckCircle2}
              label="Fully Available"
              value={availableCount}
              subtext={`${availabilityPct}%`}
              tone="emerald"
            />
            <KpiCard
              icon={AlertTriangle}
              label="Shortfalls"
              value={shortfallCount}
              tag={
                generatedPR
                  ? `PR: ${generatedPR.prCode}`
                  : shortfallCount > 0
                    ? 'Action Req.'
                    : 'None'
              }
              tone={shortfallCount > 0 ? 'rose' : 'emerald'}
            />
            <KpiCard
              icon={Boxes}
              label="Estimated RM Cost"
              value={`₹${totalBomCost.toLocaleString('en-IN')}`}
              tone="default"
            />
          </div>
        </div>

        {/* Sleek Filters Bar without double border: Search, Shift, Category, Issue Store */}
        <div className="flex flex-wrap items-center gap-3 w-full">
          {/* Search */}
          <div className="relative flex-1 min-w-[220px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search ingredient name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-gray-200 bg-white shadow-2xs hover:border-gray-300 focus:outline-none focus:border-[#084E92] transition"
            />
          </div>

          {/* Shift Filter (right after search) */}
          <div className="relative min-w-[160px]">
            <select
              value={selectedShift}
              onChange={(e) => setSelectedShift(e.target.value)}
              className="w-full h-9 pl-3 pr-8 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 shadow-2xs hover:border-gray-300 focus:border-[#084E92] focus:outline-none appearance-none cursor-pointer transition"
            >
              <option value="All">All Shifts {shiftOptions.length > 0 ? `(${shiftOptions.length})` : ''}</option>
              {shiftOptions.map((sh) => (
                <option key={sh} value={sh}>
                  {sh}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>

          {/* Category */}
          <div className="relative min-w-[170px]">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full h-9 pl-3 pr-8 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 shadow-2xs hover:border-gray-300 focus:border-[#084E92] focus:outline-none appearance-none cursor-pointer transition"
            >
              <option value="All">All Categories ({ingredients.length})</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>

          {/* Issue Store */}
          <div className="relative min-w-[200px]">
            <div className="flex items-center h-9 pl-2.5 pr-8 rounded-xl border border-gray-200 bg-white shadow-2xs hover:border-gray-300 focus-within:border-[#084E92] transition">
              <Store size={14} className="text-[#084E92] shrink-0 mr-1.5" />
              <span className="text-[11px] text-gray-500 font-medium mr-1 shrink-0">Store:</span>
              <select
                value={issueStore}
                onChange={(e) => handleIssueStoreChange(e.target.value)}
                className="w-full bg-transparent text-xs font-semibold text-gray-800 focus:outline-none appearance-none cursor-pointer truncate"
              >
                {storeOptions && storeOptions.length > 0 ? (
                  storeOptions.map((st) => (
                    <option key={st.id || st.name} value={st.name || st.label || st}>
                      {st.name || st.label || st}
                    </option>
                  ))
                ) : (
                  issueStore && <option value={issueStore}>{issueStore}</option>
                )}
              </select>
            </div>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          </div>
        </div>

        {/* Consolidated Ingredient Requirements Table */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-sm font-bold text-gray-900">
                  Consolidated Ingredient Requirements (Store Indent)
                </h3>
                <span className="text-xs text-gray-500 font-medium">
                  ({selectedItemIds.size} of {ingredients.length} selected)
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Review and adjust required quantities and available stock at {issueStore}.
              </p>
            </div>

            {/* Create Purchase Requisition Button aligned at the same level */}
            <div className="flex flex-wrap items-center gap-2">
              {generatedPR && (
                <button
                  type="button"
                  onClick={() => handleOpenPRModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#084E92] bg-blue-50 border border-blue-200 hover:bg-blue-100 transition shadow-2xs cursor-pointer"
                >
                  <FileCheck2 size={15} />
                  <span>
                    View Generated PR: <strong>{generatedPR.prCode}</strong>
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                    PENDING
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleOpenPRModal(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer"
              >
                <PlusCircle size={14} />
                {generatedPR ? 'Create Purchase Requisition Again' : 'Create Purchase Requisition'}
              </button>
            </div>
          </div>

          <div>
            {loading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
                <Loader2 size={24} className="animate-spin text-[#084E92]" />
                <span>Loading store indents and stock availability...</span>
              </div>
            ) : (
              <table className="w-full text-[11px] text-left table-auto">
                <thead>
                  <tr className="bg-slate-50 border-b border-gray-100 text-[10px] font-bold uppercase text-slate-400 tracking-tight leading-tight">
                    <th className="py-2.5 px-1.5 w-7 text-center">
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = isIndeterminate;
                        }}
                        onChange={handleToggleSelectAll}
                        className="rounded border-gray-300 text-[#084E92] focus:ring-[#084E92] cursor-pointer"
                        title={isAllSelected ? 'Deselect All' : 'Select All'}
                      />
                    </th>
                    <th className="py-2.5 px-2 text-left">
                      Ingredient
                    </th>
                    <th className="py-2.5 px-1 text-right">Req. Qty</th>
                    <th className="py-2.5 px-1 text-right">Live Stock</th>
                    <th className="py-2.5 px-1 text-right">Prior Committed</th>
                    <th className="py-2.5 px-1 text-right">Pipeline Qty</th>
                    <th className="py-2.5 px-1 text-right">Avail. Qty</th>
                    <th className="py-2.5 px-1 text-center">Issue Qty</th>
                    <th className="py-2.5 px-1 text-right">Shortfall</th>
                    <th className="py-2.5 px-1 text-center">UOM</th>
                    <th className="py-2.5 px-1 text-right">Rate (₹)</th>
                    <th className="py-2.5 px-1 text-right">Est. Cost (₹)</th>
                    <th className="py-2.5 px-1 text-center">Status</th>
                    <th className="py-2.5 px-1.5 text-center w-8">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredIngredients.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="py-12 text-center text-xs text-slate-500">
                        No store indent ingredients found for this production plan.
                      </td>
                    </tr>
                  ) : (
                    filteredIngredients.map((item) => {
                      const isShortfall = item.shortfall > 0 || item.status === 'SHORTFALL';
                      const isSelected = selectedItemIds.has(item.id);
                      const isProcExpanded = expandedProcurementIds.has(item.id);
                      const procRefs = Array.isArray(item.openProcurementReferences)
                        ? item.openProcurementReferences
                        : [];

                      const isBrandPanelOpen = expandedBrandItemIds.has(item.id);
                      const brandOverAllocations = getBrandOverAllocations(item);
                      const brandStockTitle = (item.availableBrandStocks || [])
                        .map((bs) => `${readBrandName(bs) || 'Without Brand'}: ${Number(bs.availableQty ?? 0)}`)
                        .join('\n');

                      return (
                        <React.Fragment key={item.id}>
                          <tr
                            className={`group hover:bg-slate-50/50 transition ${!isSelected ? 'opacity-60 bg-gray-50/30' : ''
                              }`}
                          >
                            <td className="py-2 px-1.5 w-7 text-center align-top pt-2.5">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSelectItem(item.id)}
                                className="rounded border-gray-300 text-[#084E92] focus:ring-[#084E92] cursor-pointer"
                              />
                            </td>
                            <td className="py-2 px-2 text-left">
                              <div className="flex items-center gap-1">
                                <span className="font-bold text-gray-900">
                                  {item.ingredient || item.rawMaterialName || item.ingredientName || item.materialName || '—'}
                                </span>
                                {procRefs.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => toggleProcurementRow(item.id)}
                                    title={isProcExpanded ? 'Hide Open PR / PO References' : 'Show Open PR / PO References'}
                                    className="p-0.5 rounded text-slate-400 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
                                  >
                                    {isProcExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                  </button>
                                )}
                              </div>
                              <div className="text-[10px] font-medium text-gray-400 leading-tight">
                                {item.category}
                                {item.brandName ? ` • ${item.brandName}` : ''}
                              </div>
                              {isProcExpanded && procRefs.length > 0 && (
                                <div className="mt-1.5 space-y-0.5 rounded-lg border border-blue-100 bg-blue-50/50 px-2 py-1.5 text-[10px] text-slate-600">
                                  {procRefs.map((refStr, refIdx) => (
                                    <div key={refIdx} className="leading-snug">
                                      {refStr}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-1 text-right font-semibold text-gray-800 whitespace-nowrap">
                              {item.requiredQty}
                            </td>
                            <td className="py-2 px-1 text-right font-medium text-gray-700 whitespace-nowrap">
                              {item.liveStockQty ?? 0}
                            </td>
                            <td className="py-2 px-1 text-right font-medium text-amber-600 whitespace-nowrap">
                              {item.priorCommittedQty ?? 0}
                            </td>
                            <td className="py-2 px-1 text-right font-medium text-[#084E92] whitespace-nowrap">
                              {item.pipelineInboundQty ?? 0}
                            </td>
                            <td
                              className="py-2 px-1 text-right font-medium text-gray-700 whitespace-nowrap"
                              title={brandStockTitle || undefined}
                            >
                              {item.availableStore}
                            </td>
                            <td className="py-2 px-1 text-center whitespace-nowrap">
                              <div className="inline-flex items-center justify-center gap-1">
                                <span className="font-bold text-gray-900">
                                  {item.issueQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openIngredientModal(item, 'edit')}
                                  title="Edit issue quantity per recipe in item modal"
                                  className="p-0.5 rounded-md text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
                                >
                                  <Pencil size={12} />
                                </button>
                              </div>
                            </td>
                            <td
                              className={`py-2 px-1 text-right font-bold whitespace-nowrap ${isShortfall ? 'text-rose-600' : 'text-emerald-600'
                                }`}
                            >
                              {item.shortfall}
                            </td>
                            <td className="py-2 px-1 text-center text-gray-500 font-medium whitespace-nowrap text-[11px]">
                              {item.baseUom}
                            </td>
                            <td className="py-2 px-1 text-right font-semibold text-gray-800 whitespace-nowrap">
                              ₹{item.rate}
                            </td>
                            <td className="py-2 px-1 text-right font-bold text-gray-900 whitespace-nowrap">
                              ₹{Number(item.estimatedShortfallCost ?? item.estimatedCost ?? 0).toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-1 text-center whitespace-nowrap">
                              {isShortfall ? (
                                <span className="text-[10px] font-bold text-rose-600 tracking-wide uppercase">
                                  SHORTFALL
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold text-emerald-600 tracking-wide uppercase">
                                  AVAILABLE
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-1.5 text-center whitespace-nowrap w-8">
                              <div className="inline-flex items-center justify-center gap-0.5">
                                <button
                                  type="button"
                                  title="View Ingredient Details"
                                  onClick={() => openIngredientModal(item, 'view')}
                                  className="p-1 rounded-lg text-gray-400 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
                                >
                                  <Eye size={14} />
                                </button>
                                <button
                                  type="button"
                                  title="Store / brand allocation"
                                  onClick={() => toggleBrandPanel(item)}
                                  className={`p-1 rounded-lg transition cursor-pointer hover:bg-blue-50 ${isBrandPanelOpen ? 'text-[#084E92]' : brandOverAllocations.length > 0 ? 'text-amber-500' : 'text-gray-400 hover:text-[#084E92]'}`}
                                >
                                  <Tag size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isBrandPanelOpen && renderBrandPanel(item, brandOverAllocations)}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gray-200">
          <button
            type="button"
            onClick={() => navigate('/production/plans')}
            className="px-4 py-2.5 rounded-xl border border-rose-300 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
          >
            Cancel
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleSaveStoreIndent(false)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#084E92] text-xs font-semibold text-[#084E92] bg-white hover:bg-blue-50/60 transition cursor-pointer"
            >
              <Save size={14} />
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => setShowExecuteConfirmModal(true)}
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer"
            >
              {saving ? 'Executing...' : 'Confirm & Execute Production'}
              <CheckCircle2 size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Modals */}
      <CreatePurchaseRequisitionModal
        isOpen={isPRModalOpen}
        onClose={() => {
          setIsPRModalOpen(false);
          setIsViewingPR(false);
        }}
        items={ingredients.filter((item) => selectedItemIds.has(item.id))}
        shortfalls={ingredients.filter((item) => item.shortfall > 0)}
        planInfo={{
          planCode,
          organizationId,
          organizationName,
          selectedStoreId,
          storeId: selectedStoreId,
          productionsuboutletId,
          productionsuboutletName: producingKitchen,
          productionDate,
          subOutletId: selectedStoreId || productionsuboutletId || subOutletId,
          subOutletName: issueStore,
          issueStore,
        }}
        generatedPR={isViewingPR ? generatedPR : null}
        onPRGenerated={(pr) => {
          setGeneratedPR(pr);
          setIsViewingPR(true);
        }}
      />

      <IngredientDetailsModal
        isOpen={Boolean(selectedIngredientForModal)}
        mode={ingredientModalMode}
        fetchKey={modalFetchNonce}
        ingredient={selectedIngredientForModal}
        ingredientName={selectedIngredientForModal?.ingredient || selectedIngredientForModal || ''}
        productionPlanId={resolvedNumericPlanId}
        initialUsages={
          selectedIngredientForModal
            ? (usageByIngredient[selectedIngredientForModal.id] ?? null)
            : null
        }
        onUsagesLoaded={(loadedItems) => {
          if (!selectedIngredientForModal) return;
          setUsageByIngredient((prev) => ({
            ...prev,
            [selectedIngredientForModal.id]: {
              ...(prev[selectedIngredientForModal.id] || {}),
              loading: false,
              error: null,
              items: loadedItems,
            },
          }));
        }}
        onUpdateUsageIssueQty={(usageKey, newVal) => {
          if (!selectedIngredientForModal) return;
          handleRecipeUsageIssueQtyChange(selectedIngredientForModal.id, usageKey, newVal);
        }}
        onClose={() => setSelectedIngredientForModal(null)}
      />

      {showExecuteConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-100 shadow-2xl p-6 space-y-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-execute-production-title"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 border border-blue-200">
                  <CheckCircle2 size={18} />
                </div>
                <div className="space-y-1">
                  <h3 id="confirm-execute-production-title" className="text-sm font-bold text-slate-900">
                    Confirm &amp; Execute Production
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Are you sure you want to confirm and execute production plan{' '}
                    <strong className="text-slate-900">{planCode}</strong>?
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowExecuteConfirmModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                aria-label="Close confirmation"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-center text-[11px]">
              <div>
                <span className="text-slate-500 block">Ingredients</span>
                <strong className="text-slate-900 text-xs">{totalIngredientsCount}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Shortfalls</span>
                <strong className={`text-xs ${shortfallCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {shortfallCount}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Issue Store</span>
                <strong className="text-slate-900 text-xs truncate block" title={issueStore || '—'}>
                  {issueStore || '—'}
                </strong>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowExecuteConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  await handleSaveStoreIndent(true);
                  setShowExecuteConfirmModal(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Executing...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    Yes, Confirm &amp; Execute
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </Container>
  );
};

export default MaterialSourcing;
