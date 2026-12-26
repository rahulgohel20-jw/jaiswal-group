import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusBadge } from '@/components/production/StatusBadge';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import SearchableSelect from '@/utils/SearchableSelect';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import {
  getAllMealTypes,
  getAllProductionExecutions,
  getCurrentStockListGet,
} from '@/services/apiServices';
import {
  expandStockRowsByBatch,
  extractCurrentStockResponse,
  normalizeCurrentStockRow,
} from '@/utils/currentStockUtils';
import { extractPlanCatalog } from '../costing/productionCostingData';
import { extractMealTypesForPlan, fetchPlanWithMenuShifts } from '../utils/planShiftUtils';
import {
  fetchShiftClosing,
  postShiftClosingDraft,
  postShiftClosingSubmit,
} from './shiftClosingApi';
import {
  DISPOSITION_OPTIONS,
  buildShiftClosingPayload,
  calculateRowMetrics,
  calculateShiftClosingSummary,
  hasEnteredClosingQty,
  normalizeShiftClosingItem,
  validateShiftClosing,
} from './shiftClosingCalc';
import LeftoverTransferModal from '../leftover-transfer/LeftoverTransferModal';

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

const getTodayDateString = () => {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '—';
  const str = String(dateStr).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return str;
};

export const ShiftClosingForm = ({ userId: propUserId }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state || null;

  const initialPlanId = Number(
    routeState?.productionPlanId ||
      routeState?.prefetchedData?.productionPlanId ||
      0
  );
  const initialMealTypeId = Number(
    routeState?.mealTypeId ||
      routeState?.prefetchedData?.mealTypeId ||
      0
  );
  const initialOrgId = Number(
    routeState?.organizationId ||
      routeState?.prefetchedData?.organizationId ||
      0
  );
  const initialSubOutletId = Number(
    routeState?.subOutletId ||
      routeState?.prefetchedData?.subOutletId ||
      0
  );

  const [selectedPlanId, setSelectedPlanId] = useState(
    initialPlanId > 0 ? String(initialPlanId) : ''
  );
  const [selectedMealTypeId, setSelectedMealTypeId] = useState(
    initialMealTypeId > 0 ? String(initialMealTypeId) : ''
  );

  // Plan & Shift dropdown catalogs (matching PreparationWasteEntry)
  const [productionPlans, setProductionPlans] = useState([]);
  const [mealTypes, setMealTypes] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [planDetails, setPlanDetails] = useState(null);
  const [execRowsByPlanId, setExecRowsByPlanId] = useState({});
  const [loadingPlanShifts, setLoadingPlanShifts] = useState(false);

  const effectiveUserId = Number(propUserId || getUserIdFromToken() || 1);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [submitFailureNotice, setSubmitFailureNotice] = useState(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [headerInfo, setHeaderInfo] = useState({
    id: Number(routeState?.id || routeState?.prefetchedData?.id || 0),
    shiftClosingId: Number(
      routeState?.shiftClosingId || routeState?.prefetchedData?.shiftClosingId || 0
    ),
    productionPlanId: initialPlanId,
    mealTypeId: initialMealTypeId,
    organizationId: initialOrgId,
    subOutletId: initialSubOutletId,
    planCode: routeState?.planCode || routeState?.prefetchedData?.planCode || '',
    mealTypeName:
      routeState?.mealTypeName || routeState?.prefetchedData?.mealTypeName || '',
    organizationName:
      routeState?.organizationName ||
      routeState?.prefetchedData?.organizationName ||
      '',
    subOutletName:
      routeState?.subOutletName || routeState?.prefetchedData?.subOutletName || '',
    productionDate: routeState?.prefetchedData?.productionDate || '',
    expectedPlannedPax: null,
    status: 'DRAFT',
  });

  const [closingDate, setClosingDate] = useState(getTodayDateString());
  const [pax, setPax] = useState({
    regularPaidPax: '',
    visitorPaidPax: '',
    unpaidPax: '',
    staffPax: '',
  });
  const [items, setItems] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [itemErrors, setItemErrors] = useState({});
  const [openRemarksKeys, setOpenRemarksKeys] = useState({});
  const [expandedDishKeys, setExpandedDishKeys] = useState({});
  const [finishedFoodStock, setFinishedFoodStock] = useState([]);
  const [loadingFinishedFood, setLoadingFinishedFood] = useState(false);
  const [selectedFinishedFoodByRow, setSelectedFinishedFoodByRow] = useState({});

  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferModalItems, setTransferModalItems] = useState([]);
  const [lastCreatedTransfer, setLastCreatedTransfer] = useState(null);

  const initialSnapshotRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const planShiftFetchSeqRef = useRef(0);
  const consumedPrefetchRef = useRef(false);
  const lastLoadedKeyRef = useRef('');
  const idsRef = useRef({
    id: Number(routeState?.id || routeState?.prefetchedData?.id || 0),
    shiftClosingId: Number(
      routeState?.shiftClosingId || routeState?.prefetchedData?.shiftClosingId || 0
    ),
    productionPlanId: initialPlanId,
    mealTypeId: initialMealTypeId,
    organizationId: initialOrgId,
    subOutletId: initialSubOutletId,
  });

  const context = useMemo(
    () => ({
      id: Number(idsRef.current.id || 0),
      shiftClosingId: Number(idsRef.current.shiftClosingId || 0),
      productionPlanId: Number(selectedPlanId || headerInfo.productionPlanId || 0),
      mealTypeId: Number(selectedMealTypeId || headerInfo.mealTypeId || 0),
      organizationId: Number(headerInfo.organizationId || initialOrgId || 0),
      subOutletId: Number(headerInfo.subOutletId ?? initialSubOutletId ?? 0),
    }),
    [
      selectedPlanId,
      selectedMealTypeId,
      headerInfo.productionPlanId,
      headerInfo.mealTypeId,
      headerInfo.organizationId,
      headerInfo.subOutletId,
      initialOrgId,
      initialSubOutletId,
    ]
  );

  const buildSnapshot = (snapDate, snapPax, snapItems, snapRemarks) => {
    return JSON.stringify({
      closingDate: snapDate,
      pax: snapPax,
      remarks: snapRemarks,
      items: snapItems.map((it) => ({
        localKey: it.localKey,
        batchNumber: it.batchNumber,
        actualQty: it.actualQty,
        closingQty: it.closingQty,
        disposition: it.disposition,
        remarks: it.remarks,
      })),
    });
  };

  const applyResponse = useCallback(
    (data) => {
      if (!data || typeof data !== 'object') return;
      const statusNorm = String(data.status || 'DRAFT').toUpperCase();
      const prodDate = data.productionDate || '';
      const resolvedClosingDate =
        data.closingDate || prodDate || getTodayDateString();
      const resolvedId = Number(
        data.id ?? data.shiftClosingId ?? idsRef.current.id ?? context.id ?? 0
      );
      const resolvedShiftClosingId = Number(
        data.shiftClosingId ??
          data.id ??
          idsRef.current.shiftClosingId ??
          context.shiftClosingId ??
          0
      );
      const resolvedPlanId = Number(
        data.productionPlanId || idsRef.current.productionPlanId || context.productionPlanId || 0
      );
      const resolvedMealTypeId = Number(
        data.mealTypeId || idsRef.current.mealTypeId || context.mealTypeId || 0
      );
      const resolvedOrgId = Number(
        data.organizationId || idsRef.current.organizationId || context.organizationId || 0
      );
      const resolvedSubOutletId = Number(
        data.subOutletId ?? idsRef.current.subOutletId ?? context.subOutletId ?? 0
      );
      const isUnsavedRecord = resolvedId <= 0 && resolvedShiftClosingId <= 0;

      idsRef.current = {
        id: resolvedId,
        shiftClosingId: resolvedShiftClosingId,
        productionPlanId: resolvedPlanId,
        mealTypeId: resolvedMealTypeId,
        organizationId: resolvedOrgId,
        subOutletId: resolvedSubOutletId,
      };
      if (resolvedPlanId > 0) {
        setSelectedPlanId((prev) => (prev === String(resolvedPlanId) ? prev : String(resolvedPlanId)));
      }
      if (resolvedMealTypeId > 0) {
        setSelectedMealTypeId((prev) =>
          prev === String(resolvedMealTypeId) ? prev : String(resolvedMealTypeId)
        );
      }
      if (resolvedPlanId > 0 && resolvedMealTypeId > 0) {
        lastLoadedKeyRef.current = `${resolvedPlanId}-${resolvedMealTypeId}`;
      }

      const uPax = data.universalPax || {};
      const expectedPlannedPax =
        uPax.expectedPlannedPax ?? data.expectedPlannedPax ?? null;

      setHeaderInfo({
        id: resolvedId,
        shiftClosingId: resolvedShiftClosingId,
        productionPlanId: resolvedPlanId,
        mealTypeId: resolvedMealTypeId,
        organizationId: resolvedOrgId,
        subOutletId: resolvedSubOutletId,
        planCode:
          data.planCode ||
          routeState?.planCode ||
          (resolvedPlanId ? `PP-${resolvedPlanId}` : ''),
        mealTypeName:
          data.mealTypeName ||
          routeState?.mealTypeName ||
          (resolvedMealTypeId ? `Meal #${resolvedMealTypeId}` : ''),
        organizationName:
          data.organizationName ||
          routeState?.organizationName ||
          `Org #${resolvedOrgId}`,
        subOutletName:
          data.subOutletName ||
          routeState?.subOutletName ||
          (resolvedSubOutletId ? `Outlet #${resolvedSubOutletId}` : ''),
        productionDate: prodDate,
        expectedPlannedPax,
        status: statusNorm,
      });

      const formatPaxInput = (val) => {
        if (val === undefined || val === null) return '';
        if (isUnsavedRecord && Number(val) === 0) return '';
        return String(val);
      };

      const nextPax = {
        regularPaidPax: formatPaxInput(uPax.regularPaidPax ?? data.regularPaidPax),
        visitorPaidPax: formatPaxInput(uPax.visitorPaidPax ?? data.visitorPaidPax),
        unpaidPax: formatPaxInput(uPax.unpaidPax ?? data.unpaidPax),
        staffPax: formatPaxInput(uPax.staffPax ?? data.staffPax),
      };

      const rawItems = Array.isArray(data.items) ? data.items : [];
      const mappedItems = rawItems.map((it, idx) =>
        normalizeShiftClosingItem(it, idx, { isUnsavedRecord })
      );
      const nextRemarks = data.remarks ?? '';

      setClosingDate(resolvedClosingDate);
      setPax(nextPax);
      setItems(mappedItems);
      setRemarks(nextRemarks);
      setItemErrors({});
      setOpenRemarksKeys({});
      setSubmitFailureNotice(null);

      initialSnapshotRef.current = buildSnapshot(
        resolvedClosingDate,
        nextPax,
        mappedItems,
        nextRemarks
      );
    },
    [
      context.id,
      context.shiftClosingId,
      context.productionPlanId,
      context.mealTypeId,
      context.organizationId,
      context.subOutletId,
      routeState?.planCode,
      routeState?.mealTypeName,
      routeState?.organizationName,
      routeState?.subOutletName,
    ]
  );

  // Load Production Plans & Master Meal Types (matching PreparationWasteEntry)
  useEffect(() => {
    let isMounted = true;
    const loadDropdowns = async () => {
      setLoadingPlans(true);
      try {
        const [mtRes, execRes] = await Promise.all([
          getAllMealTypes(),
          getAllProductionExecutions({
            page: 0,
            size: 100,
            sortBy: 'createdAt',
            sortDirection: 'DESC',
          }).catch(() => null),
        ]);

        if (!isMounted) return;

        const mtData = mtRes?.data?.data ?? mtRes?.data ?? [];
        const mtList = Array.isArray(mtData) ? mtData : mtData?.items || [];
        setMealTypes(mtList);

        const execData = execRes?.data?.data ?? execRes?.data ?? {};
        const execRows = Array.isArray(execData.content)
          ? execData.content
          : Array.isArray(execData.items)
            ? execData.items
            : Array.isArray(execData)
              ? execData
              : [];

        const groupedRows = {};
        execRows.forEach((row) => {
          const pid = Number(row?.productionPlanId ?? row?.id ?? 0);
          if (pid > 0) {
            if (!groupedRows[pid]) groupedRows[pid] = [];
            groupedRows[pid].push(row);
          }
        });
        setExecRowsByPlanId(groupedRows);

        const catalog = extractPlanCatalog(execRows, mtList);

        if (initialPlanId > 0 && !catalog.some((p) => Number(p.id) === initialPlanId)) {
          catalog.unshift({
            id: initialPlanId,
            planCode:
              routeState?.planCode ||
              routeState?.prefetchedData?.planCode ||
              `PP-${initialPlanId}`,
            productionDate: routeState?.prefetchedData?.productionDate || '',
            kitchenName:
              routeState?.subOutletName ||
              routeState?.organizationName ||
              '—',
            organizationName: routeState?.organizationName || '',
            meals: [],
            hasSpecificMeals: false,
          });
        }

        setProductionPlans(catalog);
      } catch (err) {
        console.error('Failed to load production plans or meal types:', err);
      } finally {
        if (isMounted) setLoadingPlans(false);
      }
    };
    loadDropdowns();
    return () => {
      isMounted = false;
    };
  }, [initialPlanId, routeState]);

  // Fetch Production Plan & linked Menu Plan shifts whenever selectedPlanId changes
  useEffect(() => {
    const planNum = Number(selectedPlanId || 0);
    if (!planNum) {
      setPlanDetails(null);
      setLoadingPlanShifts(false);
      return;
    }

    const seq = ++planShiftFetchSeqRef.current;
    let isMounted = true;
    setLoadingPlanShifts(true);

    fetchPlanWithMenuShifts(planNum)
      .then((planData) => {
        if (!isMounted || seq !== planShiftFetchSeqRef.current) return;
        setPlanDetails(planData);
        if (planData && typeof planData === 'object') {
          setHeaderInfo((prev) => {
            if (Number(prev.productionPlanId) !== planNum && Number(selectedPlanId) !== planNum) {
              return prev;
            }
            return {
              ...prev,
              productionPlanId: planNum,
              planCode: prev.planCode || planData.planCode || `PP-${planNum}`,
              productionDate: prev.productionDate || planData.productionDate || '',
              organizationId:
                Number(prev.organizationId) > 0
                  ? prev.organizationId
                  : Number(planData.organizationId || planData.outletId || 0),
              organizationName:
                prev.organizationName || planData.organizationName || '',
              subOutletId:
                Number(prev.subOutletId) > 0
                  ? prev.subOutletId
                  : Number(planData.subOutletId || 0),
              subOutletName:
                prev.subOutletName ||
                planData.subOutletName ||
                planData.kitchenLocationName ||
                '',
            };
          });
        }
      })
      .catch((err) => {
        if (isMounted && seq === planShiftFetchSeqRef.current) {
          console.warn('Failed to load production plan shifts in ShiftClosingForm:', err);
          setPlanDetails(null);
        }
      })
      .finally(() => {
        if (isMounted && seq === planShiftFetchSeqRef.current) {
          setLoadingPlanShifts(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [selectedPlanId]);

  const productionPlanOptions = useMemo(
    () =>
      productionPlans.map((plan) => {
        const parts = [plan.planCode];
        if (plan.productionDate) parts.push(`(${plan.productionDate})`);
        if (plan.kitchenName && plan.kitchenName !== '—') parts.push(`- ${plan.kitchenName}`);
        return {
          value: String(plan.id),
          label: parts.join(' '),
        };
      }),
    [productionPlans]
  );

  const availableMealTypes = useMemo(() => {
    const planNum = Number(selectedPlanId || 0);
    if (!planNum) return [];

    const matchingExecRows = execRowsByPlanId[planNum] || [];
    const authoritative = extractMealTypesForPlan(
      [planDetails, ...matchingExecRows].filter(Boolean),
      mealTypes
    );
    if (authoritative.length > 0) {
      return authoritative;
    }

    if (initialPlanId === planNum) {
      return extractMealTypesForPlan(
        [routeState?.prefetchedData, routeState].filter(Boolean),
        mealTypes
      );
    }
    return [];
  }, [selectedPlanId, planDetails, execRowsByPlanId, mealTypes, initialPlanId, routeState]);

  const mealTypeOptions = useMemo(
    () =>
      availableMealTypes.map((mt) => ({
        value: String(mt.id),
        label: mt.name || `Meal #${mt.id}`,
      })),
    [availableMealTypes]
  );

  useEffect(() => {
    if (!selectedPlanId) {
      if (selectedMealTypeId) setSelectedMealTypeId('');
      return;
    }
    if (loadingPlanShifts) return;

    if (availableMealTypes.length > 0) {
      const stillValid = availableMealTypes.some(
        (mt) => String(mt.id) === String(selectedMealTypeId)
      );
      if (!stillValid) {
        setSelectedMealTypeId(String(availableMealTypes[0].id));
      }
    } else if (selectedMealTypeId) {
      setSelectedMealTypeId('');
    }
  }, [availableMealTypes, loadingPlanShifts, selectedMealTypeId, selectedPlanId]);

  const handleProductionPlanChange = (e) => {
    const nextId = String(e?.target?.value ?? e?.value ?? '');
    const nextPlanNum = Number(nextId || 0);
    setSelectedPlanId(nextId);
    setError(null);
    setSubmitFailureNotice(null);
    lastLoadedKeyRef.current = '';

    const selectedPlan = productionPlans.find((p) => String(p.id) === nextId);
    const firstExec = execRowsByPlanId[nextPlanNum]?.[0] || {};

    let nextMealId = '';
    if (selectedPlan?.hasSpecificMeals && selectedPlan.meals?.length > 0) {
      const currentValid = selectedPlan.meals.some(
        (m) => String(m.mealTypeId) === String(selectedMealTypeId)
      );
      nextMealId = currentValid
        ? selectedMealTypeId
        : String(selectedPlan.meals[0].mealTypeId);
    }
    setSelectedMealTypeId(nextMealId);

    const nextOrgId = Number(
      firstExec.organizationId ||
        firstExec.orgId ||
        (nextPlanNum === initialPlanId ? initialOrgId : 0) ||
        getOrgIdFromToken() ||
        0
    );
    const nextSubOutletId = Number(
      firstExec.subOutletId ||
        (nextPlanNum === initialPlanId ? initialSubOutletId : 0) ||
        0
    );

    idsRef.current = {
      id: 0,
      shiftClosingId: 0,
      productionPlanId: nextPlanNum,
      mealTypeId: Number(nextMealId || 0),
      organizationId: nextOrgId,
      subOutletId: nextSubOutletId,
    };

    setItems([]);
    setPax({
      regularPaidPax: '',
      visitorPaidPax: '',
      unpaidPax: '',
      staffPax: '',
    });
    setRemarks('');
    initialSnapshotRef.current = null;

    setHeaderInfo({
      id: 0,
      shiftClosingId: 0,
      productionPlanId: nextPlanNum,
      mealTypeId: Number(nextMealId || 0),
      organizationId: nextOrgId,
      subOutletId: nextSubOutletId,
      planCode: selectedPlan?.planCode || (nextPlanNum ? `PP-${nextPlanNum}` : ''),
      mealTypeName: '',
      organizationName:
        selectedPlan?.organizationName || firstExec.organizationName || '',
      subOutletName:
        firstExec.subOutletName ||
        (selectedPlan?.kitchenName && selectedPlan.kitchenName !== '—'
          ? selectedPlan.kitchenName
          : ''),
      productionDate: selectedPlan?.productionDate || '',
      expectedPlannedPax: null,
      status: 'DRAFT',
    });
  };

  const handleMealTypeChange = (e) => {
    const nextMealId = String(e?.target?.value ?? e?.value ?? '');
    const mealNum = Number(nextMealId || 0);
    const planNum = Number(selectedPlanId || 0);
    setSelectedMealTypeId(nextMealId);
    setError(null);
    setSubmitFailureNotice(null);
    lastLoadedKeyRef.current = '';

    const matchedMt = availableMealTypes.find((mt) => String(mt.id) === nextMealId);
    const firstExec = execRowsByPlanId[planNum]?.[0] || {};
    const resolvedOrgId = Number(
      planDetails?.organizationId ||
        planDetails?.outletId ||
        headerInfo.organizationId ||
        firstExec.organizationId ||
        getOrgIdFromToken() ||
        0
    );
    const resolvedSubOutletId = Number(
      planDetails?.subOutletId ?? headerInfo.subOutletId ?? firstExec.subOutletId ?? 0
    );

    idsRef.current = {
      id: 0,
      shiftClosingId: 0,
      productionPlanId: planNum,
      mealTypeId: mealNum,
      organizationId: resolvedOrgId,
      subOutletId: resolvedSubOutletId,
    };

    setHeaderInfo((prev) => ({
      ...prev,
      id: 0,
      shiftClosingId: 0,
      mealTypeId: mealNum,
      mealTypeName: matchedMt?.name || '',
    }));
  };

  const loadShiftClosing = useCallback(
    async (overrides) => {
      const seq = ++fetchSeqRef.current;
      const safeOverrides =
        overrides &&
        typeof overrides === 'object' &&
        !('nativeEvent' in overrides)
          ? overrides
          : {};

      const targetPlanId = Number(
        safeOverrides.productionPlanId ??
          idsRef.current.productionPlanId ??
          selectedPlanId ??
          0
      );
      const targetMealTypeId = Number(
        safeOverrides.mealTypeId ??
          idsRef.current.mealTypeId ??
          selectedMealTypeId ??
          0
      );
      const firstExec = execRowsByPlanId[targetPlanId]?.[0] || {};
      const targetOrgId = Number(
        safeOverrides.organizationId ||
          idsRef.current.organizationId ||
          planDetails?.organizationId ||
          planDetails?.outletId ||
          firstExec.organizationId ||
          getOrgIdFromToken() ||
          0
      );
      const targetSubOutletId = Number(
        safeOverrides.subOutletId ??
          idsRef.current.subOutletId ??
          planDetails?.subOutletId ??
          firstExec.subOutletId ??
          0
      );

      if (!targetPlanId || !targetMealTypeId) return;

      lastLoadedKeyRef.current = `${targetPlanId}-${targetMealTypeId}`;
      setLoading(true);
      setError(null);

      try {
        const res = await fetchShiftClosing({
          ...context,
          ...idsRef.current,
          ...safeOverrides,
          productionPlanId: targetPlanId,
          mealTypeId: targetMealTypeId,
          organizationId: targetOrgId,
          subOutletId: targetSubOutletId,
        });
        if (seq !== fetchSeqRef.current) return;

        if (!isApiSuccess(res)) {
          setError(getApiMessage(res, null, 'Failed to load shift closing data.'));
          return;
        }

        const data = res?.data?.data ?? res?.data ?? {};
        applyResponse(data);
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        console.error('Failed to fetch shift closing:', err);
        setError(getApiMessage(null, err, 'Failed to load shift closing data.'));
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [
      context,
      selectedPlanId,
      selectedMealTypeId,
      execRowsByPlanId,
      planDetails,
      applyResponse,
    ]
  );

  useEffect(() => {
    if (routeState?.prefetchedData && !consumedPrefetchRef.current) {
      consumedPrefetchRef.current = true;
      applyResponse(routeState.prefetchedData);
      return;
    }

    const planNum = Number(selectedPlanId || 0);
    const mealNum = Number(selectedMealTypeId || 0);
    if (!planNum || !mealNum) return;
    if (loadingPlanShifts && planNum !== initialPlanId) return;

    const key = `${planNum}-${mealNum}`;
    if (lastLoadedKeyRef.current === key) return;

    loadShiftClosing({
      productionPlanId: planNum,
      mealTypeId: mealNum,
    });
  }, [
    routeState?.prefetchedData,
    selectedPlanId,
    selectedMealTypeId,
    loadingPlanShifts,
    initialPlanId,
    applyResponse,
    loadShiftClosing,
  ]);

  const isClosed = headerInfo.status === 'CLOSED';

  const resolvedStockOrgId = Number(
    headerInfo.organizationId ||
      context.organizationId ||
      planDetails?.organizationId ||
      planDetails?.outletId ||
      getOrgIdFromToken() ||
      0
  );
  const resolvedStockSubOutletId = Number(
    headerInfo.subOutletId ?? context.subOutletId ?? planDetails?.subOutletId ?? 0
  );
  const resolvedStockBrandId = Number(
    planDetails?.brandId || 0
  );

  // Fetch FINISHED_FOOD current stock list per batch from getCurrentStockListGet
  useEffect(() => {
    if (isClosed || !resolvedStockOrgId) {
      setFinishedFoodStock([]);
      return;
    }
    let isMounted = true;
    const loadFinishedFood = async () => {
      setLoadingFinishedFood(true);
      try {
        const params = {
          itemType: 'FINISHED_FOOD',
          organizationId: resolvedStockOrgId,
        };
        if (resolvedStockSubOutletId > 0) params.subOutletId = resolvedStockSubOutletId;
        if (resolvedStockBrandId > 0) params.brandId = resolvedStockBrandId;

        const res = await getCurrentStockListGet(params);
        if (!isMounted) return;

        const { list } = extractCurrentStockResponse(res);
        const baseRows = list
          .map((raw, idx) => normalizeCurrentStockRow(raw, idx, 'FINISHED_FOOD'))
          .filter((r) => r.itemId > 0);
        const expanded = expandStockRowsByBatch(baseRows);
        const positiveOnly = expanded.filter((r) => Number(r.currentStock) > 0);
        const sourceRows = positiveOnly.length > 0 ? positiveOnly : baseRows;

        const mapped = sourceRows
          .map((r, idx) => ({
            stockKey: `${Number(r.kitchenMenuItemId || r.itemId)}-${r.batchNumber || 'nobatch'}-${r.sourceStockBatchId || idx}`,
            kitchenMenuItemId: Number(r.kitchenMenuItemId || r.itemId),
            itemName: r.itemName,
            batchNumber: r.batchNumber || '',
            currentStock: Number(r.currentStock || 0),
            unitId: Number(r.unitId || 0),
            uomSymbol: r.uomSymbol || 'kg',
          }))
          .sort((a, b) => String(a.itemName).localeCompare(String(b.itemName)));

        setFinishedFoodStock(mapped);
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
  }, [isClosed, resolvedStockOrgId, resolvedStockSubOutletId, resolvedStockBrandId]);

  const finishedFoodOptions = useMemo(() => {
    const addedSet = new Set(
      items.map(
        (it) =>
          `${Number(it.kitchenMenuItemId || 0)}-${String(it.batchNumber || '').trim()}`
      )
    );
    return finishedFoodStock
      .filter(
        (ff) =>
          !addedSet.has(
            `${Number(ff.kitchenMenuItemId || 0)}-${String(ff.batchNumber || '').trim()}`
          )
      )
      .map((ff) => ({
        value: ff.stockKey,
        label: `${ff.itemName}${ff.batchNumber ? ` (${ff.batchNumber})` : ''} — Avail: ${ff.currentStock} ${ff.uomSymbol}`,
      }));
  }, [finishedFoodStock, items]);

  const isDirty = useMemo(() => {
    if (isClosed || !initialSnapshotRef.current) return false;
    return (
      initialSnapshotRef.current !==
      buildSnapshot(closingDate, pax, items, remarks)
    );
  }, [isClosed, closingDate, pax, items, remarks]);

  // Warn on browser refresh / tab close when unsaved changes exist
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const summary = useMemo(
    () => calculateShiftClosingSummary(items, pax),
    [items, pax]
  );

  const wastageWriteOffItems = useMemo(
    () =>
      items.filter(
        (it) =>
          hasEnteredClosingQty(it.closingQty) &&
          Number(it.closingQty) > 0 &&
          String(it.disposition || '').toUpperCase() === 'WASTAGE'
      ),
    [items]
  );

  const reuseItems = useMemo(
    () =>
      items.filter(
        (it) =>
          hasEnteredClosingQty(it.closingQty) &&
          Number(it.closingQty) > 0 &&
          String(it.disposition || '').toUpperCase() === 'REUSE'
      ),
    [items]
  );

  const handlePaxChange = (field, value) => {
    if (isClosed) return;
    if (value !== '' && !/^\d*$/.test(value)) return;
    setPax((prev) => ({ ...prev, [field]: value }));
  };

  const handleClosingQtyChange = (localKey, value) => {
    if (isClosed) return;
    if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;

    setItems((prev) =>
      prev.map((row) => {
        if (row.localKey !== localKey) return row;
        const { consumedQty, consumptionPct } = calculateRowMetrics(row.actualQty, value);
        const clearDisposition = value === '' || Number(value) === 0;
        return {
          ...row,
          closingQty: value,
          consumedQty,
          consumptionPct,
          ...(clearDisposition ? { disposition: '' } : {}),
        };
      })
    );
    setItemErrors((prev) => {
      if (!prev[localKey]) return prev;
      const next = { ...prev };
      delete next[localKey];
      return next;
    });
  };

  const handleDispositionChange = (localKey, value) => {
    if (isClosed) return;
    setItems((prev) =>
      prev.map((row) =>
        row.localKey === localKey ? { ...row, disposition: value } : row
      )
    );
    setItemErrors((prev) => {
      if (!prev[localKey]) return prev;
      const next = { ...prev };
      delete next[localKey];
      return next;
    });
  };

  const handleItemRemarksChange = (localKey, value) => {
    if (isClosed) return;
    setItems((prev) =>
      prev.map((row) =>
        row.localKey === localKey ? { ...row, remarks: value } : row
      )
    );
  };

  const toggleItemRemarks = (localKey) => {
    setOpenRemarksKeys((prev) => ({
      ...prev,
      [localKey]: !prev[localKey],
    }));
  };

  const toggleDishExpand = (localKey) => {
    setExpandedDishKeys((prev) => ({
      ...prev,
      [localKey]: !prev[localKey],
    }));
  };

  const handleAddFinishedFoodForRow = (parentLocalKey) => {
    if (isClosed) return;
    const selectedKey = selectedFinishedFoodByRow[parentLocalKey];
    if (!selectedKey) {
      notify.warning('Please select a finished food item to add.');
      return;
    }
    const stockItem = finishedFoodStock.find((ff) => ff.stockKey === selectedKey);
    if (!stockItem) return;

    const alreadyAdded = items.some(
      (it) =>
        Number(it.kitchenMenuItemId) === Number(stockItem.kitchenMenuItemId) &&
        String(it.batchNumber || '').trim() === String(stockItem.batchNumber || '').trim()
    );
    if (alreadyAdded) {
      notify.info(`"${stockItem.itemName}" is already in this shift closing list.`);
      return;
    }

    const defaultActualQty = Number(stockItem.currentStock) > 0 ? Number(stockItem.currentStock) : 0;
    const newEntry = {
      localKey: `finished-${stockItem.kitchenMenuItemId}-${stockItem.batchNumber || 'nobatch'}-${Date.now()}`,
      parentLocalKey,
      id: 0,
      allocationId: 0,
      productionPlanItemId: 0,
      kitchenMenuItemId: Number(stockItem.kitchenMenuItemId || 0),
      recipeName: stockItem.itemName,
      batchNumber: stockItem.batchNumber || '',
      uom: stockItem.uomSymbol || 'kg',
      unitId: Number(stockItem.unitId || 0),
      actualQty: defaultActualQty,
      closingQty: '',
      consumedQty: null,
      consumptionPct: null,
      disposition: '',
      remarks: '',
      isAddedFinishedFood: true,
    };

    setItems((prev) => {
      const parentIdx = prev.findIndex((it) => it.localKey === parentLocalKey);
      if (parentIdx === -1) return [...prev, newEntry];
      let insertIdx = parentIdx + 1;
      while (insertIdx < prev.length && prev[insertIdx].parentLocalKey === parentLocalKey) {
        insertIdx += 1;
      }
      const next = [...prev];
      next.splice(insertIdx, 0, newEntry);
      return next;
    });
    setSelectedFinishedFoodByRow((prev) => ({ ...prev, [parentLocalKey]: '' }));
  };

  const handleBatchNumberChange = (localKey, value) => {
    if (isClosed) return;
    setItems((prev) =>
      prev.map((row) =>
        row.localKey === localKey ? { ...row, batchNumber: value } : row
      )
    );
  };

  const handleActualQtyChange = (localKey, value) => {
    if (isClosed) return;
    if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;

    setItems((prev) =>
      prev.map((row) => {
        if (row.localKey !== localKey) return row;
        const { consumedQty, consumptionPct } = calculateRowMetrics(
          value,
          row.closingQty
        );
        return {
          ...row,
          actualQty: value,
          consumedQty,
          consumptionPct,
        };
      })
    );
    setItemErrors((prev) => {
      if (!prev[localKey]) return prev;
      const next = { ...prev };
      delete next[localKey];
      return next;
    });
  };

  const handleRemoveAddedItem = (localKey) => {
    if (isClosed) return;
    setItems((prev) => prev.filter((row) => row.localKey !== localKey));
    setItemErrors((prev) => {
      if (!prev[localKey]) return prev;
      const next = { ...prev };
      delete next[localKey];
      return next;
    });
  };

  const handleSaveDraft = async () => {
    if (isClosed || savingDraft || submitting || items.length === 0) return;

    const validation = validateShiftClosing(items, pax, false);
    setItemErrors(validation.itemErrors);
    if (!validation.valid) {
      notify.error(validation.errors[0]);
      return;
    }

    setSavingDraft(true);
    setSubmitFailureNotice(null);
    try {
      const payload = buildShiftClosingPayload({
        id: headerInfo.id,
        shiftClosingId: headerInfo.shiftClosingId,
        context: {
          productionPlanId: headerInfo.productionPlanId || context.productionPlanId,
          mealTypeId: headerInfo.mealTypeId || context.mealTypeId,
          organizationId: headerInfo.organizationId || context.organizationId,
          subOutletId: headerInfo.subOutletId ?? context.subOutletId,
        },
        closingDate,
        userId: effectiveUserId,
        expectedPlannedPax: headerInfo.expectedPlannedPax,
        remarks,
        pax,
        items,
      });

      const res = await postShiftClosingDraft(payload);
      if (!isApiSuccess(res)) {
        notify.error(getApiMessage(res, null, 'Failed to save shift closing draft.'));
        return;
      }

      const savedData = res?.data?.data ?? res?.data ?? {};
      const nextId = Number(savedData?.id ?? headerInfo.id ?? 0);
      const nextShiftClosingId = Number(
        savedData?.shiftClosingId ?? savedData?.id ?? headerInfo.shiftClosingId ?? 0
      );

      notify.success(getApiMessage(res, null, 'Shift closing draft saved.'));
      await loadShiftClosing({ id: nextId, shiftClosingId: nextShiftClosingId });
    } catch (err) {
      console.error('Failed to save shift closing draft:', err);
      notify.error(getApiMessage(null, err, 'Failed to save shift closing draft.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const handleRequestCloseShift = () => {
    if (isClosed || savingDraft || submitting || items.length === 0) return;

    const validation = validateShiftClosing(items, pax, true);
    setItemErrors(validation.itemErrors);
    if (!validation.valid) {
      notify.error(validation.errors[0]);
      return;
    }

    setShowCloseConfirm(true);
  };

  const handleConfirmCloseShift = async () => {
    if (isClosed || submitting) return;

    setSubmitting(true);
    setSubmitFailureNotice(null);
    try {
      const payload = buildShiftClosingPayload({
        id: headerInfo.id,
        shiftClosingId: headerInfo.shiftClosingId,
        context: {
          productionPlanId: headerInfo.productionPlanId || context.productionPlanId,
          mealTypeId: headerInfo.mealTypeId || context.mealTypeId,
          organizationId: headerInfo.organizationId || context.organizationId,
          subOutletId: headerInfo.subOutletId ?? context.subOutletId,
        },
        closingDate,
        userId: effectiveUserId,
        expectedPlannedPax: headerInfo.expectedPlannedPax,
        remarks,
        pax,
        items,
      });

      const res = await postShiftClosingSubmit(payload);
      if (!isApiSuccess(res)) {
        const msg = getApiMessage(res, null, 'Failed to close shift.');
        setShowCloseConfirm(false);
        setSubmitFailureNotice(
          `${msg} Please reload and check the current shift status before retrying.`
        );
        notify.error(msg);
        return;
      }

      const submittedData = res?.data?.data ?? res?.data ?? {};
      const nextId = Number(submittedData?.id ?? headerInfo.id ?? 0);
      const nextShiftClosingId = Number(
        submittedData?.shiftClosingId ??
          submittedData?.id ??
          headerInfo.shiftClosingId ??
          0
      );

      setShowCloseConfirm(false);
      notify.success(getApiMessage(res, null, 'Shift closed successfully!'));
      await loadShiftClosing({ id: nextId, shiftClosingId: nextShiftClosingId });
    } catch (err) {
      console.error('Failed to close shift:', err);
      const msg = getApiMessage(null, err, 'Failed to close shift.');
      setShowCloseConfirm(false);
      setSubmitFailureNotice(
        `${msg} Please reload and check the current shift status before retrying.`
      );
      notify.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackClick = () => {
    if (isDirty) {
      setShowLeaveConfirm(true);
      return;
    }
    navigate('/production/shift-closing');
  };

  const actionsDisabled =
    savingDraft ||
    submitting ||
    items.length === 0 ||
    !selectedPlanId ||
    !selectedMealTypeId;

  return (
    <Container>
      <div className="space-y-6 pb-16 pt-2">
        <PageHeader
          title={
            <div className="flex items-center gap-2.5 flex-wrap">
              <span>
                Shift Closing{headerInfo.planCode ? ` (${headerInfo.planCode})` : ''}
              </span>
              <StatusBadge status={headerInfo.status || 'DRAFT'} />
            </div>
          }
          description=""
          actions={
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => loadShiftClosing()}
                disabled={loading || !selectedPlanId || !selectedMealTypeId}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                Reload
              </button>
              <button
                type="button"
                onClick={handleBackClick}
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to List
              </button>
            </div>
          }
        />

        <PageErrorAlert
          error={error}
          onRetry={() => loadShiftClosing()}
          className="my-2"
        />

        {submitFailureNotice && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-800 font-semibold">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-rose-600" />
              <span>{submitFailureNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => loadShiftClosing()}
              className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 transition cursor-pointer shrink-0"
            >
              Reload Status
            </button>
          </div>
        )}

        {isClosed && !loading && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs text-emerald-800 font-semibold">
            <div className="flex items-center gap-2.5">
              <Lock size={15} className="shrink-0 text-emerald-600" />
              <span>
                This shift closing record is CLOSED and locked in read-only mode.
              </span>
            </div>
            {reuseItems.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTransferModalItems(reuseItems);
                  setTransferModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer shrink-0"
              >
                <ArrowRightLeft size={13} />
                Transfer Leftover
              </button>
            )}
          </div>
        )}

        {lastCreatedTransfer?.id && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#084E92] font-semibold">
            <span>
              Leftover transfer{' '}
              <strong>{lastCreatedTransfer.transferCode || `#${lastCreatedTransfer.id}`}</strong>{' '}
              created ({lastCreatedTransfer.status}).
            </span>
            <button
              type="button"
              onClick={() =>
                navigate(`/inventory/stock-transfer-detail/${lastCreatedTransfer.id}`)
              }
              className="px-3 py-1 rounded-lg bg-white border border-blue-200 text-[#084E92] hover:bg-blue-100 transition cursor-pointer"
            >
              View Transfer
            </button>
          </div>
        )}

        {/* Header Context matching PreparationWasteEntry: single line with Production Plan, Production Date, Meal Type (by plan shift), and Outlet / Kitchen */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Production Plan <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                name="productionPlanId"
                value={selectedPlanId}
                onChange={handleProductionPlanChange}
                options={productionPlanOptions}
                placeholder={loadingPlans ? 'Loading plans...' : 'Select Production Plan'}
                loading={loadingPlans}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Production Date
              </label>
              <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800">
                {formatDisplayDate(headerInfo.productionDate)}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Meal Type <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                name="mealTypeId"
                value={selectedMealTypeId}
                onChange={handleMealTypeChange}
                options={mealTypeOptions}
                disabled={!selectedPlanId || loadingPlanShifts}
                placeholder={
                  !selectedPlanId
                    ? 'Select Plan First'
                    : loadingPlanShifts
                      ? 'Loading shifts...'
                      : mealTypeOptions.length === 0
                        ? 'No shifts available'
                        : 'Select Meal Type'
                }
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Kitchen
              </label>
              <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800 truncate">
                {headerInfo.organizationName && headerInfo.subOutletName
                  ? `${headerInfo.organizationName} ${headerInfo.subOutletName}`
                  : headerInfo.subOutletName || headerInfo.organizationName}
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="bg-white border border-[#E7EAF0] rounded-2xl py-20 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 size={18} className="animate-spin text-[#084E92]" />
            Loading shift closing details...
          </div>
        ) : (
          <>

            {/* Universal Pax Breakdown (no outer border container to avoid double borders) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users size={15} className="text-[#084E92]" />
                  <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                    Pax Breakdown
                  </h3>
                </div>
                <div className="flex items-center gap-4 text-xs font-semibold text-slate-600 flex-wrap">
                  {headerInfo.expectedPlannedPax !== null &&
                    headerInfo.expectedPlannedPax !== undefined && (
                      <span>
                        Expected Planned Pax:{' '}
                        <strong className="text-slate-900">
                          {headerInfo.expectedPlannedPax}
                        </strong>
                      </span>
                    )}
                  <span>
                    Total Actual Pax:{' '}
                    <span className="text-sm font-black text-[#084E92]">
                      {summary.totalActualPax}
                    </span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Regular Paid Pax
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={isClosed}
                    value={pax.regularPaidPax}
                    onChange={(e) => handlePaxChange('regularPaidPax', e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white disabled:bg-slate-50 disabled:text-slate-600 text-xs font-bold focus:border-[#084E92] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Visitor Paid Pax
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={isClosed}
                    value={pax.visitorPaidPax}
                    onChange={(e) => handlePaxChange('visitorPaidPax', e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white disabled:bg-slate-50 disabled:text-slate-600 text-xs font-bold focus:border-[#084E92] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Unpaid Pax
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={isClosed}
                    value={pax.unpaidPax}
                    onChange={(e) => handlePaxChange('unpaidPax', e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white disabled:bg-slate-50 disabled:text-slate-600 text-xs font-bold focus:border-[#084E92] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                    Staff Pax
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={isClosed}
                    value={pax.staffPax}
                    onChange={(e) => handlePaxChange('staffPax', e.target.value)}
                    placeholder="0"
                    className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white disabled:bg-slate-50 disabled:text-slate-600 text-xs font-bold focus:border-[#084E92] focus:outline-none"
                  />
                </div>
                <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-xl flex flex-col justify-center">
                  <span className="text-[10px] font-bold uppercase text-[#084E92]">
                    Total Actual Pax
                  </span>
                  <span className="text-lg font-black text-slate-900">
                    {summary.totalActualPax}
                  </span>
                </div>
              </div>
            </div>

            {/* Dish Leftover Table */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                    Transferred Dishes &amp; Leftovers
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#084E92] border border-blue-100">
                    {items.length} {items.length === 1 ? 'Dish' : 'Dishes'}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="bg-slate-50 border-b border-gray-100 text-[10px] font-bold uppercase text-slate-400 tracking-wider whitespace-nowrap">
                      <th className="py-3 px-4 whitespace-nowrap">Dish / Recipe</th>
                      <th className="py-3 px-4 whitespace-nowrap">Batch No.</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Actual Qty</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Consumed Qty</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Leftover Qty</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Consumption %</th>
                      <th className="py-3 px-4 whitespace-nowrap">Disposition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-xs text-slate-400">
                          {!selectedPlanId || !selectedMealTypeId
                            ? 'Select a Production Plan and Meal Type above to load shift closing details.'
                            : 'No transferred dishes found for this shift closing context.'}
                        </td>
                      </tr>
                    ) : (
                      items.map((row) => {
                        const rowErr = itemErrors[row.localKey];
                        const hasClosing = hasEnteredClosingQty(row.closingQty);
                        const closingNum = hasClosing ? Number(row.closingQty) : 0;
                        const isRemarksOpen = Boolean(openRemarksKeys[row.localKey]);
                        const hasRemarks = Boolean(row.remarks && String(row.remarks).trim());
                        const canExpandDish = !isClosed && !row.isAddedFinishedFood;
                        const isDishExpanded = canExpandDish && Boolean(expandedDishKeys[row.localKey]);

                        return (
                          <React.Fragment key={row.localKey}>
                          <tr className={`hover:bg-slate-50/50 transition ${row.isAddedFinishedFood ? 'bg-blue-50/15' : ''}`}>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {canExpandDish ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleDishExpand(row.localKey)}
                                    className="inline-flex items-center gap-1.5 text-left hover:text-[#084E92] cursor-pointer"
                                    title="Add finished food leftover for this dish"
                                  >
                                    <span className="font-bold text-gray-900">
                                      {row.recipeName}
                                    </span>
                                    <span className="text-[10px] font-medium text-[#084E92] whitespace-nowrap">
                                      {isDishExpanded ? '[-] Hide' : '[+] Leftover'}
                                    </span>
                                  </button>
                                ) : (
                                  <span className="font-bold text-gray-900">
                                    {row.recipeName}
                                  </span>
                                )}
                                {row.isAddedFinishedFood && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-50 text-[#084E92] border border-blue-100 shrink-0">
                                    Finished Food
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => toggleItemRemarks(row.localKey)}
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
                                {!isClosed && row.isAddedFinishedFood && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveAddedItem(row.localKey)}
                                    title="Remove finished food item"
                                    className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                              {isRemarksOpen && (
                                <div className="mt-1.5">
                                  <input
                                    type="text"
                                    disabled={isClosed}
                                    value={row.remarks}
                                    onChange={(e) =>
                                      handleItemRemarksChange(row.localKey, e.target.value)
                                    }
                                    placeholder="Item remarks..."
                                    className="w-56 h-8 px-2.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-50 text-xs text-gray-700 focus:border-[#084E92] focus:outline-none"
                                  />
                                </div>
                              )}
                            </td>

                            <td className="py-3 px-4 text-gray-600 font-medium whitespace-nowrap">
                              {!isClosed && row.isAddedFinishedFood ? (
                                <input
                                  type="text"
                                  value={row.batchNumber || ''}
                                  onChange={(e) =>
                                    handleBatchNumberChange(row.localKey, e.target.value)
                                  }
                                  placeholder="Batch No."
                                  className="w-28 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-gray-700 focus:border-[#084E92] focus:outline-none"
                                />
                              ) : (
                                row.batchNumber || '—'
                              )}
                            </td>

                            <td className="py-3 px-4 text-right font-semibold text-gray-800 whitespace-nowrap">
                              {!isClosed && row.isAddedFinishedFood ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={row.actualQty}
                                    onChange={(e) =>
                                      handleActualQtyChange(row.localKey, e.target.value)
                                    }
                                    placeholder="0.000"
                                    className="w-24 h-8 px-2 text-right rounded-lg border border-slate-200 focus:border-[#084E92] text-xs font-bold bg-white text-gray-900 focus:outline-none"
                                  />
                                  <span className="text-[11px] text-slate-500 font-semibold min-w-6 text-left">
                                    {row.uom}
                                  </span>
                                </div>
                              ) : (
                                `${Number(row.actualQty || 0).toFixed(3)} ${row.uom}`
                              )}
                            </td>

                            <td className="py-3 px-4 text-right font-bold text-emerald-700 whitespace-nowrap">
                              {row.consumedQty !== null
                                ? `${row.consumedQty.toFixed(3)} ${row.uom}`
                                : '—'}
                            </td>

                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex flex-col items-end">
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    disabled={isClosed}
                                    value={row.closingQty}
                                    onChange={(e) =>
                                      handleClosingQtyChange(row.localKey, e.target.value)
                                    }
                                    placeholder="0.000"
                                    className={`w-24 h-8 px-2 text-right rounded-lg border text-xs font-bold bg-white disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none ${
                                      rowErr
                                        ? 'border-rose-400 focus:border-rose-500 text-rose-700'
                                        : 'border-slate-200 focus:border-[#084E92] text-gray-900'
                                    }`}
                                  />
                                  <span className="text-[11px] text-slate-500 font-semibold min-w-6 text-left">
                                    {row.uom}
                                  </span>
                                </div>
                                {rowErr && (
                                  <span className="text-[10px] text-rose-600 font-medium mt-0.5">
                                    {rowErr}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-4 text-right font-bold text-[#084E92] whitespace-nowrap">
                              {row.consumptionPct !== null
                                ? `${row.consumptionPct.toFixed(2)}%`
                                : '—'}
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <Select
                                  disabled={isClosed || (hasClosing && closingNum === 0)}
                                  value={row.disposition || 'NONE'}
                                  onValueChange={(val) =>
                                    handleDispositionChange(
                                      row.localKey,
                                      val === 'NONE' ? '' : val
                                    )
                                  }
                                >
                                  <SelectTrigger className="w-40 h-8 border-slate-200 rounded-lg bg-white text-xs">
                                    <SelectValue placeholder="Select disposition" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="NONE" className="text-xs text-slate-400">
                                      None
                                    </SelectItem>
                                    {DISPOSITION_OPTIONS.map((opt) => (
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
                                {isClosed &&
                                  String(row.disposition || '').toUpperCase() === 'REUSE' &&
                                  Number(row.closingQty || 0) > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setTransferModalItems([row]);
                                        setTransferModalOpen(true);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-[11px] font-semibold transition cursor-pointer shrink-0"
                                    >
                                      <ArrowRightLeft size={11} />
                                      Transfer Leftover
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                          {isDishExpanded && (
                            <tr className="bg-blue-50/30">
                              <td colSpan={7} className="px-4 py-3 border-b border-blue-100">
                                <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-blue-200 rounded-xl px-4 py-3">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                                    Add Finished Food Leftover
                                  </span>
                                  <div className="flex items-center gap-2 flex-1 sm:flex-initial sm:min-w-[320px] max-w-md">
                                    <div className="flex-1 min-w-[200px]">
                                      <SearchableSelect
                                        name={`finishedFood-${row.localKey}`}
                                        value={selectedFinishedFoodByRow[row.localKey] || ''}
                                        onChange={(e) =>
                                          setSelectedFinishedFoodByRow((prev) => ({
                                            ...prev,
                                            [row.localKey]: String(e?.target?.value ?? e?.value ?? ''),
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
                                      onClick={() => handleAddFinishedFoodForRow(row.localKey)}
                                      disabled={loadingFinishedFood || !selectedFinishedFoodByRow[row.localKey]}
                                      className="inline-flex items-center gap-1 h-10 px-3.5 rounded-lg bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50 shrink-0"
                                    >
                                      <Plus size={14} />
                                      Add
                                    </button>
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

              {/* Shift Remarks & Action Footer */}
              <div className="p-5 bg-slate-50/70 border-t border-gray-100 space-y-4">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    Shift Remarks
                  </label>
                  <textarea
                    rows={2}
                    disabled={isClosed}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Enter overall shift closing notes or handover observations..."
                    className="w-full p-3 text-xs rounded-xl border border-[#C3C6D1] bg-white disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none focus:border-[#084E92] resize-none"
                  />
                </div>

                {!isClosed && (
                  <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2 border-t border-gray-200/70">
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={handleSaveDraft}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      {savingDraft ? (
                        <Loader2 size={14} className="animate-spin text-[#084E92]" />
                      ) : (
                        <Save size={14} />
                      )}
                      {savingDraft ? 'Saving Draft...' : 'Save Draft'}
                    </button>
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={handleRequestCloseShift}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] disabled:opacity-50 disabled:cursor-not-allowed transition shadow-xs cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                      {submitting ? 'Closing Shift...' : 'Close Shift'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* Close Shift Confirmation Modal (Lists Stock to be Written Off) */}
        {showCloseConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-[#E5E7EB] overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100 flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Confirm Close Shift</h3>
                  <p className="text-xs text-gray-500">
                    {headerInfo.planCode} • {headerInfo.mealTypeName} ({summary.totalActualPax} pax)
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-4 text-xs text-gray-700 max-h-[60vh] overflow-y-auto">
                <p>
                  Closing this shift locks all entries permanently. Please review leftover stock effects:
                </p>

                {wastageWriteOffItems.length > 0 ? (
                  <div className="border border-rose-200 bg-rose-50/50 rounded-xl p-3.5 space-y-2">
                    <span className="text-[11px] font-bold text-rose-800 uppercase block">
                      Stock to be Written Off (ADJUSTMENT_OUT — Reduces Outlet Stock)
                    </span>
                    <ul className="divide-y divide-rose-100">
                      {wastageWriteOffItems.map((it) => (
                        <li
                          key={it.localKey}
                          className="py-1.5 flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-semibold text-gray-900 block">
                              {it.recipeName}
                            </span>
                            {it.batchNumber && (
                              <span className="text-[10px] text-gray-500">
                                Batch: {it.batchNumber}
                              </span>
                            )}
                          </div>
                          <span className="font-bold text-rose-700 shrink-0">
                            -{Number(it.closingQty).toFixed(3)} {it.uom}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="border border-slate-200 bg-slate-50 rounded-xl p-3 text-slate-600">
                    No items marked as <strong>WASTAGE</strong>. No outlet stock will be written off.
                  </div>
                )}

                {reuseItems.length > 0 && (
                  <div className="border border-blue-200 bg-blue-50/50 rounded-xl p-3 text-blue-800">
                    <strong>{reuseItems.length}</strong> dish(es) totaling{' '}
                    <strong>{summary.totalReusedQty.toFixed(3)}</strong> will be flagged as reusable leftover batches.
                  </div>
                )}
              </div>

              <div className="px-6 py-3.5 bg-slate-50 border-t border-gray-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowCloseConfirm(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmCloseShift}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063c70] text-white text-xs font-semibold transition cursor-pointer disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      Closing Shift...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={13} />
                      Confirm &amp; Close Shift
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Unsaved Changes Leave Confirmation Modal */}
        {showLeaveConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm border border-[#E5E7EB] overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100">
                <h3 className="text-sm font-bold text-gray-900">Unsaved Changes</h3>
              </div>
              <div className="p-5 text-xs text-gray-600">
                You have unsaved leftover or pax edits. Leave without saving?
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t border-gray-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveConfirm(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Stay
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/production/shift-closing')}
                  className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Discard &amp; Leave
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Leftover Transfer Modal (Option A — from Shift Closing) */}
        <LeftoverTransferModal
          isOpen={transferModalOpen}
          onClose={() => {
            setTransferModalOpen(false);
            setTransferModalItems([]);
          }}
          mode="SHIFT_CLOSING"
          sourceShiftClosingId={headerInfo.shiftClosingId || headerInfo.id}
          sourceContext={{
            organizationId: headerInfo.organizationId || context.organizationId,
            organizationName: headerInfo.organizationName,
            subOutletId: headerInfo.subOutletId ?? context.subOutletId,
            subOutletName: headerInfo.subOutletName,
            mealTypeName: headerInfo.mealTypeName,
            planCode: headerInfo.planCode,
          }}
          items={transferModalItems}
          onSuccess={(created) => {
            setLastCreatedTransfer(created || null);
            loadShiftClosing();
          }}
        />
      </div>
    </Container>
  );
};

export default ShiftClosingForm;
