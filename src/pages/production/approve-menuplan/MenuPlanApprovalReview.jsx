import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar as CalendarIcon,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coffee,
  Eye,
  Info,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Square,
  Trash2,
  Truck,
  Utensils,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import { useOrgScope } from '@/hooks/useOrgScope';
import { usePagePermissions } from '@/utils/permissions';
import SearchableSelect from '@/utils/SearchableSelect';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { notify } from '@/utils/toast';
import {
  calculatePortion,
  getMealStructureById,
  getMenuPlanById,
  getMenuPlanDayById,
  getRecipeCosting,
  saveOrUpdateMenuPlan,
  saveShiftRecipes,
  updateMenuPlanDayStatus,
  updateMenuPlanShiftStatus,
  updateMenuPlanStatus,
} from '@/services/apiServices';
import AddShiftModal from '../menu-planning/AddShiftModal';
import AddDestinationModal from '../menu-planning/AddDestinationModal';
import MealStructurePreviewModal from '../menu-planning/MealStructurePreviewModal';
import MenuPlanConfirmModal from '../menu-planning/MenuPlanConfirmModal';
import AddKitchenItemModal from '../menu-planning/AddKitchenItemModal';
import AddStructureCategoryModal from '../menu-planning/AddStructureCategoryModal';
import RightDrawerRecipeSnapshot from '../menu-planning/RightDrawerRecipeSnapshot';
import {
  PRICING_BASIS_OPTIONS,
  REQUIRES_DATE_BASIS,
  buildRawMaterialBrandMap,
  buildShiftSlotSaveEntry,
  buildShiftSnapshot,
  extractCalculatedPortionPatch,
  extractPortionUnitId,
  extractWeightUnitId,
  extractWeightUnitSymbol,
  formatDateDisplay,
  formatDisplayTime,
  formatForBackend,
  getItemTotalRecipeCost,
  getShortUnit,
  getSlotKey,
  getStatusBadgeClasses,
  getSubUnitDisplayName,
  getTodayDateString,
  getUnitDisplayName,
  mapCaptainRecipes,
  mapRawMaterials,
  mergeShiftSlotsWithItemsAndCustom,
  normalizeToIsoDate,
  parsePortion,
  resolveItemImage,
  resolveRawMaterialUnitIdBySymbol,
  setRawMaterialBrand,
  validateMenuPlanApprovalRecipes,
  validateShiftSlotItemLimits,
} from '../menu-planning/menuPlanUtils';

const EMPTY_ARRAY = [];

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

const MenuPlanApprovalReviewContent = () => {
  const { id: paramId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const passedPlanId =
    paramId || location.state?.menuPlanId || location.state?.planId || null;
  const approvalMode = location.state?.approvalMode || 'APPROVED';

  const currentOrgId = Number(localStorage.getItem('organizationId') || 18);
  const currentUserId = Number(localStorage.getItem('userId') || 1);

  const {
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
    effectiveOutletId,
  } = useOrgScope();

  const units = useMemo(() => {
    return scopeOutlets && scopeOutlets.length > 0
      ? scopeOutlets
      : scopeUnits || EMPTY_ARRAY;
  }, [scopeOutlets, scopeUnits]);

  const subUnits = useMemo(() => {
    return scopeSubOutlets || EMPTY_ARRAY;
  }, [scopeSubOutlets]);

  const unitsRef = useRef(units);
  unitsRef.current = units;
  const subUnitsRef = useRef(subUnits);
  subUnitsRef.current = subUnits;

  // Core plan metadata & schedule configuration (all-in-one screen)
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [savingPlanConfig, setSavingPlanConfig] = useState(false);
  const [planData, setPlanData] = useState(null);
  const [menuPlanId, setMenuPlanId] = useState(
    passedPlanId ? Number(passedPlanId) : 0
  );
  const [selectedOrgUnitId, setSelectedOrgUnitId] = useState('');
  const [subUnitId, setSubUnitId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [mealDemandRows, setMealDemandRows] = useState([]);
  const [destinationRows, setDestinationRows] = useState([]);
  const initialConfigSnapshotRef = useRef(null);

  // Shifts / Destinations / Preview / Confirmation modals
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [editingShiftIndex, setEditingShiftIndex] = useState(null);
  const [isDestinationModalOpen, setIsDestinationModalOpen] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [loadingStructure, setLoadingStructure] = useState(false);
  const [previewStructureData, setPreviewStructureData] = useState(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [confirmData, setConfirmData] = useState(null);
  const [isConfirmSubmitting, setIsConfirmSubmitting] = useState(false);

  // Day, Week & Shift Review / Recipe Costing state
  const [loadingDaySchedule, setLoadingDaySchedule] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [selectedDayId, setSelectedDayId] = useState(null);
  const [selectedDayIdsForApproval, setSelectedDayIdsForApproval] = useState([]);
  const [activeDayData, setActiveDayData] = useState(null);
  const [selectedMealTypeId, setSelectedMealTypeId] = useState('');
  const [slotRecipes, setSlotRecipes] = useState({});
  const [savingShift, setSavingShift] = useState(false);
  const [expandedItems, setExpandedItems] = useState({});
  const [isDestinationInfoOpen, setIsDestinationInfoOpen] = useState(false);

  // Decision Modal (Approve / Reject Plan, Days, or Shift)
  const [decisionModal, setDecisionModal] = useState({
    isOpen: false,
    scope: 'PLAN',
    action: 'APPROVED',
    title: '',
    subtitle: '',
    remarks: '',
    rejectionReason: '',
    submitting: false,
  });
  const [checkingApprovalRecipes, setCheckingApprovalRecipes] = useState(false);

  // Add Recipe / Add Category / Snapshot Drawer / Rate Date Modal / Unsaved Switch Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAddCategoryModalOpen, setIsAddCategoryModalOpen] = useState(false);
  const [customSlotsByShift, setCustomSlotsByShift] = useState({});
  const [modalPreselectedSlotId, setModalPreselectedSlotId] = useState(null);
  const [modalInitialItemIds, setModalInitialItemIds] = useState([]);
  const [modalInitialSelectedItems, setModalInitialSelectedItems] = useState([]);
  const [modalMode, setModalMode] = useState('add');
  const [modalExcludeItemIds, setModalExcludeItemIds] = useState([]);
  const [selectedSnapshotItem, setSelectedSnapshotItem] = useState(null);

  const [rateDateModal, setRateDateModal] = useState({
    isOpen: false,
    slotKey: null,
    targetRowKey: null,
    item: null,
    newSource: 'LAST_PURCHASE',
    fromDate: '',
    toDate: '',
  });

  const [unsavedSwitchModal, setUnsavedSwitchModal] = useState({
    isOpen: false,
    type: 'SHIFT',
    targetValue: null,
    targetWeekNum: null,
    saving: false,
  });

  const portionTimersRef = useRef({});
  const destPaxTimersRef = useRef({});
  const lastLoadedShiftKeyRef = useRef('');
  const initialShiftSnapshotRef = useRef(null);

  useEffect(() => {
    return () => {
      Object.values(portionTimersRef.current).forEach((t) => clearTimeout(t));
      Object.values(destPaxTimersRef.current).forEach((t) => clearTimeout(t));
    };
  }, []);

  // Resolve active plan unit & sub-unit names
  const filteredSubUnits = useMemo(() => {
    if (!selectedOrgUnitId) return subUnits;
    return subUnits.filter(
      (su) =>
        String(su.organizationId ?? su.orgId ?? su.outletId) ===
        String(selectedOrgUnitId)
    );
  }, [subUnits, selectedOrgUnitId]);

  const currentUnitName = useMemo(() => {
    if (planData?.organizationName) return planData.organizationName;
    const matched = units.find((u) => String(u.id) === String(selectedOrgUnitId));
    return getUnitDisplayName(matched, selectedOrgUnitId);
  }, [planData?.organizationName, units, selectedOrgUnitId]);

  const currentSubUnitName = useMemo(() => {
    if (planData?.subOutletName) return planData.subOutletName;
    const matched = subUnits.find((su) => String(su.id) === String(subUnitId));
    return getSubUnitDisplayName(matched);
  }, [planData?.subOutletName, subUnits, subUnitId]);

  const isDefaultDestination = useCallback(
    (dest) => {
      if (!dest) return false;
      if (dest.isDefault) return true;
      const planOrgIdNum = Number(planData?.organizationId || selectedOrgUnitId || 0);
      const planSubIdNum = Number(planData?.subOutletId || subUnitId || 0);
      if (!planOrgIdNum) return false;
      return (
        Number(dest.destinationOutletId) === planOrgIdNum &&
        Number(dest.destinationSubOutletId || 0) === planSubIdNum
      );
    },
    [planData?.organizationId, planData?.subOutletId, selectedOrgUnitId, subUnitId]
  );

  // Sync top-level plan form fields from fetched plan object
  const hydratePlanConfig = useCallback((data) => {
    if (!data) return;
    const orgIdStr = String(data.organizationId || '');
    const subIdStr = data.subOutletId ? String(data.subOutletId) : '';
    const planFromDate = normalizeToIsoDate(data.fromDate || '') || getTodayDateString();
    const planToDate = normalizeToIsoDate(data.toDate || '');
    const planRemarks = data.remarks || '';

    setMenuPlanId(Number(data.id || 0));
    setSelectedOrgUnitId(orgIdStr);
    setSubUnitId(subIdStr);
    setFromDate(planFromDate);
    setToDate(planToDate);
    setRemarks(planRemarks);

    let mappedStructures = [];
    if (Array.isArray(data.mealStructures)) {
      mappedStructures = data.mealStructures.map((ms) => {
        const expected = Number(ms.expectedPax) || 0;
        const planned = Number(ms.plannedPax) || 0;

        let derivedBufferPax = 0;
        if (ms.bufferPax !== undefined && ms.bufferPax !== null) {
          derivedBufferPax = Number(ms.bufferPax) || 0;
        } else if (
          ms.bufferPercentage !== undefined &&
          ms.bufferPercentage !== null
        ) {
          derivedBufferPax = Math.round(
            (expected * Number(ms.bufferPercentage)) / 100
          );
        } else if (planned > expected) {
          derivedBufferPax = planned - expected;
        }

        return {
          id: ms.id || 0,
          mealTypeId: Number(ms.mealTypeId),
          mealTypeName: ms.mealTypeName || `Meal Type #${ms.mealTypeId}`,
          mealStructureId: Number(ms.mealStructureId),
          mealStructureName:
            ms.mealStructureName || `Structure #${ms.mealStructureId}`,
          expectedPax:
            ms.expectedPax !== undefined && ms.expectedPax !== null
              ? String(ms.expectedPax)
              : '',
          bufferPax: String(derivedBufferPax),
          plannedPax:
            ms.plannedPax !== undefined && ms.plannedPax !== null
              ? String(ms.plannedPax)
              : String(expected + derivedBufferPax),
        };
      });
    }
    setMealDemandRows(mappedStructures);

    const rawDestList = Array.isArray(data.destinationOutlets)
      ? data.destinationOutlets
      : Array.isArray(data.destinations)
        ? data.destinations
        : [];
    const planOrgIdNum = Number(data.organizationId || 0);
    const planSubIdNum = Number(data.subOutletId || 0);
    const currentUnits = unitsRef.current || EMPTY_ARRAY;
    const currentSubUnits = subUnitsRef.current || EMPTY_ARRAY;

    let mappedDestinations = rawDestList.map((dest) => {
      const outletId = Number(dest.destinationOutletId ?? dest.organizationId ?? 0);
      const subOutletIdVal = Number(
        dest.destinationSubOutletId ?? dest.subOutletId ?? 0
      );
      const subLocIdVal = Number(dest.destinationSubLocationId ?? 0);

      const foundUnit = currentUnits.find((u) => String(u.id) === String(outletId));
      const foundSubUnit = currentSubUnits.find(
        (su) => String(su.id) === String(subOutletIdVal)
      );
      const matchesPlanUnit =
        planOrgIdNum > 0 &&
        outletId === planOrgIdNum &&
        subOutletIdVal === planSubIdNum;

      return {
        ...(Number(dest.id) > 0 && { id: Number(dest.id) }),
        destinationOutletId: outletId,
        unitName:
          dest.destinationOutletName ||
          dest.unitName ||
          dest.organizationName ||
          getUnitDisplayName(foundUnit, outletId),
        destinationSubOutletId: subOutletIdVal,
        destinationSubLocationId: subLocIdVal,
        subUnitName:
          dest.destinationSubOutletName ||
          dest.subUnitName ||
          dest.subOutletName ||
          getSubUnitDisplayName(foundSubUnit),
        plannedPax:
          dest.plannedPax !== undefined && dest.plannedPax !== null
            ? String(dest.plannedPax)
            : '',
        deliveryTime: dest.deliveryTime || '',
        isTransferRequired: Boolean(
          dest.isTransferRequired !== undefined
            ? dest.isTransferRequired
            : dest.transferRequired
        ),
        notes: dest.notes || dest.remarks || '',
        ...(matchesPlanUnit ? { isDefault: true } : {}),
      };
    });

    const hasPlanUnitDest =
      planOrgIdNum > 0 &&
      mappedDestinations.some(
        (d) =>
          Number(d.destinationOutletId) === planOrgIdNum &&
          Number(d.destinationSubOutletId || 0) === planSubIdNum
      );

    if (planOrgIdNum > 0 && !hasPlanUnitDest) {
      const foundPlanUnit = currentUnits.find(
        (u) => String(u.id) === String(planOrgIdNum)
      );
      const foundPlanSubUnit = currentSubUnits.find(
        (su) => String(su.id) === String(planSubIdNum)
      );
      mappedDestinations = [
        {
          destinationOutletId: planOrgIdNum,
          unitName: data.organizationName || getUnitDisplayName(foundPlanUnit, planOrgIdNum),
          destinationSubOutletId: planSubIdNum,
          destinationSubLocationId: 0,
          subUnitName:
            data.subOutletName || getSubUnitDisplayName(foundPlanSubUnit),
          plannedPax: '',
          deliveryTime: '',
          isTransferRequired: false,
          notes: '',
          isDefault: true,
        },
        ...mappedDestinations,
      ];
    }

    setDestinationRows(mappedDestinations);

    initialConfigSnapshotRef.current = {
      fromDate: planFromDate,
      toDate: planToDate,
      remarks: planRemarks,
      mealDemandRows: JSON.stringify(mappedStructures),
      destinationRows: JSON.stringify(mappedDestinations),
    };
  }, []);

  const findDefaultDestinationIndex = useCallback(
    (destList = []) => {
      if (!Array.isArray(destList) || destList.length === 0) return -1;
      let idx = destList.findIndex((d) => d.isDefault === true);
      if (idx !== -1) return idx;

      const planOrgId = Number(planData?.organizationId || selectedOrgUnitId || 0);
      const planSubId = Number(planData?.subOutletId || subUnitId || 0);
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
    [planData?.organizationId, planData?.subOutletId, selectedOrgUnitId, subUnitId]
  );

  // Build destination list for an item merging saved backend destinations + current plan destinations
  const buildDestinationsForItem = useCallback(
    (rawDestinations = [], { defaultPax = '', defaultQty = '' } = {}) => {
      const savedList = Array.isArray(rawDestinations) ? rawDestinations : [];

      const applyDefaultAllocation = (destList) => {
        if (!Array.isArray(destList) || destList.length === 0) return [];
        const targetPaxNum = Number(defaultPax) || 0;
        const hasAnyAllocatedPax = destList.some((d) => Number(d.plannedPax) > 0);
        const hasAnyAllocatedQty = destList.some((d) => Number(d.plannedQty) > 0);
        if (targetPaxNum <= 0) {
          return destList;
        }

        const planOrgId = Number(planData?.organizationId || selectedOrgUnitId || 0);
        const planSubId = Number(planData?.subOutletId || subUnitId || 0);

        let defaultIdx = destList.findIndex((d) => d.isDefault === true);
        if (defaultIdx === -1 && planOrgId > 0) {
          defaultIdx = destList.findIndex(
            (d) =>
              Number(d.destinationOutletId) === planOrgId &&
              Number(d.destinationSubOutletId || 0) === planSubId
          );
        }
        if (defaultIdx === -1 && planOrgId > 0) {
          defaultIdx = destList.findIndex(
            (d) => Number(d.destinationOutletId) === planOrgId
          );
        }
        if (defaultIdx === -1) defaultIdx = 0;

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

      if (savedList.length > 0) {
        const mappedSaved = savedList.map((sd, idx) => {
          const outId = Number(sd.destinationOutletId ?? sd.organizationId ?? 0);
          const subId =
            sd.destinationSubOutletId ?? sd.subOutletId
              ? Number(sd.destinationSubOutletId ?? sd.subOutletId)
              : null;
          const unitObj = units.find((u) => String(u.id) === String(outId));
          const subObj = subUnits.find((su) => String(su.id) === String(subId));
          return {
            destKey: `${outId}-${subId || 'none'}-${idx}`,
            id: Number(sd.id) || 0,
            destinationOutletId: outId,
            unitName:
              sd.destinationOutletName ||
              sd.unitName ||
              getUnitDisplayName(unitObj, outId),
            destinationSubOutletId: subId,
            subUnitName:
              sd.destinationSubOutletName ||
              sd.subUnitName ||
              getSubUnitDisplayName(subObj),
            plannedPax:
              sd.plannedPax !== undefined && sd.plannedPax !== null
                ? String(sd.plannedPax)
                : '',
            plannedQty:
              sd.plannedQty !== undefined && sd.plannedQty !== null
                ? String(sd.plannedQty)
                : '',
            weightUnitId: null,
            loadingCost: false,
            remarks: sd.remarks || '',
            ...(sd.isDefault ? { isDefault: true } : {}),
          };
        });
        return applyDefaultAllocation(mappedSaved);
      }

      const planLevelDests =
        destinationRows.length > 0
          ? destinationRows
          : Array.isArray(planData?.destinations)
            ? planData.destinations
            : Array.isArray(planData?.destinationOutlets)
              ? planData.destinationOutlets
              : [];

      const templates = planLevelDests.map((d, i) => {
        const outId = Number(
          d.destinationOutletId ?? d.organizationId ?? d.unitId ?? 0
        );
        const subId =
          d.destinationSubOutletId ?? d.subOutletId ?? d.subUnitId
            ? Number(d.destinationSubOutletId ?? d.subOutletId ?? d.subUnitId)
            : null;
        const unitObj = units.find((u) => String(u.id) === String(outId));
        const subObj = subUnits.find((su) => String(su.id) === String(subId));
        return {
          destKey: `${outId}-${subId || 'none'}-${i}`,
          id: 0,
          destinationOutletId: outId,
          unitName:
            d.destinationOutletName ||
            d.unitName ||
            d.organizationName ||
            getUnitDisplayName(unitObj, outId),
          destinationSubOutletId: subId,
          subUnitName:
            d.destinationSubOutletName ||
            d.subUnitName ||
            d.subOutletName ||
            getSubUnitDisplayName(subObj),
          plannedPax:
            d.plannedPax !== undefined && d.plannedPax !== null
              ? String(d.plannedPax)
              : '',
          plannedQty: '',
          weightUnitId: null,
          loadingCost: false,
          selected: true,
          remarks: d.notes || d.remarks || '',
          ...(d.isDefault ? { isDefault: true } : {}),
        };
      });

      return applyDefaultAllocation(templates);
    },
    [
      destinationRows,
      planData?.destinations,
      planData?.destinationOutlets,
      planData?.organizationId,
      planData?.subOutletId,
      selectedOrgUnitId,
      subUnitId,
      units,
      subUnits,
    ]
  );

  const applyDayData = useCallback((dayData) => {
    if (!dayData) return;
    setActiveDayData(dayData);
    if (Array.isArray(dayData.shifts) && dayData.shifts.length > 0) {
      setSelectedMealTypeId((prev) => {
        const exists = dayData.shifts.some(
          (s) => String(s.mealTypeId) === String(prev)
        );
        return exists ? prev : String(dayData.shifts[0].mealTypeId);
      });
    } else {
      setSelectedMealTypeId('');
    }
  }, []);

  // Fetch specific day schedule & shifts
  const loadDayData = useCallback(
    async (dayId) => {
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
    },
    [applyDayData]
  );

  // Fetch plan details + hydrate config + load target day
  const fetchPlanDetails = useCallback(
    async (id, preserveSelectedDayId = null) => {
      if (!id) return;
      setLoadingPlan(true);
      try {
        const res = await getMenuPlanById(id);
        const data = res?.data?.data ?? res?.data;

        if (data) {
          setPlanData(data);
          hydratePlanConfig(data);

          if (Array.isArray(data.days) && data.days.length > 0) {
            const targetDay =
              data.days.find(
                (d) => Number(d.id) === Number(preserveSelectedDayId)
              ) || data.days[0];
            setSelectedDayId(targetDay.id);
            lastLoadedShiftKeyRef.current = '';
            if (Array.isArray(targetDay.shifts) && targetDay.shifts.length > 0) {
              applyDayData(targetDay);
            } else {
              await loadDayData(targetDay.id);
            }
          } else {
            setSelectedDayId(null);
            setActiveDayData(null);
          }
        }
      } catch (err) {
        console.error('Failed to load menu plan:', err);
        notify.error(err, 'Failed to load menu plan details.');
      } finally {
        setLoadingPlan(false);
      }
    },
    [hydratePlanConfig, loadDayData, applyDayData]
  );

  useEffect(() => {
    if (passedPlanId) {
      fetchPlanDetails(passedPlanId);
    }
  }, [passedPlanId, fetchPlanDetails]);

  // Track changes to dates / remarks / shifts / destinations
  const hasPlanConfigChanged = useMemo(() => {
    if (!initialConfigSnapshotRef.current) return false;
    const snap = initialConfigSnapshotRef.current;
    if (snap.fromDate !== fromDate) return true;
    if (snap.toDate !== toDate) return true;
    if (snap.remarks !== (remarks || '')) return true;
    if (snap.mealDemandRows !== JSON.stringify(mealDemandRows)) return true;
    if (snap.destinationRows !== JSON.stringify(destinationRows)) return true;
    return false;
  }, [fromDate, toDate, remarks, mealDemandRows, destinationRows]);

  const totalExpected = useMemo(() => {
    return mealDemandRows.reduce(
      (sum, row) => sum + (Number(row.expectedPax) || 0),
      0
    );
  }, [mealDemandRows]);

  const totalPlanned = useMemo(() => {
    return mealDemandRows.reduce(
      (sum, row) => sum + (Number(row.plannedPax) || 0),
      0
    );
  }, [mealDemandRows]);

  // Shifts CRUD handlers (Section 2)
  const handleOpenAddShift = () => {
    setEditingShiftIndex(null);
    setIsShiftModalOpen(true);
  };

  const handleOpenEditShift = (index) => {
    setEditingShiftIndex(index);
    setIsShiftModalOpen(true);
  };

  const handleShiftModalConfirm = (shiftData) => {
    const isDuplicate = mealDemandRows.some(
      (r, idx) =>
        idx !== editingShiftIndex &&
        Number(r.mealTypeId) === Number(shiftData.mealTypeId) &&
        Number(r.mealStructureId) === Number(shiftData.mealStructureId)
    );

    if (isDuplicate) {
      notify.warning('This meal shift and structure combination is already added.');
      return;
    }

    const expected = Number(shiftData.expectedPax) || 0;
    const bufferPax =
      shiftData.bufferPax !== undefined && shiftData.bufferPax !== ''
        ? Number(shiftData.bufferPax) || 0
        : shiftData.bufferPercentage !== undefined &&
          shiftData.bufferPercentage !== ''
          ? Math.round((expected * (Number(shiftData.bufferPercentage) || 0)) / 100)
          : 0;

    const normalizedShiftData = {
      ...shiftData,
      expectedPax:
        shiftData.expectedPax !== undefined ? String(shiftData.expectedPax) : '',
      bufferPax: String(bufferPax),
      plannedPax: expected > 0 ? String(expected + bufferPax) : '',
    };

    if (editingShiftIndex !== null) {
      setMealDemandRows((prev) => {
        const updated = [...prev];
        const existing = updated[editingShiftIndex];
        updated[editingShiftIndex] = {
          ...existing,
          ...normalizedShiftData,
          id: existing.id || normalizedShiftData.id || 0,
        };
        return updated;
      });
      notify.success('Shift updated. Save Plan Updates to apply to days.');
    } else {
      setMealDemandRows((prev) => [...prev, normalizedShiftData]);
      notify.success('Shift added. Save Plan Updates to populate day slots.');
    }

    setIsShiftModalOpen(false);
    setEditingShiftIndex(null);
  };

  const handleRowDemandChange = (index, field, value) => {
    if (value !== '' && !/^\d*$/.test(value)) return;

    setMealDemandRows((prev) => {
      const updated = [...prev];
      const target = { ...updated[index] };
      target[field] = value;

      const expectedStr = field === 'expectedPax' ? value : target.expectedPax;
      const bufferStr = field === 'bufferPax' ? value : target.bufferPax;

      if (expectedStr === '') {
        target.plannedPax = '';
      } else {
        const expected = Number(expectedStr) || 0;
        const buffer = bufferStr === '' ? 0 : Number(bufferStr) || 0;
        target.plannedPax = String(expected + buffer);
      }

      updated[index] = target;
      return updated;
    });
  };

  const handleRemoveShiftRow = (index) => {
    if (mealDemandRows.length <= 1) {
      notify.warning('At least one shift must remain in the menu plan.');
      return;
    }
    setMealDemandRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleOpenStructurePreview = async (
    mealStructureId,
    fallbackTitle,
    mealTypeName
  ) => {
    if (!mealStructureId) return;
    setIsPreviewModalOpen(true);
    setLoadingStructure(true);
    setPreviewStructureData({
      structureName: fallbackTitle || 'Meal Structure Preview',
      mealTypeName: mealTypeName || '',
      categories: [],
    });

    try {
      const res = await getMealStructureById(mealStructureId);
      const data = res?.data?.data ?? res?.data;
      if (data) {
        setPreviewStructureData({
          ...data,
          mealTypeName: mealTypeName || data.mealTypeName || '',
        });
      }
    } catch (err) {
      console.error('Failed to load meal structure preview:', err);
      notify.error(err, 'Failed to load meal structure preview.');
    } finally {
      setLoadingStructure(false);
    }
  };

  // Destination CRUD handlers (Section 2)
  const handleAddDestinationConfirm = (destData) => {
    const isDuplicate = destinationRows.some(
      (d) =>
        Number(d.destinationOutletId) === Number(destData.destinationOutletId) &&
        Number(d.destinationSubOutletId || 0) ===
        Number(destData.destinationSubOutletId || 0)
    );

    if (isDuplicate) {
      notify.warning('This destination unit and sub-unit combination is already added.');
      return;
    }

    setDestinationRows((prev) => [...prev, destData]);

    // Also expose newly added destination under any loaded shift recipes that do not have it yet
    setSlotRecipes((prev) => {
      const updated = {};
      for (const [sKey, list] of Object.entries(prev)) {
        updated[sKey] = list.map((it) => {
          const existingDests = Array.isArray(it.destinations)
            ? it.destinations
            : [];
          const alreadyHasDest = existingDests.some(
            (d) =>
              Number(d.destinationOutletId) ===
              Number(destData.destinationOutletId) &&
              Number(d.destinationSubOutletId || 0) ===
              Number(destData.destinationSubOutletId || 0)
          );
          if (alreadyHasDest) return it;
          const appendedDest = {
            destKey: `${destData.destinationOutletId}-${destData.destinationSubOutletId || 'none'}-${Date.now()}`,
            id: 0,
            destinationOutletId: Number(destData.destinationOutletId),
            unitName: destData.unitName,
            destinationSubOutletId: destData.destinationSubOutletId
              ? Number(destData.destinationSubOutletId)
              : null,
            subUnitName: destData.subUnitName || '',
            plannedPax: '',
            plannedQty: '',
            weightUnitId: null,
            selected: true,
            loadingCost: false,
            remarks: destData.notes || '',
          };
          return {
            ...it,
            destinations: [...existingDests, appendedDest],
          };
        });
      }
      return updated;
    });

    setIsDestinationModalOpen(false);
    notify.success('Destination added.');
  };

  const handleDestinationFieldChange = (index, field, value) => {
    if (field === 'plannedPax' && value !== '' && !/^\d*$/.test(value)) return;
    setDestinationRows((prev) => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        [field]: value,
      };
      return updated;
    });
  };

  const handleRemovePlanDestination = (index) => {
    const target = destinationRows[index];
    if (target && isDefaultDestination(target)) {
      notify.warning('Default destination for the selected unit cannot be deleted.');
      return;
    }
    setDestinationRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const buildPlanPayload = (confirmRegenerate = false) => {
    const effectiveUnitId =
      selectedOrgUnitId ||
      (effectiveOutletId ? String(effectiveOutletId) : String(currentOrgId));

    return {
      confirmRegenerate,
      destinationOutlets: destinationRows.map((d) => ({
        ...(Number(d.id) > 0 && { id: Number(d.id) }),
        deliveryTime: d.deliveryTime || '',
        destinationOutletId: Number(d.destinationOutletId) || 0,
        destinationSubLocationId: Number(d.destinationSubLocationId) || 0,
        destinationSubOutletId: Number(d.destinationSubOutletId) || 0,
        isTransferRequired: Boolean(d.isTransferRequired),
        notes: d.notes || '',
        plannedPax: d.plannedPax !== '' ? Number(d.plannedPax) : 0,
      })),
      fromDate,
      ...(Number(menuPlanId) > 0 && { id: Number(menuPlanId) }),
      mealStructures: mealDemandRows.map((row) => {
        const expected = Number(row.expectedPax) || 0;
        const bufferPax = row.bufferPax === '' ? 0 : Number(row.bufferPax) || 0;
        const computedBufferPercentage =
          expected > 0 ? Number(((bufferPax / expected) * 100).toFixed(2)) : 0;

        return {
          ...(Number(row.id) > 0 && { id: Number(row.id) }),
          bufferPercentage: computedBufferPercentage,
          expectedPax: expected,
          mealStructureId: Number(row.mealStructureId),
          mealTypeId: Number(row.mealTypeId),
          plannedPax: Number(row.plannedPax) || expected + bufferPax,
        };
      }),
      organizationId: Number(effectiveUnitId) || 0,
      remarks: remarks || '',
      subOutletId: subUnitId ? Number(subUnitId) : 0,
      toDate,
      userId: currentUserId,
    };
  };

  const handleSavePlanConfig = async (confirmRegenerate = false) => {
    if (!fromDate) {
      notify.warning('Please select a Production Start Date.');
      return false;
    }
    if (!toDate) {
      notify.warning('Please select a Production End Date.');
      return false;
    }
    if (new Date(fromDate) > new Date(toDate)) {
      notify.warning(
        'Production End Date cannot be earlier than Production Start Date.'
      );
      return false;
    }
    if (mealDemandRows.length === 0) {
      notify.warning('Please keep at least one Shift configured.');
      return false;
    }
    const hasEmptyDemand = mealDemandRows.some(
      (r) =>
        r.expectedPax === '' ||
        r.expectedPax === undefined ||
        Number(r.expectedPax) <= 0
    );
    if (hasEmptyDemand) {
      notify.warning(
        'Please fill in Expected Demand (PAX) for all configured shifts.'
      );
      return false;
    }

    const payload = buildPlanPayload(confirmRegenerate);
    if (confirmRegenerate) {
      setIsConfirmSubmitting(true);
    } else {
      setSavingPlanConfig(true);
    }

    try {
      const res = await saveOrUpdateMenuPlan(payload);
      const resData = res?.data;

      if (
        resData?.msg === 'CONFIRMATION_REQUIRED' ||
        resData?.requiresConfirmation === true ||
        resData?.data?.requiresConfirmation === true
      ) {
        setConfirmData(resData?.data || resData);
        setIsConfirmModalOpen(true);
        return false;
      }

      setIsConfirmModalOpen(false);
      notify.success('Menu plan schedule, shifts & destinations updated.');
      await fetchPlanDetails(menuPlanId || passedPlanId, selectedDayId);
      return true;
    } catch (err) {
      console.error('Failed to update menu plan configuration:', err);
      const errData = err?.response?.data;
      if (
        errData?.msg === 'CONFIRMATION_REQUIRED' ||
        errData?.requiresConfirmation === true
      ) {
        setConfirmData(errData);
        setIsConfirmModalOpen(true);
        return false;
      }
      notify.error(err, 'Failed to save menu plan updates.');
      return false;
    } finally {
      setSavingPlanConfig(false);
      setIsConfirmSubmitting(false);
    }
  };

  // Day, Week & Shift Navigation & Recipe State
  const allDaysList = useMemo(() => {
    return Array.isArray(planData?.days) ? planData.days : EMPTY_ARRAY;
  }, [planData]);

  const totalDaysCount = useMemo(() => {
    if (planData?.totalDays) return Number(planData.totalDays);
    return allDaysList.length;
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

  const submittedDayIds = useMemo(() => {
    return allDaysList
      .filter((d) =>
        ['SEND_FOR_APPROVAL', 'SUBMITTED'].includes((d.status || '').toUpperCase())
      )
      .map((d) => Number(d.id));
  }, [allDaysList]);

  const handleToggleSelectAllDays = () => {
    if (submittedDayIds.length === 0) return;
    if (selectedDayIdsForApproval.length === submittedDayIds.length) {
      setSelectedDayIdsForApproval([]);
    } else {
      setSelectedDayIdsForApproval(submittedDayIds);
    }
  };

  const toggleDayCheckbox = (e, dayId) => {
    e.stopPropagation();
    const idNum = Number(dayId);
    setSelectedDayIdsForApproval((prev) =>
      prev.includes(idNum) ? prev.filter((id) => id !== idNum) : [...prev, idNum]
    );
  };

  const activeDay = useMemo(() => {
    if (
      activeDayData &&
      (!selectedDayId || Number(activeDayData.id) === Number(selectedDayId))
    ) {
      return activeDayData;
    }
    return (
      allDaysList.find((d) => Number(d.id) === Number(selectedDayId)) ||
      allDaysList[0] ||
      null
    );
  }, [activeDayData, allDaysList, selectedDayId]);

  const activeDayShifts = useMemo(() => {
    return Array.isArray(activeDay?.shifts) ? activeDay.shifts : EMPTY_ARRAY;
  }, [activeDay]);

  const activeShift = useMemo(() => {
    return (
      activeDayShifts.find(
        (s) => String(s.mealTypeId) === String(selectedMealTypeId)
      ) ||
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

  // Sync shift recipes into table map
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
      const matchingFromSlotRecipes = Array.isArray(slot.recipes)
        ? slot.recipes
        : [];
      const rawList =
        matchingFromDayItems.length > 0
          ? matchingFromDayItems
          : matchingFromSlotRecipes;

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
          r.recipeCategoryName ||
          slot.kitchenMenuCategoryName ||
          r.categoryName ||
          'General';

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

        const normalizedFromDate = normalizeToIsoDate(
          r.fromDate || r.rateFromDate || ''
        );
        const normalizedToDate = normalizeToIsoDate(r.toDate || r.rateToDate || '');
        const resolvedActualPax = String(
          r.actualPax ?? r.plannedPax ?? activeShift.plannedPax ?? ''
        );
        const resolvedPlannedQtyStr =
          r.plannedQty !== undefined && r.plannedQty !== null
            ? String(r.plannedQty)
            : '';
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
            r.costPerPortion !== undefined && r.costPerPortion !== null
              ? r.costPerPortion
              : 0,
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
          ...(resolvedWeightUnitId
            ? { scaledWeightUnitId: resolvedWeightUnitId }
            : {}),
          ...(resolvedWeightUnitSym ? { uomSymbol: resolvedWeightUnitSym } : {}),
          portion: quantity
            ? `${quantity} ${shortUnit}`.trim()
            : shortUnit
              ? `1 ${shortUnit}`
              : '',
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
  }, [slotRecipes, activeShift]);

  const allActiveItems = useMemo(() => {
    return Object.values(slotRecipes).flat();
  }, [slotRecipes]);

  const totalMealCost = useMemo(() => {
    return allActiveItems.reduce((sum, it) => sum + (Number(it.costPerPortion) || 0), 0);
  }, [allActiveItems]);

  const totalRecipesCost = useMemo(() => {
    return allActiveItems.reduce(
      (sum, it) => sum + getItemTotalRecipeCost(it, activeShift?.plannedPax || 0),
      0
    );
  }, [allActiveItems, activeShift?.plannedPax]);

  const activeSnapshotItem = useMemo(() => {
    if (!selectedSnapshotItem) return null;
    return (
      allActiveItems.find((it) => it.rowKey === selectedSnapshotItem.rowKey) ||
      selectedSnapshotItem
    );
  }, [selectedSnapshotItem, allActiveItems]);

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
    lastLoadedShiftKeyRef.current = '';
    setSelectedMealTypeId(String(newMealTypeId));
  };

  // Destination Allocation & Costing handlers inside Recipe Table
  const fetchDestinationPortion = useCallback(
    async (slotKey, targetRowKey, item, dest, source) => {
      const paxNum = Number(dest.plannedPax) || 0;
      const qtyNum = Number(dest.plannedQty) || 0;
      if (!dest.destinationOutletId) return;
      if (source === 'plannedQty' ? qtyNum <= 0 : paxNum <= 0) return;

      const weightUnitSymbol = extractWeightUnitSymbol(item);
      const portionQty = Number(item.portionQuantity) || Number(item.portionSize) || 0;
      const portionUnitSymbol = getShortUnit(
        item.perPersonConsumptionUnitSymbol ||
        item.portionUnitSymbol ||
        item.portionUnitName ||
        'g'
      );
      const [portionUnitId, weightUnitId] = await Promise.all([
        extractPortionUnitId(item) ||
        (portionQty > 0 ? resolveRawMaterialUnitIdBySymbol(portionUnitSymbol) : null),
        extractWeightUnitId(item) ||
        (source === 'plannedQty' ? resolveRawMaterialUnitIdBySymbol(weightUnitSymbol) : null),
      ]);

      const payload = {
        kitchenMenuItemId: Number(item.kitchenMenuItemId),
        ...(item.recipeHeaderId ? { recipeHeaderId: Number(item.recipeHeaderId) } : {}),
        organizationId: Number(dest.destinationOutletId),
        ...(dest.destinationSubOutletId && Number(dest.destinationSubOutletId) > 0
          ? { subOutletId: Number(dest.destinationSubOutletId) }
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
                d.destKey === dest.destKey ? { ...d, ...destPatch } : d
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

          if (source !== 'plannedQty' && respQty != null) {
            const itemTotalQty =
              Number(currentIt.totalPlannedQty) || Number(currentIt.plannedQty) || 0;
            const otherQtySum = (currentIt.destinations || [])
              .filter((d) => d.destKey !== dest.destKey && d.selected !== false)
              .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);
            const maxAllowedQty =
              itemTotalQty > 0
                ? Math.max(0, Number((itemTotalQty - otherQtySum).toFixed(3)))
                : null;
            const finalQty =
              maxAllowedQty != null && Number(respQty) > maxAllowedQty
                ? maxAllowedQty
                : Number(respQty);
            const finalQtyNum = Number(finalQty.toFixed(3));
            destPatch.plannedQty = String(finalQtyNum);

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

  const handleToggleItemExpand = (slotKey, item) => {
    const nextOpen = !expandedItems[item.rowKey];
    setExpandedItems((prev) => ({
      ...prev,
      [item.rowKey]: nextOpen,
    }));

    if (nextOpen && Array.isArray(item.destinations) && item.destinations.length > 0) {
      item.destinations.forEach((dest) => {
        if (Number(dest.plannedPax) > 0) {
          fetchDestinationPortion(slotKey, item.rowKey, item, dest, 'plannedPax');
        }
      });
    }
  };

  const handleRemoveItemDestination = (slotKey, targetRowKey, destKey) => {
    const currentItem = (slotRecipes[slotKey] || []).find(
      (it) => it.rowKey === targetRowKey
    );
    const currentDests = currentItem?.destinations || [];
    const defaultIdx = findDefaultDestinationIndex(currentDests);
    const isDefaultDest = defaultIdx >= 0 && currentDests[defaultIdx]?.destKey === destKey;

    if (currentDests.length <= 1 || isDefaultDest) {
      notify.warning('Default destination for this menu plan cannot be deleted.');
      return;
    }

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

  const handleDestinationInputChange = (
    slotKey,
    targetRowKey,
    item,
    dest,
    field,
    value
  ) => {
    if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;

    const currentSlotItem =
      (slotRecipes[slotKey] || []).find((it) => it.rowKey === targetRowKey) || item;
    const currentDests = currentSlotItem.destinations || item.destinations || [];
    const defaultIdx = findDefaultDestinationIndex(currentDests);
    const defaultDest = defaultIdx >= 0 ? currentDests[defaultIdx] : null;
    const isDefaultDest = Boolean(defaultDest && defaultDest.destKey === dest.destKey);
    if (field === 'plannedPax' && isDefaultDest) return;

    const canAutoDeductDefault =
      field === 'plannedPax' &&
      !isDefaultDest &&
      defaultDest &&
      defaultDest.selected !== false;

    const itemTotalPax =
      Number(currentSlotItem.actualPax) ||
      Number(currentSlotItem.plannedPax) ||
      Number(activeShift?.plannedPax) ||
      Number(activeShift?.expectedPax) ||
      0;
    const itemTotalQty =
      Number(currentSlotItem.totalPlannedQty) ||
      Number(currentSlotItem.plannedQty) ||
      0;
    const valNum = value === '' ? 0 : Number(value);

    let nextDefaultPaxNum = null;
    let nextDefaultQtyStr = null;

    if (field === 'plannedPax') {
      if (valNum > 0 && itemTotalPax <= 0) {
        notify.warning(
          'Please enter Actual PAX for the recipe before allocating destination PAX.'
        );
        return;
      }

      if (canAutoDeductDefault) {
        const otherNonDefaultPaxSum = currentDests
          .filter(
            (d) =>
              d.destKey !== dest.destKey &&
              d.destKey !== defaultDest.destKey &&
              d.selected !== false
          )
          .reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);
        const maxAllowedPax = Math.max(0, itemTotalPax - otherNonDefaultPaxSum);
        if (valNum > maxAllowedPax && valNum > 0) {
          notify.error(
            `Entered destination PAX (${value}) exceeds remaining PAX (${maxAllowedPax}).`
          );
          return;
        }
        nextDefaultPaxNum = Math.max(0, itemTotalPax - (otherNonDefaultPaxSum + valNum));
        const prevDefaultPax = Number(defaultDest.plannedPax) || 0;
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
          .filter((d) => d.destKey !== dest.destKey && d.selected !== false)
          .reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);
        const maxAllowedPax = Math.max(0, itemTotalPax - otherPaxSum);
        if (valNum > maxAllowedPax) {
          notify.error(
            `Entered destination PAX (${value}) exceeds remaining PAX (${maxAllowedPax}).`
          );
          return;
        }
      }
    } else if (field === 'plannedQty' && valNum > 0) {
      const qtyUnit = extractWeightUnitSymbol(currentSlotItem);
      if (itemTotalQty <= 0) {
        notify.warning(
          'Please enter Total Planned Quantity before allocating destination quantity.'
        );
        return;
      }
      const otherQtySum = currentDests
        .filter((d) => d.destKey !== dest.destKey && d.selected !== false)
        .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);
      const maxAllowedQty = Math.max(
        0,
        Number((itemTotalQty - otherQtySum).toFixed(3))
      );
      if (valNum > maxAllowedQty) {
        notify.error(
          `Entered destination quantity (${value} ${qtyUnit}) exceeds remaining (${maxAllowedQty} ${qtyUnit}).`
        );
        return;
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
                return { ...d, [field]: value, isAutoDefaultPax: false };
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

    const timerKey = `${targetRowKey}-${dest.destKey}`;
    if (destPaxTimersRef.current[timerKey]) {
      clearTimeout(destPaxTimersRef.current[timerKey]);
    }

    if (field === 'plannedPax' && value && Number(value) > 0) {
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
      if (destPaxTimersRef.current[defTimerKey]) {
        clearTimeout(destPaxTimersRef.current[defTimerKey]);
      }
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

  const fetchItemScaling = useCallback(
    async (slotKey, targetRowKey, item, { source, value }) => {
      const num = Number(value);
      if (!num || num <= 0) return;

      try {
        const portionVal = Number(item.portionQuantity) || Number(item.portionSize) || 0;
        const portionSymbol = getShortUnit(
          item.perPersonConsumptionUnitSymbol ||
          item.portionUnitSymbol ||
          item.portionUnitName ||
          'g'
        );
        const weightSymbol = extractWeightUnitSymbol(item);
        const [unitIdParam, weightUnitId] = await Promise.all([
          extractPortionUnitId(item) ||
          (portionVal > 0 ? resolveRawMaterialUnitIdBySymbol(portionSymbol) : null),
          extractWeightUnitId(item) ||
          (source !== 'pax' ? resolveRawMaterialUnitIdBySymbol(weightSymbol) : null),
        ]);

        const orgId = Number(
          selectedOrgUnitId ||
          planData?.organizationId ||
          item.destinations?.[0]?.destinationOutletId ||
          0
        );
        const resolvedPax =
          source === 'pax'
            ? num
            : Number(item.actualPax) ||
            Number(item.plannedPax) ||
            Number(activeShift?.plannedPax) ||
            0;

        const payload = {
          kitchenMenuItemId: Number(item.kitchenMenuItemId),
          ...(item.recipeHeaderId ? { recipeHeaderId: Number(item.recipeHeaderId) } : {}),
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

              if (Array.isArray(it.destinations) && it.destinations.length > 0) {
                const defIdx = findDefaultDestinationIndex(it.destinations);
                const defDest = defIdx >= 0 ? it.destinations[defIdx] : null;
                if (defDest && defDest.selected !== false) {
                  const otherQtySum = it.destinations
                    .filter((d) => d.destKey !== defDest.destKey && d.selected !== false)
                    .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);
                  const nextDefQty = Math.max(
                    0,
                    Number((nextTotalQty - otherQtySum).toFixed(3))
                  );
                  patch.destinations = it.destinations.map((d, idx) =>
                    idx === defIdx ? { ...d, plannedQty: String(nextDefQty) } : d
                  );
                }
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
    [selectedOrgUnitId, subUnitId, planData?.organizationId, activeShift?.plannedPax, findDefaultDestinationIndex]
  );

  const recalculateRecipeCost = useCallback(
    async (
      slotKey,
      targetRowKey,
      newQty,
      item,
      updatedRateSource = null,
      customDates = null
    ) => {
      const portionVal =
        newQty !== undefined && newQty !== null ? newQty : item.portionQuantity;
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
        const effectiveFromDate = customDates
          ? customDates.fromDate
          : item.rateFromDate || '';
        let effectiveToDate = customDates ? customDates.toDate : item.rateToDate || '';

        if (
          REQUIRES_DATE_BASIS.includes(pricingBasisParam) &&
          effectiveFromDate &&
          !effectiveToDate
        ) {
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

        if (
          cData &&
          cData.costPerPerson !== undefined &&
          cData.costPerPerson !== null
        ) {
          const updatedUnit = getShortUnit(
            cData.perPersonConsumptionUnitSymbol ||
            cData.uomSymbol ||
            cData.baseRecipeUnitSymbol ||
            item.perPersonConsumptionUnitSymbol ||
            'g'
          );
          const updatedUnitId = extractPortionUnitId(cData) || unitIdParam;
          const updatedWeightUnitId =
            extractWeightUnitId(cData) || extractWeightUnitId(item);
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
                    cData.scaledWeight != null
                      ? String(cData.scaledWeight)
                      : it.totalPlannedQty,
                  plannedQty:
                    cData.scaledWeight != null
                      ? Number(cData.scaledWeight) || 0
                      : it.plannedQty,
                  rateSource: pricingBasisParam,
                  perPersonConsumptionUnitSymbol: updatedUnit,
                  portionUnitSymbol: updatedUnit,
                  portionUnitName: updatedUnit,
                  perPersonConsumptionUnitId: updatedUnitId,
                  perPersonPortionUnitId: updatedUnitId,
                  portionUnitId: updatedUnitId,
                  ...(updatedWeightUnitId
                    ? { scaledWeightUnitId: updatedWeightUnitId }
                    : {}),
                  ...(updatedWeightSymbol ? { uomSymbol: updatedWeightSymbol } : {}),
                  rateFromDate: effectiveFromDate,
                  rateToDate: effectiveToDate,
                  fromDate: effectiveFromDate,
                  toDate: effectiveToDate,
                  recipeCostingData: cData,
                  captainRecipes:
                    cData.captainRecipes ||
                    cData.captainReceipes ||
                    it.captainRecipes ||
                    [],
                }
                : it
            ),
          }));

          if (Array.isArray(item.destinations) && item.destinations.length > 0) {
            const updatedItemForDest = {
              ...item,
              costPerPortion: cData.costPerPerson,
              totalPlannedQty:
                cData.scaledWeight != null
                  ? String(cData.scaledWeight)
                  : item.totalPlannedQty,
              plannedQty:
                cData.scaledWeight != null
                  ? Number(cData.scaledWeight) || 0
                  : item.plannedQty,
              portionQuantity: String(portionVal),
              portionSize: Number(portionVal) || item.portionSize,
              perPersonConsumptionUnitSymbol: updatedUnit,
              portionUnitSymbol: updatedUnit,
              portionUnitName: updatedUnit,
              perPersonConsumptionUnitId: updatedUnitId,
              perPersonPortionUnitId: updatedUnitId,
              portionUnitId: updatedUnitId,
              ...(updatedWeightUnitId
                ? { scaledWeightUnitId: updatedWeightUnitId }
                : {}),
              ...(updatedWeightSymbol ? { uomSymbol: updatedWeightSymbol } : {}),
              recipeCostingData: cData,
            };
            item.destinations.forEach((dest) => {
              if (Number(dest.plannedPax) > 0) {
                fetchDestinationPortion(
                  slotKey,
                  targetRowKey,
                  updatedItemForDest,
                  dest,
                  'plannedPax'
                );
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

  const handleTotalPlannedQtyChange = (slotKey, targetRowKey, value, item) => {
    if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;
    const newTotalQtyNum = value === '' ? 0 : Number(value) || 0;
    setSlotRecipes((prev) => ({
      ...prev,
      [slotKey]: (prev[slotKey] || []).map((it) => {
        if (it.rowKey !== targetRowKey) return it;
        const dests = it.destinations || [];
        const defIdx = findDefaultDestinationIndex(dests);
        const defDest = defIdx >= 0 ? dests[defIdx] : null;
        let nextDests = dests;
        if (defDest && defDest.selected !== false) {
          const otherQtySum = dests
            .filter((d) => d.destKey !== defDest.destKey && d.selected !== false)
            .reduce((sum, d) => sum + (Number(d.plannedQty) || 0), 0);
          const nextDefQty = Math.max(
            0,
            Number((newTotalQtyNum - otherQtySum).toFixed(3))
          );
          nextDests = dests.map((d, idx) =>
            idx === defIdx ? { ...d, plannedQty: String(nextDefQty) } : d
          );
        }
        return {
          ...it,
          totalPlannedQty: value,
          plannedQty: value !== '' ? Number(value) : 0,
          destinations: nextDests,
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
    const newGlobalPaxNum = Math.max(0, Math.round(Number(value) || 0));

    setSlotRecipes((prev) => ({
      ...prev,
      [slotKey]: (prev[slotKey] || []).map((it) => {
        if (it.rowKey !== targetRowKey) return it;
        const itDests = it.destinations || [];
        const defIdx = findDefaultDestinationIndex(itDests);
        const defDest = defIdx >= 0 ? itDests[defIdx] : null;
        let nextDests = itDests;
        if (defDest && defDest.selected !== false) {
          const otherPaxSum = itDests
            .filter((d) => d.destKey !== defDest.destKey && d.selected !== false)
            .reduce((sum, d) => sum + (Number(d.plannedPax) || 0), 0);
          const nextDefPax = Math.max(0, newGlobalPaxNum - otherPaxSum);
          nextDests = itDests.map((d, idx) =>
            idx === defIdx
              ? {
                ...d,
                plannedPax: String(nextDefPax),
                isAutoDefaultPax: otherPaxSum === 0,
              }
              : d
          );
        }
        return {
          ...it,
          actualPax: value,
          destinations: nextDests,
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
    if (REQUIRES_DATE_BASIS.includes(newSource)) {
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

  const handleConfirmRateDates = () => {
    const {
      slotKey,
      targetRowKey,
      item,
      newSource,
      fromDate: rFrom,
      toDate: rTo,
    } = rateDateModal;

    if (!rFrom) {
      notify.warning('From Date is required.');
      return;
    }
    const finalToDate = rTo || getTodayDateString();
    if (new Date(rFrom) > new Date(finalToDate)) {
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
            rateFromDate: rFrom,
            rateToDate: finalToDate,
            fromDate: rFrom,
            toDate: finalToDate,
          }
          : it
      ),
    }));
    setRateDateModal((prev) => ({ ...prev, isOpen: false }));
    recalculateRecipeCost(slotKey, targetRowKey, item.portionQuantity, item, newSource, {
      fromDate: rFrom,
      toDate: finalToDate,
    });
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

  // Open BOM modal when user clicks Edit Recipes on a slot row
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
    const allIds = existingInSlot.map((r) => r.kitchenMenuItemId).filter(Boolean);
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
      const displayName =
        item.recipeName || item.itemName || item.nameEnglish || item.name;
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
      const normalizedFromDate = normalizeToIsoDate(
        item.fromDate || item.rateFromDate || ''
      );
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
        totalPlannedQty: defaultPlannedQtyStr,
        plannedQty:
          Number(item.plannedQty ?? item.recipeCostingData?.scaledWeight) || 0,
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
          .filter(
            (item) =>
              !existingByMenuItemId.has(Number(item.kitchenMenuItemId || item.id))
          )
          .map((item, idx) =>
            buildNewRecipeEntry(item, existingList.length + idx + 1, idx)
          );

        return { ...prev, [slotDetailId]: [...existingList, ...newEntries] };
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

      return { ...prev, [slotDetailId]: mergedRecipes };
    });

    notify.success(
      mode === 'add'
        ? 'Recipe added to slot. Click "Save Shift" to persist.'
        : 'Recipe updated in slot. Click "Save Shift" to persist.'
    );
  };

  const handleRemoveItem = (slotKey, targetRowKey) => {
    setSlotRecipes((prev) => ({
      ...prev,
      [slotKey]: (prev[slotKey] || []).filter((it) => it.rowKey !== targetRowKey),
    }));
  };

  const handleCostingCalculatedFromSidebar = useCallback((item, costingData) => {
    if (!item || !costingData) return;
    setSlotRecipes((prev) => {
      let changed = false;
      const updated = {};
      for (const [sKey, list] of Object.entries(prev)) {
        updated[sKey] = list.map((it) => {
          if (
            it.rowKey === item.rowKey ||
            it.kitchenMenuItemId === item.kitchenMenuItemId
          ) {
            if (it.recipeCostingData === costingData) return it;
            changed = true;
            const nextTotalPlannedQty =
              costingData.scaledWeight != null
                ? String(costingData.scaledWeight)
                : it.totalPlannedQty;
            const nextPlannedQty =
              costingData.scaledWeight != null
                ? Number(costingData.scaledWeight) || 0
                : it.plannedQty;
            return {
              ...it,
              recipeCostingData: costingData,
              captainRecipes:
                costingData.captainRecipes ||
                costingData.captainReceipes ||
                it.captainRecipes ||
                [],
              costPerPortion:
                costingData.costPerPerson != null
                  ? costingData.costPerPerson
                  : it.costPerPortion,
              totalPlannedQty: nextTotalPlannedQty,
              plannedQty: nextPlannedQty,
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

  const handleUpdateRecipeRawMaterials = useCallback(
    (targetKey, updatedMaterials, meta = {}) => {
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
              return {
                ...it,
                rawMaterials: updatedMaterials,
                hasModifiedRawMaterials: true,
                removedRawMaterialIds: Array.isArray(meta.removedRawMaterialIds)
                  ? meta.removedRawMaterialIds
                  : it.removedRawMaterialIds || [],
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
    },
    []
  );

  const validateShiftDestinationAllocations = () => {
    for (const slot of activeShiftSlots) {
      const slotKey = getSlotKey(slot);
      const slotRecipesList = slotRecipes[slotKey] || [];
      for (const r of slotRecipesList) {
        const itemTotalPax =
          Number(r.actualPax) ||
          Number(r.plannedPax) ||
          Number(activeShift?.plannedPax) ||
          0;
        const itemTotalQty =
          Number(r.totalPlannedQty) || Number(r.plannedQty) || 0;
        const selectedDests = (r.destinations || []).filter(
          (d) => d.selected !== false
        );

        const destPaxSum = selectedDests.reduce(
          (sum, d) => sum + (Number(d.plannedPax) || 0),
          0
        );
        if (destPaxSum > itemTotalPax && itemTotalPax > 0) {
          notify.error(
            `For "${r.itemName || 'Recipe'}", total destination PAX (${destPaxSum}) exceeds Actual PAX (${itemTotalPax}).`
          );
          return false;
        }

        const destQtySum = selectedDests.reduce(
          (sum, d) => sum + (Number(d.plannedQty) || 0),
          0
        );
        if (destQtySum > itemTotalQty && itemTotalQty > 0) {
          notify.error(
            `For "${r.itemName || 'Recipe'}", total destination quantity (${destQtySum.toFixed(2)}) exceeds Total Planned Quantity (${itemTotalQty.toFixed(2)}).`
          );
          return false;
        }
      }
    }
    return true;
  };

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
        const pax = Number(r.actualPax) || Number(activeShift?.plannedPax) || 0;
        const rateSource = r.rateSource || 'LAST_PURCHASE';

        let costingData = r.recipeCostingData;
        if (
          !r.hasModifiedRawMaterials &&
          (!Array.isArray(r.rawMaterials) || r.rawMaterials.length === 0) &&
          (!Array.isArray(costingData?.ingredients) ||
            costingData.ingredients.length === 0) &&
          (!Array.isArray(costingData?.captainRecipes) ||
            costingData.captainRecipes.length === 0)
        ) {
          try {
            const portionVal = Number(r.portionQuantity) || Number(r.portionSize) || 0;
            const rFrom = r.rateFromDate || '';
            const rTo = r.rateToDate || (rFrom ? getTodayDateString() : '');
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
              ...(REQUIRES_DATE_BASIS.includes(rateSource) && rFrom
                ? {
                  fromDate: formatForBackend(rFrom),
                  toDate: formatForBackend(rTo),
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
          (costingData?.unitId &&
            !isNaN(Number(costingData.unitId)) &&
            Number(costingData.unitId) > 0
            ? Number(costingData.unitId)
            : null);
        let resolvedItemUnitId = costingWeightUnitId || extractWeightUnitId(r);

        if (!resolvedItemUnitId) {
          const weightSym =
            costingData?.scaledWeightUnitSymbol ||
            costingData?.displayScaledWeightUnitSymbol ||
            costingData?.uomSymbol ||
            costingData?.baseRecipeUnitSymbol ||
            r.recipeCostingData?.scaledWeightUnitSymbol ||
            r.recipeCostingData?.uomSymbol ||
            r.scaledWeightUnitSymbol ||
            r.uomSymbol ||
            '';
          if (weightSym) {
            resolvedItemUnitId = await resolveRawMaterialUnitIdBySymbol(weightSym);
          }
        }
        if (!resolvedItemUnitId) resolvedItemUnitId = resolvedPortionUnitId || 0;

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
          rawMaterials: mapRawMaterials(
            rawMaterialsToSave,
            rateSource,
            pax,
            r.rawMaterialBrands?.direct
          ),
          captainRecipes: mapCaptainRecipes(
            captainRecipesList,
            rateSource,
            pax,
            r.rawMaterialBrands?.captain
          ),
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

    await saveShiftRecipes({
      mealTypeId: Number(activeShift.mealTypeId),
      menuPlanDayId: Number(activeDay.id),
      remarks: 'Shift Recipes Saved during Approval Review',
      slots: slotGroups,
      userId: currentUserId,
    });
    lastLoadedShiftKeyRef.current = '';
    await loadDayData(activeDay.id);
    return true;
  };

  const handleSaveShiftDraft = async () => {
    if (!activeDay || !activeShift) {
      notify.warning('No active day or shift selected.');
      return;
    }
    const limitCheck = validateShiftSlotItemLimits(activeShiftSlots, slotRecipes, getSlotKey);
    if (!limitCheck.valid) {
      notify.warning(limitCheck.message);
      return;
    }
    if (!validateShiftDestinationAllocations()) return;

    setSavingShift(true);
    try {
      await saveShiftRecipesInternal();
      notify.success('Shift saved successfully.');
    } catch (err) {
      console.error('Failed to save shift recipes:', err);
      notify.error(err, 'Failed to save shift.');
    } finally {
      setSavingShift(false);
    }
  };

  const executePendingSwitch = (pending) => {
    lastLoadedShiftKeyRef.current = '';
    if (pending.type === 'SHIFT') {
      setSelectedMealTypeId(String(pending.targetValue));
    } else if (pending.type === 'DAY') {
      if (pending.targetWeekNum !== null) setSelectedWeek(pending.targetWeekNum);
      applySelectDay(pending.targetValue);
    }
  };

  const handleContinueWithoutSave = () => {
    const pending = unsavedSwitchModal;
    setUnsavedSwitchModal((prev) => ({ ...prev, isOpen: false }));
    executePendingSwitch(pending);
  };

  const handleSaveDraftAndContinue = async () => {
    if (!activeDay || !activeShift) {
      handleContinueWithoutSave();
      return;
    }
    const limitCheck = validateShiftSlotItemLimits(activeShiftSlots, slotRecipes, getSlotKey);
    if (!limitCheck.valid) {
      notify.warning(limitCheck.message);
      return;
    }
    if (!validateShiftDestinationAllocations()) return;

    const pending = unsavedSwitchModal;
    setUnsavedSwitchModal((prev) => ({ ...prev, saving: true }));
    try {
      const ok = await saveShiftRecipesInternal();
      if (!ok) {
        setUnsavedSwitchModal((prev) => ({ ...prev, saving: false }));
        return;
      }
      setUnsavedSwitchModal((prev) => ({ ...prev, isOpen: false, saving: false }));
      executePendingSwitch(pending);
    } catch (err) {
      console.error('Failed to auto-save draft before switch:', err);
      setUnsavedSwitchModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Approval / Rejection Decision Handlers
  const openDecisionModal = async (scope, action) => {
    if (checkingApprovalRecipes) return;

    if (action === 'APPROVED') {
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

    const isReject = action === 'REJECTED';
    let title = '';
    let subtitle = '';

    if (scope === 'SHIFT') {
      title = `${isReject ? 'Reject' : 'Approve'} Shift`;
      subtitle = `${activeDay?.dayOfWeekName || 'Day'} — ${activeShift?.mealTypeName || 'Shift'}`;
    } else if (scope === 'DAYS') {
      title = `${isReject ? 'Reject' : 'Approve'} Selected Days`;
      subtitle = `${selectedDayIdsForApproval.length} day(s) selected in ${planData?.planCode || `MPL-${passedPlanId}`
        }`;
    } else {
      title = `${isReject ? 'Reject' : 'Approve'} Menu Plan`;
      subtitle = `Whole Plan: ${planData?.planCode || `MPL-${passedPlanId}`}`;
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

  const handleConfirmDecision = async () => {
    const {
      scope,
      action,
      remarks: modalRemarks,
      rejectionReason,
    } = decisionModal;
    const planIdNum = Number(planData?.id || menuPlanId || passedPlanId);

    if (action === 'REJECTED' && !rejectionReason.trim()) {
      notify.warning('Rejection reason is mandatory.');
      return;
    }

    if (action === 'APPROVED' && hasUnsavedShiftChanges && activeShift) {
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

      // If production dates, shifts, or destinations were edited, persist them first
      if (hasPlanConfigChanged) {
        const savedOk = await handleSavePlanConfig(false);
        if (!savedOk) {
          setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
          return;
        }
      }

      if (scope === 'SHIFT') {
        if (action === 'APPROVED' && hasUnsavedShiftChanges) {
          await saveShiftRecipesInternal();
        }
        const res = await updateMenuPlanShiftStatus({
          mealTypeId: [Number(activeShift.mealTypeId)],
          menuPlanDayId: Number(activeDay.id),
          menuPlanShiftId: [
            Number(activeShift.id ?? activeShift.menuPlanShiftId ?? 0),
          ],
          rejectionReason:
            action === 'REJECTED' ? rejectionReason.trim() : '',
          remarks:
            modalRemarks.trim() ||
            (action === 'APPROVED' ? 'Shift Approved' : 'Shift Rejected'),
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
                  (d) =>
                    Number(d.id) === id &&
                    ['SEND_FOR_APPROVAL', 'SUBMITTED'].includes(
                      (d.status || '').toUpperCase()
                    )
                )
              )
            );
          }
          await loadDayData(activeDay.id);
        } else {
          await fetchPlanDetails(planIdNum, activeDay.id);
        }
        notify.success(
          `Shift ${action === 'APPROVED' ? 'approved' : 'rejected'} successfully.`
        );
        setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
      } else if (scope === 'DAYS') {
        if (action === 'APPROVED' && hasUnsavedShiftChanges && activeShift) {
          await saveShiftRecipesInternal();
        }
        const res = await updateMenuPlanDayStatus({
          menuPlanDayIds: selectedDayIdsForApproval,
          rejectionReason:
            action === 'REJECTED' ? rejectionReason.trim() : '',
          remarks:
            modalRemarks.trim() ||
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
        notify.success(
          `Selected days ${action === 'APPROVED' ? 'approved' : 'rejected'} successfully.`
        );
        setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
      } else {
        if (action === 'APPROVED' && hasUnsavedShiftChanges && activeShift) {
          await saveShiftRecipesInternal();
        }
        await updateMenuPlanStatus({
          menuPlanId: planIdNum,
          rejectionReason:
            action === 'REJECTED' ? rejectionReason.trim() : '',
          remarks:
            modalRemarks.trim() ||
            (action === 'APPROVED'
              ? 'Menu Plan Approved'
              : 'Menu Plan Rejected'),
          status: action,
          userId: currentUserId,
        });

        setDecisionModal((prev) => ({ ...prev, isOpen: false, submitting: false }));
        notify.success(
          `Menu Plan ${action === 'APPROVED' ? 'approved' : 'rejected'} successfully.`
        );
        navigate('/production/approve-menu-plan');
      }
    } catch (err) {
      console.error('Failed to update menu plan status:', err);
      notify.error(err, 'Failed to update approval status.');
      setDecisionModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  const planStatusLabel = (planData?.status || 'DRAFT').toUpperCase();
  const activeDayStatusLabel = (activeDay?.status || 'DRAFT').toUpperCase();
  const activeShiftStatusLabel = (
    activeShift?.status ||
    activeDayStatusLabel ||
    'DRAFT'
  ).toUpperCase();
  const canActionActiveShift = [
    'SEND_FOR_APPROVAL',
    'SUBMITTED',
    'DRAFT',
  ].includes(activeShiftStatusLabel);

  return (
    <Container>
      <div className="pt-2 pb-12 space-y-4">
        {/* Page Header */}
        <PageHeader
          title={
            <div className="flex items-center gap-2.5 flex-wrap">
              <span>
                {approvalMode === 'REJECTED'
                  ? `Reject Menu Plan${planData?.planCode ? ` (${planData.planCode})` : ''}`
                  : `Approve Menu Plan${planData?.planCode ? ` (${planData.planCode})` : ''}`}
              </span>
              {planData?.status && (
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClasses(
                    planStatusLabel
                  )}`}
                >
                  {planStatusLabel}
                </span>
              )}
              {(hasPlanConfigChanged || hasUnsavedShiftChanges) && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                  Unsaved Edits
                </span>
              )}
            </div>
          }
          description=''
          actions={
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={loadingPlan}
                onClick={() =>
                  fetchPlanDetails(menuPlanId || passedPlanId, selectedDayId)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  size={13}
                  className={loadingPlan ? 'animate-spin text-[#084E92]' : ''}
                />
                Reload
              </button>
              <button
                type="button"
                onClick={() => navigate('/production/approve-menu-plan')}
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Approvals
              </button>
            </div>
          }
        />

        {!passedPlanId ? (
          <div className="bg-white border border-[#E7EAF0] rounded-2xl p-10 text-center text-sm text-slate-500">
            No Menu Plan selected. Please choose a plan from Approve Menu Plan.
          </div>
        ) : loadingPlan ? (
          <div className="flex items-center justify-center gap-2 py-20 bg-white border border-[#E7EAF0] rounded-2xl text-slate-500 text-sm">
            <Loader2 size={18} className="animate-spin text-[#084E92]" />
            Loading menu plan approval workspace…
          </div>
        ) : (
          <>
            {/* Section 1: Plan Scope, Editable Production Dates & Remarks */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-xs space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                    Unit
                  </label>
                  <SearchableSelect
                    name="unit"
                    value={selectedOrgUnitId}
                    onChange={() => { }}
                    options={units.map((u) => ({
                      value: String(u.id),
                      label: getUnitDisplayName(u, u.id),
                    }))}
                    placeholder="Unit"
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
                    onChange={() => { }}
                    options={filteredSubUnits.map((su) => ({
                      value: String(su.id),
                      label: getSubUnitDisplayName(su, su.id),
                    }))}
                    placeholder="None"
                    disabled={true}
                    isClearable={false}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                    Production Start Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-medium rounded-xl border border-[#C3C6D1] bg-white focus:outline-none focus:border-[#084E92]"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                    Production End Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    min={fromDate || undefined}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-medium rounded-xl border border-[#C3C6D1] bg-white focus:outline-none focus:border-[#084E92]"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-600 uppercase block mb-1">
                    Plan Remarks
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional plan remarks..."
                    className="w-full h-10 px-3 text-xs rounded-xl border border-[#C3C6D1] bg-white focus:outline-none focus:border-[#084E92]"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Shifts & Destinations (Spacious Full-Width Cards) */}
            <div className="space-y-4">
              {/* Shifts & Meal Demand Card */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                      <Coffee size={17} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Shifts &amp; Meal Demand
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 sm:ml-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 font-medium">
                        Expected:{' '}
                        <strong className="text-slate-900">{totalExpected}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium">
                        Planned:{' '}
                        <strong className="text-emerald-800">{totalPlanned}</strong>{' '}
                        PAX/day
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenAddShift}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063d73] text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <Plus size={14} />
                    Add Shift
                  </button>
                </div>

                <div className="overflow-x-auto max-h-[280px] overflow-y-auto rounded-xl border border-slate-100">
                  {mealDemandRows.length === 0 ? (
                    <div className="p-8 text-center flex flex-col items-center justify-center bg-slate-50/50">
                      <Utensils size={20} className="text-[#084E92] mb-2" />
                      <p className="text-xs font-semibold text-slate-700">
                        No Shifts Configured
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Click &quot;Add Shift&quot; to assign meal shifts.
                      </p>
                    </div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-100">
                        <tr className="text-slate-400 font-bold uppercase text-[10px] whitespace-nowrap">
                          <th className="py-3 px-4 text-left">MEAL / SHIFT</th>
                          <th className="py-3 px-4 text-left">MEAL STRUCTURE</th>
                          <th className="py-3 px-4 text-left w-40">EXPECTED PAX</th>
                          <th className="py-3 px-4 text-left w-36">BUFFER PAX</th>
                          <th className="py-3 px-4 text-left w-36">PLANNED PAX</th>
                          <th className="py-3 px-4 text-center w-24">ACTIONS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {mealDemandRows.map((row, idx) => (
                          <tr
                            key={`${row.mealTypeId}-${row.mealStructureId}-${idx}`}
                            className="hover:bg-slate-50/60"
                          >
                            <td className="py-3 px-4">
                              <span className="font-bold text-slate-900 text-xs uppercase tracking-tight">
                                {row.mealTypeName}
                              </span>
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenStructurePreview(
                                    row.mealStructureId,
                                    row.mealStructureName,
                                    row.mealTypeName
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50/70 hover:bg-blue-100 text-[#084E92] text-xs font-medium transition cursor-pointer border border-blue-100"
                                title="Click to preview meal structure"
                              >
                                <span>{row.mealStructureName}</span>
                                <Eye size={13} className="shrink-0" />
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={row.expectedPax}
                                onChange={(e) =>
                                  handleRowDemandChange(
                                    idx,
                                    'expectedPax',
                                    e.target.value
                                  )
                                }
                                className="w-32 h-9 px-3 text-xs font-semibold rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                                placeholder="0"
                              />
                            </td>
                            <td className="py-3 px-4">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={row.bufferPax}
                                onChange={(e) =>
                                  handleRowDemandChange(idx, 'bufferPax', e.target.value)
                                }
                                className="w-28 h-9 px-3 text-xs text-center rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                                placeholder="0"
                              />
                            </td>
                            <td className="py-3 px-4">
                              <span className="inline-flex items-center px-3 py-1 rounded-lg bg-slate-100 text-slate-900 font-extrabold text-xs">
                                {row.plannedPax !== '' ? row.plannedPax : '0'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditShift(idx)}
                                  className="p-1.5 text-slate-400 hover:text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer"
                                  title="Edit shift & structure"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveShiftRow(idx)}
                                  className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                                  title="Remove shift"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Destinations Card */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                      <Truck size={17} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Destinations</h3>
                    </div>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 font-semibold sm:ml-2">
                      {destinationRows.length}{' '}
                      {destinationRows.length === 1 ? 'Destination' : 'Destinations'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsDestinationModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063d73] text-white text-xs font-bold transition shadow-xs cursor-pointer"
                  >
                    <Plus size={14} />
                    Add Destination
                  </button>
                </div>

                <div className="overflow-x-auto max-h-[280px] overflow-y-auto rounded-xl border border-slate-100">
                  {destinationRows.length === 0 ? (
                    <div className="p-8 text-center flex flex-col items-center justify-center bg-slate-50/50">
                      <Truck size={20} className="text-[#084E92] mb-2" />
                      <p className="text-xs font-semibold text-slate-700">
                        No Destinations Added
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Click &quot;Add Destination&quot; to map distribution units.
                      </p>
                    </div>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-100">
                        <tr className="text-slate-400 font-bold uppercase text-[10px] whitespace-nowrap">
                          <th className="py-3 px-4 text-left">
                            DESTINATION UNIT / SUB-UNIT
                          </th>
                          <th className="py-3 px-4 text-left w-44">DELIVERY TIME</th>
                          <th className="py-3 px-4 text-left min-w-[220px]">NOTES</th>
                          <th className="py-3 px-4 text-center w-36">
                            TRANSFER REQUIRED
                          </th>
                          <th className="py-3 px-4 text-center w-20">ACTION</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {destinationRows.map((dest, idx) => {
                          const isDefault = isDefaultDestination(dest);
                          const noteKey = `${dest.destinationOutletId}-${dest.destinationSubOutletId || 'none'}`;
                          const resolvedUnit =
                            dest.unitName && !dest.unitName.startsWith('Unit #')
                              ? dest.unitName
                              : getUnitDisplayName(
                                units.find(
                                  (u) => String(u.id) === String(dest.destinationOutletId)
                                ),
                                dest.destinationOutletId
                              );
                          const resolvedSub =
                            dest.subUnitName && !dest.subUnitName.startsWith('Sub-Unit #')
                              ? dest.subUnitName
                              : getSubUnitDisplayName(
                                subUnits.find(
                                  (su) =>
                                    String(su.id) === String(dest.destinationSubOutletId)
                                )
                              );

                          return (
                            <tr
                              key={`${noteKey}-${idx}`}
                              className="hover:bg-slate-50/60"
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-slate-900 text-xs">
                                    {resolvedUnit}
                                    {resolvedSub ? (
                                      <span className="font-semibold text-slate-500">
                                        {' '}
                                        / {resolvedSub}
                                      </span>
                                    ) : null}
                                  </span>
                                  {isDefault && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-[#084E92] border border-blue-200">
                                      Default
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <input
                                  type="time"
                                  value={dest.deliveryTime}
                                  onChange={(e) =>
                                    handleDestinationFieldChange(
                                      idx,
                                      'deliveryTime',
                                      e.target.value
                                    )
                                  }
                                  title={
                                    dest.deliveryTime
                                      ? formatDisplayTime(dest.deliveryTime)
                                      : 'Optional delivery time'
                                  }
                                  className="w-36 h-9 px-3 text-xs font-medium text-slate-700 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                                />
                              </td>
                              <td className="py-3 px-4">
                                <input
                                  type="text"
                                  value={dest.notes}
                                  onChange={(e) =>
                                    handleDestinationFieldChange(
                                      idx,
                                      'notes',
                                      e.target.value
                                    )
                                  }
                                  placeholder="Optional distribution notes..."
                                  className="w-full h-9 px-3 text-xs text-slate-700 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                                />
                              </td>
                              <td className="py-3 px-4 text-center">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={Boolean(dest.isTransferRequired)}
                                  onClick={() =>
                                    handleDestinationFieldChange(
                                      idx,
                                      'isTransferRequired',
                                      !dest.isTransferRequired
                                    )
                                  }
                                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${dest.isTransferRequired
                                    ? 'bg-[#084E92]'
                                    : 'bg-slate-200'
                                    }`}
                                >
                                  <span
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${dest.isTransferRequired
                                      ? 'translate-x-4'
                                      : 'translate-x-0'
                                      }`}
                                  />
                                </button>
                              </td>
                              <td className="py-3 px-4 text-center">
                                <button
                                  type="button"
                                  disabled={isDefault}
                                  onClick={() => handleRemovePlanDestination(idx)}
                                  className={`p-1.5 rounded-lg transition ${isDefault
                                    ? 'text-slate-300 cursor-not-allowed'
                                    : 'text-rose-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer'
                                    }`}
                                  title={
                                    isDefault
                                      ? 'Default unit destination cannot be removed'
                                      : 'Delete destination'
                                  }
                                >
                                  <Trash2 size={14} />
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
            </div>

            {/* Schedule / Shifts / Destinations Save Bar */}
            {hasPlanConfigChanged && (
              <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-amber-900">
                  <AlertCircle size={16} className="text-amber-600 shrink-0" />
                  <span>
                    You have modified the <strong>Production Dates</strong>,{' '}
                    <strong>Shifts</strong>, or <strong>Destinations</strong>. Save plan updates
                    to regenerate/sync day schedules before or during approval.
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 justify-end">
                  <button
                    type="button"
                    disabled={savingPlanConfig}
                    onClick={() => hydratePlanConfig(planData)}
                    className="px-3.5 py-1.5 rounded-xl border border-amber-300 bg-white text-amber-800 hover:bg-amber-50 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    Discard Edits
                  </button>
                  <button
                    type="button"
                    disabled={savingPlanConfig}
                    onClick={() => handleSavePlanConfig(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#084E92] hover:bg-[#063d73] text-white text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    {savingPlanConfig ? (
                      <>
                        <Loader2 size={13} className="animate-spin" />
                        Saving Plan Updates...
                      </>
                    ) : (
                      <>
                        <Save size={13} />
                        Save Plan Updates
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Section 3: Day & Week Selector Strip */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-3 shadow-xs space-y-2.5">
              {(isMultiWeek || submittedDayIds.length > 0) && (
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

                      {Array.from({ length: totalWeeksCount }, (_, i) => i + 1).map(
                        (w) => {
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
                              <span
                                className={
                                  isActiveWeek
                                    ? 'text-white/80 font-medium'
                                    : 'text-slate-400 font-medium'
                                }
                              >
                                ({dayRangeLabel})
                              </span>
                            </button>
                          );
                        }
                      )}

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

                  {submittedDayIds.length > 0 && (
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
                  const isSelected = Number(day.id) === Number(selectedDayId);
                  const dayStatus = (day.status || '').toUpperCase();
                  const isDaySubmitted = ['SEND_FOR_APPROVAL', 'SUBMITTED'].includes(
                    dayStatus
                  );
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
                      onClick={() => handleSelectDay(day.id)}
                      className={`${isCompactWeek ? 'w-full px-2.5 py-2' : 'px-3 py-2'
                        } rounded-xl border text-left transition-all cursor-pointer ${isSelected
                          ? 'bg-[#084E92] text-white border-[#084E92] shadow-xs'
                          : 'bg-slate-50/60 hover:bg-white text-slate-700 border-[#E7EAF0] hover:border-slate-300'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        {isDaySubmitted && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => toggleDayCheckbox(e, day.id)}
                            className="w-3.5 h-3.5 rounded border-slate-300 accent-[#084E92] cursor-pointer shrink-0"
                            title="Select submitted day for batch approval/rejection"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs leading-tight truncate">
                              {displayDayLabel}
                            </span>
                            {dayStatus && (
                              <span
                                title={dayStatus}
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 max-w-[74px] truncate ${getStatusBadgeClasses(
                                  dayStatus,
                                  isSelected
                                )}`}
                              >
                                {dayStatus}
                              </span>
                            )}
                          </div>
                          <div
                            className={`flex items-center gap-1 text-[11px] font-medium mt-0.5 ${isSelected ? 'text-white/85' : 'text-slate-500'
                              }`}
                          >
                            <CalendarIcon size={11} className="shrink-0 opacity-80" />
                            <span className="truncate">{formattedDisplay}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 4: Active Day Shift Tabs + Meal Items Table & Shift Approval */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-xs flex flex-col min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                    <UtensilsCrossed size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {activeDay?.dayOfWeekName || 'Day'} –{' '}
                      {activeShift?.mealTypeName || 'Shift'} Meal Items
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Structure:{' '}
                      <strong className="text-slate-700">
                        {activeShift?.mealStructureName || '—'}
                      </strong>
                      {' | '}
                      Planned PAX:{' '}
                      <strong className="text-[#084E92]">
                        {activeShift?.plannedPax || 0}
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {activeDayShifts.map((s) => {
                    const isActive = String(s.mealTypeId) === String(selectedMealTypeId);
                    const sStatus = (s.status || '').toUpperCase();
                    return (
                      <button
                        key={s.mealTypeId}
                        type="button"
                        onClick={() => handleSelectShift(s.mealTypeId)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${isActive
                          ? 'bg-[#084E92] text-white border-[#084E92] shadow-2xs'
                          : 'bg-slate-50 text-slate-700 border-[#E7EAF0] hover:bg-white'
                          }`}
                      >
                        <span>{s.mealTypeName}</span>
                        {sStatus && sStatus !== 'DRAFT' && (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${getStatusBadgeClasses(
                              sStatus,
                              isActive
                            )}`}
                          >
                            {sStatus}
                          </span>
                        )}
                      </button>
                    );
                  })}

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

              {(activeShiftStatusLabel === 'REJECTED' ||
                activeDayStatusLabel === 'REJECTED') &&
                (activeShift?.rejectionReason || activeDay?.rejectionReason) && (
                  <div className="mt-3 flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                    <div>
                      <span className="font-bold">Rejection Reason: </span>
                      <span>
                        {activeShift?.rejectionReason || activeDay?.rejectionReason}
                      </span>
                    </div>
                  </div>
                )}

              <div className="max-h-[60vh] overflow-y-auto overflow-x-auto w-full mt-3">
                {loadingDaySchedule ? (
                  <div className="flex items-center justify-center gap-2 py-14 text-slate-400 text-xs">
                    <Loader2 size={16} className="animate-spin text-[#084E92]" />
                    Loading day schedule…
                  </div>
                ) : (
                  <table className="w-full text-xs table-auto">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-slate-50 border-y border-slate-100 text-slate-400 font-bold uppercase text-[10px] leading-tight">
                        <th className="py-2.5 px-2 text-left whitespace-nowrap">Category</th>
                        <th className="py-2.5 px-2 text-left whitespace-nowrap">Meal Items</th>
                        <th className="py-2.5 px-1.5 text-left whitespace-nowrap">Actual Pax</th>
                        <th className="py-2.5 px-1.5 text-left whitespace-nowrap">Planned Qty</th>
                        <th className="py-2.5 px-1.5 text-left whitespace-nowrap">Allocated Qty</th>
                        <th className="py-2.5 px-1.5 text-left whitespace-nowrap">Portion</th>
                        <th className="py-2.5 px-1.5 text-left whitespace-nowrap">Cost / Portion (₹)</th>
                        <th className="py-2.5 px-1.5 text-left whitespace-nowrap">Rate Source</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeShiftSlots.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="py-12 text-center text-slate-400 text-xs"
                          >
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
                          const canRemoveCustomSlot =
                            Boolean(slot.isCustomSlot) && !(Number(slot.daySlotId) > 0);

                          if (recipes.length === 0) {
                            return (
                              <tr
                                key={`empty-slot-${slotKey}`}
                                className="hover:bg-slate-50/50 bg-slate-50/20"
                              >
                                <td className="py-3 px-2">
                                  <span className="inline-block max-w-[120px] truncate text-xs font-semibold text-[#084E92]">
                                    {categoryLabel}
                                  </span>
                                </td>
                                <td className="py-3 px-2 text-slate-400 italic whitespace-nowrap">
                                  Not Added
                                </td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-2 text-center">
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
                            const isDateSource = REQUIRES_DATE_BASIS.includes(
                              item.rateSource
                            );
                            const isExpanded = Boolean(expandedItems[item.rowKey]);
                            const itemDestinations = Array.isArray(item.destinations)
                              ? item.destinations
                              : EMPTY_ARRAY;
                            const hasDestinations = itemDestinations.length > 0;
                            const allocatedQtySum = itemDestinations.reduce(
                              (sum, d) => sum + (Number(d.plannedQty) || 0),
                              0
                            );
                            const allocatedPaxSum = itemDestinations.reduce(
                              (sum, d) => sum + (Number(d.plannedPax) || 0),
                              0
                            );
                            const itemTotalPax =
                              Number(item.actualPax) ||
                              Number(item.plannedPax) ||
                              Number(activeShift?.plannedPax) ||
                              Number(activeShift?.expectedPax) ||
                              0;
                            const remainingPax = Math.max(
                              0,
                              itemTotalPax - allocatedPaxSum
                            );
                            const itemTotalQty =
                              Number(item.totalPlannedQty) ||
                              Number(item.plannedQty) ||
                              0;
                            const remainingQty = Math.max(
                              0,
                              Number((itemTotalQty - allocatedQtySum).toFixed(3))
                            );
                            const itemQtyUnit = extractWeightUnitSymbol(item);

                            return (
                              <React.Fragment key={item.rowKey}>
                                <tr className="hover:bg-slate-50/50">
                                  <td className="py-3 px-2.5">
                                    <span
                                      title={item.categoryName || categoryLabel}
                                      className="inline-block max-w-[120px] truncate text-xs font-semibold text-[#084E92]"
                                    >
                                      {item.categoryName || categoryLabel}
                                    </span>
                                  </td>

                                  <td className="py-3 px-2.5">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleItemExpand(slotKey, item)}
                                      className="group flex items-center gap-2 text-left bg-transparent border-0 p-0 cursor-pointer focus:outline-none"
                                      title="Click to toggle Destination Allocation"
                                    >
                                      <MenuItemThumbnail
                                        src={item.imageUrl}
                                        alt={item.itemName}
                                      />
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span
                                          title={item.itemName}
                                          className="font-bold text-slate-900 text-xs whitespace-nowrap group-hover:text-[#084E92] transition-colors"
                                        >
                                          {item.itemName}
                                        </span>
                                        <span className="text-slate-400 group-hover:text-[#084E92] shrink-0">
                                          {isExpanded ? (
                                            <ChevronUp size={13} />
                                          ) : (
                                            <ChevronDown size={13} />
                                          )}
                                        </span>
                                      </div>
                                    </button>
                                  </td>

                                  <td className="py-3 px-2">
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={item.actualPax ?? ''}
                                      onChange={(e) =>
                                        handleActualPaxChange(
                                          slotKey,
                                          item.rowKey,
                                          e.target.value,
                                          item
                                        )
                                      }
                                      placeholder="0"
                                      className="w-12 h-7 px-1.5 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                                    />
                                  </td>

                                  <td className="py-3 px-2">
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
                                        className="w-12 h-7 px-1.5 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
                                      />
                                      <span className="text-[11px] font-medium text-slate-600 shrink-0">
                                        {itemQtyUnit}
                                      </span>
                                    </div>
                                  </td>

                                  <td className="py-3 px-2 whitespace-nowrap">
                                    <span className="text-xs font-bold text-slate-800">
                                      {Number.isInteger(allocatedQtySum)
                                        ? allocatedQtySum
                                        : allocatedQtySum.toFixed(2)}{' '}
                                      {itemQtyUnit}
                                    </span>
                                  </td>

                                  <td className="py-3 px-2">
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
                                        className="w-12 h-7 px-1.5 text-xs font-semibold text-slate-800 text-center bg-white rounded-lg border border-slate-200 focus:outline-none focus:border-[#084E92]"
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

                                  <td className="py-3 px-2 whitespace-nowrap">
                                    <span className="inline-block px-2 py-1 text-[11px] font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg">
                                      ₹{Number(item.costPerPortion || 0).toFixed(2)}
                                    </span>
                                  </td>

                                  <td className="py-3 px-2">
                                    <div className="flex flex-col gap-1 w-[138px]">
                                      <Select
                                        value={item.rateSource || 'LAST_PURCHASE'}
                                        onValueChange={(val) =>
                                          handleRateSourceChange(
                                            slotKey,
                                            item.rowKey,
                                            val,
                                            item
                                          )
                                        }
                                      >
                                        <SelectTrigger className="h-7 w-full px-2 text-[11px] rounded-lg border-slate-200 bg-white">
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
                                          onClick={() =>
                                            setRateDateModal({
                                              isOpen: true,
                                              slotKey,
                                              targetRowKey: item.rowKey,
                                              item,
                                              newSource: item.rateSource,
                                              fromDate: item.rateFromDate || '',
                                              toDate:
                                                item.rateToDate ||
                                                getTodayDateString(),
                                            })
                                          }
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
                                                )} - ${formatDateDisplay(item.rateToDate) ||
                                                'Today'
                                                }`
                                                : 'Set Dates *'}
                                            </span>
                                          </div>
                                          <Pencil
                                            size={9}
                                            className="shrink-0 opacity-70"
                                          />
                                        </button>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-3 px-3">
                                    <div className="flex items-center justify-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleOpenEditForSlot(slotKey, item)
                                        }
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
                                        onClick={() =>
                                          handleRemoveItem(slotKey, item.rowKey)
                                        }
                                        className="p-1 text-red-400 hover:text-red-700 hover:bg-rose-50 rounded transition cursor-pointer shrink-0"
                                        title="Delete Item"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr className="bg-slate-50/40">
                                    <td colSpan={9} className="px-3 py-2.5">
                                      <div className="bg-white border border-blue-100 rounded-xl overflow-hidden shadow-2xs">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleToggleItemExpand(slotKey, item)
                                          }
                                          className="w-full flex items-center justify-between px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 text-left cursor-pointer"
                                        >
                                          <div className="flex items-center gap-3 flex-wrap">
                                            <span className="text-xs font-bold text-slate-800">
                                              Destination Allocation
                                            </span>
                                            {hasDestinations && (
                                              <div className="flex items-center gap-2.5 text-xs font-medium flex-wrap">
                                                <div
                                                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white border ${allocatedPaxSum > itemTotalPax &&
                                                    itemTotalPax > 0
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
                                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-50 text-[#084E92]">
                                                    Rem: {remainingPax}
                                                  </span>
                                                </div>
                                                <div
                                                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white border ${allocatedQtySum > itemTotalQty &&
                                                    itemTotalQty > 0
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
                                                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-50 text-[#084E92]">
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
                                                  className="hover:bg-slate-50/50 bg-white"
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
                                                        className="w-20 h-8 px-2.5 text-xs font-bold text-slate-900 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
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
                                                        handleRemoveItemDestination(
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

              {/* Shift Action Footer */}
              <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5 pt-3.5 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingShift || loadingDaySchedule || !activeShift}
                  onClick={handleSaveShiftDraft}
                  className="px-4 py-2 text-xs font-semibold cursor-pointer rounded-xl border border-[#C3C6D1] bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-400 transition disabled:opacity-60 flex items-center gap-2 shadow-2xs"
                >
                  {savingShift ? (
                    <>
                      <Loader2 size={14} className="animate-spin text-[#084E92]" />
                      Saving Shift...
                    </>
                  ) : (
                    <>
                      <RefreshCw size={14} className="text-[#084E92]" />
                      Save Shift Changes
                    </>
                  )}
                </button>

                {canActionActiveShift ? (
                  <>
                    <button
                      type="button"
                      disabled={!activeShift || loadingDaySchedule}
                      onClick={() => openDecisionModal('SHIFT', 'REJECTED')}
                      className="px-4 py-2 text-xs font-semibold cursor-pointer rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 transition disabled:opacity-60 flex items-center gap-1.5"
                    >
                      <XCircle size={14} />
                      Reject {activeShift?.mealTypeName || 'Shift'}
                    </button>
                    <button
                      type="button"
                      disabled={!activeShift || loadingDaySchedule || checkingApprovalRecipes}
                      onClick={() => openDecisionModal('SHIFT', 'APPROVED')}
                      className="px-4 py-2 text-xs font-semibold cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-60 flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={14} />
                      Approve {activeShift?.mealTypeName || ''} Shift
                    </button>
                  </>
                ) : activeShift ? (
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
                ) : null}
              </div>
            </div>

            {/* Section 5: Overall Costing & Plan / Selected Days Approval Bar */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">
                    Costing Summary
                  </span>
                  <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 mt-0.5">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-xs text-slate-600 font-medium">
                        Total Recipe Cost:
                      </span>
                      <span className="text-xl font-black text-slate-900">
                        ₹{totalRecipesCost.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-xs text-slate-500 font-medium">
                        Food Cost / Meal:
                      </span>
                      <span className="text-sm font-bold text-slate-700">
                        ₹{totalMealCost.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">
                    Production Window
                  </span>
                  <span className="text-xs font-bold text-slate-800 block mt-0.5">
                    {fromDate && toDate
                      ? `${formatDateDisplay(fromDate)} – ${formatDateDisplay(toDate)}`
                      : '—'}{' '}
                    ({totalDaysCount} {totalDaysCount === 1 ? 'Day' : 'Days'})
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 justify-end">
                {selectedDayIdsForApproval.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => openDecisionModal('DAYS', 'REJECTED')}
                      className="px-4 py-2.5 text-xs font-semibold cursor-pointer rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 transition flex items-center gap-1.5"
                    >
                      <XCircle size={14} />
                      Reject Selected Days ({selectedDayIdsForApproval.length})
                    </button>
                    <button
                      type="button"
                      disabled={checkingApprovalRecipes}
                      onClick={() => openDecisionModal('DAYS', 'APPROVED')}
                      className="px-4 py-2.5 text-xs font-semibold cursor-pointer rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition disabled:opacity-60 flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={14} />
                      Approve Selected Days ({selectedDayIdsForApproval.length})
                    </button>
                  </>
                )}

                {planStatusLabel !== 'REJECTED' && (
                  <button
                    type="button"
                    onClick={() => openDecisionModal('PLAN', 'REJECTED')}
                    className="px-5 py-2.5 text-xs font-semibold cursor-pointer rounded-xl border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 transition flex items-center gap-1.5"
                  >
                    <XCircle size={14} />
                    Reject Menu Plan
                  </button>
                )}

                {planStatusLabel !== 'APPROVED' && (
                  <button
                    type="button"
                    disabled={checkingApprovalRecipes}
                    onClick={() => openDecisionModal('PLAN', 'APPROVED')}
                    className="px-6 py-2.5 text-xs font-semibold cursor-pointer rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition disabled:opacity-60 flex items-center gap-1.5 shadow-xs"
                  >
                    <CheckCircle2 size={14} />
                    Approve Menu Plan
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* Modals & Drawers */}
        <AddShiftModal
          isOpen={isShiftModalOpen}
          onClose={() => {
            setIsShiftModalOpen(false);
            setEditingShiftIndex(null);
          }}
          onConfirm={handleShiftModalConfirm}
          organizationId={
            selectedOrgUnitId ||
            (effectiveOutletId ? String(effectiveOutletId) : String(currentOrgId))
          }
          subOutletId={subUnitId}
          initialData={
            editingShiftIndex !== null ? mealDemandRows[editingShiftIndex] : null
          }
        />

        <AddDestinationModal
          isOpen={isDestinationModalOpen}
          onClose={() => setIsDestinationModalOpen(false)}
          onConfirm={handleAddDestinationConfirm}
          units={units}
          subUnits={subUnits}
        />

        <MealStructurePreviewModal
          isOpen={isPreviewModalOpen}
          onClose={() => setIsPreviewModalOpen(false)}
          loading={loadingStructure}
          structure={previewStructureData}
        />

        <MenuPlanConfirmModal
          isOpen={isConfirmModalOpen}
          onClose={() => setIsConfirmModalOpen(false)}
          onConfirm={() => handleSavePlanConfig(true)}
          loading={isConfirmSubmitting}
          confirmationData={confirmData}
        />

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
            const matchSlotKey = Object.keys(slotRecipes || {}).find((sKey) =>
              (slotRecipes[sKey] || []).some(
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
        />

        {/* Decision Confirmation Modal */}
        {decisionModal.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-md overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${decisionModal.action === 'REJECTED'
                      ? 'bg-rose-50 text-rose-600'
                      : 'bg-emerald-50 text-emerald-600'
                      }`}
                  >
                    {decisionModal.action === 'REJECTED' ? (
                      <XCircle size={16} />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {decisionModal.title}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {decisionModal.subtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={decisionModal.submitting}
                  onClick={() =>
                    setDecisionModal((prev) => ({
                      ...prev,
                      isOpen: false,
                      submitting: false,
                    }))
                  }
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 space-y-3.5">
                {hasPlanConfigChanged && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px]">
                    Pending schedule, shift, or destination edits will be saved before{' '}
                    {decisionModal.action === 'REJECTED' ? 'rejection' : 'approval'}.
                  </div>
                )}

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
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Are you sure you want to approve{' '}
                      <strong className="text-slate-900">
                        {decisionModal.subtitle}
                      </strong>
                      ?
                    </p>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">
                        Remarks{' '}
                        <span className="text-[10px] font-normal text-slate-400">
                          (Optional)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={decisionModal.remarks}
                        onChange={(e) =>
                          setDecisionModal((prev) => ({
                            ...prev,
                            remarks: e.target.value,
                          }))
                        }
                        placeholder="Optional approval remarks..."
                        className="w-full h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                <button
                  type="button"
                  disabled={decisionModal.submitting}
                  onClick={() =>
                    setDecisionModal((prev) => ({
                      ...prev,
                      isOpen: false,
                      submitting: false,
                    }))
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
                    : 'bg-emerald-600 hover:bg-emerald-700'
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
                  ) : (
                    <>
                      <CheckCircle2 size={13} />
                      Confirm Approve
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Rate Date Range Modal */}
        {rateDateModal.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 w-full max-w-sm overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                    <CalendarIcon size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Rate Calculation Range
                    </h3>
                    <p className="text-[11px] text-slate-400 truncate max-w-55">
                      {rateDateModal.item?.itemName || 'Item'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRateDateModal((prev) => ({ ...prev, isOpen: false }))
                  }
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 space-y-3.5">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    From Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={rateDateModal.fromDate}
                    onChange={(e) =>
                      setRateDateModal((prev) => ({
                        ...prev,
                        fromDate: e.target.value,
                      }))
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
                      setRateDateModal((prev) => ({
                        ...prev,
                        toDate: e.target.value,
                      }))
                    }
                    className="w-full h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() =>
                    setRateDateModal((prev) => ({ ...prev, isOpen: false }))
                  }
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRateDates}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063d73] rounded-xl transition shadow-xs cursor-pointer"
                >
                  Apply &amp; Recalculate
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
                    setUnsavedSwitchModal((prev) => ({ ...prev, isOpen: false }))
                  }
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 text-xs text-slate-600 leading-relaxed">
                Your shift recipe edits are not saved. Do you want to save them before
                switching?
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                <button
                  type="button"
                  disabled={unsavedSwitchModal.saving}
                  onClick={handleContinueWithoutSave}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Continue without Save
                </button>
                <button
                  type="button"
                  disabled={unsavedSwitchModal.saving}
                  onClick={handleSaveDraftAndContinue}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063d73] rounded-xl transition shadow-xs cursor-pointer"
                >
                  {unsavedSwitchModal.saving && (
                    <Loader2 size={13} className="animate-spin" />
                  )}
                  {unsavedSwitchModal.saving ? 'Saving...' : 'Save Shift'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Destination Info Modal */}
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
                    Add or adjust plan-level destinations in the{' '}
                    <strong>Destinations</strong> card above.
                  </li>
                  <li>
                    Click any <strong>Meal Item</strong> row to expand its mapped
                    destination allocations.
                  </li>
                  <li>
                    Enter <strong>Planned PAX</strong> or{' '}
                    <strong>Planned Quantity</strong> for each destination — the
                    counterpart auto-calculates using portion size.
                  </li>
                  <li>
                    Total allocated PAX and Quantity cannot exceed the item&apos;s{' '}
                    <strong>Actual PAX</strong> and <strong>Planned Qty</strong>.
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

const MenuPlanApprovalReview = () => {
  const { canView } = usePagePermissions('Approve Menu Plan');
  if (canView === false) {
    return <AccessDenied pageTitle="Approve Menu Plan" />;
  }
  return <MenuPlanApprovalReviewContent />;
};

export default MenuPlanApprovalReview;
