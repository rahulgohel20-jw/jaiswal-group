import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
    UtensilsCrossed,
    Sparkles,
    Plus,
    Pencil,
    Eye,
    Trash2,
    Calendar as CalendarIcon,
    RefreshCw,
    CheckCircle,
    CheckCircle2,
    XCircle,
    ArrowLeft,
    Loader2,
    X,
    AlertCircle,
    AlertTriangle,
    Send,
    CheckSquare,
    Square,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronUp,
    Info,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import {
    getMenuPlanById,
    getMenuPlanDayById,
    saveShiftRecipes,
    getRecipeCosting,
    calculatePortion,
    updateMenuPlanStatus,
    updateMenuPlanDayStatus,
    updateMenuPlanShiftStatus,
    GetAllStoreByOrg,
} from '@/services/apiServices';
import { notify } from '@/utils/toast';
import AddKitchenItemModal from './AddKitchenItemModal';
import AddStructureCategoryModal from './AddStructureCategoryModal';
import RightDrawerRecipeSnapshot from './RightDrawerRecipeSnapshot';
import {
    buildRawMaterialBrandMap,
    buildShiftSlotSaveEntry,
    extractCalculatedPortionPatch,
    getCaptainRecipeBrandKey,
    getItemTotalRecipeCost,
    getShortUnit,
    getSlotKey,
    mergeShiftSlotsWithItemsAndCustom,
    resolveRawMaterialBrandId,
    resolveRawMaterialUnitIdBySymbol,
    setRawMaterialBrand,
    validateMenuPlanApprovalRecipes,
    validateShiftSlotItemLimits,
} from './menuPlanUtils';

const EMPTY_ARRAY = [];

const buildShiftSnapshot = (recipesMap) => {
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

const PRICING_BASIS_OPTIONS = [
    { value: 'LAST_PURCHASE', label: 'Last Purchase' },
    { value: 'WEIGHTED_AVERAGE', label: 'Weighted Average' },
    { value: 'HIGHEST_PRICE', label: 'Highest Price' },
    { value: 'LOWEST_PRICE', label: 'Lowest Price' },
];

const REQUIRES_DATE_BASIS = ['WEIGHTED_AVERAGE', 'HIGHEST_PRICE', 'LOWEST_PRICE'];

const getStatusBadgeClasses = (status, isSelectedCard = false) => {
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
    if (s === 'SEND_FOR_APPROVAL' || s === 'SUBMITTED') return 'bg-blue-50 text-[#084E92] border-blue-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
};

const getTodayDateString = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const normalizeToIsoDate = (dateStr) => {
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

const formatDateDisplay = (dateStr) => {
    if (!dateStr) return '';
    const str = String(dateStr).trim();
    if (str.includes('/')) return str;
    const parts = str.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return str;
};

const formatForBackend = (dateStr) => {
    if (!dateStr) return '';
    const str = String(dateStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const [year, month, day] = str.split('-');
        return `${day}/${month}/${year}`;
    }
    return str;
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

// unit used for scaledWeight / targetWeight (not the per-person portion unit)
const extractWeightUnitId = (obj) => {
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

const parsePortion = (portionStr, fallbackUnit = 'g') => {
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

const resolveItemImage = (item) => {
    if (Array.isArray(item?.files) && item.files.length > 0) {
        const validFiles = item.files.filter((f) => f && f.path);
        if (validFiles.length > 0) {
            return validFiles[validFiles.length - 1].path;
        }
    }
    return item?.recipeImageUrl || item?.imageUrl || item?.image || '';
};

const MenuItemThumbnail = ({ src, alt = '' }) => {
    const [hasError, setHasError] = useState(false);

    return (
        <div className="w-8 h-8 rounded-lg bg-gray-100 overflow-hidden flex items-center justify-center shrink-0 border border-slate-200/60">
            {src && !hasError && (
                <img
                    src={src}
                    alt={alt}
                    className="w-full h-full object-cover"
                    loading="lazy"
                    onError={() => setHasError(true)}
                />
            )}
        </div>
    );
};

const MenuRecipeCosting = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const currentOrgId = Number(localStorage.getItem('organizationId') || 18);
    const currentUserId = Number(localStorage.getItem('userId') || 1);

    const {
        units: scopeUnits,
        outlets: scopeOutlets,
        subOutlets: scopeSubOutlets,
        effectiveOutletId,
    } = useOrgScope();

    const passedPlanId =
        searchParams.get('id') ||
        location.state?.menuPlanId ||
        location.state?.planId ||
        null;
    const approvalMode = location.state?.approvalMode || null; // 'APPROVED' | 'REJECTED' | null
    const isApprovalFlow = Boolean(approvalMode || location.state?.fromApproval);

    const units = useMemo(() => {
        return scopeOutlets && scopeOutlets.length > 0 ? scopeOutlets : scopeUnits || EMPTY_ARRAY;
    }, [scopeOutlets, scopeUnits]);

    // Base destination outlets passed from previous screen
    const routeDestinationTemplates = useMemo(() => {
        const rawList =
            location.state?.destinationRows ||
            location.state?.selectedDestinations ||
            EMPTY_ARRAY;
        if (!Array.isArray(rawList)) return EMPTY_ARRAY;
        return rawList.map((d, i) => ({
            destKey: `${d.organizationId || d.unitId}-${d.subOutletId || d.subUnitId || 'none'}-${i}`,
            id: 0,
            destinationOutletId: Number(d.organizationId || d.unitId),
            unitName: d.unitName || `Unit #${d.organizationId || d.unitId}`,
            destinationSubOutletId:
                d.subOutletId || d.subUnitId ? Number(d.subOutletId || d.subUnitId) : null,
            subUnitName: d.subUnitName || '',
            plannedPax:
                d.plannedPax !== undefined && d.plannedPax !== null && d.plannedPax !== ''
                    ? String(d.plannedPax)
                    : '',
            plannedQty: '',
            weightUnitId: null,
            selected: true,
            loadingCost: false,
            remarks: d.notes || d.remarks || '',
        }));
    }, [location.state]);

    // Plan Hierarchy State
    const [loadingPlan, setLoadingPlan] = useState(false);
    const [loadingDaySchedule, setLoadingDaySchedule] = useState(false);
    const [planData, setPlanData] = useState(null);

    // Scope IDs
    const [selectedOrgUnitId, setSelectedOrgUnitId] = useState(
        String(location.state?.unitId || effectiveOutletId || currentOrgId)
    );
    const [subUnitId, setSubUnitId] = useState(String(location.state?.subUnitId || ''));
    const [locationSubUnitIds, setLocationSubUnitIds] = useState(null);

    // Day, Week Cycle & Shift selection state
    const [selectedWeek, setSelectedWeek] = useState(1);
    const [selectedDayId, setSelectedDayId] = useState(null);
    const [selectedDayIdsForApproval, setSelectedDayIdsForApproval] = useState([]);
    const [activeDayData, setActiveDayData] = useState(null);
    const [selectedMealTypeId, setSelectedMealTypeId] = useState('');

    // Local recipes mapped by slot detail ID
    const [slotRecipes, setSlotRecipes] = useState({});
    const [savingShift, setSavingShift] = useState(false);

    // Expanded destination collapsible state per item rowKey
    const [expandedItems, setExpandedItems] = useState({});
    const [isDestinationInfoOpen, setIsDestinationInfoOpen] = useState(false);

    // Decision / Submit Confirmation Modal State
    const [decisionModal, setDecisionModal] = useState({
        isOpen: false,
        scope: 'PLAN', // 'PLAN' | 'DAYS' | 'SHIFT'
        action: 'SEND_FOR_APPROVAL', // 'SEND_FOR_APPROVAL' | 'APPROVED' | 'REJECTED'
        title: '',
        subtitle: '',
        remarks: '',
        rejectionReason: '',
        submitting: false,
    });
    const [checkingApprovalRecipes, setCheckingApprovalRecipes] = useState(false);

    // Modal / Drawer state
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isAddCategoryModalOpen, setIsAddCategoryModalOpen] = useState(false);
    const [customSlotsByShift, setCustomSlotsByShift] = useState({});
    const [modalPreselectedSlotId, setModalPreselectedSlotId] = useState(null);
    const [modalInitialItemIds, setModalInitialItemIds] = useState([]);
    const [modalInitialSelectedItems, setModalInitialSelectedItems] = useState([]);
    const [modalMode, setModalMode] = useState('add');
    const [modalExcludeItemIds, setModalExcludeItemIds] = useState([]);
    const [selectedSnapshotItem, setSelectedSnapshotItem] = useState(null);

    // Centered Rate Date Picker Modal State
    const [rateDateModal, setRateDateModal] = useState({
        isOpen: false,
        slotKey: null,
        targetRowKey: null,
        item: null,
        newSource: 'LAST_PURCHASE',
        fromDate: '',
        toDate: '',
    });

    // Unsaved Shift Switch Confirmation Modal State
    const [unsavedSwitchModal, setUnsavedSwitchModal] = useState({
        isOpen: false,
        type: 'SHIFT', // 'SHIFT' | 'DAY'
        targetValue: null,
        targetWeekNum: null,
        saving: false,
    });

    const portionTimersRef = useRef({});
    const destPaxTimersRef = useRef({});
    const lastLoadedShiftKeyRef = useRef('');
    const initialShiftSnapshotRef = useRef(null);
    const slotRecipesRef = useRef({});
    slotRecipesRef.current = slotRecipes;
    const globalRatioBaselineRef = useRef({});

    useEffect(() => {
        return () => {
            Object.values(portionTimersRef.current).forEach((t) => clearTimeout(t));
            Object.values(destPaxTimersRef.current).forEach((t) => clearTimeout(t));
        };
    }, []);

    const resolvedPlanSubUnitId = useMemo(() => {
        const rawPlanSubId = Number(subUnitId || 0);
        if (rawPlanSubId <= 0) return 0;
        const isLocationSubUnit =
            locationSubUnitIds === null
                ? (scopeSubOutlets || []).some((su) => {
                    if (String(su.id) !== String(rawPlanSubId)) return false;
                    const t = String(
                        su?.subOutletType || su?.type || su?.subLocationType || su?.locationType || ''
                    )
                        .trim()
                        .toUpperCase();
                    return t !== 'KITCHEN' && t !== 'STORE';
                })
                : locationSubUnitIds.has(String(rawPlanSubId));
        return isLocationSubUnit ? rawPlanSubId : 0;
    }, [subUnitId, locationSubUnitIds, scopeSubOutlets]);

    const findDefaultDestinationIndex = useCallback(
        (destList = []) => {
            if (!Array.isArray(destList) || destList.length === 0) return -1;
            let idx = destList.findIndex((d) => d.isDefault === true);
            if (idx !== -1) return idx;

            const planOrgId = Number(planData?.organizationId || selectedOrgUnitId || 0);
            const planSubId = resolvedPlanSubUnitId;
            if (planOrgId > 0) {
                idx = destList.findIndex(
                    (d) =>
                        Number(d.destinationOutletId) === planOrgId &&
                        Number(d.destinationSubOutletId || 0) === planSubId
                );
                if (idx !== -1) return idx;
                idx = destList.findIndex((d) => Number(d.destinationOutletId) === planOrgId);
                if (idx !== -1) return idx;
            }
            return 0;
        },
        [planData?.organizationId, selectedOrgUnitId, resolvedPlanSubUnitId]
    );

    const apportionDestinationPax = useCallback(
        (dests, _baseline, newGlobalPaxNum) => {
            if (!Array.isArray(dests) || dests.length === 0) return dests;
            const targetGlobal = Math.max(0, Math.round(Number(newGlobalPaxNum) || 0));
            const activeDests = dests.filter((d) => d.selected !== false);
            if (activeDests.length === 0) return dests;

            const defaultIdx = findDefaultDestinationIndex(dests);
            const defaultDest = defaultIdx >= 0 ? dests[defaultIdx] : null;
            if (!defaultDest || defaultDest.selected === false) {
                return dests;
            }

            const otherPaxSum = activeDests
                .filter((d) => d.destKey !== defaultDest.destKey)
                .reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);

            const nextDefaultPax = Math.max(0, targetGlobal - otherPaxSum);

            return dests.map((d, idx) =>
                idx === defaultIdx
                    ? {
                        ...d,
                        plannedPax: String(nextDefaultPax),
                        isAutoDefaultPax: otherPaxSum === 0,
                    }
                    : d
            );
        },
        [findDefaultDestinationIndex]
    );

    const apportionDestinationQty = useCallback(
        (dests, _baseline, newTotalQtyNum) => {
            if (!Array.isArray(dests) || dests.length === 0) return dests;
            const targetTotalQty = Math.max(0, Number(newTotalQtyNum) || 0);
            const activeDests = dests.filter((d) => d.selected !== false);
            if (activeDests.length === 0) return dests;

            const defaultIdx = findDefaultDestinationIndex(dests);
            const defaultDest = defaultIdx >= 0 ? dests[defaultIdx] : null;
            if (!defaultDest || defaultDest.selected === false) {
                return dests;
            }

            const otherQtySum = activeDests
                .filter((d) => d.destKey !== defaultDest.destKey)
                .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);

            const nextDefaultQty = Math.max(
                0,
                Number((targetTotalQty - otherQtySum).toFixed(3))
            );

            return dests.map((d, idx) =>
                idx === defaultIdx
                    ? { ...d, plannedQty: String(nextDefaultQty) }
                    : d
            );
        },
        [findDefaultDestinationIndex]
    );

    // Build destination list for an item merging saved backend destinations + route destinations
    const buildDestinationsForItem = useCallback(
        (rawDestinations = [], { defaultPax = '', defaultQty = '' } = {}) => {
            const savedList = Array.isArray(rawDestinations) ? rawDestinations : [];
            const planOrgId = Number(planData?.organizationId || selectedOrgUnitId || 0);
            const planSubId = resolvedPlanSubUnitId;

            const createPlanDefaultDestination = () => {
                if (planOrgId <= 0) return null;
                const unitObj = units.find((u) => String(u.id) === String(planOrgId));
                const subObj =
                    planSubId > 0
                        ? (scopeSubOutlets || []).find((su) => String(su.id) === String(planSubId))
                        : null;
                return {
                    destKey: `${planOrgId}-${planSubId || 'none'}-default`,
                    id: 0,
                    destinationOutletId: planOrgId,
                    unitName:
                        planData?.organizationName ||
                        unitObj?.name ||
                        unitObj?.companyNameEnglish ||
                        unitObj?.companyName ||
                        `Unit #${planOrgId}`,
                    destinationSubOutletId: planSubId > 0 ? planSubId : null,
                    subUnitName:
                        planSubId > 0
                            ? planData?.subOutletName ||
                            subObj?.subOutletName ||
                            subObj?.name ||
                            ''
                            : '',
                    plannedPax: '',
                    plannedQty: '',
                    weightUnitId: null,
                    selected: true,
                    loadingCost: false,
                    remarks: '',
                    isDefault: true,
                };
            };

            const ensureDefaultDestination = (destList) => {
                const list = Array.isArray(destList) ? [...destList] : [];
                if (planOrgId <= 0) return list;

                const exactMatchIdx = list.findIndex(
                    (d) =>
                        Number(d.destinationOutletId) === planOrgId &&
                        Number(d.destinationSubOutletId || 0) === planSubId
                );
                if (exactMatchIdx >= 0) {
                    return list.map((d, idx) =>
                        idx === exactMatchIdx ? { ...d, isDefault: true } : d
                    );
                }

                const orgMatchIdx = list.findIndex(
                    (d) => Number(d.destinationOutletId) === planOrgId
                );
                if (planSubId <= 0 && orgMatchIdx >= 0) {
                    return list.map((d, idx) =>
                        idx === orgMatchIdx ? { ...d, isDefault: true } : d
                    );
                }

                const defaultRow = createPlanDefaultDestination();
                return defaultRow ? [defaultRow, ...list] : list;
            };

            const applyDefaultAllocation = (destList) => {
                if (!Array.isArray(destList) || destList.length === 0) return [];
                const targetPaxNum = Number(defaultPax) || 0;
                const hasAnyAllocatedPax = destList.some((d) => Number(d.plannedPax) > 0);
                const hasAnyAllocatedQty = destList.some((d) => Number(d.plannedQty) > 0);
                if (targetPaxNum <= 0) {
                    return destList;
                }

                let defaultIdx = destList.findIndex((d) => d.isDefault === true);
                if (defaultIdx === -1 && planOrgId > 0) {
                    defaultIdx = destList.findIndex(
                        (d) =>
                            Number(d.destinationOutletId) === planOrgId &&
                            Number(d.destinationSubOutletId || 0) === planSubId
                    );
                }
                if (defaultIdx === -1 && planOrgId > 0) {
                    defaultIdx = destList.findIndex((d) => Number(d.destinationOutletId) === planOrgId);
                }
                if (defaultIdx === -1) {
                    defaultIdx = 0;
                }

                const otherPaxSum = destList.reduce(
                    (sum, d, idx) =>
                        idx !== defaultIdx && d.selected !== false
                            ? sum + (Number(d.plannedPax) || 0)
                            : sum,
                    0
                );
                const nextDefaultPaxStr = String(Math.max(0, targetPaxNum - otherPaxSum));
                const targetQtyNum = Number(defaultQty) || 0;
                const shouldBackfillDefaultQty =
                    !hasAnyAllocatedPax && !hasAnyAllocatedQty && targetQtyNum > 0;

                return destList.map((d, idx) =>
                    idx === defaultIdx
                        ? {
                            ...d,
                            plannedPax: nextDefaultPaxStr,
                            ...(shouldBackfillDefaultQty ? { plannedQty: String(defaultQty) } : {}),
                            isAutoDefaultPax: !hasAnyAllocatedPax,
                        }
                        : d
                );
            };

            // If the recipe already has destinations configured/saved, ensure default destination is present
            // without re-injecting deleted non-default destinations
            if (savedList.length > 0) {
                const mappedSaved = savedList.map((sd, idx) => {
                    const outId = Number(sd.destinationOutletId ?? sd.organizationId ?? 0);
                    const subId =
                        sd.destinationSubOutletId ?? sd.subOutletId
                            ? Number(sd.destinationSubOutletId ?? sd.subOutletId)
                            : null;
                    const unitObj = units.find((u) => String(u.id) === String(outId));
                    const subObj = (scopeSubOutlets || []).find((su) => String(su.id) === String(subId));
                    return {
                        destKey: `${outId}-${subId || 'none'}-${idx}`,
                        id: Number(sd.id) || 0,
                        destinationOutletId: outId,
                        unitName:
                            sd.destinationOutletName ||
                            sd.unitName ||
                            unitObj?.name ||
                            unitObj?.companyName ||
                            `Unit #${outId}`,
                        destinationSubOutletId: subId,
                        subUnitName:
                            sd.destinationSubOutletName ||
                            sd.subUnitName ||
                            subObj?.name ||
                            subObj?.subOutletName ||
                            '',
                        plannedPax:
                            sd.plannedPax !== undefined && sd.plannedPax !== null ? String(sd.plannedPax) : '',
                        plannedQty:
                            sd.plannedQty !== undefined && sd.plannedQty !== null ? String(sd.plannedQty) : '',
                        weightUnitId: null,
                        loadingCost: false,
                        remarks: sd.remarks || '',
                        ...(sd.isDefault ? { isDefault: true } : {}),
                    };
                });
                return applyDefaultAllocation(ensureDefaultDestination(mappedSaved));
            }

            // Only if brand new recipe with no destinations, initialize from plan / route templates
            const planLevelDests = Array.isArray(planData?.destinations)
                ? planData.destinations
                : Array.isArray(planData?.destinationOutlets)
                    ? planData.destinationOutlets
                    : [];
            const baseTemplates =
                routeDestinationTemplates.length > 0
                    ? routeDestinationTemplates
                    : planLevelDests.map((d, i) => {
                        const outId = Number(d.destinationOutletId ?? d.organizationId ?? d.unitId ?? 0);
                        const subId =
                            d.destinationSubOutletId ?? d.subOutletId ?? d.subUnitId
                                ? Number(d.destinationSubOutletId ?? d.subOutletId ?? d.subUnitId)
                                : null;
                        const unitObj = units.find((u) => String(u.id) === String(outId));
                        const subObj = (scopeSubOutlets || []).find((su) => String(su.id) === String(subId));
                        return {
                            destKey: `${outId}-${subId || 'none'}-${i}`,
                            id: 0,
                            destinationOutletId: outId,
                            unitName:
                                d.destinationOutletName ||
                                d.unitName ||
                                d.organizationName ||
                                unitObj?.name ||
                                unitObj?.companyName ||
                                `Unit #${outId}`,
                            destinationSubOutletId: subId,
                            subUnitName:
                                d.destinationSubOutletName ||
                                d.subUnitName ||
                                d.subOutletName ||
                                subObj?.name ||
                                subObj?.subOutletName ||
                                '',
                            plannedPax:
                                d.plannedPax !== undefined && d.plannedPax !== null ? String(d.plannedPax) : '',
                            plannedQty: '',
                            weightUnitId: null,
                            loadingCost: false,
                            remarks: d.notes || d.remarks || '',
                            ...(d.isDefault ? { isDefault: true } : {}),
                        };
                    });

            return applyDefaultAllocation(
                ensureDefaultDestination(baseTemplates.map((tpl) => ({ ...tpl })))
            );
        },
        [
            planData?.destinations,
            planData?.destinationOutlets,
            planData?.organizationId,
            planData?.organizationName,
            planData?.subOutletId,
            planData?.subOutletName,
            selectedOrgUnitId,
            resolvedPlanSubUnitId,
            routeDestinationTemplates,
            units,
            scopeSubOutlets,
        ]
    );

    const applyDayData = (dayData) => {
        if (!dayData) return;
        setActiveDayData(dayData);
        if (Array.isArray(dayData.shifts) && dayData.shifts.length > 0) {
            setSelectedMealTypeId((prev) => {
                const exists = dayData.shifts.some((s) => String(s.mealTypeId) === String(prev));
                return exists ? prev : String(dayData.shifts[0].mealTypeId);
            });
        } else {
            setSelectedMealTypeId('');
        }
    };

    // 1. Fetch Plan Details
    const fetchPlanDetails = async (id, preserveSelectedDayId = null) => {
        if (!id) return;
        setLoadingPlan(true);
        try {
            const res = await getMenuPlanById(id);
            const data = res?.data?.data ?? res?.data;

            if (data) {
                setPlanData(data);
                const orgIdVal = String(data.organizationId || '');
                setSelectedOrgUnitId(orgIdVal);

                let resolvedLocIds = null;
                if (data.organizationId && data.subOutletId) {
                    try {
                        const locRes = await GetAllStoreByOrg({
                            orgId: Number(data.organizationId),
                            type: 'LOCATION',
                        });
                        const rawLoc = locRes?.data?.data ?? locRes?.data ?? [];
                        const locList = Array.isArray(rawLoc)
                            ? rawLoc
                            : rawLoc?.content || rawLoc?.items || rawLoc?.subOutlets || [];
                        resolvedLocIds = new Set(
                            locList
                                .filter((su) => {
                                    const t = String(
                                        su?.subOutletType ||
                                        su?.type ||
                                        su?.subLocationType ||
                                        su?.locationType ||
                                        ''
                                    )
                                        .trim()
                                        .toUpperCase();
                                    return t !== 'KITCHEN' && t !== 'STORE';
                                })
                                .map((su) => String(su.subOutletId ?? su.id))
                        );
                        setLocationSubUnitIds(resolvedLocIds);
                    } catch {
                        // Fallback to route/scope subUnit resolution
                    }
                }

                // Only map LOCATION sub-units into subUnitId; exclude unit-level KITCHEN subOutletIds from Sub-Unit/Destination
                const isLocationSubUnit =
                    data.subOutletId &&
                    (Number(data.subLocationId || 0) > 0 ||
                        (resolvedLocIds
                            ? resolvedLocIds.has(String(data.subOutletId))
                            : Boolean(location.state?.subUnitId)));
                setSubUnitId(isLocationSubUnit ? String(data.subOutletId) : '');

                if (Array.isArray(data.days) && data.days.length > 0) {
                    const targetDay =
                        data.days.find((d) => Number(d.id) === Number(preserveSelectedDayId)) || data.days[0];
                    setSelectedDayId(targetDay.id);
                    if (Array.isArray(targetDay.shifts) && targetDay.shifts.length > 0) {
                        applyDayData(targetDay);
                    } else {
                        await loadDayData(targetDay.id);
                    }
                }
            }
        } catch (err) {
            console.error('Failed to load menu plan:', err);
        } finally {
            setLoadingPlan(false);
        }
    };

    // 2. Fetch specific day (used after save or when day shifts are not preloaded)
    const loadDayData = async (dayId) => {
        if (!dayId) return;
        setLoadingDaySchedule(true);
        try {
            const res = await getMenuPlanDayById(dayId);
            const dayData = res?.data?.data ?? res?.data;

            if (dayData) {
                applyDayData(dayData);
                setPlanData((prev) => {
                    if (!prev || !Array.isArray(prev.days)) return prev;
                    return {
                        ...prev,
                        days: prev.days.map((d) =>
                            Number(d.id) === Number(dayData.id) ? dayData : d
                        ),
                    };
                });
            }
        } catch (err) {
            console.error('Failed to load day schedule:', err);
        } finally {
            setLoadingDaySchedule(false);
        }
    };

    useEffect(() => {
        fetchPlanDetails(passedPlanId);
    }, [passedPlanId]);

    const applySelectDay = (dayId) => {
        const existingDay = (planData?.days || []).find(
            (d) => Number(d.id) === Number(dayId)
        );
        setSelectedDayId(dayId);
        lastLoadedShiftKeyRef.current = '';
        if (existingDay && Array.isArray(existingDay.shifts) && existingDay.shifts.length > 0) {
            applyDayData(existingDay);
        } else {
            loadDayData(dayId);
        }
    };

    const handleSelectDay = (dayId, targetWeekNum = null) => {
        if (Number(dayId) === Number(selectedDayId) && targetWeekNum === null) return;
        if (hasUnsavedShiftChanges) {
            setUnsavedSwitchModal({
                isOpen: true,
                type: 'DAY',
                targetValue: dayId,
                targetWeekNum,
                saving: false,
            });
            return;
        }
        if (targetWeekNum !== null) {
            setSelectedWeek(targetWeekNum);
        }
        applySelectDay(dayId);
    };

    const handleSelectWeek = (weekNum) => {
        const clampedWeek = Math.max(1, Math.min(totalWeeksCount, Number(weekNum) || 1));
        const newWeekFirstDay = allDaysList[(clampedWeek - 1) * 7];
        if (newWeekFirstDay) {
            handleSelectDay(newWeekFirstDay.id, clampedWeek);
        } else {
            setSelectedWeek(clampedWeek);
        }
    };

    const handleSelectShift = (newMealTypeId) => {
        if (String(newMealTypeId) === String(selectedMealTypeId)) return;
        if (hasUnsavedShiftChanges) {
            setUnsavedSwitchModal({
                isOpen: true,
                type: 'SHIFT',
                targetValue: newMealTypeId,
                targetWeekNum: null,
                saving: false,
            });
            return;
        }
        setSelectedMealTypeId(newMealTypeId);
    };

    // Multi-select checkbox toggle for SUBMITTED days in Approval Flow
    const toggleDayCheckbox = (e, dayId) => {
        e.stopPropagation();
        const numericId = Number(dayId);
        setSelectedDayIdsForApproval((prev) =>
            prev.includes(numericId) ? prev.filter((id) => id !== numericId) : [...prev, numericId]
        );
    };

    const filteredSubUnits = useMemo(() => {
        if (!selectedOrgUnitId) return EMPTY_ARRAY;
        return (scopeSubOutlets || []).filter((su) => {
            if (String(su.organizationId ?? su.orgId ?? su.outletId) !== String(selectedOrgUnitId)) {
                return false;
            }
            const t = String(
                su?.subOutletType || su?.type || su?.subLocationType || su?.locationType || ''
            )
                .trim()
                .toUpperCase();
            return t !== 'KITCHEN' && t !== 'STORE';
        });
    }, [scopeSubOutlets, selectedOrgUnitId]);

    const currentUnitName = useMemo(() => {
        return (
            planData?.organizationName ||
            units.find((u) => String(u.id) === String(selectedOrgUnitId))?.name ||
            units.find((u) => String(u.id) === String(selectedOrgUnitId))?.companyName ||
            ''
        );
    }, [planData, units, selectedOrgUnitId]);

    const currentSubUnitName = useMemo(() => {
        if (!resolvedPlanSubUnitId) return '';
        return (
            filteredSubUnits.find((su) => String(su.id) === String(resolvedPlanSubUnitId))?.name ||
            filteredSubUnits.find((su) => String(su.id) === String(resolvedPlanSubUnitId))?.subOutletName ||
            planData?.subOutletName ||
            ''
        );
    }, [planData, filteredSubUnits, resolvedPlanSubUnitId]);

    const allDaysList = useMemo(() => {
        return Array.isArray(planData?.days) ? planData.days : EMPTY_ARRAY;
    }, [planData]);

    const totalDaysCount = useMemo(() => {
        if (planData?.totalDays) return Number(planData.totalDays);
        if (allDaysList.length > 0) return allDaysList.length;
        if (planData?.fromDate && planData?.toDate) {
            const diff = new Date(planData.toDate).getTime() - new Date(planData.fromDate).getTime();
            return Math.ceil(diff / (1000 * 3600 * 24)) + 1;
        }
        return 0;
    }, [planData, allDaysList]);

    const isMultiWeek = totalDaysCount > 7;

    const totalWeeksCount = useMemo(() => {
        return Math.max(1, Math.ceil(totalDaysCount / 7));
    }, [totalDaysCount]);

    const visibleDays = useMemo(() => {
        if (!isMultiWeek) return allDaysList;
        const startIndex = (selectedWeek - 1) * 7;
        return allDaysList.slice(startIndex, startIndex + 7);
    }, [allDaysList, isMultiWeek, selectedWeek]);

    // Only days with SEND_FOR_APPROVAL (or legacy SUBMITTED) status can be multi-selected for batch approval/rejection
    const submittedDayIds = useMemo(() => {
        return allDaysList
            .filter((d) => ['SEND_FOR_APPROVAL', 'SUBMITTED'].includes((d.status || '').toUpperCase()))
            .map((d) => Number(d.id));
    }, [allDaysList]);

    const handleToggleSelectAllDays = () => {
        if (
            submittedDayIds.length > 0 &&
            selectedDayIdsForApproval.length === submittedDayIds.length
        ) {
            setSelectedDayIdsForApproval([]);
        } else {
            setSelectedDayIdsForApproval(submittedDayIds);
        }
    };

    // Merge day-level & shift-level statuses from planData.days so shift/day statuses stay in sync
    const activeDay = useMemo(() => {
        const planDay =
            allDaysList.find((d) => Number(d.id) === Number(selectedDayId)) || allDaysList[0] || null;
        if (!activeDayData) return planDay;
        if (!planDay) return activeDayData;

        const mergedShifts = (
            Array.isArray(activeDayData.shifts) ? activeDayData.shifts : planDay.shifts || []
        ).map((s) => {
            const planShift = (planDay.shifts || []).find(
                (ps) => Number(ps.mealTypeId) === Number(s.mealTypeId)
            );
            return {
                ...planShift,
                ...s,
                id: s.id ?? planShift?.id ?? null,
                status: s.status || planShift?.status || planDay.status || 'DRAFT',
            };
        });

        return {
            ...planDay,
            ...activeDayData,
            status: activeDayData.status || planDay.status || 'DRAFT',
            shifts: mergedShifts,
        };
    }, [activeDayData, allDaysList, selectedDayId]);

    const activeDayShifts = useMemo(() => {
        return Array.isArray(activeDay?.shifts) ? activeDay.shifts : EMPTY_ARRAY;
    }, [activeDay]);

    const activeShift = useMemo(() => {
        return (
            activeDayShifts.find((s) => String(s.mealTypeId) === String(selectedMealTypeId)) ||
            activeDayShifts[0] ||
            null
        );
    }, [activeDayShifts, selectedMealTypeId]);

    const activeShiftSlots = useMemo(() => {
        const shiftKey =
            activeDay?.id && activeShift?.mealTypeId
                ? `${activeDay.id}-${activeShift.mealTypeId}`
                : '';
        return mergeShiftSlotsWithItemsAndCustom({
            baseSlots: Array.isArray(activeShift?.slots) ? activeShift.slots : EMPTY_ARRAY,
            dayItems: Array.isArray(activeDay?.items) ? activeDay.items : EMPTY_ARRAY,
            mealTypeId: activeShift?.mealTypeId,
            customSlots: shiftKey ? customSlotsByShift[shiftKey] || EMPTY_ARRAY : EMPTY_ARRAY,
        });
    }, [activeShift?.slots, activeShift?.mealTypeId, activeDay?.id, activeDay?.items, customSlotsByShift]);

    // Load recipes for active shift
    useEffect(() => {
        if (!activeShift) {
            setSlotRecipes({});
            initialShiftSnapshotRef.current = null;
            lastLoadedShiftKeyRef.current = '';
            return;
        }

        const currentShiftMealTypeId = Number(activeShift.mealTypeId);
        const shiftKey = `${activeDay?.id || 0}-${currentShiftMealTypeId}`;
        if (lastLoadedShiftKeyRef.current === shiftKey) {
            return;
        }
        lastLoadedShiftKeyRef.current = shiftKey;

        const dayItems = Array.isArray(activeDay?.items) ? activeDay.items : [];

        const currentShiftDayItems = dayItems.filter(
            (item) => Number(item.mealTypeId) === currentShiftMealTypeId
        );

        const initialMap = {};

        activeShiftSlots.forEach((slot) => {
            const detailId = getSlotKey(slot);

            const matchingFromDayItems = currentShiftDayItems.filter((it) => {
                if (slot.mealStructureDetailId && Number(slot.mealStructureDetailId) > 0) {
                    return Number(it.mealStructureDetailId) === Number(slot.mealStructureDetailId);
                }
                if (slot.daySlotId && Number(slot.daySlotId) > 0) {
                    return Number(it.daySlotId) === Number(slot.daySlotId);
                }
                if (slot.kitchenMenuCategoryId) {
                    return (
                        !(Number(it.mealStructureDetailId) > 0) &&
                        Number(it.kitchenMenuCategoryId || it.recipeCategoryId) ===
                        Number(slot.kitchenMenuCategoryId)
                    );
                }
                return false;
            });
            const matchingFromSlotRecipes = Array.isArray(slot.recipes) ? slot.recipes : [];

            const rawList =
                matchingFromDayItems.length > 0 ? matchingFromDayItems : matchingFromSlotRecipes;

            const seen = new Set();
            const uniqueList = rawList.filter((r) => {
                const kId = Number(r.kitchenMenuItemId || r.id);
                if (seen.has(kId)) return false;
                seen.add(kId);
                return true;
            });

            initialMap[detailId] = uniqueList.map((r, idx) => {
                const displayName =
                    r.recipeName ||
                    r.itemName ||
                    r.kitchenMenuItemName ||
                    `Item #${r.kitchenMenuItemId || r.id}`;
                const displayCategory =
                    r.recipeCategoryName || slot.kitchenMenuCategoryName || r.categoryName || 'General';

                const rawUnit =
                    r.perPersonConsumptionUnitSymbol ||
                    r.portionUnitSymbol ||
                    r.portionUnitName ||
                    r.uomSymbol ||
                    r.baseRecipeUnitSymbol ||
                    r.unitName ||
                    'g';
                const rawPortion =
                    r.perPersonConsumptionQuantity || r.portionSize
                        ? `${r.perPersonConsumptionQuantity || r.portionSize} ${rawUnit}`
                        : r.portion;
                const { quantity, unit } = parsePortion(rawPortion, rawUnit);

                const isRealDbRecord =
                    r.menuPlanDayId && r.id && Number(r.id) !== Number(r.kitchenMenuItemId);
                const resolvedUnitId = extractPortionUnitId(r);
                const shortUnit = getShortUnit(unit);
                const resolvedImg = resolveItemImage(r);
                const resolvedWeightUnitId =
                    extractWeightUnitId(r) ||
                    (r.unitName && r.unitId && Number(r.unitId) > 0 ? Number(r.unitId) : null);
                const resolvedWeightUnitSym = getShortUnit(
                    r.scaledWeightUnitSymbol ||
                    r.displayScaledWeightUnitSymbol ||
                    r.uomSymbol ||
                    r.unitSymbol ||
                    r.unitName ||
                    ''
                );

                const normalizedFromDate = normalizeToIsoDate(r.fromDate || r.rateFromDate || '');
                const normalizedToDate = normalizeToIsoDate(r.toDate || r.rateToDate || '');

                const resolvedActualPax = String(r.actualPax ?? r.plannedPax ?? activeShift.plannedPax ?? '');
                const resolvedPlannedQtyStr =
                    r.plannedQty !== undefined && r.plannedQty !== null ? String(r.plannedQty) : '';
                const builtDestinations = buildDestinationsForItem(r.destinations, {
                    defaultPax: resolvedActualPax,
                    defaultQty: resolvedPlannedQtyStr,
                });
                const initialDestQtySum = Number(
                    builtDestinations
                        .filter((d) => d.selected !== false)
                        .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0)
                        .toFixed(3)
                );
                const resolvedQtyNum =
                    r.plannedQty !== undefined && r.plannedQty !== null ? Number(r.plannedQty) || 0 : 0;
                const effectivePlannedQtyNum =
                    resolvedQtyNum > 0 ? resolvedQtyNum : initialDestQtySum > 0 ? initialDestQtySum : 0;
                const effectivePlannedQtyStr =
                    resolvedQtyNum > 0
                        ? resolvedPlannedQtyStr
                        : initialDestQtySum > 0
                            ? String(initialDestQtySum)
                            : resolvedPlannedQtyStr;

                return {
                    ...r,
                    dayItemId: isRealDbRecord ? Number(r.id) : 0,
                    id: isRealDbRecord ? Number(r.id) : 0,
                    kitchenMenuItemId: Number(r.kitchenMenuItemId || r.id),
                    itemName: displayName,
                    categoryName: displayCategory,
                    imageUrl: resolvedImg,
                    files: r.files || [],
                    rowKey: `${r.kitchenMenuItemId || r.id}-${detailId}-${idx}`,
                    rateSource: r.rateSource || 'LAST_PURCHASE',
                    costPerPortion:
                        r.costPerPortion !== undefined && r.costPerPortion !== null ? r.costPerPortion : 0,
                    totalPlannedQty: effectivePlannedQtyStr,
                    actualPax: resolvedActualPax,
                    plannedQty: effectivePlannedQtyNum,
                    portionQuantity: quantity,
                    perPersonConsumptionUnitSymbol: shortUnit,
                    portionUnitSymbol: shortUnit,
                    portionUnitName: shortUnit,
                    perPersonConsumptionUnitId: resolvedUnitId,
                    perPersonPortionUnitId: resolvedUnitId,
                    portionUnitId: resolvedUnitId,
                    ...(resolvedWeightUnitId ? { scaledWeightUnitId: resolvedWeightUnitId } : {}),
                    ...(resolvedWeightUnitSym ? { uomSymbol: resolvedWeightUnitSym } : {}),
                    portion: quantity ? `${quantity} ${shortUnit}`.trim() : shortUnit ? `1 ${shortUnit}` : '',
                    rateFromDate: normalizedFromDate,
                    rateToDate: normalizedToDate,
                    fromDate: normalizedFromDate,
                    toDate: normalizedToDate,
                    destinations: builtDestinations,
                    rawMaterials: r.rawMaterials || [],
                    captainRecipes: r.captainRecipes || r.captainReceipes || [],
                    rawMaterialBrands: buildRawMaterialBrandMap(r),
                };
            });
        });

        setSlotRecipes(initialMap);
        initialShiftSnapshotRef.current = buildShiftSnapshot(initialMap);
    }, [activeDay, activeShift, activeShiftSlots, buildDestinationsForItem]);

    const hasUnsavedShiftChanges = useMemo(() => {
        if (!activeShift || !initialShiftSnapshotRef.current) return false;
        return buildShiftSnapshot(slotRecipes) !== initialShiftSnapshotRef.current;
    }, [activeShift, slotRecipes]);

    const allActiveItems = useMemo(() => {
        return Object.values(slotRecipes).flat();
    }, [slotRecipes]);

    const totalMealCost = useMemo(() => {
        return allActiveItems.reduce((acc, i) => acc + (Number(i.costPerPortion) || 0), 0);
    }, [allActiveItems]);

    const totalRecipesCost = useMemo(() => {
        return allActiveItems.reduce(
            (acc, i) => acc + getItemTotalRecipeCost(i, activeShift?.plannedPax || 0),
            0
        );
    }, [allActiveItems, activeShift?.plannedPax]);

    // Synchronize snapshot item with the latest slotRecipes state
    const activeSnapshotItem = useMemo(() => {
        if (!selectedSnapshotItem) return null;
        return allActiveItems.find((it) => it.rowKey === selectedSnapshotItem.rowKey) || selectedSnapshotItem;
    }, [selectedSnapshotItem, allActiveItems]);

    const handleCostingCalculatedFromSidebar = useCallback((item, costingData) => {
        if (!item || !costingData) return;
        setSlotRecipes((prev) => {
            let changed = false;
            const updated = {};
            for (const [sKey, list] of Object.entries(prev)) {
                updated[sKey] = list.map((it) => {
                    if (it.rowKey === item.rowKey || it.kitchenMenuItemId === item.kitchenMenuItemId) {
                        if (it.recipeCostingData === costingData) return it;
                        changed = true;
                        const nextTotalPlannedQty =
                            costingData.scaledWeight != null ? String(costingData.scaledWeight) : it.totalPlannedQty;
                        const nextPlannedQty =
                            costingData.scaledWeight != null ? Number(costingData.scaledWeight) || 0 : it.plannedQty;
                        const itemTotalPaxNum = Number(it.actualPax) || Number(it.plannedPax) || 0;
                        const dests = Array.isArray(it.destinations) ? it.destinations : [];
                        const defIdx = findDefaultDestinationIndex(dests);
                        const defDest = defIdx >= 0 ? dests[defIdx] : null;
                        const otherQtySum = defDest
                            ? dests
                                .filter((dd) => dd.destKey !== defDest.destKey && dd.selected !== false)
                                .reduce((sum, dd) => sum + (Number(dd.plannedQty) || 0), 0)
                            : 0;
                        const updatedDestinations = Array.isArray(it.destinations)
                            ? it.destinations.map((d) => {
                                const isDefaultDest = defDest && d.destKey === defDest.destKey;
                                const shouldSyncQty =
                                    costingData.scaledWeight != null &&
                                    isDefaultDest &&
                                    (d.isAutoDefaultPax ||
                                        (it.destinations.filter((dd) => Number(dd.plannedPax) > 0).length === 1 &&
                                            Number(d.plannedPax) > 0 &&
                                            Number(d.plannedPax) === itemTotalPaxNum &&
                                            !(Number(d.plannedQty) > 0)));
                                if (!shouldSyncQty) return d;
                                const nextDefQty = Math.max(
                                    0,
                                    Number(((Number(costingData.scaledWeight) || 0) - otherQtySum).toFixed(3))
                                );
                                return {
                                    ...d,
                                    plannedQty: String(nextDefQty),
                                };
                            })
                            : it.destinations;
                        return {
                            ...it,
                            recipeCostingData: costingData,
                            captainRecipes: costingData.captainRecipes || costingData.captainReceipes || it.captainRecipes || [],
                            costPerPortion: costingData.costPerPerson != null ? costingData.costPerPerson : it.costPerPortion,
                            totalPlannedQty: nextTotalPlannedQty,
                            plannedQty: nextPlannedQty,
                            destinations: updatedDestinations,
                        };
                    }
                    return it;
                });
            }
            return changed ? updated : prev;
        });
    }, []);

    // Brand per raw-material row, kept on the planned recipe row (recipe vs captain recipe lists are separate)
    const handleUpdateRawMaterialBrand = useCallback((targetKey, selection) => {
        setSlotRecipes((prev) => {
            let changed = false;
            const updated = {};
            for (const [sKey, list] of Object.entries(prev)) {
                updated[sKey] = list.map((it) => {
                    if (
                        it.rowKey === targetKey ||
                        String(it.id) === String(targetKey) ||
                        String(it.kitchenMenuItemId) === String(targetKey)
                    ) {
                        const nextBrands = setRawMaterialBrand(it.rawMaterialBrands, selection);
                        if (nextBrands === it.rawMaterialBrands) return it;
                        changed = true;
                        return { ...it, rawMaterialBrands: nextBrands };
                    }
                    return it;
                });
            }
            return changed ? updated : prev;
        });
    }, []);

    const handleUpdateRecipeRawMaterials = useCallback((targetKey, updatedMaterials, meta = {}) => {
        setSlotRecipes((prev) => {
            let changed = false;
            const updated = {};
            for (const [sKey, list] of Object.entries(prev)) {
                updated[sKey] = list.map((it) => {
                    if (
                        it.rowKey === targetKey ||
                        String(it.id) === String(targetKey) ||
                        String(it.kitchenMenuItemId) === String(targetKey)
                    ) {
                        changed = true;
                        const nextCostPerPortion =
                            meta.costPerPortion !== undefined && meta.costPerPortion !== null
                                ? meta.costPerPortion
                                : it.costPerPortion;
                        const nextRemovedIds =
                            Array.isArray(meta.removedRawMaterialIds)
                                ? meta.removedRawMaterialIds
                                : it.removedRawMaterialIds || [];
                        return {
                            ...it,
                            rawMaterials: updatedMaterials,
                            hasModifiedRawMaterials: true,
                            removedRawMaterialIds: nextRemovedIds,
                            costPerPortion: nextCostPerPortion,
                            ...(it.recipeCostingData
                                ? {
                                    recipeCostingData: {
                                        ...it.recipeCostingData,
                                        ingredients: updatedMaterials.filter(
                                            (m) => m.materialSource !== 'ADDITIONAL_RM'
                                        ),
                                        addOnIngredients: updatedMaterials.filter(
                                            (m) => m.materialSource === 'ADDITIONAL_RM'
                                        ),
                                        ...(meta.directCost !== undefined
                                            ? { totalIngredientCost: meta.directCost }
                                            : {}),
                                        ...(meta.costPerPortion !== undefined
                                            ? { costPerPerson: meta.costPerPortion }
                                            : {}),
                                    },
                                }
                                : {}),
                        };
                    }
                    return it;
                });
            }
            return changed ? updated : prev;
        });
    }, []);

    // Fetch recipe costing per destination outlet / subOutlet / targetPax
    const fetchDestinationRecipeCost = useCallback(async (slotKey, targetRowKey, item, dest) => {
        const targetPaxNum = Number(dest.plannedPax) || 0;
        if (!dest.destinationOutletId || targetPaxNum <= 0) return;

        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) => {
                if (it.rowKey !== targetRowKey) return it;
                return {
                    ...it,
                    destinations: (it.destinations || []).map((d) =>
                        d.destKey === dest.destKey ? { ...d, loadingCost: true } : d
                    ),
                };
            }),
        }));

        try {
            const queryParams = {
                isLpgRequired: false,
                isOtherCostRequired: false,
                isPerPersonConsumptionBasedCalculate: true,
                materialCenterOrgId: Number(dest.destinationOutletId),
                organizationId: Number(dest.destinationOutletId),
                targetPax: targetPaxNum,
                ...(item.recipeHeaderId ? { recipeHeaderId: Number(item.recipeHeaderId) } : {}),
                ...(dest.destinationSubOutletId && Number(dest.destinationSubOutletId) > 0
                    ? { subOutletId: Number(dest.destinationSubOutletId) }
                    : {}),
            };

            const res = await getRecipeCosting(item.kitchenMenuItemId, queryParams);
            const cData = res?.data?.data ?? res?.data;

            if (cData) {
                const fetchedPortionSize =
                    cData.portionSize !== undefined && cData.portionSize !== null
                        ? String(cData.portionSize)
                        : cData.perPersonConsumptionQuantity !== undefined &&
                            cData.perPersonConsumptionQuantity !== null
                            ? String(cData.perPersonConsumptionQuantity)
                            : '';
                const fetchedUnitSymbol = getShortUnit(
                    cData.perPersonConsumptionUnitSymbol ||
                    cData.uomSymbol ||
                    cData.baseRecipeUnitSymbol ||
                    item.portionUnitSymbol ||
                    'g'
                );
                const fetchedUnitId =
                    extractPortionUnitId(cData) || extractPortionUnitId(item) || null;
                const fetchedScaledWeight =
                    cData.scaledWeight !== undefined && cData.scaledWeight !== null
                        ? String(cData.scaledWeight)
                        : '';

                setSlotRecipes((prev) => ({
                    ...prev,
                    [slotKey]: (prev[slotKey] || []).map((it) => {
                        if (it.rowKey !== targetRowKey) return it;
                        return {
                            ...it,
                            destinations: (it.destinations || []).map((d) => {
                                if (d.destKey !== dest.destKey) return d;
                                return {
                                    ...d,
                                    loadingCost: false,
                                    portionSize: fetchedPortionSize || d.portionSize,
                                    portionUnitId: fetchedUnitId,
                                    portionUnitSymbol: fetchedUnitSymbol,
                                    plannedQty:
                                        d.plannedQty !== '' && d.plannedQty !== undefined
                                            ? d.plannedQty
                                            : fetchedScaledWeight,
                                };
                            }),
                        };
                    }),
                }));
            } else {
                setSlotRecipes((prev) => ({
                    ...prev,
                    [slotKey]: (prev[slotKey] || []).map((it) => {
                        if (it.rowKey !== targetRowKey) return it;
                        return {
                            ...it,
                            destinations: (it.destinations || []).map((d) =>
                                d.destKey === dest.destKey ? { ...d, loadingCost: false } : d
                            ),
                        };
                    }),
                }));
            }
        } catch (err) {
            console.error('Failed to fetch destination recipe costing:', err);
            setSlotRecipes((prev) => ({
                ...prev,
                [slotKey]: (prev[slotKey] || []).map((it) => {
                    if (it.rowKey !== targetRowKey) return it;
                    return {
                        ...it,
                        destinations: (it.destinations || []).map((d) =>
                            d.destKey === dest.destKey ? { ...d, loadingCost: false } : d
                        ),
                    };
                }),
            }));
        }
    }, []);


    const fetchDestinationPortion = useCallback(
        async (slotKey, targetRowKey, item, dest, source) => {
            const liveItem =
                (slotRecipesRef.current?.[slotKey] || []).find((it) => it.rowKey === targetRowKey) ||
                item;
            const liveDest =
                (liveItem?.destinations || []).find((d) => d.destKey === dest.destKey) || dest;

            const paxNum = Number(liveDest.plannedPax) || 0;
            const qtyNum = Number(liveDest.plannedQty) || 0;
            if (!liveDest.destinationOutletId) return;
            if (source === 'plannedQty' ? qtyNum <= 0 : paxNum <= 0) return;

            const weightUnitSymbol = extractWeightUnitSymbol(liveItem);
            const portionQty = Number(liveItem.portionQuantity) || Number(liveItem.portionSize) || 0;
            const portionUnitSymbol = getShortUnit(
                liveItem.perPersonConsumptionUnitSymbol ||
                liveItem.portionUnitSymbol ||
                liveItem.portionUnitName ||
                'g'
            );
            const [portionUnitId, weightUnitId] = await Promise.all([
                extractPortionUnitId(liveItem) ||
                (portionQty > 0 ? resolveRawMaterialUnitIdBySymbol(portionUnitSymbol) : null),
                extractWeightUnitId(liveItem) ||
                (source === 'plannedQty' ? resolveRawMaterialUnitIdBySymbol(weightUnitSymbol) : null),
            ]);

            const payload = {
                kitchenMenuItemId: Number(liveItem.kitchenMenuItemId),
                organizationId: Number(liveDest.destinationOutletId),
                ...(liveDest.destinationSubOutletId && Number(liveDest.destinationSubOutletId) > 0
                    ? { subOutletId: Number(liveDest.destinationSubOutletId) }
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
                        totalWeight: qtyNum,
                        ...(weightUnitId
                            ? { totalWeightUnitId: weightUnitId, targetWeightUnitId: weightUnitId }
                            : {}),
                        totalWeightUnitSymbol: weightUnitSymbol,
                        targetWeightUnitSymbol: weightUnitSymbol,
                    }
                    : { pax: paxNum }),
            };

            const patchDest = (patchOrFn) =>
                setSlotRecipes((prev) => ({
                    ...prev,
                    [slotKey]: (prev[slotKey] || []).map((it) => {
                        if (it.rowKey !== targetRowKey) return it;
                        const result = typeof patchOrFn === 'function' ? patchOrFn(it) : patchOrFn;
                        const destPatch = result?._destPatch ?? result;
                        const itemPatch = result?._itemPatch ?? {};
                        return {
                            ...it,
                            ...itemPatch,
                            destinations: (it.destinations || []).map((d) =>
                                d.destKey === liveDest.destKey ? { ...d, ...destPatch } : d
                            ),
                        };
                    }),
                }));

            patchDest({ loadingCost: true });
            try {
                const res = await calculatePortion(payload);
                const r = res?.data?.data ?? res?.data;
                if (!r) return patchDest({ loadingCost: false });

                const respQty = r.totalWeight?.quantity;

                patchDest((currentIt) => {
                    const destPatch = { loadingCost: false };
                    const itemPatch = {};
                    const isDestActive = (d) => d.selected !== false;

                    // Qty: only overwrite when the user did NOT type it; never change PAX when QTY changes
                    if (source !== 'plannedQty' && respQty != null) {
                        const itemTotalQty =
                            Number(currentIt.totalPlannedQty) || Number(currentIt.plannedQty) || 0;
                        const otherQtySum = (currentIt.destinations || [])
                            .filter((d) => d.destKey !== liveDest.destKey && isDestActive(d))
                            .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);
                        const maxAllowedQty =
                            itemTotalQty > 0
                                ? Math.max(0, Number((itemTotalQty - otherQtySum).toFixed(3)))
                                : null;
                        const rawFinalQty =
                            maxAllowedQty != null && Number(respQty) > maxAllowedQty
                                ? maxAllowedQty
                                : Number(respQty);
                        const finalQtyNum = Number(rawFinalQty.toFixed(3));
                        destPatch.plannedQty = String(finalQtyNum);

                        // Sync header PLANNED QTY when it was 0/unset and destination allocation now has qty
                        if (itemTotalQty <= 0) {
                            const nextAllocatedTotal = Number((otherQtySum + finalQtyNum).toFixed(3));
                            if (nextAllocatedTotal > 0) {
                                itemPatch.totalPlannedQty = String(nextAllocatedTotal);
                                itemPatch.plannedQty = nextAllocatedTotal;
                            }
                        }
                    }

                    return { _destPatch: destPatch, _itemPatch: itemPatch };
                });
            } catch (err) {
                console.error('Failed to calculate portion:', err);
                patchDest({ loadingCost: false });
            }
        },
        []
    );

    // Toggle collapse section when clicking menu item and trigger getRecipeCosting for destinations
    const handleToggleItemExpand = (slotKey, item) => {
        const isCurrentlyOpen = Boolean(expandedItems[item.rowKey]);
        const nextOpen = !isCurrentlyOpen;

        setExpandedItems((prev) => ({
            ...prev,
            [item.rowKey]: nextOpen,
        }));

        if (nextOpen && Array.isArray(item.destinations) && item.destinations.length > 0) {
            item.destinations.forEach((dest) => {
                if (Number(dest.plannedPax) > 0 && !(Number(dest.plannedQty) > 0)) {
                    fetchDestinationPortion(slotKey, item.rowKey, item, dest, 'plannedPax');
                }
            });
        }
    };

    // Destination Row Handlers
    const handleToggleAllItemDestinations = (slotKey, targetRowKey, checked) => {
        delete globalRatioBaselineRef.current[targetRowKey];
        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) => {
                if (it.rowKey !== targetRowKey) return it;
                return {
                    ...it,
                    destinations: (it.destinations || []).map((d) => ({
                        ...d,
                        selected: checked,
                    })),
                };
            }),
        }));
    };

    const handleToggleSingleItemDestination = (slotKey, targetRowKey, destKey, checked) => {
        delete globalRatioBaselineRef.current[targetRowKey];
        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) => {
                if (it.rowKey !== targetRowKey) return it;
                return {
                    ...it,
                    destinations: (it.destinations || []).map((d) =>
                        d.destKey === destKey ? { ...d, selected: checked } : d
                    ),
                };
            }),
        }));
    };

    const handleRemoveDestination = (slotKey, targetRowKey, destKey) => {
        const currentSlotItem = (slotRecipesRef.current?.[slotKey] || []).find(
            (it) => it.rowKey === targetRowKey
        );
        const currentDests = currentSlotItem?.destinations || [];
        const defaultIdx = findDefaultDestinationIndex(currentDests);
        const isDefaultDest = defaultIdx >= 0 && currentDests[defaultIdx]?.destKey === destKey;

        if (currentDests.length <= 1 || isDefaultDest) {
            notify.warning('Default destination for the selected unit cannot be deleted.');
            return;
        }

        delete globalRatioBaselineRef.current[targetRowKey];
        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) => {
                if (it.rowKey !== targetRowKey) return it;
                const dests = it.destinations || [];
                const removed = dests.find((d) => d.destKey === destKey);
                const defIdx = findDefaultDestinationIndex(dests);
                const defDest = defIdx >= 0 ? dests[defIdx] : null;
                const remaining = dests.filter((d) => d.destKey !== destKey);

                if (defDest && removed && defDest.destKey !== destKey) {
                    const itemTotalPax =
                        Number(it.actualPax) ||
                        Number(it.plannedPax) ||
                        Number(activeShift?.plannedPax) ||
                        0;
                    const itemTotalQty = Number(it.totalPlannedQty) || Number(it.plannedQty) || 0;
                    const otherPax = remaining
                        .filter((d) => d.destKey !== defDest.destKey && d.selected !== false)
                        .reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);
                    const otherQty = remaining
                        .filter((d) => d.destKey !== defDest.destKey && d.selected !== false)
                        .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);

                    const nextDefPax = Math.max(0, itemTotalPax - otherPax);
                    const nextDefQty = Math.min(
                        Math.max(0, Number((itemTotalQty - otherQty).toFixed(3))),
                        Number(((Number(defDest.plannedQty) || 0) + (Number(removed.plannedQty) || 0)).toFixed(3))
                    );
                    return {
                        ...it,
                        destinations: remaining.map((d) =>
                            d.destKey === defDest.destKey
                                ? {
                                    ...d,
                                    plannedPax: String(nextDefPax),
                                    plannedQty: String(nextDefQty),
                                }
                                : d
                        ),
                    };
                }

                return {
                    ...it,
                    destinations: remaining,
                };
            }),
        }));
        notify.success('Destination allocation removed.');
    };

    const DEST_CALC_FIELDS = ['plannedPax', 'plannedQty'];

    const handleDestinationInputChange = (slotKey, targetRowKey, item, dest, field, value) => {
        if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;

        // Manual destination edit invalidates any active global ratio baseline
        delete globalRatioBaselineRef.current[targetRowKey];

        const isDestActive = (d) => d.selected !== false;
        const currentSlotItem =
            (slotRecipesRef.current?.[slotKey] || []).find((it) => it.rowKey === targetRowKey) || item;
        const currentDests = currentSlotItem.destinations || item.destinations || [];
        const defaultIdx = findDefaultDestinationIndex(currentDests);
        const defaultDest = defaultIdx >= 0 ? currentDests[defaultIdx] : null;
        const isDefaultDest = Boolean(defaultDest && defaultDest.destKey === dest.destKey);
        if (field === 'plannedPax' && isDefaultDest) return;
        const canAutoDeductDefault =
            field === 'plannedPax' &&
            !isDefaultDest &&
            defaultDest &&
            isDestActive(defaultDest);

        const itemTotalPax =
            Number(currentSlotItem.actualPax) ||
            Number(currentSlotItem.plannedPax) ||
            Number(activeShift?.plannedPax) ||
            Number(activeShift?.expectedPax) ||
            0;
        const itemTotalQty =
            Number(currentSlotItem.totalPlannedQty) || Number(currentSlotItem.plannedQty) || 0;

        let nextDefaultPaxNum = null;
        let nextDefaultQtyStr = null;

        // Validation for Destination Allocation: PAX and QTY
        const valNum = value === '' ? 0 : Number(value);

        if (field === 'plannedPax') {
            if (valNum > 0 && itemTotalPax <= 0) {
                notify.warning('Please enter Actual PAX for the recipe before allocating destination PAX.');
                return;
            }

            if (canAutoDeductDefault) {
                const otherNonDefaultPaxSum = currentDests
                    .filter(
                        (d) =>
                            d.destKey !== dest.destKey &&
                            d.destKey !== defaultDest.destKey &&
                            isDestActive(d)
                    )
                    .reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);

                const maxAllowedPax = Math.max(0, itemTotalPax - otherNonDefaultPaxSum);
                if (valNum > maxAllowedPax && valNum > 0) {
                    notify.error(
                        otherNonDefaultPaxSum > 0
                            ? `Remaining PAX is ${maxAllowedPax}. ${value} exceeds Actual PAX (${itemTotalPax}).`
                            : `Entered destination PAX (${value}) exceeds Actual PAX (${itemTotalPax}).`
                    );
                    return;
                }

                const prevDefaultPax = Number(defaultDest.plannedPax) || 0;
                nextDefaultPaxNum = Math.max(0, itemTotalPax - (otherNonDefaultPaxSum + valNum));

                if (prevDefaultPax > 0 && Number(defaultDest.plannedQty) > 0) {
                    nextDefaultQtyStr =
                        nextDefaultPaxNum <= 0
                            ? '0'
                            : String(
                                Math.min(
                                    itemTotalQty > 0 ? itemTotalQty : Infinity,
                                    Number(
                                        (
                                            (Number(defaultDest.plannedQty) * nextDefaultPaxNum) /
                                            prevDefaultPax
                                        ).toFixed(3)
                                    )
                                )
                            );
                } else if (nextDefaultPaxNum <= 0) {
                    nextDefaultQtyStr = '0';
                }
            } else if (valNum > 0) {
                const otherPaxSum = currentDests
                    .filter((d) => d.destKey !== dest.destKey && isDestActive(d))
                    .reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);

                const maxAllowedPax = Math.max(0, itemTotalPax - otherPaxSum);
                if (valNum > maxAllowedPax) {
                    notify.error(
                        otherPaxSum > 0
                            ? `Remaining PAX is ${maxAllowedPax}. ${value} is not valid (Actual PAX: ${itemTotalPax}).`
                            : `Entered destination PAX (${value}) exceeds Actual PAX (${itemTotalPax}). Remaining PAX is ${maxAllowedPax}.`
                    );
                    return;
                }
            }
        } else if (field === 'plannedQty' && valNum > 0) {
            const qtyUnit = extractWeightUnitSymbol(currentSlotItem);

            if (itemTotalQty <= 0) {
                notify.warning('Please enter Total Planned Quantity for the recipe before allocating destination quantity.');
                return;
            }

            const otherQtySum = currentDests
                .filter((d) => d.destKey !== dest.destKey && isDestActive(d))
                .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);

            const maxAllowedQty = Math.max(0, Number((itemTotalQty - otherQtySum).toFixed(3)));

            if (valNum > maxAllowedQty + 0.0001) {
                notify.error(
                    otherQtySum > 0
                        ? `Remaining quantity is ${maxAllowedQty} ${qtyUnit}. ${value} is not valid (Total Planned Quantity: ${itemTotalQty} ${qtyUnit}).`
                        : `Entered destination quantity (${value} ${qtyUnit}) exceeds Total Planned Quantity (${itemTotalQty} ${qtyUnit}). Remaining quantity is ${maxAllowedQty} ${qtyUnit}.`
                );
                return;
            }
        }

        // Immediate proportional estimate for edited destination qty when PAX changes
        let immediateDestQtyStr = null;
        if (field === 'plannedPax') {
            if (valNum <= 0) {
                immediateDestQtyStr = value === '' ? '' : '0';
            } else if (itemTotalPax > 0 && itemTotalQty > 0) {
                const otherNewQtySum = currentDests
                    .filter((d) => d.destKey !== dest.destKey && isDestActive(d))
                    .reduce((sum, d) => {
                        if (
                            canAutoDeductDefault &&
                            d.destKey === defaultDest.destKey &&
                            nextDefaultQtyStr !== null
                        ) {
                            return sum + (Number(nextDefaultQtyStr) || 0);
                        }
                        return sum + (Number(d.plannedQty) || 0);
                    }, 0);
                const maxAvailQty = Math.max(0, Number((itemTotalQty - otherNewQtySum).toFixed(3)));
                const estQty = Math.min(
                    maxAvailQty,
                    Number(((itemTotalQty * valNum) / itemTotalPax).toFixed(3))
                );
                immediateDestQtyStr = String(estQty);
            }
        }

        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) =>
                it.rowKey !== targetRowKey
                    ? it
                    : {
                        ...it,
                        destinations: (it.destinations || []).map((d) => {
                            if (d.destKey === dest.destKey) {
                                return {
                                    ...d,
                                    [field]: value,
                                    ...(immediateDestQtyStr !== null ? { plannedQty: immediateDestQtyStr } : {}),
                                    ...(DEST_CALC_FIELDS.includes(field) ? { isAutoDefaultPax: false } : {}),
                                };
                            }
                            if (canAutoDeductDefault && d.destKey === defaultDest.destKey) {
                                return {
                                    ...d,
                                    plannedPax: String(nextDefaultPaxNum),
                                    ...(nextDefaultQtyStr !== null ? { plannedQty: nextDefaultQtyStr } : {}),
                                    isAutoDefaultPax: false,
                                };
                            }
                            return d;
                        }),
                    }
            ),
        }));

        if (!DEST_CALC_FIELDS.includes(field)) return;

        const timerKey = `${targetRowKey}-${dest.destKey}`;
        if (destPaxTimersRef.current[timerKey]) clearTimeout(destPaxTimersRef.current[timerKey]);

        // Only call calculatePortion when PAX is edited; never overwrite PAX when QTY changes
        const shouldCalculatePortion = valNum > 0 && field === 'plannedPax';

        if (shouldCalculatePortion) {
            destPaxTimersRef.current[timerKey] = setTimeout(() => {
                fetchDestinationPortion(
                    slotKey,
                    targetRowKey,
                    currentSlotItem,
                    { ...dest, [field]: value },
                    field
                );
            }, 500);
        }

        if (canAutoDeductDefault && nextDefaultPaxNum !== (Number(defaultDest.plannedPax) || 0)) {
            const defTimerKey = `${targetRowKey}-${defaultDest.destKey}`;
            if (destPaxTimersRef.current[defTimerKey]) clearTimeout(destPaxTimersRef.current[defTimerKey]);
            if (nextDefaultPaxNum > 0) {
                destPaxTimersRef.current[defTimerKey] = setTimeout(() => {
                    fetchDestinationPortion(
                        slotKey,
                        targetRowKey,
                        currentSlotItem,
                        { ...defaultDest, plannedPax: String(nextDefaultPaxNum) },
                        'plannedPax'
                    );
                }, 500);
            }
        }
    };

    const getOrCreateGlobalBaseline = (currentSlotItem) => {
        const key = currentSlotItem.rowKey;
        if (!globalRatioBaselineRef.current[key]) {
            const baseGlobalPax =
                Number(currentSlotItem.actualPax) ||
                Number(currentSlotItem.plannedPax) ||
                Number(activeShift?.plannedPax) ||
                0;
            const baseTotalQty =
                Number(currentSlotItem.totalPlannedQty) || Number(currentSlotItem.plannedQty) || 0;
            globalRatioBaselineRef.current[key] = {
                baseGlobalPax,
                baseTotalQty,
                dests: (currentSlotItem.destinations || []).map((d) => ({
                    destKey: d.destKey,
                    pax: Number(d.plannedPax) || 0,
                    qty: Number(d.plannedQty) || 0,
                })),
            };
        }
        return globalRatioBaselineRef.current[key];
    };

    const handleTotalPlannedQtyChange = (slotKey, targetRowKey, value, item) => {
        if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;

        const currentSlotItem =
            (slotRecipesRef.current?.[slotKey] || []).find((it) => it.rowKey === targetRowKey) || item;
        const baseline = getOrCreateGlobalBaseline(currentSlotItem);
        const newTotalQtyNum = value === '' ? 0 : Number(value) || 0;

        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) => {
                if (it.rowKey !== targetRowKey) return it;
                const nextQtyNum = value !== '' ? Number(value) : 0;
                const scaledDests = apportionDestinationQty(
                    it.destinations || [],
                    baseline,
                    newTotalQtyNum,
                    Number(it.actualPax) || 0
                );
                return {
                    ...it,
                    totalPlannedQty: value,
                    plannedQty: nextQtyNum,
                    destinations: scaledDests,
                };
            }),
        }));

        const timerKey = `${targetRowKey}-qty`;
        if (portionTimersRef.current[timerKey]) clearTimeout(portionTimersRef.current[timerKey]);
        if (value && Number(value) > 0) {
            portionTimersRef.current[timerKey] = setTimeout(() => {
                fetchItemScaling(slotKey, targetRowKey, item, { source: 'weight', value });
            }, 500);
        }
    };

    const handleActualPaxChange = (slotKey, targetRowKey, value, item) => {
        if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;

        const currentSlotItem =
            (slotRecipesRef.current?.[slotKey] || []).find((it) => it.rowKey === targetRowKey) || item;
        const baseline = getOrCreateGlobalBaseline(currentSlotItem);
        const newGlobalPaxNum = value === '' ? 0 : Number(value) || 0;

        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) => {
                if (it.rowKey !== targetRowKey) return it;
                const scaledDests = apportionDestinationPax(
                    it.destinations || [],
                    baseline,
                    newGlobalPaxNum
                );
                return {
                    ...it,
                    actualPax: value,
                    destinations: scaledDests,
                };
            }),
        }));

        const timerKey = `${targetRowKey}-pax`;
        if (portionTimersRef.current[timerKey]) clearTimeout(portionTimersRef.current[timerKey]);
        if (value && Number(value) > 0) {
            portionTimersRef.current[timerKey] = setTimeout(() => {
                fetchItemScaling(slotKey, targetRowKey, item, { source: 'pax', value });
            }, 500);
        }
    };

    // Recalculate Recipe Cost API Call
    const recalculateRecipeCost = useCallback(
        async (slotKey, targetRowKey, newQty, item, updatedRateSource = null, customDates = null) => {
            const portionVal = newQty !== undefined && newQty !== null ? newQty : item.portionQuantity;
            if (!portionVal || isNaN(Number(portionVal)) || Number(portionVal) <= 0) return;

            try {
                const targetPaxVal =
                    Number(item.actualPax) ||
                    Number(activeShift?.plannedPax) ||
                    Number(activeShift?.expectedPax) ||
                    1;
                const portionSymbol = getShortUnit(
                    item.perPersonConsumptionUnitSymbol ||
                    item.portionUnitSymbol ||
                    item.portionUnitName ||
                    'g'
                );
                const unitIdParam =
                    extractPortionUnitId(item) ||
                    (await resolveRawMaterialUnitIdBySymbol(portionSymbol));
                const pricingBasisParam = updatedRateSource || item.rateSource || 'LAST_PURCHASE';

                const effectiveFromDate = customDates ? customDates.fromDate : item.rateFromDate || '';
                let effectiveToDate = customDates ? customDates.toDate : item.rateToDate || '';

                if (REQUIRES_DATE_BASIS.includes(pricingBasisParam) && effectiveFromDate && !effectiveToDate) {
                    effectiveToDate = getTodayDateString();
                }

                const queryParams = {
                    isLpgRequired: false,
                    isOtherCostRequired: false,
                    isPerPersonConsumptionBasedCalculate: true,
                    materialCenterOrgId: Number(selectedOrgUnitId),
                    organizationId: Number(selectedOrgUnitId),
                    perPersonPortionQuantity: Number(portionVal),
                    portionSize: 1,
                    pricingBasis: pricingBasisParam,
                    targetPax: targetPaxVal,
                    ...(item.recipeHeaderId ? { recipeHeaderId: Number(item.recipeHeaderId) } : {}),
                    ...(subUnitId && Number(subUnitId) > 0
                        ? {
                            subOutletId: Number(subUnitId),
                            materialCenterSubOutletId: Number(subUnitId),
                        }
                        : {}),
                    ...(unitIdParam ? { perPersonPortionUnitId: Number(unitIdParam) } : {}),
                    ...(REQUIRES_DATE_BASIS.includes(pricingBasisParam) && effectiveFromDate
                        ? {
                            fromDate: formatForBackend(effectiveFromDate),
                            toDate: formatForBackend(effectiveToDate || getTodayDateString()),
                        }
                        : {}),
                };

                const res = await getRecipeCosting(item.kitchenMenuItemId, queryParams);
                const cData = res?.data?.data ?? res?.data;

                if (cData && cData.costPerPerson !== undefined && cData.costPerPerson !== null) {
                    const updatedUnit = getShortUnit(
                        cData.perPersonConsumptionUnitSymbol ||
                        cData.uomSymbol ||
                        cData.baseRecipeUnitSymbol ||
                        item.perPersonConsumptionUnitSymbol ||
                        'g'
                    );
                    const updatedUnitId = extractPortionUnitId(cData) || unitIdParam;
                    const updatedWeightUnitId = extractWeightUnitId(cData) || extractWeightUnitId(item);
                    const updatedWeightSymbol =
                        cData.scaledWeightUnitSymbol ||
                        cData.displayScaledWeightUnitSymbol ||
                        cData.uomSymbol ||
                        item.uomSymbol;

                    setSlotRecipes((prev) => ({
                        ...prev,
                        [slotKey]: (prev[slotKey] || []).map((it) =>
                            it.rowKey === targetRowKey
                                ? {
                                    ...it,
                                    costPerPortion: cData.costPerPerson,
                                    totalPlannedQty:
                                        cData.scaledWeight != null ? String(cData.scaledWeight) : it.totalPlannedQty,
                                    plannedQty:
                                        cData.scaledWeight != null ? Number(cData.scaledWeight) || 0 : it.plannedQty,

                                    rateSource: pricingBasisParam,
                                    perPersonConsumptionUnitSymbol: updatedUnit,
                                    portionUnitSymbol: updatedUnit,
                                    portionUnitName: updatedUnit,
                                    perPersonConsumptionUnitId: updatedUnitId,
                                    perPersonPortionUnitId: updatedUnitId,
                                    portionUnitId: updatedUnitId,
                                    ...(updatedWeightUnitId ? { scaledWeightUnitId: updatedWeightUnitId } : {}),
                                    ...(updatedWeightSymbol ? { uomSymbol: updatedWeightSymbol } : {}),
                                    rateFromDate: effectiveFromDate,
                                    rateToDate: effectiveToDate,
                                    fromDate: effectiveFromDate,
                                    toDate: effectiveToDate,
                                    recipeCostingData: cData,
                                    captainRecipes: cData.captainRecipes || cData.captainReceipes || it.captainRecipes || [],
                                }
                                : it
                        ),
                    }));

                    // Recalculate destination plannedQty using the updated header portion
                    if (Array.isArray(item.destinations) && item.destinations.length > 0) {
                        const updatedItemForDest = {
                            ...item,
                            costPerPortion: cData.costPerPerson,
                            totalPlannedQty:
                                cData.scaledWeight != null ? String(cData.scaledWeight) : item.totalPlannedQty,
                            plannedQty:
                                cData.scaledWeight != null ? Number(cData.scaledWeight) || 0 : item.plannedQty,
                            portionQuantity: String(portionVal),
                            portionSize: Number(portionVal) || item.portionSize,
                            perPersonConsumptionUnitSymbol: updatedUnit,
                            portionUnitSymbol: updatedUnit,
                            portionUnitName: updatedUnit,
                            perPersonConsumptionUnitId: updatedUnitId,
                            perPersonPortionUnitId: updatedUnitId,
                            portionUnitId: updatedUnitId,
                            ...(updatedWeightUnitId ? { scaledWeightUnitId: updatedWeightUnitId } : {}),
                            ...(updatedWeightSymbol ? { uomSymbol: updatedWeightSymbol } : {}),
                            recipeCostingData: cData,
                        };
                        item.destinations.forEach((dest) => {
                            if (Number(dest.plannedPax) > 0) {
                                fetchDestinationPortion(slotKey, targetRowKey, updatedItemForDest, dest, 'plannedPax');
                            }
                        });
                    }
                }
            } catch (err) {
                console.error('Failed to recalculate costing for recipe:', err);
            }
        },
        [activeShift, selectedOrgUnitId, subUnitId, fetchDestinationPortion]
    );

    const fetchItemScaling = useCallback(
        async (slotKey, targetRowKey, item, { source, value }) => {
            const num = Number(value);
            if (!num || num <= 0) return;

            const liveItem =
                (slotRecipesRef.current?.[slotKey] || []).find((it) => it.rowKey === targetRowKey) ||
                item;

            try {
                const portionVal = Number(liveItem.portionQuantity) || Number(liveItem.portionSize) || 0;
                const portionSymbol = getShortUnit(
                    liveItem.perPersonConsumptionUnitSymbol ||
                    liveItem.portionUnitSymbol ||
                    liveItem.portionUnitName ||
                    'g'
                );
                const weightSymbol = extractWeightUnitSymbol(liveItem);
                const [unitIdParam, weightUnitId] = await Promise.all([
                    extractPortionUnitId(liveItem) ||
                    (portionVal > 0 ? resolveRawMaterialUnitIdBySymbol(portionSymbol) : null),
                    extractWeightUnitId(liveItem) ||
                    (source !== 'pax' ? resolveRawMaterialUnitIdBySymbol(weightSymbol) : null),
                ]);

                const orgId = Number(
                    selectedOrgUnitId ||
                    planData?.organizationId ||
                    liveItem.destinations?.[0]?.destinationOutletId ||
                    0
                );
                const resolvedPax =
                    source === 'pax'
                        ? num
                        : Number(liveItem.actualPax) ||
                        Number(liveItem.plannedPax) ||
                        Number(activeShift?.plannedPax) ||
                        0;

                const payload = {
                    kitchenMenuItemId: Number(liveItem.kitchenMenuItemId),
                    ...(liveItem.recipeHeaderId ? { recipeHeaderId: Number(liveItem.recipeHeaderId) } : {}),
                    ...(orgId > 0 ? { organizationId: orgId } : {}),
                    ...(subUnitId && Number(subUnitId) > 0
                        ? { subOutletId: Number(subUnitId) }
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
                if (!rData) return;

                const respQty = rData.totalWeight?.quantity ?? rData.scaledWeight;
                const respUnitId =
                    rData.totalWeight?.unitId ||
                    rData.scaledWeightUnitId ||
                    extractWeightUnitId(rData);
                const respUnitSym = getShortUnit(
                    rData.totalWeight?.unitSymbol ||
                    rData.scaledWeightUnitSymbol ||
                    rData.displayScaledWeightUnitSymbol ||
                    rData.uomSymbol ||
                    ''
                );

                setSlotRecipes((prev) => ({
                    ...prev,
                    [slotKey]: (prev[slotKey] || []).map((it) => {
                        if (it.rowKey !== targetRowKey) return it;
                        const updatedWeightUnitId = respUnitId || extractWeightUnitId(it);
                        const updatedWeightSymbol = respUnitSym || it.uomSymbol;
                        const patch = {
                            ...(updatedWeightUnitId ? { scaledWeightUnitId: updatedWeightUnitId } : {}),
                            ...(updatedWeightSymbol ? { uomSymbol: updatedWeightSymbol } : {}),
                        };

                        const respCost = rData.costPerPerson ?? rData.costPerPortion;
                        if (respCost !== undefined && respCost !== null) {
                            patch.costPerPortion = respCost;
                        }

                        if (source === 'pax' && respQty != null) {
                            const nextTotalQty = Number(Number(respQty).toFixed(3));
                            patch.totalPlannedQty = String(nextTotalQty);
                            patch.plannedQty = nextTotalQty;

                            const baseline = globalRatioBaselineRef.current[targetRowKey];
                            if (Array.isArray(it.destinations) && it.destinations.length > 0) {
                                patch.destinations = apportionDestinationQty(
                                    it.destinations,
                                    baseline,
                                    nextTotalQty,
                                    Number(it.actualPax) || 0
                                );
                            }
                        } else if (source !== 'pax') {
                            Object.assign(
                                patch,
                                extractCalculatedPortionPatch(
                                    rData,
                                    it.perPersonConsumptionUnitSymbol || it.portionUnitSymbol || portionSymbol
                                )
                            );
                        }

                        return { ...it, ...patch };
                    }),
                }));
            } catch (err) {
                console.error('Failed to calculate portion:', err);
            }
        },
        [selectedOrgUnitId, subUnitId, planData?.organizationId, activeShift?.plannedPax, apportionDestinationQty]
    );

    const handlePortionQuantityChange = (slotKey, targetRowKey, newQty, item) => {
        if (newQty !== '' && !/^\d*\.?\d*$/.test(newQty)) return;

        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) => {
                if (it.rowKey !== targetRowKey) return it;
                const currentUnit = getShortUnit(
                    it.perPersonConsumptionUnitSymbol || it.portionUnitSymbol || 'g'
                );
                return {
                    ...it,
                    portionQuantity: newQty,
                    portion: newQty ? `${newQty} ${currentUnit}`.trim() : '',
                };
            }),
        }));

        if (portionTimersRef.current[targetRowKey]) {
            clearTimeout(portionTimersRef.current[targetRowKey]);
        }

        if (newQty && Number(newQty) > 0) {
            portionTimersRef.current[targetRowKey] = setTimeout(() => {
                recalculateRecipeCost(slotKey, targetRowKey, newQty, item);
            }, 500);
        }
    };

    const handleRateSourceChange = (slotKey, targetRowKey, newSource, item) => {
        const requiresDate = REQUIRES_DATE_BASIS.includes(newSource);

        if (requiresDate) {
            setRateDateModal({
                isOpen: true,
                slotKey,
                targetRowKey,
                item: { ...item, rateSource: newSource },
                newSource,
                fromDate: item.rateFromDate || '',
                toDate: item.rateToDate || getTodayDateString(),
            });
        } else {
            setSlotRecipes((prev) => ({
                ...prev,
                [slotKey]: (prev[slotKey] || []).map((it) =>
                    it.rowKey === targetRowKey
                        ? {
                            ...it,
                            rateSource: newSource,
                            rateFromDate: '',
                            rateToDate: '',
                            fromDate: '',
                            toDate: '',
                        }
                        : it
                ),
            }));
            recalculateRecipeCost(slotKey, targetRowKey, item.portionQuantity, item, newSource);
        }
    };

    const handleOpenRateDateModal = (slotKey, item) => {
        setRateDateModal({
            isOpen: true,
            slotKey,
            targetRowKey: item.rowKey,
            item,
            newSource: item.rateSource,
            fromDate: item.rateFromDate || '',
            toDate: item.rateToDate || getTodayDateString(),
        });
    };

    const handleConfirmRateDates = () => {
        const { slotKey, targetRowKey, item, newSource, fromDate, toDate } = rateDateModal;

        if (!fromDate) {
            notify.warning('From Date is required.');
            return;
        }

        const finalToDate = toDate || getTodayDateString();

        if (new Date(fromDate) > new Date(finalToDate)) {
            notify.warning('To Date cannot be earlier than From Date.');
            return;
        }

        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).map((it) =>
                it.rowKey === targetRowKey
                    ? {
                        ...it,
                        rateSource: newSource,
                        rateFromDate: fromDate,
                        rateToDate: finalToDate,
                        fromDate,
                        toDate: finalToDate,
                    }
                    : it
            ),
        }));

        recalculateRecipeCost(slotKey, targetRowKey, item.portionQuantity, item, newSource, {
            fromDate,
            toDate: finalToDate,
        });

        setRateDateModal({
            isOpen: false,
            slotKey: null,
            targetRowKey: null,
            item: null,
            newSource: 'LAST_PURCHASE',
            fromDate: '',
            toDate: '',
        });
        notify.success('Rate recalculated for selected date range.');
    };

    const handleCancelRateDates = () => {
        const { slotKey, targetRowKey, item } = rateDateModal;
        if (item && !item.rateFromDate) {
            setSlotRecipes((prev) => ({
                ...prev,
                [slotKey]: (prev[slotKey] || []).map((it) =>
                    it.rowKey === targetRowKey ? { ...it, rateSource: 'LAST_PURCHASE' } : it
                ),
            }));
        }
        setRateDateModal({
            isOpen: false,
            slotKey: null,
            targetRowKey: null,
            item: null,
            newSource: 'LAST_PURCHASE',
            fromDate: '',
            toDate: '',
        });
    };

    const handleRemoveItem = (slotKey, targetRowKey) => {
        setSlotRecipes((prev) => ({
            ...prev,
            [slotKey]: (prev[slotKey] || []).filter((i) => i.rowKey !== targetRowKey),
        }));
    };

    const handleAddCategorySlot = ({ kitchenMenuCategoryId, categoryName, slotName, sequence }) => {
        if (!activeDay?.id || !activeShift?.mealTypeId) return;
        const shiftKey = `${activeDay.id}-${activeShift.mealTypeId}`;
        const label = slotName || categoryName || 'Category';
        const newSlot = {
            daySlotId: 0,
            mealStructureDetailId: 0,
            kitchenMenuCategoryId: Number(kitchenMenuCategoryId),
            kitchenMenuCategoryName: label,
            mealSlotName: label,
            slotName: label,
            sequence: Number(sequence) || activeShiftSlots.length + 1,
            isCustomSlot: true,
            recipes: [],
        };
        setCustomSlotsByShift((prev) => ({
            ...prev,
            [shiftKey]: [...(prev[shiftKey] || []), newSlot],
        }));
        notify.success(`Category "${label}" added to ${activeShift?.mealTypeName || 'shift'} structure.`);
    };

    const handleRemoveCustomSlot = (slot) => {
        if (!activeDay?.id || !activeShift?.mealTypeId || !slot) return;
        const shiftKey = `${activeDay.id}-${activeShift.mealTypeId}`;
        const targetKey = getSlotKey(slot);
        setCustomSlotsByShift((prev) => ({
            ...prev,
            [shiftKey]: (prev[shiftKey] || []).filter((cs) => getSlotKey(cs) !== targetKey),
        }));
        setSlotRecipes((prev) => {
            if (!prev[targetKey]) return prev;
            const next = { ...prev };
            delete next[targetKey];
            return next;
        });
    };

    const handleOpenAddForSlot = (slotDetailId) => {
        const existingInSlot = slotRecipes[slotDetailId] || [];
        const matchedSlot = activeShiftSlots.find((s) => getSlotKey(s) === String(slotDetailId));
        const maxItems = Number(matchedSlot?.maximumItems) || 0;
        if (maxItems > 0 && existingInSlot.length >= maxItems) {
            const label =
                matchedSlot?.slotName ||
                matchedSlot?.kitchenMenuCategoryName ||
                matchedSlot?.mealSlotName ||
                'Category';
            notify.warning(
                `Maximum ${maxItems} recipe${maxItems > 1 ? 's' : ''} allowed for "${label}".`
            );
            return;
        }
        setModalMode('add');
        setModalPreselectedSlotId(slotDetailId);
        setModalInitialItemIds([]);
        setModalInitialSelectedItems([]);
        setModalExcludeItemIds(
            existingInSlot.map((r) => r.kitchenMenuItemId).filter(Boolean)
        );
        setIsAddModalOpen(true);
    };

    const handleOpenEditForSlot = (slotDetailId, item) => {
        const existingInSlot = slotRecipes[slotDetailId] || [];
        const allIds = existingInSlot
            .map((r) => r.kitchenMenuItemId)
            .filter(Boolean);
        setModalMode('edit');
        setModalExcludeItemIds([]);
        setModalPreselectedSlotId(slotDetailId);
        setModalInitialItemIds(
            allIds.length > 0 ? allIds : item?.kitchenMenuItemId ? [item.kitchenMenuItemId] : []
        );
        setModalInitialSelectedItems(
            existingInSlot.length > 0 ? existingInSlot : item ? [item] : []
        );
        setIsAddModalOpen(true);
    };

    const handleSaveSlotRecipes = ({ slotDetailId, chosenItems, mode = 'edit' }) => {
        if (!activeDay || !activeShift) return;

        const buildNewRecipeEntry = (item, sequenceOrder, suffixIdx) => {
            const menuItemId = Number(item.kitchenMenuItemId || item.id);
            const displayName = item.recipeName || item.itemName || item.nameEnglish || item.name;

            const unitSym = getShortUnit(
                item.perPersonConsumptionUnitSymbol ||
                item.recipeCostingData?.perPersonConsumptionUnitSymbol ||
                item.recipeCostingData?.uomSymbol ||
                item.recipeCostingData?.baseRecipeUnitSymbol ||
                item.portionUnitSymbol ||
                item.portionUnitName ||
                item.uomSymbol ||
                'g'
            );

            const unitIdVal = extractPortionUnitId(item);
            const rawPortionQty =
                item.portionQuantity !== undefined &&
                    item.portionQuantity !== null &&
                    item.portionQuantity !== ''
                    ? item.portionQuantity
                    : item.recipeCostingData?.perPersonConsumptionQuantity;
            const portionQty =
                rawPortionQty !== undefined && rawPortionQty !== null && rawPortionQty !== ''
                    ? String(rawPortionQty)
                    : '0';
            const resolvedImg = resolveItemImage(item);
            const normalizedFromDate = normalizeToIsoDate(item.fromDate || item.rateFromDate || '');
            const normalizedToDate = normalizeToIsoDate(item.toDate || item.rateToDate || '');
            const defaultActualPaxStr = String(activeShift.plannedPax ?? '');
            const defaultPlannedQtyStr = item.plannedQty
                ? String(item.plannedQty)
                : item.recipeCostingData?.scaledWeight != null
                    ? String(item.recipeCostingData.scaledWeight)
                    : '';
            const builtDestinations = buildDestinationsForItem(item.destinations, {
                defaultPax: defaultActualPaxStr,
                defaultQty: defaultPlannedQtyStr,
            });
            const newDestQtySum = Number(
                builtDestinations
                    .filter((d) => d.selected !== false)
                    .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0)
                    .toFixed(3)
            );
            const resolvedNewQtyNum =
                Number(item.plannedQty ?? item.recipeCostingData?.scaledWeight) || 0;
            const effectiveNewQtyNum =
                resolvedNewQtyNum > 0 ? resolvedNewQtyNum : newDestQtySum > 0 ? newDestQtySum : 0;
            const effectiveNewQtyStr =
                resolvedNewQtyNum > 0
                    ? defaultPlannedQtyStr
                    : newDestQtySum > 0
                        ? String(newDestQtySum)
                        : defaultPlannedQtyStr;

            const matchedSlot = activeShiftSlots.find((s) => getSlotKey(s) === String(slotDetailId));
            const resolvedStructureDetailId = matchedSlot
                ? Number(matchedSlot.mealStructureDetailId || 0)
                : !isNaN(Number(slotDetailId)) && Number(slotDetailId) > 0
                    ? Number(slotDetailId)
                    : 0;

            return {
                costPerPortion: Number(item.costPerPortion ?? item.price ?? 0),
                dayItemId: item.dayItemId || 0,
                id: item.dayItemId || 0,
                rowKey: `${menuItemId}-${slotDetailId}-${Date.now()}-${suffixIdx}`,
                kitchenMenuItemId: menuItemId,
                recipeHeaderId: item.recipeHeaderId ? Number(item.recipeHeaderId) : null,
                mealStructureDetailId: resolvedStructureDetailId,
                ...(matchedSlot?.kitchenMenuCategoryId
                    ? { kitchenMenuCategoryId: Number(matchedSlot.kitchenMenuCategoryId) }
                    : {}),
                mealStructureId: Number(activeShift.mealStructureId),
                mealTypeId: Number(activeShift.mealTypeId),
                plannedPax: Number(activeShift.plannedPax) || 0,
                actualPax: defaultActualPaxStr,
                totalPlannedQty: effectiveNewQtyStr,
                plannedQty: effectiveNewQtyNum,
                portionSize: Number(portionQty) || 0,
                portionUnitId: unitIdVal,
                perPersonConsumptionUnitId: unitIdVal,
                perPersonPortionUnitId: unitIdVal,
                perPersonConsumptionUnitSymbol: unitSym,
                portionUnitSymbol: unitSym,
                portionUnitName: unitSym,
                rateSource: item.pricingBasis || item.rateSource || 'LAST_PURCHASE',
                rateFromDate: normalizedFromDate,
                rateToDate: normalizedToDate,
                fromDate: normalizedFromDate,
                toDate: normalizedToDate,
                remarks: item.remarks || '',
                sequenceOrder,
                categoryName: item.categoryName,
                itemName: displayName,
                imageUrl: resolvedImg,
                files: item.files || [],
                portionQuantity: portionQty,
                portion: portionQty ? `${portionQty} ${unitSym}` : '',
                recipeCostingData: item.recipeCostingData,
                destinations: builtDestinations,
                captainRecipes:
                    item.recipeCostingData?.captainRecipes ||
                    item.recipeCostingData?.captainReceipes ||
                    item.captainRecipes ||
                    [],
            };
        };

        setSlotRecipes((prev) => {
            const existingList = prev[slotDetailId] || [];
            const existingByMenuItemId = new Map(
                existingList.map((r) => [Number(r.kitchenMenuItemId), r])
            );

            if (mode === 'add') {
                const newEntries = chosenItems
                    .filter((item) => !existingByMenuItemId.has(Number(item.kitchenMenuItemId || item.id)))
                    .map((item, idx) => buildNewRecipeEntry(item, existingList.length + idx + 1, idx));

                return {
                    ...prev,
                    [slotDetailId]: [...existingList, ...newEntries],
                };
            }

            const mergedRecipes = chosenItems.map((item, idx) => {
                const menuItemId = Number(item.kitchenMenuItemId || item.id);
                const existing = existingByMenuItemId.get(menuItemId);
                if (existing) {
                    const nextHeaderId = item.recipeHeaderId ? Number(item.recipeHeaderId) : null;
                    const prevHeaderId = existing.recipeHeaderId ? Number(existing.recipeHeaderId) : null;
                    if (nextHeaderId && nextHeaderId !== prevHeaderId) {
                        const freshEntry = buildNewRecipeEntry(item, idx + 1, idx);
                        return {
                            ...existing,
                            ...freshEntry,
                            id: existing.id,
                            dayItemId: existing.dayItemId,
                            rowKey: existing.rowKey,
                            hasModifiedRawMaterials: false,
                            rawMaterials: [],
                            removedRawMaterialIds: [],
                            rawMaterialBrands: undefined,
                        };
                    }
                    return {
                        ...existing,
                        ...(nextHeaderId ? { recipeHeaderId: nextHeaderId } : {}),
                        sequenceOrder: idx + 1,
                    };
                }
                return buildNewRecipeEntry(item, idx + 1, idx);
            });

            return {
                ...prev,
                [slotDetailId]: mergedRecipes,
            };
        });

        notify.success(
            mode === 'add'
                ? 'Recipe added to slot. Click "Save Shift (Draft)" to persist.'
                : 'Recipe updated in slot. Click "Save Shift (Draft)" to persist.'
        );
    };

    const mapRawMaterials = (ingredients, rateSource, targetPax, brandSelections) => {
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
                // use API value if present, else derive from total / pax
                quantityPerPortion:
                    Number(ing.quantityPerPortion) || (pax > 0 ? requiredQty / pax : 0),
                requiredQty,
                unitRate: Number(ing.unitRate ?? ing.baseUomRate ?? ing.displayUnitRate ?? ing.stockUnitRate ?? 0) || 0,
                totalMaterialCost: Number(ing.totalMaterialCost ?? ing.amount ?? ing.totalIngredientCost ?? 0) || 0,
                rateSource: ing.rateSource || rateSource || 'LAST_PURCHASE',
                remarks: ing.remarks || '',
                brandId: resolveRawMaterialBrandId(ing, brandSelections),
            };
        });
    };

    const mapCaptainRecipes = (captainRecipes, rateSource, targetPax, captainBrandSelections) => {
        if (!Array.isArray(captainRecipes)) return [];
        const pax = Number(targetPax) || 1;

        return captainRecipes.map((cr, crIdx) => {
            const crScaledWeight =
                Number(cr.scaledWeight ?? cr.displayQty ?? cr.baseWeight ?? 0) || 0;
            const crRate =
                Number(cr.currentStockCostPerUnit ?? cr.baseUomRate ?? cr.displayUnitRate ?? 0) || 0;
            const crTotalCost =
                Number(cr.totalCost ?? cr.currentStockBatchCost ?? 0) || 0;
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

    // Reusable validation for destination PAX and Quantity across active shift recipes
    const validateShiftDestinationAllocations = () => {
        for (let slotIdx = 0; slotIdx < activeShiftSlots.length; slotIdx++) {
            const slot = activeShiftSlots[slotIdx];
            const slotKey = getSlotKey(slot);
            const slotRecipesList = slotRecipes[slotKey] || [];

            for (const r of slotRecipesList) {
                const itemTotalPax = Number(r.actualPax) || Number(r.plannedPax) || Number(activeShift?.plannedPax) || 0;
                const itemTotalQty = Number(r.totalPlannedQty) || Number(r.plannedQty) || 0;
                const selectedDests = (r.destinations || []).filter((d) => d.selected !== false);

                const destPaxSum = selectedDests.reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);
                if (destPaxSum > itemTotalPax && itemTotalPax > 0) {
                    const diff = destPaxSum - itemTotalPax;
                    notify.error(
                        `For "${r.itemName || 'Recipe'}", total destination PAX (${destPaxSum}) exceeds Actual PAX (${itemTotalPax}) by ${diff}. Remaining allowed PAX is exceeded.`
                    );
                    return false;
                }

                const destQtySum = Number(
                    selectedDests.reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0).toFixed(3)
                );
                const maxAllowedTotalQty = Number(itemTotalQty.toFixed(3));
                if (destQtySum > maxAllowedTotalQty && maxAllowedTotalQty > 0) {
                    notify.error(
                        `For "${r.itemName || 'Recipe'}", total destination quantity (${destQtySum.toFixed(2)}) exceeds Total Planned Quantity (${itemTotalQty.toFixed(2)}).`
                    );
                    return false;
                }
            }
        }
        return true;
    };

    // Internal helper to build shift payload and persist to backend
    const saveShiftRecipesInternal = async () => {
        const slotGroups = [];

        for (let slotIdx = 0; slotIdx < activeShiftSlots.length; slotIdx++) {
            const slot = activeShiftSlots[slotIdx];
            const slotKey = getSlotKey(slot);
            const slotRecipesList = slotRecipes[slotKey] || [];
            const mappedSlotRecipes = [];

            for (let idx = 0; idx < slotRecipesList.length; idx++) {
                const r = slotRecipesList[idx];

                const portionSymbol = getShortUnit(
                    r.perPersonConsumptionUnitSymbol ||
                    r.portionUnitSymbol ||
                    r.portionUnitName ||
                    'g'
                );
                const resolvedPortionUnitId =
                    extractPortionUnitId(r) ||
                    (await resolveRawMaterialUnitIdBySymbol(portionSymbol));
                const pax = Number(r.actualPax) || Number(activeShift.plannedPax) || 0;
                const rateSource = r.rateSource || 'LAST_PURCHASE';

                // Use existing costing data; fetch it if this item doesn't have it yet
                let costingData = r.recipeCostingData;
                if (
                    !r.hasModifiedRawMaterials &&
                    (!Array.isArray(r.rawMaterials) || r.rawMaterials.length === 0) &&
                    (!Array.isArray(costingData?.ingredients) || costingData.ingredients.length === 0) &&
                    (!Array.isArray(costingData?.captainRecipes) || costingData.captainRecipes.length === 0)
                ) {
                    try {
                        const portionVal = Number(r.portionQuantity) || Number(r.portionSize) || 0;
                        const fromDate = r.rateFromDate || '';
                        const toDate = r.rateToDate || (fromDate ? getTodayDateString() : '');

                        const res = await getRecipeCosting(r.kitchenMenuItemId, {
                            isLpgRequired: false,
                            isOtherCostRequired: false,
                            isPerPersonConsumptionBasedCalculate: true,
                            materialCenterOrgId: Number(selectedOrgUnitId),
                            organizationId: Number(selectedOrgUnitId),
                            pricingBasis: rateSource,
                            targetPax: pax || 1,
                            ...(r.recipeHeaderId ? { recipeHeaderId: Number(r.recipeHeaderId) } : {}),
                            ...(portionVal > 0
                                ? { perPersonPortionQuantity: portionVal, portionSize: 1 }
                                : {}),
                            ...(resolvedPortionUnitId
                                ? { perPersonPortionUnitId: resolvedPortionUnitId }
                                : {}),
                            ...(subUnitId && Number(subUnitId) > 0
                                ? {
                                    subOutletId: Number(subUnitId),
                                    materialCenterSubOutletId: Number(subUnitId),
                                }
                                : {}),
                            ...(REQUIRES_DATE_BASIS.includes(rateSource) && fromDate
                                ? {
                                    fromDate: formatForBackend(fromDate),
                                    toDate: formatForBackend(toDate),
                                }
                                : {}),
                        });
                        costingData = res?.data?.data ?? res?.data;
                    } catch (err) {
                        console.error('Failed to fetch raw materials for recipe:', err);
                    }
                }

                const costingWeightUnitId =
                    extractWeightUnitId(costingData) ||
                    (costingData?.unitId && !isNaN(Number(costingData.unitId)) && Number(costingData.unitId) > 0
                        ? Number(costingData.unitId)
                        : null);
                let resolvedItemUnitId =
                    costingWeightUnitId ||
                    extractWeightUnitId(r);

                if (!resolvedItemUnitId) {
                    const weightSym =
                        costingData?.scaledWeightUnitSymbol ||
                        costingData?.displayScaledWeightUnitSymbol ||
                        costingData?.uomSymbol ||
                        costingData?.baseRecipeUnitSymbol ||
                        r.recipeCostingData?.scaledWeightUnitSymbol ||
                        r.recipeCostingData?.displayScaledWeightUnitSymbol ||
                        r.recipeCostingData?.uomSymbol ||
                        r.scaledWeightUnitSymbol ||
                        r.uomSymbol ||
                        '';
                    if (weightSym) {
                        resolvedItemUnitId = await resolveRawMaterialUnitIdBySymbol(weightSym);
                    }
                }
                if (!resolvedItemUnitId) {
                    resolvedItemUnitId = resolvedPortionUnitId || 0;
                }

                const headerPortionSize = Number(r.portionQuantity || r.portionSize) || 0;

                const mappedDestinations = (r.destinations || []).map((d) => {
                    const qtyNum = Number(d.plannedQty) || 0;
                    return {
                        destinationOutletId: Number(d.destinationOutletId) || 0,
                        destinationSubOutletId: Number(d.destinationSubOutletId) || 0,
                        id: Number(d.id) || 0,
                        plannedPax: Number(d.plannedPax) || 0,
                        plannedQty: qtyNum,
                        portionSize: headerPortionSize,
                        portionUnitId: Number(resolvedPortionUnitId) || 0,
                        remarks: d.remarks || '',
                        transferQty: qtyNum,
                        unitId: resolvedItemUnitId || 0,
                    };
                });

                const captainRecipesList = Array.isArray(costingData?.captainRecipes)
                    ? costingData.captainRecipes
                    : Array.isArray(costingData?.captainReceipes)
                        ? costingData.captainReceipes
                        : Array.isArray(r.captainRecipes)
                            ? r.captainRecipes
                            : [];

                const rawMaterialsToSave = r.hasModifiedRawMaterials
                    ? r.rawMaterials || []
                    : Array.isArray(costingData?.ingredients) && costingData.ingredients.length > 0
                        ? costingData.ingredients
                        : r.rawMaterials || [];

                mappedSlotRecipes.push({
                    costPerPortion: Number(r.costPerPortion) || 0,
                    destinations: mappedDestinations,
                    kitchenMenuItemId: Number(r.kitchenMenuItemId),
                    ...(Number(r.recipeHeaderId) > 0 ? { recipeHeaderId: Number(r.recipeHeaderId) } : {}),
                    plannedPax: pax,
                    plannedQty: Number(r.totalPlannedQty || r.plannedQty) || 0,
                    portionSize: headerPortionSize || 0,
                    portionUnitId: resolvedPortionUnitId || 0,
                    rateSource,
                    rawMaterials: mapRawMaterials(rawMaterialsToSave, rateSource, pax, r.rawMaterialBrands?.direct),
                    captainRecipes: mapCaptainRecipes(captainRecipesList, rateSource, pax, r.rawMaterialBrands?.captain),
                    remarks: r.remarks || '',
                    sequenceOrder: idx + 1,
                    unitId: resolvedItemUnitId || 0,
                });
            }

            if (mappedSlotRecipes.length > 0) {
                slotGroups.push(buildShiftSlotSaveEntry(slot, mappedSlotRecipes, slotIdx));
            }
        }

        if (slotGroups.length === 0) {
            notify.warning('Please add at least one recipe before saving the shift.');
            return false;
        }

        const payload = {
            mealTypeId: Number(activeShift.mealTypeId),
            menuPlanDayId: Number(activeDay.id),
            remarks: 'Shift Recipes Saved as Draft',
            slots: slotGroups,
            userId: currentUserId,
        };

        await saveShiftRecipes(payload);
        lastLoadedShiftKeyRef.current = '';
        await loadDayData(activeDay.id);
        return true;
    };

    // SAVE SHIFT RECIPES AS DRAFT (Creator Flow & Approver Edit)
    const handleSaveShiftDraft = async (e) => {
        if (e?.preventDefault) e.preventDefault();
        if (e?.stopPropagation) e.stopPropagation();

        if (!activeDay || !activeShift) {
            notify.warning('No active day or shift selected.');
            return;
        }

        // Validate category min/max item limits and destination allocations before saving
        const limitCheck = validateShiftSlotItemLimits(activeShiftSlots, slotRecipes, getSlotKey);
        if (!limitCheck.valid) {
            notify.warning(limitCheck.message);
            return;
        }
        if (!validateShiftDestinationAllocations()) {
            return;
        }

        setSavingShift(true);
        try {
            await saveShiftRecipesInternal();
            notify.success('Shift saved successfully.');
        } catch (err) {
            console.error('Failed to save shift recipes:', err);
        } finally {
            setSavingShift(false);
        }
    };

    const executePendingSwitch = (pending) => {
        if (!pending) return;
        if (pending.type === 'SHIFT') {
            setSelectedMealTypeId(pending.targetValue);
        } else if (pending.type === 'DAY') {
            if (pending.targetWeekNum !== null && pending.targetWeekNum !== undefined) {
                setSelectedWeek(pending.targetWeekNum);
            }
            applySelectDay(pending.targetValue);
        }
    };

    const handleContinueWithoutSave = () => {
        const pending = { ...unsavedSwitchModal };
        initialShiftSnapshotRef.current = null;
        setUnsavedSwitchModal({
            isOpen: false,
            type: 'SHIFT',
            targetValue: null,
            targetWeekNum: null,
            saving: false,
        });
        executePendingSwitch(pending);
    };

    const handleSaveDraftAndContinue = async () => {
        if (!activeDay || !activeShift) return;
        const limitCheck = validateShiftSlotItemLimits(activeShiftSlots, slotRecipes, getSlotKey);
        if (!limitCheck.valid) {
            notify.warning(limitCheck.message);
            setUnsavedSwitchModal((prev) => ({ ...prev, isOpen: false, saving: false }));
            return;
        }
        if (!validateShiftDestinationAllocations()) {
            setUnsavedSwitchModal((prev) => ({ ...prev, isOpen: false, saving: false }));
            return;
        }

        const pending = { ...unsavedSwitchModal };
        setUnsavedSwitchModal((prev) => ({ ...prev, saving: true }));
        try {
            const ok = await saveShiftRecipesInternal();
            if (!ok) {
                setUnsavedSwitchModal((prev) => ({ ...prev, isOpen: false, saving: false }));
                return;
            }
            notify.success('Shift saved as draft.');
            setUnsavedSwitchModal({
                isOpen: false,
                type: 'SHIFT',
                targetValue: null,
                targetWeekNum: null,
                saving: false,
            });
            executePendingSwitch(pending);
        } catch (err) {
            console.error('Failed to save shift recipes before switch:', err);
            notify.error(err?.response?.data?.message || 'Failed to save shift as draft.');
            setUnsavedSwitchModal((prev) => ({ ...prev, saving: false }));
        }
    };

    // Open Confirmation Modal (Submit / Approve / Reject across Shift, Multi-Day, or Whole Plan)
    const openDecisionModal = async (scope, action) => {
        if (checkingApprovalRecipes) return;

        const planLabel = planData?.planCode || `Plan #${passedPlanId}`;
        const dayLabel = activeDay?.dayOfWeekName || 'Day';
        const shiftLabel = activeShift?.mealTypeName || 'Shift';

        if (scope === 'DAYS' && selectedDayIdsForApproval.length === 0) {
            notify.warning('Please select at least one submitted day checkbox on the left.');
            return;
        }

        if (action === 'SEND_FOR_APPROVAL') {
            const limitCheck = validateShiftSlotItemLimits(activeShiftSlots, slotRecipes, getSlotKey);
            if (!limitCheck.valid) {
                notify.warning(limitCheck.message);
                return;
            }
        }

        // At Approval Time, calculate & validate destination allocations and recipes before allowing approval
        if (action === 'APPROVED') {
            if (!validateShiftDestinationAllocations()) {
                return;
            }
            setCheckingApprovalRecipes(true);
            try {
                const validation = await validateMenuPlanApprovalRecipes({
                    scope,
                    activeDay,
                    activeShift,
                    activeShiftSlots,
                    slotRecipes,
                    selectedDayIds: selectedDayIdsForApproval,
                    allDaysList,
                    fetchDayById: (dayId) => getMenuPlanDayById(dayId),
                    getSlotKeyFn: getSlotKey,
                });
                if (!validation.valid) {
                    notify.warning(validation.message);
                    return;
                }
            } finally {
                setCheckingApprovalRecipes(false);
            }
        }

        let title = '';
        let subtitle = '';

        if (action === 'SEND_FOR_APPROVAL') {
            title = 'Send Menuplan for Approval';
            subtitle = planLabel;
        } else if (action === 'APPROVED') {
            if (scope === 'SHIFT') {
                title = `Approve Shift (${shiftLabel})`;
                subtitle = `${planLabel} • ${dayLabel} (${shiftLabel})`;
            } else if (scope === 'DAYS') {
                title = `Approve Selected Days (${selectedDayIdsForApproval.length})`;
                subtitle = `${planLabel} • ${selectedDayIdsForApproval.length} day(s) selected`;
            } else {
                title = 'Approve Whole Menu Plan';
                subtitle = `${planLabel} — All Days & Shifts`;
            }
        } else if (action === 'REJECTED') {
            if (scope === 'SHIFT') {
                title = `Reject Shift (${shiftLabel})`;
                subtitle = `${planLabel} • ${dayLabel} (${shiftLabel})`;
            } else if (scope === 'DAYS') {
                title = `Reject Selected Days (${selectedDayIdsForApproval.length})`;
                subtitle = `${planLabel} • ${selectedDayIdsForApproval.length} day(s) selected`;
            } else {
                title = 'Reject Whole Menu Plan';
                subtitle = `${planLabel} — All Days & Shifts`;
            }
        }

        setDecisionModal({
            isOpen: true,
            scope,
            action,
            title,
            subtitle,
            remarks: '',
            rejectionReason: '',
            submitting: false,
        });
    };

    // Execute API Call Only When OK / Confirm is Clicked
    const handleConfirmDecision = async () => {
        const { scope, action, remarks, rejectionReason } = decisionModal;
        const planIdNum = Number(planData?.id || passedPlanId);

        // Mandatory reason check when rejecting
        if (action === 'REJECTED' && !rejectionReason.trim()) {
            notify.warning('Rejection reason is mandatory.');
            return;
        }

        // Validate destination allocations at confirm time as well for approval
        if (action === 'APPROVED') {
            if (!validateShiftDestinationAllocations()) {
                setDecisionModal((prev) => ({ ...prev, submitting: false }));
                return;
            }
        }

        setDecisionModal((prev) => ({ ...prev, submitting: true }));

        try {
            if (action === 'APPROVED') {
                const validation = await validateMenuPlanApprovalRecipes({
                    scope,
                    activeDay,
                    activeShift,
                    activeShiftSlots,
                    slotRecipes,
                    selectedDayIds: selectedDayIdsForApproval,
                    allDaysList,
                    fetchDayById: (dayId) => getMenuPlanDayById(dayId),
                    getSlotKeyFn: getSlotKey,
                });
                if (!validation.valid) {
                    notify.warning(validation.message);
                    setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
                    return;
                }
            }

            if (scope === 'SHIFT') {
                // If approving shift and recipes are edited, auto-save draft first
                if (action === 'APPROVED') {
                    try {
                        await saveShiftRecipesInternal();
                    } catch (saveErr) {
                        console.warn('Auto-save shift before approval encountered notice:', saveErr);
                    }
                }

                const res = await updateMenuPlanShiftStatus({
                    mealTypeId: [Number(activeShift.mealTypeId)],
                    menuPlanDayId: Number(activeDay.id),
                    menuPlanShiftId: [Number(activeShift.id ?? activeShift.menuPlanShiftId ?? 0)],
                    rejectionReason: action === 'REJECTED' ? rejectionReason.trim() : '',
                    remarks:
                        remarks.trim() || (action === 'APPROVED' ? 'Shift Approved' : 'Shift Rejected'),
                    status: action,
                    userId: currentUserId,
                });

                const updatedPlan = res?.data?.data ?? res?.data;
                if (updatedPlan && updatedPlan.id) {
                    setPlanData(updatedPlan);
                    if (Array.isArray(updatedPlan.days)) {
                        setSelectedDayIdsForApproval((prev) =>
                            prev.filter((id) =>
                                updatedPlan.days.some(
                                    (d) => Number(d.id) === id && ['SEND_FOR_APPROVAL', 'SUBMITTED'].includes((d.status || '').toUpperCase())
                                )
                            )
                        );
                    }
                    await loadDayData(activeDay.id);
                } else {
                    await fetchPlanDetails(planIdNum, activeDay.id);
                }

                setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
            } else if (scope === 'DAYS') {
                const res = await updateMenuPlanDayStatus({
                    menuPlanDayIds: selectedDayIdsForApproval,
                    rejectionReason: action === 'REJECTED' ? rejectionReason.trim() : '',
                    remarks:
                        remarks.trim() ||
                        (action === 'APPROVED'
                            ? `${selectedDayIdsForApproval.length} Day(s) Approved`
                            : `${selectedDayIdsForApproval.length} Day(s) Rejected`),
                    status: action,
                    userId: currentUserId,
                });

                setSelectedDayIdsForApproval([]);
                const updatedPlan = res?.data?.data ?? res?.data;
                if (updatedPlan && updatedPlan.id) {
                    setPlanData(updatedPlan);
                    if (activeDay?.id) {
                        await loadDayData(activeDay.id);
                    }
                } else {
                    await fetchPlanDetails(planIdNum, activeDay?.id);
                }

                setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
            } else {
                await updateMenuPlanStatus({
                    menuPlanId: planIdNum,
                    rejectionReason: action === 'REJECTED' ? rejectionReason.trim() : '',
                    remarks:
                        remarks.trim() ||
                        (action === 'SEND_FOR_APPROVAL'
                            ? 'Sent Menu Plan for Approval'
                            : action === 'APPROVED'
                                ? 'Menu Plan Approved'
                                : 'Menu Plan Rejected'),
                    status: action,
                    userId: currentUserId,
                });

                setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
                if (action === 'SEND_FOR_APPROVAL') {
                    navigate('/production/menu-planning');
                } else {
                    navigate('/production/approve-menu-plan');
                }
            }
        } catch (err) {
            console.error('Failed to update menu plan status:', err);
            setDecisionModal((prev) => ({ ...prev, submitting: false }));
        }
    };

    const planStatusLabel = (planData?.status || 'DRAFT').toUpperCase();
    const isPlanSubmitted = ['SEND_FOR_APPROVAL', 'SUBMITTED', 'APPROVED'].includes(planStatusLabel);

    const activeDayStatusLabel = (activeDay?.status || 'DRAFT').toUpperCase();
    const activeShiftStatusLabel = (
        activeShift?.status ||
        activeDayStatusLabel ||
        'DRAFT'
    ).toUpperCase();
    const canActionActiveShift = ['SEND_FOR_APPROVAL', 'SUBMITTED', 'DRAFT'].includes(activeShiftStatusLabel);

    return (
        <Container>
            <div className="pt-2 pb-12 space-y-4">
                {/* Page Header */}
                <PageHeader
                    title={
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <span>
                                {approvalMode === 'APPROVED'
                                    ? `Approve Menu Plan${planData?.planCode ? ` (${planData.planCode})` : ''}`
                                    : approvalMode === 'REJECTED'
                                        ? `Reject Menu Plan${planData?.planCode ? ` (${planData.planCode})` : ''}`
                                        : planData?.planCode
                                            ? `Menu & Recipe Costing (${planData.planCode})`
                                            : 'Menu & Recipe Costing'}
                            </span>
                            <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClasses(
                                    planStatusLabel
                                )}`}
                            >
                                {planStatusLabel}
                            </span>
                        </div>
                    }
                    description=''
                    actions={
                        <button
                            type="button"
                            onClick={() => {
                                if (passedPlanId) {
                                    navigate(`/production/menu-planning/create?id=${Number(passedPlanId)}`, {
                                        state: {
                                            planId: passedPlanId,
                                            approvalMode,
                                            fromApproval: isApprovalFlow,
                                        },
                                    });
                                } else {
                                    navigate(-1);
                                }
                            }}
                            className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Back
                        </button>
                    }
                />

                {loadingPlan ? (
                    <div className="flex items-center justify-center gap-2 py-20 bg-white border border-[#E7EAF0] rounded-2xl text-slate-500 text-sm">
                        <Loader2 size={18} className="animate-spin text-[#084E92]" />
                        Loading plan schedule and shifts…
                    </div>
                ) : (
                    <>
                        {/* Filter / Parameters Bar */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                            <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                                    Unit
                                </label>
                                <SearchableSelect
                                    name="unit"
                                    value={selectedOrgUnitId}
                                    onChange={(e) => setSelectedOrgUnitId(e.target.value)}
                                    options={units.map((u) => ({
                                        value: String(u.id),
                                        label: u.name || u.companyName,
                                    }))}
                                    placeholder="Select Unit"
                                    disabled={true}
                                    isClearable={false}
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                                    Sub-Unit
                                </label>
                                <SearchableSelect
                                    name="subUnit"
                                    value={subUnitId}
                                    onChange={(e) => setSubUnitId(e.target.value)}
                                    options={filteredSubUnits.map((su) => ({
                                        value: String(su.id),
                                        label: su.name || su.subOutletName,
                                    }))}
                                    placeholder="Select Sub-Unit"
                                    disabled={true}
                                    isClearable={false}
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                                    Shift / Meal Type
                                </label>
                                <Select
                                    value={selectedMealTypeId}
                                    onValueChange={handleSelectShift}
                                    disabled={activeDayShifts.length === 0}
                                >
                                    <SelectTrigger className="h-10 w-full rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium">
                                        <SelectValue placeholder="Select Shift" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {activeDayShifts.map((s) => {
                                            const sStatus = (s.status || '').toUpperCase();
                                            return (
                                                <SelectItem key={s.mealTypeId} value={String(s.mealTypeId)} className="text-xs">
                                                    <span>
                                                        {s.mealTypeName}
                                                        {sStatus && sStatus !== 'DRAFT' ? ` (${sStatus})` : ''}
                                                    </span>
                                                </SelectItem>
                                            );
                                        })}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                                    Meal Structure
                                </label>
                                <div className="h-10 w-full px-3 bg-white border border-[#C3C6D1] rounded-xl flex items-center text-xs font-semibold text-slate-700 truncate">
                                    {activeShift?.mealStructureName || 'No structure mapped'}
                                </div>
                            </div>
                        </div>

                        {/* Horizontal Day Selector Bar */}
                        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-3 shadow-xs space-y-2.5">
                            {(isMultiWeek || (isApprovalFlow && submittedDayIds.length > 0)) && (
                                <div className="flex items-center justify-between gap-2 flex-wrap px-1 pb-2 border-b border-slate-100">
                                    {isMultiWeek ? (
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() => handleSelectWeek(selectedWeek - 1)}
                                                disabled={selectedWeek <= 1}
                                                className="w-7 h-7 rounded-lg border border-[#E7EAF0] bg-white text-slate-600 hover:bg-slate-50 hover:text-[#084E92] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition cursor-pointer"
                                                title="Previous Week"
                                            >
                                                <ChevronLeft size={14} />
                                            </button>

                                            {Array.from({ length: totalWeeksCount }, (_, i) => i + 1).map((w) => {
                                                const startDayNum = (w - 1) * 7 + 1;
                                                const endDayNum = Math.min(w * 7, totalDaysCount);
                                                const dayRangeLabel =
                                                    startDayNum === endDayNum
                                                        ? `Day ${startDayNum}`
                                                        : `Days ${startDayNum}–${endDayNum}`;
                                                const isActiveWeek = selectedWeek === w;

                                                return (
                                                    <button
                                                        key={w}
                                                        type="button"
                                                        onClick={() => handleSelectWeek(w)}
                                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${isActiveWeek
                                                            ? 'bg-[#084E92] text-white border-[#084E92] shadow-2xs'
                                                            : 'bg-slate-50 text-slate-600 border-[#E7EAF0] hover:bg-white hover:text-[#084E92]'
                                                            }`}
                                                    >
                                                        <span>Week {w}</span>
                                                        <span className={isActiveWeek ? 'text-white/80 font-medium' : 'text-slate-400 font-medium'}>
                                                            ({dayRangeLabel})
                                                        </span>
                                                    </button>
                                                );
                                            })}

                                            <button
                                                type="button"
                                                onClick={() => handleSelectWeek(selectedWeek + 1)}
                                                disabled={selectedWeek >= totalWeeksCount}
                                                className="w-7 h-7 rounded-lg border border-[#E7EAF0] bg-white text-slate-600 hover:bg-slate-50 hover:text-[#084E92] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition cursor-pointer"
                                                title="Next Week"
                                            >
                                                <ChevronRight size={14} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div />
                                    )}

                                    {isApprovalFlow && submittedDayIds.length > 0 && (
                                        <div className="flex items-center gap-2 ml-auto">
                                            <button
                                                type="button"
                                                onClick={handleToggleSelectAllDays}
                                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#084E92] hover:underline cursor-pointer bg-transparent border-0 p-0"
                                            >
                                                {selectedDayIdsForApproval.length === submittedDayIds.length ? (
                                                    <CheckSquare size={14} />
                                                ) : (
                                                    <Square size={14} />
                                                )}
                                                <span>
                                                    {selectedDayIdsForApproval.length === submittedDayIds.length
                                                        ? 'Deselect All'
                                                        : 'Select All Submitted'}
                                                </span>
                                            </button>
                                            {selectedDayIdsForApproval.length > 0 && (
                                                <span className="text-[11px] font-bold text-[#084E92] bg-blue-50 px-2 py-0.5 rounded-full">
                                                    {selectedDayIdsForApproval.length} selected
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div
                                className={
                                    visibleDays.length >= 5
                                        ? 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2'
                                        : 'flex items-center gap-2.5 flex-wrap'
                                }
                            >
                                {visibleDays.map((day) => {
                                    const isSelected = day.id === selectedDayId;
                                    const dayStatus = (day.status || '').toUpperCase();
                                    const isDaySubmitted = ['SEND_FOR_APPROVAL', 'SUBMITTED'].includes(dayStatus);
                                    const isChecked = selectedDayIdsForApproval.includes(Number(day.id));
                                    const ymd = String(day.planDate || '').split('T')[0].split('-').map(Number);
                                    const dateObj =
                                        ymd.length === 3 && !ymd.some(Number.isNaN)
                                            ? new Date(ymd[0], ymd[1] - 1, ymd[2])
                                            : new Date(day.planDate);
                                    const isCompactWeek = visibleDays.length >= 5;
                                    const fullDayLabel = day.dayOfWeekName || day.dayOfWeek || '';
                                    const displayDayLabel = isCompactWeek
                                        ? fullDayLabel.slice(0, 3).toUpperCase()
                                        : fullDayLabel;
                                    const formattedDisplay = !isNaN(dateObj.getTime())
                                        ? dateObj.toLocaleDateString('en-US', {
                                            month: 'short',
                                            day: 'numeric',
                                            ...(isCompactWeek ? {} : { year: 'numeric' }),
                                        })
                                        : day.planDate;

                                    return (
                                        <div
                                            key={day.id}
                                            role="button"
                                            tabIndex={0}
                                            title={`${fullDayLabel} — ${formattedDisplay}`}
                                            onClick={() => handleSelectDay(day.id)}
                                            className={`${isCompactWeek ? 'w-full px-2.5 py-2' : 'px-3 py-2'
                                                } rounded-xl border text-left transition-all cursor-pointer ${isSelected
                                                    ? 'bg-[#084E92] text-white border-[#084E92] shadow-xs'
                                                    : 'bg-slate-50/60 hover:bg-white text-slate-700 border-[#E7EAF0] hover:border-slate-300'
                                                }`}
                                        >
                                            {isCompactWeek ? (
                                                <div className="space-y-1 min-w-0">
                                                    <div className="flex items-center justify-between gap-1">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            {isApprovalFlow && isDaySubmitted && (
                                                                <input
                                                                    type="checkbox"
                                                                    checked={isChecked}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    onChange={(e) => toggleDayCheckbox(e, day.id)}
                                                                    className="w-3.5 h-3.5 rounded border-slate-300 accent-[#084E92] cursor-pointer shrink-0"
                                                                    title="Select submitted day for batch approval/rejection"
                                                                />
                                                            )}
                                                            <span className="font-bold text-xs leading-tight">
                                                                {displayDayLabel}
                                                            </span>
                                                        </div>
                                                        {dayStatus && (
                                                            <span
                                                                title={dayStatus}
                                                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 max-w-[68px] truncate ${getStatusBadgeClasses(
                                                                    dayStatus,
                                                                    isSelected
                                                                )}`}
                                                            >
                                                                {dayStatus}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div
                                                        className={`flex items-center gap-1 text-[11px] font-medium ${isSelected ? 'text-white/85' : 'text-slate-500'
                                                            }`}
                                                    >
                                                        <CalendarIcon size={11} className="shrink-0 opacity-80" />
                                                        <span className="truncate">{formattedDisplay}</span>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2.5">
                                                    {isApprovalFlow && isDaySubmitted && (
                                                        <input
                                                            type="checkbox"
                                                            checked={isChecked}
                                                            onClick={(e) => e.stopPropagation()}
                                                            onChange={(e) => toggleDayCheckbox(e, day.id)}
                                                            className="w-3.5 h-3.5 rounded border-slate-300 accent-[#084E92] cursor-pointer shrink-0"
                                                            title="Select submitted day for batch approval/rejection"
                                                        />
                                                    )}

                                                    <div
                                                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${isSelected
                                                            ? 'bg-white/20 text-white'
                                                            : 'bg-white text-slate-500 border border-slate-200/70'
                                                            }`}
                                                    >
                                                        <CalendarIcon size={14} />
                                                    </div>

                                                    <div className="min-w-0">
                                                        <span className="font-bold text-xs block leading-tight whitespace-nowrap">
                                                            {displayDayLabel}
                                                        </span>
                                                        <span
                                                            className={`text-[11px] font-medium block whitespace-nowrap ${isSelected ? 'text-white/80' : 'text-slate-400'
                                                                }`}
                                                        >
                                                            {formattedDisplay}
                                                        </span>
                                                    </div>

                                                    {dayStatus && (
                                                        <span
                                                            className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${getStatusBadgeClasses(
                                                                dayStatus,
                                                                isSelected
                                                            )}`}
                                                        >
                                                            {dayStatus}
                                                        </span>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Full-Width Meal Items Table Container */}
                        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-xs flex flex-col min-w-0">
                            <div className="flex items-center justify-between gap-3 shrink-0 pb-3">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                                        <UtensilsCrossed size={16} />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <h3 className="text-sm font-bold text-slate-900">
                                                {activeDay?.dayOfWeekName || 'Day'} – {activeShift?.mealTypeName || 'Shift'} Meal Items
                                            </h3>
                                        </div>
                                        <p className="text-[11px] text-slate-400">
                                            Structure:{' '}
                                            <strong className="text-slate-700">
                                                {activeShift?.mealStructureName || '—'}
                                            </strong>
                                            {' | '}
                                            Planned PAX:{' '}
                                            <strong className="text-[#084E92]">{activeShift?.plannedPax || 0}</strong>
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setIsAddCategoryModalOpen(true)}
                                        disabled={!activeShift || loadingDaySchedule}
                                        title="Add category to this shift structure (won't affect master structure)"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-[#084E92] hover:bg-blue-100 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                                    >
                                        <Plus size={14} />
                                        Add Category
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setIsDestinationInfoOpen(true)}
                                        title="How Destination Allocation Works"
                                        className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50/70 text-slate-500 hover:text-[#084E92] hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center transition cursor-pointer shrink-0"
                                    >
                                        <Info size={16} />
                                    </button>
                                </div>
                            </div>

                            {/* Day / Shift Rejection Reason Banner if Rejected */}
                            {(activeShiftStatusLabel === 'REJECTED' || activeDayStatusLabel === 'REJECTED') &&
                                (activeShift?.rejectionReason || activeDay?.rejectionReason) && (
                                    <div className="mb-3 shrink-0 flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                                        <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                                        <div>
                                            <span className="font-bold">Rejection Reason: </span>
                                            <span>{activeShift?.rejectionReason || activeDay?.rejectionReason}</span>
                                        </div>
                                    </div>
                                )}

                            {/* Recipe Table — Single Outer Card Border, Full Width */}
                            <div className="max-h-[65vh] overflow-y-auto overflow-x-hidden w-full">
                                {loadingDaySchedule ? (
                                    <div className="flex items-center justify-center gap-2 py-14 text-slate-400 text-xs">
                                        <Loader2 size={16} className="animate-spin text-[#084E92]" />
                                        Loading day schedule…
                                    </div>
                                ) : (
                                    <table className="w-full text-xs table-auto">
                                        <thead className="sticky top-0 z-10">
                                            <tr className="bg-slate-50 border-y border-slate-100 text-slate-400 font-bold uppercase text-[10px] leading-tight">
                                                <th className="py-2.5 px-1.5 text-left">Category</th>
                                                <th className="py-2.5 px-1.5 text-left">Meal Items</th>
                                                <th className="py-2.5 px-1 text-left">Planned Pax</th>
                                                <th className="py-2.5 px-1 text-left">Planned Qty</th>
                                                <th className="py-2.5 px-1 text-left">Allocated Qty</th>
                                                <th className="py-2.5 px-1 text-left">Portion</th>
                                                <th className="py-2.5 px-1 text-left">Cost / Portion (₹)</th>
                                                <th className="py-2.5 px-1 text-left">Rate Source</th>
                                                <th className="py-2.5 px-1.5 text-center">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {activeShiftSlots.length === 0 ? (
                                                <tr>
                                                    <td colSpan={9} className="py-12 text-center text-slate-400 text-xs">
                                                        No slots configured for this shift.
                                                    </td>
                                                </tr>
                                            ) : (
                                                activeShiftSlots.map((slot) => {
                                                    const slotKey = getSlotKey(slot);
                                                    const recipes = slotRecipes[slotKey] || EMPTY_ARRAY;
                                                    const categoryLabel =
                                                        slot.slotName ||
                                                        slot.kitchenMenuCategoryName ||
                                                        slot.mealSlotName ||
                                                        'Category';
                                                    const slotMinItems = Number(slot.minimumItems) || 0;
                                                    const slotMaxItems = Number(slot.maximumItems) || 0;
                                                    const slotLimitText =
                                                        slotMinItems > 0 || slotMaxItems > 0
                                                            ? [
                                                                  slotMinItems > 0 ? `Min ${slotMinItems}` : null,
                                                                  slotMaxItems > 0 ? `Max ${slotMaxItems}` : null,
                                                              ]
                                                                  .filter(Boolean)
                                                                  .join(' • ')
                                                            : '';
                                                    const canRemoveCustomSlot =
                                                        Boolean(slot.isCustomSlot) && !(Number(slot.daySlotId) > 0);

                                                    if (recipes.length === 0) {
                                                        return (
                                                            <tr
                                                                key={`empty-slot-${slotKey}`}
                                                                className="hover:bg-slate-50/50 bg-slate-50/20"
                                                            >
                                                                <td className="py-2.5 px-1.5">
                                                                    <span className="inline-block max-w-[96px] truncate text-xs font-semibold text-[#084E92]">
                                                                        {categoryLabel}
                                                                    </span>
                                                                    {slotLimitText && (
                                                                        <span className="block text-[10px] text-slate-400">
                                                                            {slotLimitText}
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                <td className="py-2.5 px-1.5 text-slate-400 italic whitespace-nowrap">Not Added</td>
                                                                <td className="py-2.5 px-1 text-slate-400">-</td>
                                                                <td className="py-2.5 px-1 text-slate-400">-</td>
                                                                <td className="py-2.5 px-1 text-slate-400">-</td>
                                                                <td className="py-2.5 px-1 text-slate-400">-</td>
                                                                <td className="py-2.5 px-1 text-slate-400">-</td>
                                                                <td className="py-2.5 px-1 text-slate-400">-</td>
                                                                <td className="py-2.5 px-1.5 text-center">
                                                                    <div className="inline-flex items-center justify-center gap-1">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleOpenAddForSlot(slotKey)}
                                                                            className="p-1.5 text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer inline-flex items-center justify-center"
                                                                            title={`Add recipe for ${categoryLabel}`}
                                                                        >
                                                                            <Plus size={15} />
                                                                        </button>
                                                                        {canRemoveCustomSlot && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleRemoveCustomSlot(slot)}
                                                                                className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition cursor-pointer inline-flex items-center justify-center"
                                                                                title={`Remove added category ${categoryLabel}`}
                                                                            >
                                                                                <Trash2 size={14} />
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    }

                                                    return recipes.map((item) => {
                                                        const isDateSource = REQUIRES_DATE_BASIS.includes(item.rateSource);
                                                        const isExpanded = Boolean(expandedItems[item.rowKey]);
                                                        const itemDestinations = Array.isArray(item.destinations)
                                                            ? item.destinations
                                                            : EMPTY_ARRAY;
                                                        const hasDestinations = itemDestinations.length > 0;
                                                        const allocatedQtySum = itemDestinations.reduce(
                                                            (sum, d) => sum + (Number(d.plannedQty) || 0),
                                                            0
                                                        );

                                                        const itemTotalPax =
                                                            Number(item.actualPax) ||
                                                            Number(item.plannedPax) ||
                                                            Number(activeShift?.plannedPax) ||
                                                            Number(activeShift?.expectedPax) ||
                                                            0;
                                                        const allocatedPaxSum = itemDestinations.reduce(
                                                            (sum, d) => sum + (Number(d.plannedPax) || 0),
                                                            0
                                                        );
                                                        const remainingPax = Math.max(0, itemTotalPax - allocatedPaxSum);

                                                        const itemTotalQty =
                                                            Number(item.totalPlannedQty) || Number(item.plannedQty) || 0;
                                                        const remainingQty = Math.max(
                                                            0,
                                                            Number((itemTotalQty - allocatedQtySum).toFixed(3))
                                                        );

                                                        const itemQtyUnit = extractWeightUnitSymbol(item);

                                                        return (
                                                            <React.Fragment key={item.rowKey}>
                                                                <tr className="hover:bg-slate-50/50">
                                                                    <td className="py-2.5 px-1.5">
                                                                        <span
                                                                            title={item.categoryName || categoryLabel}
                                                                            className="inline-block max-w-[96px] truncate text-xs font-semibold text-[#084E92]"
                                                                        >
                                                                            {item.categoryName || categoryLabel}
                                                                        </span>
                                                                        {slotLimitText && (
                                                                            <span className="block text-[10px] text-slate-400">
                                                                                {slotLimitText}
                                                                            </span>
                                                                        )}
                                                                    </td>

                                                                    <td className="py-2.5 px-1.5">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleToggleItemExpand(slotKey, item)}
                                                                            className="group flex items-center gap-1.5 text-left bg-transparent border-0 p-0 cursor-pointer focus:outline-none min-w-0"
                                                                            title="Click to toggle Destination Allocation"
                                                                        >
                                                                            <MenuItemThumbnail
                                                                                src={item.imageUrl}
                                                                                alt={item.itemName}
                                                                            />
                                                                            <div className="flex items-center gap-1 min-w-0">
                                                                                <span
                                                                                    title={item.itemName}
                                                                                    className="font-bold text-slate-900 text-xs leading-snug line-clamp-2 group-hover:text-[#084E92] transition-colors"
                                                                                >
                                                                                    {item.itemName}
                                                                                </span>
                                                                                <span className="text-slate-400 group-hover:text-[#084E92] transition-colors shrink-0">
                                                                                    {isExpanded ? (
                                                                                        <ChevronUp size={13} />
                                                                                    ) : (
                                                                                        <ChevronDown size={13} />
                                                                                    )}
                                                                                </span>
                                                                            </div>
                                                                        </button>
                                                                    </td>

                                                                    <td className="py-2.5 px-1">
                                                                        <input
                                                                            type="text"
                                                                            inputMode="decimal"
                                                                            value={item.actualPax ?? ''}
                                                                            onChange={(e) =>
                                                                                handleActualPaxChange(slotKey, item.rowKey, e.target.value, item)
                                                                            }
                                                                            placeholder="0"
                                                                            className="w-11 h-7 px-1 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                                                                        />
                                                                    </td>

                                                                    {/* Total Planned Quantity (Editable) */}
                                                                    <td className="py-2.5 px-1">
                                                                        <div className="flex items-center gap-1 whitespace-nowrap">
                                                                            <input
                                                                                type="text"
                                                                                inputMode="decimal"
                                                                                value={item.totalPlannedQty ?? ''}
                                                                                onChange={(e) =>
                                                                                    handleTotalPlannedQtyChange(
                                                                                        slotKey,
                                                                                        item.rowKey,
                                                                                        e.target.value,
                                                                                        item
                                                                                    )
                                                                                }
                                                                                placeholder="0"
                                                                                className="w-11 h-7 px-1 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                                                                            />
                                                                            <span className="text-[11px] font-medium text-slate-600 shrink-0">
                                                                                {itemQtyUnit}
                                                                            </span>
                                                                        </div>
                                                                    </td>



                                                                    {/* Allocated Quantity (Sum of selected destinations' plannedQty) */}
                                                                    <td className="py-2.5 px-1 whitespace-nowrap">
                                                                        <span className="text-xs font-bold text-slate-800">
                                                                            {Number.isInteger(allocatedQtySum)
                                                                                ? allocatedQtySum
                                                                                : allocatedQtySum.toFixed(2)}{' '}
                                                                            {itemQtyUnit}
                                                                        </span>
                                                                    </td>

                                                                    <td className="py-2.5 px-1">
                                                                        <div className="flex items-center gap-1 whitespace-nowrap">
                                                                            <input
                                                                                type="text"
                                                                                inputMode="decimal"
                                                                                value={item.portionQuantity ?? ''}
                                                                                onChange={(e) =>
                                                                                    handlePortionQuantityChange(
                                                                                        slotKey,
                                                                                        item.rowKey,
                                                                                        e.target.value,
                                                                                        item
                                                                                    )
                                                                                }
                                                                                placeholder="0"
                                                                                className="w-11 h-7 px-1 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                                                                            />
                                                                            <span className="text-[11px] font-medium text-slate-600 shrink-0">
                                                                                {getShortUnit(
                                                                                    item.perPersonConsumptionUnitSymbol ||
                                                                                    item.portionUnitSymbol ||
                                                                                    item.portionUnitName ||
                                                                                    'g'
                                                                                )}
                                                                            </span>
                                                                        </div>
                                                                    </td>

                                                                    <td className="py-2.5 px-1 whitespace-nowrap">
                                                                        <span className="inline-block px-1.5 py-1 text-[11px] font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg">
                                                                            ₹{Number(item.costPerPortion || 0).toFixed(2)}
                                                                        </span>
                                                                    </td>

                                                                    <td className="py-2.5 px-1">
                                                                        <div className="flex flex-col gap-1 w-[116px]">
                                                                            <Select
                                                                                value={item.rateSource || 'LAST_PURCHASE'}
                                                                                onValueChange={(val) =>
                                                                                    handleRateSourceChange(slotKey, item.rowKey, val, item)
                                                                                }
                                                                            >
                                                                                <SelectTrigger className="h-7 w-full px-1.5 text-[11px] rounded-lg border-slate-200 bg-white">
                                                                                    <SelectValue placeholder="Source" />
                                                                                </SelectTrigger>
                                                                                <SelectContent>
                                                                                    {PRICING_BASIS_OPTIONS.map((opt) => (
                                                                                        <SelectItem
                                                                                            key={opt.value}
                                                                                            value={opt.value}
                                                                                            className="text-xs"
                                                                                        >
                                                                                            {opt.label}
                                                                                        </SelectItem>
                                                                                    ))}
                                                                                </SelectContent>
                                                                            </Select>

                                                                            {isDateSource && (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleOpenRateDateModal(slotKey, item)}
                                                                                    className={`inline-flex items-center justify-between gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border transition text-left w-full cursor-pointer ${item.rateFromDate
                                                                                        ? 'bg-blue-50 text-[#084E92] border-blue-200'
                                                                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                                                                        }`}
                                                                                >
                                                                                    <div className="flex items-center gap-1 truncate min-w-0">
                                                                                        <CalendarIcon size={10} className="shrink-0" />
                                                                                        <span className="truncate">
                                                                                            {item.rateFromDate
                                                                                                ? `${formatDateDisplay(
                                                                                                    item.rateFromDate
                                                                                                )} - ${formatDateDisplay(item.rateToDate) || 'Today'
                                                                                                }`
                                                                                                : 'Set Dates *'}
                                                                                        </span>
                                                                                    </div>
                                                                                    <Pencil size={9} className="shrink-0 opacity-70" />
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    </td>

                                                                    <td className="py-2.5 px-1.5">
                                                                        <div className="flex items-center justify-center gap-0.5 shrink-0">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleOpenEditForSlot(slotKey, item)}
                                                                                className="p-1 text-slate-500 hover:text-[#084E92] hover:bg-blue-50 rounded transition cursor-pointer shrink-0"
                                                                                title="Edit Recipe in Slot"
                                                                            >
                                                                                <Pencil size={14} />
                                                                            </button>

                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setSelectedSnapshotItem(item)}
                                                                                className="p-1 text-slate-500 hover:text-[#084E92] hover:bg-blue-50 rounded transition cursor-pointer shrink-0"
                                                                                title="View Recipe Snapshot"
                                                                            >
                                                                                <Eye size={14} />
                                                                            </button>

                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleRemoveItem(slotKey, item.rowKey)}
                                                                                className="p-1 text-red-400 hover:text-red-700 hover:bg-rose-50 rounded transition cursor-pointer shrink-0"
                                                                                title="Delete Item"
                                                                            >
                                                                                <Trash2 size={14} />
                                                                            </button>
                                                                        </div>
                                                                    </td>
                                                                </tr>

                                                                {/* Collapsible Destination Allocation Section */}
                                                                {isExpanded && (
                                                                    <tr className="bg-slate-50/40">
                                                                        <td colSpan={9} className="px-3 py-2.5">
                                                                            <div className="bg-white border border-blue-100 rounded-xl overflow-hidden shadow-2xs">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleToggleItemExpand(slotKey, item)}
                                                                                    className="w-full flex items-center justify-between px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 text-left cursor-pointer"
                                                                                >
                                                                                    <div className="flex items-center gap-3 flex-wrap">
                                                                                        <span className="text-xs font-bold text-slate-800">
                                                                                            Destination Allocation
                                                                                        </span>

                                                                                        {hasDestinations && (
                                                                                            <div className="flex items-center gap-2.5 text-xs font-medium flex-wrap">
                                                                                                <div
                                                                                                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border shadow-2xs ${allocatedPaxSum > itemTotalPax && itemTotalPax > 0
                                                                                                        ? 'border-rose-300 text-rose-700 bg-rose-50/70'
                                                                                                        : 'border-slate-200 text-slate-600'
                                                                                                        }`}
                                                                                                >
                                                                                                    <span className="text-[11px] font-bold uppercase text-slate-400">
                                                                                                        PAX
                                                                                                    </span>
                                                                                                    <span className="font-bold text-slate-900">
                                                                                                        {allocatedPaxSum} / {itemTotalPax || 0}
                                                                                                    </span>
                                                                                                    <span
                                                                                                        className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${allocatedPaxSum > itemTotalPax && itemTotalPax > 0
                                                                                                            ? 'bg-rose-100 text-rose-700'
                                                                                                            : 'bg-blue-50 text-[#084E92]'
                                                                                                            }`}
                                                                                                    >
                                                                                                        Rem: {remainingPax}
                                                                                                    </span>
                                                                                                </div>
                                                                                                <div
                                                                                                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border shadow-2xs ${allocatedQtySum > itemTotalQty && itemTotalQty > 0
                                                                                                        ? 'border-rose-300 text-rose-700 bg-rose-50/70'
                                                                                                        : 'border-slate-200 text-slate-600'
                                                                                                        }`}
                                                                                                >
                                                                                                    <span className="text-[11px] font-bold uppercase text-slate-400">
                                                                                                        Qty
                                                                                                    </span>
                                                                                                    <span className="font-bold text-slate-900">
                                                                                                        {Number.isInteger(allocatedQtySum)
                                                                                                            ? allocatedQtySum
                                                                                                            : allocatedQtySum.toFixed(2)}{' '}
                                                                                                        / {itemTotalQty || 0} {itemQtyUnit}
                                                                                                    </span>
                                                                                                    <span
                                                                                                        className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${allocatedQtySum > itemTotalQty && itemTotalQty > 0
                                                                                                            ? 'bg-rose-100 text-rose-700'
                                                                                                            : 'bg-blue-50 text-[#084E92]'
                                                                                                            }`}
                                                                                                    >
                                                                                                        Rem: {remainingQty} {itemQtyUnit}
                                                                                                    </span>
                                                                                                </div>
                                                                                            </div>
                                                                                        )}
                                                                                    </div>
                                                                                    <ChevronUp size={14} className="text-slate-500" />
                                                                                </button>

                                                                                {!hasDestinations ? (
                                                                                    <div className="p-4 text-center text-xs text-slate-400">
                                                                                        No destination allocations for this item.
                                                                                    </div>
                                                                                ) : (
                                                                                    <table className="w-full text-xs table-fixed">
                                                                                        <thead>
                                                                                            <tr className="bg-slate-50/40 border-b border-slate-100 text-slate-400 font-bold uppercase text-[10px]">
                                                                                                <th className="py-2 px-3 text-left w-[30%]">
                                                                                                    DESTINATION UNIT
                                                                                                </th>
                                                                                                <th className="py-2 px-3 text-left w-[22%]">
                                                                                                    SUB UNIT
                                                                                                </th>
                                                                                                <th className="py-2 px-3 text-left w-[18%]">
                                                                                                    PLANNED PAX
                                                                                                </th>
                                                                                                <th className="py-2 px-3 text-left w-[22%]">
                                                                                                    PLANNED QUANTITY
                                                                                                </th>
                                                                                                <th className="py-2 px-3 text-center w-[8%]">
                                                                                                    ACTION
                                                                                                </th>
                                                                                            </tr>
                                                                                        </thead>
                                                                                        <tbody className="divide-y divide-slate-100">
                                                                                            {(() => {
                                                                                                const defaultDestIndex = findDefaultDestinationIndex(itemDestinations);
                                                                                                return itemDestinations.map((dest, destIdx) => {
                                                                                                    const isDefaultDestRow =
                                                                                                        destIdx === defaultDestIndex ||
                                                                                                        itemDestinations.length <= 1;
                                                                                                    return (
                                                                                                        <tr
                                                                                                            key={dest.destKey}
                                                                                                            className="transition-colors hover:bg-slate-50/50 bg-white"
                                                                                                        >
                                                                                                            <td className="py-2 px-3 font-bold text-slate-900 truncate">
                                                                                                                {dest.unitName}
                                                                                                            </td>

                                                                                                            <td className="py-2 px-3 text-slate-500 truncate">
                                                                                                                {dest.subUnitName || '—'}
                                                                                                            </td>

                                                                                                            <td className="py-2 px-3">
                                                                                                                <input
                                                                                                                    type="text"
                                                                                                                    inputMode="numeric"
                                                                                                                    disabled={isDefaultDestRow}
                                                                                                                    value={dest.plannedPax}
                                                                                                                    onChange={(e) =>
                                                                                                                        handleDestinationInputChange(
                                                                                                                            slotKey,
                                                                                                                            item.rowKey,
                                                                                                                            item,
                                                                                                                            dest,
                                                                                                                            'plannedPax',
                                                                                                                            e.target.value
                                                                                                                        )
                                                                                                                    }
                                                                                                                    title={
                                                                                                                        isDefaultDestRow
                                                                                                                            ? 'Default unit planned PAX is auto-calculated (Total Planned PAX minus sum of other units)'
                                                                                                                            : undefined
                                                                                                                    }
                                                                                                                    placeholder="0"
                                                                                                                    className="w-24 h-8 px-2.5 text-xs font-semibold text-slate-800 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed focus:outline-none focus:border-[#084E92]"
                                                                                                                />
                                                                                                            </td>

                                                                                                            <td className="py-2 px-3">
                                                                                                                <div className="flex items-center gap-1.5">
                                                                                                                    <input
                                                                                                                        type="text"
                                                                                                                        inputMode="decimal"
                                                                                                                        value={dest.plannedQty}
                                                                                                                        onChange={(e) =>
                                                                                                                            handleDestinationInputChange(
                                                                                                                                slotKey,
                                                                                                                                item.rowKey,
                                                                                                                                item,
                                                                                                                                dest,
                                                                                                                                'plannedQty',
                                                                                                                                e.target.value
                                                                                                                            )
                                                                                                                        }
                                                                                                                        placeholder="0"
                                                                                                                        className="w-20 h-8 px-2.5 text-xs font-bold text-slate-900 rounded-lg border border-slate-200 bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#084E92]"
                                                                                                                    />
                                                                                                                    <span className="text-xs font-medium text-slate-600">
                                                                                                                        {itemQtyUnit}
                                                                                                                    </span>
                                                                                                                    {dest.loadingCost && (
                                                                                                                        <Loader2
                                                                                                                            size={12}
                                                                                                                            className="animate-spin text-[#084E92]"
                                                                                                                        />
                                                                                                                    )}
                                                                                                                </div>
                                                                                                            </td>

                                                                                                            <td className="py-2 px-3 text-center">
                                                                                                                <button
                                                                                                                    type="button"
                                                                                                                    disabled={isDefaultDestRow}
                                                                                                                    onClick={() =>
                                                                                                                        handleRemoveDestination(
                                                                                                                            slotKey,
                                                                                                                            item.rowKey,
                                                                                                                            dest.destKey
                                                                                                                        )
                                                                                                                    }
                                                                                                                    className={`p-1 rounded-md transition ${isDefaultDestRow
                                                                                                                        ? 'text-slate-300 cursor-not-allowed'
                                                                                                                        : 'text-red-300 hover:text-red-700 cursor-pointer hover:bg-rose-50'
                                                                                                                        }`}
                                                                                                                    title={
                                                                                                                        isDefaultDestRow
                                                                                                                            ? 'Default destination for this menu plan cannot be deleted'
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
                                                                        </td>
                                                                    </tr>
                                                                )}
                                                            </React.Fragment>
                                                        );
                                                    });
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                )}
                            </div>

                            {/* Shift Card Footer */}
                            <div className="mt-4 flex items-center justify-end gap-2.5 pt-3.5 border-t border-slate-100">
                                <button
                                    type="button"
                                    disabled={savingShift || loadingDaySchedule}
                                    onClick={handleSaveShiftDraft}
                                    className="px-5 py-2 text-xs font-semibold cursor-pointer rounded-xl border border-[#C3C6D1] bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-400 transition disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2 justify-center shadow-2xs"
                                >
                                    {savingShift ? (
                                        <>
                                            <Loader2 size={14} className="animate-spin text-[#084E92]" />
                                            Saving Shift...
                                        </>
                                    ) : (
                                        <>
                                            <RefreshCw size={14} className="text-[#084E92]" />
                                            Save Shift (Draft)
                                        </>
                                    )}
                                </button>

                                {isApprovalFlow && (
                                    canActionActiveShift ? (
                                        approvalMode === 'REJECTED' ? (
                                            <button
                                                type="button"
                                                disabled={!activeShift || loadingDaySchedule}
                                                onClick={() => openDecisionModal('SHIFT', 'REJECTED')}
                                                className="px-5 py-2 text-xs font-semibold cursor-pointer rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 transition disabled:opacity-60 flex items-center gap-1.5"
                                            >
                                                <XCircle size={14} />
                                                Reject {activeShift?.mealTypeName || 'Shift'}
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={!activeShift || loadingDaySchedule || checkingApprovalRecipes}
                                                onClick={() => openDecisionModal('SHIFT', 'APPROVED')}
                                                className="px-5 py-2 text-xs font-semibold cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-60 flex items-center gap-1.5"
                                            >
                                                <CheckCircle2 size={14} />
                                                Approve {activeShift?.mealTypeName || ''} Shift
                                            </button>
                                        )
                                    ) : (
                                        <span
                                            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border ${getStatusBadgeClasses(
                                                activeShiftStatusLabel
                                            )}`}
                                        >
                                            {activeShiftStatusLabel === 'APPROVED' ? (
                                                <CheckCircle2 size={14} />
                                            ) : activeShiftStatusLabel === 'REJECTED' ? (
                                                <XCircle size={14} />
                                            ) : null}
                                            {activeShift?.mealTypeName || 'Shift'} is {activeShiftStatusLabel}
                                        </span>
                                    )
                                )}
                            </div>
                        </div>

                        {/* Bottom Summary Bar */}
                        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                            <div className="flex flex-wrap items-center gap-6">
                                <div>
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block">
                                        Costing Summary
                                    </span>
                                    <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 mt-0.5">
                                        <div className="flex items-baseline gap-1.5">
                                            <span className="text-xs text-slate-600 font-medium">Total Meal Cost:</span>
                                            <span className="text-xl font-black text-slate-900">
                                                ₹{totalRecipesCost.toFixed(2)}
                                            </span>
                                        </div>
                                        <div className="flex items-baseline gap-1.5">
                                            <span className="text-xs text-slate-500 font-medium">Food Cost / Meal:</span>
                                            <span className="text-sm font-bold text-slate-700">
                                                ₹{totalMealCost.toFixed(2)}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {/* <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                                    <CheckCircle size={14} className="text-emerald-600" />
                                    All menu items have valid rates.
                                </div> */}
                            </div>

                            {/* Action Buttons on Bottom Right */}
                            <div className="flex flex-wrap items-center gap-2.5 justify-end">
                                {isApprovalFlow ? (
                                    approvalMode === 'REJECTED' ? (
                                        <>
                                            {selectedDayIdsForApproval.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => openDecisionModal('DAYS', 'REJECTED')}
                                                    className="px-4 py-2.5 text-xs font-semibold cursor-pointer rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 transition flex items-center gap-1.5"
                                                >
                                                    <XCircle size={14} />
                                                    Reject Selected Days ({selectedDayIdsForApproval.length})
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => openDecisionModal('PLAN', 'REJECTED')}
                                                className="px-6 py-2.5 text-xs font-semibold cursor-pointer rounded-xl bg-rose-600 text-white hover:bg-rose-700 transition flex items-center gap-1.5 shadow-xs"
                                            >
                                                <XCircle size={14} />
                                                Reject Menuplan
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            {selectedDayIdsForApproval.length > 0 && (
                                                <button
                                                    type="button"
                                                    disabled={checkingApprovalRecipes}
                                                    onClick={() => openDecisionModal('DAYS', 'APPROVED')}
                                                    className="px-4 py-2.5 text-xs font-semibold cursor-pointer rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-60 flex items-center gap-1.5"
                                                >
                                                    <CheckCircle2 size={14} />
                                                    Approve Selected Days ({selectedDayIdsForApproval.length})
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                disabled={checkingApprovalRecipes}
                                                onClick={() => openDecisionModal('PLAN', 'APPROVED')}
                                                className="px-6 py-2.5 text-xs font-semibold cursor-pointer rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition disabled:opacity-60 flex items-center gap-1.5 shadow-xs"
                                            >
                                                <CheckCircle2 size={14} />
                                                Approve Menuplan
                                            </button>
                                        </>
                                    )
                                ) : (
                                    <button
                                        type="button"
                                        disabled={isPlanSubmitted}
                                        onClick={() => openDecisionModal('PLAN', 'SEND_FOR_APPROVAL')}
                                        className="px-6 py-2.5 text-xs font-semibold cursor-pointer rounded-xl bg-[#084E92] text-white hover:bg-[#063c70] transition disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2 justify-center shadow-xs"
                                    >
                                        <Send size={14} />
                                        {isPlanSubmitted ? 'Sent for Approval' : 'Send Menuplan for Approval'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </>
                )}

                {/* Decision / Send for Approval Confirmation Modal */}
                {decisionModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
                        <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md overflow-hidden">
                            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                                <div className="flex items-center gap-2.5">
                                    <div
                                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${decisionModal.action === 'REJECTED'
                                            ? 'bg-rose-50 text-rose-600'
                                            : decisionModal.action === 'APPROVED'
                                                ? 'bg-emerald-50 text-emerald-600'
                                                : 'bg-blue-50 text-[#084E92]'
                                            }`}
                                    >
                                        {decisionModal.action === 'REJECTED' ? (
                                            <XCircle size={16} />
                                        ) : decisionModal.action === 'APPROVED' ? (
                                            <CheckCircle2 size={16} />
                                        ) : (
                                            <Send size={16} />
                                        )}
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-bold text-slate-900">{decisionModal.title}</h3>
                                        <p className="text-[11px] text-slate-400">{decisionModal.subtitle}</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={decisionModal.submitting}
                                    onClick={() =>
                                        setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }))
                                    }
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                                >
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-5 space-y-3.5">
                                {decisionModal.action === 'REJECTED' ? (
                                    <div>
                                        <label className="text-xs font-semibold text-slate-700 block mb-1">
                                            Rejection Reason <span className="text-rose-500">*</span>
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={decisionModal.rejectionReason}
                                            onChange={(e) =>
                                                setDecisionModal((prev) => ({
                                                    ...prev,
                                                    rejectionReason: e.target.value,
                                                }))
                                            }
                                            placeholder="Enter mandatory reason for rejection..."
                                            className="w-full p-3 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-rose-500 resize-none"
                                            autoFocus
                                        />
                                    </div>
                                ) : decisionModal.action === 'SEND_FOR_APPROVAL' ? (
                                    <p className="text-xs text-slate-600 leading-relaxed">
                                        Whole plan{' '}
                                        <strong className="text-slate-900">
                                            {planData?.planCode || `#${passedPlanId}`}
                                        </strong>{' '}
                                        will be sent for approval. Once submitted, you will not be able to edit recipes
                                        unless it is rejected. Do you want to continue?
                                    </p>
                                ) : (
                                    <p className="text-xs text-slate-600 leading-relaxed">
                                        Are you sure you want to approve{' '}
                                        <strong className="text-slate-900">{decisionModal.subtitle}</strong>?
                                    </p>
                                )}
                            </div>

                            <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                                <button
                                    type="button"
                                    disabled={decisionModal.submitting}
                                    onClick={() =>
                                        setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }))
                                    }
                                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={decisionModal.submitting}
                                    onClick={handleConfirmDecision}
                                    className={`px-5 py-2 text-xs font-semibold text-white rounded-xl transition shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-60 ${decisionModal.action === 'REJECTED'
                                        ? 'bg-rose-600 hover:bg-rose-700'
                                        : decisionModal.action === 'APPROVED'
                                            ? 'bg-emerald-600 hover:bg-emerald-700'
                                            : 'bg-[#084E92] hover:bg-[#063c70]'
                                        }`}
                                >
                                    {decisionModal.submitting ? (
                                        <>
                                            <Loader2 size={13} className="animate-spin" />
                                            Processing...
                                        </>
                                    ) : decisionModal.action === 'REJECTED' ? (
                                        <>
                                            <XCircle size={13} />
                                            Confirm Reject
                                        </>
                                    ) : decisionModal.action === 'APPROVED' ? (
                                        <>
                                            <CheckCircle2 size={13} />
                                            Confirm Approve
                                        </>
                                    ) : (
                                        <>
                                            <Send size={13} />
                                            OK
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Rate Date Range Centered Modal */}
                {rateDateModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
                        <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-sm overflow-hidden">
                            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                                        <CalendarIcon size={16} />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-bold text-slate-900">Rate Calculation Range</h3>
                                        <p className="text-[11px] text-slate-400 truncate max-w-55">
                                            {rateDateModal.item?.itemName || 'Item'}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={handleCancelRateDates}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                                >
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-5 space-y-3.5">
                                <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-2.5 flex items-start gap-2 text-[11px] text-[#084E92]">
                                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                                    <span>
                                        Selected basis:{' '}
                                        <strong>
                                            {PRICING_BASIS_OPTIONS.find((o) => o.value === rateDateModal.newSource)?.label}
                                        </strong>
                                        . Provide dates to fetch rates.
                                    </span>
                                </div>

                                <div>
                                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                                        From Date <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="date"
                                        value={rateDateModal.fromDate}
                                        onChange={(e) =>
                                            setRateDateModal((prev) => ({ ...prev, fromDate: e.target.value }))
                                        }
                                        className="w-full h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                                        autoFocus
                                    />
                                </div>

                                <div>
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="text-xs font-semibold text-slate-700">To Date</label>
                                        <span className="text-[10px] text-slate-400">Defaults to today</span>
                                    </div>
                                    <input
                                        type="date"
                                        value={rateDateModal.toDate}
                                        onChange={(e) =>
                                            setRateDateModal((prev) => ({ ...prev, toDate: e.target.value }))
                                        }
                                        className="w-full h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={handleCancelRateDates}
                                    className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmRateDates}
                                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063d73] rounded-xl transition shadow-xs cursor-pointer"
                                >
                                    Apply & Recalculate
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Unsaved Shift Data Modal */}
                {unsavedSwitchModal.isOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
                        <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md overflow-hidden">
                            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                                        <AlertTriangle size={18} />
                                    </div>
                                    <h3 className="text-sm font-bold text-slate-900">
                                        Unsaved Shift Changes
                                    </h3>
                                </div>
                                <button
                                    type="button"
                                    disabled={unsavedSwitchModal.saving}
                                    onClick={() =>
                                        setUnsavedSwitchModal((prev) => ({
                                            ...prev,
                                            isOpen: false,
                                        }))
                                    }
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                                >
                                    <X size={16} />
                                </button>
                            </div>

                            <div className="p-5 text-xs text-slate-600 leading-relaxed">
                                Your data is not saved. It will be lost if not saved as draft.
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                                <button
                                    type="button"
                                    disabled={unsavedSwitchModal.saving}
                                    onClick={handleContinueWithoutSave}
                                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition cursor-pointer disabled:opacity-50"
                                >
                                    Continue without Save
                                </button>
                                <button
                                    type="button"
                                    disabled={unsavedSwitchModal.saving}
                                    onClick={handleSaveDraftAndContinue}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063d73] rounded-xl transition shadow-xs cursor-pointer disabled:opacity-60"
                                >
                                    {unsavedSwitchModal.saving && (
                                        <Loader2 size={13} className="animate-spin" />
                                    )}
                                    {unsavedSwitchModal.saving ? 'Saving...' : 'Save Draft'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                <AddKitchenItemModal
                    isOpen={isAddModalOpen}
                    onClose={() => setIsAddModalOpen(false)}
                    onSaveSlotRecipes={handleSaveSlotRecipes}
                    slots={activeShiftSlots}
                    unitId={selectedOrgUnitId}
                    subUnitId={subUnitId}
                    activeShift={activeShift}
                    activeDay={activeDay}
                    preselectedSlotDetailId={modalPreselectedSlotId}
                    initialSelectedMenuItemIds={modalInitialItemIds}
                    initialSelectedItems={modalInitialSelectedItems}
                    mode={modalMode}
                    excludeMenuItemIds={modalExcludeItemIds}
                    existingSlotItemCount={(slotRecipes[modalPreselectedSlotId] || EMPTY_ARRAY).length}
                />

                <AddStructureCategoryModal
                    isOpen={isAddCategoryModalOpen}
                    onClose={() => setIsAddCategoryModalOpen(false)}
                    onConfirm={handleAddCategorySlot}
                    shiftLabel={activeShift?.mealTypeName || ''}
                    structureName={activeShift?.mealStructureName || ''}
                    existingSlots={activeShiftSlots}
                />

                <RightDrawerRecipeSnapshot
                    isOpen={Boolean(selectedSnapshotItem)}
                    onClose={() => setSelectedSnapshotItem(null)}
                    item={activeSnapshotItem}
                    unitId={selectedOrgUnitId}
                    subUnitId={subUnitId}
                    unitName={currentUnitName}
                    subUnitName={currentSubUnitName}
                    targetPax={
                        Number(activeSnapshotItem?.actualPax) ||
                        Number(activeSnapshotItem?.plannedPax) ||
                        Number(activeShift?.plannedPax) ||
                        Number(activeShift?.expectedPax) ||
                        1
                    }
                    onCostingCalculated={handleCostingCalculatedFromSidebar}
                    onUpdateRecipeRawMaterials={handleUpdateRecipeRawMaterials}
                    showBrand
                    onUpdateRawMaterialBrand={handleUpdateRawMaterialBrand}
                    onTargetPaxChange={(val) => {
                        if (!activeSnapshotItem) return;
                        const matchSlotKey = Object.keys(slotRecipesRef.current || {}).find((sKey) =>
                            (slotRecipesRef.current[sKey] || []).some(
                                (it) => it.rowKey === activeSnapshotItem.rowKey
                            )
                        );
                        if (matchSlotKey) {
                            handleActualPaxChange(
                                matchSlotKey,
                                activeSnapshotItem.rowKey,
                                val,
                                activeSnapshotItem
                            );
                        }
                    }}
                    menuPlanContext={{
                        dayId: Number(activeDay?.id) || 0,
                        shiftId: Number(activeShift?.id ?? activeShift?.menuPlanShiftId) || 0,
                        mealTypeId: Number(activeShift?.mealTypeId) || 0,
                    }}
                />

                {isDestinationInfoOpen && (
                    <div
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150"
                        onClick={() => setIsDestinationInfoOpen(false)}
                    >
                        <div
                            className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md overflow-hidden"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                                        <Info size={16} />
                                    </div>
                                    <h3 className="text-sm font-bold text-slate-900">
                                        How Destination Allocation Works
                                    </h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsDestinationInfoOpen(false)}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                            <div className="p-5 space-y-2.5 text-xs text-slate-600 leading-relaxed">
                                <ol className="space-y-2 list-decimal pl-4">
                                    <li>
                                        Click any <strong>Meal Item</strong> row to expand its mapped destination Units and sub-units.
                                    </li>
                                    <li>
                                        Enter <strong>Planned PAX</strong> or <strong>Planned Quantity</strong> for each destination — the counterpart value auto-calculates using the recipe&apos;s portion size.
                                    </li>
                                    <li>
                                        Total allocated PAX and Quantity cannot exceed the item&apos;s <strong>Actual PAX</strong> and <strong>Planned Qty</strong>.
                                    </li>
                                    <li>
                                        Allocated quantities sum automatically in the <strong>Allocated Qty</strong> column.
                                    </li>
                                </ol>
                            </div>
                            <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex justify-end">
                                <button
                                    type="button"
                                    onClick={() => setIsDestinationInfoOpen(false)}
                                    className="px-4 py-1.5 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063d73] rounded-xl transition cursor-pointer"
                                >
                                    Got it
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </Container>
    );
};

export default MenuRecipeCosting;