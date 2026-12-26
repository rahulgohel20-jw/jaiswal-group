import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Calendar,
  UtensilsCrossed,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertCircle,
  ChefHat,
  Eye,
  Info,
  X,
  Pencil,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getMenuPlanById, getMenuPlanDayById } from '@/services/apiServices';
import { notify } from '@/utils/toast';
import RightDrawerRecipeSnapshot from './RightDrawerRecipeSnapshot';
import { getSlotKey, mergeShiftSlotsWithItemsAndCustom } from './menuPlanUtils';

const DAY_STATUS_CONFIG = {
  APPROVED: {
    label: 'Approved',
    light: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    selected: 'bg-emerald-400/30 text-white border-emerald-300/40',
  },
  REJECTED: {
    label: 'Rejected',
    light: 'bg-rose-50 text-rose-700 border-rose-200',
    selected: 'bg-rose-400/30 text-white border-rose-300/40',
  },
  SEND_FOR_APPROVAL: {
    label: 'Send For Approval',
    light: 'bg-blue-50 text-[#084E92] border-blue-200',
    selected: 'bg-white/20 text-white border-white/30',
  },
  SUBMITTED: {
    label: 'Send For Approval',
    light: 'bg-blue-50 text-[#084E92] border-blue-200',
    selected: 'bg-white/20 text-white border-white/30',
  },
  PARTIALLY_APPROVED: {
    label: 'Partially Approved',
    light: 'bg-amber-50 text-amber-700 border-amber-200',
    selected: 'bg-amber-400/30 text-white border-amber-300/40',
  },
  DRAFT: {
    label: 'Draft',
    light: 'bg-slate-100 text-slate-600 border-slate-200',
    selected: 'bg-white/20 text-white border-white/30',
  },
};

const getStatusBadgeClasses = (status, isSelectedCard = false) => {
  const s = (status || '').toUpperCase();
  if (isSelectedCard) {
    if (s === 'APPROVED') return 'bg-emerald-400/30 text-white border-emerald-300/40';
    if (s === 'REJECTED') return 'bg-rose-400/30 text-white border-rose-300/40';
    if (s === 'PARTIALLY_APPROVED') return 'bg-amber-400/30 text-white border-amber-300/40';
    return 'bg-white/20 text-white border-white/30';
  }
  if (s === 'APPROVED' || s === 'PUBLISHED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'REJECTED') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (s === 'PARTIALLY_APPROVED' || s === 'PENDING_APPROVAL' || s === 'PENDING APPROVAL') {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  if (s === 'SEND_FOR_APPROVAL' || s === 'SUBMITTED') return 'bg-blue-50 text-[#084E92] border-blue-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
};

const RATE_SOURCE_LABELS = {
  LAST_PURCHASE: 'Last Purchase',
  WEIGHTED_AVERAGE: 'Weighted Average',
  HIGHEST_PRICE: 'Highest Price',
  LOWEST_PRICE: 'Lowest Price',
  CURRENT_STOCK_LAST_PURCHASE: 'Current Stock (Last Purchase)',
  CURRENT_STOCK: 'Current Stock',
  ORGANIZATION_STOCK_LEDGER_LAST_PURCHASE: 'Org Stock (Last Purchase)',
  ORGANIZATION_STOCK_LEDGER: 'Org Stock Ledger',
  UNRESOLVED: 'Unresolved',
};

const formatRateSource = (src) => {
  if (!src) return '—';
  const map = {
    CURRENT_STOCK_LAST_PURCHASE: 'Stock (Last Purchase)',
    CURRENT_STOCK: 'Current Stock',
    ORGANIZATION_STOCK_LEDGER_LAST_PURCHASE: 'Org Stock (Last Purchase)',
    ORGANIZATION_STOCK_LEDGER: 'Org Stock Ledger',
    LAST_PURCHASE: 'Last Purchase',
    WEIGHTED_AVERAGE: 'Weighted Avg',
    HIGHEST_PRICE: 'Highest Price',
    LOWEST_PRICE: 'Lowest Price',
    UNRESOLVED: 'Unresolved',
  };
  return (
    map[src] ||
    RATE_SOURCE_LABELS[src] ||
    String(src)
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
};

const getRateSourceTextClass = (src) => {
  switch (src) {
    case 'CURRENT_STOCK':
    case 'CURRENT_STOCK_LAST_PURCHASE':
    case 'ORGANIZATION_STOCK_LEDGER':
    case 'ORGANIZATION_STOCK_LEDGER_LAST_PURCHASE':
      return 'text-emerald-700';
    case 'LAST_PURCHASE':
    case 'WEIGHTED_AVERAGE':
    case 'HIGHEST_PRICE':
    case 'LOWEST_PRICE':
      return 'text-[#084E92]';
    case 'UNRESOLVED':
      return 'text-rose-600';
    default:
      return 'text-slate-600';
  }
};

const REQUIRES_DATE_BASIS = ['WEIGHTED_AVERAGE', 'HIGHEST_PRICE', 'LOWEST_PRICE'];

const UNIT_SHORT_FORMS = {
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

const getShortUnit = (unit) => {
  if (!unit) return '';
  const cleaned = String(unit).trim().toLowerCase();
  return UNIT_SHORT_FORMS[cleaned] || unit;
};

const extractWeightUnitSymbol = (item) =>
  getShortUnit(
    item?.scaledWeightUnitSymbol ||
      item?.displayScaledWeightUnitSymbol ||
      item?.uomSymbol ||
      item?.unitSymbol ||
      item?.unitName ||
      'kg'
  );

const formatDateDisplay = (dateStr) => {
  if (!dateStr) return '—';
  const str = String(dateStr).trim();
  if (str.includes('/')) return str;
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const d = new Date(str);
  if (isNaN(d.getTime())) return str;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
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

const EMPTY_ARRAY = [];

const MenuPlanDetails = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();

  const planId = params.id || location.state?.planId || null;
  const initialDayId = location.state?.dayId || null;
  const fromApproval = Boolean(location.state?.fromApproval);

  const {
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
  } = useOrgScope();

  const units = useMemo(() => {
    return scopeOutlets && scopeOutlets.length > 0 ? scopeOutlets : scopeUnits || EMPTY_ARRAY;
  }, [scopeOutlets, scopeUnits]);

  const [loading, setLoading] = useState(false);
  const [loadingDay, setLoadingDay] = useState(false);
  const [planData, setPlanData] = useState(null);

  // Day & Shift View state
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [selectedDayId, setSelectedDayId] = useState(null);
  const [activeDayData, setActiveDayData] = useState(null);
  const [selectedMealTypeId, setSelectedMealTypeId] = useState('');

  // Inline destination expansion, info modal, and recipe snapshot drawer state
  const [expandedItems, setExpandedItems] = useState({});
  const [selectedSnapshotItem, setSelectedSnapshotItem] = useState(null);
  const [isDestinationInfoOpen, setIsDestinationInfoOpen] = useState(false);

  const toggleItemExpand = (rowKey) => {
    setExpandedItems((prev) => ({
      ...prev,
      [rowKey]: !prev[rowKey],
    }));
  };

  // 2. Fetch specific Day details via /menu-plan/day/get/{dayId}
  const fetchDayDetails = async (dayId) => {
    if (!dayId) return;
    setLoadingDay(true);
    try {
      const res = await getMenuPlanDayById(dayId);
      const dayData = res?.data?.data ?? res?.data;
      if (dayData) {
        setActiveDayData(dayData);
        if (Array.isArray(dayData.shifts) && dayData.shifts.length > 0) {
          setSelectedMealTypeId((prev) => {
            const exists = dayData.shifts.some((s) => String(s.mealTypeId) === String(prev));
            return exists ? prev : String(dayData.shifts[0].mealTypeId);
          });
        } else {
          setSelectedMealTypeId('');
        }
      }
    } catch (err) {
      console.error('Failed to load day schedule:', err);
    } finally {
      setLoadingDay(false);
    }
  };

  // 1. Fetch complete Menu Plan
  useEffect(() => {
    if (!planId) return;

    const loadPlan = async () => {
      setLoading(true);
      try {
        const res = await getMenuPlanById(planId);
        const data = res?.data?.data ?? res?.data;

        if (data) {
          setPlanData(data);
          if (Array.isArray(data.days) && data.days.length > 0) {
            const targetIndex = initialDayId
              ? data.days.findIndex((d) => Number(d.id) === Number(initialDayId))
              : 0;
            const resolvedIndex = targetIndex >= 0 ? targetIndex : 0;
            const targetDay = data.days[resolvedIndex];
            setSelectedWeek(Math.floor(resolvedIndex / 7) + 1);
            setSelectedDayId(targetDay.id);
            await fetchDayDetails(targetDay.id);
          }
        }
      } catch (err) {
        console.error('Failed to load menu plan view:', err);
        notify.error(err, 'Failed to load menu plan details.');
      } finally {
        setLoading(false);
      }
    };

    loadPlan();
  }, [planId, initialDayId]);

  const handleSelectDay = (dayId) => {
    setSelectedDayId(dayId);
    setExpandedItems({});
    fetchDayDetails(dayId);
  };

  const handleSelectWeek = (weekNum) => {
    setSelectedWeek(weekNum);
    const firstDayOfWeek = allDaysList[(weekNum - 1) * 7];
    if (firstDayOfWeek) {
      handleSelectDay(firstDayOfWeek.id);
    }
  };

  // Week Cycle Calculation
  const allDaysList = useMemo(() => {
    return Array.isArray(planData?.days) ? planData.days : EMPTY_ARRAY;
  }, [planData]);

  const totalDaysCount = useMemo(() => {
    if (planData?.totalDays) return Number(planData.totalDays);
    return allDaysList.length;
  }, [planData, allDaysList]);

  const isMultiWeek = totalDaysCount > 7;
  const totalWeeksCount = Math.max(1, Math.ceil(totalDaysCount / 7));

  const visibleDays = useMemo(() => {
    if (!isMultiWeek) return allDaysList;
    const startIndex = (selectedWeek - 1) * 7;
    return allDaysList.slice(startIndex, startIndex + 7);
  }, [allDaysList, isMultiWeek, selectedWeek]);

  // Active Day / Shift resolution
  const activeDay = useMemo(() => {
    return activeDayData || allDaysList.find((d) => d.id === selectedDayId) || allDaysList[0] || null;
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

  // Build Meal Structure slots + mapped recipes matching MenuRecipeCosting
  const shiftSlotGroups = useMemo(() => {
    if (!activeShift) return EMPTY_ARRAY;

    const currentShiftMealTypeId = Number(activeShift.mealTypeId);
    const dayItems = Array.isArray(activeDay?.items) ? activeDay.items : [];
    const shiftDayItems = dayItems.filter(
      (i) => Number(i.mealTypeId) === currentShiftMealTypeId
    );
    const slots = mergeShiftSlotsWithItemsAndCustom({
      baseSlots: Array.isArray(activeShift.slots) ? activeShift.slots : EMPTY_ARRAY,
      dayItems: shiftDayItems,
      mealTypeId: currentShiftMealTypeId,
    });

    if (slots.length > 0) {
      return slots.map((slot, sIdx) => {
        const slotKey = getSlotKey(slot) || `slot-${sIdx}`;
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

        const seen = new Set();
        const recipes = rawList
          .filter((r) => {
            const kId = Number(r.kitchenMenuItemId || r.id);
            if (seen.has(kId)) return false;
            seen.add(kId);
            return true;
          })
          .map((r, rIdx) => ({
            ...r,
            rowKey: `${slotKey}-${r.kitchenMenuItemId || r.id}-${rIdx}`,
            itemName:
              r.recipeName ||
              r.itemName ||
              r.kitchenMenuItemName ||
              `Item #${r.kitchenMenuItemId || r.id}`,
            categoryName:
              r.recipeCategoryName || slot.kitchenMenuCategoryName || r.categoryName || 'General',
            imageUrl: resolveItemImage(r),
          }));

        return {
          slotKey,
          categoryLabel,
          recipes,
        };
      });
    }

    if (shiftDayItems.length === 0) return EMPTY_ARRAY;

    const seen = new Set();
    const deduped = shiftDayItems.filter((r) => {
      const kId = Number(r.kitchenMenuItemId || r.id);
      if (seen.has(kId)) return false;
      seen.add(kId);
      return true;
    });

    return deduped.map((r, rIdx) => {
      const categoryLabel = r.recipeCategoryName || r.categoryName || 'General';
      return {
        slotKey: `day-item-${r.id || rIdx}`,
        categoryLabel,
        recipes: [
          {
            ...r,
            rowKey: `day-item-${r.kitchenMenuItemId || r.id}-${rIdx}`,
            itemName:
              r.recipeName ||
              r.itemName ||
              r.kitchenMenuItemName ||
              `Item #${r.kitchenMenuItemId || r.id}`,
            categoryName: categoryLabel,
            imageUrl: resolveItemImage(r),
          },
        ],
      };
    });
  }, [activeShift, activeDay]);

  const planStatusUpper = (planData?.status || 'DRAFT').toUpperCase();
  const canEditPlan = ['DRAFT', 'REJECTED'].includes(planStatusUpper) && !fromApproval;
  const activeDayStatusUpper = (activeDay?.status || 'DRAFT').toUpperCase();
  const activeShiftStatusUpper = (activeShift?.status || activeDayStatusUpper || 'DRAFT').toUpperCase();

  const resolvedUnitName = useMemo(() => {
    if (planData?.organizationName) return planData.organizationName;
    const matched = units.find((u) => String(u.id) === String(planData?.organizationId));
    return matched?.name || matched?.companyName || '—';
  }, [planData, units]);

  const resolvedSubUnitName = useMemo(() => {
    if (planData?.subOutletName) return planData.subOutletName;
    const matched = (scopeSubOutlets || []).find(
      (su) => String(su.id) === String(planData?.subOutletId)
    );
    return matched?.name || matched?.subOutletName || '';
  }, [planData, scopeSubOutlets]);

  return (
    <Container>
      <div className="pt-2 pb-12 space-y-4">
        {/* Page Header */}
        <PageHeader
          title={
            <div className="flex items-center gap-2.5 flex-wrap">
              <span>
                {planData?.planCode
                  ? `Menu Plan Details (${planData.planCode})`
                  : 'Menu Plan Details'}
              </span>
              {planData?.status && (
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClasses(
                    planStatusUpper
                  )}`}
                >
                  {planStatusUpper}
                </span>
              )}
            </div>
          }
          description=""
          actions={
            <div className="flex items-center gap-3">
              {canEditPlan && (
                <HeaderActionButton
                  onClick={() =>
                    navigate('/production/menu-planning/create', {
                      state: { planId },
                    })
                  }
                  icon={Pencil}
                  label="Edit Plan"
                />
              )}

              <button
                type="button"
                onClick={() =>
                  navigate(
                    fromApproval ? '/production/approve-menu-plan' : '/production/menu-planning'
                  )
                }
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                {fromApproval ? 'Back to Approvals' : 'Back'}
              </button>
            </div>
          }
        />

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-20 bg-white border border-[#E7EAF0] rounded-2xl text-slate-500 text-sm">
            <Loader2 size={18} className="animate-spin text-[#084E92]" />
            Loading menu plan details…
          </div>
        ) : (
          <>
            {/* Top 4-Field Parameters Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                  Unit
                </label>
                <div className="h-10 w-full px-3 bg-white border border-[#C3C6D1] rounded-xl flex items-center text-xs font-medium text-slate-700 truncate">
                  {resolvedUnitName}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                  Sub-Unit
                </label>
                <div
                  className={`h-10 w-full px-3 bg-white border border-[#C3C6D1] rounded-xl flex items-center text-xs font-medium truncate ${
                    resolvedSubUnitName ? 'text-slate-700' : 'text-slate-400'
                  }`}
                >
                  {resolvedSubUnitName || '—'}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                  Shift / Meal Type
                </label>
                <Select
                  value={selectedMealTypeId}
                  onValueChange={(val) => {
                    setSelectedMealTypeId(val);
                    setExpandedItems({});
                  }}
                  disabled={activeDayShifts.length === 0}
                >
                  <SelectTrigger className="h-10 w-full rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium">
                    <SelectValue placeholder="Select Shift" />
                  </SelectTrigger>
                  <SelectContent>
                    {activeDayShifts.map((s) => {
                      const sStatus = (s.status || '').toUpperCase();
                      return (
                        <SelectItem
                          key={s.mealTypeId}
                          value={String(s.mealTypeId)}
                          className="text-xs"
                        >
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
              {isMultiWeek && (
                <div className="flex items-center justify-between gap-2 flex-wrap px-1 pb-2 border-b border-slate-100">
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
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
                            isActiveWeek
                              ? 'bg-[#084E92] text-white border-[#084E92] shadow-2xs'
                              : 'bg-slate-50 text-slate-600 border-[#E7EAF0] hover:bg-white hover:text-[#084E92]'
                          }`}
                        >
                          <span>Week {w}</span>
                          <span
                            className={
                              isActiveWeek ? 'text-white/80 font-medium' : 'text-slate-400 font-medium'
                            }
                          >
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
                  const dayStatusMeta = DAY_STATUS_CONFIG[dayStatus] || {
                    label: day.status || 'Draft',
                  };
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
                    <button
                      key={day.id}
                      type="button"
                      title={`${fullDayLabel} — ${formattedDisplay}`}
                      onClick={() => handleSelectDay(day.id)}
                      className={`${
                        isCompactWeek ? 'w-full px-2.5 py-2' : 'px-3 py-2'
                      } rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#084E92] text-white border-[#084E92] shadow-xs'
                          : 'bg-slate-50/60 hover:bg-white text-slate-700 border-[#E7EAF0] hover:border-slate-300'
                      }`}
                    >
                      {isCompactWeek ? (
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-xs leading-tight truncate">
                              {displayDayLabel}
                            </span>
                            {dayStatus && (
                              <span
                                title={dayStatusMeta.label}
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
                            className={`flex items-center gap-1 text-[11px] font-medium ${
                              isSelected ? 'text-white/85' : 'text-slate-500'
                            }`}
                          >
                            <Calendar size={11} className="shrink-0 opacity-80" />
                            <span className="truncate">{formattedDisplay}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-white text-slate-500 border border-slate-200/70'
                            }`}
                          >
                            <Calendar size={14} />
                          </div>

                          <div className="min-w-0">
                            <span className="font-bold text-xs block leading-tight whitespace-nowrap">
                              {displayDayLabel}
                            </span>
                            <span
                              className={`text-[11px] font-medium block whitespace-nowrap ${
                                isSelected ? 'text-white/80' : 'text-slate-400'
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
                    </button>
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

                <button
                  type="button"
                  onClick={() => setIsDestinationInfoOpen(true)}
                  title="How Destination Allocation Works"
                  className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50/70 text-slate-500 hover:text-[#084E92] hover:bg-blue-50 hover:border-blue-200 flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <Info size={16} />
                </button>
              </div>

              {/* Day / Shift Rejection Reason Banner if Rejected */}
              {(activeShiftStatusUpper === 'REJECTED' || activeDayStatusUpper === 'REJECTED') &&
                (activeShift?.rejectionReason || activeDay?.rejectionReason) && (
                  <div className="mb-3 shrink-0 flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                    <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-600" />
                    <div>
                      <span className="font-bold">Rejection Reason: </span>
                      <span>{activeShift?.rejectionReason || activeDay?.rejectionReason}</span>
                    </div>
                  </div>
                )}

              {/* Recipe Table */}
              <div className="max-h-[65vh] overflow-y-auto overflow-x-auto w-full">
                {loadingDay ? (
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
                      {shiftSlotGroups.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 text-center text-slate-400 text-xs">
                            No recipes configured for this shift.
                          </td>
                        </tr>
                      ) : (
                        shiftSlotGroups.map((slotGroup) => {
                          if (slotGroup.recipes.length === 0) {
                            return (
                              <tr
                                key={`empty-slot-${slotGroup.slotKey}`}
                                className="hover:bg-slate-50/50 bg-slate-50/20"
                              >
                                <td className="py-3 px-2.5">
                                  <span
                                    title={slotGroup.categoryLabel}
                                    className="inline-block max-w-[120px] truncate text-xs font-semibold text-[#084E92]"
                                  >
                                    {slotGroup.categoryLabel}
                                  </span>
                                </td>
                                <td className="py-3 px-2.5 text-slate-400 italic whitespace-nowrap">
                                  Not Added
                                </td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-1.5 text-slate-400">-</td>
                                <td className="py-3 px-2 text-center text-slate-400">-</td>
                              </tr>
                            );
                          }

                          return slotGroup.recipes.map((item) => {
                            const isExpanded = Boolean(expandedItems[item.rowKey]);
                            const itemDestinations = Array.isArray(item.destinations)
                              ? item.destinations
                              : EMPTY_ARRAY;
                            const hasDestinations = itemDestinations.length > 0;
                            const itemCaptainRecipes = Array.isArray(item.captainRecipes)
                              ? item.captainRecipes
                              : EMPTY_ARRAY;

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

                            const itemQtyUnit = extractWeightUnitSymbol(item);
                            const itemTotalQty =
                              Number(item.totalPlannedQty) || Number(item.plannedQty) || 0;
                            const allocatedQtySum = itemDestinations.reduce(
                              (sum, d) => sum + (Number(d.plannedQty) || 0),
                              0
                            );
                            const remainingQty = Math.max(
                              0,
                              Number((itemTotalQty - allocatedQtySum).toFixed(3))
                            );

                            const portionUnitSym = getShortUnit(
                              item.perPersonConsumptionUnitSymbol ||
                                item.portionUnitSymbol ||
                                item.portionUnitName ||
                                'g'
                            );
                            const portionQtyVal =
                              item.portionQuantity ??
                              item.perPersonConsumptionQuantity ??
                              item.portionSize;
                            const displayPortion =
                              portionQtyVal != null && portionQtyVal !== ''
                                ? `${portionQtyVal} ${portionUnitSym}`
                                : item.portion || '—';

                            const rateSourceKey = item.rateSource || 'LAST_PURCHASE';
                            const isDateSource = REQUIRES_DATE_BASIS.includes(rateSourceKey);
                            const rawFrom = item.rateFromDate || item.fromDate;
                            const rawTo = item.rateToDate || item.toDate;

                            return (
                              <React.Fragment key={item.rowKey}>
                                <tr className="hover:bg-slate-50/50">
                                  <td className="py-3 px-2.5">
                                    <span
                                      title={item.categoryName || slotGroup.categoryLabel}
                                      className="inline-block max-w-[120px] truncate text-xs font-semibold text-[#084E92]"
                                    >
                                      {item.categoryName || slotGroup.categoryLabel}
                                    </span>
                                  </td>

                                  <td className="py-3 px-2.5">
                                    <button
                                      type="button"
                                      onClick={() => toggleItemExpand(item.rowKey)}
                                      className="group flex items-center gap-2 text-left bg-transparent border-0 p-0 cursor-pointer focus:outline-none"
                                      title="Click to toggle Destination Allocation"
                                    >
                                      <MenuItemThumbnail src={item.imageUrl} alt={item.itemName} />
                                      <div className="flex flex-col min-w-0">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span
                                            title={item.itemName}
                                            className="font-bold text-slate-900 text-xs whitespace-nowrap group-hover:text-[#084E92] transition-colors"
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
                                        {itemCaptainRecipes.length > 0 && (
                                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded-md mt-1 w-fit">
                                            <ChefHat size={10} className="text-amber-600 shrink-0" />
                                            +{itemCaptainRecipes.length} Captain Sub-Recipe
                                            {itemCaptainRecipes.length > 1 ? 's' : ''}
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  </td>

                                  <td className="py-3 px-2 text-xs font-semibold text-slate-800 whitespace-nowrap">
                                    {itemTotalPax || '—'}
                                  </td>

                                  <td className="py-3 px-2 text-xs font-semibold text-slate-800 whitespace-nowrap">
                                    {itemTotalQty > 0 ? `${itemTotalQty} ${itemQtyUnit}` : '—'}
                                  </td>

                                  <td className="py-3 px-2 text-xs font-bold text-slate-800 whitespace-nowrap">
                                    {Number.isInteger(allocatedQtySum)
                                      ? allocatedQtySum
                                      : allocatedQtySum.toFixed(2)}{' '}
                                    {itemQtyUnit}
                                  </td>

                                  <td className="py-3 px-2 text-xs font-semibold text-slate-800 whitespace-nowrap">
                                    {displayPortion}
                                  </td>

                                  <td className="py-3 px-2 whitespace-nowrap">
                                    <span className="inline-block px-2 py-1 text-[11px] font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg">
                                      ₹{Number(item.costPerPortion || 0).toFixed(2)}
                                    </span>
                                  </td>

                                  <td className="py-3 px-2">
                                    <div className="flex flex-col gap-1 items-start min-w-0">
                                      <span
                                        title={formatRateSource(rateSourceKey)}
                                        className={`text-[11px] font-semibold truncate ${getRateSourceTextClass(
                                          rateSourceKey
                                        )}`}
                                      >
                                        {formatRateSource(rateSourceKey)}
                                      </span>
                                      {isDateSource && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-[#084E92] border border-blue-100 whitespace-nowrap">
                                          <Calendar size={10} className="shrink-0" />
                                          {rawFrom
                                            ? `${formatDateDisplay(rawFrom)} - ${
                                                formatDateDisplay(rawTo) || 'Today'
                                              }`
                                            : 'No date range'}
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-3 px-2 text-center">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedSnapshotItem({
                                          ...item,
                                          actualPax: itemTotalPax,
                                          portionQuantity: portionQtyVal,
                                          rateFromDate: rawFrom,
                                          rateToDate: rawTo,
                                        })
                                      }
                                      className="p-1.5 text-slate-500 hover:text-[#084E92] hover:bg-blue-50 rounded-lg transition cursor-pointer inline-flex items-center justify-center"
                                      title="View Recipe Snapshot"
                                    >
                                      <Eye size={14} />
                                    </button>
                                  </td>
                                </tr>

                                {/* Collapsible Destination Allocation Section */}
                                {isExpanded && (
                                  <tr className="bg-slate-50/40">
                                    <td colSpan={9} className="px-3 py-2.5">
                                      <div className="bg-white border border-blue-100 rounded-xl overflow-hidden shadow-2xs">
                                        <button
                                          type="button"
                                          onClick={() => toggleItemExpand(item.rowKey)}
                                          className="w-full flex items-center justify-between px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 text-left cursor-pointer"
                                        >
                                          <div className="flex items-center gap-3 flex-wrap">
                                            <span className="text-xs font-bold text-slate-800">
                                              Destination Allocation
                                            </span>

                                            {hasDestinations && (
                                              <div className="flex items-center gap-2.5 text-xs font-medium flex-wrap">
                                                <div
                                                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border shadow-2xs ${
                                                    allocatedPaxSum > itemTotalPax && itemTotalPax > 0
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
                                                    className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                                                      allocatedPaxSum > itemTotalPax &&
                                                      itemTotalPax > 0
                                                        ? 'bg-rose-100 text-rose-700'
                                                        : 'bg-blue-50 text-[#084E92]'
                                                    }`}
                                                  >
                                                    Rem: {remainingPax}
                                                  </span>
                                                </div>

                                                <div
                                                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white border shadow-2xs ${
                                                    allocatedQtySum > itemTotalQty && itemTotalQty > 0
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
                                                    className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                                                      allocatedQtySum > itemTotalQty &&
                                                      itemTotalQty > 0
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
                                                <th className="py-2 px-3 text-left w-[32%]">
                                                  DESTINATION UNIT
                                                </th>
                                                <th className="py-2 px-3 text-left w-[24%]">
                                                  SUB UNIT
                                                </th>
                                                <th className="py-2 px-3 text-left w-[20%]">
                                                  PLANNED PAX
                                                </th>
                                                <th className="py-2 px-3 text-left w-[24%]">
                                                  PLANNED QUANTITY
                                                </th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                              {itemDestinations.map((dest, dIdx) => {
                                                const outId = Number(
                                                  dest.destinationOutletId ??
                                                    dest.organizationId ??
                                                    0
                                                );
                                                const subId =
                                                  dest.destinationSubOutletId ?? dest.subOutletId
                                                    ? Number(
                                                        dest.destinationSubOutletId ??
                                                          dest.subOutletId
                                                      )
                                                    : null;
                                                const unitObj = units.find(
                                                  (u) => String(u.id) === String(outId)
                                                );
                                                const subObj = (scopeSubOutlets || []).find(
                                                  (su) => String(su.id) === String(subId)
                                                );

                                                const destUnitName =
                                                  dest.destinationOutletName ||
                                                  dest.unitName ||
                                                  unitObj?.name ||
                                                  unitObj?.companyName ||
                                                  (outId > 0 ? `Unit #${outId}` : '—');
                                                const destSubName =
                                                  dest.destinationSubOutletName ||
                                                  dest.subUnitName ||
                                                  subObj?.name ||
                                                  subObj?.subOutletName ||
                                                  '—';

                                                return (
                                                  <tr
                                                    key={
                                                      dest.id ||
                                                      `${outId}-${subId || 'none'}-${dIdx}`
                                                    }
                                                    className="transition-colors hover:bg-slate-50/50 bg-white"
                                                  >
                                                    <td className="py-2 px-3 font-bold text-slate-900 truncate">
                                                      {destUnitName}
                                                    </td>
                                                    <td className="py-2 px-3 text-slate-500 truncate">
                                                      {destSubName}
                                                    </td>
                                                    <td className="py-2 px-3 font-semibold text-slate-800">
                                                      {dest.plannedPax ?? 0}
                                                    </td>
                                                    <td className="py-2 px-3 font-bold text-slate-900">
                                                      {dest.plannedQty ?? 0} {itemQtyUnit}
                                                    </td>
                                                  </tr>
                                                );
                                              })}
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
            </div>
          </>
        )}
      </div>

      {/* Read-only Recipe Snapshot Side Drawer */}
      <RightDrawerRecipeSnapshot
        isOpen={Boolean(selectedSnapshotItem)}
        onClose={() => setSelectedSnapshotItem(null)}
        item={selectedSnapshotItem}
        unitId={planData?.organizationId}
        subUnitId={planData?.subOutletId}
        unitName={resolvedUnitName}
        subUnitName={resolvedSubUnitName}
        targetPax={
          Number(selectedSnapshotItem?.actualPax) ||
          Number(selectedSnapshotItem?.plannedPax) ||
          Number(activeShift?.plannedPax) ||
          Number(activeShift?.expectedPax) ||
          1
        }
        readOnly={true}
        showBrand
      />

      {/* Info Modal */}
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
                  Destination Allocation Details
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
                  Click any <strong>Meal Item</strong> row to view its destination Unit and
                  sub-unit PAX and quantity allocations.
                </li>
                <li>
                  Click the <strong>Eye</strong> icon under Actions to inspect the full recipe
                  snapshot, raw materials, and captain sub-recipes.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}
    </Container>
  );
};

export default MenuPlanDetails;
