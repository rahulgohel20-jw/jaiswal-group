import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Utensils,
  Store,
  Package,
  Boxes,
  RotateCw,
  Download,
  Check,
  CheckCircle2,
  AlertTriangle,
  X,
  ChevronDown,
  ChevronUp,
  Search,
  Loader2,
  ShoppingCart,
  Sparkles,
  Save,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { notify } from '@/utils/toast';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken, getUserIdFromToken, getUsernameFromToken } from '@/utils/auth';
import { getTodayInputDate } from '@/utils/GetCurrentToday';
import { formatRemarks } from '@/utils/textUtils';
import { PR_STATUS } from '@/pages/purchase-requisition/utils/prStatus';
import BrandDropdown, {
  readBrandId,
  readBrandName,
  toBrandIdPayload,
} from '@/components/common/BrandDropdown';
import {
  getAllMenuPlans,
  getMenuPlanById,
  GetAllStoreByOrg,
  GenerateStoreIndent,
  createPurchaseRequisition,
  getAllRawMaterialItems,
} from '@/services/apiServices';

// Helper date formatters
const formatDateDisplay = (dateStr) => {
  if (!dateStr) return '';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

const formatQty = (val) => {
  const num = Number(val);
  if (Number.isNaN(num)) return '0';
  return Number(num.toFixed(3)).toString();
};

const formatCurrencyINR = (val) => {
  const num = Number(val) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

const ALLOWED_INDENT_PLAN_STATUSES = [
  'APPROVED',
  'PARTIALLY_APPROVED',
  'PARTIALLY_PRODUCTION_PLANNED',
];

const ALLOWED_INDENT_DAY_STATUSES = [
  'APPROVED',
  'PARTIALLY_APPROVED',
  'PARTIALLY_PRODUCTION_PLANNED',
];

const ALLOWED_INDENT_SHIFT_STATUSES = ['APPROVED'];

const PLAN_STATUS_META = {
  APPROVED: {
    label: 'Approved',
    className: 'bg-emerald-50 text-emerald-700',
  },
  PARTIALLY_APPROVED: {
    label: 'Partially Approved',
    className: 'bg-amber-50 text-amber-700',
  },
  PARTIALLY_PRODUCTION_PLANNED: {
    label: 'Partially Production Planned',
    className: 'bg-indigo-50 text-indigo-700',
  },
};

const getPlanStatusMeta = (status) => {
  const upper = String(status || '').trim().toUpperCase();
  return (
    PLAN_STATUS_META[upper] || {
      label: status ? String(status).replace(/_/g, ' ') : '',
      className: 'bg-slate-100 text-slate-600',
    }
  );
};

const EXCLUDED_INDENT_STATUSES = ['REJECTED', 'CANCELLED'];

const getDayId = (day) => Number(day?.id ?? day?.menuPlanDayId ?? day?.dayId ?? 0);

// Sufficient when rawShortfallQty <= 0 (falls back to net stock check if rawShortfallQty unavailable)
const isRowStockSufficient = (row) => {
  if (row?.rawShortfallQty !== undefined && row?.rawShortfallQty !== null) {
    return Number(row.rawShortfallQty) <= 0;
  }
  if (row?.initialShortageQty !== undefined && row?.initialShortageQty !== null) {
    return Number(row.initialShortageQty) <= 0;
  }
  const live = Number(row?.liveStockQty ?? 0);
  const committed = Number(row?.priorCommittedQty ?? 0);
  const required = Number(row?.requiredQty ?? 0);
  return Number((live - committed).toFixed(6)) >= Number(required.toFixed(6));
};

// Display label for a brand returned by the store indent API.
const getBrandLabel = (entry) => {
  const name = readBrandName(entry);
  if (name) return name;
  const id = readBrandId(entry);
  return id ? `Brand #${id}` : 'Without Brand';
};

const getShiftStatus = (shift) =>
  String(shift?.status || shift?.shiftStatus || shift?.approvalStatus || '')
    .trim()
    .toUpperCase();

const getDayStatus = (day) =>
  String(day?.status || day?.dayStatus || '')
    .trim()
    .toUpperCase();

const isShiftAllowedForIndent = (shift) => {
  const shiftStatus = getShiftStatus(shift);
  return !shiftStatus || ALLOWED_INDENT_SHIFT_STATUSES.includes(shiftStatus);
};

const isDayAllowedForIndent = (day) => {
  const dayStatus = getDayStatus(day);
  if (dayStatus) {
    return ALLOWED_INDENT_DAY_STATUSES.includes(dayStatus);
  }
  if (Array.isArray(day?.shifts) && day.shifts.length > 0) {
    return day.shifts.some(isShiftAllowedForIndent);
  }
  return true;
};

const getEligibleDaysForPlan = (plan) => {
  const rawDays = Array.isArray(plan?.days) ? plan.days : [];
  if (rawDays.length === 0) return [];

  const strictDays = rawDays.filter(isDayAllowedForIndent);
  if (strictDays.length > 0) return strictDays;

  return rawDays.filter((day) => !EXCLUDED_INDENT_STATUSES.includes(getDayStatus(day)));
};

const getEligibleShiftsForDay = (day) => {
  const rawShifts = Array.isArray(day?.shifts) ? day.shifts : [];
  if (rawShifts.length === 0) return [];

  const strictShifts = rawShifts.filter(isShiftAllowedForIndent);
  if (strictShifts.length > 0) return strictShifts;

  return rawShifts.filter((s) => !EXCLUDED_INDENT_STATUSES.includes(getShiftStatus(s)));
};

const normalizeProcurementRef = (ref, fallbackUom = '') => {
  if (typeof ref === 'string' || typeof ref === 'number') {
    const label = String(ref).trim();
    const upper = label.toUpperCase();
    const docType = upper.startsWith('PO') ? 'PO' : upper.startsWith('PR') ? 'PR' : 'REF';
    return {
      docType,
      refNumber: label || '—',
      qty: null,
      uom: fallbackUom,
      date: '',
      party: '',
      status: '',
    };
  }
  const obj = ref && typeof ref === 'object' ? ref : {};
  const rawType = String(
    obj.docType ?? obj.documentType ?? obj.referenceType ?? obj.type ?? ''
  )
    .trim()
    .toUpperCase();
  const refNumber =
    obj.docNumber ??
    obj.documentNumber ??
    obj.documentNo ??
    obj.referenceNumber ??
    obj.referenceNo ??
    obj.refNumber ??
    obj.refNo ??
    obj.code ??
    obj.prCode ??
    obj.poCode ??
    obj.prNumber ??
    obj.poNumber ??
    (obj.id ? `#${obj.id}` : '—');
  const inferredType =
    rawType ||
    (String(refNumber).toUpperCase().startsWith('PO') || obj.poCode || obj.poNumber
      ? 'PO'
      : String(refNumber).toUpperCase().startsWith('PR') || obj.prCode || obj.prNumber
        ? 'PR'
        : 'REF');
  const rawQty =
    obj.openQty ??
    obj.pendingQty ??
    obj.remainingQty ??
    obj.inboundQty ??
    obj.quantity ??
    obj.qty ??
    obj.orderedQty ??
    null;

  return {
    docType: inferredType,
    refNumber: String(refNumber),
    qty: rawQty !== null && rawQty !== undefined ? Number(rawQty) : null,
    uom: obj.uomSymbol || obj.unitSymbol || obj.uomName || obj.uom || fallbackUom,
    date: obj.expectedDate || obj.requiredDate || obj.deliveryDate || obj.date || obj.createdAt || '',
    party: obj.vendorName || obj.supplierName || obj.storeName || obj.subOutletName || '',
    status: obj.status ? String(obj.status).toUpperCase() : '',
  };
};

const OpenProcurementReferencesTable = ({ references = [], fallbackUom = '' }) => {
  if (!Array.isArray(references) || references.length === 0) return null;

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
          <tr>
            <th className="py-2 px-3">Type</th>
            <th className="py-2 px-3">Reference No.</th>
            <th className="py-2 px-3">Date</th>
            <th className="py-2 px-3">Vendor / Store</th>
            <th className="py-2 px-3">Status</th>
            <th className="py-2 px-3 text-right">Open Qty</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {references.map((procRef, rIdx) => {
            const parsed = normalizeProcurementRef(procRef, fallbackUom);
            const isPo = parsed.docType === 'PO';
            return (
              <tr
                key={`${parsed.refNumber}-${rIdx}`}
                className="hover:bg-slate-50/50"
              >
                <td className="py-2 px-3">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${isPo
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-blue-50 text-[#084E92] border-blue-200'
                      }`}
                  >
                    {parsed.docType}
                  </span>
                </td>
                <td className="py-2 px-3 font-bold text-slate-900">
                  {parsed.refNumber}
                </td>
                <td className="py-2 px-3 text-slate-600">
                  {parsed.date ? formatDateDisplay(parsed.date) : '—'}
                </td>
                <td className="py-2 px-3 text-slate-700">
                  {parsed.party || '—'}
                </td>
                <td className="py-2 px-3 text-slate-600 font-medium">
                  {parsed.status || '—'}
                </td>
                <td className="py-2 px-3 text-right font-bold text-[#084E92]">
                  {parsed.qty !== null && !Number.isNaN(parsed.qty)
                    ? `${formatQty(parsed.qty)} ${parsed.uom}`
                    : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const extractIndentItemsList = (resData) => {
  if (Array.isArray(resData)) return resData;
  if (!resData || typeof resData !== 'object') return [];
  const candidateKeys = [
    'items',
    'rawMaterials',
    'materials',
    'requirements',
    'shortfallItems',
    'details',
    'storeIndentItems',
    'lines',
    'content',
  ];
  for (const key of candidateKeys) {
    if (Array.isArray(resData[key])) return resData[key];
  }
  return [];
};

const StoreIndent = () => {
  const { planId: routePlanId } = useParams();
  const location = useLocation();
  const { units, selectedUnitId, effectiveOutletId, companyId, getSubOutlets, getKitchens } = useOrgScope();

  const routeMenuPlan = location.state?.menuPlan || null;
  const preselectedPlanId = useMemo(() => {
    const rawId = routePlanId || location.state?.planId || routeMenuPlan?.id;
    const num = Number(rawId);
    return Number.isFinite(num) && num > 0 ? num : null;
  }, [routePlanId, location.state?.planId, routeMenuPlan?.id]);
  const hidePlanSelector = Boolean(preselectedPlanId);

  // State: Loading
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [generatingIndent, setGeneratingIndent] = useState(false);

  // State: Menu Plans
  const [allMenuPlans, setAllMenuPlans] = useState([]);
  const [planDropdownOpen, setPlanDropdownOpen] = useState(false);
  const [planSearch, setPlanSearch] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState(() => preselectedPlanId || null); // Single ID

  // Cache for fully fetched menu plan details: { [planId]: planData }
  const [plansCache, setPlansCache] = useState({});

  // State: Multi-select Days & Shifts
  const [selectedDayIds, setSelectedDayIds] = useState([]);
  const [dayDropdownOpen, setDayDropdownOpen] = useState(false);
  const [selectedMealTypeIds, setSelectedMealTypeIds] = useState([]);
  const [shiftDropdownOpen, setShiftDropdownOpen] = useState(false);
  const lastInitializedPlanRef = useRef(null);

  // State: Include Pipeline Stock toggle
  const [includePipelineStock, setIncludePipelineStock] = useState(false);

  // State: Store Selection
  const [storeOptions, setStoreOptions] = useState([]);
  const [loadingStores, setLoadingStores] = useState(false);
  const [storeDropdownOpen, setStoreDropdownOpen] = useState(false);
  const [storeSearch, setStoreSearch] = useState('');
  const [selectedStores, setSelectedStores] = useState([]); // Array of store objects { id, name, code }

  // State: Generated Store Indent Table Data & Summary
  const [generatedRows, setGeneratedRows] = useState([]);
  const [indentSummary, setIndentSummary] = useState(null);
  const [responseStores, setResponseStores] = useState([]);
  const [hasGenerated, setHasGenerated] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState(new Set());

  // State: View Item Breakdown Modal
  const [viewingMaterial, setViewingMaterial] = useState(null);
  const [expandedProcRows, setExpandedProcRows] = useState({});

  const handleToggleProcRow = (rowKey) => {
    setExpandedProcRows((prev) => ({
      ...prev,
      [rowKey]: !prev[rowKey],
    }));
  };

  // State: Purchase Requisition Modal
  const [isPrModalOpen, setIsPrModalOpen] = useState(false);
  // Brand chosen per selected row in the PR modal, keyed by rowKey: { brandId, brandName }.
  const [prBrandMap, setPrBrandMap] = useState({});
  const [prRequiredDate, setPrRequiredDate] = useState('');
  const [prRemarks, setPrRemarks] = useState('');
  const [generatingPr, setGeneratingPr] = useState(false);
  const [prSubmitMode, setPrSubmitMode] = useState(null); // 'DRAFT' | 'APPROVAL'

  // Refs for dropdown click outside
  const planDropdownRef = useRef(null);
  const dayDropdownRef = useRef(null);
  const shiftDropdownRef = useRef(null);
  const storeDropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (planDropdownRef.current && !planDropdownRef.current.contains(e.target)) {
        setPlanDropdownOpen(false);
      }
      if (dayDropdownRef.current && !dayDropdownRef.current.contains(e.target)) {
        setDayDropdownOpen(false);
      }
      if (shiftDropdownRef.current && !shiftDropdownRef.current.contains(e.target)) {
        setShiftDropdownOpen(false);
      }
      if (storeDropdownRef.current && !storeDropdownRef.current.contains(e.target)) {
        setStoreDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 1. Fetch Menu Plans eligible for Store Indent (APPROVED, PARTIALLY_APPROVED, PARTIALLY_PRODUCTION_PLANNED)
  const fetchMenuPlans = useCallback(async () => {
    setLoadingPlans(true);
    try {
      const extractList = (res) => {
        const payload = res?.data?.data ?? res?.data ?? {};
        if (Array.isArray(payload.content)) return payload.content;
        if (Array.isArray(payload.items)) return payload.items;
        if (Array.isArray(payload)) return payload;
        return [];
      };

      const statusResponses = await Promise.all(
        ALLOWED_INDENT_PLAN_STATUSES.map((st) =>
          getAllMenuPlans({ page: 0, size: 100, status: st }).catch(() => null)
        )
      );

      let rawCombined = statusResponses.flatMap((res) => (res ? extractList(res) : []));

      // Fallback if status-scoped queries failed or returned empty due to backend status filter handling
      if (statusResponses.some((r) => !r)) {
        const allRes = await getAllMenuPlans({ page: 0, size: 200 }).catch(() => null);
        if (allRes) {
          rawCombined = [...rawCombined, ...extractList(allRes)];
        }
      }

      const uniqueMap = new Map();
      rawCombined.forEach((plan) => {
        const id = Number(plan?.id ?? 0);
        const statusUpper = String(plan?.status || '').trim().toUpperCase();
        if (id > 0 && ALLOWED_INDENT_PLAN_STATUSES.includes(statusUpper) && !uniqueMap.has(id)) {
          uniqueMap.set(id, plan);
        }
      });

      const list = Array.from(uniqueMap.values()).sort((a, b) => Number(b.id) - Number(a.id));
      setAllMenuPlans(list);
    } catch (err) {
      console.error('Failed to load menu plans:', err);
      notify.error(err, 'Could not load menu plans list.');
    } finally {
      setLoadingPlans(false);
    }
  }, []);

  useEffect(() => {
    if (preselectedPlanId && Number(selectedPlanId) !== Number(preselectedPlanId)) {
      lastInitializedPlanRef.current = null;
      lastStoreScopeKeyRef.current = '';
      setSelectedPlanId(preselectedPlanId);
      setSelectedDayIds([]);
      setSelectedMealTypeIds([]);
      setSelectedStores([]);
      setGeneratedRows([]);
      setIndentSummary(null);
      setResponseStores([]);
      setHasGenerated(false);
      setSelectedRowKeys(new Set());
    }
  }, [preselectedPlanId, selectedPlanId]);

  useEffect(() => {
    if (!hidePlanSelector) {
      fetchMenuPlans();
    }
  }, [fetchMenuPlans, hidePlanSelector]);

  // 2. Fetch full details for selected menu plan into plansCache
  useEffect(() => {
    if (!selectedPlanId) return;
    if (plansCache[selectedPlanId]) return;

    let isMounted = true;
    const loadDetail = async () => {
      setLoadingDetails(true);
      try {
        const res = await getMenuPlanById(selectedPlanId);
        const rawData = res?.data?.data ?? res?.data;
        const data = rawData?.menuPlan ?? rawData;
        if (data && isMounted) {
          setPlansCache((prev) => ({ ...prev, [selectedPlanId]: data }));
        }
      } catch (err) {
        console.error('Failed to load menu plan full details:', err);
        if (isMounted) {
          notify.error(err, 'Failed to load menu plan days and shifts.');
        }
      } finally {
        if (isMounted) setLoadingDetails(false);
      }
    };

    loadDetail();
    return () => {
      isMounted = false;
    };
  }, [selectedPlanId, plansCache]);

  // Selected plan data from cache, summary list, or route state
  const selectedPlan = useMemo(() => {
    if (!selectedPlanId) return null;
    return (
      plansCache[selectedPlanId] ||
      allMenuPlans.find((p) => Number(p.id) === Number(selectedPlanId)) ||
      (routeMenuPlan && Number(routeMenuPlan.id) === Number(selectedPlanId) ? routeMenuPlan : null)
    );
  }, [selectedPlanId, plansCache, allMenuPlans, routeMenuPlan]);

  // 3. Populate Available Days from selected plan
  const availableDays = useMemo(() => {
    if (!selectedPlan || !Array.isArray(selectedPlan.days)) return [];
    return getEligibleDaysForPlan(selectedPlan).map((day, idx) => {
      const resolvedDayId = getDayId(day);
      return {
        ...day,
        id: resolvedDayId,
        planId: selectedPlan.id,
        planCode: selectedPlan.planCode,
        uniqueKey: `${selectedPlan.id}-${resolvedDayId || idx}-${day.planDate}`,
      };
    });
  }, [selectedPlan]);

  // Initialize multi-selected Days when full plan details load for a plan
  useEffect(() => {
    if (!selectedPlanId) {
      lastInitializedPlanRef.current = null;
      setSelectedDayIds([]);
      setSelectedMealTypeIds([]);
      return;
    }
    const cachedPlan = plansCache[selectedPlanId];
    if (!cachedPlan || !Array.isArray(cachedPlan.days)) return;
    if (Number(lastInitializedPlanRef.current) === Number(selectedPlanId)) return;

    lastInitializedPlanRef.current = Number(selectedPlanId);
    const eligibleDays = getEligibleDaysForPlan(cachedPlan);
    const allDayIds = eligibleDays.map(getDayId).filter((id) => id > 0);
    setSelectedDayIds(allDayIds);

    const allMealIds = [];
    const seen = new Set();
    eligibleDays.forEach((day) => {
      getEligibleShiftsForDay(day).forEach((s) => {
        const mtId = Number(s.mealTypeId || s.id);
        if (mtId > 0 && !seen.has(mtId)) {
          seen.add(mtId);
          allMealIds.push(mtId);
        }
      });
    });
    setSelectedMealTypeIds(allMealIds);
  }, [selectedPlanId, plansCache]);

  // 4. Populate Available Shifts from selected days (or all eligible days if none selected)
  const availableShifts = useMemo(() => {
    const shifts = [];
    const seenShiftKeys = new Set();

    const targetDays =
      selectedDayIds.length > 0
        ? availableDays.filter((d) => selectedDayIds.includes(Number(d.id)))
        : availableDays;

    targetDays.forEach((day) => {
      getEligibleShiftsForDay(day).forEach((s) => {
        const mealTypeId = Number(s.mealTypeId || s.id);
        if (!mealTypeId || seenShiftKeys.has(mealTypeId)) return;
        seenShiftKeys.add(mealTypeId);
        shifts.push({
          id: Number(s.id),
          mealTypeId,
          mealTypeName: s.mealTypeName || `Shift #${mealTypeId}`,
          mealTypeCode: s.mealTypeCode || '',
        });
      });
    });

    return shifts;
  }, [availableDays, selectedDayIds]);

  // Keep selectedMealTypeIds in sync with availableShifts when day filter changes
  useEffect(() => {
    const validIds = new Set(availableShifts.map((s) => Number(s.mealTypeId)));
    setSelectedMealTypeIds((prev) => prev.filter((id) => validIds.has(Number(id))));
  }, [availableShifts]);

  // Resolved Org ID: from selected menu plan or user scope
  const planOrgId = useMemo(() => {
    if (selectedPlan?.organizationId != null && Number(selectedPlan.organizationId) > 0) {
      return Number(selectedPlan.organizationId);
    }
    return (
      (selectedUnitId ? Number(selectedUnitId) : null) ||
      (effectiveOutletId ? Number(effectiveOutletId) : null) ||
      (companyId ? Number(companyId) : null) ||
      (getOrgIdFromToken() ? Number(getOrgIdFromToken()) : null) ||
      (units.length > 0 && units[0]?.id ? Number(units[0].id) : null) ||
      0
    );
  }, [selectedPlan, selectedUnitId, effectiveOutletId, companyId, units]);

  // Resolved SubOutlet ID: if subOutletId is null/undefined/0 -> null; if valid id -> Number
  const planSubOutletId = useMemo(() => {
    if (
      selectedPlan &&
      selectedPlan.subOutletId !== null &&
      selectedPlan.subOutletId !== undefined &&
      Number(selectedPlan.subOutletId) > 0
    ) {
      return Number(selectedPlan.subOutletId);
    }
    return null;
  }, [selectedPlan]);

  // Detect if the menu plan's subOutletId is itself a KITCHEN (e.g. unit-level kitchen plan):
  // when true, store lookup with type 'STORE' must pass orgId/outletId only (no subOutletId).
  const syncKitchenPlanDetection = useMemo(() => {
    if (!selectedPlan || !planSubOutletId) {
      return { isKitchen: false, conclusive: true };
    }

    const planSubType = String(
      selectedPlan.subOutletType ||
        selectedPlan.locationType ||
        selectedPlan.subLocationType ||
        ''
    )
      .trim()
      .toUpperCase();
    if (planSubType === 'KITCHEN') return { isKitchen: true, conclusive: true };
    if (planSubType && planSubType !== 'KITCHEN') return { isKitchen: false, conclusive: true };

    const orgSubOutlets = planOrgId && getSubOutlets ? getSubOutlets(planOrgId) : [];
    const matchedSu = (orgSubOutlets || []).find(
      (su) => Number(su.id ?? su.subOutletId ?? 0) === Number(planSubOutletId)
    );
    if (matchedSu) {
      const suType = String(
        matchedSu.subOutletType ||
          matchedSu.type ||
          matchedSu.locationType ||
          matchedSu.subLocationType ||
          ''
      )
        .trim()
        .toUpperCase();
      if (suType === 'KITCHEN') return { isKitchen: true, conclusive: true };
      if (suType && suType !== 'KITCHEN') return { isKitchen: false, conclusive: true };
    }

    const orgKitchens = planOrgId && getKitchens ? getKitchens(planOrgId) : [];
    if (
      (orgKitchens || []).some(
        (kt) =>
          Number(kt.id ?? kt.subOutletId ?? 0) === Number(planSubOutletId) &&
          !(Number(kt.subLocationId) > 0)
      )
    ) {
      return { isKitchen: true, conclusive: true };
    }

    const hasSubLocation = Boolean(
      selectedPlan.subLocationId && Number(selectedPlan.subLocationId) > 0
    );
    if (!hasSubLocation && String(selectedPlan.subOutletName || '').toLowerCase().includes('kitchen')) {
      return { isKitchen: true, conclusive: true };
    }

    return { isKitchen: false, conclusive: false };
  }, [selectedPlan, planSubOutletId, planOrgId, getSubOutlets, getKitchens]);

  const [useSubLocationStores, setUseSubLocationStores] = useState(false);

  const lastStoreScopeKeyRef = useRef('');

  // Fetch Store Options using GetAllStoreByOrg whenever selected plan or its org/subOutlet changes
  useEffect(() => {
    let isMounted = true;
    const fetchStores = async () => {
      if (!selectedPlanId) {
        setStoreOptions([]);
        setSelectedStores([]);
        setUseSubLocationStores(false);
        lastStoreScopeKeyRef.current = '';
        return;
      }
      if (!planOrgId) return;
      setLoadingStores(true);
      try {
        let isKitchenPlan = syncKitchenPlanDetection.isKitchen;
        if (planSubOutletId && !syncKitchenPlanDetection.conclusive) {
          try {
            const kitchenRes = await GetAllStoreByOrg({
              orgId: Number(planOrgId) || 0,
              type: 'KITCHEN',
            });
            const kContainer = kitchenRes?.data?.data ?? kitchenRes?.data ?? [];
            const kList = Array.isArray(kContainer)
              ? kContainer
              : Array.isArray(kContainer?.content)
                ? kContainer.content
                : Array.isArray(kContainer?.items)
                  ? kContainer.items
                  : Array.isArray(kContainer?.subOutlets)
                    ? kContainer.subOutlets
                    : [];
            isKitchenPlan = kList.some(
              (kt) =>
                Number(kt.subOutletId ?? kt.id ?? kt.storeId ?? 0) === Number(planSubOutletId) &&
                !(Number(kt.subLocationId) > 0)
            );
          } catch {
            // Keep fallback false if kitchen lookup fails
          }
        }

        const hasSubOutlet = Boolean(planSubOutletId && Number(planSubOutletId) > 0 && !isKitchenPlan);
        const payload = {
          orgId: Number(planOrgId) || 0,
          type: 'STORE',
        };
        // If menu planning is created for a kitchen (or org-level), pass orgId/outletId only (no subOutletId)
        if (hasSubOutlet) {
          payload.subOutletId = Number(planSubOutletId);
        }

        const res = await GetAllStoreByOrg(payload);
        const rawContainer = res?.data?.data ?? res?.data ?? [];
        const raw = Array.isArray(rawContainer)
          ? rawContainer
          : Array.isArray(rawContainer?.content)
            ? rawContainer.content
            : Array.isArray(rawContainer?.items)
              ? rawContainer.items
              : Array.isArray(rawContainer?.stores)
                ? rawContainer.stores
                : Array.isArray(rawContainer?.subOutlets)
                  ? rawContainer.subOutlets
                  : Array.isArray(rawContainer?.subLocations)
                    ? rawContainer.subLocations
                    : [];

        const seenIds = new Set();
        const list = [];
        raw.forEach((st, idx) => {
          const rawId = hasSubOutlet
            ? (st.subLocationId ?? st.id ?? st.storeId ?? st.materialCenterId ?? st.subOutletId)
            : (st.subOutletId ?? st.id ?? st.storeId ?? st.materialCenterId ?? st.subLocationId);
          const name = hasSubOutlet
            ? (st.subLocationName || st.name || st.storeName || st.subOutletName || `Store #${rawId ?? idx + 1}`)
            : (st.subOutletName || st.name || st.storeName || st.subLocationName || `Store #${rawId ?? idx + 1}`);
          const code = st.code || st.subOutletCode || st.subLocationCode || st.storeCode || '';

          const resolvedId =
            rawId !== undefined && rawId !== null && rawId !== '' && !Number.isNaN(Number(rawId))
              ? Number(rawId)
              : `${String(code || name)}-${idx}`;

          const idKey = String(resolvedId);
          if (seenIds.has(idKey)) return;
          seenIds.add(idKey);

          list.push({
            id: resolvedId,
            name,
            code,
          });
        });

        if (isMounted) {
          setUseSubLocationStores(hasSubOutlet);
          setStoreOptions(list);
          const scopeKey = `${planOrgId || 0}-${hasSubOutlet ? planSubOutletId : 0}`;
          const scopeChanged = lastStoreScopeKeyRef.current !== scopeKey;
          lastStoreScopeKeyRef.current = scopeKey;

          if (list.length === 0 || scopeChanged) {
            setSelectedStores([]);
          } else {
            setSelectedStores((prev) => {
              const listMap = new Map(list.map((s) => [String(s.id), s]));
              return prev.map((p) => listMap.get(String(p.id))).filter(Boolean);
            });
          }
        }
      } catch (err) {
        console.error('Failed to load stores by org:', err);
      } finally {
        if (isMounted) setLoadingStores(false);
      }
    };

    fetchStores();
    return () => {
      isMounted = false;
    };
  }, [selectedPlanId, planOrgId, planSubOutletId, syncKitchenPlanDetection]);

  // Day multi-select handlers
  const handleToggleDay = (dayId) => {
    const idNum = Number(dayId);
    setSelectedDayIds((prev) =>
      prev.includes(idNum) ? prev.filter((d) => d !== idNum) : [...prev, idNum]
    );
  };

  const handleToggleAllDays = () => {
    if (selectedDayIds.length === availableDays.length) {
      setSelectedDayIds([]);
    } else {
      setSelectedDayIds(availableDays.map((d) => Number(d.id)).filter((id) => id > 0));
    }
  };

  // Shift multi-select handlers
  const handleToggleShift = (mealTypeId) => {
    const idNum = Number(mealTypeId);
    setSelectedMealTypeIds((prev) =>
      prev.includes(idNum) ? prev.filter((id) => id !== idNum) : [...prev, idNum]
    );
  };

  const handleToggleAllShifts = () => {
    if (selectedMealTypeIds.length === availableShifts.length) {
      setSelectedMealTypeIds([]);
    } else {
      setSelectedMealTypeIds(availableShifts.map((s) => Number(s.mealTypeId)).filter((id) => id > 0));
    }
  };

  // Plan selection handlers (single-select)
  const handleSelectPlan = (planId) => {
    lastInitializedPlanRef.current = null;
    lastStoreScopeKeyRef.current = '';
    setSelectedPlanId(planId);
    setSelectedDayIds([]);
    setSelectedMealTypeIds([]);
    setSelectedStores([]);
    setGeneratedRows([]);
    setIndentSummary(null);
    setResponseStores([]);
    setHasGenerated(false);
    setSelectedRowKeys(new Set());
    setPlanDropdownOpen(false);
  };

  const handleClearPlan = (e) => {
    e?.stopPropagation();
    lastInitializedPlanRef.current = null;
    lastStoreScopeKeyRef.current = '';
    setSelectedPlanId(null);
    setSelectedDayIds([]);
    setSelectedMealTypeIds([]);
    setStoreOptions([]);
    setSelectedStores([]);
    setGeneratedRows([]);
    setIndentSummary(null);
    setResponseStores([]);
    setHasGenerated(false);
    setSelectedRowKeys(new Set());
  };

  // Store toggling handler
  const handleToggleStore = (store) => {
    const storeKey = String(store.id);
    setSelectedStores((prev) => {
      const exists = prev.some((s) => String(s.id) === storeKey);
      if (exists) {
        return prev.filter((s) => String(s.id) !== storeKey);
      }
      return [...prev, store];
    });
  };

  const handleToggleAllStores = () => {
    if (selectedStores.length === storeOptions.length) {
      setSelectedStores([]);
    } else {
      setSelectedStores(storeOptions);
    }
  };

  const handleRemoveStore = (storeId, e) => {
    e?.stopPropagation();
    const storeKey = String(storeId);
    setSelectedStores((prev) => prev.filter((s) => String(s.id) !== storeKey));
  };

  // Generate Store Indent via API and populate below table
  const handleGenerateIndent = async () => {
    if (!selectedPlanId) {
      notify.warning('Please select a Menu Plan first.');
      return;
    }
    if (selectedDayIds.length === 0) {
      notify.warning('Please select at least one Menu Plan Day.');
      return;
    }
    if (selectedMealTypeIds.length === 0) {
      notify.warning('Please select at least one Shift.');
      return;
    }
    const selectedStoreIds = selectedStores.map((s) => Number(s.id)).filter((id) => id > 0);
    if (selectedStoreIds.length === 0) {
      notify.warning('Please select at least one Store.');
      return;
    }

    const targetDays = availableDays.filter((d) => selectedDayIds.includes(Number(d.id)));
    const menuPlanDayIds = targetDays.map((d) => Number(d.id)).filter((id) => id > 0);

    const matchedShiftIds = [];
    const matchedMealTypeIds = [];
    const seenShiftIds = new Set();
    const seenMealTypeIds = new Set();

    targetDays.forEach((day) => {
      getEligibleShiftsForDay(day).forEach((s) => {
        const mtId = Number(s.mealTypeId || s.id);
        if (!selectedMealTypeIds.includes(mtId)) return;
        if (mtId > 0 && !seenMealTypeIds.has(mtId)) {
          seenMealTypeIds.add(mtId);
          matchedMealTypeIds.push(mtId);
        }
        const sId = Number(s.id);
        if (sId > 0 && !seenShiftIds.has(sId)) {
          seenShiftIds.add(sId);
          matchedShiftIds.push(sId);
        }
      });
    });

    // If OrgId level only (or Kitchen-level plan) -> pass Store Selection IDs in storeSubOutletIds
    // If non-kitchen SubOutletId is present -> pass Store Selection IDs in storeSubLocationIds
    const hasSubOutlet = useSubLocationStores;

    const payload = {
      includePipelineStock: false,
      includePriorCommitments: true,
      includeRecipeBreakdown: false,
      mealTypeIds: matchedMealTypeIds.length > 0 ? matchedMealTypeIds : selectedMealTypeIds,
      menuPlanDayIds,
      menuPlanIds: [Number(selectedPlanId)],
      onlyShortfallItems: false,
      organizationId: Number(planOrgId) || 0,
      shiftIds: matchedShiftIds,
      storeSubLocationIds: hasSubOutlet ? selectedStoreIds : [],
      storeSubOutletIds: hasSubOutlet ? [] : selectedStoreIds,
    };

    setGeneratingIndent(true);
    try {
      const res = await GenerateStoreIndent(payload);
      const resData = res?.data?.data ?? res?.data ?? {};
      const rawList = extractIndentItemsList(resData);
      const apiSummary =
        resData?.summary && typeof resData.summary === 'object' ? resData.summary : null;
      const apiSelectedStores = Array.isArray(resData?.selectedStores)
        ? resData.selectedStores
        : [];

      const mappedRows = rawList.map((item, idx) => {
        const rmId = Number(item.rawMaterialId ?? item.materialId ?? item.id ?? idx + 1);
        const storeStocks = Array.isArray(item.storeStocks) ? item.storeStocks : [];
        const primaryStoreStock = storeStocks[0] || null;
        const storeId =
          primaryStoreStock?.storeId ??
          primaryStoreStock?.subLocationId ??
          primaryStoreStock?.subOutletId ??
          item.storeSubLocationId ??
          item.storeSubOutletId ??
          item.storeId ??
          item.subLocationId ??
          item.subOutletId ??
          null;
        const matchedStore = storeId
          ? selectedStores.find((s) => String(s.id) === String(storeId))
          : null;

        const requiredQty = Number(
          item.totalRequiredQty ??
          item.requiredQty ??
          item.grossRequiredQty ??
          item.plannedQty ??
          0
        );
        const liveStockQty = Number(item.liveStockQty ?? 0);
        const priorCommittedQty = Number(item.priorCommittedQty ?? 0);
        const totalAvailableQty = Number(item.totalAvailableQty ?? 0);
        const effectiveAvailableQty = Number(
          item.effectiveAvailableQty ??
          item.totalAvailableQty ??
          item.availableStock ??
          item.currentStock ??
          item.liveStockQty ??
          0
        );
        const totalSuggestedIssueQty = Number(item.totalSuggestedIssueQty ?? 0);
        const rawShortfallQty = Number(
          item.rawShortfallQty ?? Math.max(0, Number((requiredQty - effectiveAvailableQty).toFixed(3)))
        );
        const openPrQty = Number(item.openPrQty ?? 0);
        const openPoQty = Number(item.openPoQty ?? 0);
        const pipelineInboundQty = Number(
          item.pipelineInboundQty ?? item.pipelineStock ?? item.inPipelineQty ?? item.pipelineQty ?? 0
        );
        const netShortfallQty = Number(
          item.netShortfallQty ??
            Math.max(
              0,
              Number((requiredQty - liveStockQty + priorCommittedQty - pipelineInboundQty).toFixed(3))
            )
        );
        const shortageQty = rawShortfallQty;
        const estimatedUnitRate = Number(item.estimatedUnitRate ?? 0);
        const estimatedRequiredCost = Number(item.estimatedRequiredCost ?? 0);
        const estimatedShortfallCost = Number(item.estimatedShortfallCost ?? 0);

        const uomSymbol =
          item.uomSymbol ??
          item.unitSymbol ??
          item.uomName ??
          item.unitName ??
          item.uom ??
          '';
        const uomName =
          item.uomName ??
          item.unitName ??
          item.uomSymbol ??
          item.unitSymbol ??
          item.uom ??
          '';

        const breakdown = Array.isArray(item.recipeBreakdown)
          ? item.recipeBreakdown
          : Array.isArray(item.breakdown)
            ? item.breakdown
            : Array.isArray(item.recipes)
              ? item.recipes
              : [];

        return {
          rowKey: `${rmId}-${storeId ?? idx}-${idx}`,
          id: rmId,
          rawMaterialId: rmId,
          rawMaterialName:
            item.rawMaterialName ?? item.materialName ?? item.itemName ?? item.name ?? 'Raw Material',
          rawMaterialCode: item.rawMaterialCode ?? item.materialCode ?? item.code ?? '',
          categoryId: item.categoryId ?? null,
          category:
            item.categoryName ?? item.rawMaterialCategoryName ?? item.category ?? 'General',
          requiredQty,
          totalAvailableQty,
          liveStockQty,
          priorCommittedQty,
          effectiveAvailableQty,
          availableStock: effectiveAvailableQty,
          totalSuggestedIssueQty,
          rawShortfallQty,
          openPrQty,
          openPoQty,
          pipelineStock: pipelineInboundQty,
          pipelineInboundQty,
          openProcurementReferences: Array.isArray(item.openProcurementReferences)
            ? item.openProcurementReferences
            : [],
          netShortfallQty,
          shortageQty,
          initialShortageQty: shortageQty,
          isShortfall: shortageQty > 0,
          estimatedUnitRate,
          estimatedRequiredCost,
          estimatedShortfallCost,
          storeStocks,
          uom: uomSymbol || uomName || 'KG',
          uomId: Number(item.uomId ?? item.unitId ?? item.purchaseUomId ?? item.baseUomId ?? 0),
          uomName: uomName || uomSymbol || 'KG',
          storeId: storeId ? Number(storeId) : null,
          store:
            item.storeName ??
            primaryStoreStock?.storeName ??
            apiSelectedStores[0]?.storeName ??
            item.subLocationName ??
            item.subOutletName ??
            matchedStore?.name ??
            selectedStores[idx % selectedStores.length]?.name ??
            selectedStores[0]?.name ??
            'Central Store',
          brandId: readBrandId(item),
          brandName: readBrandName(item),
          availableBrandStocks: Array.isArray(item.availableBrandStocks)
            ? item.availableBrandStocks
            : [],
          breakdown,
        };
      });

      setGeneratedRows(mappedRows);
      // rowKeys are index-based, so brand picks from a previous generation must not carry over.
      setPrBrandMap({});
      setIndentSummary(apiSummary);
      setResponseStores(apiSelectedStores);
      setHasGenerated(true);
      setSelectedRowKeys(
        new Set(
          mappedRows
            .filter((r) => !isRowStockSufficient(r) && Number(r.shortageQty) > 0)
            .map((r) => r.rowKey)
        )
      );

      notify.success(
        mappedRows.length > 0
          ? `Store indent generated with ${mappedRows.length} item(s).`
          : 'No shortfall items found for the selected parameters.'
      );
    } catch (err) {
      console.error('Failed to generate store indent:', err);
      notify.error(
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to generate store indent.'
      );
    } finally {
      setGeneratingIndent(false);
    }
  };

  const selectableRows = useMemo(
    () => generatedRows.filter((r) => !isRowStockSufficient(r)),
    [generatedRows]
  );

  // Row selection & editing handlers
  const handleToggleRow = (rowKey) => {
    const targetRow = generatedRows.find((r) => r.rowKey === rowKey);
    if (targetRow && isRowStockSufficient(targetRow)) return;

    setSelectedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) {
        next.delete(rowKey);
      } else {
        next.add(rowKey);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (selectableRows.length === 0) return;
    const allSelectableChecked = selectableRows.every((r) => selectedRowKeys.has(r.rowKey));
    if (allSelectableChecked) {
      setSelectedRowKeys(new Set());
    } else {
      setSelectedRowKeys(new Set(selectableRows.map((r) => r.rowKey)));
    }
  };

  const handleShortageQtyChange = (rowKey, value) => {
    setGeneratedRows((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey || isRowStockSufficient(row)) return row;
        if (value === '') {
          return { ...row, shortageQty: '' };
        }
        const parsed = Number(value);
        return {
          ...row,
          shortageQty: Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
        };
      })
    );
  };

  const handleRowStoreChange = (rowKey, storeName) => {
    setGeneratedRows((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey && !isRowStockSufficient(row)
          ? { ...row, store: storeName }
          : row
      )
    );
  };

  const getRowShortfallCost = (row) => {
    const qty = Number(row.shortageQty) || 0;
    if (Number(row.estimatedUnitRate) > 0) {
      return qty * Number(row.estimatedUnitRate);
    }
    if (qty === Number(row.initialShortageQty)) {
      return Number(row.estimatedShortfallCost) || 0;
    }
    return 0;
  };

  const selectedItems = useMemo(
    () =>
      generatedRows.filter(
        (r) => selectedRowKeys.has(r.rowKey) && !isRowStockSufficient(r)
      ),
    [generatedRows, selectedRowKeys]
  );

  const prEligibleItems = useMemo(
    () => selectedItems.filter((item) => Number(item.shortageQty) > 0),
    [selectedItems]
  );

  // Export to CSV
  const handleExportCSV = () => {
    if (generatedRows.length === 0) {
      notify.warning('No raw materials to export.');
      return;
    }

    const headers = [
      'S.No',
      'Raw Material',
      'Category',
      'Required',
      'Live Stock',
      'Prior Committed',
      'Pipeline',
      'Shortage Qty',
      'Unit',
      'Est. Rate',
      'Est. Shortfall Cost',
      'Store',
    ];
    const rows = generatedRows.map((r, idx) => [
      idx + 1,
      `"${r.rawMaterialName}"`,
      `"${r.category}"`,
      r.requiredQty,
      r.liveStockQty ?? 0,
      r.priorCommittedQty ?? 0,
      r.pipelineInboundQty || 0,
      Number(r.shortageQty) || 0,
      r.uom,
      r.estimatedUnitRate || 0,
      getRowShortfallCost(r).toFixed(2),
      `"${r.store}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `Store_Indent_Requirements_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    notify.success('Raw material requirements exported successfully.');
  };

  // Open Purchase Requisition Modal
  const handleOpenPrModal = () => {
    if (selectedItems.length === 0) {
      notify.warning('Please select at least one item to generate a Purchase Requisition.');
      return;
    }
    if (prEligibleItems.length === 0) {
      notify.warning('Selected items must have Shortage Qty greater than 0.');
      return;
    }
    setPrRequiredDate((prev) => prev || getTodayInputDate());
    setPrRemarks(
      `Generated from Store Indent${selectedPlan?.planCode ? ` (${selectedPlan.planCode})` : ''}`
    );
    setIsPrModalOpen(true);
  };

  // Directly call Purchase Requisition API
  const handleConfirmGeneratePR = async (targetStatus = PR_STATUS.PENDING) => {
    const today = getTodayInputDate();
    if (!prRequiredDate) {
      notify.warning('Please select Required Date for the Purchase Requisition.');
      return;
    }
    if (prRequiredDate < today) {
      notify.warning('Required Date cannot be earlier than today.');
      return;
    }

    const validItems = prEligibleItems;
    if (validItems.length === 0) {
      notify.warning('Please ensure selected items have Shortage Qty greater than 0.');
      return;
    }

    const isApproval = targetStatus === PR_STATUS.SENT_FOR_APPROVAL;
    setPrSubmitMode(isApproval ? 'APPROVAL' : 'DRAFT');
    setGeneratingPr(true);
    try {
      const primarySelectedStore = selectedStores[0] || null;
      const matchedRespStore = primarySelectedStore
        ? responseStores.find(
          (rs) =>
            String(rs.subOutletId ?? rs.storeId ?? '') === String(primarySelectedStore.id)
        ) || responseStores[0]
        : responseStores[0] || null;

      const selectedStoreSubOutletId =
        matchedRespStore?.subOutletId && Number(matchedRespStore.subOutletId) > 0
          ? Number(matchedRespStore.subOutletId)
          : primarySelectedStore?.id &&
            !Number.isNaN(Number(primarySelectedStore.id)) &&
            Number(primarySelectedStore.id) > 0
            ? Number(primarySelectedStore.id)
            : matchedRespStore?.storeId && Number(matchedRespStore.storeId) > 0
              ? Number(matchedRespStore.storeId)
              : null;

      const resolvedSubOutletId = planSubOutletId
        ? Number(planSubOutletId)
        : selectedStoreSubOutletId;

      // Resolve missing uomId from Raw Material master if Store Indent API didn't include uomId
      let itemsWithUom = validItems;
      const needsUomLookup = validItems.some((item) => !item.uomId || Number(item.uomId) <= 0);
      if (needsUomLookup) {
        try {
          const rmRes = await getAllRawMaterialItems(
            null,
            0,
            true,
            '',
            '',
            '',
            planOrgId || '',
            resolvedSubOutletId || ''
          );
          const rmList =
            rmRes?.data?.data?.['Raw Material Details'] ||
            rmRes?.data?.['Raw Material Details'] ||
            [];
          if (Array.isArray(rmList) && rmList.length > 0) {
            const rmMap = new Map(rmList.map((rm) => [Number(rm.id), rm]));
            itemsWithUom = validItems.map((item) => {
              if (item.uomId && Number(item.uomId) > 0) return item;
              const matched = rmMap.get(Number(item.rawMaterialId));
              if (!matched) return item;
              const resolvedUomId =
                matched.currentStock?.unitId ?? matched.unitId ?? matched.unit?.id ?? 0;
              const resolvedUomName =
                matched.currentStock?.unitName ||
                matched.currentStock?.unitSymbol ||
                matched.unit?.nameEnglish ||
                matched.unit?.symbolEnglish ||
                matched.unitName ||
                item.uomName ||
                item.uom;
              return {
                ...item,
                uomId: Number(resolvedUomId) || 0,
                uomName: resolvedUomName,
              };
            });
          }
        } catch (lookupErr) {
          console.error('Failed to look up raw material UOMs:', lookupErr);
        }
      }

      const missingUomItem = itemsWithUom.find((item) => !item.uomId || Number(item.uomId) <= 0);
      if (missingUomItem) {
        notify.error(
          `Unit (UOM ID) is missing for "${missingUomItem.rawMaterialName}". Cannot generate Purchase Requisition.`
        );
        return;
      }

      const outletObj = units.find((u) => Number(u.id) === Number(planOrgId));
      const subOutletsList = planOrgId && getSubOutlets ? getSubOutlets(planOrgId) : [];
      const subOutletObj = resolvedSubOutletId
        ? (subOutletsList || []).find((s) => Number(s.id) === Number(resolvedSubOutletId))
        : null;
      const resolvedSubOutletName = resolvedSubOutletId
        ? subOutletObj?.name ||
        subOutletObj?.subOutletName ||
        (planSubOutletId ? selectedPlan?.subOutletName : null) ||
        matchedRespStore?.storeName ||
        primarySelectedStore?.name ||
        null
        : null;

      const prPayload = {
        actionBy: getUsernameFromToken(),
        userId: getUserIdFromToken(),
        outletId: Number(planOrgId),
        outletName: outletObj?.name || selectedPlan?.organizationName || '',
        outletShortCode: outletObj?.code || '',
        subOutletId: resolvedSubOutletId,
        subOutletName: resolvedSubOutletName,
        prDate: today,
        prRequiredDate,
        remarks: formatRemarks(
          prRemarks ||
          `Generated from Store Indent${selectedPlan?.planCode ? ` (${selectedPlan.planCode})` : ''}`
        ),
        status: targetStatus,
        details: itemsWithUom.map((item) => ({
          id: 0,
          quantity: Number(item.shortageQty),
          rawMaterialId: Number(item.rawMaterialId),
          rawMaterialName: item.rawMaterialName,
          brandId: toBrandIdPayload(
            item.rowKey in prBrandMap ? prBrandMap[item.rowKey].brandId : item.brandId
          ),
          uomId: Number(item.uomId),
          uomName: item.uomName || item.uom,
        })),
      };

      const prRes = await createPurchaseRequisition(prPayload);
      const createdPr = prRes?.data?.data ?? prRes?.data;
      const prCode = createdPr?.prCode;

      if (isApproval) {
        notify.success(
          prCode
            ? `Purchase Requisition ${prCode} sent for approval!`
            : 'Purchase Requisition sent for approval!'
        );
      } else {
        notify.success(
          prCode
            ? `Purchase Requisition ${prCode} saved as draft!`
            : 'Purchase Requisition saved as draft!'
        );
      }
      setIsPrModalOpen(false);
    } catch (err) {
      console.error('Failed to generate Purchase Requisition:', err);
      notify.error(
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to generate Purchase Requisition.'
      );
    } finally {
      setGeneratingPr(false);
      setPrSubmitMode(null);
    }
  };

  return (
    <Container>
      <div className="flex flex-col gap-4 pt-2 pb-12">
        {/* ========================================================= */}
        {/* TOP HEADER */}
        {/* ========================================================= */}
        <PageHeader
          title="Store Indent"
          badge={
            hidePlanSelector && selectedPlan ? (
              <div className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EFF4FF] text-[#084E92] border border-blue-100">
                  {selectedPlan.planCode || `#${selectedPlan.id}`}
                </span>
                {selectedPlan.status && (() => {
                  const statusMeta = getPlanStatusMeta(selectedPlan.status);
                  return (
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${statusMeta.className}`}>
                      {statusMeta.label}
                    </span>
                  );
                })()}
              </div>
            ) : undefined
          }
          description=""
          actions={
            <div className="flex items-center gap-3 flex-wrap">
              <HeaderActionButton
                onClick={handleGenerateIndent}
                disabled={
                  generatingIndent ||
                  loadingDetails ||
                  !selectedPlanId ||
                  selectedStores.length === 0
                }
                title={
                  selectedPlanId && selectedStores.length === 0
                    ? 'Please select at least one store before generating store indent'
                    : undefined
                }
                icon={
                  generatingIndent ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    Sparkles
                  )
                }
                label={generatingIndent ? 'Generating...' : 'Generate'}
              />
              {hidePlanSelector && (
                <HeaderActionButton
                  variant="ghost"
                  to="/production/store-indent"
                  icon={ArrowLeft}
                  label="Back to List"
                />
              )}
            </div>
          }
        />

        {/* ========================================================= */}
        {/* SECTION 1: MENU PLAN & STORE SELECTION CARD */}
        {/* ========================================================= */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs space-y-4">
          {hidePlanSelector && selectedPlan && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 pb-3 text-xs text-slate-600">
              <span>
                <span className="font-semibold text-slate-500">Menu Plan:</span>{' '}
                <span className="font-bold text-[#084E92]">{selectedPlan.planCode || `#${selectedPlan.id}`}</span>
              </span>
              {selectedPlan.organizationName && (
                <span>
                  <span className="font-semibold text-slate-500">Unit:</span>{' '}
                  <span className="font-semibold text-slate-800">{selectedPlan.organizationName}</span>
                </span>
              )}
              {(selectedPlan.fromDate || selectedPlan.toDate) && (
                <span>
                  <span className="font-semibold text-slate-500">Dates:</span>{' '}
                  <span className="font-medium text-slate-700">
                    {formatDateDisplay(selectedPlan.fromDate)} - {formatDateDisplay(selectedPlan.toDate)}
                  </span>
                </span>
              )}
            </div>
          )}

          {/* Filter Grid: 3 Columns when opened for a Menu Plan, 4 Columns otherwise */}
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${hidePlanSelector ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-3.5`}
          >
            {/* 1. Menu Plan Single-Select (hidden when opened from Menu Plan listing Actions) */}
            {!hidePlanSelector && (
              <div className="relative" ref={planDropdownRef}>
              <label className="text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1 h-4">
                Select Menu Plan
              </label>

              <div
                onClick={() => setPlanDropdownOpen((prev) => !prev)}
                className="min-h-10 border border-slate-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1.5 cursor-pointer bg-white hover:border-slate-300 transition shadow-2xs"
              >
                {!selectedPlan ? (
                  <span className="text-xs text-slate-400">
                    {loadingPlans ? 'Loading plans...' : 'Select Menu Plan...'}
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2 py-0.5 rounded-md border border-blue-100 shrink-0">
                      <span>{selectedPlan.planCode}</span>
                      <X
                        size={12}
                        className="cursor-pointer hover:text-red-500 shrink-0"
                        onClick={handleClearPlan}
                      />
                    </span>
                    {selectedPlan.status && (() => {
                      const statusMeta = getPlanStatusMeta(selectedPlan.status);
                      return (
                        <span
                          title={statusMeta.label}
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded truncate ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                      );
                    })()}
                  </div>
                )}
                <div className="ml-auto text-slate-400 pl-1 shrink-0">
                  <ChevronDown size={14} />
                </div>
              </div>

              {/* Menu Plan Dropdown List */}
              {planDropdownOpen && (
                <div className="absolute z-30 mt-1 w-full sm:w-80 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden animate-in fade-in-50 duration-150">
                  <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
                    <Search size={14} className="text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search menu plan..."
                      value={planSearch}
                      onChange={(e) => setPlanSearch(e.target.value)}
                      className="w-full text-xs bg-transparent focus:outline-none text-slate-700"
                    />
                  </div>

                  <div className="max-h-56 overflow-y-auto p-1 divide-y divide-slate-50">
                    {allMenuPlans.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-400">
                        {loadingPlans ? 'Fetching plans...' : 'No menu plans found.'}
                      </div>
                    ) : (
                      allMenuPlans
                        .filter(
                          (p) =>
                            !planSearch ||
                            (p.planCode || '').toLowerCase().includes(planSearch.toLowerCase()) ||
                            (p.organizationName || '')
                              .toLowerCase()
                              .includes(planSearch.toLowerCase())
                        )
                        .map((plan) => {
                          const isSelected = selectedPlanId === plan.id;
                          return (
                            <div
                              key={plan.id}
                              onClick={() => handleSelectPlan(plan.id)}
                              className={`flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition ${isSelected
                                ? 'bg-blue-50 text-[#084E92] font-semibold'
                                : 'hover:bg-slate-50 text-slate-700'
                                }`}
                            >
                              <div className="min-w-0 pr-2">
                                <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                  <span>{plan.planCode}</span>
                                  {plan.status && (() => {
                                    const statusMeta = getPlanStatusMeta(plan.status);
                                    return (
                                      <span
                                        className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${statusMeta.className}`}
                                      >
                                        {statusMeta.label}
                                      </span>
                                    );
                                  })()}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5">
                                  {plan.organizationName || 'Unit'} •{' '}
                                  {formatDateDisplay(plan.fromDate)} -{' '}
                                  {formatDateDisplay(plan.toDate)}
                                </div>
                              </div>
                              <div
                                className={`w-4 h-4 rounded-full flex items-center justify-center border ${isSelected
                                  ? 'bg-[#084E92] border-[#084E92] text-white'
                                  : 'border-slate-300'
                                  }`}
                              >
                                {isSelected && <Check size={11} className="stroke-[3]" />}
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>
            )}

            {/* 2. Menu Plan Days Multi-Select */}
            <div className="relative" ref={dayDropdownRef}>
              <label className="text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1 h-4">
                <Calendar size={12} className="text-[#084E92]" />
                <span>Menu Plan Days (Multi-Select)</span>
              </label>

              <div
                onClick={() => {
                  if (!selectedPlanId || loadingDetails) return;
                  setDayDropdownOpen((prev) => !prev);
                }}
                className={`min-h-10 border border-slate-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1.5 transition shadow-2xs ${!selectedPlanId || loadingDetails
                  ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                  : 'bg-white hover:border-slate-300 cursor-pointer'
                  }`}
              >
                <div className="flex items-center gap-1 min-w-0">
                  {!selectedPlanId ? (
                    <span className="text-xs text-slate-400 truncate">Select menu plan first</span>
                  ) : loadingDetails ? (
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Loader2 size={12} className="animate-spin text-[#084E92]" />
                      Loading days...
                    </span>
                  ) : selectedDayIds.length === 0 ? (
                    <span className="text-xs text-slate-400">Select days...</span>
                  ) : selectedDayIds.length === availableDays.length && availableDays.length > 0 ? (
                    <span className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2 py-0.5 rounded-md border border-blue-100 truncate">
                      All Days ({availableDays.length})
                    </span>
                  ) : (
                    <>
                      {availableDays
                        .filter((d) => selectedDayIds.includes(Number(d.id)))
                        .slice(0, 1)
                        .map((day) => (
                          <span
                            key={day.id}
                            className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-[11px] font-semibold px-2 py-0.5 rounded-md border border-blue-100 truncate"
                          >
                            <span>{formatDateDisplay(day.planDate)}</span>
                            <X
                              size={11}
                              className="cursor-pointer hover:text-red-500 shrink-0"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleDay(day.id);
                              }}
                            />
                          </span>
                        ))}
                      {selectedDayIds.length > 1 && (
                        <span className="text-[11px] font-semibold text-[#084E92] bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                          +{selectedDayIds.length - 1} more
                        </span>
                      )}
                    </>
                  )}
                </div>
                <div className="ml-auto text-slate-400 pl-1 shrink-0">
                  <ChevronDown size={14} />
                </div>
              </div>

              {dayDropdownOpen && selectedPlanId && (
                <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden animate-in fade-in-50 duration-150">
                  <div className="p-2 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                    <span className="text-[11px] font-bold text-slate-600">
                      {selectedDayIds.length} of {availableDays.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleAllDays}
                      className="text-[11px] font-bold text-[#084E92] hover:underline cursor-pointer"
                    >
                      {selectedDayIds.length === availableDays.length ? 'Clear All' : 'Select All'}
                    </button>
                  </div>

                  <div className="max-h-52 overflow-y-auto p-1 divide-y divide-slate-50">
                    {availableDays.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-400">
                        No days configured for this plan.
                      </div>
                    ) : (
                      availableDays.map((day, dIdx) => {
                        const isSelected = selectedDayIds.includes(Number(day.id));
                        return (
                          <div
                            key={day.uniqueKey || dIdx}
                            onClick={() => handleToggleDay(day.id)}
                            className={`flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition ${isSelected
                              ? 'bg-blue-50 text-[#084E92] font-semibold'
                              : 'hover:bg-slate-50 text-slate-700'
                              }`}
                          >
                            <span>
                              {formatDateDisplay(day.planDate)}{' '}
                              {day.dayOfWeek ? `(${day.dayOfWeek})` : ''}
                            </span>
                            <div
                              className={`w-4 h-4 rounded flex items-center justify-center border ${isSelected
                                ? 'bg-[#084E92] border-[#084E92] text-white'
                                : 'border-slate-300'
                                }`}
                            >
                              {isSelected && <Check size={11} className="stroke-[3]" />}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Shifts Multi-Select */}
            <div className="relative" ref={shiftDropdownRef}>
              <label className="text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1 h-4">
                <Utensils size={12} className="text-[#084E92]" />
                <span>Shifts (Multi-Select)</span>
              </label>

              <div
                onClick={() => {
                  if (!selectedPlanId || loadingDetails) return;
                  setShiftDropdownOpen((prev) => !prev);
                }}
                className={`min-h-10 border border-slate-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1.5 transition shadow-2xs ${!selectedPlanId || loadingDetails
                  ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                  : 'bg-white hover:border-slate-300 cursor-pointer'
                  }`}
              >
                <div className="flex items-center gap-1 min-w-0">
                  {!selectedPlanId ? (
                    <span className="text-xs text-slate-400 truncate">Select menu plan first</span>
                  ) : loadingDetails ? (
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Loader2 size={12} className="animate-spin text-[#084E92]" />
                      Loading shifts...
                    </span>
                  ) : selectedMealTypeIds.length === 0 ? (
                    <span className="text-xs text-slate-400">Select shifts...</span>
                  ) : selectedMealTypeIds.length === availableShifts.length &&
                    availableShifts.length > 0 ? (
                    <span className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2 py-0.5 rounded-md border border-blue-100 truncate">
                      All Shifts ({availableShifts.length})
                    </span>
                  ) : (
                    <>
                      {availableShifts
                        .filter((s) => selectedMealTypeIds.includes(Number(s.mealTypeId)))
                        .slice(0, 1)
                        .map((shift) => (
                          <span
                            key={shift.mealTypeId}
                            className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-[11px] font-semibold px-2 py-0.5 rounded-md border border-blue-100 truncate"
                          >
                            <span className="truncate">{shift.mealTypeName}</span>
                            <X
                              size={11}
                              className="cursor-pointer hover:text-red-500 shrink-0"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleShift(shift.mealTypeId);
                              }}
                            />
                          </span>
                        ))}
                      {selectedMealTypeIds.length > 1 && (
                        <span className="text-[11px] font-semibold text-[#084E92] bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                          +{selectedMealTypeIds.length - 1} more
                        </span>
                      )}
                    </>
                  )}
                </div>
                <div className="ml-auto text-slate-400 pl-1 shrink-0">
                  <ChevronDown size={14} />
                </div>
              </div>

              {shiftDropdownOpen && selectedPlanId && (
                <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden animate-in fade-in-50 duration-150">
                  <div className="p-2 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                    <span className="text-[11px] font-bold text-slate-600">
                      {selectedMealTypeIds.length} of {availableShifts.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleAllShifts}
                      className="text-[11px] font-bold text-[#084E92] hover:underline cursor-pointer"
                    >
                      {selectedMealTypeIds.length === availableShifts.length
                        ? 'Clear All'
                        : 'Select All'}
                    </button>
                  </div>

                  <div className="max-h-52 overflow-y-auto p-1 divide-y divide-slate-50">
                    {availableShifts.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-400">
                        No shifts found for selected days.
                      </div>
                    ) : (
                      availableShifts.map((shift) => {
                        const isSelected = selectedMealTypeIds.includes(Number(shift.mealTypeId));
                        return (
                          <div
                            key={shift.mealTypeId}
                            onClick={() => handleToggleShift(shift.mealTypeId)}
                            className={`flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition ${isSelected
                              ? 'bg-blue-50 text-[#084E92] font-semibold'
                              : 'hover:bg-slate-50 text-slate-700'
                              }`}
                          >
                            <span>{shift.mealTypeName}</span>
                            <div
                              className={`w-4 h-4 rounded flex items-center justify-center border ${isSelected
                                ? 'bg-[#084E92] border-[#084E92] text-white'
                                : 'border-slate-300'
                                }`}
                            >
                              {isSelected && <Check size={11} className="stroke-[3]" />}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 4. Store Selection Multi-Select Dropdown */}
            <div className="relative" ref={storeDropdownRef}>
              <label className="text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1.5 h-4">
                <Store size={12} className="text-[#084E92] shrink-0" />
                <span className="truncate">Store Selection</span>
                {selectedPlanId && (
                  <span className="text-[10px] font-semibold px-1.5 py-0 rounded-full bg-slate-100 text-slate-600 leading-tight shrink-0">
                    {useSubLocationStores ? 'Sub-Location' : 'Sub-Outlet'}
                  </span>
                )}
              </label>

              <div
                onClick={() => {
                  if (!selectedPlanId || loadingStores) return;
                  setStoreDropdownOpen((prev) => !prev);
                }}
                className={`min-h-10 border border-slate-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1.5 transition shadow-2xs ${!selectedPlanId || loadingStores
                  ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                  : 'bg-white hover:border-slate-300 cursor-pointer'
                  }`}
              >
                <div className="flex items-center gap-1 min-w-0">
                  {!selectedPlanId ? (
                    <span className="text-xs text-slate-400 truncate">Select menu plan first</span>
                  ) : loadingStores ? (
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Loader2 size={12} className="animate-spin text-[#084E92]" />
                      Loading stores...
                    </span>
                  ) : selectedStores.length === 0 ? (
                    <span className="text-xs text-slate-400">Select stores...</span>
                  ) : selectedStores.length === storeOptions.length && storeOptions.length > 0 ? (
                    <span className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-xs font-semibold px-2 py-0.5 rounded-md border border-blue-100 truncate">
                      All Stores ({storeOptions.length})
                    </span>
                  ) : (
                    <>
                      {selectedStores.slice(0, 1).map((store) => (
                        <span
                          key={store.id}
                          className="inline-flex items-center gap-1 bg-[#EFF4FF] text-[#084E92] text-[11px] font-semibold px-2 py-0.5 rounded-md border border-blue-100 max-w-[140px]"
                        >
                          <span className="truncate">{store.name}</span>
                          <X
                            size={11}
                            className="cursor-pointer hover:text-red-500 shrink-0"
                            onClick={(e) => handleRemoveStore(store.id, e)}
                          />
                        </span>
                      ))}
                      {selectedStores.length > 1 && (
                        <span className="text-[11px] font-semibold text-[#084E92] bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                          +{selectedStores.length - 1} more
                        </span>
                      )}
                    </>
                  )}
                </div>
                <div className="ml-auto text-slate-400 pl-1 shrink-0">
                  <ChevronDown size={14} />
                </div>
              </div>

              {/* Store Dropdown List */}
              {storeDropdownOpen && selectedPlanId && (
                <div className="absolute right-0 z-30 mt-1 w-full sm:min-w-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden animate-in fade-in-50 duration-150">
                  <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
                    <Search size={14} className="text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Search store..."
                      value={storeSearch}
                      onChange={(e) => setStoreSearch(e.target.value)}
                      className="w-full text-xs bg-transparent focus:outline-none text-slate-700"
                    />
                    {storeOptions.length > 0 && (
                      <button
                        type="button"
                        onClick={handleToggleAllStores}
                        className="text-[11px] font-bold text-[#084E92] hover:underline shrink-0 cursor-pointer"
                      >
                        {selectedStores.length === storeOptions.length ? 'Clear All' : 'Select All'}
                      </button>
                    )}
                  </div>

                  <div className="max-h-52 overflow-y-auto p-1 divide-y divide-slate-50">
                    {storeOptions.length === 0 ? (
                      <div className="py-4 text-center text-xs text-slate-400">
                        {loadingStores
                          ? 'Fetching stores...'
                          : 'No stores found for selected category.'}
                      </div>
                    ) : (
                      storeOptions
                        .filter(
                          (s) =>
                            !storeSearch ||
                            (s.name || '').toLowerCase().includes(storeSearch.toLowerCase()) ||
                            (s.code || '').toLowerCase().includes(storeSearch.toLowerCase())
                        )
                        .map((store) => {
                          const isSelected = selectedStores.some(
                            (s) => String(s.id) === String(store.id)
                          );
                          return (
                            <div
                              key={String(store.id)}
                              onClick={() => handleToggleStore(store)}
                              className={`flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition ${isSelected
                                ? 'bg-blue-50 text-[#084E92] font-semibold'
                                : 'hover:bg-slate-50 text-slate-700'
                                }`}
                            >
                              <div>
                                <div className="font-bold">{store.name}</div>
                                {store.code && (
                                  <div className="text-[10px] text-slate-400">{store.code}</div>
                                )}
                              </div>
                              <div
                                className={`w-4 h-4 rounded flex items-center justify-center border ${isSelected
                                  ? 'bg-[#084E92] border-[#084E92] text-white'
                                  : 'border-slate-300'
                                  }`}
                              >
                                {isSelected && <Check size={11} className="stroke-[3]" />}
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* SECTION 2: RAW MATERIAL REQUIREMENT TABLE */}
        {/* ========================================================= */}
        {hasGenerated && (
          <div className="w-full min-w-0 bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 sm:px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Package size={16} className="text-[#084E92]" />
                <h2 className="text-xs sm:text-sm font-bold text-slate-800">
                  Raw Material Requirement
                </h2>
                {generatingIndent && (
                  <span className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Loader2 size={12} className="animate-spin text-[#084E92]" />
                    Generating...
                  </span>
                )}
              </div>

              {/* Action Buttons: Refresh, Export */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fetchMenuPlans()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-lg transition cursor-pointer shadow-2xs"
                >
                  <RotateCw size={12} />
                  <span>Refresh</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-lg transition cursor-pointer shadow-2xs"
                >
                  <Download size={12} />
                  <span>Export</span>
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-500 font-bold">
                  <tr className="whitespace-nowrap">
                    <th className="py-2.5 px-2 w-8 text-center">
                      <input
                        type="checkbox"
                        checked={
                          selectableRows.length > 0 &&
                          selectableRows.every((r) => selectedRowKeys.has(r.rowKey))
                        }
                        disabled={selectableRows.length === 0}
                        onChange={handleToggleSelectAll}
                        className="w-3.5 h-3.5 accent-[#084E92] rounded cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </th>
                    <th className="py-2.5 px-1.5 w-9 text-center">S.No</th>
                    <th className="py-2.5 px-2">Raw Material</th>
                    <th className="py-2.5 px-2">Category</th>
                    <th className="py-2.5 px-2 text-right">Required</th>
                    <th className="py-2.5 px-2 text-right">Live Stock</th>
                    <th className="py-2.5 px-2 text-right">Prior Committed</th>
                    <th className="py-2.5 px-2 text-right">Pipeline</th>
                    <th className="py-2.5 px-2 text-right">Shortage Qty</th>
                    <th className="py-2.5 px-2 text-center">Unit</th>
                    <th className="py-2.5 px-2">Store</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {generatedRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-12 text-center text-slate-400 text-xs">
                        {generatingIndent
                          ? 'Generating store indent raw material requirements...'
                          : hasGenerated
                            ? 'No shortfall raw materials returned for the selected filters.'
                            : 'Select Menu Plan, Days, Shifts, and Stores, then click "Generate" to view raw material requirements.'}
                      </td>
                    </tr>
                  ) : (
                    generatedRows.map((row, idx) => {
                      const isSufficient = isRowStockSufficient(row);
                      const isSelected = !isSufficient && selectedRowKeys.has(row.rowKey);
                      const numericShortage = Number(row.shortageQty) || 0;
                      const hasShortage = numericShortage > 0;
                      const procRefs = Array.isArray(row.openProcurementReferences)
                        ? row.openProcurementReferences
                        : [];
                      const hasProcRefs = procRefs.length > 0;
                      const isProcExpanded = Boolean(expandedProcRows[row.rowKey]);

                      return (
                        <React.Fragment key={row.rowKey}>
                          <tr
                            title={
                              isSufficient
                                ? 'Sufficient stock available — read-only'
                                : undefined
                            }
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-blue-50/20 hover:bg-slate-50/60'
                                : 'hover:bg-slate-50/60'
                            }`}
                          >
                            <td className="py-2.5 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={isSufficient}
                                onChange={() => handleToggleRow(row.rowKey)}
                                title={
                                  isSufficient
                                    ? 'Sufficient stock available — read-only'
                                    : 'Select for Purchase Requisition'
                                }
                                className="w-3.5 h-3.5 accent-[#084E92] rounded cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                              />
                            </td>
                            <td className="py-2.5 px-1.5 text-center font-medium text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-2 font-bold text-slate-900">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setViewingMaterial(row)}
                                  title="Click to view stock & requirement details"
                                  className="text-left font-bold text-[#084E92] hover:text-[#00376C] hover:underline cursor-pointer transition-colors"
                                >
                                  {row.rawMaterialName}
                                </button>
                                {hasProcRefs && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleProcRow(row.rowKey)}
                                    title={
                                      isProcExpanded
                                        ? 'Collapse open procurement references'
                                        : 'Expand open procurement references'
                                    }
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-[#084E92] border border-blue-200 hover:bg-blue-100 cursor-pointer transition shrink-0"
                                  >
                                    <span>
                                      {procRefs.length} {procRefs.length === 1 ? 'Ref' : 'Refs'}
                                    </span>
                                    {isProcExpanded ? (
                                      <ChevronUp size={11} />
                                    ) : (
                                      <ChevronDown size={11} />
                                    )}
                                  </button>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span
                                  title="Brand"
                                  className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                                    row.brandId || row.brandName
                                      ? 'bg-blue-50 text-[#084E92]'
                                      : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {getBrandLabel(row)}
                                </span>
                                {row.rawMaterialCode && (
                                  <span className="text-[10px] font-medium text-slate-400">
                                    {row.rawMaterialCode}
                                  </span>
                                )}
                                {row.estimatedUnitRate > 0 && (
                                  <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                                    Rate: {formatCurrencyINR(row.estimatedUnitRate)}/{row.uom}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap">
                              {row.category}
                            </td>
                            <td className="py-2.5 px-2 text-right font-bold text-slate-900 whitespace-nowrap">
                              {formatQty(row.requiredQty)} {row.uom}
                            </td>
                            <td className="py-2.5 px-2 text-right font-semibold text-slate-700 whitespace-nowrap">
                              {formatQty(row.liveStockQty)} {row.uom}
                              {row.availableBrandStocks.length > 0 && (
                                <div className="mt-0.5 space-y-0.5 text-[10px] font-medium text-slate-400">
                                  {row.availableBrandStocks.map((bs, bsIdx) => (
                                    <div key={`${readBrandId(bs) ?? 'none'}-${bsIdx}`}>
                                      {getBrandLabel(bs)}: {formatQty(bs.currentQty ?? bs.availableQty)} {row.uom}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td
                              className={`py-2.5 px-2 text-right font-semibold whitespace-nowrap ${
                                row.priorCommittedQty > 0
                                  ? 'text-amber-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              {formatQty(row.priorCommittedQty)} {row.uom}
                            </td>
                            <td
                              className={`py-2.5 px-2 text-right font-semibold whitespace-nowrap ${
                                row.pipelineInboundQty > 0
                                  ? 'text-[#084E92]'
                                  : 'text-slate-400'
                              }`}
                            >
                              {formatQty(row.pipelineInboundQty)} {row.uom}
                            </td>
                            <td className="py-2.5 px-2 text-right font-extrabold whitespace-nowrap">
                              {isSelected && !isSufficient ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={row.shortageQty}
                                  onChange={(e) =>
                                    handleShortageQtyChange(row.rowKey, e.target.value)
                                  }
                                  className="w-18 h-7 px-2 text-right text-xs font-bold border border-blue-300 rounded-md bg-white text-slate-900 focus:outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20"
                                />
                              ) : (
                                <span
                                  className={
                                    isSufficient
                                      ? 'text-emerald-700'
                                      : hasShortage
                                        ? 'text-red-500'
                                        : 'text-emerald-600'
                                  }
                                >
                                  {formatQty(row.shortageQty)}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-center font-medium text-slate-500 whitespace-nowrap">
                              {row.uom}
                            </td>
                            <td className="py-2.5 px-2">
                              {Array.isArray(row.storeStocks) && row.storeStocks.length > 0 ? (
                                <select
                                  value={row.store}
                                  disabled={isSufficient}
                                  onChange={(e) =>
                                    handleRowStoreChange(row.rowKey, e.target.value)
                                  }
                                  className="w-28 h-7 text-xs border rounded-md px-1.5 focus:outline-none focus:border-[#084E92] border-slate-200 bg-white text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                                >
                                  {row.storeStocks.map((st, sIdx) => (
                                    <option
                                      key={String(st.storeId ?? st.subOutletId ?? st.subLocationId ?? sIdx)}
                                      value={st.storeName}
                                    >
                                      {st.storeName} ({formatQty(st.availableQty)} {st.uomSymbol || row.uom})
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <select
                                  value={row.store}
                                  disabled={isSufficient}
                                  onChange={(e) =>
                                    handleRowStoreChange(row.rowKey, e.target.value)
                                  }
                                  className="w-28 h-7 text-xs border rounded-md px-1.5 focus:outline-none focus:border-[#084E92] border-slate-200 bg-white text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                                >
                                  {selectedStores.map((st) => (
                                    <option key={String(st.id)} value={st.name}>
                                      {st.name}
                                    </option>
                                  ))}
                                  {!selectedStores.some((st) => st.name === row.store) && (
                                    <option value={row.store}>{row.store}</option>
                                  )}
                                </select>
                              )}
                            </td>
                          </tr>
                          {hasProcRefs && isProcExpanded && (
                            <tr className="bg-slate-50/60">
                              <td colSpan={11} className="px-4 py-3">
                                <div className="bg-white border border-blue-100 rounded-xl overflow-hidden shadow-2xs">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleProcRow(row.rowKey)}
                                    className="w-full flex items-center justify-between px-3.5 py-2 bg-slate-50/70 border-b border-slate-100 text-left cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="w-2 h-2 rounded-full bg-[#084E92]" />
                                      <span className="text-xs font-bold text-slate-800">
                                        Open Procurement References ({procRefs.length})
                                      </span>
                                    </div>
                                    <ChevronUp size={14} className="text-slate-500" />
                                  </button>
                                  <div className="p-2">
                                    <OpenProcurementReferencesTable
                                      references={procRefs}
                                      fallbackUom={row.uom}
                                    />
                                  </div>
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

            {/* Bottom Generate Purchase Requisition Action */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-t border-slate-100">
              <span className="text-xs text-slate-500">
                {prEligibleItems.length} of {generatedRows.length} raw materials ready for PR (shortage &gt; 0).
              </span>

              <button
                type="button"
                onClick={handleOpenPrModal}
                disabled={generatingPr || prEligibleItems.length === 0 || generatedRows.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#084E92] hover:bg-[#00376C] text-white text-xs font-bold rounded-xl transition cursor-pointer shadow-md disabled:bg-slate-300 disabled:cursor-not-allowed"
              >
                <ShoppingCart size={14} />
                <span>Purchase Requisition ({prEligibleItems.length} Items)</span>
              </button>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* GENERATE PURCHASE REQUISITION MODAL (REQUIRED DATE) */}
        {/* ========================================================= */}
        {isPrModalOpen && (
          <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleConfirmGeneratePR(PR_STATUS.SENT_FOR_APPROVAL);
              }}
              className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center">
                    <ShoppingCart size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Generate Purchase Requisition
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Specify the required delivery date for the selected {prEligibleItems.length} item(s).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !generatingPr && setIsPrModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Required Date <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      min={getTodayInputDate()}
                      value={prRequiredDate}
                      onChange={(e) => setPrRequiredDate(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#084E92]"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      PR Date
                    </label>
                    <input
                      type="date"
                      disabled
                      value={getTodayInputDate()}
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                    Remarks
                  </label>
                  <input
                    type="text"
                    value={prRemarks}
                    onChange={(e) => setPrRemarks(e.target.value)}
                    placeholder="Enter remarks (optional)"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#084E92]"
                  />
                </div>

                {/* Selected Items Summary */}
                <div>
                  <h4 className="text-[11px] font-bold text-slate-700 uppercase tracking-wide mb-2">
                    Selected Items ({prEligibleItems.length})
                  </h4>
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                        <tr>
                          <th className="py-2 px-3">Raw Material</th>
                          <th className="py-2 px-3 min-w-[180px]">Brand</th>
                          <th className="py-2 px-3 text-right">Shortage Qty</th>
                          <th className="py-2 px-3 text-center">Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {prEligibleItems.map((item) => (
                          <tr key={item.rowKey}>
                            <td className="py-2 px-3 font-semibold text-slate-800">
                              {item.rawMaterialName}
                            </td>
                            <td className="py-2 px-3 min-w-[180px]">
                              <BrandDropdown
                                name={`brand-${item.rowKey}`}
                                rawMaterialId={item.rawMaterialId}
                                outletId={planOrgId}
                                subOutletId={planSubOutletId || undefined}
                                value={
                                  item.rowKey in prBrandMap
                                    ? prBrandMap[item.rowKey].brandId
                                    : item.brandId ?? undefined
                                }
                                savedBrandName={
                                  item.rowKey in prBrandMap
                                    ? prBrandMap[item.rowKey].brandName
                                    : item.brandName
                                }
                                className="h-8 text-xs"
                                onChange={(brandId, brand) =>
                                  setPrBrandMap((prev) => ({
                                    ...prev,
                                    [item.rowKey]: { brandId, brandName: brand?.name || '' },
                                  }))
                                }
                              />
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-[#084E92]">
                              {Number(item.shortageQty) || 0}
                            </td>
                            <td className="py-2 px-3 text-center text-slate-500">
                              {item.uomName || item.uom}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5 bg-slate-50/50 rounded-b-2xl">
                <button
                  type="button"
                  disabled={generatingPr}
                  onClick={() => setIsPrModalOpen(false)}
                  className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={generatingPr}
                  onClick={() => handleConfirmGeneratePR(PR_STATUS.PENDING)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-[#C3C6D1] hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {generatingPr && prSubmitMode === 'DRAFT' ? (
                    <>
                      <Loader2 size={14} className="animate-spin text-[#084E92]" />
                      <span>Saving Draft...</span>
                    </>
                  ) : (
                    <>
                      <Save size={14} className="text-[#084E92]" />
                      <span>Save as Draft</span>
                    </>
                  )}
                </button>
                <button
                  type="submit"
                  disabled={generatingPr}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-[#084E92] hover:bg-[#00376C] text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-sm disabled:bg-slate-300 disabled:cursor-not-allowed"
                >
                  {generatingPr && prSubmitMode === 'APPROVAL' ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} />
                      <span>Send for Approval</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ========================================================= */}
        {/* VIEW BREAKDOWN MODAL */}
        {/* ========================================================= */}
        {viewingMaterial && (
          <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150">
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <Package size={18} className="text-[#084E92]" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {viewingMaterial.rawMaterialName} – Stock & Requirement Details
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Brand: {getBrandLabel(viewingMaterial)} • Category: {viewingMaterial.category} •
                      Unit: {viewingMaterial.uom}
                      {viewingMaterial.estimatedUnitRate > 0
                        ? ` • Est. Rate: ${formatCurrencyINR(viewingMaterial.estimatedUnitRate)}/${viewingMaterial.uom}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingMaterial(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                {/* Metrics Banner */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                    <span className="text-[10px] text-slate-400 font-semibold block">
                      Required
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatQty(viewingMaterial.requiredQty)} {viewingMaterial.uom}
                    </span>
                  </div>
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                    <span className="text-[10px] text-slate-400 font-semibold block">
                      Live Stock
                    </span>
                    <span className="text-sm font-bold text-slate-700">
                      {formatQty(viewingMaterial.liveStockQty)} {viewingMaterial.uom}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      Prior Committed: {formatQty(viewingMaterial.priorCommittedQty)}
                    </span>
                    {Array.isArray(viewingMaterial.availableBrandStocks) &&
                      viewingMaterial.availableBrandStocks.map((bs, bsIdx) => (
                        <span
                          key={`${readBrandId(bs) ?? 'none'}-${bsIdx}`}
                          className="text-[10px] text-slate-500 block"
                        >
                          {getBrandLabel(bs)}: {formatQty(bs.currentQty ?? bs.availableQty)} {viewingMaterial.uom}
                        </span>
                      ))}
                  </div>
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                    <span className="text-[10px] text-slate-400 font-semibold block">
                      Pipeline
                    </span>
                    <span className="text-sm font-bold text-[#084E92]">
                      {formatQty(viewingMaterial.pipelineInboundQty)} {viewingMaterial.uom}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      PR: {formatQty(viewingMaterial.openPrQty)} • PO:{' '}
                      {formatQty(viewingMaterial.openPoQty)}
                    </span>
                  </div>
                  <div className="bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                    <span className="text-[10px] text-slate-400 font-semibold block">
                      Shortage Qty
                    </span>
                    <span
                      className={`text-sm font-black ${Number(viewingMaterial.shortageQty) > 0
                        ? 'text-red-500'
                        : 'text-emerald-600'
                        }`}
                    >
                      {formatQty(viewingMaterial.shortageQty)} {viewingMaterial.uom}
                    </span>
                    {getRowShortfallCost(viewingMaterial) > 0 && (
                      <span className="text-[10px] text-slate-500 font-semibold block">
                        Est. {formatCurrencyINR(getRowShortfallCost(viewingMaterial))}
                      </span>
                    )}
                  </div>
                </div>

                {/* Store-wise Stock Availability */}
                <div>
                  <h4 className="text-xs font-bold text-slate-800 mb-2">
                    Store-wise Stock Breakdown
                  </h4>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                        <tr>
                          <th className="py-2 px-3">Store Name</th>
                          <th className="py-2 px-3">Type</th>
                          <th className="py-2 px-3 text-right">Current</th>
                          <th className="py-2 px-3 text-right">Reserved</th>
                          <th className="py-2 px-3 text-right">Available</th>
                          <th className="py-2 px-3 text-right">Suggested Issue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {!viewingMaterial.storeStocks || viewingMaterial.storeStocks.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-5 text-center text-slate-400">
                              No store stock records returned.
                            </td>
                          </tr>
                        ) : (
                          viewingMaterial.storeStocks.map((ss, ssIdx) => (
                            <tr
                              key={String(ss.storeId ?? ss.subOutletId ?? ss.subLocationId ?? ssIdx)}
                              className="hover:bg-slate-50/50"
                            >
                              <td className="py-2 px-3 font-semibold text-slate-800">
                                {ss.storeName}
                              </td>
                              <td className="py-2 px-3 text-slate-500 text-[11px]">
                                {ss.storeType || '—'}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-700">
                                {formatQty(ss.currentQty)} {ss.uomSymbol || viewingMaterial.uom}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-700">
                                {formatQty(ss.reservedQty)} {ss.uomSymbol || viewingMaterial.uom}
                              </td>
                              <td className="py-2 px-3 text-right font-bold text-slate-900">
                                {formatQty(ss.availableQty)} {ss.uomSymbol || viewingMaterial.uom}
                              </td>
                              <td className="py-2 px-3 text-right font-bold text-[#084E92]">
                                {formatQty(ss.suggestedIssueQty)} {ss.uomSymbol || viewingMaterial.uom}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Open Procurement References Table */}
                {Array.isArray(viewingMaterial.openProcurementReferences) &&
                  viewingMaterial.openProcurementReferences.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 mb-2">
                        Open Procurement References ({viewingMaterial.openProcurementReferences.length})
                      </h4>
                      <OpenProcurementReferencesTable
                        references={viewingMaterial.openProcurementReferences}
                        fallbackUom={viewingMaterial.uom}
                      />
                    </div>
                  )}

                {/* Contributing Recipes Table */}
                {Array.isArray(viewingMaterial.breakdown) &&
                  viewingMaterial.breakdown.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 mb-2">
                        Contributing Menu Plans & Recipes
                      </h4>
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                            <tr>
                              <th className="py-2 px-3">Menu Plan</th>
                              <th className="py-2 px-3">Date & Shift</th>
                              <th className="py-2 px-3">Recipe / Dish</th>
                              <th className="py-2 px-3">Brand</th>
                              <th className="py-2 px-3 text-right">PAX</th>
                              <th className="py-2 px-3 text-right">Contributing Qty</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {viewingMaterial.breakdown.map((b, bIdx) => (
                              <tr key={bIdx} className="hover:bg-slate-50/50">
                                <td className="py-2 px-3 font-bold text-[#084E92]">
                                  {b.planCode || selectedPlan?.planCode || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-600">
                                  {formatDateDisplay(b.planDate)} •{' '}
                                  {b.shiftName || b.mealTypeName || '—'}
                                </td>
                                <td className="py-2 px-3 font-medium text-slate-900">
                                  {b.recipeName || b.kitchenMenuItemName || '—'}
                                </td>
                                <td className="py-2 px-3 text-slate-600">{getBrandLabel(b)}</td>
                                <td className="py-2 px-3 text-right text-slate-600">
                                  {b.pax ?? '—'}
                                </td>
                                <td className="py-2 px-3 text-right font-bold text-slate-900">
                                  {formatQty(b.qty ?? b.requiredQty ?? 0)}{' '}
                                  {b.uom || viewingMaterial.uom}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3 border-t border-slate-100 flex justify-end bg-slate-50/50 rounded-b-2xl">
                <button
                  type="button"
                  onClick={() => setViewingMaterial(null)}
                  className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Container>
  );
};

export default StoreIndent;
