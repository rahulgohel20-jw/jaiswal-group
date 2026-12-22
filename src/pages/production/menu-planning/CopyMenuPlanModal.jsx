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
  Sparkles,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { getAllMenuPlans, getMenuPlanById, copyMenuPlan } from '@/services/apiServices';
import { notify } from '@/utils/toast';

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

const getAvailableShiftsForDay = (planDetail, dayObj) => {
  const dayShifts = Array.isArray(dayObj?.shifts) && dayObj.shifts.length > 0 ? dayObj.shifts : null;
  const fallbackStructures = Array.isArray(planDetail?.mealStructures) ? planDetail.mealStructures : [];
  const sourceList = dayShifts || fallbackStructures;

  const seen = new Set();
  const result = [];
  sourceList.forEach((item) => {
    const mId = Number(item?.mealTypeId ?? 0);
    if (!mId || seen.has(mId)) return;
    seen.add(mId);
    result.push({
      mealTypeId: mId,
      mealTypeName: item?.mealTypeName || item?.mealStructureName || `Meal #${mId}`,
    });
  });
  return result;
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

  // Multiple selected source plans & fetched full plan details cache
  const [selectedPlanIds, setSelectedPlanIds] = useState([]);
  const [planDetailsMap, setPlanDetailsMap] = useState({});
  const [loadingPlanIds, setLoadingPlanIds] = useState({});

  // Target date -> { sourceMenuPlanId, sourceMenuPlanDayId, sourceDate, mealTypeIds }
  const [mappingsByTargetDate, setMappingsByTargetDate] = useState({});

  // Quick range fill controls
  const [quickStartDay, setQuickStartDay] = useState('1');
  const [quickEndDay, setQuickEndDay] = useState('1');
  const [quickSourcePlanId, setQuickSourcePlanId] = useState('');
  const [quickSourceStartIdx, setQuickSourceStartIdx] = useState('0');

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

  // Initialize modal state on open
  useEffect(() => {
    if (!isOpen) {
      setSearch('');
      setStep(1);
      return;
    }

    setFromDate(targetFromDate || '');
    setToDate(targetToDate || '');

    // Restore initial mappings if user clicked Edit Mapping
    if (Array.isArray(initialMappings) && initialMappings.length > 0) {
      const restoredMap = {};
      const restoredPlanIds = [];
      initialMappings.forEach((m) => {
        const tDate = String(m.targetDate || '').split('T')[0];
        const sPlanId = Number(m.sourceMenuPlanId || 0);
        if (!tDate || !sPlanId) return;
        restoredMap[tDate] = {
          sourceMenuPlanId: sPlanId,
          sourceMenuPlanDayId: Number(m.sourceMenuPlanDayId || 0),
          sourceDate: String(m.sourceDate || '').split('T')[0],
          mealTypeIds: Array.isArray(m.mealTypeIds) ? m.mealTypeIds.map(Number) : [],
        };
        if (!restoredPlanIds.includes(sPlanId)) {
          restoredPlanIds.push(sPlanId);
        }
      });
      setMappingsByTargetDate(restoredMap);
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
      setMappingsByTargetDate({});
      setSelectedPlanIds([]);
      setQuickSourcePlanId('');
      setQuickStartDay('1');
      setQuickEndDay('1');
      setQuickSourceStartIdx('0');
      setStep(1);
    }

    const fetchApprovedPlans = async () => {
      setLoading(true);
      try {
        const res = await getAllMenuPlans({ status: 'APPROVED', page: 0, size: 100 });
        const payload = res?.data?.data ?? res?.data ?? {};
        const rawList = Array.isArray(payload.content)
          ? payload.content
          : Array.isArray(payload.items)
            ? payload.items
            : Array.isArray(payload)
              ? payload
              : [];

        const approvedOnly = rawList.filter((p) => {
          const st = String(p.status || '').toUpperCase();
          return st === 'APPROVED' || st === 'PUBLISHED' || st === 'PARTIALLY_APPROVED';
        });

        setPlans(approvedOnly.length > 0 ? approvedOnly : rawList);
      } catch (err) {
        console.error('Failed to fetch approved menu plans:', err);
        notify.error(err, 'Failed to load approved menu plans.');
        setPlans([]);
      } finally {
        setLoading(false);
      }
    };

    fetchApprovedPlans();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const targetDates = useMemo(() => buildTargetDateRange(fromDate, toDate), [fromDate, toDate]);

  // Keep quick range bounds valid when targetDates changes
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

  const assignDaysFromPlan = useCallback(
    (
      planDetail,
      startTargetIdx = 0,
      endTargetIdx = null,
      sourceDayIdx = 0,
      effectiveDatesOverride = null,
      { sequential = false } = {}
    ) => {
      const sourceDays = Array.isArray(planDetail?.days) ? planDetail.days : [];
      if (!planDetail || sourceDays.length === 0) return 0;

      const effectiveDates = effectiveDatesOverride || buildTargetDateRange(fromDate, toDate);
      if (effectiveDates.length === 0) return 0;

      const finalEndIdx =
        endTargetIdx !== null && endTargetIdx !== undefined
          ? Math.min(endTargetIdx, effectiveDates.length - 1)
          : effectiveDates.length - 1;

      let mappedCount = 0;
      setMappingsByTargetDate((prev) => {
        const next = { ...prev };
        for (let tIdx = startTargetIdx; tIdx <= finalEndIdx; tIdx++) {
          const offset = tIdx - startTargetIdx;
          const srcIdx = sequential ? sourceDayIdx + offset : sourceDayIdx;
          if (srcIdx < 0 || srcIdx >= sourceDays.length) break;

          const targetRow = effectiveDates[tIdx];
          const srcDay = sourceDays[srcIdx];
          const shifts = getAvailableShiftsForDay(planDetail, srcDay);

          next[targetRow.date] = {
            sourceMenuPlanId: Number(planDetail.id),
            sourceMenuPlanDayId: Number(srcDay.id),
            sourceDate: String(srcDay.planDate || '').split('T')[0],
            mealTypeIds: shifts.map((s) => s.mealTypeId),
          };
          mappedCount += 1;
        }
        return next;
      });
      return mappedCount;
    },
    [fromDate, toDate]
  );

  const handleTogglePlan = async (plan) => {
    const pid = Number(plan.id);
    const alreadySelected = selectedPlanIds.includes(pid);

    if (alreadySelected) {
      const remaining = selectedPlanIds.filter((id) => id !== pid);
      setSelectedPlanIds(remaining);
      if (String(quickSourcePlanId) === String(pid)) {
        setQuickSourcePlanId(remaining[0] ? String(remaining[0]) : '');
      }
      setMappingsByTargetDate((prev) => {
        const next = {};
        Object.entries(prev).forEach(([tDate, val]) => {
          if (Number(val.sourceMenuPlanId) !== pid) {
            next[tDate] = val;
          }
        });
        return next;
      });
      return;
    }

    if (targetDates.length === 0) {
      notify.warning('Please select a valid New Plan From Date and To Date first.');
      return;
    }

    const planDays = getPlanDaysCount(planDetailsMap[pid] || plan);
    if (selectedSourceTotalDays + planDays > targetDates.length) {
      notify.warning(
        `New menu plan (${targetDates.length} days) must be greater than or equal to total selected source days (${selectedSourceTotalDays + planDays} days).`
      );
      return;
    }

    setSelectedPlanIds((prev) => [...prev, pid]);
    setQuickSourcePlanId(String(pid));
    setQuickSourceStartIdx('0');

    if (!planDetailsMap[pid]) {
      await fetchPlanDetail(pid);
    }
  };

  const handleNextStep = async () => {
    if (!fromDate || !toDate) {
      notify.warning('Please select New Plan From Date and To Date.');
      return;
    }
    if (parseYMD(fromDate) > parseYMD(toDate)) {
      notify.warning('To Date cannot be earlier than From Date.');
      return;
    }
    if (targetDates.length > 0 && selectedSourceTotalDays > targetDates.length) {
      notify.warning(
        `New menu plan total days (${targetDates.length}) must be >= total source days (${selectedSourceTotalDays}). Please unselect plans or extend the date range.`
      );
      return;
    }
    if (selectedPlanIds.length === 0) {
      notify.warning('Please select at least one source menu plan.');
      return;
    }

    setAdvancingStep(true);
    try {
      // Ensure details for all selected plans are loaded before entering Step 2
      const missingIds = selectedPlanIds.filter((pid) => !planDetailsMap[pid]);
      const loadedMap = { ...planDetailsMap };
      if (missingIds.length > 0) {
        const fetched = await Promise.all(missingIds.map((pid) => fetchPlanDetail(pid)));
        missingIds.forEach((pid, idx) => {
          if (fetched[idx]) loadedMap[pid] = fetched[idx];
        });
      }

      const currentDates = buildTargetDateRange(fromDate, toDate);
      const hasExistingMappings = currentDates.some((td) => Boolean(mappingsByTargetDate[td.date]));

      // Auto-fill sequential mappings if only 1 plan is selected and nothing is mapped yet
      if (selectedPlanIds.length === 1 && !hasExistingMappings) {
        const firstDetail = loadedMap[selectedPlanIds[0]];
        if (firstDetail) {
          assignDaysFromPlan(firstDetail, 0, null, 0, currentDates, { sequential: true });
        }
      } else if (currentDates.length > 0) {
        const firstUnmapped = currentDates.find((td) => !mappingsByTargetDate[td.date]);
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

    const isSequential = quickSourceStartIdx === 'SEQUENTIAL';
    const srcIdx = isSequential ? 0 : Math.min(Math.max(0, Number(quickSourceStartIdx) || 0), detail.days.length - 1);

    const mappedCount = assignDaysFromPlan(detail, startIdx, endIdx, srcIdx, targetDates, {
      sequential: isSequential,
    });

    if (isSequential) {
      const requestedCount = endIdx - startIdx + 1;
      if (detail.days.length < requestedCount) {
        notify.info(
          `Source plan had ${detail.days.length} day(s); mapped ${mappedCount} day(s) sequentially.`
        );
        return;
      }
      notify.success(`Mapped Day ${startIdx + 1} to Day ${endIdx + 1} sequentially from ${detail.planCode || `Plan #${sPlanId}`}.`);
      return;
    }

    const chosenDay = detail.days[srcIdx];
    notify.success(
      `Filled Day ${startIdx + 1}${endIdx > startIdx ? ` to Day ${endIdx + 1}` : ''} with Day ${srcIdx + 1} (${formatDateDot(chosenDay?.planDate)}) from ${detail.planCode || `Plan #${sPlanId}`}.`
    );
  };

  const handleRowPlanChange = (targetDate, nextPlanIdStr) => {
    if (!nextPlanIdStr) {
      setMappingsByTargetDate((prev) => {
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
    const fallbackDay = sourceDays[Math.min(Math.max(targetIdx, 0), Math.max(sourceDays.length - 1, 0))] || sourceDays[0];

    if (!fallbackDay) {
      setMappingsByTargetDate((prev) => ({
        ...prev,
        [targetDate]: {
          sourceMenuPlanId: sPlanId,
          sourceMenuPlanDayId: 0,
          sourceDate: '',
          mealTypeIds: [],
        },
      }));
      return;
    }

    const shifts = getAvailableShiftsForDay(detail, fallbackDay);
    setMappingsByTargetDate((prev) => ({
      ...prev,
      [targetDate]: {
        sourceMenuPlanId: sPlanId,
        sourceMenuPlanDayId: Number(fallbackDay.id),
        sourceDate: String(fallbackDay.planDate || '').split('T')[0],
        mealTypeIds: shifts.map((s) => s.mealTypeId),
      },
    }));
  };

  const handleRowSourceDayChange = (targetDate, nextSourceDayIdStr) => {
    const existing = mappingsByTargetDate[targetDate];
    if (!existing) return;

    const detail = planDetailsMap[Number(existing.sourceMenuPlanId)];
    const sourceDays = Array.isArray(detail?.days) ? detail.days : [];
    const chosenDay = sourceDays.find((d) => String(d.id) === String(nextSourceDayIdStr));
    if (!chosenDay) return;

    const shifts = getAvailableShiftsForDay(detail, chosenDay);
    setMappingsByTargetDate((prev) => ({
      ...prev,
      [targetDate]: {
        ...existing,
        sourceMenuPlanDayId: Number(chosenDay.id),
        sourceDate: String(chosenDay.planDate || '').split('T')[0],
        mealTypeIds: shifts.map((s) => s.mealTypeId),
      },
    }));
  };

  const handleToggleRowMeal = (targetDate, mealTypeId) => {
    const existing = mappingsByTargetDate[targetDate];
    if (!existing) return;

    const currentIds = Array.isArray(existing.mealTypeIds) ? existing.mealTypeIds : [];
    const exists = currentIds.includes(mealTypeId);
    if (exists && currentIds.length === 1) {
      notify.warning('At least one meal type must remain selected for a mapped day.');
      return;
    }

    const nextIds = exists
      ? currentIds.filter((id) => id !== mealTypeId)
      : [...currentIds, mealTypeId];

    setMappingsByTargetDate((prev) => ({
      ...prev,
      [targetDate]: {
        ...existing,
        mealTypeIds: nextIds,
      },
    }));
  };

  const validDayMappings = useMemo(() => {
    return targetDates
      .map((td) => {
        const entry = mappingsByTargetDate[td.date];
        if (!entry || !entry.sourceMenuPlanId || !entry.sourceDate || !entry.sourceMenuPlanDayId) {
          return null;
        }
        return {
          mealTypeIds: (entry.mealTypeIds || []).map(Number).filter((n) => n > 0),
          sourceDate: entry.sourceDate,
          sourceMenuPlanDayId: Number(entry.sourceMenuPlanDayId),
          sourceMenuPlanId: Number(entry.sourceMenuPlanId),
          targetDate: td.date,
        };
      })
      .filter(Boolean);
  }, [targetDates, mappingsByTargetDate]);

  const quickSourceDays = useMemo(() => {
    const sPlanId = Number(quickSourcePlanId);
    const detail = planDetailsMap[sPlanId];
    return Array.isArray(detail?.days) ? detail.days : [];
  }, [quickSourcePlanId, planDetailsMap]);

  const handleApply = async () => {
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
      notify.warning('Please map at least one target day to copy.');
      return;
    }

    const usedPlanIds = [...new Set(validDayMappings.map((m) => m.sourceMenuPlanId))];
    const usedPlans = usedPlanIds.map((pid) => planDetailsMap[pid]).filter(Boolean);
    const summaryCodes = usedPlans
      .map((sp) => `#${sp.planCode || sp.id}`)
      .join(', ');

    const payload = {
      dayMappings: validDayMappings,
      newFromDate: fromDate,
      newToDate: toDate,
      remarks: remarks || (summaryCodes ? `Copied from ${summaryCodes}` : 'Copied Menu Plan'),
      targetMenuPlanId: Number(targetMenuPlanId) || 0,
      targetOrganizationId: Number(targetOrganizationId) || 0,
      targetProductionLocationId: Number(targetProductionLocationId) || 0,
      targetProductionsuboutletId: Number(targetProductionsuboutletId) || 0,
      targetSubOutletId: Number(targetSubOutletId) || 0,
      userId: Number(userId) || 1,
    };

    setSubmittingCopy(true);
    try {
      const res = await copyMenuPlan(payload);
      const copiedPlan = res?.data?.data ?? res?.data ?? null;
      notify.success(
        `Menu Plan copied successfully (${validDayMappings.length} day${validDayMappings.length === 1 ? '' : 's'}).`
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

  if (!isOpen) return null;

  const isInvalidDateRange = Boolean(fromDate && toDate && parseYMD(fromDate) > parseYMD(toDate));
  const exceedsTargetDays = Boolean(targetDates.length > 0 && selectedSourceTotalDays > targetDates.length);
  const canProceedToStep2 =
    selectedPlanIds.length > 0 &&
    Boolean(fromDate && toDate) &&
    !isInvalidDateRange &&
    !exceedsTargetDays &&
    !advancingStep;

  return (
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
                Copy from Approved Menu Plans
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
                onClick={() => step === 1 ? handleNextStep() : setStep(2)}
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
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search approved menu plans by code or unit..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full h-9 pl-9 pr-3 text-xs rounded-xl border border-gray-200 bg-white focus:outline-none focus:border-[#084E92] transition"
                />
              </div>
              <span
                className={`text-xs font-semibold px-3 py-1.5 rounded-xl border ${
                  exceedsTargetDays
                    ? 'text-rose-700 bg-rose-50 border-rose-200'
                    : 'text-[#084E92] bg-blue-50 border-blue-100'
                }`}
              >
                {selectedPlanIds.length} Plan{selectedPlanIds.length === 1 ? '' : 's'} Selected
                {targetDates.length > 0 && ` • ${selectedSourceTotalDays} / ${targetDates.length} Days`}
              </span>
            </div>

            {exceedsTargetDays && (
              <div className="mx-5 mb-2.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center gap-2 shrink-0">
                <AlertCircle size={14} className="shrink-0" />
                <span>
                  Total source days ({selectedSourceTotalDays}) exceeds your new menu plan duration ({targetDates.length} days). Remove a source plan or extend the To Date.
                </span>
              </div>
            )}

            {/* Plans List (2-column grid on desktop) */}
            <div className="flex-1 overflow-y-auto px-5 pb-5">
              {loading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
                  <Loader2 size={20} className="animate-spin text-[#084E92]" />
                  <span>Loading approved menu plans...</span>
                </div>
              ) : filteredPlans.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  No approved menu plans found matching your search.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredPlans.map((plan) => {
                    const planId = Number(plan.id);
                    const isSelected = selectedPlanIds.includes(planId);
                    const isLoadingDetail = Boolean(loadingPlanIds[planId]);
                    const daysCountNum = getPlanDaysCount(plan);
                    const daysCount = daysCountNum > 0 ? daysCountNum : '—';
                    const wouldExceedBudget =
                      !isSelected &&
                      targetDates.length > 0 &&
                      selectedSourceTotalDays + daysCountNum > targetDates.length;

                    const shiftsSummary = Array.isArray(plan.mealStructures)
                      ? plan.mealStructures
                          .map((ms) => ms.mealTypeName || ms.mealStructureName)
                          .filter(Boolean)
                          .join(', ')
                      : '';

                    return (
                      <div
                        key={planId}
                        onClick={() => handleTogglePlan(plan)}
                        className={`p-3.5 rounded-xl border text-left transition flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-[#084E92] bg-blue-50/50 ring-1 ring-[#084E92]/30 cursor-pointer'
                            : wouldExceedBudget
                              ? 'border-slate-200 bg-slate-50/70 opacity-60 cursor-not-allowed'
                              : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/60 cursor-pointer'
                        }`}
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-slate-900">
                              {plan.planCode || `Plan #${planId}`}
                            </span>
                            <span className="text-[10px] font-semibold text-[#084E92] bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                              {daysCount} Days
                            </span>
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

                          {shiftsSummary && (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 truncate">
                              <UtensilsCrossed size={11} className="text-slate-400 shrink-0" />
                              <span className="truncate">{shiftsSummary}</span>
                            </div>
                          )}
                        </div>

                        <div className="shrink-0">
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
          /* STEP 2: Map Target Dates to Selected Menu Plans & Dates */
          <>
            {/* Context + Quick Range Fill Bar */}
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700">
                    <Calendar size={13} className="text-[#084E92]" />
                    {formatDateDot(fromDate)} – {formatDateDot(toDate)} ({targetDates.length} Days)
                  </span>
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 text-[#084E92] border border-blue-200 font-semibold">
                    {validDayMappings.length} / {targetDates.length} Mapped
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs font-semibold text-[#084E92] hover:underline cursor-pointer"
                  >
                    + Change Source Plans ({selectedPlansMeta.length})
                  </button>
                  {Object.keys(mappingsByTargetDate).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMappingsByTargetDate({})}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>
              </div>

              {selectedPlansMeta.length > 0 && targetDates.length > 0 && (
                <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 flex items-end gap-2.5 flex-wrap">

                  <div>
                    <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                      Target From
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
                      className="h-8 px-2 text-xs rounded-lg border border-slate-200 bg-white"
                    >
                      {targetDates.map((td) => (
                        <option key={td.date} value={td.dayNumber}>
                          Day {td.dayNumber} ({td.displayDate})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                      Target To
                    </label>
                    <select
                      value={quickEndDay}
                      onChange={(e) => setQuickEndDay(e.target.value)}
                      className="h-8 px-2 text-xs rounded-lg border border-slate-200 bg-white"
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

                  <div className="flex-1 min-w-[160px]">
                    <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                      Source Plan
                    </label>
                    <select
                      value={quickSourcePlanId}
                      onChange={(e) => {
                        setQuickSourcePlanId(e.target.value);
                        setQuickSourceStartIdx('0');
                      }}
                      className="h-8 w-full px-2 text-xs rounded-lg border border-slate-200 bg-white"
                    >
                      <option value="">Select plan...</option>
                      {selectedPlansMeta.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.planCode} ({sp.days.length}d)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-slate-500 block mb-0.5">
                      Source Day
                    </label>
                    <select
                      value={quickSourceStartIdx}
                      onChange={(e) => setQuickSourceStartIdx(e.target.value)}
                      disabled={quickSourceDays.length === 0}
                      className="h-8 px-2 text-xs rounded-lg border border-slate-200 bg-white disabled:bg-slate-100"
                    >
                      {quickSourceDays.length === 0 ? (
                        <option value="0">—</option>
                      ) : (
                        <>
                          {quickSourceDays.map((sd, idx) => (
                            <option key={sd.id} value={idx}>
                              Day {idx + 1} ({formatDateDot(sd.planDate)})
                            </option>
                          ))}
                          {quickSourceDays.length > 1 && (
                            <option value="SEQUENTIAL">All Days (Sequential 1 → {quickSourceDays.length})</option>
                          )}
                        </>
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleQuickFill}
                    className="h-8 px-3.5 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer shrink-0"
                  >
                    Fill Range
                  </button>
                </div>
              )}
            </div>

            {/* Target Days Mapping Rows */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {targetDates.map((td) => {
                const rowMap = mappingsByTargetDate[td.date];
                const chosenPlanMeta = rowMap
                  ? selectedPlansMeta.find((sp) => Number(sp.id) === Number(rowMap.sourceMenuPlanId))
                  : null;
                const sourceDays = chosenPlanMeta?.days || [];
                const selectedSrcDay = sourceDays.find(
                  (sd) => Number(sd.id) === Number(rowMap?.sourceMenuPlanDayId)
                );
                const availableShifts = chosenPlanMeta?.detail
                  ? getAvailableShiftsForDay(chosenPlanMeta.detail, selectedSrcDay)
                  : [];

                return (
                  <div
                    key={td.date}
                    className={`p-3 rounded-xl border transition ${
                      rowMap
                        ? 'border-slate-200 bg-white shadow-2xs'
                        : 'border-dashed border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      {/* Target Date */}
                      <div className="sm:col-span-3 flex items-center gap-2.5 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                          {td.dayNumber}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate">
                            {td.displayDate}
                          </div>
                          <div className="text-[11px] text-slate-400">{td.weekday}</div>
                        </div>
                      </div>

                      {/* Source Plan Selector */}
                      <div className="sm:col-span-4">
                        <select
                          value={rowMap?.sourceMenuPlanId ? String(rowMap.sourceMenuPlanId) : ''}
                          onChange={(e) => handleRowPlanChange(td.date, e.target.value)}
                          className="h-9 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#084E92]"
                        >
                          <option value="">— Skip / Keep Empty —</option>
                          {selectedPlansMeta.map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.planCode} ({sp.days.length}d)
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Source Date Selector */}
                      <div className="sm:col-span-4">
                        <select
                          value={rowMap?.sourceMenuPlanDayId ? String(rowMap.sourceMenuPlanDayId) : ''}
                          onChange={(e) => handleRowSourceDayChange(td.date, e.target.value)}
                          disabled={!rowMap?.sourceMenuPlanId || sourceDays.length === 0}
                          className="h-9 w-full px-2.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#084E92] disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          {!rowMap?.sourceMenuPlanId ? (
                            <option value="">Select plan first</option>
                          ) : sourceDays.length === 0 ? (
                            <option value="">No source days</option>
                          ) : (
                            sourceDays.map((sd, sIdx) => {
                              const sYmd = String(sd.planDate || '').split('T')[0];
                              return (
                                <option key={sd.id} value={sd.id}>
                                  Day {sIdx + 1} • {formatDateDot(sYmd)} ({getWeekdayShort(sYmd)})
                                </option>
                              );
                            })
                          )}
                        </select>
                      </div>

                      {/* Clear row button */}
                      <div className="sm:col-span-1 flex justify-end">
                        {rowMap && (
                          <button
                            type="button"
                            onClick={() => handleRowPlanChange(td.date, '')}
                            title="Clear day mapping"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Meal Types Toggle Pills */}
                    {rowMap && availableShifts.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center gap-1.5 flex-wrap pl-9">
                        <span className="text-[10px] font-semibold text-slate-400 mr-1">
                          Meals:
                        </span>
                        {availableShifts.map((sh) => {
                          const checked = (rowMap.mealTypeIds || []).includes(sh.mealTypeId);
                          return (
                            <button
                              key={sh.mealTypeId}
                              type="button"
                              onClick={() => handleToggleRowMeal(td.date, sh.mealTypeId)}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition cursor-pointer ${
                                checked
                                  ? 'bg-blue-50 text-[#084E92] border-blue-200'
                                  : 'bg-slate-50 text-slate-400 border-slate-200 hover:text-slate-600'
                              }`}
                            >
                              {sh.mealTypeName}
                            </button>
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
                    <span>Apply Copy Mapping ({validDayMappings.length} Days)</span>
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default CopyMenuPlanModal;
