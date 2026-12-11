import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  Calendar,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  IndianRupee,
  Layers,
  Leaf,
  Loader2,
  Percent,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken, getOutletIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import {
  GetAllStoreByOrg,
  exportRmcData,
  getAllMealTypes,
  getAllProductionExecutions,
  getAllProductionPlans,
  getRmcScreenData,
} from '@/services/apiServices';
import {
  exportRmcDataToCsv,
  formatDateDisplay,
  formatINR,
  formatPct,
  formatQty,
  getApiMessage,
  isApiSuccess,
  normalizeRmcScreenData,
  toInputDate,
} from './rmcCostingUtils';
import { extractMealTypesForPlan, fetchPlanWithMenuShifts } from '../utils/planShiftUtils';

const SHIFT_BADGE_COLORS = {
  BREAKFAST: 'bg-amber-50 text-amber-700 border-amber-200',
  LUNCH: 'bg-blue-50 text-[#084E92] border-blue-200',
  SNACKS: 'bg-purple-50 text-purple-700 border-purple-200',
  DINNER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

const getShiftBadgeClass = (shiftName) => {
  const key = String(shiftName || '').trim().toUpperCase();
  return SHIFT_BADGE_COLORS[key] || 'bg-slate-100 text-slate-700 border-slate-200';
};

const CustomChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs space-y-1.5 min-w-48">
      <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">
        {item?.fullName || label}
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-500">Projected Cost:</span>
        <span className="font-bold text-[#084E92]">
          {formatINR(item?.projectedAmt)} ({formatQty(item?.projectedQty)} {item?.uom})
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-500">Actual Cost:</span>
        <span className="font-bold text-emerald-700">
          {formatINR(item?.actualAmt)} ({formatQty(item?.actualQty)} {item?.uom})
        </span>
      </div>
      {Number(item?.wastageAmt) > 0 && (
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Wastage Cost:</span>
          <span className="font-bold text-rose-600">
            {formatINR(item?.wastageAmt)} ({formatQty(item?.wastageQty)} {item?.uom})
          </span>
        </div>
      )}
    </div>
  );
};

export const RmcCosting = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const [searchParams] = useSearchParams();

  const routePlanId = Number(
    params.planId ||
      params.productionPlanId ||
      searchParams.get('productionPlanId') ||
      location.state?.productionPlanId ||
      0
  );
  const routeMealId = Number(
    searchParams.get('mealTypeId') || location.state?.mealTypeId || 0
  );
  const routeSubOutletId = Number(
    searchParams.get('subOutletId') || location.state?.subOutletId || 0
  );
  const routeDate = toInputDate(
    searchParams.get('productionDate') || location.state?.productionDate || ''
  );

  const {
    isOutletUser,
    effectiveOutletId,
    selectedUnitId,
    subOutlets: scopeSubOutlets,
    selfOrg,
  } = useOrgScope();

  const resolvedOrgId = useMemo(() => {
    if (isOutletUser && effectiveOutletId) return Number(effectiveOutletId);
    if (selectedUnitId && Number.isFinite(Number(selectedUnitId))) {
      return Number(selectedUnitId);
    }
    const fallback =
      effectiveOutletId ??
      getOutletIdFromToken() ??
      selfOrg?.id ??
      getOrgIdFromToken();
    return fallback ? Number(fallback) : 0;
  }, [isOutletUser, effectiveOutletId, selectedUnitId, selfOrg]);

  // Filter states matching API payload
  const [subOutletId, setSubOutletId] = useState(
    routeSubOutletId > 0 ? String(routeSubOutletId) : '0'
  );
  const [productionPlanId, setProductionPlanId] = useState(
    routePlanId > 0 ? String(routePlanId) : '0'
  );
  const [mealTypeId, setMealTypeId] = useState(
    routeMealId > 0 ? String(routeMealId) : '0'
  );
  const [productionDate, setProductionDate] = useState(routeDate || '');

  // Dropdown catalogs
  const [plans, setPlans] = useState([]);
  const [mealTypes, setMealTypes] = useState([]);
  const [planRowsByPlanId, setPlanRowsByPlanId] = useState({});
  const [selectedPlanDetails, setSelectedPlanDetails] = useState(null);
  const [loadingPlanShifts, setLoadingPlanShifts] = useState(false);
  const [kitchenFallbackList, setKitchenFallbackList] = useState([]);
  const [loadingDropdowns, setLoadingDropdowns] = useState(true);

  // Screen data state
  const [rmcData, setRmcData] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dataError, setDataError] = useState(null);

  // Local table search & filter states
  const [rmSearch, setRmSearch] = useState('');
  const [rmFilterMode, setRmFilterMode] = useState('ALL'); // 'ALL' | 'COSTED' | 'WASTAGE'
  const [dishSearch, setDishSearch] = useState('');
  const [openSections, setOpenSections] = useState({
    kpiSummary: true,
    costChart: true,
    dishBreakdown: true,
    rmConsumption: true,
    cookedDishes: true,
    saleDetails: true,
    portionAverage: true,
  });

  const toggleSection = (key) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const reqSeqRef = useRef(0);
  const planShiftSeqRef = useRef(0);

  // Load Production Plans, Meal Types, and Kitchen Sub-Outlets
  useEffect(() => {
    let isMounted = true;
    const loadCatalogs = async () => {
      setLoadingDropdowns(true);
      try {
        const [plansRes, execRes, mtRes, storeRes] = await Promise.all([
          getAllProductionPlans({
            direction: 'DESC',
            fromDate: '',
            id: 0,
            mealTypeId: 0,
            menuPlanId: 0,
            organizationId: Number(resolvedOrgId || 0),
            page: 0,
            pageNo: 0,
            pageSize: 200,
            planCode: '',
            productionLocationId: 0,
            search: '',
            size: 200,
            sortBy: 'id',
            status: '',
            subOutletId: 0,
            toDate: '',
          }).catch(() => null),
          getAllProductionExecutions({
            page: 0,
            size: 200,
            sortBy: 'createdAt',
            sortDirection: 'DESC',
          }).catch(() => null),
          getAllMealTypes().catch(() => null),
          resolvedOrgId > 0
            ? GetAllStoreByOrg({ orgId: resolvedOrgId, type: 'KITCHEN' }).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (!isMounted) return;

        // Meal types
        const mtRaw = mtRes?.data?.data ?? mtRes?.data ?? [];
        const mtList = Array.isArray(mtRaw) ? mtRaw : mtRaw?.items || [];
        setMealTypes(
          mtList
            .map((m) => ({
              id: Number(m.id ?? m.mealTypeId ?? 0),
              name: m.name || m.mealTypeName || `Meal #${m.id}`,
            }))
            .filter((m) => m.id > 0)
        );

        // Kitchens fallback
        const storeRaw = storeRes?.data?.data ?? storeRes?.data ?? [];
        if (Array.isArray(storeRaw)) {
          setKitchenFallbackList(
            storeRaw
              .map((k) => ({
                id: Number(k.subOutletId ?? k.id ?? k.subLocationId ?? 0),
                name: k.subOutletName || k.name || k.subLocationName || `Kitchen #${k.id}`,
              }))
              .filter((k) => k.id > 0)
          );
        }

        // Plans catalog (merge getAllProductionPlans + getAllProductionExecutions)
        const extractList = (res) => {
          const d = res?.data?.data ?? res?.data ?? {};
          if (Array.isArray(d)) return d;
          if (Array.isArray(d.content)) return d.content;
          if (Array.isArray(d.items)) return d.items;
          return [];
        };

        const planRows = extractList(plansRes);
        const execRows = extractList(execRes);
        const execAggByPlanId = new Map();
        const rowsByPlan = {};

        const recordPlanRow = (pid, row) => {
          if (pid <= 0) return;
          if (!rowsByPlan[pid]) rowsByPlan[pid] = [];
          rowsByPlan[pid].push(row);
        };

        planRows.forEach((row) => {
          const pid = Number(row?.id ?? row?.productionPlanId ?? 0);
          recordPlanRow(pid, row);
        });

        execRows.forEach((execItem) => {
          const pid = Number(execItem?.productionPlanId ?? execItem?.id ?? 0);
          if (pid <= 0) return;
          recordPlanRow(pid, execItem);
          const rawPct = Number(execItem?.progressPct ?? execItem?.progress ?? 0);
          const itemStatus = String(execItem?.status || '').toUpperCase();
          const pct = rawPct > 0 ? rawPct : itemStatus === 'COMPLETED' ? 100 : 0;
          if (!execAggByPlanId.has(pid)) {
            execAggByPlanId.set(pid, [pct]);
          } else {
            execAggByPlanId.get(pid).push(pct);
          }
        });
        setPlanRowsByPlanId(rowsByPlan);

        const mergedMap = new Map();

        const upsertCatalogRow = (row, fromPlanList) => {
          const id = Number(
            fromPlanList ? row.id ?? row.productionPlanId ?? 0 : row.productionPlanId ?? row.id ?? 0
          );
          if (id <= 0) return;
          const existing = mergedMap.get(id);
          const dateVal = toInputDate(row.productionDate || row.planDate || row.date || '');
          const codeVal = row.planCode || row.productionPlanCode || `PP-${id}`;
          const outletVal = Number(
            row.subOutletId ?? row.productionsuboutletId ?? row.kitchenId ?? 0
          );
          const outletNameVal =
            row.productionsuboutletName ||
            row.subOutletName ||
            row.kitchenName ||
            row.kitchenLocationName ||
            '';
          const rowStatus = String(row.status || '').toUpperCase();
          const rowProgress = Number(row.progressPct ?? row.progress ?? 0);

          if (!existing) {
            mergedMap.set(id, {
              id,
              planCode: codeVal,
              productionDate: dateVal,
              subOutletId: outletVal,
              subOutletName: outletNameVal,
              planStatus: fromPlanList ? rowStatus : '',
              planProgress: fromPlanList ? rowProgress : 0,
              fallbackStatus: rowStatus,
            });
          } else {
            if (!existing.productionDate && dateVal) existing.productionDate = dateVal;
            if (!existing.subOutletId && outletVal) existing.subOutletId = outletVal;
            if (!existing.subOutletName && outletNameVal) existing.subOutletName = outletNameVal;
            if (fromPlanList && rowStatus) existing.planStatus = rowStatus;
            if (fromPlanList && rowProgress > existing.planProgress) {
              existing.planProgress = rowProgress;
            }
          }
        };

        planRows.forEach((row) => upsertCatalogRow(row, true));
        execRows.forEach((row) => upsertCatalogRow(row, false));

        const CLOSED_STATUSES = new Set(['COMPLETED', 'CLOSED']);

        const catalog = Array.from(mergedMap.values())
          .filter((plan) => {
            const execPcts = execAggByPlanId.get(plan.id) || [];
            const avgExecPct =
              execPcts.length > 0
                ? Math.round(execPcts.reduce((sum, v) => sum + v, 0) / execPcts.length)
                : 0;
            const effectiveStatus = String(
              plan.planStatus || plan.fallbackStatus || ''
            ).toUpperCase();
            const isClosedStatus = CLOSED_STATUSES.has(effectiveStatus);
            const effectivePct =
              plan.planProgress > 0
                ? plan.planProgress
                : avgExecPct > 0
                  ? avgExecPct
                  : isClosedStatus
                    ? 100
                    : 0;
            return isClosedStatus && Math.round(effectivePct) >= 100;
          })
          .map(({ planStatus: _ps, planProgress: _pp, fallbackStatus: _fs, ...plan }) => plan)
          .sort((a, b) => b.id - a.id);
        setPlans(catalog);

        // Only pre-populate productionDate when a planId is explicitly provided via route
        if (routePlanId > 0) {
          const matched = catalog.find((p) => p.id === routePlanId);
          if (matched && !routeDate && matched.productionDate) {
            setProductionDate(matched.productionDate);
          }
        }
      } catch (err) {
        console.error('Failed to load RMC filter catalogs:', err);
      } finally {
        if (isMounted) setLoadingDropdowns(false);
      }
    };

    loadCatalogs();
    return () => {
      isMounted = false;
    };
  }, [resolvedOrgId, routePlanId, routeDate]);

  // Fetch shifts from Production Plan & linked Menu Plan when a plan is selected
  useEffect(() => {
    const planNum = Number(productionPlanId || 0);
    if (!planNum) {
      setSelectedPlanDetails(null);
      setLoadingPlanShifts(false);
      return;
    }

    const seq = ++planShiftSeqRef.current;
    let isMounted = true;
    setLoadingPlanShifts(true);

    fetchPlanWithMenuShifts(planNum)
      .then((data) => {
        if (isMounted && seq === planShiftSeqRef.current) {
          setSelectedPlanDetails(data);
        }
      })
      .catch(() => {
        if (isMounted && seq === planShiftSeqRef.current) {
          setSelectedPlanDetails(null);
        }
      })
      .finally(() => {
        if (isMounted && seq === planShiftSeqRef.current) {
          setLoadingPlanShifts(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [productionPlanId]);

  const availableMealTypes = useMemo(() => {
    const planNum = Number(productionPlanId || 0);
    if (!planNum) return [];
    const matchingRows = planRowsByPlanId[planNum] || [];
    return extractMealTypesForPlan(
      [selectedPlanDetails, ...matchingRows].filter(Boolean),
      mealTypes
    );
  }, [productionPlanId, selectedPlanDetails, planRowsByPlanId, mealTypes]);

  useEffect(() => {
    if (loadingPlanShifts) return;
    const planNum = Number(productionPlanId || 0);
    if (!planNum) {
      if (mealTypeId !== '0') setMealTypeId('0');
      return;
    }
    if (
      mealTypeId !== '0' &&
      !availableMealTypes.some((mt) => String(mt.id) === String(mealTypeId))
    ) {
      setMealTypeId('0');
    }
  }, [productionPlanId, mealTypeId, availableMealTypes, loadingPlanShifts]);

  // Sub-outlet / Material Centre dropdown options
  const subOutletOptions = useMemo(() => {
    const map = new Map();
    const scoped = Array.isArray(scopeSubOutlets) ? scopeSubOutlets : [];
    scoped.forEach((su) => {
      const id = Number(su.id ?? su.subOutletId ?? 0);
      if (id > 0) {
        map.set(id, {
          id,
          name: su.subOutletName || su.name || su.locationName || `Outlet #${id}`,
        });
      }
    });
    kitchenFallbackList.forEach((k) => {
      if (k.id > 0 && !map.has(k.id)) {
        map.set(k.id, k);
      }
    });
    return Array.from(map.values());
  }, [scopeSubOutlets, kitchenFallbackList]);

  // Fetch RMC Screen Data (only when an executed production plan is selected)
  const fetchRmcData = useCallback(
    async (overrides = null) => {
      const effectiveMeal = overrides?.mealTypeId ?? mealTypeId;
      const effectivePlan = overrides?.productionPlanId ?? productionPlanId;
      const effectiveOutlet = overrides?.subOutletId ?? subOutletId;
      const effectiveDate = overrides?.productionDate ?? productionDate;

      const planIdNum = Number(effectivePlan) || 0;
      if (planIdNum <= 0) {
        reqSeqRef.current += 1;
        setLoadingData(false);
        setDataError(null);
        setRmcData(null);
        return;
      }

      const seq = ++reqSeqRef.current;
      setLoadingData(true);
      setDataError(null);

      const payload = {
        mealTypeId: Number(effectiveMeal) || 0,
        productionDate: effectiveDate || '',
        productionPlanId: planIdNum,
        subOutletId: Number(effectiveOutlet) || 0,
      };

      try {
        const res = await getRmcScreenData(payload);
        if (seq !== reqSeqRef.current) return;

        if (!isApiSuccess(res)) {
          const msg = getApiMessage(res, null, 'Failed to load RMC dashboard data.');
          setDataError(msg);
          setRmcData(null);
          return;
        }

        const normalized = normalizeRmcScreenData(res);
        setRmcData(normalized);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        console.error('Failed to fetch RMC screen data:', err);
        const msg = getApiMessage(err?.response, err, 'Unable to load RMC screen data.');
        setDataError(msg);
        setRmcData(null);
      } finally {
        if (seq === reqSeqRef.current) {
          setLoadingData(false);
        }
      }
    },
    [mealTypeId, productionDate, productionPlanId, subOutletId]
  );

  // Trigger fetch once catalogs settle or filters change
  useEffect(() => {
    if (loadingDropdowns) return;
    fetchRmcData();
  }, [loadingDropdowns, fetchRmcData]);

  const handlePlanChange = (nextPlanId) => {
    setProductionPlanId(nextPlanId);
    if (nextPlanId !== '0') {
      const chosen = plans.find((p) => String(p.id) === String(nextPlanId));
      if (chosen?.productionDate) {
        setProductionDate(chosen.productionDate);
      }
    } else {
      setProductionDate('');
      setRmcData(null);
    }
  };

  const handleResetFilters = () => {
    setSubOutletId('0');
    setMealTypeId('0');
    setProductionPlanId('0');
    setProductionDate('');
    setRmcData(null);
    setDataError(null);
    setRmSearch('');
    setRmFilterMode('ALL');
    setDishSearch('');
  };

  const handleBack = () => {
    if (location.state?.returnTo) {
      navigate(location.state.returnTo);
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/production/plans');
    }
  };

  const handleExport = async () => {
    if (!rmcData) {
      notify.warning('No RMC data available to export.');
      return;
    }
    if (exporting) return;

    setExporting(true);
    try {
      const payload = {
        format: 'CSV',
        mealTypeId: Number(mealTypeId) || 0,
        productionDate: productionDate || '',
        productionPlanId: Number(productionPlanId) || 0,
        subOutletId: Number(subOutletId) || 0,
      };
      const res = await exportRmcData(payload);
      const blob = res?.data;

      if (blob instanceof Blob && blob.size > 0 && !String(blob.type).includes('json')) {
        const disposition = res?.headers?.['content-disposition'] || '';
        const nameMatch = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i);
        const safePlan = String(rmcData.planCode || 'RMC').replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeDate = String(rmcData.productionDate || productionDate || 'all').replace(
          /[^a-zA-Z0-9_-]/g,
          '_'
        );
        const filename = nameMatch?.[1] || `RMC_Costing_${safePlan}_${safeDate}.csv`;

        const url = window.URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        window.URL.revokeObjectURL(url);
        notify.success('RMC costing report exported.');
        return;
      }

      exportRmcDataToCsv(rmcData);
      notify.success('RMC costing report exported.');
    } catch (err) {
      console.warn('Server RMC export failed, falling back to CSV export:', err);
      exportRmcDataToCsv(rmcData);
      notify.success('RMC costing report exported.');
    } finally {
      setExporting(false);
    }
  };

  // Derived filtered Raw Material list
  const rawMaterialItems = useMemo(
    () => rmcData?.rmConsumptionSection?.items || [],
    [rmcData]
  );

  const filteredRmItems = useMemo(() => {
    const term = rmSearch.trim().toLowerCase();
    return rawMaterialItems.filter((item) => {
      if (rmFilterMode === 'COSTED' && item.projectedAmt <= 0 && item.actualAmt <= 0) {
        return false;
      }
      if (rmFilterMode === 'WASTAGE' && item.wastageQty <= 0 && item.wastageAmt <= 0) {
        return false;
      }
      if (term) {
        return (
          item.itemName.toLowerCase().includes(term) ||
          item.uom.toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [rawMaterialItems, rmSearch, rmFilterMode]);

  const rmCounts = useMemo(() => {
    let costed = 0;
    let wastage = 0;
    rawMaterialItems.forEach((item) => {
      if (item.projectedAmt > 0 || item.actualAmt > 0) costed += 1;
      if (item.wastageQty > 0 || item.wastageAmt > 0) wastage += 1;
    });
    return { total: rawMaterialItems.length, costed, wastage };
  }, [rawMaterialItems]);

  // Derived filtered Cooked Dishes
  const dishItems = useMemo(
    () => rmcData?.cookedDishSection?.dishes || [],
    [rmcData]
  );

  const filteredDishes = useMemo(() => {
    const term = dishSearch.trim().toLowerCase();
    if (!term) return dishItems;
    return dishItems.filter(
      (d) =>
        d.dishName.toLowerCase().includes(term) ||
        d.unitName.toLowerCase().includes(term)
    );
  }, [dishItems, dishSearch]);

  // Top 8 Raw Materials Chart Data
  const topMaterialChartData = useMemo(() => {
    return [...rawMaterialItems]
      .filter((i) => i.projectedAmt > 0 || i.actualAmt > 0)
      .sort(
        (a, b) =>
          Math.max(b.projectedAmt, b.actualAmt) - Math.max(a.projectedAmt, a.actualAmt)
      )
      .slice(0, 8)
      .map((item) => ({
        name:
          item.itemName.length > 14
            ? `${item.itemName.slice(0, 13)}…`
            : item.itemName,
        fullName: item.itemName,
        uom: item.uom,
        projectedAmt: item.projectedAmt,
        actualAmt: item.actualAmt,
        wastageAmt: item.wastageAmt,
        projectedQty: item.projectedQty,
        actualQty: item.actualQty,
        wastageQty: item.wastageQty,
      }));
  }, [rawMaterialItems]);

  const kpi = rmcData?.kpiSummary || {
    totalProjectedCost: 0,
    totalActualCost: 0,
    costVariance: 0,
    costVariancePct: 0,
    totalWastageCost: 0,
    totalSalesAmount: 0,
    foodCostRatioPct: 0,
  };

  const grandTotal = rmcData?.rmConsumptionSection?.grandTotal || null;
  const totalQtyColumn = rmcData?.cookedDishSection?.totalQtyColumn || null;
  const saleRows = rmcData?.saleDetailsSection?.rows || [];
  const saleTotalQty = rmcData?.saleDetailsSection?.totalQty ?? 0;
  const saleTotalAmount = rmcData?.saleDetailsSection?.totalAmount ?? 0;
  const portionItems = rmcData?.portionAverageSection?.items || [];

  const hasRmcData = useMemo(() => {
    if (!rmcData || Number(productionPlanId) <= 0) return false;
    const k = rmcData.kpiSummary || {};
    const hasKpiValues =
      Number(k.totalProjectedCost) !== 0 ||
      Number(k.totalActualCost) !== 0 ||
      Number(k.costVariance) !== 0 ||
      Number(k.totalWastageCost) !== 0 ||
      Number(k.totalSalesAmount) !== 0 ||
      Number(k.foodCostRatioPct) !== 0;
    const hasSectionRows =
      (rmcData.rmConsumptionSection?.items?.length || 0) > 0 ||
      (rmcData.cookedDishSection?.dishes?.length || 0) > 0 ||
      (rmcData.saleDetailsSection?.rows?.length || 0) > 0 ||
      (rmcData.portionAverageSection?.items?.length || 0) > 0;
    return hasKpiValues || hasSectionRows;
  }, [rmcData, productionPlanId]);

  const isVarianceFavorable = kpi.costVariance <= 0;
  const actualVsProjectedPct =
    kpi.totalProjectedCost > 0
      ? Math.min(100, Math.max(0, (kpi.totalActualCost / kpi.totalProjectedCost) * 100))
      : 0;

  return (
    <Container>
      <div className="space-y-4 pb-16 pt-2">
        {/* Top Page Header with HeaderActionButton */}
        <PageHeader
          title="RMC Costing"
          badge={
            hasRmcData && rmcData?.planCode && rmcData.planCode !== '—' ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#084E92] border border-blue-200">
                {rmcData.planCode}
              </span>
            ) : null
          }
          actions={
            <div className="flex items-center gap-3 flex-wrap">
              <HeaderActionButton
                variant="outline"
                icon={RefreshCw}
                label={loadingData ? 'Refreshing...' : 'Refresh'}
                onClick={() => fetchRmcData()}
                disabled={loadingData}
                className={loadingData ? '[&_svg]:animate-spin' : ''}
              />
              <HeaderActionButton
                variant="primary"
                icon={Download}
                label={exporting ? 'Exporting...' : 'Export'}
                onClick={handleExport}
                disabled={!hasRmcData || loadingData || exporting}
              />
              <HeaderActionButton
                variant="ghost"
                icon={ArrowLeft}
                label="Back"
                onClick={handleBack}
              />
            </div>
          }
        />

        {/* Filter Bar (no outer border container to avoid double borders) */}
        <div className="space-y-3">

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Material Centre / Sub-Outlet */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Building2 size={12} className="text-[#084E92]" />
                Material Centre / Sub-Outlet
              </label>
              <Select
                value={subOutletId}
                onValueChange={setSubOutletId}
                disabled={loadingDropdowns}
              >
                <SelectTrigger className="h-9 rounded-xl border-[#D5DCE6] bg-white text-xs font-semibold text-slate-800">
                  <SelectValue placeholder="-All- Material Centres" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value="0" className="text-xs font-semibold">
                    -All- Material Centres
                  </SelectItem>
                  {subOutletOptions.map((su) => (
                    <SelectItem key={su.id} value={String(su.id)} className="text-xs">
                      {su.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Production Plan */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <FileSpreadsheet size={12} className="text-[#084E92]" />
                Production Plan
              </label>
              <Select
                value={productionPlanId}
                onValueChange={handlePlanChange}
                disabled={loadingDropdowns}
              >
                <SelectTrigger className="h-9 rounded-xl border-[#D5DCE6] bg-white text-xs font-semibold text-slate-800">
                  <SelectValue
                    placeholder={
                      loadingDropdowns ? 'Loading plans...' : 'Select Production Plan'
                    }
                  />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  <SelectItem value="0" className="text-xs font-semibold">
                    Select Production Plan
                  </SelectItem>
                  {plans.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)} className="text-xs">
                      {p.planCode}
                      {p.productionDate ? ` (${formatDateDisplay(p.productionDate)})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Meal Type / Shift */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Clock size={12} className="text-[#084E92]" />
                Meal Type / Shift
              </label>
              <Select
                value={mealTypeId}
                onValueChange={setMealTypeId}
                disabled={loadingDropdowns || Number(productionPlanId) <= 0}
              >
                <SelectTrigger className="h-9 rounded-xl border-[#D5DCE6] bg-white text-xs font-semibold text-slate-800">
                  <SelectValue
                    placeholder={
                      Number(productionPlanId) <= 0
                        ? 'Select Plan First'
                        : loadingPlanShifts
                          ? 'Loading shifts...'
                          : '-All- Shifts'
                    }
                  />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value="0" className="text-xs font-semibold">
                    -All-
                  </SelectItem>
                  {availableMealTypes.map((mt) => (
                    <SelectItem key={mt.id} value={String(mt.id)} className="text-xs">
                      {mt.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Production Date */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Calendar size={12} className="text-[#084E92]" />
                Production Date
              </label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-[#D5DCE6] bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#084E92] transition"
              />
            </div>
          </div>

          {/* Active Screen Context Strip */}
          {hasRmcData && (
            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2 sm:gap-4 text-xs">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80">
                <Building2 size={12} className="text-[#084E92]" />
                <span className="text-slate-500">Material Centre:</span>
                <span className="font-bold text-slate-900">
                  {rmcData.materialCentreName}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80">
                <FileSpreadsheet size={12} className="text-[#084E92]" />
                <span className="text-slate-500">Plan:</span>
                <span className="font-bold text-slate-900">{rmcData.planCode}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80">
                <Clock size={12} className="text-[#084E92]" />
                <span className="text-slate-500">Shift:</span>
                <span className="font-bold text-slate-900">{rmcData.shiftName}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80">
                <Calendar size={12} className="text-[#084E92]" />
                <span className="text-slate-500">Production Date:</span>
                <span className="font-bold text-slate-900">
                  {formatDateDisplay(rmcData.productionDate)}
                </span>
              </div>
            </div>
          )}
        </div>

        <PageErrorAlert error={dataError} onRetry={() => fetchRmcData()} />

        {/* Loading State */}
        {(loadingDropdowns || (loadingData && !hasRmcData)) && (
          <div className="bg-white border border-[#E7EAF0] rounded-2xl py-20 flex flex-col items-center justify-center gap-2.5 text-slate-500 text-xs">
            <Loader2 size={26} className="animate-spin text-[#084E92]" />
            <span>
              {loadingDropdowns
                ? 'Loading production plans and outlets...'
                : 'Loading RMC costing dashboard data...'}
            </span>
          </div>
        )}

        {/* Empty State */}
        {!loadingDropdowns && !loadingData && !hasRmcData && !dataError && (
          <div className="bg-white border border-[#E7EAF0] rounded-2xl py-16 px-6 text-center space-y-2">
            <ChefHat size={30} className="mx-auto text-slate-300" />
            <h3 className="text-sm font-bold text-slate-800">
              {Number(productionPlanId) <= 0
                ? 'Select a Closed Production Plan'
                : 'No RMC Data Found'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {Number(productionPlanId) <= 0
                ? 'Choose a 100% executed and closed production plan above to view raw material consumption and costing analytics.'
                : 'No raw material consumption or costing analytics were found for the selected production plan.'}
            </p>
          </div>
        )}

        {/* Dashboard Content */}
        {hasRmcData && (
          <div className={`space-y-4 transition-opacity ${loadingData ? 'opacity-60' : ''}`}>
            {/* KPI Summary Cards */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IndianRupee size={16} className="text-[#084E92]" />
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                    Key Metrics
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => toggleSection('kpiSummary')}
                  aria-label={
                    openSections.kpiSummary ? 'Collapse Key Metrics' : 'Expand Key Metrics'
                  }
                  className="p-1.5 rounded-lg border border-[#E7EAF0] text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition cursor-pointer"
                >
                  {openSections.kpiSummary ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
              </div>
              {openSections.kpiSummary && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* 1. Total Projected Cost */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-2xs flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                    <Scale size={19} />
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">
                      Total Projected Cost
                    </span>
                    <span className="text-xl font-extrabold text-slate-900 tracking-tight mt-0.5 block">
                      {formatINR(kpi.totalProjectedCost)}
                    </span>
                    <span className="text-[11px] text-slate-400 mt-0.5 block">
                      {grandTotal
                        ? `${formatQty(grandTotal.projectedQty)} total projected qty`
                        : 'Planned raw material budget'}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-[#084E92] border border-blue-200 shrink-0">
                  Projected
                </span>
              </div>

              {/* 2. Total Actual Cost */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-2xs flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <IndianRupee size={19} />
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">
                      Total Actual Cost
                    </span>
                    <span className="text-xl font-extrabold text-slate-900 tracking-tight mt-0.5 block">
                      {formatINR(kpi.totalActualCost)}
                    </span>
                    <span className="text-[11px] text-slate-400 mt-0.5 block">
                      {grandTotal
                        ? `${formatQty(grandTotal.actualQty)} total actual qty`
                        : 'Actual consumption cost'}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  {actualVsProjectedPct.toFixed(1)}% of Plan
                </span>
              </div>

              {/* 3. Cost Variance */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-2xs flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isVarianceFavorable
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-600'
                    }`}
                  >
                    {isVarianceFavorable ? (
                      <TrendingDown size={19} />
                    ) : (
                      <TrendingUp size={19} />
                    )}
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">
                      Cost Variance
                    </span>
                    <span
                      className={`text-xl font-extrabold tracking-tight mt-0.5 block ${
                        isVarianceFavorable ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {formatINR(kpi.costVariance)}
                    </span>
                    <span className="text-[11px] text-slate-400 mt-0.5 block">
                      {isVarianceFavorable ? 'Under projected cost' : 'Over projected cost'}
                    </span>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                    isVarianceFavorable
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {kpi.costVariancePct > 0
                    ? `+${formatPct(kpi.costVariancePct)}`
                    : formatPct(kpi.costVariancePct)}
                </span>
              </div>

              {/* 4. Total Wastage Cost */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-2xs flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      kpi.totalWastageCost > 0
                        ? 'bg-rose-50 text-rose-600'
                        : 'bg-amber-50 text-amber-600'
                    }`}
                  >
                    <AlertTriangle size={19} />
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">
                      Total Wastage Cost
                    </span>
                    <span className="text-xl font-extrabold text-slate-900 tracking-tight mt-0.5 block">
                      {formatINR(kpi.totalWastageCost)}
                    </span>
                    <span className="text-[11px] text-slate-400 mt-0.5 block">
                      {grandTotal
                        ? `${formatQty(grandTotal.wastageQty)} wastage qty`
                        : 'Raw material wastage'}
                    </span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                    kpi.totalWastageCost > 0
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {kpi.totalWastageCost > 0 ? 'Wastage' : 'Zero Waste'}
                </span>
              </div>

              {/* 5. Total Sales Amount */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-2xs flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <ShoppingBag size={19} />
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-500 block">
                      Total Sales Amount
                    </span>
                    <span className="text-xl font-extrabold text-slate-900 tracking-tight mt-0.5 block">
                      {formatINR(kpi.totalSalesAmount)}
                    </span>
                    <span className="text-[11px] text-slate-400 mt-0.5 block">
                      {formatQty(saleTotalQty)} total sold qty
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                  Sales
                </span>
              </div>

              {/* 6. Food Cost Ratio % */}
              <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                      <Percent size={19} />
                    </div>
                    <div>
                      <span className="text-xs font-medium text-slate-500 block">
                        Food Cost Ratio
                      </span>
                      <span className="text-xl font-extrabold text-slate-900 tracking-tight mt-0.5 block">
                        {formatPct(kpi.foodCostRatioPct)}
                      </span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                    Cost / Sales
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#084E92] rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, Math.max(0, kpi.foodCostRatioPct))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
              )}
            </div>

            {/* Visual Cost Overview Strip */}
            {(topMaterialChartData.length > 0 || dishItems.length > 0) && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Top Raw Material Cost Drivers Chart */}
                <div className="lg:col-span-7 bg-white border border-[#E7EAF0] rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BarChart3 size={16} className="text-[#084E92]" />
                      <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                        Top Raw Material Cost Drivers (Projected vs Actual)
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-slate-400">
                        Top {topMaterialChartData.length} items by cost
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSection('costChart')}
                        aria-label={
                          openSections.costChart
                            ? 'Collapse Top Raw Material Cost Drivers'
                            : 'Expand Top Raw Material Cost Drivers'
                        }
                        className="p-1.5 rounded-lg border border-[#E7EAF0] text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition cursor-pointer"
                      >
                        {openSections.costChart ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                    </div>
                  </div>

                  {openSections.costChart && (topMaterialChartData.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400">
                      No costed raw material entries to visualize.
                    </div>
                  ) : (
                    <div className="w-full h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={topMaterialChartData}
                          margin={{ top: 8, right: 12, left: 4, bottom: 16 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                          <XAxis
                            dataKey="name"
                            tick={{ fontSize: 10, fill: '#475569', fontWeight: 600 }}
                            axisLine={{ stroke: '#E2E8F0' }}
                            tickLine={false}
                            interval={0}
                            angle={-15}
                            textAnchor="end"
                            height={44}
                          />
                          <YAxis
                            tick={{ fontSize: 10, fill: '#64748B' }}
                            axisLine={false}
                            tickLine={false}
                            tickFormatter={(v) => `₹${v}`}
                            width={58}
                          />
                          <Tooltip content={<CustomChartTooltip />} />
                          <Legend
                            wrapperStyle={{ fontSize: '11px', paddingTop: '4px' }}
                          />
                          <Bar
                            dataKey="projectedAmt"
                            name="Projected Cost (₹)"
                            fill="#084E92"
                            radius={[5, 5, 0, 0]}
                            maxBarSize={26}
                          />
                          <Bar
                            dataKey="actualAmt"
                            name="Actual Cost (₹)"
                            fill="#10B981"
                            radius={[5, 5, 0, 0]}
                            maxBarSize={26}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ))}
                </div>

                {/* Dish Cost Share & Consumption Snapshot */}
                <div className="lg:col-span-5 bg-white border border-[#E7EAF0] rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Utensils size={16} className="text-[#084E92]" />
                      <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                        Cooked Dish Value Breakdown
                      </h2>
                    </div>
                    <div className="flex items-center gap-2">
                      {totalQtyColumn && (
                        <span className="text-xs font-extrabold text-[#084E92]">
                          {formatINR(totalQtyColumn.consumeAmt)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleSection('dishBreakdown')}
                        aria-label={
                          openSections.dishBreakdown
                            ? 'Collapse Cooked Dish Value Breakdown'
                            : 'Expand Cooked Dish Value Breakdown'
                        }
                        className="p-1.5 rounded-lg border border-[#E7EAF0] text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition cursor-pointer"
                      >
                        {openSections.dishBreakdown ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                    </div>
                  </div>

                  {openSections.dishBreakdown && (
                    <div className="space-y-3">
                      {dishItems.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400">
                          No cooked dish entries found.
                        </div>
                      ) : (
                        <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
                          {dishItems.map((dish, idx) => {
                            const totalConsumeAmt = totalQtyColumn?.consumeAmt || 0;
                            const sharePct =
                              totalConsumeAmt > 0
                                ? (dish.consumeAmt / totalConsumeAmt) * 100
                                : 0;
                            return (
                              <div
                                key={`${dish.productionPlanItemId || dish.dishName}-${idx}`}
                                className="space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-800 truncate">
                                    {dish.dishName}
                                    <span className="text-[11px] font-normal text-slate-400 ml-1.5">
                                      ({formatQty(dish.consumeQty)} {dish.unitName} @{' '}
                                      {formatINR(dish.price)})
                                    </span>
                                  </span>
                                  <span className="font-bold text-slate-900 shrink-0">
                                    {formatINR(dish.consumeAmt)}
                                  </span>
                                </div>
                                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-[#084E92] rounded-full transition-all"
                                    style={{ width: `${Math.min(100, sharePct)}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {totalQtyColumn && (
                        <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                          <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Projected Qty</span>
                            <span className="text-xs font-extrabold text-slate-900">
                              {formatQty(totalQtyColumn.projectedQty)}
                            </span>
                          </div>
                          <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <span className="text-[10px] text-slate-500 block">Produced Qty</span>
                            <span className="text-xs font-extrabold text-slate-900">
                              {formatQty(totalQtyColumn.productionQty)}
                            </span>
                          </div>
                          <div className="bg-blue-50/70 rounded-xl p-2 border border-blue-100">
                            <span className="text-[10px] text-[#084E92] block">Consumed Qty</span>
                            <span className="text-xs font-extrabold text-[#084E92]">
                              {formatQty(totalQtyColumn.consumeQty)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Section 1: Raw Material Consumption Table */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Leaf size={16} className="text-emerald-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Raw Material Consumption
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    {filteredRmItems.length} / {rmCounts.total}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {openSections.rmConsumption && (
                    <>
                      {/* Filter Pills */}
                      <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-xl border border-slate-200">
                        {[
                          { key: 'ALL', label: `All (${rmCounts.total})` },
                          { key: 'COSTED', label: `Costed (${rmCounts.costed})` },
                          { key: 'WASTAGE', label: `Wastage (${rmCounts.wastage})` },
                        ].map((pill) => (
                          <button
                            key={pill.key}
                            type="button"
                            onClick={() => setRmFilterMode(pill.key)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                              rmFilterMode === pill.key
                                ? 'bg-white text-[#084E92] shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {pill.label}
                          </button>
                        ))}
                      </div>

                      {/* Search */}
                      <div className="relative w-full sm:w-56">
                        <Search
                          size={13}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          type="text"
                          value={rmSearch}
                          onChange={(e) => setRmSearch(e.target.value)}
                          placeholder="Search raw material..."
                          className="w-full h-8 pl-8 pr-3 rounded-xl border border-[#D5DCE6] bg-white text-xs focus:outline-none focus:border-[#084E92]"
                        />
                      </div>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleSection('rmConsumption')}
                    aria-label={
                      openSections.rmConsumption
                        ? 'Collapse Raw Material Consumption'
                        : 'Expand Raw Material Consumption'
                    }
                    className="p-1.5 rounded-lg border border-[#E7EAF0] text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition cursor-pointer"
                  >
                    {openSections.rmConsumption ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                </div>
              </div>

              {openSections.rmConsumption && (
              <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-[460px] overflow-y-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                      <th rowSpan={2} className="py-2 px-3 border-r border-slate-200 w-10">
                        #
                      </th>
                      <th rowSpan={2} className="py-2 px-3 border-r border-slate-200 min-w-44">
                        Raw Material
                      </th>
                      <th
                        rowSpan={2}
                        className="py-2 px-2.5 border-r border-slate-200 text-center"
                      >
                        UOM
                      </th>
                      <th
                        colSpan={3}
                        className="py-1.5 px-3 text-center bg-blue-50/70 text-[#084E92] border-r border-slate-200"
                      >
                        Projected
                      </th>
                      <th
                        colSpan={3}
                        className="py-1.5 px-3 text-center bg-emerald-50/70 text-emerald-700 border-r border-slate-200"
                      >
                        Actual
                      </th>
                      <th
                        colSpan={3}
                        className="py-1.5 px-3 text-center bg-rose-50/70 text-rose-700"
                      >
                        Wastage
                      </th>
                    </tr>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-600">
                      <th className="py-1.5 px-2.5 text-right bg-blue-50/40">Qty</th>
                      <th className="py-1.5 px-2.5 text-right bg-blue-50/40">Amt (₹)</th>
                      <th className="py-1.5 px-2.5 text-right bg-blue-50/40 border-r border-slate-200">
                        %
                      </th>
                      <th className="py-1.5 px-2.5 text-right bg-emerald-50/40">Qty</th>
                      <th className="py-1.5 px-2.5 text-right bg-emerald-50/40">Amt (₹)</th>
                      <th className="py-1.5 px-2.5 text-right bg-emerald-50/40 border-r border-slate-200">
                        %
                      </th>
                      <th className="py-1.5 px-2.5 text-right bg-rose-50/40">Qty</th>
                      <th className="py-1.5 px-2.5 text-right bg-rose-50/40">Amt (₹)</th>
                      <th className="py-1.5 px-2.5 text-right bg-rose-50/40">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredRmItems.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-10 text-center text-slate-400">
                          No raw material consumption records match the current filter.
                        </td>
                      </tr>
                    ) : (
                      filteredRmItems.map((item, idx) => (
                        <tr
                          key={`${item.rawMaterialId || item.itemName}-${idx}`}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-2 px-3 text-slate-400 font-medium border-r border-slate-100">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 border-r border-slate-100">
                            {item.itemName}
                          </td>
                          <td className="py-2 px-2.5 text-center border-r border-slate-100">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                              {item.uom || '—'}
                            </span>
                          </td>
                          {/* Projected */}
                          <td className="py-2 px-2.5 text-right whitespace-nowrap">
                            {formatQty(item.projectedQty)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-medium text-slate-900 whitespace-nowrap">
                            {formatINR(item.projectedAmt)}
                          </td>
                          <td className="py-2 px-2.5 text-right text-slate-500 border-r border-slate-100 whitespace-nowrap">
                            {formatPct(item.projectedPct)}
                          </td>
                          {/* Actual */}
                          <td className="py-2 px-2.5 text-right whitespace-nowrap">
                            {formatQty(item.actualQty)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-semibold text-emerald-700 whitespace-nowrap">
                            {formatINR(item.actualAmt)}
                          </td>
                          <td className="py-2 px-2.5 text-right border-r border-slate-100 whitespace-nowrap">
                            <span className="text-slate-600 font-medium">
                              {formatPct(item.actualPct)}
                            </span>
                          </td>
                          {/* Wastage */}
                          <td
                            className={`py-2 px-2.5 text-right whitespace-nowrap ${
                              item.wastageQty > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {formatQty(item.wastageQty)}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-right whitespace-nowrap ${
                              item.wastageAmt > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {formatINR(item.wastageAmt)}
                          </td>
                          <td
                            className={`py-2 px-2.5 text-right whitespace-nowrap ${
                              item.wastagePct > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {formatPct(item.wastagePct)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {grandTotal && (
                    <tfoot className="sticky bottom-0 z-10">
                      <tr className="bg-blue-50 border-t-2 border-blue-200 font-extrabold text-slate-900">
                        <td colSpan={3} className="py-2.5 px-3 border-r border-blue-200">
                          {grandTotal.itemName}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(grandTotal.projectedQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[#084E92] whitespace-nowrap">
                          {formatINR(grandTotal.projectedAmt)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[#084E92] border-r border-blue-200 whitespace-nowrap">
                          {formatPct(grandTotal.projectedPct)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(grandTotal.actualQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-emerald-700 whitespace-nowrap">
                          {formatINR(grandTotal.actualAmt)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-emerald-700 border-r border-blue-200 whitespace-nowrap">
                          {formatPct(grandTotal.actualPct)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(grandTotal.wastageQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-rose-600 whitespace-nowrap">
                          {formatINR(grandTotal.wastageAmt)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-rose-600 whitespace-nowrap">
                          {formatPct(grandTotal.wastagePct)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              )}
            </div>

            {/* Section 2: Cooked Dish Summary */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Utensils size={16} className="text-[#084E92]" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Cooked Dish Summary
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    {filteredDishes.length} Dishes
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {openSections.cookedDishes && (
                    <div className="relative w-full sm:w-56">
                      <Search
                        size={13}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={dishSearch}
                        onChange={(e) => setDishSearch(e.target.value)}
                        placeholder="Search cooked dish..."
                        className="w-full h-8 pl-8 pr-3 rounded-xl border border-[#D5DCE6] bg-white text-xs focus:outline-none focus:border-[#084E92]"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleSection('cookedDishes')}
                    aria-label={
                      openSections.cookedDishes
                        ? 'Collapse Cooked Dish Summary'
                        : 'Expand Cooked Dish Summary'
                    }
                    className="p-1.5 rounded-lg border border-[#E7EAF0] text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition cursor-pointer"
                  >
                    {openSections.cookedDishes ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                </div>
              </div>

              {openSections.cookedDishes && (
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                      <th className="py-2.5 px-3 w-10">#</th>
                      <th className="py-2.5 px-3 min-w-44">Dish Name</th>
                      <th className="py-2.5 px-2.5 text-center">Unit</th>
                      <th className="py-2.5 px-2.5 text-right">Rate (₹)</th>
                      <th className="py-2.5 px-2.5 text-right">Opening</th>
                      <th className="py-2.5 px-2.5 text-right">Projected</th>
                      <th className="py-2.5 px-2.5 text-right">Production</th>
                      <th className="py-2.5 px-2.5 text-right">Consume</th>
                      <th className="py-2.5 px-2.5 text-right">Waste</th>
                      <th className="py-2.5 px-2.5 text-right">Closing</th>
                      <th className="py-2.5 px-3 text-right">Consume Amt (₹)</th>
                      <th className="py-2.5 px-3 text-right">Wastage Amt (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredDishes.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-8 text-center text-slate-400">
                          No cooked dish entries found.
                        </td>
                      </tr>
                    ) : (
                      filteredDishes.map((dish, idx) => (
                        <tr
                          key={`${dish.productionPlanItemId || dish.dishName}-${idx}`}
                          className="hover:bg-slate-50/70 transition-colors"
                        >
                          <td className="py-2.5 px-3 text-slate-400 font-medium">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            {dish.dishName}
                          </td>
                          <td className="py-2.5 px-2.5 text-center">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                              {dish.unitName || '—'}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 text-right text-slate-600 whitespace-nowrap">
                            {formatINR(dish.price)}
                          </td>
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            {formatQty(dish.openingQty)}
                          </td>
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            {formatQty(dish.projectedQty)}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-medium text-slate-900 whitespace-nowrap">
                            {formatQty(dish.productionQty)}
                          </td>
                          <td className="py-2.5 px-2.5 text-right font-semibold text-[#084E92] whitespace-nowrap">
                            {formatQty(dish.consumeQty)}
                          </td>
                          <td
                            className={`py-2.5 px-2.5 text-right whitespace-nowrap ${
                              dish.wasteQty > 0 ? 'text-rose-600 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {formatQty(dish.wasteQty)}
                          </td>
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            {formatQty(dish.closingQty)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            {formatINR(dish.consumeAmt)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right whitespace-nowrap ${
                              dish.wastageAmt > 0
                                ? 'text-rose-600 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatINR(dish.wastageAmt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {totalQtyColumn && (
                    <tfoot>
                      <tr className="bg-blue-50 border-t-2 border-blue-200 font-extrabold text-slate-900">
                        <td colSpan={4} className="py-2.5 px-3">
                          {totalQtyColumn.dishName}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(totalQtyColumn.openingQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(totalQtyColumn.projectedQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(totalQtyColumn.productionQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right text-[#084E92] whitespace-nowrap">
                          {formatQty(totalQtyColumn.consumeQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(totalQtyColumn.wasteQty)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                          {formatQty(totalQtyColumn.closingQty)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#084E92] whitespace-nowrap">
                          {formatINR(totalQtyColumn.consumeAmt)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-rose-600 whitespace-nowrap">
                          {formatINR(totalQtyColumn.wastageAmt)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
              )}
            </div>

            {/* Section 3 & 4: Sale Details + Portion Average */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Sale Details */}
              <div className="lg:col-span-5 bg-white border border-[#E7EAF0] rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShoppingBag size={16} className="text-indigo-600" />
                    <h2 className="text-sm font-bold text-slate-900">Sale Details</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                      {saleRows.length} Shifts
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleSection('saleDetails')}
                      aria-label={
                        openSections.saleDetails ? 'Collapse Sale Details' : 'Expand Sale Details'
                      }
                      className="p-1.5 rounded-lg border border-[#E7EAF0] text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition cursor-pointer"
                    >
                      {openSections.saleDetails ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>

                {openSections.saleDetails && (
                <div className="border border-slate-200 rounded-xl overflow-x-auto flex-1">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                        <th className="py-2.5 px-3">Sale Item / Shift</th>
                        <th className="py-2.5 px-3 text-right">Qty</th>
                        <th className="py-2.5 px-3 text-right">Price (₹)</th>
                        <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {saleRows.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-slate-400">
                            No sale details recorded.
                          </td>
                        </tr>
                      ) : (
                        saleRows.map((row, idx) => (
                          <tr
                            key={`${row.saleItemName}-${idx}`}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="py-2.5 px-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${getShiftBadgeClass(
                                  row.saleItemName
                                )}`}
                              >
                                {row.saleItemName}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium">
                              {formatQty(row.qty)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-600">
                              {formatINR(row.price)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                              {formatINR(row.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-blue-50 border-t-2 border-blue-200 font-extrabold text-slate-900">
                        <td className="py-2.5 px-3">Total</td>
                        <td className="py-2.5 px-3 text-right">{formatQty(saleTotalQty)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-400">—</td>
                        <td className="py-2.5 px-3 text-right text-[#084E92]">
                          {formatINR(saleTotalAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                )}
              </div>

              {/* Portion Average */}
              <div className="lg:col-span-7 bg-white border border-[#E7EAF0] rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers size={16} className="text-[#084E92]" />
                    <h2 className="text-sm font-bold text-slate-900">Portion Average</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                      {portionItems.length} Items
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleSection('portionAverage')}
                      aria-label={
                        openSections.portionAverage
                          ? 'Collapse Portion Average'
                          : 'Expand Portion Average'
                      }
                      className="p-1.5 rounded-lg border border-[#E7EAF0] text-slate-500 hover:text-slate-900 hover:bg-slate-50 transition cursor-pointer"
                    >
                      {openSections.portionAverage ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </button>
                  </div>
                </div>

                {openSections.portionAverage && (
                <div className="border border-slate-200 rounded-xl overflow-x-auto flex-1">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                        <th className="py-2.5 px-3">Shift</th>
                        <th className="py-2.5 px-3">Dish Name</th>
                        <th className="py-2.5 px-3 text-right">Consume Qty</th>
                        <th className="py-2.5 px-3 text-right">Sale Qty</th>
                        <th className="py-2.5 px-3 text-right">Portion Avg</th>
                        <th className="py-2.5 px-3 text-center">Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {portionItems.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            No portion average records available.
                          </td>
                        </tr>
                      ) : (
                        portionItems.map((item, idx) => (
                          <tr
                            key={`${item.shiftName}-${item.dishName}-${idx}`}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${getShiftBadgeClass(
                                  item.shiftName
                                )}`}
                              >
                                {item.shiftName}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {item.dishName}
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium">
                              {formatQty(item.consumeQty)}
                            </td>
                            <td className="py-2.5 px-3 text-right">{formatQty(item.saleQty)}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#084E92]">
                              {formatQty(item.portionAvg)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                                {item.unitName || '—'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Container>
  );
};

export default RmcCosting;
