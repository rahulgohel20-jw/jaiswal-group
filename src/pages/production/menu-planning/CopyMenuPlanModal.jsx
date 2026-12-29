import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Search,
  Calendar,
  Check,
  Loader2,
  X,
  UtensilsCrossed,
  Trash2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Layers,
  ChefHat,
  Eye,
} from 'lucide-react';
import {
  getAllMenuPlans,
  getMenuPlanById,
  getMenuPlanDayById,
  copyMenuPlan,
} from '@/services/apiServices';
import { notify } from '@/utils/toast';
import { getSlotKey, mergeShiftSlotsWithItemsAndCustom } from './menuPlanUtils';

const parseYMD = (dateStr) => {
  if (!dateStr) return null;
  const clean = String(dateStr).split('T')[0];
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [y, m, d] = parts;
  return new Date(Date.UTC(y, m - 1, d));
};

const formatYMD = (dateObj) => {
  if (!dateObj || Number.isNaN(dateObj.getTime())) return '';
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDateDot = (d) => {
  if (!d) return '—';
  const str = String(d).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  const dateObj = new Date(d);
  if (Number.isNaN(dateObj.getTime())) return str;
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();
  return `${day}.${month}.${year}`;
};

const getWeekdayShort = (dateStr) => {
  const dt = parseYMD(dateStr);
  if (!dt) return '';
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
};

const buildTargetDateRange = (fromStr, toStr) => {
  const start = parseYMD(fromStr);
  const end = parseYMD(toStr);
  if (!start || !end || start > end) return [];
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  const capped = Math.min(Math.max(diffDays, 0), 90);
  const list = [];
  for (let i = 0; i < capped; i++) {
    const dt = new Date(start.getTime());
    dt.setUTCDate(start.getUTCDate() + i);
    const ymd = formatYMD(dt);
    list.push({
      dayNumber: i + 1,
      date: ymd,
      displayDate: formatDateDot(ymd),
      weekday: getWeekdayShort(ymd),
    });
  }
  return list;
};

const getPlanDaysCount = (plan) => {
  if (!plan) return 0;
  if (Number(plan.totalDays) > 0) return Number(plan.totalDays);
  if (Array.isArray(plan.days) && plan.days.length > 0) return plan.days.length;
  if (plan.fromDate && plan.toDate) {
    const start = parseYMD(plan.fromDate);
    const end = parseYMD(plan.toDate);
    if (start && end && end >= start) {
      return Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    }
  }
  return 0;
};

const getMappingKey = (targetDate, targetMealTypeId) =>
  `${targetDate}::${Number(targetMealTypeId)}`;

const getAvailableShiftsForDay = (planDetail, dayObj) => {
  const dayShifts = Array.isArray(dayObj?.shifts) && dayObj.shifts.length > 0 ? dayObj.shifts : null;
  const fallbackStructures = Array.isArray(planDetail?.mealStructures)
    ? planDetail.mealStructures
    : [];
  const sourceList = dayShifts || fallbackStructures;

  const seen = new Set();
  const result = [];
  sourceList.forEach((item) => {
    const mId = Number(item?.mealTypeId ?? 0);
    if (!mId || seen.has(mId)) return;
    seen.add(mId);

    const planStructure = fallbackStructures.find((ms) => Number(ms?.mealTypeId) === mId);
    const shiftId = Number(
      item?.menuPlanDayShiftId ?? item?.menuPlanShiftId ?? (dayShifts ? item?.id : 0) ?? 0
    );

    const mealStructureId = Number(item?.mealStructureId ?? planStructure?.mealStructureId ?? 0);

    result.push({
      mealTypeId: mId,
      mealTypeName:
        item?.mealTypeName ||
        planStructure?.mealTypeName ||
        item?.mealStructureName ||
        `Meal #${mId}`,
      mealStructureId: mealStructureId > 0 ? mealStructureId : 0,
      mealStructureName:
        item?.mealStructureName || planStructure?.mealStructureName || '',
      sourceMenuPlanDayShiftId: shiftId > 0 ? shiftId : 0,
    });
  });
  return result;
};

const buildDayShiftStructureDetails = (planDetail, dayObj) => {
  if (!planDetail && !dayObj) return [];

  const dayShifts = Array.isArray(dayObj?.shifts) && dayObj.shifts.length > 0 ? dayObj.shifts : null;
  const fallbackStructures = Array.isArray(planDetail?.mealStructures)
    ? planDetail.mealStructures
    : [];
  const sourceShifts = dayShifts || fallbackStructures;
  const dayItems = Array.isArray(dayObj?.items) ? dayObj.items : [];

  const seenMealTypes = new Set();
  const shiftsList = [];

  sourceShifts.forEach((shiftItem) => {
    const mId = Number(shiftItem?.mealTypeId ?? 0);
    if (!mId || seenMealTypes.has(mId)) return;
    seenMealTypes.add(mId);

    const planStructure = fallbackStructures.find((ms) => Number(ms?.mealTypeId) === mId);
    const mealTypeName =
      shiftItem?.mealTypeName ||
      planStructure?.mealTypeName ||
      shiftItem?.mealStructureName ||
      `Meal #${mId}`;
    const mealStructureName =
      shiftItem?.mealStructureName || planStructure?.mealStructureName || '';
    const sourceMenuPlanDayShiftId = Number(
      shiftItem?.menuPlanDayShiftId ??
        shiftItem?.menuPlanShiftId ??
        (dayShifts ? shiftItem?.id : 0) ??
        0
    );

    const shiftDayItems = dayItems.filter((it) => Number(it?.mealTypeId) === mId);
    const mergedSlots = mergeShiftSlotsWithItemsAndCustom({
      baseSlots: Array.isArray(shiftItem?.slots) ? shiftItem.slots : [],
      dayItems: shiftDayItems,
      mealTypeId: mId,
    });

    let slots = [];
    if (mergedSlots.length > 0) {
      slots = mergedSlots.map((slot, sIdx) => {
        const slotKey = getSlotKey(slot) || `slot-${mId}-${sIdx}`;
        const categoryLabel =
          slot.slotName ||
          slot.kitchenMenuCategoryName ||
          slot.categoryName ||
          slot.mealSlotName ||
          'Category';

        const fromSlotRecipes = Array.isArray(slot.recipes) ? slot.recipes : [];
        const fromDayItems = shiftDayItems.filter((it) => {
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

        const rawList = fromSlotRecipes.length > 0 ? fromSlotRecipes : fromDayItems;
        const seenRecipes = new Set();
        const recipes = rawList
          .filter((r) => {
            const kId = Number(r.kitchenMenuItemId || r.id || 0);
            const dedupeKey =
              kId > 0
                ? `id-${kId}`
                : `name-${r.recipeName || r.itemName || r.kitchenMenuItemName || ''}`;
            if (seenRecipes.has(dedupeKey)) return false;
            seenRecipes.add(dedupeKey);
            return true;
          })
          .map((r, rIdx) => ({
            rowKey: `${slotKey}-${r.kitchenMenuItemId || r.id || rIdx}-${rIdx}`,
            itemName:
              r.recipeName ||
              r.itemName ||
              r.kitchenMenuItemName ||
              r.name ||
              `Item #${r.kitchenMenuItemId || r.id || rIdx + 1}`,
          }));

        return {
          slotKey,
          categoryLabel,
          recipes,
        };
      });
    } else {
      const fallbackRaw = [
        ...(Array.isArray(shiftItem?.recipes) ? shiftItem.recipes : []),
        ...(Array.isArray(shiftItem?.items) ? shiftItem.items : []),
        ...shiftDayItems,
      ];
      if (fallbackRaw.length > 0) {
        const grouped = new Map();
        const seenRecipes = new Set();
        fallbackRaw.forEach((r, rIdx) => {
          const kId = Number(r.kitchenMenuItemId || r.id || 0);
          const dedupeKey =
            kId > 0
              ? `id-${kId}`
              : `name-${r.recipeName || r.itemName || r.kitchenMenuItemName || rIdx}`;
          if (seenRecipes.has(dedupeKey)) return;
          seenRecipes.add(dedupeKey);

          const categoryLabel =
            r.slotName ||
            r.kitchenMenuCategoryName ||
            r.recipeCategoryName ||
            r.categoryName ||
            'General';
          if (!grouped.has(categoryLabel)) grouped.set(categoryLabel, []);
          grouped.get(categoryLabel).push({
            rowKey: `fb-${mId}-${rIdx}`,
            itemName:
              r.recipeName ||
              r.itemName ||
              r.kitchenMenuItemName ||
              r.name ||
              `Item #${kId || rIdx + 1}`,
          });
        });
        slots = Array.from(grouped.entries()).map(([categoryLabel, recipes], idx) => ({
          slotKey: `fb-slot-${mId}-${idx}`,
          categoryLabel,
          recipes,
        }));
      }
    }

    const totalRecipesCount = slots.reduce((sum, sl) => sum + sl.recipes.length, 0);

    shiftsList.push({
      mealTypeId: mId,
      mealTypeName,
      mealStructureName,
      sourceMenuPlanDayShiftId: sourceMenuPlanDayShiftId > 0 ? sourceMenuPlanDayShiftId : 0,
      slots,
      totalRecipesCount,
    });
  });

  return shiftsList;
};

export const CopyMenuPlanModal = ({
  isOpen,
  onClose,
  targetFromDate = '',
  targetToDate = '',
  targetMenuPlanId = 0,
  targetOrganizationId = 0,
  targetSubOutletId = 0,
  targetProductionsuboutletId = 0,
  targetProductionLocationId = 0,
  targetMealStructures = [],
  remarks = '',
  userId = 1,
  initialMappings = [],
  onCopySuccess,
}) => {
  const [step, setStep] = useState(1);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [advancingStep, setAdvancingStep] = useState(false);
  const [submittingCopy, setSubmittingCopy] = useState(false);
  const [search, setSearch] = useState('');

  // Date range inside modal (initialized from parent form)
  const [fromDate, setFromDate] = useState(targetFromDate || '');
  const [toDate, setToDate] = useState(targetToDate || '');

  // Multiple selected source plans & cached plan/day details
  const [selectedPlanIds, setSelectedPlanIds] = useState([]);
  const [planDetailsMap, setPlanDetailsMap] = useState({});
  const [loadingPlanIds, setLoadingPlanIds] = useState({});
  const [dayDetailsMap, setDayDetailsMap] = useState({});
  const [loadingDayIds, setLoadingDayIds] = useState({});

  // Per-day copy mode ('DAY' | 'SHIFT'), whole-day selections, and shift-wise rows
  const [dayCopyModeByDate, setDayCopyModeByDate] = useState({});
  const [wholeDayByDate, setWholeDayByDate] = useState({});
  const [shiftRowsByDate, setShiftRowsByDate] = useState({});

  // Quick range fill controls
  const [quickStartDay, setQuickStartDay] = useState('1');
  const [quickEndDay, setQuickEndDay] = useState('1');
  const [quickCopyScope, setQuickCopyScope] = useState('DAY');
  const [quickTargetMealTypeId, setQuickTargetMealTypeId] = useState('');
  const [quickSourcePlanId, setQuickSourcePlanId] = useState('');
  const [quickSourceStartIdx, setQuickSourceStartIdx] = useState('0');
  const [quickSourceMealTypeId, setQuickSourceMealTypeId] = useState('');

  // Shift & Structure Recipe Preview Modal state
  const [shiftPreviewModal, setShiftPreviewModal] = useState({
    isOpen: false,
    planId: 0,
    planCode: '',
    mealTypeId: 0,
    mealTypeName: '',
    mealStructureName: '',
    activeDayId: 0,
  });

  const normalizedTargetShifts = useMemo(() => {
    if (!Array.isArray(targetMealStructures)) return [];
    const seen = new Set();
    return targetMealStructures
      .filter((ms) => {
        const mId = Number(ms?.mealTypeId || 0);
        if (!mId || seen.has(mId)) return false;
        seen.add(mId);
        return true;
      })
      .map((ms) => ({
        mealTypeId: Number(ms.mealTypeId),
        mealTypeName: ms.mealTypeName || `Meal #${ms.mealTypeId}`,
        mealStructureId: Number(ms.mealStructureId || 0),
        mealStructureName: ms.mealStructureName || '',
      }));
  }, [targetMealStructures]);

  const fetchPlanDetail = useCallback(async (planId) => {
    const numericId = Number(planId);
    if (!numericId) return null;
    setLoadingPlanIds((prev) => ({ ...prev, [numericId]: true }));
    try {
      const res = await getMenuPlanById(numericId);
      const data = res?.data?.data ?? res?.data ?? null;
      if (data) {
        setPlanDetailsMap((prev) => ({ ...prev, [numericId]: data }));
      }
      return data;
    } catch (err) {
      console.error(`Failed to load plan #${numericId}:`, err);
      notify.error(err, `Failed to load details for Menu Plan #${numericId}.`);
      return null;
    } finally {
      setLoadingPlanIds((prev) => {
        const next = { ...prev };
        delete next[numericId];
        return next;
      });
    }
  }, []);

  const fetchDayDetail = useCallback(async (dayId) => {
    const numericDayId = Number(dayId);
    if (!numericDayId) return null;
    setLoadingDayIds((prev) => ({ ...prev, [numericDayId]: true }));
    try {
      const res = await getMenuPlanDayById(numericDayId);
      const data = res?.data?.data ?? res?.data ?? null;
      setDayDetailsMap((prev) => ({ ...prev, [numericDayId]: data || { _empty: true } }));
      return data;
    } catch (err) {
      console.error(`Failed to load day #${numericDayId}:`, err);
      setDayDetailsMap((prev) => ({ ...prev, [numericDayId]: { _empty: true } }));
      return null;
    } finally {
      setLoadingDayIds((prev) => {
        const next = { ...prev };
        delete next[numericDayId];
        return next;
      });
    }
  }, []);

  // Initialize modal state on open
  useEffect(() => {
    if (!isOpen) {
      setSearch('');
      setStep(1);
      setShiftPreviewModal((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    setFromDate(targetFromDate || '');
    setToDate(targetToDate || '');

    if (Array.isArray(initialMappings) && initialMappings.length > 0) {
      const restoredModes = {};
      const restoredShiftRows = {};
      const restoredPlanIds = [];
      initialMappings.forEach((m, idx) => {
        const tDate = String(m.targetDate || '').split('T')[0];
        const sPlanId = Number(m.sourceMenuPlanId || 0);
        const tMealId = Number(m.targetMealTypeId || m.sourceMealTypeId || 0);
        const sMealId = Number(m.sourceMealTypeId || m.targetMealTypeId || 0);
        if (!tDate || !sPlanId || !tMealId || !sMealId) return;

        restoredModes[tDate] = 'SHIFT';
        if (!restoredShiftRows[tDate]) restoredShiftRows[tDate] = [];
        restoredShiftRows[tDate].push({
          rowId: `restored-${tDate}-${tMealId}-${idx}`,
          sourceMenuPlanId: sPlanId,
          sourceMenuPlanDayId: Number(m.sourceMenuPlanDayId || 0),
          sourceDate: String(m.sourceDate || '').split('T')[0],
          sourceMenuPlanDayShiftId: Number(m.sourceMenuPlanDayShiftId || 0),
          sourceMealTypeId: sMealId,
          targetMealTypeId: tMealId,
        });
        if (!restoredPlanIds.includes(sPlanId)) {
          restoredPlanIds.push(sPlanId);
        }
      });
      setDayCopyModeByDate(restoredModes);
      setWholeDayByDate({});
      setShiftRowsByDate(restoredShiftRows);
      setSelectedPlanIds(restoredPlanIds);
      if (restoredPlanIds[0]) {
        setQuickSourcePlanId(String(restoredPlanIds[0]));
      }
      setStep(2);
      restoredPlanIds.forEach((pid) => {
        if (!planDetailsMap[pid]) {
          fetchPlanDetail(pid);
        }
      });
    } else {
      setDayCopyModeByDate({});
      setWholeDayByDate({});
      setShiftRowsByDate({});
      setSelectedPlanIds([]);
      setQuickCopyScope('DAY');
      setQuickTargetMealTypeId('');
      setQuickSourcePlanId('');
      setQuickStartDay('1');
      setQuickEndDay('1');
      setQuickSourceStartIdx('0');
      setQuickSourceMealTypeId('');
      setStep(1);
    }

    const fetchApprovedPlans = async () => {
      setLoading(true);
      try {
        const extractList = (res) => {
          const payload = res?.data?.data ?? res?.data ?? {};
          if (Array.isArray(payload.content)) return payload.content;
          if (Array.isArray(payload.items)) return payload.items;
          if (Array.isArray(payload)) return payload;
          return [];
        };

        const ELIGIBLE_QUERY_STATUSES = ['APPROVED', 'PRODUCTION_PLANNED', 'CLOSED'];
        const ALLOWED_COPY_STATUS_SET = new Set([
          'APPROVED',
          'PUBLISHED',
          'PARTIALLY_APPROVED',
          'PARTIALLY_PRODUCTION_PLANNED',
          'PRODUCTION_PLANNED',
          'CLOSED',
        ]);

        const responses = await Promise.all(
          ELIGIBLE_QUERY_STATUSES.map((st) =>
            getAllMenuPlans({ status: st, page: 0, size: 100 }).catch(() => null)
          )
        );

        let combined = responses.flatMap((res) => (res ? extractList(res) : []));
        if (responses.some((r) => !r)) {
          const allRes = await getAllMenuPlans({ page: 0, size: 200 }).catch(() => null);
          if (allRes) {
            combined = [...combined, ...extractList(allRes)];
          }
        }

        const uniqueMap = new Map();
        combined.forEach((p) => {
          const id = Number(p?.id ?? 0);
          const st = String(p?.status || '').trim().toUpperCase();
          if (id > 0 && ALLOWED_COPY_STATUS_SET.has(st) && !uniqueMap.has(id)) {
            uniqueMap.set(id, p);
          }
        });

        const sorted = Array.from(uniqueMap.values()).sort((a, b) => Number(b.id) - Number(a.id));
        setPlans(sorted);
      } catch (err) {
        console.error('Failed to fetch copyable menu plans:', err);
        notify.error(err, 'Failed to load menu plans.');
        setPlans([]);
      } finally {
        setLoading(false);
      }
    };

    fetchApprovedPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const targetDates = useMemo(() => buildTargetDateRange(fromDate, toDate), [fromDate, toDate]);

  useEffect(() => {
    if (targetDates.length === 0) return;
    setQuickStartDay((prev) => {
      const n = Number(prev) || 1;
      return String(Math.min(Math.max(n, 1), targetDates.length));
    });
    setQuickEndDay((prev) => {
      const n = Number(prev) || 1;
      if (n <= 1 && targetDates.length > 1) return String(targetDates.length);
      return String(Math.min(Math.max(n, 1), targetDates.length));
    });
  }, [targetDates.length]);

  const filteredPlans = useMemo(() => {
    if (!search.trim()) return plans;
    const q = search.toLowerCase();
    return plans.filter((p) => {
      const code = String(p.planCode || p.id || '').toLowerCase();
      const org = String(p.organizationName || '').toLowerCase();
      const sub = String(p.subOutletName || '').toLowerCase();
      return code.includes(q) || org.includes(q) || sub.includes(q);
    });
  }, [plans, search]);

  const selectedPlansMeta = useMemo(() => {
    return selectedPlanIds.map((pid) => {
      const summary = plans.find((p) => Number(p.id) === Number(pid));
      const detail = planDetailsMap[pid];
      const planCode = detail?.planCode || summary?.planCode || `Plan #${pid}`;
      const days = Array.isArray(detail?.days) ? detail.days : [];
      const totalDays = getPlanDaysCount(detail || summary);
      return {
        id: Number(pid),
        planCode,
        detail,
        days,
        totalDays,
        loading: Boolean(loadingPlanIds[pid]),
      };
    });
  }, [selectedPlanIds, plans, planDetailsMap, loadingPlanIds]);

  const selectedSourceTotalDays = useMemo(() => {
    return selectedPlansMeta.reduce((sum, sp) => sum + (Number(sp.totalDays) || 0), 0);
  }, [selectedPlansMeta]);

  // Open Shift & Structure Recipes Preview Modal
  const handleOpenShiftPreview = async (
    e,
    planOrId,
    { mealTypeId, mealTypeName, mealStructureName = '', activeDayId = 0 }
  ) => {
    if (e) e.stopPropagation();
    const pid = Number(typeof planOrId === 'object' ? planOrId?.id : planOrId);
    const planSummary =
      (typeof planOrId === 'object' ? planOrId : null) ||
      plans.find((p) => Number(p.id) === pid) ||
      planDetailsMap[pid];

    setShiftPreviewModal({
      isOpen: true,
      planId: pid,
      planCode: planSummary?.planCode || `Plan #${pid}`,
      mealTypeId: Number(mealTypeId),
      mealTypeName: mealTypeName || `Meal #${mealTypeId}`,
      mealStructureName: mealStructureName || '',
      activeDayId: Number(activeDayId || 0),
    });

    let detail = planDetailsMap[pid];
    if (!detail) {
      detail = await fetchPlanDetail(pid);
    }

    const days = Array.isArray(detail?.days) ? detail.days : [];
    const targetDayId = Number(activeDayId || days[0]?.id || 0);
    if (targetDayId > 0) {
      setShiftPreviewModal((prev) =>
        prev.isOpen && prev.planId === pid ? { ...prev, activeDayId: targetDayId } : prev
      );
      if (!Object.prototype.hasOwnProperty.call(dayDetailsMap, targetDayId) && !loadingDayIds[targetDayId]) {
        fetchDayDetail(targetDayId);
      }
    }
  };

  const handleSelectPreviewDay = (dayId) => {
    const dId = Number(dayId);
    setShiftPreviewModal((prev) => ({ ...prev, activeDayId: dId }));
    if (dId > 0 && !Object.prototype.hasOwnProperty.call(dayDetailsMap, dId) && !loadingDayIds[dId]) {
      fetchDayDetail(dId);
    }
  };

  const handleTogglePlan = async (plan) => {
    const pid = Number(plan.id);
    const alreadySelected = selectedPlanIds.includes(pid);

    if (alreadySelected) {
      const remaining = selectedPlanIds.filter((id) => id !== pid);
      setSelectedPlanIds(remaining);
      if (String(quickSourcePlanId) === String(pid)) {
        setQuickSourcePlanId(remaining[0] ? String(remaining[0]) : '');
      }
      setWholeDayByDate((prev) => {
        const next = {};
        Object.entries(prev).forEach(([tDate, val]) => {
          if (Number(val?.sourceMenuPlanId) !== pid) {
            next[tDate] = val;
          }
        });
        return next;
      });
      setShiftRowsByDate((prev) => {
        const next = {};
        Object.entries(prev).forEach(([tDate, rows]) => {
          const kept = (rows || []).filter((r) => Number(r.sourceMenuPlanId) !== pid);
          if (kept.length > 0) next[tDate] = kept;
        });
        return next;
      });
      return;
    }

    if (targetDates.length === 0) {
      notify.warning('Please select a valid New Plan From Date and To Date first.');
      return;
    }

    setSelectedPlanIds((prev) => [...prev, pid]);
    setQuickSourcePlanId(String(pid));
    setQuickSourceStartIdx('0');
    setQuickSourceMealTypeId('');

    if (!planDetailsMap[pid]) {
      await fetchPlanDetail(pid);
    }
  };

  const handleNextStep = async () => {
    if (normalizedTargetShifts.length === 0) {
      notify.warning('Please select at least one Shift and Meal Structure before copying a menu plan.');
      return;
    }
    if (!fromDate || !toDate) {
      notify.warning('Please select New Plan From Date and To Date.');
      return;
    }
    if (parseYMD(fromDate) > parseYMD(toDate)) {
      notify.warning('To Date cannot be earlier than From Date.');
      return;
    }
    if (selectedPlanIds.length === 0) {
      notify.warning('Please select at least one source menu plan.');
      return;
    }

    setAdvancingStep(true);
    try {
      const missingIds = selectedPlanIds.filter((pid) => !planDetailsMap[pid]);
      const loadedMap = { ...planDetailsMap };
      if (missingIds.length > 0) {
        const fetched = await Promise.all(missingIds.map((pid) => fetchPlanDetail(pid)));
        missingIds.forEach((pid, idx) => {
          if (fetched[idx]) loadedMap[pid] = fetched[idx];
        });
      }

      const currentDates = buildTargetDateRange(fromDate, toDate);
      const hasExistingMappings = currentDates.some(
        (td) =>
          Boolean(wholeDayByDate[td.date]?.sourceMenuPlanId) ||
          (shiftRowsByDate[td.date] || []).some((r) => Boolean(r.sourceMenuPlanId))
      );

      if (selectedPlanIds.length === 1 && !hasExistingMappings) {
        const firstDetail = loadedMap[selectedPlanIds[0]];
        const sourceDays = Array.isArray(firstDetail?.days) ? firstDetail.days : [];
        if (firstDetail && sourceDays.length > 0) {
          const nextModes = {};
          const nextWholeDay = {};
          currentDates.forEach((td, idx) => {
            if (idx < sourceDays.length) {
              nextModes[td.date] = 'DAY';
              nextWholeDay[td.date] = {
                sourceMenuPlanId: Number(firstDetail.id),
                sourceMenuPlanDayId: Number(sourceDays[idx].id),
              };
            }
          });
          setDayCopyModeByDate((prev) => ({ ...prev, ...nextModes }));
          setWholeDayByDate((prev) => ({ ...prev, ...nextWholeDay }));
        }
      } else if (currentDates.length > 0) {
        const firstUnmapped = currentDates.find(
          (td) =>
            !wholeDayByDate[td.date]?.sourceMenuPlanId &&
            !(shiftRowsByDate[td.date] || []).some((r) => Boolean(r.sourceMenuPlanId))
        );
        if (firstUnmapped) {
          setQuickStartDay(String(firstUnmapped.dayNumber));
          setQuickEndDay(String(currentDates[currentDates.length - 1].dayNumber));
        }
      }

      if (!quickSourcePlanId || !selectedPlanIds.includes(Number(quickSourcePlanId))) {
        setQuickSourcePlanId(String(selectedPlanIds[0]));
      }

      setStep(2);
    } finally {
      setAdvancingStep(false);
    }
  };

  const quickSourceDays = useMemo(() => {
    const sPlanId = Number(quickSourcePlanId);
    const detail = planDetailsMap[sPlanId];
    return Array.isArray(detail?.days) ? detail.days : [];
  }, [quickSourcePlanId, planDetailsMap]);

  const quickSourceAvailableShifts = useMemo(() => {
    const sPlanId = Number(quickSourcePlanId);
    const detail = planDetailsMap[sPlanId];
    if (!detail) return [];
    const srcIdx = Math.min(
      Math.max(0, Number(quickSourceStartIdx) || 0),
      Math.max(quickSourceDays.length - 1, 0)
    );
    const dayObj = quickSourceDays[srcIdx] || null;
    const hydrated = dayObj ? { ...dayObj, ...(dayDetailsMap[Number(dayObj.id)] || {}) } : null;
    return getAvailableShiftsForDay(detail, hydrated);
  }, [quickSourcePlanId, quickSourceStartIdx, quickSourceDays, planDetailsMap, dayDetailsMap]);

  const effectiveQuickSourceShiftId = useMemo(() => {
    if (
      quickSourceMealTypeId &&
      quickSourceAvailableShifts.some(
        (sh) => String(sh.mealTypeId) === String(quickSourceMealTypeId)
      )
    ) {
      return String(quickSourceMealTypeId);
    }
    const targetId =
      quickTargetMealTypeId || String(normalizedTargetShifts[0]?.mealTypeId || '');
    const matching = quickSourceAvailableShifts.find(
      (sh) => String(sh.mealTypeId) === String(targetId)
    );
    return String(matching?.mealTypeId ?? quickSourceAvailableShifts[0]?.mealTypeId ?? '');
  }, [
    quickSourceMealTypeId,
    quickSourceAvailableShifts,
    quickTargetMealTypeId,
    normalizedTargetShifts,
  ]);

  const handleQuickFill = () => {
    const sPlanId = Number(quickSourcePlanId);
    if (!sPlanId) {
      notify.warning('Select a source menu plan first.');
      return;
    }
    const detail = planDetailsMap[sPlanId];
    if (!detail || !Array.isArray(detail.days) || detail.days.length === 0) {
      notify.warning('Selected source plan has no days available to copy.');
      return;
    }
    if (targetDates.length === 0) {
      notify.warning('Please set a valid Target From Date and To Date first.');
      return;
    }

    const startDayNum = Math.max(1, Number(quickStartDay) || 1);
    const endDayNum = Math.max(startDayNum, Number(quickEndDay) || startDayNum);
    const startIdx = Math.min(startDayNum - 1, targetDates.length - 1);
    const endIdx = Math.min(endDayNum - 1, targetDates.length - 1);
    const srcIdx = Math.min(Math.max(0, Number(quickSourceStartIdx) || 0), detail.days.length - 1);
    const srcDay = detail.days[srcIdx];
    if (!srcDay) return;

    const hydratedDay = { ...srcDay, ...(dayDetailsMap[Number(srcDay.id)] || {}) };
    const srcShifts = getAvailableShiftsForDay(detail, hydratedDay);
    const srcYmd = String(srcDay.planDate || '').split('T')[0];

    if (quickCopyScope === 'DAY') {
      for (let i = startIdx; i <= endIdx; i++) {
        const tDate = targetDates[i].date;
        const mode = dayCopyModeByDate[tDate] || 'DAY';
        const hasShiftMapping =
          mode === 'SHIFT' &&
          (shiftRowsByDate[tDate] || []).some((r) => Boolean(r.sourceMenuPlanId));
        if (hasShiftMapping) {
          notify.warning(
            `Day ${i + 1} (${targetDates[i].displayDate}) already has Shift mapping. Clear it first before applying Whole Day copy.`
          );
          return;
        }
      }

      const nextModes = {};
      const nextWholeDay = {};
      for (let i = startIdx; i <= endIdx; i++) {
        const tDate = targetDates[i].date;
        nextModes[tDate] = 'DAY';
        nextWholeDay[tDate] = {
          sourceMenuPlanId: sPlanId,
          sourceMenuPlanDayId: Number(srcDay.id),
        };
      }
      setDayCopyModeByDate((prev) => ({ ...prev, ...nextModes }));
      setWholeDayByDate((prev) => ({ ...prev, ...nextWholeDay }));
      notify.success(
        `Copied whole Day ${srcIdx + 1} from ${detail.planCode || `Plan #${sPlanId}`} to ${endIdx - startIdx + 1} day(s).`
      );
      return;
    }

    for (let i = startIdx; i <= endIdx; i++) {
      const tDate = targetDates[i].date;
      const mode = dayCopyModeByDate[tDate] || 'DAY';
      if (mode === 'DAY' && wholeDayByDate[tDate]?.sourceMenuPlanId) {
        notify.warning(
          `Day ${i + 1} (${targetDates[i].displayDate}) already uses Whole Day copy. Clear it or switch to Shift mode before copying a specific shift.`
        );
        return;
      }
    }

    const targetMealId = Number(
      quickTargetMealTypeId || normalizedTargetShifts[0]?.mealTypeId || 0
    );
    if (!targetMealId) {
      notify.warning('Select a target shift first.');
      return;
    }

    const desiredSrcMealId = Number(effectiveQuickSourceShiftId || 0);
    const matchedSrcShift = srcShifts.find((s) => Number(s.mealTypeId) === desiredSrcMealId);
    if (!matchedSrcShift) {
      notify.warning('Selected source day does not have that source shift.');
      return;
    }

    setDayCopyModeByDate((prev) => {
      const next = { ...prev };
      for (let i = startIdx; i <= endIdx; i++) next[targetDates[i].date] = 'SHIFT';
      return next;
    });
    setShiftRowsByDate((prev) => {
      const next = { ...prev };
      for (let i = startIdx; i <= endIdx; i++) {
        const tDate = targetDates[i].date;
        const existingRows = Array.isArray(next[tDate]) ? [...next[tDate]] : [];
        const existingIdx = existingRows.findIndex(
          (r) => Number(r.targetMealTypeId) === targetMealId
        );
        const newEntry = {
          rowId: existingRows[existingIdx]?.rowId || `qf-${tDate}-${targetMealId}-${Date.now()}`,
          sourceMenuPlanId: sPlanId,
          sourceMenuPlanDayId: Number(srcDay.id),
          sourceDate: srcYmd,
          sourceMenuPlanDayShiftId: matchedSrcShift.sourceMenuPlanDayShiftId || 0,
          sourceMealTypeId: matchedSrcShift.mealTypeId,
          targetMealTypeId: targetMealId,
        };
        if (existingIdx >= 0) {
          existingRows[existingIdx] = newEntry;
        } else {
          existingRows.push(newEntry);
        }
        next[tDate] = existingRows;
      }
      return next;
    });
    notify.success(
      `Mapped ${matchedSrcShift.mealTypeName} from ${detail.planCode || `Plan #${sPlanId}`} to ${endIdx - startIdx + 1} day(s).`
    );
  };

  const createEmptyShiftRow = (targetMealTypeId = 0) => ({
    rowId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sourceMenuPlanId: 0,
    sourceMenuPlanDayId: 0,
    sourceDate: '',
    sourceMenuPlanDayShiftId: 0,
    sourceMealTypeId: 0,
    targetMealTypeId: Number(targetMealTypeId || normalizedTargetShifts[0]?.mealTypeId || 0),
  });

  const handleDayModeChange = (targetDate, nextMode) => {
    setDayCopyModeByDate((prev) => ({ ...prev, [targetDate]: nextMode }));

    if (nextMode === 'SHIFT') {
      const wd = wholeDayByDate[targetDate];
      if (wd?.sourceMenuPlanId) {
        setWholeDayByDate((prev) => {
          const next = { ...prev };
          delete next[targetDate];
          return next;
        });
      }

      setShiftRowsByDate((prev) => {
        const existing = prev[targetDate];
        if (Array.isArray(existing) && existing.length > 0) return prev;

        if (wd?.sourceMenuPlanId && wd?.sourceMenuPlanDayId) {
          const detail = planDetailsMap[Number(wd.sourceMenuPlanId)];
          const srcDay = (detail?.days || []).find(
            (d) => Number(d.id) === Number(wd.sourceMenuPlanDayId)
          );
          if (detail && srcDay) {
            const hydratedDay = { ...srcDay, ...(dayDetailsMap[Number(srcDay.id)] || {}) };
            const shifts = getAvailableShiftsForDay(detail, hydratedDay);
            const srcYmd = String(srcDay.planDate || '').split('T')[0];
            const seeded = normalizedTargetShifts
              .map((ts, idx) => {
                const matched = shifts.find((s) => Number(s.mealTypeId) === Number(ts.mealTypeId));
                if (!matched) return null;
                return {
                  rowId: `seed-${targetDate}-${ts.mealTypeId}-${idx}`,
                  sourceMenuPlanId: Number(wd.sourceMenuPlanId),
                  sourceMenuPlanDayId: Number(srcDay.id),
                  sourceDate: srcYmd,
                  sourceMenuPlanDayShiftId: matched.sourceMenuPlanDayShiftId || 0,
                  sourceMealTypeId: matched.mealTypeId,
                  targetMealTypeId: ts.mealTypeId,
                };
              })
              .filter(Boolean);

            if (seeded.length > 0) {
              return { ...prev, [targetDate]: seeded };
            }
          }
        }

        return { ...prev, [targetDate]: [createEmptyShiftRow()] };
      });
    } else {
      setShiftRowsByDate((prev) => {
        if (!prev[targetDate]) return prev;
        const next = { ...prev };
        delete next[targetDate];
        return next;
      });
    }
  };

  const handleWholeDayPlanChange = (targetDate, nextPlanIdStr) => {
    if (!nextPlanIdStr) {
      setWholeDayByDate((prev) => {
        const next = { ...prev };
        delete next[targetDate];
        return next;
      });
      return;
    }

    const sPlanId = Number(nextPlanIdStr);
    const detail = planDetailsMap[sPlanId];
    const sourceDays = Array.isArray(detail?.days) ? detail.days : [];
    const targetIdx = targetDates.findIndex((td) => td.date === targetDate);
    const fallbackDay =
      sourceDays[Math.min(Math.max(targetIdx, 0), Math.max(sourceDays.length - 1, 0))] ||
      sourceDays[0];

    setWholeDayByDate((prev) => ({
      ...prev,
      [targetDate]: {
        sourceMenuPlanId: sPlanId,
        sourceMenuPlanDayId: fallbackDay ? Number(fallbackDay.id) : 0,
      },
    }));
  };

  const handleWholeDaySourceDayChange = (targetDate, nextDayIdStr) => {
    const existing = wholeDayByDate[targetDate];
    if (!existing) return;
    setWholeDayByDate((prev) => ({
      ...prev,
      [targetDate]: {
        ...existing,
        sourceMenuPlanDayId: Number(nextDayIdStr || 0),
      },
    }));
  };

  const handleAddShiftRowForDay = (targetDate) => {
    const currentRows = Array.isArray(shiftRowsByDate[targetDate])
      ? shiftRowsByDate[targetDate]
      : [createEmptyShiftRow()];
    if (currentRows.length >= normalizedTargetShifts.length) {
      notify.warning('All target shifts are already added for this day. One shift can only be mapped once.');
      return;
    }

    const usedTargetIds = new Set(currentRows.map((r) => Number(r.targetMealTypeId)));
    const nextTarget = normalizedTargetShifts.find((ts) => !usedTargetIds.has(ts.mealTypeId));
    if (!nextTarget) {
      notify.warning('All target shifts are already mapped for this day.');
      return;
    }

    setShiftRowsByDate((prev) => ({
      ...prev,
      [targetDate]: [...currentRows, createEmptyShiftRow(nextTarget.mealTypeId)],
    }));
  };

  const handleRemoveShiftRowForDay = (targetDate, rowId) => {
    setShiftRowsByDate((prev) => {
      const rows = (prev[targetDate] || []).filter((r) => r.rowId !== rowId);
      return {
        ...prev,
        [targetDate]: rows.length > 0 ? rows : [createEmptyShiftRow()],
      };
    });
  };

  const updateShiftRow = (targetDate, rowId, updater) => {
    setShiftRowsByDate((prev) => {
      const rows = (prev[targetDate] || []).map((r) => (r.rowId === rowId ? updater(r) : r));
      return { ...prev, [targetDate]: rows };
    });
  };

  const handleShiftRowPlanChange = (targetDate, rowId, nextPlanIdStr) => {
    if (!nextPlanIdStr) {
      updateShiftRow(targetDate, rowId, (r) => ({
        ...r,
        sourceMenuPlanId: 0,
        sourceMenuPlanDayId: 0,
        sourceDate: '',
        sourceMenuPlanDayShiftId: 0,
        sourceMealTypeId: 0,
      }));
      return;
    }

    const sPlanId = Number(nextPlanIdStr);
    const detail = planDetailsMap[sPlanId];
    const sourceDays = Array.isArray(detail?.days) ? detail.days : [];
    const targetIdx = targetDates.findIndex((td) => td.date === targetDate);
    const fallbackDay =
      sourceDays[Math.min(Math.max(targetIdx, 0), Math.max(sourceDays.length - 1, 0))] ||
      sourceDays[0];

    updateShiftRow(targetDate, rowId, (r) => {
      if (!fallbackDay) {
        return {
          ...r,
          sourceMenuPlanId: sPlanId,
          sourceMenuPlanDayId: 0,
          sourceDate: '',
          sourceMenuPlanDayShiftId: 0,
          sourceMealTypeId: 0,
        };
      }
      const hydratedDay = {
        ...fallbackDay,
        ...(dayDetailsMap[Number(fallbackDay.id)] || {}),
      };
      const shifts = getAvailableShiftsForDay(detail, hydratedDay);
      const chosenShift =
        shifts.find((s) => Number(s.mealTypeId) === Number(r.targetMealTypeId)) ||
        shifts[0] ||
        null;

      return {
        ...r,
        sourceMenuPlanId: sPlanId,
        sourceMenuPlanDayId: Number(fallbackDay.id),
        sourceDate: String(fallbackDay.planDate || '').split('T')[0],
        sourceMenuPlanDayShiftId: chosenShift?.sourceMenuPlanDayShiftId || 0,
        sourceMealTypeId: chosenShift?.mealTypeId || 0,
      };
    });
  };

  const handleShiftRowSourceDayChange = (targetDate, rowId, nextSourceDayIdStr) => {
    updateShiftRow(targetDate, rowId, (r) => {
      const detail = planDetailsMap[Number(r.sourceMenuPlanId)];
      const sourceDays = Array.isArray(detail?.days) ? detail.days : [];
      const chosenDay = sourceDays.find((d) => String(d.id) === String(nextSourceDayIdStr));
      if (!chosenDay) return r;

      const hydratedDay = {
        ...chosenDay,
        ...(dayDetailsMap[Number(chosenDay.id)] || {}),
      };
      const shifts = getAvailableShiftsForDay(detail, hydratedDay);
      const chosenShift =
        shifts.find((s) => Number(s.mealTypeId) === Number(r.sourceMealTypeId)) ||
        shifts.find((s) => Number(s.mealTypeId) === Number(r.targetMealTypeId)) ||
        shifts[0] ||
        null;

      return {
        ...r,
        sourceMenuPlanDayId: Number(chosenDay.id),
        sourceDate: String(chosenDay.planDate || '').split('T')[0],
        sourceMenuPlanDayShiftId: chosenShift?.sourceMenuPlanDayShiftId || 0,
        sourceMealTypeId: chosenShift?.mealTypeId || 0,
      };
    });
  };

  const handleShiftRowSourceShiftChange = (targetDate, rowId, nextSourceMealTypeIdStr) => {
    const sMealId = Number(nextSourceMealTypeIdStr || 0);
    updateShiftRow(targetDate, rowId, (r) => {
      const detail = planDetailsMap[Number(r.sourceMenuPlanId)];
      const chosenDay = (detail?.days || []).find(
        (d) => Number(d.id) === Number(r.sourceMenuPlanDayId)
      );
      const hydratedDay = chosenDay
        ? { ...chosenDay, ...(dayDetailsMap[Number(chosenDay.id)] || {}) }
        : null;
      const shifts = detail ? getAvailableShiftsForDay(detail, hydratedDay) : [];
      const chosenShift = shifts.find((s) => Number(s.mealTypeId) === sMealId) || null;
      return {
        ...r,
        sourceMealTypeId: sMealId,
        sourceMenuPlanDayShiftId: chosenShift?.sourceMenuPlanDayShiftId || 0,
      };
    });
  };

  const handleShiftRowTargetShiftChange = (targetDate, rowId, nextTargetMealTypeIdStr) => {
    const tMealId = Number(nextTargetMealTypeIdStr || 0);
    const currentRows = shiftRowsByDate[targetDate] || [];
    const duplicate = currentRows.some(
      (r) => r.rowId !== rowId && Number(r.targetMealTypeId) === tMealId
    );
    if (duplicate) {
      notify.warning('This shift is already mapped for this day. One shift can only have one mapping.');
      return;
    }

    updateShiftRow(targetDate, rowId, (r) => ({
      ...r,
      targetMealTypeId: tMealId,
    }));
  };

  const handleClearDayMappings = (targetDate) => {
    setWholeDayByDate((prev) => {
      const next = { ...prev };
      delete next[targetDate];
      return next;
    });
    setShiftRowsByDate((prev) => {
      const next = { ...prev };
      delete next[targetDate];
      return next;
    });
  };

  const handleClearAllMappings = () => {
    setWholeDayByDate({});
    setShiftRowsByDate({});
  };

  // Auto-load day details for mapped source days in Step 2 (so sourceMenuPlanDayShiftId & previews stay hydrated)
  useEffect(() => {
    if (!isOpen || step !== 2) return;
    const dayIdsToLoad = new Set();
    Object.values(wholeDayByDate).forEach((wd) => {
      const dId = Number(wd?.sourceMenuPlanDayId || 0);
      if (dId > 0 && !Object.prototype.hasOwnProperty.call(dayDetailsMap, dId) && !loadingDayIds[dId]) {
        dayIdsToLoad.add(dId);
      }
    });
    Object.values(shiftRowsByDate).forEach((rows) => {
      (rows || []).forEach((r) => {
        const dId = Number(r?.sourceMenuPlanDayId || 0);
        if (dId > 0 && !Object.prototype.hasOwnProperty.call(dayDetailsMap, dId) && !loadingDayIds[dId]) {
          dayIdsToLoad.add(dId);
        }
      });
    });
    dayIdsToLoad.forEach((dId) => {
      fetchDayDetail(dId);
    });
  }, [isOpen, step, wholeDayByDate, shiftRowsByDate, dayDetailsMap, loadingDayIds, fetchDayDetail]);

  const validDayMappings = useMemo(() => {
    const list = [];
    const seen = new Set();

    targetDates.forEach((td) => {
      const mode = dayCopyModeByDate[td.date] || 'DAY';

      if (mode === 'DAY') {
        const wd = wholeDayByDate[td.date];
        if (!wd?.sourceMenuPlanId || !wd?.sourceMenuPlanDayId) return;

        const planDetail = planDetailsMap[Number(wd.sourceMenuPlanId)];
        const srcDay = (planDetail?.days || []).find(
          (d) => Number(d.id) === Number(wd.sourceMenuPlanDayId)
        );
        if (!planDetail || !srcDay) return;

        const hydratedDay = { ...srcDay, ...(dayDetailsMap[Number(srcDay.id)] || {}) };
        const availableShifts = getAvailableShiftsForDay(planDetail, hydratedDay);
        const sourceDate = String(srcDay.planDate || '').split('T')[0];

        normalizedTargetShifts.forEach((ts) => {
          const matched = availableShifts.find(
            (s) => Number(s.mealTypeId) === Number(ts.mealTypeId)
          );
          if (!matched) return;

          const dedupeKey = getMappingKey(td.date, ts.mealTypeId);
          if (seen.has(dedupeKey)) return;
          seen.add(dedupeKey);

          const resolvedShiftId = Number(matched.sourceMenuPlanDayShiftId || 0);
          list.push({
            sourceMenuPlanDayId: Number(srcDay.id),
            sourceMenuPlanId: Number(planDetail.id),
            sourceDate,
            targetDate: td.date,
            ...(resolvedShiftId > 0 ? { sourceMenuPlanDayShiftId: resolvedShiftId } : {}),
            sourceMealTypeId: Number(matched.mealTypeId),
            targetMealTypeId: Number(ts.mealTypeId),
          });
        });
        return;
      }

      (shiftRowsByDate[td.date] || []).forEach((row) => {
        if (
          !row.sourceMenuPlanId ||
          !row.sourceMenuPlanDayId ||
          !row.sourceDate ||
          !row.sourceMealTypeId ||
          !row.targetMealTypeId
        ) {
          return;
        }

        const dedupeKey = getMappingKey(td.date, row.targetMealTypeId);
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);

        const planDetail = planDetailsMap[Number(row.sourceMenuPlanId)];
        const srcDay = (planDetail?.days || []).find(
          (d) => Number(d.id) === Number(row.sourceMenuPlanDayId)
        );
        const hydratedDay = srcDay
          ? { ...srcDay, ...(dayDetailsMap[Number(srcDay.id)] || {}) }
          : dayDetailsMap[Number(row.sourceMenuPlanDayId)] || null;
        const availableShifts =
          planDetail || hydratedDay ? getAvailableShiftsForDay(planDetail, hydratedDay) : [];
        const matchedShift = availableShifts.find(
          (s) => Number(s.mealTypeId) === Number(row.sourceMealTypeId)
        );
        const resolvedShiftId = Number(
          row.sourceMenuPlanDayShiftId || matchedShift?.sourceMenuPlanDayShiftId || 0
        );

        list.push({
          sourceMenuPlanDayId: Number(row.sourceMenuPlanDayId),
          sourceMenuPlanId: Number(row.sourceMenuPlanId),
          sourceDate: row.sourceDate,
          targetDate: td.date,
          ...(resolvedShiftId > 0 ? { sourceMenuPlanDayShiftId: resolvedShiftId } : {}),
          sourceMealTypeId: Number(row.sourceMealTypeId),
          targetMealTypeId: Number(row.targetMealTypeId),
        });
      });
    });

    return list;
  }, [
    targetDates,
    dayCopyModeByDate,
    wholeDayByDate,
    shiftRowsByDate,
    normalizedTargetShifts,
    planDetailsMap,
    dayDetailsMap,
  ]);

  const handleApply = async () => {
    if (normalizedTargetShifts.length === 0) {
      notify.warning('Please select at least one Shift and Meal Structure before copying a menu plan.');
      return;
    }
    if (!fromDate || !toDate) {
      notify.warning('Please select Target From Date and To Date.');
      return;
    }
    if (parseYMD(fromDate) > parseYMD(toDate)) {
      notify.warning('To Date cannot be earlier than From Date.');
      return;
    }
    if (!targetOrganizationId) {
      notify.warning('Please select a Unit before copying a menu plan.');
      return;
    }
    if (validDayMappings.length === 0) {
      notify.warning('Please map at least one shift to copy.');
      return;
    }

    for (const td of targetDates) {
      const mode = dayCopyModeByDate[td.date] || 'DAY';
      if (mode === 'SHIFT') {
        const rows = shiftRowsByDate[td.date] || [];
        const seenTargetsOnDay = new Set();
        for (const r of rows) {
          if (r.sourceMenuPlanId && (!r.sourceMenuPlanDayId || !r.sourceMealTypeId)) {
            notify.warning(
              `Day ${td.dayNumber} (${td.displayDate}): Please select a Source Shift or clear the row.`
            );
            return;
          }
          if (!r.sourceMenuPlanId || !r.targetMealTypeId) continue;
          const tId = Number(r.targetMealTypeId);
          if (seenTargetsOnDay.has(tId)) {
            const tName =
              normalizedTargetShifts.find((ts) => ts.mealTypeId === tId)?.mealTypeName || 'shift';
            notify.warning(
              `Day ${td.dayNumber} (${td.displayDate}): ${tName} can only be mapped once per day.`
            );
            return;
          }
          seenTargetsOnDay.add(tId);
        }
      }
    }

    const usedPlanIds = [...new Set(validDayMappings.map((m) => m.sourceMenuPlanId))];
    const usedPlans = usedPlanIds.map((pid) => planDetailsMap[pid]).filter(Boolean);
    const summaryCodes = usedPlans.map((sp) => `#${sp.planCode || sp.id}`).join(', ');

    const payload = {
      targetMenuPlanId: Number(targetMenuPlanId) > 0 ? Number(targetMenuPlanId) : null,
      targetOrganizationId: Number(targetOrganizationId) > 0 ? Number(targetOrganizationId) : null,
      targetSubOutletId: Number(targetSubOutletId) > 0 ? Number(targetSubOutletId) : null,
      targetProductionsuboutletId:
        Number(targetProductionsuboutletId) > 0 ? Number(targetProductionsuboutletId) : null,
      targetProductionLocationId:
        Number(targetProductionLocationId) > 0 ? Number(targetProductionLocationId) : null,
      newFromDate: fromDate,
      newToDate: toDate,
      remarks:
        remarks ||
        (summaryCodes ? `Copied shift-wise from ${summaryCodes}` : 'Copied shift-wise from multiple plans'),
      userId: Number(userId) || 1,
      dayMappings: validDayMappings,
    };

    setSubmittingCopy(true);
    try {
      const res = await copyMenuPlan(payload);
      const copiedPlan = res?.data?.data ?? res?.data ?? null;
      notify.success(
        `Menu Plan copied successfully (${validDayMappings.length} shift mapping${validDayMappings.length === 1 ? '' : 's'}).`
      );
      await onCopySuccess?.(copiedPlan, {
        fromDate,
        toDate,
        dayMappings: validDayMappings,
        sourcePlans: usedPlans,
      });
      onClose();
    } catch (err) {
      console.error('Failed to copy menu plan:', err);
      notify.error(err, 'Failed to copy menu plan.');
    } finally {
      setSubmittingCopy(false);
    }
  };

  // Derived data for Shift & Structure Recipes Preview Modal
  const previewPlanDetail =
    planDetailsMap[shiftPreviewModal.planId] ||
    plans.find((p) => Number(p.id) === Number(shiftPreviewModal.planId)) ||
    null;
  const previewDays = Array.isArray(previewPlanDetail?.days) ? previewPlanDetail.days : [];
  const activePreviewDayBase =
    previewDays.find((d) => Number(d.id) === Number(shiftPreviewModal.activeDayId)) ||
    previewDays[0] ||
    null;
  const activePreviewDayHydrated = activePreviewDayBase
    ? {
        ...activePreviewDayBase,
        ...(dayDetailsMap[Number(activePreviewDayBase.id)] || {}),
      }
    : null;
  const isLoadingPreviewPlan = Boolean(loadingPlanIds[shiftPreviewModal.planId]);
  const isLoadingPreviewDay = Boolean(
    activePreviewDayBase?.id && loadingDayIds[Number(activePreviewDayBase.id)]
  );
  const previewShiftDetails = useMemo(() => {
    if (!activePreviewDayHydrated && !previewPlanDetail) return null;
    const allShifts = buildDayShiftStructureDetails(previewPlanDetail, activePreviewDayHydrated);
    return (
      allShifts.find((s) => Number(s.mealTypeId) === Number(shiftPreviewModal.mealTypeId)) ||
      allShifts.find(
        (s) =>
          shiftPreviewModal.mealTypeName &&
          s.mealTypeName?.toLowerCase() === shiftPreviewModal.mealTypeName.toLowerCase()
      ) ||
      null
    );
  }, [
    previewPlanDetail,
    activePreviewDayHydrated,
    shiftPreviewModal.mealTypeId,
    shiftPreviewModal.mealTypeName,
  ]);

  if (!isOpen) return null;

  const isInvalidDateRange = Boolean(fromDate && toDate && parseYMD(fromDate) > parseYMD(toDate));
  const canProceedToStep2 =
    selectedPlanIds.length > 0 &&
    Boolean(fromDate && toDate) &&
    !isInvalidDateRange &&
    normalizedTargetShifts.length > 0 &&
    !advancingStep;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150">
        <div
          className="w-full max-w-4xl bg-white rounded-2xl border border-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          role="dialog"
          aria-modal="true"
        >
          {/* Header with Stepper */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0 gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 border border-blue-100">
                <Copy size={17} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Copy from Menu Plans
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-3 ml-auto">
              {/* Step Indicator */}
              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                    step === 1
                      ? 'bg-white text-[#084E92] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      step === 1 ? 'bg-[#084E92] text-white' : 'bg-emerald-500 text-white'
                    }`}
                  >
                    {step > 1 ? <Check size={10} strokeWidth={3} /> : '1'}
                  </span>
                  <span>Select Plans</span>
                </button>
                <button
                  type="button"
                  disabled={!canProceedToStep2 && step === 1}
                  onClick={() => (step === 1 ? handleNextStep() : setStep(2))}
                  className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 ${
                    step === 2
                      ? 'bg-white text-[#084E92] shadow-2xs cursor-pointer'
                      : canProceedToStep2
                        ? 'text-slate-600 hover:text-slate-900 cursor-pointer'
                        : 'text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      step === 2 ? 'bg-[#084E92] text-white' : 'bg-slate-300 text-white'
                    }`}
                  >
                    2
                  </span>
                  <span>Map Days</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* STEP 1: Date Range + Select Source Menu Plans */}
          {step === 1 ? (
            <>
              {/* Target Date Range Bar */}
              <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex items-end justify-between gap-4 flex-wrap shrink-0">
                <div className="flex items-end gap-3 flex-wrap">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                      New Plan From Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                      New Plan To Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={toDate}
                      min={fromDate || undefined}
                      onChange={(e) => setToDate(e.target.value)}
                      className="h-9 px-3 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#084E92]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {isInvalidDateRange ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                      <AlertCircle size={13} />
                      To Date must be on or after From Date
                    </span>
                  ) : targetDates.length > 0 ? (
                    <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 text-[#084E92] border border-blue-200 text-xs font-semibold">
                      <Calendar size={13} />
                      <span>{targetDates.length} Target Days</span>
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">
                      Select From &amp; To dates for your new plan.
                    </span>
                  )}
                </div>
              </div>

              {/* Search */}
              <div className="px-5 pt-4 pb-2.5 flex items-center justify-between gap-3 flex-wrap shrink-0">
                <div className="relative flex-1 min-w-[220px]">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder="Search menu plans by code or unit..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-gray-200 bg-white focus:outline-none focus:border-[#084E92] transition"
                  />
                </div>
                <span className="text-xs font-semibold px-3 py-1.5 rounded-xl border text-[#084E92] bg-blue-50 border-blue-100">
                  {selectedPlanIds.length} Plan{selectedPlanIds.length === 1 ? '' : 's'} Selected
                  {selectedSourceTotalDays > 0 &&
                    ` • ${selectedSourceTotalDays} Source Day${selectedSourceTotalDays === 1 ? '' : 's'}`}
                </span>
              </div>

              {/* Plans List (2-column grid on desktop) */}
              <div className="flex-1 overflow-y-auto px-5 pb-5">
                {loading ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
                    <Loader2 size={20} className="animate-spin text-[#084E92]" />
                    <span>Loading menu plans...</span>
                  </div>
                ) : filteredPlans.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 text-xs">
                    No eligible menu plans found matching your search.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {filteredPlans.map((plan) => {
                      const planId = Number(plan.id);
                      const isSelected = selectedPlanIds.includes(planId);
                      const isLoadingDetail = Boolean(loadingPlanIds[planId]);
                      const planDetail = planDetailsMap[planId] || null;
                      const daysCountNum = getPlanDaysCount(planDetail || plan);
                      const daysCount = daysCountNum > 0 ? daysCountNum : '—';

                      const rawStructures =
                        Array.isArray(planDetail?.mealStructures) &&
                        planDetail.mealStructures.length > 0
                          ? planDetail.mealStructures
                          : Array.isArray(plan.mealStructures)
                            ? plan.mealStructures
                            : [];

                      const structureSummaryItems = rawStructures.map((ms) => ({
                        mealTypeId: Number(ms.mealTypeId || 0),
                        mealTypeName: ms.mealTypeName || '',
                        mealStructureName: ms.mealStructureName || '',
                      }));

                      return (
                        <div
                          key={planId}
                          onClick={() => handleTogglePlan(plan)}
                          className={`p-3.5 rounded-xl border text-left transition flex items-start justify-between gap-3 cursor-pointer ${
                            isSelected
                              ? 'border-[#084E92] bg-blue-50/50 ring-1 ring-[#084E92]/30'
                              : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/60'
                          }`}
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-xs text-slate-900">
                                {plan.planCode || `Plan #${planId}`}
                              </span>
                              <span className="text-[10px] font-semibold text-[#084E92] bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                                {daysCount} Days
                              </span>
                              {(() => {
                                const st = String(plan.status || '').toUpperCase();
                                const badgeClass =
                                  st === 'PRODUCTION_PLANNED' || st === 'PARTIALLY_PRODUCTION_PLANNED'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : st === 'CLOSED'
                                      ? 'bg-slate-100 text-slate-700 border-slate-200'
                                      : 'bg-sky-50 text-sky-700 border-sky-200';
                                const label = st
                                  .toLowerCase()
                                  .split('_')
                                  .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
                                  .join(' ');
                                return label ? (
                                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${badgeClass}`}>
                                    {label}
                                  </span>
                                ) : null;
                              })()}
                            </div>

                            <div className="flex items-center gap-2.5 text-[11px] text-slate-500 flex-wrap">
                              <span className="inline-flex items-center gap-1">
                                <Calendar size={11} className="text-slate-400" />
                                {formatDateDot(plan.fromDate)} - {formatDateDot(plan.toDate)}
                              </span>
                              {plan.organizationName && (
                                <span className="text-slate-600 font-medium truncate">
                                  {plan.organizationName}
                                </span>
                              )}
                            </div>

                            {structureSummaryItems.length > 0 && (
                              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                {structureSummaryItems.map((ms, idx) => (
                                  <button
                                    key={`${ms.mealTypeId}-${ms.mealTypeName}-${idx}`}
                                    type="button"
                                    onClick={(e) => handleOpenShiftPreview(e, plan, ms)}
                                    title="Click to view recipes by meal item category"
                                    className="group inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 text-[#084E92] border-0 text-[11px] font-medium transition cursor-pointer"
                                  >
                                    <UtensilsCrossed
                                      size={10}
                                      className="text-slate-500 group-hover:text-[#084E92] shrink-0"
                                    />
                                    <span className="underline decoration-slate-300 group-hover:decoration-[#084E92] underline-offset-2">
                                      {ms.mealTypeName || 'Shift'}
                                      {ms.mealStructureName ? ` • ${ms.mealStructureName}` : ''}
                                    </span>
                                    <Eye
                                      size={11}
                                      className="text-slate-400 group-hover:text-[#084E92] shrink-0"
                                    />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="shrink-0 pt-0.5">
                            {isLoadingDetail ? (
                              <Loader2 size={16} className="animate-spin text-[#084E92]" />
                            ) : (
                              <div
                                className={`w-5 h-5 rounded-md border flex items-center justify-center transition ${
                                  isSelected
                                    ? 'border-[#084E92] bg-[#084E92] text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {isSelected && <Check size={12} strokeWidth={3} />}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step 1 Footer */}
              <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/50 shrink-0">
                <button
                  type="button"
                  onClick={handleNextStep}
                  disabled={!canProceedToStep2}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {advancingStep ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Loading Days...</span>
                    </>
                  ) : (
                    <>
                      <span>Next: Map Days</span>
                      <ArrowRight size={14} />
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            /* STEP 2: Minimal Whole-Day & Shift-Wise Mapping */
            <>
              {/* Compact Top Bar + 2-Row Quick Fill */}
              <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 space-y-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700">
                    <Calendar size={13} className="text-[#084E92]" />
                    {formatDateDot(fromDate)} – {formatDateDot(toDate)}
                  </span>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-xs font-semibold text-[#084E92] hover:underline cursor-pointer"
                    >
                      + Plans ({selectedPlansMeta.length})
                    </button>
                    {(Object.keys(wholeDayByDate).length > 0 ||
                      Object.keys(shiftRowsByDate).length > 0) && (
                      <button
                        type="button"
                        onClick={handleClearAllMappings}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                </div>

                {selectedPlansMeta.length > 0 && targetDates.length > 0 && (
                  <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs">
                    {/* Row 1: From Date & To Date */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          From Date
                        </label>
                        <select
                          value={quickStartDay}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            setQuickStartDay(nextStart);
                            if (Number(quickEndDay) < Number(nextStart)) {
                              setQuickEndDay(nextStart);
                            }
                          }}
                          className="h-8.5 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:outline-none focus:border-[#084E92]"
                        >
                          {targetDates.map((td) => (
                            <option key={td.date} value={td.dayNumber}>
                              Day {td.dayNumber} ({td.displayDate})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          To Date
                        </label>
                        <select
                          value={quickEndDay}
                          onChange={(e) => setQuickEndDay(e.target.value)}
                          className="h-8.5 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:outline-none focus:border-[#084E92]"
                        >
                          {targetDates
                            .filter((td) => td.dayNumber >= Number(quickStartDay || 1))
                            .map((td) => (
                              <option key={td.date} value={td.dayNumber}>
                                Day {td.dayNumber} ({td.displayDate})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {/* Row 2: Whole Day / Shift, Source Plan, Source Day, (Source Shift & Target Shift if Shift) & Apply */}
                    <div className="flex items-end gap-2.5 flex-wrap">
                      <div className="min-w-[120px]">
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          Copy By
                        </label>
                        <select
                          value={quickCopyScope}
                          onChange={(e) => {
                            const mode = e.target.value;
                            setQuickCopyScope(mode);
                            if (mode === 'SHIFT') {
                              setQuickTargetMealTypeId(
                                (prev) => prev || String(normalizedTargetShifts[0]?.mealTypeId || '')
                              );
                            } else {
                              setQuickSourceMealTypeId('');
                            }
                          }}
                          className="h-8.5 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:outline-none focus:border-[#084E92]"
                        >
                          <option value="DAY">Whole Day</option>
                          <option value="SHIFT">Shift</option>
                        </select>
                      </div>

                      <div className="flex-1 min-w-[145px]">
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          Source Plan
                        </label>
                        <select
                          value={quickSourcePlanId}
                          onChange={(e) => {
                            setQuickSourcePlanId(e.target.value);
                            setQuickSourceStartIdx('0');
                            setQuickSourceMealTypeId('');
                          }}
                          className="h-8.5 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:outline-none focus:border-[#084E92]"
                        >
                          <option value="">Select plan...</option>
                          {selectedPlansMeta.map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.planCode} ({sp.days.length}d)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex-1 min-w-[135px]">
                        <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                          Source Day
                        </label>
                        <select
                          value={quickSourceStartIdx}
                          onChange={(e) => setQuickSourceStartIdx(e.target.value)}
                          disabled={quickSourceDays.length === 0}
                          className="h-8.5 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:outline-none focus:border-[#084E92] disabled:opacity-50"
                        >
                          {quickSourceDays.length === 0 ? (
                            <option value="0">Day —</option>
                          ) : (
                            quickSourceDays.map((sd, idx) => (
                              <option key={sd.id} value={idx}>
                                Day {idx + 1} ({formatDateDot(sd.planDate)})
                              </option>
                            ))
                          )}
                        </select>
                      </div>

                      {quickCopyScope === 'SHIFT' && (
                        <>
                          <div className="flex-1 min-w-[150px]">
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                              Source Shift
                            </label>
                            <select
                              value={effectiveQuickSourceShiftId}
                              onChange={(e) => setQuickSourceMealTypeId(e.target.value)}
                              disabled={quickSourceAvailableShifts.length === 0}
                              className="h-8.5 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:outline-none focus:border-[#084E92] disabled:opacity-50"
                            >
                              {quickSourceAvailableShifts.length === 0 ? (
                                <option value="">No shifts</option>
                              ) : (
                                quickSourceAvailableShifts.map((sh) => (
                                  <option key={sh.mealTypeId} value={sh.mealTypeId}>
                                    {sh.mealTypeName}
                                    {sh.mealStructureName ? ` • ${sh.mealStructureName}` : ''}
                                  </option>
                                ))
                              )}
                            </select>
                          </div>

                          <div className="flex-1 min-w-[130px]">
                            <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                              Target Shift
                            </label>
                            <select
                              value={
                                quickTargetMealTypeId ||
                                String(normalizedTargetShifts[0]?.mealTypeId || '')
                              }
                              onChange={(e) => setQuickTargetMealTypeId(e.target.value)}
                              className="h-8.5 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:outline-none focus:border-[#084E92]"
                            >
                              {normalizedTargetShifts.map((ts) => (
                                <option key={ts.mealTypeId} value={ts.mealTypeId}>
                                  {ts.mealTypeName}
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={handleQuickFill}
                        className="h-8.5 px-4 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer shrink-0 ml-auto"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Target Days & Per-Day Whole Day / Shift Mapping Cards */}
              <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
                {targetDates.map((td) => {
                  const dayMode = dayCopyModeByDate[td.date] || 'DAY';
                  const wd = wholeDayByDate[td.date] || {};
                  const wdPlanMeta = wd.sourceMenuPlanId
                    ? selectedPlansMeta.find((sp) => Number(sp.id) === Number(wd.sourceMenuPlanId))
                    : null;
                  const wdSourceDays = wdPlanMeta?.days || [];
                  const wdHasMapping = Boolean(wd.sourceMenuPlanId);

                  const shiftRows =
                    Array.isArray(shiftRowsByDate[td.date]) && shiftRowsByDate[td.date].length > 0
                      ? shiftRowsByDate[td.date]
                      : [createEmptyShiftRow()];
                  const shiftHasMapping = shiftRows.some((r) => Boolean(r.sourceMenuPlanId));
                  const hasAnyMapping = dayMode === 'DAY' ? wdHasMapping : shiftHasMapping;

                  return (
                    <div
                      key={td.date}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                    >
                      {/* Day Header: Date on left, Whole Day / Shift selector (+ Plan/Day if Whole Day) on right */}
                      <div className="px-3.5 py-2.5 bg-slate-50/70 flex items-center justify-between gap-2.5 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-md bg-[#084E92]/10 text-[#084E92] text-xs font-bold flex items-center justify-center shrink-0">
                            {td.dayNumber}
                          </span>
                          <span className="text-xs font-bold text-slate-900">{td.displayDate}</span>
                          <span className="text-[11px] text-slate-400">({td.weekday})</span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <select
                            value={dayMode}
                            onChange={(e) => handleDayModeChange(td.date, e.target.value)}
                            className="h-8 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#084E92]"
                          >
                            <option value="DAY">Whole Day</option>
                            <option value="SHIFT">Shift</option>
                          </select>

                          {dayMode === 'DAY' ? (
                            <>
                              <select
                                value={wd.sourceMenuPlanId ? String(wd.sourceMenuPlanId) : ''}
                                onChange={(e) =>
                                  handleWholeDayPlanChange(td.date, e.target.value)
                                }
                                className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-[#084E92]"
                              >
                                <option value="">Select plan...</option>
                                {selectedPlansMeta.map((sp) => (
                                  <option key={sp.id} value={sp.id}>
                                    {sp.planCode} ({sp.days.length}d)
                                  </option>
                                ))}
                              </select>

                              <select
                                value={
                                  wd.sourceMenuPlanDayId ? String(wd.sourceMenuPlanDayId) : ''
                                }
                                onChange={(e) =>
                                  handleWholeDaySourceDayChange(td.date, e.target.value)
                                }
                                disabled={!wd.sourceMenuPlanId || wdSourceDays.length === 0}
                                className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-[#084E92] disabled:bg-slate-50 disabled:text-slate-400 min-w-[145px]"
                              >
                                {!wd.sourceMenuPlanId ? (
                                  <option value="">Select day...</option>
                                ) : wdSourceDays.length === 0 ? (
                                  <option value="">No days</option>
                                ) : (
                                  wdSourceDays.map((sd, sIdx) => (
                                    <option key={sd.id} value={sd.id}>
                                      Day {sIdx + 1} ({formatDateDot(sd.planDate)})
                                    </option>
                                  ))
                                )}
                              </select>
                            </>
                          ) : (
                            normalizedTargetShifts.length > shiftRows.length && (
                              <button
                                type="button"
                                onClick={() => handleAddShiftRowForDay(td.date)}
                                className="h-8 px-2.5 rounded-lg border border-blue-200 bg-blue-50 text-[#084E92] text-[11px] font-semibold hover:bg-blue-100 transition cursor-pointer"
                              >
                                + Add Shift
                              </button>
                            )
                          )}

                          {hasAnyMapping && (
                            <button
                              type="button"
                              onClick={() => handleClearDayMappings(td.date)}
                              className="text-[11px] font-semibold text-rose-500 hover:text-rose-700 ml-1 cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Shift Mapping Rows — only rendered when "Shift" is selected */}
                      {dayMode === 'SHIFT' && (
                        <div className="border-t border-slate-100 divide-y divide-slate-100">
                          {shiftRows.map((row) => {
                            const chosenPlanMeta = row.sourceMenuPlanId
                              ? selectedPlansMeta.find(
                                  (sp) => Number(sp.id) === Number(row.sourceMenuPlanId)
                                )
                              : null;
                            const sourceDays = chosenPlanMeta?.days || [];
                            const selectedSrcDay = sourceDays.find(
                              (sd) => Number(sd.id) === Number(row.sourceMenuPlanDayId)
                            );
                            const hydratedSrcDay = selectedSrcDay
                              ? {
                                  ...selectedSrcDay,
                                  ...(dayDetailsMap[Number(selectedSrcDay.id)] || {}),
                                }
                              : null;
                            const availableSourceShifts = chosenPlanMeta?.detail
                              ? getAvailableShiftsForDay(chosenPlanMeta.detail, hydratedSrcDay)
                              : [];
                            const selectedSrcShift = availableSourceShifts.find(
                              (s) => Number(s.mealTypeId) === Number(row.sourceMealTypeId)
                            );

                            return (
                              <div
                                key={row.rowId}
                                className="px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                              >
                                <div className="sm:col-span-3">
                                  <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Source Plan
                                  </label>
                                  <select
                                    value={row.sourceMenuPlanId ? String(row.sourceMenuPlanId) : ''}
                                    onChange={(e) =>
                                      handleShiftRowPlanChange(td.date, row.rowId, e.target.value)
                                    }
                                    className="h-8.5 w-full px-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#084E92]"
                                  >
                                    <option value="">Select plan...</option>
                                    {selectedPlansMeta.map((sp) => (
                                      <option key={sp.id} value={sp.id}>
                                        {sp.planCode} ({sp.days.length}d)
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="sm:col-span-3">
                                  <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Source Day
                                  </label>
                                  <select
                                    value={
                                      row.sourceMenuPlanDayId ? String(row.sourceMenuPlanDayId) : ''
                                    }
                                    onChange={(e) =>
                                      handleShiftRowSourceDayChange(
                                        td.date,
                                        row.rowId,
                                        e.target.value
                                      )
                                    }
                                    disabled={!row.sourceMenuPlanId || sourceDays.length === 0}
                                    className="h-8.5 w-full px-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#084E92] disabled:bg-slate-50 disabled:text-slate-400"
                                  >
                                    {!row.sourceMenuPlanId ? (
                                      <option value="">Select plan first</option>
                                    ) : sourceDays.length === 0 ? (
                                      <option value="">No days</option>
                                    ) : (
                                      sourceDays.map((sd, sIdx) => (
                                        <option key={sd.id} value={sd.id}>
                                          Day {sIdx + 1} ({formatDateDot(sd.planDate)})
                                        </option>
                                      ))
                                    )}
                                  </select>
                                </div>

                                <div className="sm:col-span-3">
                                  <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Source Shift
                                  </label>
                                  <select
                                    value={row.sourceMealTypeId ? String(row.sourceMealTypeId) : ''}
                                    onChange={(e) =>
                                      handleShiftRowSourceShiftChange(
                                        td.date,
                                        row.rowId,
                                        e.target.value
                                      )
                                    }
                                    disabled={
                                      !row.sourceMenuPlanDayId ||
                                      availableSourceShifts.length === 0
                                    }
                                    className="h-8.5 w-full px-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#084E92] disabled:bg-slate-50 disabled:text-slate-400"
                                  >
                                    {!row.sourceMenuPlanDayId ? (
                                      <option value="">Select source shift</option>
                                    ) : availableSourceShifts.length === 0 ? (
                                      <option value="">No shifts</option>
                                    ) : (
                                      <>
                                        <option value="">Select source shift</option>
                                        {availableSourceShifts.map((sh) => (
                                          <option key={sh.mealTypeId} value={sh.mealTypeId}>
                                            {sh.mealTypeName}
                                            {sh.mealStructureName
                                              ? ` • ${sh.mealStructureName}`
                                              : ''}
                                          </option>
                                        ))}
                                      </>
                                    )}
                                  </select>
                                </div>

                                <div className="sm:col-span-2">
                                  <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Target Shift
                                  </label>
                                  <select
                                    value={row.targetMealTypeId ? String(row.targetMealTypeId) : ''}
                                    onChange={(e) =>
                                      handleShiftRowTargetShiftChange(
                                        td.date,
                                        row.rowId,
                                        e.target.value
                                      )
                                    }
                                    className="h-8.5 w-full px-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#084E92]"
                                  >
                                    {normalizedTargetShifts.map((ts) => {
                                      const usedByOther = shiftRows.some(
                                        (other) =>
                                          other.rowId !== row.rowId &&
                                          Number(other.targetMealTypeId) === ts.mealTypeId
                                      );
                                      return (
                                        <option
                                          key={ts.mealTypeId}
                                          value={ts.mealTypeId}
                                          disabled={usedByOther}
                                        >
                                          {ts.mealTypeName}
                                          {usedByOther ? ' (Mapped)' : ''}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>

                                <div className="sm:col-span-1 flex items-center justify-end gap-1 h-8.5">
                                  {Boolean(row.sourceMenuPlanId && selectedSrcShift) && (
                                    <button
                                      type="button"
                                      onClick={(e) =>
                                        handleOpenShiftPreview(e, chosenPlanMeta.id, {
                                          mealTypeId: selectedSrcShift.mealTypeId,
                                          mealTypeName: selectedSrcShift.mealTypeName,
                                          mealStructureName: selectedSrcShift.mealStructureName,
                                          activeDayId: row.sourceMenuPlanDayId,
                                        })
                                      }
                                      title="View recipes by meal item category"
                                      className="p-1.5 rounded-lg text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
                                    >
                                      <Eye size={14} />
                                    </button>
                                  )}
                                  {(shiftRows.length > 1 || row.sourceMenuPlanId > 0) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveShiftRowForDay(td.date, row.rowId)
                                      }
                                      title="Remove / clear shift"
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Step 2 Footer */}
              <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50/50 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={submittingCopy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                >
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>

                <button
                  type="button"
                  onClick={handleApply}
                  disabled={validDayMappings.length === 0 || submittingCopy}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submittingCopy ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Copying Menu Plan...</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} />
                      <span>Apply Copy Mapping ({validDayMappings.length} Shifts)</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Shift & Structure Recipes Preview Modal */}
      {shiftPreviewModal.isOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setShiftPreviewModal((prev) => ({ ...prev, isOpen: false }))}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0 border border-blue-100">
                  <UtensilsCrossed size={17} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-slate-900">
                      {shiftPreviewModal.mealTypeName}
                      {shiftPreviewModal.mealStructureName
                        ? ` • ${shiftPreviewModal.mealStructureName}`
                        : ''}
                    </h4>
                    <span className="text-[10px] font-semibold text-[#084E92] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {shiftPreviewModal.planCode}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShiftPreviewModal((prev) => ({ ...prev, isOpen: false }))}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Day Tabs if plan has days */}
            {previewDays.length > 0 && (
              <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center gap-1.5 flex-wrap">
                {previewDays.map((pd, dIdx) => {
                  const isActiveDay = Number(pd.id) === Number(activePreviewDayBase?.id);
                  return (
                    <button
                      key={pd.id || dIdx}
                      type="button"
                      onClick={() => handleSelectPreviewDay(pd.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        isActiveDay
                          ? 'bg-[#084E92] text-white border-[#084E92]'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Day {dIdx + 1}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {isLoadingPreviewPlan || isLoadingPreviewDay ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 size={18} className="animate-spin text-[#084E92]" />
                  <span>Loading categories &amp; recipes...</span>
                </div>
              ) : !previewShiftDetails || previewShiftDetails.slots.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No meal item categories or recipes found for this shift.
                </div>
              ) : (
                previewShiftDetails.slots.map((slot) => (
                  <div
                    key={slot.slotKey}
                    className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                      <div className="flex items-center gap-1.5">
                        <Layers size={13} className="text-[#084E92] shrink-0" />
                        <span className="text-xs font-bold text-slate-900">
                          {slot.categoryLabel}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {slot.recipes.length}{' '}
                        {slot.recipes.length === 1 ? 'Recipe' : 'Recipes'}
                      </span>
                    </div>

                    {slot.recipes.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No recipes added in this category.</p>
                    ) : (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {slot.recipes.map((rec) => (
                          <span
                            key={rec.rowKey}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 shadow-2xs"
                          >
                            <ChefHat size={12} className="text-emerald-600 shrink-0" />
                            <span>{rec.itemName}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Total Recipes:{' '}
                <strong className="text-slate-800">
                  {previewShiftDetails?.totalRecipesCount ?? 0}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setShiftPreviewModal((prev) => ({ ...prev, isOpen: false }))}
                className="px-4 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default CopyMenuPlanModal;
