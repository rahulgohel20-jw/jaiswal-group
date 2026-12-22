import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  UtensilsCrossed,
  Scale,
  Save,
  CheckCircle2,
  Check,
  Loader2,
  AlertTriangle,
  Lock,
  Eye,
  Pencil,
  Package,
  Plus,
  Trash2,
  CalendarClock,
  Clock,
  X,
} from 'lucide-react';
import { Popover as PopoverPrimitive } from 'radix-ui';
import { Calendar } from '@/components/ui/calendar';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { KpiCard } from '@/components/production/KpiCard';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import {
  getAllMealTypes,
  getCurrentStockListGet,
  getProductionExecution,
  saveProductionExecutionItem,
  saveProductionExecutionDraft,
  completeProductionExecution,
} from '@/services/apiServices';
import { extractMealTypesForPlan, fetchPlanWithMenuShifts } from '../utils/planShiftUtils';

const isApiSuccess = (res) => {
  const body = res?.data;
  if (!body) return false;
  if (body.status !== undefined) {
    return String(body.status).toUpperCase() === 'SUCCESS';
  }
  if (body.success !== undefined) {
    return Boolean(body.success);
  }
  return res.status >= 200 && res.status < 300;
};

const getApiMessage = (res, err, fallback) => {
  return (
    res?.data?.message ||
    res?.data?.msg ||
    err?.response?.data?.message ||
    err?.response?.data?.msg ||
    err?.message ||
    fallback
  );
};

const toDateTimeLocalValue = (val) => {
  if (!val) return '';
  const str = String(val).trim();
  if (!str) return '';

  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}T${isoMatch[2]}`;
  }

  const dmyMatch = str.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[,\s]+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i
  );
  if (dmyMatch) {
    const [, dd, mm, yyyy, hhRaw, min, meridiem] = dmyMatch;
    let hh = Number(hhRaw);
    if (meridiem) {
      const upper = meridiem.toUpperCase();
      if (upper === 'PM' && hh < 12) hh += 12;
      if (upper === 'AM' && hh === 12) hh = 0;
    }
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T${String(hh).padStart(2, '0')}:${min}`;
  }

  return '';
};

const formatDisplayDateTime = (val) => {
  if (!val) return '—';
  const localVal = toDateTimeLocalValue(val);
  if (!localVal) return String(val);
  const [datePart, timePart] = localVal.split('T');
  const [yyyy, mm, dd] = datePart.split('-');
  const [hhStr, minStr] = timePart.split(':');
  const hhNum = Number(hhStr);
  const meridiem = hhNum >= 12 ? 'PM' : 'AM';
  const hh12 = hhNum % 12 === 0 ? 12 : hhNum % 12;
  return `${dd}-${mm}-${yyyy} ${String(hh12).padStart(2, '0')}:${minStr} ${meridiem}`;
};

const CompletionDateTimePicker = ({ value, onChange, disabled = false }) => {
  const [open, setOpen] = useState(false);

  const localVal = toDateTimeLocalValue(value);
  const parsed = useMemo(() => {
    if (!localVal) return null;
    const [datePart, timePart] = localVal.split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm] = timePart.split(':').map(Number);
    if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
    return {
      date: new Date(y, m - 1, d),
      hour24: hh,
      minute: mm,
    };
  }, [localVal]);

  const now = new Date();
  const activeHour24 = parsed ? parsed.hour24 : now.getHours();
  const activeMinute = parsed ? parsed.minute : now.getMinutes();
  const activeMeridiem = activeHour24 >= 12 ? 'PM' : 'AM';
  const activeHour12 = activeHour24 % 12 === 0 ? 12 : activeHour24 % 12;

  const emitDateTime = (dateObj, hour24, minute) => {
    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    const hh = String(hour24).padStart(2, '0');
    const min = String(minute).padStart(2, '0');
    onChange(`${yyyy}-${mm}-${dd}T${hh}:${min}`);
  };

  const handleDaySelect = (day) => {
    if (!day) return;
    emitDateTime(day, activeHour24, activeMinute);
  };

  const handleTimeChange = (nextHour12, nextMinute, nextMeridiem) => {
    let h24 = Number(nextHour12) % 12;
    if (nextMeridiem === 'PM') h24 += 12;
    const targetDate = parsed?.date || new Date();
    emitDateTime(targetDate, h24, Number(nextMinute));
  };

  const displayText = localVal ? formatDisplayDateTime(localVal) : '';

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <div className="inline-flex items-center h-7 w-[158px] rounded-lg border border-[#C3C6D1] bg-white hover:border-[#084E92] focus-within:border-[#084E92] transition">
        <PopoverPrimitive.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            className="flex-1 min-w-0 h-full px-2 flex items-center gap-1.5 text-left text-[11px] font-medium cursor-pointer outline-none"
          >
            <CalendarClock className="w-3.5 h-3.5 text-[#084E92] shrink-0" />
            <span
              className={`truncate tabular-nums ${
                displayText ? 'text-gray-800' : 'text-slate-400'
              }`}
            >
              {displayText || 'Select date & time'}
            </span>
          </button>
        </PopoverPrimitive.Trigger>
        {localVal && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            title="Clear completion time"
            className="pr-1.5 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={6}
          className="z-[70] w-[264px] rounded-xl border border-[#E7EAF0] bg-white p-3 shadow-xl outline-none"
        >
          <Calendar
            mode="single"
            selected={parsed?.date}
            defaultMonth={parsed?.date || now}
            onSelect={handleDaySelect}
            className="p-0"
            classNames={{
              month_caption:
                'relative mx-8 mb-2 flex h-7 items-center justify-center z-20',
              caption_label: 'text-xs font-bold text-gray-800',
              button_previous:
                'inline-flex items-center justify-center rounded-md size-7 text-slate-500 hover:bg-slate-100 hover:text-gray-800 p-0 cursor-pointer',
              button_next:
                'inline-flex items-center justify-center rounded-md size-7 text-slate-500 hover:bg-slate-100 hover:text-gray-800 p-0 cursor-pointer',
              weekday: 'size-8 p-0 text-[10px] font-semibold text-slate-400',
              day: 'group size-8 px-0 py-px text-xs',
              day_button:
                'cursor-pointer relative flex size-8 items-center justify-center whitespace-nowrap rounded-lg p-0 text-[11px] font-medium text-gray-700 hover:bg-blue-50 hover:text-[#084E92] group-data-selected:!bg-[#084E92] group-data-selected:!text-white group-data-outside:text-gray-300 outline-none transition-colors',
            }}
          />

          <div className="mt-2.5 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Clock className="w-3.5 h-3.5 text-[#084E92]" />
              Time
            </span>
            <div className="flex items-center gap-1">
              <select
                value={activeHour12}
                onChange={(e) =>
                  handleTimeChange(Number(e.target.value), activeMinute, activeMeridiem)
                }
                className="h-7 px-1.5 rounded-md border border-[#C3C6D1] bg-white text-[11px] font-semibold text-gray-800 tabular-nums focus:border-[#084E92] focus:outline-none cursor-pointer"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}
                  </option>
                ))}
              </select>
              <span className="text-xs font-bold text-slate-400">:</span>
              <select
                value={activeMinute}
                onChange={(e) =>
                  handleTimeChange(activeHour12, Number(e.target.value), activeMeridiem)
                }
                className="h-7 px-1.5 rounded-md border border-[#C3C6D1] bg-white text-[11px] font-semibold text-gray-800 tabular-nums focus:border-[#084E92] focus:outline-none cursor-pointer"
              >
                {Array.from({ length: 60 }, (_, idx) => idx).map((m) => (
                  <option key={m} value={m}>
                    {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
              <div className="inline-flex rounded-md border border-[#C3C6D1] bg-slate-50 p-0.5">
                {['AM', 'PM'].map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => handleTimeChange(activeHour12, activeMinute, period)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                      activeMeridiem === period
                        ? 'bg-[#084E92] text-white'
                        : 'text-slate-600 hover:text-gray-900'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                const current = new Date();
                emitDateTime(current, current.getHours(), current.getMinutes());
              }}
              className="px-2 py-1 rounded-md text-[11px] font-semibold text-[#084E92] hover:bg-blue-50 cursor-pointer"
            >
              Now
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-2.5 py-1 rounded-md bg-[#084E92] hover:bg-[#063d73] text-white text-[11px] font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
};

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '—';
  const str = String(dateStr).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return str;
};

const formatQty = (val, decimals = 3) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Number(num.toFixed(decimals)).toString();
};

const normalizeMaterialUsageItem = (
  m,
  idx,
  fallbackMealTypeId = 0,
  defaultSource = 'RECIPE'
) => {
  const requiredQty = Number(
    m?.requiredQty ?? m?.requiredQuantity ?? m?.plannedQty ?? 0
  );
  const rawConsumed =
    m?.consumedQty ?? m?.actualUsedQty ?? m?.actualQty ?? m?.usedQty;
  const consumedQty =
    rawConsumed !== undefined && rawConsumed !== null && rawConsumed !== ''
      ? Number(rawConsumed)
      : requiredQty;

  return {
    localKey: `mat-${m?.id || 0}-${m?.rawMaterialId || 0}-${m?.captainRecipeId || 0}-${idx}`,
    id: Number(m?.id ?? 0),
    rawMaterialId: Number(m?.rawMaterialId ?? m?.materialId ?? 0),
    rawMaterialName:
      m?.rawMaterialName ||
      m?.materialName ||
      m?.itemName ||
      m?.name ||
      (m?.rawMaterialId ? `Material #${m.rawMaterialId}` : `Material ${idx + 1}`),
    rawMaterialCategoryName:
      m?.rawMaterialCategoryName || m?.categoryName || '',
    captainRecipeId: Number(m?.captainRecipeId ?? 0),
    captainRecipeName: m?.captainRecipeName || '',
    materialSource: m?.materialSource || m?.sourceType || defaultSource,
    mealTypeId: Number(m?.mealTypeId ?? fallbackMealTypeId ?? 0),
    uomId: Number(m?.uomId ?? m?.unitId ?? 0),
    uomSymbol:
      m?.uomSymbol || m?.unitSymbol || m?.uomName || m?.unitName || 'kg',
    requiredQty: Number.isFinite(requiredQty) ? requiredQty : 0,
    consumedQty: Number.isFinite(consumedQty) ? consumedQty : 0,
    unitRate: Number(m?.unitRate ?? m?.rate ?? 0) || 0,
    remarks: m?.remarks ?? '',
  };
};

const normalizeReusedGoodItem = (g, idx) => ({
  localKey: `reused-${g?.id || 0}-${g?.kitchenMenuItemId || 0}-${idx}`,
  id: Number(g?.id ?? 0),
  kitchenMenuItemId: Number(g?.kitchenMenuItemId ?? 0),
  itemName:
    g?.recipeName ||
    g?.itemName ||
    g?.kitchenMenuItemName ||
    g?.rawMaterialName ||
    `Item ${idx + 1}`,
  batchNumber: g?.batchNumber ?? '',
  reusedQty: Number(g?.reusedQty ?? g?.qty ?? 0) || 0,
  sourceMealTypeId: Number(g?.sourceMealTypeId ?? 0),
  sourceProductionPlanId: Number(g?.sourceProductionPlanId ?? 0),
  sourceShiftClosingId: Number(g?.sourceShiftClosingId ?? 0),
  unitId: Number(g?.unitId ?? g?.uomId ?? 0),
  uomSymbol: g?.uomSymbol || g?.unitSymbol || g?.unitName || 'kg',
  unitRate: Number(g?.unitRate ?? g?.rate ?? 0) || 0,
  remarks: g?.remarks ?? '',
});

const calcTotalConsumedQty = (
  rawMaterials = [],
  additionalMaterials = [],
  reusedFinishedGoods = []
) => {
  const sumList = (list) =>
    (Array.isArray(list) ? list : []).reduce(
      (sum, m) => sum + (Number(m?.consumedQty) || 0),
      0
    );
  const sumReused = (Array.isArray(reusedFinishedGoods) ? reusedFinishedGoods : []).reduce(
    (sum, g) => sum + (Number(g?.reusedQty) || 0),
    0
  );
  return Number((sumList(rawMaterials) + sumList(additionalMaterials) + sumReused).toFixed(3));
};

const findMatchingPlanItem = (recipeRow, planData) => {
  const planItems = Array.isArray(planData?.items) ? planData.items : [];
  if (planItems.length === 0 || !recipeRow) return null;

  const byItemId = planItems.find(
    (it) => Number(it.id ?? it.itemId ?? it.productionPlanItemId ?? 0) === Number(recipeRow.itemId)
  );
  if (byItemId) return byItemId;

  const menuItemId = Number(recipeRow.kitchenMenuItemId || 0);
  const mealTypeId = Number(recipeRow.mealTypeId || 0);
  if (menuItemId > 0) {
    const byMenuAndMeal = planItems.find(
      (it) =>
        Number(it.kitchenMenuItemId || 0) === menuItemId &&
        (!mealTypeId || Number(it.mealTypeId || 0) === mealTypeId)
    );
    if (byMenuAndMeal) return byMenuAndMeal;
  }

  const nameLower = String(recipeRow.recipeName || '').trim().toLowerCase();
  if (nameLower) {
    return (
      planItems.find(
        (it) =>
          String(it.recipeName || it.kitchenMenuItemName || it.itemName || '')
            .trim()
            .toLowerCase() === nameLower
      ) || null
    );
  }
  return null;
};

const serializeMaterialPayload = (m, fallbackMealTypeId = 0) => ({
  captainRecipeId: Number(m.captainRecipeId) || 0,
  consumedQty: Number(m.consumedQty) || 0,
  id: Number(m.id) || 0,
  materialSource: m.materialSource || 'RECIPE',
  mealTypeId: Number(m.mealTypeId || fallbackMealTypeId) || 0,
  rawMaterialId: Number(m.rawMaterialId) || 0,
  remarks: String(m.remarks || '').trim(),
  requiredQty: Number(m.requiredQty) || 0,
  unitRate: Number(m.unitRate) || 0,
  uomId: Number(m.uomId) || 0,
});

const serializeReusedGoodPayload = (g) => ({
  batchNumber: String(g.batchNumber || '').trim(),
  id: Number(g.id) || 0,
  kitchenMenuItemId: Number(g.kitchenMenuItemId) || 0,
  remarks: String(g.remarks || '').trim(),
  reusedQty: Number(g.reusedQty) || 0,
  sourceMealTypeId: Number(g.sourceMealTypeId) || 0,
  sourceProductionPlanId: Number(g.sourceProductionPlanId) || 0,
  sourceShiftClosingId: Number(g.sourceShiftClosingId) || 0,
  unitId: Number(g.unitId) || 0,
  unitRate: Number(g.unitRate) || 0,
});

const mapRecipeItem = (r, planData = null) => {
  const itemId = Number(r.itemId ?? r.id);
  const mealTypeId = Number(r.mealTypeId ?? 0);
  const matchedPlanItem = findMatchingPlanItem(
    {
      itemId,
      kitchenMenuItemId: r.kitchenMenuItemId,
      mealTypeId,
      recipeName: r.recipeName,
    },
    planData
  );

  const rawMatSource =
    Array.isArray(r.rawMaterials) && r.rawMaterials.length > 0
      ? r.rawMaterials
      : Array.isArray(r.materials) && r.materials.length > 0
        ? r.materials
        : Array.isArray(matchedPlanItem?.rawMaterials)
          ? matchedPlanItem.rawMaterials
          : [];

  const planLevelAdditional = Array.isArray(planData?.additionalMaterials)
    ? planData.additionalMaterials.filter(
        (am) => Number(am.productionPlanItemId || am.itemId || 0) === itemId
      )
    : [];
  const addMatSource =
    Array.isArray(r.additionalMaterials) && r.additionalMaterials.length > 0
      ? r.additionalMaterials
      : Array.isArray(matchedPlanItem?.additionalMaterials) &&
          matchedPlanItem.additionalMaterials.length > 0
        ? matchedPlanItem.additionalMaterials
        : planLevelAdditional;

  const reusedSource =
    Array.isArray(r.reusedFinishedGoods) && r.reusedFinishedGoods.length > 0
      ? r.reusedFinishedGoods
      : Array.isArray(matchedPlanItem?.reusedFinishedGoods)
        ? matchedPlanItem.reusedFinishedGoods
        : [];

  const rawMaterials = rawMatSource.map((m, idx) =>
    normalizeMaterialUsageItem(m, idx, mealTypeId, 'RECIPE')
  );
  const additionalMaterials = addMatSource.map((m, idx) =>
    normalizeMaterialUsageItem(m, idx, mealTypeId, 'ADDITIONAL')
  );
  const reusedFinishedGoods = reusedSource.map(normalizeReusedGoodItem);

  const actualQuantity = r.actualQuantity ?? r.plannedQuantity ?? 0;
  const cookingLoss = r.cookingLoss ?? 0;

  return {
    ...r,
    itemId,
    actualQuantity,
    batchNumber: r.batchNumber ?? '',
    preparationWaste: Number(r.preparationWaste ?? 0),
    cookingLoss,
    qualityCheck: (r.qualityCheck || 'PASSED').toUpperCase(),
    completionTime: r.completionTime ?? '',
    remarks: r.remarks ?? '',
    plannedQuantity: Number(r.plannedQuantity ?? 0),
    status,
    isStockCredited: Boolean(r.isStockCredited),
    isActualAdjusted: Boolean(r.isActualAdjusted),
    uomSymbol: r.uomSymbol || 'kg',
    rawMaterials,
    additionalMaterials,
    reusedFinishedGoods,
  };
};

export const ProductionExecution = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const resolvedPlanId = Number(
    params.productionPlanId || params.planId || location.state?.productionPlanId || 1
  );

  const initialMealTypeParam = searchParams.get('mealTypeId');
  const [selectedMealTypeId, setSelectedMealTypeId] = useState(() => {
    if (initialMealTypeParam !== null && initialMealTypeParam !== '') {
      return String(initialMealTypeParam);
    }
    if (location.state?.mealTypeId) {
      return String(location.state.mealTypeId);
    }
    return '';
  });

  const [mealTypes, setMealTypes] = useState([]);
  const [planDetails, setPlanDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { effectiveOutletId, selectedUnitId, selfOrg } = useOrgScope();

  // Server data
  const [productionContext, setProductionContext] = useState({});
  const [progressSummary, setProgressSummary] = useState({});
  const [recipes, setRecipes] = useState([]);
  const [productionNotes, setProductionNotes] = useState('');
  const [planStatus, setPlanStatus] = useState('NOT_STARTED');

  // Finished food stock for reuse as raw material
  const [finishedFoodStock, setFinishedFoodStock] = useState([]);
  const [loadingFinishedFood, setLoadingFinishedFood] = useState(false);
  const [selectedFinishedFoodByItem, setSelectedFinishedFoodByItem] = useState({});

  // Local editing state
  const [expandedId, setExpandedId] = useState(null);
  const [openRemarksIds, setOpenRemarksIds] = useState(new Set());
  const [changedItemIds, setChangedItemIds] = useState(new Set());
  const [notesDirty, setNotesDirty] = useState(false);
  const [forceEditMode, setForceEditMode] = useState(false);

  // Per-action loading flags (prevent double clicks)
  const [savingItemIds, setSavingItemIds] = useState(new Set());
  const [savingDraft, setSavingDraft] = useState(false);
  const [completing, setCompleting] = useState(false);

  // Confirmation modals
  const [pendingMealTypeSwitch, setPendingMealTypeSwitch] = useState(null);
  const [showCompleteConfirm, setShowCompleteConfirm] = useState(false);

  const fetchSeqRef = useRef(0);
  const planDetailsRef = useRef(null);
  const changedItemIdsRef = useRef(changedItemIds);
  changedItemIdsRef.current = changedItemIds;

  const isUrlOrStateView =
    location.state?.mode === 'view' ||
    String(searchParams.get('mode') || '').toLowerCase() === 'view';

  useEffect(() => {
    setForceEditMode(false);
  }, [resolvedPlanId, location.state?.mode]);

  // Load Meal Types lookup
  useEffect(() => {
    let isMounted = true;
    const loadMealTypes = async () => {
      try {
        const res = await getAllMealTypes();
        const data = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(data) ? data : data?.items || [];
        if (isMounted) setMealTypes(list);
      } catch (err) {
        console.error('Failed to load meal types:', err);
      }
    };
    loadMealTypes();
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch execution payload (4.1)
  const fetchExecution = useCallback(
    async (mealTypeOverride = selectedMealTypeId) => {
      if (!resolvedPlanId) return;
      const seq = ++fetchSeqRef.current;
      setLoading(true);
      setError(null);

      try {
        const payload = {
          productionPlanId: Number(resolvedPlanId),
          mealTypeId: mealTypeOverride ? Number(mealTypeOverride) : null,
        };
        const res = await getProductionExecution(payload);
        if (seq !== fetchSeqRef.current) return;

        if (!isApiSuccess(res)) {
          const msg = getApiMessage(res, null, 'Failed to load production execution.');
          setError(msg);
          return;
        }

        const data = res?.data?.data ?? res?.data ?? {};
        const ctx = data.productionContext || {};
        const summary = data.progressSummary || {};
        const rawRecipes = Array.isArray(data.recipes) ? data.recipes : [];
        const mapped = rawRecipes.map((r) => mapRecipeItem(r, planDetailsRef.current));

        setProductionContext(ctx);
        setProgressSummary(summary);
        setRecipes(mapped);
        setProductionNotes(data.productionNotes ?? '');
        setPlanStatus(String(data.status || ctx.status || 'NOT_STARTED').toUpperCase());
        setChangedItemIds(new Set());
        setNotesDirty(false);
        setExpandedId((prev) =>
          mapped.some((m) => m.itemId === prev) ? prev : null
        );
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        console.error('Failed to fetch production execution:', err);
        setError(getApiMessage(null, err, 'Network error while loading production execution.'));
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [resolvedPlanId, selectedMealTypeId]
  );

  useEffect(() => {
    fetchExecution(selectedMealTypeId);
  }, [fetchExecution, selectedMealTypeId]);

  // Fetch Production Plan & linked Menu Plan shifts for the active plan
  useEffect(() => {
    if (!resolvedPlanId) {
      setPlanDetails(null);
      planDetailsRef.current = null;
      return;
    }
    let isMounted = true;
    fetchPlanWithMenuShifts(resolvedPlanId)
      .then((data) => {
        if (isMounted) {
          planDetailsRef.current = data;
          setPlanDetails(data);
        }
      })
      .catch(() => {
        if (isMounted) {
          planDetailsRef.current = null;
          setPlanDetails(null);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [resolvedPlanId]);

  // Hydrate recipe raw materials / additional materials / reused goods when planDetails loads
  useEffect(() => {
    if (!planDetails) return;
    setRecipes((prev) => {
      if (!Array.isArray(prev) || prev.length === 0) return prev;
      let didChange = false;
      const next = prev.map((row) => {
        if (changedItemIdsRef.current?.has(row.itemId)) return row;
        const needsRaw = !row.rawMaterials || row.rawMaterials.length === 0;
        const needsAdd = !row.additionalMaterials || row.additionalMaterials.length === 0;
        const needsReused = !row.reusedFinishedGoods || row.reusedFinishedGoods.length === 0;
        if (!needsRaw && !needsAdd && !needsReused) return row;

        const hydrated = mapRecipeItem(row, planDetails);
        if (
          hydrated.rawMaterials.length !== (row.rawMaterials?.length || 0) ||
          hydrated.additionalMaterials.length !== (row.additionalMaterials?.length || 0) ||
          hydrated.reusedFinishedGoods.length !== (row.reusedFinishedGoods?.length || 0)
        ) {
          didChange = true;
          return hydrated;
        }
        return row;
      });
      return didChange ? next : prev;
    });
  }, [planDetails]);

  const availableMealTypes = useMemo(() => {
    const planScoped = extractMealTypesForPlan(
      [planDetails, productionContext, { items: recipes }].filter(Boolean),
      mealTypes
    );
    if (selectedMealTypeId && !planScoped.some((m) => String(m.id) === String(selectedMealTypeId))) {
      const masterMatch = mealTypes.find(
        (mt) => String(mt?.id ?? mt?.mealTypeId) === String(selectedMealTypeId)
      );
      return [
        ...planScoped,
        {
          id: Number(selectedMealTypeId),
          name:
            masterMatch?.name ||
            masterMatch?.mealTypeName ||
            `Meal #${selectedMealTypeId}`,
        },
      ];
    }
    return planScoped;
  }, [planDetails, productionContext, recipes, mealTypes, selectedMealTypeId]);

  const isPlanCompleted = planStatus === 'COMPLETED';
  const isExplicitViewMode = isUrlOrStateView && !forceEditMode;
  const isViewMode = isPlanCompleted || isExplicitViewMode;
  const isAllDayView = !selectedMealTypeId;

  const resolvedOrgId = Number(
    productionContext?.organizationId ||
    planDetails?.organizationId ||
    location.state?.executionSummary?.organizationId ||
    selectedUnitId ||
    effectiveOutletId ||
    selfOrg?.id ||
    getOrgIdFromToken() ||
    0
  );
  const resolvedSubOutletId = Number(
    productionContext?.subOutletId ||
    productionContext?.productionSubOutletId ||
    planDetails?.productionSubOutletId ||
    planDetails?.productionsuboutletId ||
    planDetails?.subOutletId ||
    0
  );
  const resolvedSubLocationId = Number(
    productionContext?.kitchenLocationId ||
    productionContext?.subLocationId ||
    planDetails?.productionLocationId ||
    planDetails?.kitchenLocationId ||
    0
  );
  const resolvedBrandId = Number(
    productionContext?.brandId ||
    planDetails?.brandId ||
    0
  );

  // Fetch FINISHED_FOOD current stock via getCurrentStockListGet
  useEffect(() => {
    if (isViewMode || !resolvedOrgId) return;
    let isMounted = true;
    const loadFinishedFood = async () => {
      setLoadingFinishedFood(true);
      try {
        const params = {
          itemType: 'FINISHED_FOOD',
          organizationId: resolvedOrgId,
        };
        if (resolvedSubOutletId > 0) params.subOutletId = resolvedSubOutletId;
        if (resolvedSubLocationId > 0) params.subLocationId = resolvedSubLocationId;
        if (resolvedBrandId > 0) params.brandId = resolvedBrandId;

        const res = await getCurrentStockListGet(params);
        if (!isMounted) return;

        const rawStock = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(rawStock)
          ? rawStock
          : Array.isArray(rawStock?.content)
            ? rawStock.content
            : Array.isArray(rawStock?.list)
              ? rawStock.list
              : Array.isArray(rawStock?.['Current Stock Details'])
                ? rawStock['Current Stock Details']
                : [];

        const normalized = list
          .map((s, idx) => {
            const itemId = Number(s.kitchenMenuItemId ?? s.itemId ?? s.id ?? 0);
            const batchNumber = s.batchNumber || s.batchNo || '';
            return {
              stockKey: `${itemId}-${batchNumber}-${idx}`,
              kitchenMenuItemId: itemId,
              itemName:
                s.itemName ||
                s.kitchenMenuItemName ||
                s.recipeName ||
                s.nameEnglish ||
                s.name ||
                (itemId ? `Finished Food #${itemId}` : `Item #${idx + 1}`),
              batchNumber,
              currentStock: Number(
                s.currentStock ??
                  s.availableStock ??
                  s.availableQty ??
                  s.stock ??
                  s.quantity ??
                  0
              ),
              unitId: Number(s.unitId ?? s.uomId ?? s.unit?.id ?? 0),
              uomSymbol:
                s.unitSymbol ||
                s.uomSymbol ||
                s.unitName ||
                s.uomName ||
                s.unit?.symbolEnglish ||
                s.unit?.nameEnglish ||
                'kg',
              unitRate: Number(
                s.unitRate ?? s.rate ?? s.avgRate ?? s.costRate ?? s.price ?? 0
              ),
              sourceMealTypeId: Number(s.sourceMealTypeId ?? s.mealTypeId ?? 0),
              sourceProductionPlanId: Number(
                s.sourceProductionPlanId ?? s.productionPlanId ?? 0
              ),
              sourceShiftClosingId: Number(
                s.sourceShiftClosingId ?? s.shiftClosingId ?? 0
              ),
            };
          })
          .filter((s) => s.kitchenMenuItemId > 0);

        setFinishedFoodStock(normalized);
      } catch (err) {
        console.warn('Failed to load FINISHED_FOOD current stock:', err);
        if (isMounted) setFinishedFoodStock([]);
      } finally {
        if (isMounted) setLoadingFinishedFood(false);
      }
    };
    loadFinishedFood();
    return () => {
      isMounted = false;
    };
  }, [
    isViewMode,
    resolvedOrgId,
    resolvedSubOutletId,
    resolvedSubLocationId,
    resolvedBrandId,
  ]);

  const finishedFoodOptions = useMemo(
    () =>
      finishedFoodStock.map((ff) => {
        const parts = [ff.itemName];
        if (ff.batchNumber) parts.push(`[${ff.batchNumber}]`);
        parts.push(`(Avail: ${formatQty(ff.currentStock, 3)} ${ff.uomSymbol})`);
        return {
          value: ff.stockKey,
          label: parts.join(' '),
        };
      }),
    [finishedFoodStock]
  );

  const isRecipeReadOnly = (row) => {
    if (isViewMode) return true;
    if (row.status === 'COMPLETED' && row.isActualAdjusted !== false) {
      return true;
    }
    return false;
  };

  const handleSwitchToEditMode = () => {
    if (isPlanCompleted) return;
    setForceEditMode(true);
    if (searchParams.has('mode')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('mode');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const toggleExpand = (itemId) => {
    setExpandedId((prev) => (prev === itemId ? null : itemId));
  };

  const toggleItemRemarks = (itemId) => {
    setOpenRemarksIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const markItemDirty = (itemId) => {
    setChangedItemIds((prev) => {
      const next = new Set(prev);
      next.add(itemId);
      return next;
    });
  };

  const updateRecipeField = (itemId, field, value) => {
    setRecipes((prev) =>
      prev.map((r) => {
        if (r.itemId !== itemId) return r;
        return { ...r, [field]: value };
      })
    );
    markItemDirty(itemId);
  };

  const updateRecipeMaterialField = (itemId, listKey, localKey, field, value) => {
    setRecipes((prev) =>
      prev.map((r) => {
        if (r.itemId !== itemId) return r;
        const currentList = Array.isArray(r[listKey]) ? r[listKey] : [];
        const nextList = currentList.map((m) =>
          m.localKey === localKey ? { ...m, [field]: value } : m
        );
        return { ...r, [listKey]: nextList };
      })
    );
    markItemDirty(itemId);
  };

  const updateRecipeReusedGoodField = (itemId, localKey, field, value) => {
    setRecipes((prev) =>
      prev.map((r) => {
        if (r.itemId !== itemId) return r;
        const currentList = Array.isArray(r.reusedFinishedGoods)
          ? r.reusedFinishedGoods
          : [];
        const nextList = currentList.map((g) =>
          g.localKey === localKey ? { ...g, [field]: value } : g
        );
        return { ...r, reusedFinishedGoods: nextList };
      })
    );
    markItemDirty(itemId);
  };

  const handleAddFinishedFoodToRecipe = (itemId) => {
    const selectedKey = selectedFinishedFoodByItem[itemId];
    if (!selectedKey) {
      notify.warning('Please select a finished food item to add.');
      return;
    }
    const stockItem = finishedFoodStock.find((ff) => ff.stockKey === selectedKey);
    if (!stockItem) return;

    const targetRow = recipes.find((r) => r.itemId === itemId);
    const alreadyAdded = (targetRow?.reusedFinishedGoods || []).some(
      (g) =>
        Number(g.kitchenMenuItemId) === Number(stockItem.kitchenMenuItemId) &&
        String(g.batchNumber || '') === String(stockItem.batchNumber || '')
    );
    if (alreadyAdded) {
      notify.info(`"${stockItem.itemName}" is already added for this meal item.`);
      return;
    }

    const newEntry = {
      localKey: `reused-${stockItem.kitchenMenuItemId}-${Date.now()}`,
      id: 0,
      kitchenMenuItemId: stockItem.kitchenMenuItemId,
      itemName: stockItem.itemName,
      batchNumber: stockItem.batchNumber,
      reusedQty: stockItem.currentStock > 0 ? Math.min(1, stockItem.currentStock) : 0,
      availableStock: stockItem.currentStock,
      sourceMealTypeId: stockItem.sourceMealTypeId,
      sourceProductionPlanId: stockItem.sourceProductionPlanId,
      sourceShiftClosingId: stockItem.sourceShiftClosingId,
      unitId: stockItem.unitId,
      uomSymbol: stockItem.uomSymbol,
      unitRate: stockItem.unitRate,
      remarks: '',
    };

    setRecipes((prev) =>
      prev.map((r) => {
        if (r.itemId !== itemId) return r;
        const nextList = [...(r.reusedFinishedGoods || []), newEntry];
        return { ...r, reusedFinishedGoods: nextList };
      })
    );
    setSelectedFinishedFoodByItem((prev) => ({ ...prev, [itemId]: '' }));
    markItemDirty(itemId);
  };

  const handleRemoveFinishedFoodFromRecipe = (itemId, localKey) => {
    setRecipes((prev) =>
      prev.map((r) => {
        if (r.itemId !== itemId) return r;
        const nextList = (r.reusedFinishedGoods || []).filter(
          (g) => g.localKey !== localKey
        );
        return { ...r, reusedFinishedGoods: nextList };
      })
    );
    markItemDirty(itemId);
  };

  // Switch Meal Type (warn if unsaved changes)
  const applyMealTypeSwitch = (nextMealTypeId) => {
    setSelectedMealTypeId(nextMealTypeId);
    const nextParams = new URLSearchParams(searchParams);
    if (nextMealTypeId) {
      nextParams.set('mealTypeId', nextMealTypeId);
    } else {
      nextParams.delete('mealTypeId');
    }
    setSearchParams(nextParams, { replace: true });
    setPendingMealTypeSwitch(null);
  };

  const handleMealTypeChange = (nextVal) => {
    if (nextVal === selectedMealTypeId) return;
    if (changedItemIds.size > 0 || notesDirty) {
      setPendingMealTypeSwitch(nextVal);
      return;
    }
    applyMealTypeSwitch(nextVal);
  };

  // Client-side validation for recipe save / mark complete
  const validateRecipeRow = (row, markComplete) => {
    const actual = Number(row.actualQuantity);
    const cookLoss = Number(row.cookingLoss);

    if (row.actualQuantity === '' || Number.isNaN(actual) || actual < 0) {
      notify.warning(`Actual quantity must be 0 or greater (${row.recipeName}).`);
      return false;
    }
    if (Number.isNaN(cookLoss) || cookLoss < 0) {
      notify.warning(`Cooking loss must be 0 or greater (${row.recipeName}).`);
      return false;
    }
    const invalidMaterial = [...(row.rawMaterials || []), ...(row.additionalMaterials || [])].find(
      (m) => m.consumedQty === '' || Number.isNaN(Number(m.consumedQty)) || Number(m.consumedQty) < 0
    );
    if (invalidMaterial) {
      notify.warning(
        `Consumed quantity must be 0 or greater for "${invalidMaterial.rawMaterialName}" (${row.recipeName}).`
      );
      return false;
    }
    const invalidReused = (row.reusedFinishedGoods || []).find(
      (g) => g.reusedQty === '' || Number.isNaN(Number(g.reusedQty)) || Number(g.reusedQty) < 0
    );
    if (invalidReused) {
      notify.warning(
        `Reused quantity must be 0 or greater for "${invalidReused.itemName}" (${row.recipeName}).`
      );
      return false;
    }
    if (markComplete) {
      if (!String(row.batchNumber || '').trim()) {
        notify.warning(`Batch number is required to mark "${row.recipeName}" complete.`);
        return false;
      }
    }
    return true;
  };

  // 4.2 Save single recipe (markComplete: true | false)
  const handleSaveItem = async (row, markComplete) => {
    if (isRecipeReadOnly(row)) return;
    if (savingItemIds.has(row.itemId)) return;
    if (!validateRecipeRow(row, markComplete)) return;

    setSavingItemIds((prev) => {
      const next = new Set(prev);
      next.add(row.itemId);
      return next;
    });

    try {
      const fallbackMealId = Number(row.mealTypeId || selectedMealTypeId) || 0;
      const payload = {
        actualQuantity: Number(row.actualQuantity),
        additionalMaterials: (row.additionalMaterials || []).map((m) =>
          serializeMaterialPayload(m, fallbackMealId)
        ),
        batchNumber: String(row.batchNumber || '').trim(),
        completionTime: String(row.completionTime || '').trim(),
        cookingLoss: Number(row.cookingLoss) || 0,
        itemId: Number(row.itemId),
        markComplete: Boolean(markComplete),
        preparationWaste: Number(row.preparationWaste) || 0,
        productionPlanId: Number(resolvedPlanId),
        qualityCheck: row.qualityCheck || 'PASSED',
        rawMaterials: (row.rawMaterials || []).map((m) =>
          serializeMaterialPayload(m, fallbackMealId)
        ),
        remarks: String(row.remarks || '').trim(),
        reusedFinishedGoods: (row.reusedFinishedGoods || []).map(serializeReusedGoodPayload),
        userId: Number(getUserIdFromToken()) || 1,
      };

      const res = await saveProductionExecutionItem(payload);
      if (!isApiSuccess(res)) {
        notify.error(getApiMessage(res, null, 'Failed to save recipe batch.'));
        return;
      }

      notify.success(
        markComplete
          ? `${row.recipeName} marked as complete!`
          : `${row.recipeName} saved.`
      );

      setChangedItemIds((prev) => {
        const next = new Set(prev);
        next.delete(row.itemId);
        return next;
      });

      // Refetch to get backend-computed actualUnitRate, status, and summary
      await fetchExecution(selectedMealTypeId);
    } catch (err) {
      console.error('Failed to save recipe batch:', err);
      notify.error(getApiMessage(null, err, 'Failed to save recipe batch.'));
    } finally {
      setSavingItemIds((prev) => {
        const next = new Set(prev);
        next.delete(row.itemId);
        return next;
      });
    }
  };

  // 4.3 Save Draft (only changed items + notes)
  const handleSaveDraft = async () => {
    if (isViewMode || savingDraft) return;
    if (changedItemIds.size === 0 && !notesDirty) {
      notify.info('No unsaved changes to save.');
      return;
    }

    const changedRows = recipes.filter((r) => changedItemIds.has(r.itemId) && !isRecipeReadOnly(r));
    for (const r of changedRows) {
      if (!validateRecipeRow(r, false)) return;
    }

    setSavingDraft(true);
    try {
      const payload = {
        productionPlanId: Number(resolvedPlanId),
        mealTypeId: selectedMealTypeId ? Number(selectedMealTypeId) : null,
        productionNotes: String(productionNotes || ''),
        userId: Number(getUserIdFromToken()) || 1,
        items: changedRows.map((r) => {
          const fallbackMealId = Number(r.mealTypeId || selectedMealTypeId) || 0;
          return {
            actualQuantity: Number(r.actualQuantity) || 0,
            additionalMaterials: (r.additionalMaterials || []).map((m) =>
              serializeMaterialPayload(m, fallbackMealId)
            ),
            batchNumber: String(r.batchNumber || '').trim(),
            completionTime: String(r.completionTime || '').trim(),
            cookingLoss: Number(r.cookingLoss) || 0,
            itemId: Number(r.itemId),
            preparationWaste: Number(r.preparationWaste) || 0,
            qualityCheck: r.qualityCheck || 'PASSED',
            rawMaterials: (r.rawMaterials || []).map((m) =>
              serializeMaterialPayload(m, fallbackMealId)
            ),
            remarks: String(r.remarks || '').trim(),
            reusedFinishedGoods: (r.reusedFinishedGoods || []).map(serializeReusedGoodPayload),
            // Preserve current recipe status; never mark COMPLETED via draft
            status: r.status === 'COMPLETED' ? 'COMPLETED' : r.status || 'IN_PROGRESS',
          };
        }),
      };

      const res = await saveProductionExecutionDraft(payload);
      if (!isApiSuccess(res)) {
        notify.error(getApiMessage(res, null, 'Failed to save execution draft.'));
        return;
      }

      notify.success('Execution progress saved as draft.');
      setChangedItemIds(new Set());
      setNotesDirty(false);
      await fetchExecution(selectedMealTypeId);
    } catch (err) {
      console.error('Failed to save execution draft:', err);
      notify.error(getApiMessage(null, err, 'Failed to save execution draft.'));
    } finally {
      setSavingDraft(false);
    }
  };

  // 4.4 Complete Production
  const handleRequestComplete = () => {
    if (isViewMode || completing) return;
    if (changedItemIds.size > 0 || notesDirty) {
      notify.warning('Please save your unsaved changes before completing production.');
      return;
    }
    setShowCompleteConfirm(true);
  };

  const handleConfirmComplete = async () => {
    if (completing) return;
    setCompleting(true);
    try {
      const payload = {
        productionPlanId: Number(resolvedPlanId),
        userId: Number(getUserIdFromToken()) || 1,
      };
      const res = await completeProductionExecution(payload);
      if (!isApiSuccess(res)) {
        notify.error(getApiMessage(res, null, 'Failed to complete production.'));
        return;
      }

      setShowCompleteConfirm(false);
      notify.success('Production completed and logged successfully!');
      await fetchExecution(selectedMealTypeId);
    } catch (err) {
      console.error('Failed to complete production:', err);
      notify.error(getApiMessage(null, err, 'Failed to complete production.'));
    } finally {
      setCompleting(false);
    }
  };

  const mealTypeOptions = useMemo(
    () => [
      { value: '', label: 'All Day' },
      ...availableMealTypes.map((mt) => ({
        value: String(mt.id),
        label: mt.name,
      })),
    ],
    [availableMealTypes]
  );

  // Summary metrics
  const recipesCount = progressSummary.recipesCount ?? recipes.length;
  const uomUnit = progressSummary.uomSymbol || 'kg';
  const plannedOutputQty = Number(progressSummary.plannedOutputQty ?? 0);
  const liveActualOutputQty = recipes.reduce(
    (sum, r) => sum + (Number(r.actualQuantity) || 0),
    0
  );
  const actualOutputQty =
    changedItemIds.size > 0
      ? liveActualOutputQty
      : Number(progressSummary.actualOutputQty ?? liveActualOutputQty);
  const overallProgress = Math.min(100, Math.max(0, Number(progressSummary.progressPct ?? 0)));

  return (
    <Container>
      <div className="space-y-5 pb-16 pt-2">
        {/* Standardized PageHeader matching PreparationWasteEntry */}
        <PageHeader
          title="Production Execution"
          description=""
          actions={
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(location.state?.returnTo || '/production/execution')}
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to List
              </button>
              {isExplicitViewMode && !isPlanCompleted && (
                <button
                  type="button"
                  onClick={handleSwitchToEditMode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#084E92] text-xs font-semibold text-[#084E92] bg-white hover:bg-blue-50 transition cursor-pointer"
                >
                  <Pencil size={13} />
                  Edit Execution
                </button>
              )}
              {!isViewMode && (
                <HeaderActionButton
                  onClick={handleRequestComplete}
                  icon={completing ? Loader2 : Check}
                  label={completing ? 'Completing...' : 'Complete Production'}
                  disabled={savingDraft || completing || loading}
                />
              )}
            </div>
          }
        />

        {isViewMode && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs text-[#084E92] font-semibold">
            {isPlanCompleted ? (
              <Lock size={15} className="shrink-0" />
            ) : (
              <Eye size={15} className="shrink-0" />
            )}
            <span>
              {isPlanCompleted
                ? 'This production execution is completed and locked in read-only view mode.'
                : 'Viewing production execution details in read-only mode.'}
            </span>
          </div>
        )}

        <PageErrorAlert
          error={error}
          onRetry={() => fetchExecution(selectedMealTypeId)}
          className="my-2"
        />

        {loading && recipes.length === 0 ? (
          <div className="bg-white border border-[#E7EAF0] rounded-2xl py-20 flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 size={22} className="animate-spin text-[#084E92]" />
            <span>Loading production execution...</span>
          </div>
        ) : (
          <>
            {/* Production Context (no outer border container, matching PreparationWasteEntry) */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Production Plan
                  </label>
                  <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-[#084E92] truncate">
                    {productionContext.planCode || `PP-${resolvedPlanId}`}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Production Date
                  </label>
                  <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800">
                    {formatDisplayDate(productionContext.productionDate)}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Meal Type
                  </label>
                  <SearchableSelect
                    name="mealTypeId"
                    value={selectedMealTypeId}
                    onChange={(e) =>
                      handleMealTypeChange(String(e?.target?.value ?? e?.value ?? ''))
                    }
                    options={mealTypeOptions}
                    disabled={loading}
                    isClearable={false}
                    placeholder="All Day"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Kitchen
                  </label>
                  <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800 truncate">
                    {productionContext.kitchenName || productionContext.kitchen || '—'}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Supervisor
                  </label>
                  <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800 truncate">
                    {productionContext.supervisorName || productionContext.supervisor || '—'}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Start Time
                  </label>
                  <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800">
                    {productionContext.startTime || '—'}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Planned Completion
                  </label>
                  <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800">
                    {productionContext.plannedCompletionTime || '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Production Progress KPIs */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
             
                Production Progress
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard icon={UtensilsCrossed} label="Meal Items" value={recipesCount} tone="default" />
                <KpiCard
                  icon={Scale}
                  label="Planned Output"
                  value={`${plannedOutputQty.toFixed(1)} ${uomUnit}`}
                  tone="default"
                />
                <KpiCard
                  icon={CheckCircle2}
                  label="Actual Output"
                  value={`${actualOutputQty.toFixed(1)} ${uomUnit}`}
                  tone="emerald"
                />
                <div className="p-4 rounded-2xl border border-[#E7EAF0] bg-white shadow-xs flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-gray-500">Progress</span>
                    <span className="text-xl font-bold text-[#084E92]">{overallProgress}%</span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden mt-3">
                    <div
                      className="bg-[#084E92] h-full rounded-full transition-all"
                      style={{ width: `${overallProgress}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Meal Item Execution Table */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl shadow-xs overflow-hidden">
              <div className="p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h3 className="text-sm font-bold text-gray-900">Meal Item Execution</h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#084E92] border border-blue-200">
                      {recipes.length} {recipes.length === 1 ? 'Meal Item' : 'Meal Items'}
                    </span>
                    {changedItemIds.size > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        {changedItemIds.size} Unsaved
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="w-full">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-gray-100 text-[10px] font-bold uppercase text-slate-400 tracking-wide whitespace-nowrap">
                      <th className="py-2.5 px-2">Meal Item</th>
                      {isAllDayView && <th className="py-2.5 px-1.5">Meal Type</th>}
                      <th className="py-2.5 px-1.5">
                        Batch No. {!isViewMode && <span className="text-rose-500">*</span>}
                      </th>
                      <th className="py-2.5 px-1.5">Planned Qty</th>
                      <th className="py-2.5 px-1.5">
                        Actual Qty {!isViewMode && <span className="text-rose-500">*</span>}
                      </th>
                      <th className="py-2.5 px-1.5">Variance</th>
                      <th className="py-2.5 px-1.5">Cooking Loss</th>
                      <th className="py-2.5 px-1.5">Quality Check</th>
                      <th className="py-2.5 px-1.5">Completion Time</th>
                      <th className="py-2.5 px-1.5">Actual Rate</th>
                      {!isViewMode && <th className="py-2.5 px-1.5 text-center">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {recipes.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9 + (isAllDayView ? 1 : 0) + (!isViewMode ? 1 : 0)}
                          className="py-12 text-center text-xs text-slate-400"
                        >
                          No meal items found for this production plan / meal type.
                        </td>
                      </tr>
                    ) : (
                      recipes.map((row) => {
                        const isExpanded = expandedId === row.itemId;
                        const isRemarksOpen = openRemarksIds.has(row.itemId);
                        const hasRemarks = Boolean(String(row.remarks || '').trim());
                        const rowReadOnly = isRecipeReadOnly(row);
                        const isSavingThis = savingItemIds.has(row.itemId);
                        const isDirty = changedItemIds.has(row.itemId);
                        const tableColSpan =
                          9 + (isAllDayView ? 1 : 0) + (!isViewMode ? 1 : 0);
                        const variance = Number(
                          ((Number(row.actualQuantity) || 0) - row.plannedQuantity).toFixed(2)
                        );
                        const unitLabel = row.uomSymbol || 'kg';
                        const rawMatList = Array.isArray(row.rawMaterials) ? row.rawMaterials : [];
                        const addMatList = Array.isArray(row.additionalMaterials)
                          ? row.additionalMaterials
                          : [];
                        const combinedMaterials = [
                          ...rawMatList.map((m) => ({ ...m, _listKey: 'rawMaterials' })),
                          ...addMatList.map((m) => ({ ...m, _listKey: 'additionalMaterials' })),
                        ];
                        const reusedList = Array.isArray(row.reusedFinishedGoods)
                          ? row.reusedFinishedGoods
                          : [];
                        const totalMaterialConsumed = calcTotalConsumedQty(
                          rawMatList,
                          addMatList,
                          reusedList
                        );
                        const totalMaterialRequired = Number(
                          combinedMaterials
                            .reduce((sum, m) => sum + (Number(m.requiredQty) || 0), 0)
                            .toFixed(3)
                        );
                        const totalMaterialCost =
                          combinedMaterials.reduce(
                            (sum, m) =>
                              sum + (Number(m.consumedQty) || 0) * (Number(m.unitRate) || 0),
                            0
                          ) +
                          reusedList.reduce(
                            (sum, fg) =>
                              sum + (Number(fg.reusedQty) || 0) * (Number(fg.unitRate) || 0),
                            0
                          );
                        const totalUsageCount = combinedMaterials.length + reusedList.length;

                        return (
                          <React.Fragment key={row.itemId}>
                            <tr
                              className={`hover:bg-slate-50/50 transition ${isDirty ? 'bg-amber-50/20' : ''
                                }`}
                            >
                              <td className="py-3 px-2 font-bold text-gray-900">
                                <div className="flex items-center gap-1 flex-nowrap whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => toggleExpand(row.itemId)}
                                    title={row.recipeName}
                                    className="inline-flex items-center gap-1 hover:text-[#084E92] cursor-pointer text-left min-w-0"
                                  >
                                    <span className="truncate max-w-[105px]">{row.recipeName}</span>
                                    <span className="text-[10px] font-normal text-[#084E92] whitespace-nowrap shrink-0">
                                      {isExpanded ? '[-] Hide' : '[+] View'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleItemRemarks(row.itemId)}
                                    title={
                                      hasRemarks
                                        ? `Item remarks: ${row.remarks}`
                                        : isRemarksOpen
                                          ? 'Close item remarks'
                                          : 'Add item remarks'
                                    }
                                    className={`p-1 rounded-md transition cursor-pointer shrink-0 ${
                                      isRemarksOpen || hasRemarks
                                        ? 'text-[#084E92] bg-blue-50 hover:bg-blue-100'
                                        : 'text-slate-400 hover:text-[#084E92] hover:bg-blue-50'
                                    }`}
                                  >
                                    <Pencil size={12} />
                                  </button>
                                </div>
                                {row.recipeCategoryName && (
                                  <span className="block text-[10px] font-medium text-slate-400 mt-0.5 truncate max-w-[155px]">
                                    {row.recipeCategoryName}
                                  </span>
                                )}
                                {isRemarksOpen && (
                                  <div className="mt-1.5">
                                    {rowReadOnly ? (
                                      <span className="text-xs font-normal text-slate-600">
                                        {row.remarks || 'No remarks'}
                                      </span>
                                    ) : (
                                      <input
                                        type="text"
                                        value={row.remarks}
                                        onChange={(e) =>
                                          updateRecipeField(row.itemId, 'remarks', e.target.value)
                                        }
                                        placeholder="Item remarks..."
                                        className="w-40 h-7 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-normal text-gray-700 focus:border-[#084E92] focus:outline-none"
                                      />
                                    )}
                                  </div>
                                )}
                              </td>

                              {isAllDayView && (
                                <td className="py-3 px-1.5 whitespace-nowrap">
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-[#084E92] border border-blue-100">
                                    {row.mealTypeName || row.mealType || '—'}
                                  </span>
                                </td>
                              )}

                              {/* Batch Number */}
                              <td className="py-3 px-1.5 whitespace-nowrap">
                                {rowReadOnly ? (
                                  <span className="text-[11px] font-semibold text-gray-800">
                                    {row.batchNumber || '—'}
                                  </span>
                                ) : (
                                  <input
                                    type="text"
                                    value={row.batchNumber}
                                    onChange={(e) =>
                                      updateRecipeField(
                                        row.itemId,
                                        'batchNumber',
                                        e.target.value
                                      )
                                    }
                                    placeholder="BATCH-01"
                                    className="w-[78px] h-7 px-1.5 rounded-lg border border-[#C3C6D1] bg-white text-[11px] font-semibold text-gray-800 focus:border-[#084E92] focus:outline-none"
                                  />
                                )}
                              </td>

                              {/* Planned Qty */}
                              <td className="py-3 px-1.5 text-[11px] font-semibold text-gray-700 whitespace-nowrap tabular-nums">
                                {row.plannedQuantity.toFixed(1)} {unitLabel}
                              </td>

                              {/* Actual Qty */}
                              <td className="py-3 px-1.5 whitespace-nowrap">
                                {rowReadOnly ? (
                                  <span className="text-[11px] font-bold text-gray-900 tabular-nums">
                                    {formatQty(row.actualQuantity, 2)} {unitLabel}
                                  </span>
                                ) : (
                                  <div className="inline-flex items-center h-7 px-1.5 rounded-lg border border-[#C3C6D1] bg-white text-[11px] focus-within:border-[#084E92]">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.1"
                                      value={row.actualQuantity}
                                      onChange={(e) =>
                                        updateRecipeField(
                                          row.itemId,
                                          'actualQuantity',
                                          e.target.value === '' ? '' : Number(e.target.value)
                                        )
                                      }
                                      className="w-11 bg-transparent outline-none text-right font-bold text-gray-800"
                                    />
                                    <span className="ml-0.5 text-[10px] text-gray-400">{unitLabel}</span>
                                  </div>
                                )}
                              </td>

                              {/* Variance */}
                              <td className="py-3 px-1.5 text-[11px] font-semibold whitespace-nowrap tabular-nums">
                                <span
                                  className={
                                    variance < 0
                                      ? 'text-rose-600'
                                      : variance > 0
                                        ? 'text-emerald-700'
                                        : 'text-slate-500'
                                  }
                                >
                                  {variance > 0 ? `+${variance}` : variance} {unitLabel}
                                </span>
                              </td>

                              {/* Cooking Loss */}
                              <td className="py-3 px-1.5 whitespace-nowrap">
                                {rowReadOnly ? (
                                  <span className="text-[11px] font-semibold text-gray-800 tabular-nums">
                                    {formatQty(row.cookingLoss, 3)} {unitLabel}
                                  </span>
                                ) : (
                                  <div className="inline-flex items-center h-7 px-1.5 rounded-lg border border-[#C3C6D1] bg-white text-[11px] focus-within:border-[#084E92]">
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.1"
                                      value={row.cookingLoss}
                                      onChange={(e) =>
                                        updateRecipeField(
                                          row.itemId,
                                          'cookingLoss',
                                          e.target.value === '' ? '' : Number(e.target.value)
                                        )
                                      }
                                      className="w-9 bg-transparent outline-none text-right font-medium text-gray-800"
                                    />
                                    <span className="ml-0.5 text-[10px] text-gray-400">{unitLabel}</span>
                                  </div>
                                )}
                              </td>

                              {/* Quality Check */}
                              <td className="py-3 px-1.5 whitespace-nowrap">
                                {rowReadOnly ? (
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      row.qualityCheck === 'PASSED'
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : row.qualityCheck === 'REJECTED'
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                                    }`}
                                  >
                                    {row.qualityCheck || 'PASSED'}
                                  </span>
                                ) : (
                                  <select
                                    value={row.qualityCheck}
                                    onChange={(e) =>
                                      updateRecipeField(
                                        row.itemId,
                                        'qualityCheck',
                                        e.target.value
                                      )
                                    }
                                    className="h-7 px-1 rounded-lg border border-[#C3C6D1] bg-white text-[11px] font-semibold text-gray-800 focus:outline-none focus:border-[#084E92]"
                                  >
                                    <option value="PASSED">PASSED</option>
                                    <option value="PENDING">PENDING</option>
                                    <option value="REJECTED">REJECTED</option>
                                  </select>
                                )}
                              </td>

                              {/* Completion Time */}
                              <td className="py-3 px-1.5 whitespace-nowrap">
                                {rowReadOnly ? (
                                  <span className="text-[11px] font-semibold text-gray-800">
                                    {formatDisplayDateTime(row.completionTime)}
                                  </span>
                                ) : (
                                  <CompletionDateTimePicker
                                    value={row.completionTime}
                                    onChange={(nextVal) =>
                                      updateRecipeField(
                                        row.itemId,
                                        'completionTime',
                                        nextVal
                                      )
                                    }
                                  />
                                )}
                              </td>

                              {/* Actual Rate */}
                              <td className="py-3 px-1.5 text-[11px] font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                                ₹{Number(row.actualUnitRate ?? row.estimatedUnitRate ?? 0).toFixed(2)}
                              </td>

                              {/* Action */}
                              {!isViewMode && (
                                <td className="py-3 px-1.5 whitespace-nowrap text-center">
                                  {rowReadOnly ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                                      <Lock size={11} />
                                      Locked
                                    </span>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isSavingThis}
                                        onClick={() => handleSaveItem(row, false)}
                                        title="Save Meal Item"
                                        className="p-1 rounded-md border border-[#084E92] text-[#084E92] bg-white hover:bg-blue-50 transition cursor-pointer disabled:opacity-50"
                                      >
                                        {isSavingThis ? (
                                          <Loader2 size={12} className="animate-spin" />
                                        ) : (
                                          <Save size={12} />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isSavingThis}
                                        onClick={() => handleSaveItem(row, true)}
                                        title="Mark Item Complete"
                                        className="p-1 rounded-md bg-[#084E92] text-white hover:bg-[#063c70] transition cursor-pointer disabled:opacity-50"
                                      >
                                        <Check size={12} />
                                      </button>
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>

                            {/* Expanded Dropdown: Raw Material Usage (+ FINISHED_FOOD Reuse) */}
                            {isExpanded && (
                              <tr className="bg-blue-50/30">
                                <td
                                  colSpan={tableColSpan}
                                  className="p-4 border-b border-blue-100"
                                >
                                  <div className="bg-white rounded-xl border border-blue-200 p-4 shadow-2xs space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
                                      <div className="flex items-center gap-2">
                                        <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                                          Raw Material Usage
                                        </h4>
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                                          {totalUsageCount} {totalUsageCount === 1 ? 'Item' : 'Items'}
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                                        <span>
                                          Total Required:{' '}
                                          <strong className="text-slate-900 tabular-nums">
                                            {formatQty(totalMaterialRequired, 3)}
                                          </strong>
                                        </span>
                                        <span>
                                          Total Used:{' '}
                                          <strong className="text-[#084E92] tabular-nums">
                                            {formatQty(totalMaterialConsumed, 3)}
                                          </strong>
                                        </span>
                                        <span>
                                          Total Cost:{' '}
                                          <strong className="text-slate-900 tabular-nums">
                                            ₹{totalMaterialCost.toFixed(2)}
                                          </strong>
                                        </span>
                                      </div>
                                    </div>

                                    {/* Add FINISHED_FOOD as Raw Material */}
                                    {!rowReadOnly && (
                                      <div className="flex flex-wrap items-center gap-2 max-w-md">
                                        <div className="flex-1 min-w-[200px]">
                                          <SearchableSelect
                                            name={`finishedFood-${row.itemId}`}
                                            value={selectedFinishedFoodByItem[row.itemId] || ''}
                                            onChange={(e) =>
                                              setSelectedFinishedFoodByItem((prev) => ({
                                                ...prev,
                                                [row.itemId]: String(
                                                  e?.target?.value ?? e?.value ?? ''
                                                ),
                                              }))
                                            }
                                            options={finishedFoodOptions}
                                            loading={loadingFinishedFood}
                                            disabled={loadingFinishedFood}
                                            placeholder={
                                              loadingFinishedFood
                                                ? 'Loading finished food stock...'
                                                : finishedFoodOptions.length === 0
                                                  ? 'No finished food stock available'
                                                  : 'Select finished food from stock...'
                                            }
                                          />
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => handleAddFinishedFoodToRecipe(row.itemId)}
                                          disabled={
                                            loadingFinishedFood ||
                                            !selectedFinishedFoodByItem[row.itemId]
                                          }
                                          className="inline-flex items-center gap-1 h-10 px-3.5 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50 shrink-0"
                                        >
                                          <Plus size={14} />
                                          Add
                                        </button>
                                      </div>
                                    )}

                                    {/* Raw Materials Table */}
                                    {combinedMaterials.length === 0 ? (
                                      <div className="py-5 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center text-xs text-slate-400">
                                        No raw materials mapped for this meal item.
                                      </div>
                                    ) : (
                                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                                        <table className="w-full text-xs text-left border-collapse">
                                          <thead>
                                            <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                              <th className="py-2.5 px-3 whitespace-nowrap">Raw Material</th>
                                              <th className="py-2.5 px-3 whitespace-nowrap">Source</th>
                                              <th className="py-2.5 px-3 text-right whitespace-nowrap">Required Qty</th>
                                              <th className="py-2.5 px-3 text-right whitespace-nowrap">Actual Used Qty</th>
                                              <th className="py-2.5 px-3 text-right whitespace-nowrap">Variance</th>
                                              <th className="py-2.5 px-3 text-right whitespace-nowrap">Unit Rate</th>
                                              <th className="py-2.5 px-3 text-right whitespace-nowrap">Total Cost</th>
                                              <th className="py-2.5 px-3 whitespace-nowrap">Remarks</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {combinedMaterials.map((mat) => {
                                              const consumedNum = Number(mat.consumedQty) || 0;
                                              const requiredNum = Number(mat.requiredQty) || 0;
                                              const matVariance = Number(
                                                (consumedNum - requiredNum).toFixed(3)
                                              );
                                              const matTotalCost = consumedNum * (Number(mat.unitRate) || 0);
                                              const isAdditional =
                                                mat._listKey === 'additionalMaterials' ||
                                                String(mat.materialSource || '').toUpperCase() === 'ADDITIONAL';

                                              return (
                                                <tr key={`${mat._listKey}-${mat.localKey}`} className="hover:bg-slate-50/60">
                                                  <td className="py-2.5 px-3">
                                                    <span className="font-semibold text-slate-900 block">
                                                      {mat.rawMaterialName}
                                                    </span>
                                                    {(mat.rawMaterialCategoryName || mat.captainRecipeName) && (
                                                      <span className="text-[10px] text-slate-400 block">
                                                        {mat.captainRecipeName
                                                          ? `Captain: ${mat.captainRecipeName}`
                                                          : mat.rawMaterialCategoryName}
                                                      </span>
                                                    )}
                                                  </td>
                                                  <td className="py-2.5 px-3">
                                                    <span
                                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                                        isAdditional
                                                          ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                                          : 'bg-slate-100 text-slate-700'
                                                      }`}
                                                    >
                                                      {mat.materialSource || (isAdditional ? 'ADDITIONAL' : 'RECIPE')}
                                                    </span>
                                                  </td>
                                                  <td className="py-2.5 px-3 text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                                                    {formatQty(requiredNum, 3)} {mat.uomSymbol}
                                                  </td>
                                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                    {rowReadOnly ? (
                                                      <span className="font-bold text-[#084E92] tabular-nums">
                                                        {formatQty(consumedNum, 3)} {mat.uomSymbol}
                                                      </span>
                                                    ) : (
                                                      <div className="inline-flex items-center h-8 px-2 rounded-lg border border-[#C3C6D1] bg-white focus-within:border-[#084E92]">
                                                        <input
                                                          type="number"
                                                          min="0"
                                                          step="0.001"
                                                          value={mat.consumedQty}
                                                          onChange={(e) =>
                                                            updateRecipeMaterialField(
                                                              row.itemId,
                                                              mat._listKey,
                                                              mat.localKey,
                                                              'consumedQty',
                                                              e.target.value === ''
                                                                ? ''
                                                                : Number(e.target.value)
                                                            )
                                                          }
                                                          className="w-20 bg-transparent outline-none text-right text-xs font-bold text-gray-900"
                                                        />
                                                        <span className="ml-1 text-[11px] text-gray-400">
                                                          {mat.uomSymbol}
                                                        </span>
                                                      </div>
                                                    )}
                                                  </td>
                                                  <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                                                    <span
                                                      className={
                                                        matVariance > 0
                                                          ? 'text-rose-600'
                                                          : matVariance < 0
                                                            ? 'text-emerald-700'
                                                            : 'text-slate-500'
                                                      }
                                                    >
                                                      {matVariance > 0 ? `+${matVariance}` : matVariance}{' '}
                                                      {mat.uomSymbol}
                                                    </span>
                                                  </td>
                                                  <td className="py-2.5 px-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                                                    ₹{Number(mat.unitRate || 0).toFixed(2)}
                                                  </td>
                                                  <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                                    ₹{matTotalCost.toFixed(2)}
                                                  </td>
                                                  <td className="py-2.5 px-3">
                                                    {rowReadOnly ? (
                                                      <span className="text-slate-600">
                                                        {mat.remarks || '—'}
                                                      </span>
                                                    ) : (
                                                      <input
                                                        type="text"
                                                        value={mat.remarks}
                                                        onChange={(e) =>
                                                          updateRecipeMaterialField(
                                                            row.itemId,
                                                            mat._listKey,
                                                            mat.localKey,
                                                            'remarks',
                                                            e.target.value
                                                          )
                                                        }
                                                        placeholder="Optional remarks..."
                                                        className="w-36 h-8 px-2.5 rounded-lg border border-[#C3C6D1] bg-white text-xs text-gray-800 focus:border-[#084E92] focus:outline-none"
                                                      />
                                                    )}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}

                                    {/* Finished Food Used as Raw Material (reusedFinishedGoods) */}
                                    {reusedList.length > 0 && (
                                      <div className="space-y-2 pt-2 border-t border-gray-100">
                                        <div className="flex items-center gap-2">
                                          <h5 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                                            Finished Food Used (FINISHED_FOOD)
                                          </h5>
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#084E92] border border-blue-100">
                                            {reusedList.length}
                                          </span>
                                        </div>
                                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                                          <table className="w-full text-xs text-left border-collapse">
                                            <thead>
                                              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                                <th className="py-2 px-3">Finished Food</th>
                                                <th className="py-2 px-3">Batch No.</th>
                                                <th className="py-2 px-3 text-right">Used Qty</th>
                                                <th className="py-2 px-3 text-right">Unit Rate</th>
                                                <th className="py-2 px-3 text-right">Total Cost</th>
                                                <th className="py-2 px-3">Remarks</th>
                                                {!rowReadOnly && (
                                                  <th className="py-2 px-3 text-center">Action</th>
                                                )}
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                              {reusedList.map((fg) => {
                                                const fgQty = Number(fg.reusedQty) || 0;
                                                const fgCost = fgQty * (Number(fg.unitRate) || 0);
                                                return (
                                                  <tr key={fg.localKey} className="hover:bg-slate-50/60">
                                                    <td className="py-2 px-3">
                                                      <span className="font-semibold text-slate-900 block">
                                                        {fg.itemName}
                                                      </span>
                                                      {fg.availableStock !== undefined && (
                                                        <span className="text-[10px] text-slate-400">
                                                          Avail: {formatQty(fg.availableStock, 3)} {fg.uomSymbol}
                                                        </span>
                                                      )}
                                                    </td>
                                                    <td className="py-2 px-3 text-slate-600">
                                                      {fg.batchNumber || '—'}
                                                    </td>
                                                    <td className="py-2 px-3 text-right whitespace-nowrap">
                                                      {rowReadOnly ? (
                                                        <span className="font-bold text-[#084E92] tabular-nums">
                                                          {formatQty(fgQty, 3)} {fg.uomSymbol}
                                                        </span>
                                                      ) : (
                                                        <div className="inline-flex items-center h-8 px-2 rounded-lg border border-[#C3C6D1] bg-white focus-within:border-[#084E92]">
                                                          <input
                                                            type="number"
                                                            min="0"
                                                            step="0.001"
                                                            value={fg.reusedQty}
                                                            onChange={(e) =>
                                                              updateRecipeReusedGoodField(
                                                                row.itemId,
                                                                fg.localKey,
                                                                'reusedQty',
                                                                e.target.value === ''
                                                                  ? ''
                                                                  : Number(e.target.value)
                                                              )
                                                            }
                                                            className="w-20 bg-transparent outline-none text-right text-xs font-bold text-gray-900"
                                                          />
                                                          <span className="ml-1 text-[11px] text-gray-400">
                                                            {fg.uomSymbol}
                                                          </span>
                                                        </div>
                                                      )}
                                                    </td>
                                                    <td className="py-2 px-3 text-right text-slate-700 tabular-nums">
                                                      ₹{Number(fg.unitRate || 0).toFixed(2)}
                                                    </td>
                                                    <td className="py-2 px-3 text-right font-bold text-slate-900 tabular-nums">
                                                      ₹{fgCost.toFixed(2)}
                                                    </td>
                                                    <td className="py-2 px-3">
                                                      {rowReadOnly ? (
                                                        <span className="text-slate-600">
                                                          {fg.remarks || '—'}
                                                        </span>
                                                      ) : (
                                                        <input
                                                          type="text"
                                                          value={fg.remarks}
                                                          onChange={(e) =>
                                                            updateRecipeReusedGoodField(
                                                              row.itemId,
                                                              fg.localKey,
                                                              'remarks',
                                                              e.target.value
                                                            )
                                                          }
                                                          placeholder="Optional remarks..."
                                                          className="w-36 h-8 px-2.5 rounded-lg border border-[#C3C6D1] bg-white text-xs text-gray-800 focus:border-[#084E92] focus:outline-none"
                                                        />
                                                      )}
                                                    </td>
                                                    {!rowReadOnly && (
                                                      <td className="py-2 px-3 text-center">
                                                        <button
                                                          type="button"
                                                          onClick={() =>
                                                            handleRemoveFinishedFoodFromRecipe(
                                                              row.itemId,
                                                              fg.localKey
                                                            )
                                                          }
                                                          title="Remove finished food"
                                                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                                        >
                                                          <Trash2 size={13} />
                                                        </button>
                                                      </td>
                                                    )}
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
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Production Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-800 uppercase tracking-wider block">
                Production Notes
              </label>
              {isViewMode ? (
                <div className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-medium text-gray-800 whitespace-pre-wrap min-h-[60px]">
                  {productionNotes?.trim() ? productionNotes : 'No production notes recorded.'}
                </div>
              ) : (
                <div className="relative">
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={productionNotes}
                    onChange={(e) => {
                      setProductionNotes(e.target.value);
                      setNotesDirty(true);
                    }}
                    placeholder="Enter production notes..."
                    className="w-full p-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none"
                  />
                  <span className="absolute right-3 bottom-2.5 text-[10px] text-gray-400 font-medium">
                    {productionNotes.length}/500
                  </span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            {!isViewMode && (
              <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-gray-200">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={savingDraft || completing}
                    onClick={handleSaveDraft}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#084E92] text-xs font-semibold text-[#084E92] bg-white hover:bg-blue-50/60 transition cursor-pointer disabled:opacity-50"
                  >
                    {savingDraft ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Save size={14} />
                    )}
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={savingDraft || completing}
                    onClick={handleRequestComplete}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {completing ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Check size={14} />
                    )}
                    Complete Production
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Unsaved Changes Warning on Meal Type Switch */}
        {pendingMealTypeSwitch !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Unsaved Changes</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    You have unsaved recipe or note changes. Switching meal type will discard them. Continue?
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingMealTypeSwitch(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Stay & Save
                </button>
                <button
                  type="button"
                  onClick={() => applyMealTypeSwitch(pendingMealTypeSwitch)}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Discard & Switch
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Complete Production Confirmation Modal */}
        {showCompleteConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 max-w-md w-full p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Complete Production?</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    This will finalize all batches, adjust inventory to actual yields, and make this execution plan read-only.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={completing}
                  onClick={() => setShowCompleteConfirm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={completing}
                  onClick={handleConfirmComplete}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#084E92] hover:bg-[#00376C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {completing && <Loader2 size={14} className="animate-spin" />}
                  Confirm & Complete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Container>
  );
};

export default ProductionExecution;
