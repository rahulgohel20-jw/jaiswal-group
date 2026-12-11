import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  Info,
  Loader2,
  Pencil,
  Save,
  Sparkles,
  Trash2,
  Truck,
  UploadCloud,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { PageErrorAlert } from '@/components/common/PageErrorAlert';
import { KpiCard } from '@/components/production/KpiCard';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import {
  getAllMealTypes,
  getAllProductionExecutions,
  getAllSubLocationsByOrganizationId,
  getPlateWaste,
  savePlateWasteDraft,
  submitPlateWaste,
} from '@/services/apiServices';
import { fetchPlanWithMenuShifts } from '../utils/planShiftUtils';
import {
  COLLECTION_METHOD_OPTIONS,
  PRIMARY_REASON_OPTIONS,
  buildPlateWastePayload,
  calculatePlateWasteMetrics,
  extractMealTypesForPlan,
  getApiMessage,
  getTodayDateString,
  isApiSuccess,
} from './plateWasteUtils';

export const PlateWasteRecording = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = useMemo(() => location.state || {}, [location.state]);

  const {
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
    subLocations: scopeSubLocations,
    effectiveOutletId,
    selfOrg,
  } = useOrgScope();

  const initialMode = routeState?.mode === 'view' ? 'view' : 'edit';
  const [viewOnlyMode, setViewOnlyMode] = useState(initialMode === 'view');

  // Identifiers & Meal Context (Section 1)
  const [recordId, setRecordId] = useState(() => Number(routeState?.id || 0));
  const [plateWasteId, setPlateWasteId] = useState(() =>
    Number(routeState?.plateWasteId || routeState?.id || 0)
  );
  const [recordingDate, setRecordingDate] = useState(() => getTodayDateString());
  const [organizationId, setOrganizationId] = useState(() =>
    routeState?.organizationId ? String(routeState.organizationId) : ''
  );
  const [subOutletId, setSubOutletId] = useState(() =>
    routeState?.subOutletId ? String(routeState.subOutletId) : ''
  );
  const [subLocationId, setSubLocationId] = useState(() =>
    routeState?.subLocationId ? String(routeState.subLocationId) : ''
  );
  const [mealTypeId, setMealTypeId] = useState(() =>
    routeState?.mealTypeId ? String(routeState.mealTypeId) : ''
  );
  const [productionPlanId, setProductionPlanId] = useState(() =>
    routeState?.productionPlanId ? String(routeState.productionPlanId) : ''
  );
  const [recordStatus, setRecordStatus] = useState('DRAFT');

  // Dropdown data
  const [mealTypes, setMealTypes] = useState([]);
  const [planChoices, setPlanChoices] = useState([]);
  const [planDetails, setPlanDetails] = useState(null);
  const [loadingPlanShifts, setLoadingPlanShifts] = useState(false);
  const [plateWasteContextData, setPlateWasteContextData] = useState(null);
  const [orgSubLocations, setOrgSubLocations] = useState([]);
  const [loadingContext, setLoadingContext] = useState(false);
  const [contextError, setContextError] = useState(null);

  // Quantities & PAX (Section 3)
  const [totalProductionPax, setTotalProductionPax] = useState(0);
  const [paxPlanned, setPaxPlanned] = useState(0);
  const [totalPaxServed, setTotalPaxServed] = useState(0);
  const [totalMealDispatchedKg, setTotalMealDispatchedKg] = useState(0);
  const [kitchenNotUsedQty, setKitchenNotUsedQty] = useState(0);
  const [serviceLeftoverQty, setServiceLeftoverQty] = useState(0);
  const [totalPlateWasteKg, setTotalPlateWasteKg] = useState(0);

  // Reasons & Metadata
  const [mealWasteStatus, setMealWasteStatus] = useState('ACCEPTABLE');
  const [primaryReason, setPrimaryReason] = useState('Uneaten Food');
  const [collectionMethod, setCollectionMethod] = useState('Manual Collection');
  const [detailedReasons, setDetailedReasons] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const planFetchSeqRef = useRef(0);
  const lastFetchedKeyRef = useRef('');
  const initialRecordMealTypeIdRef = useRef(Number(routeState?.mealTypeId || 0));

  // Load Meal Types & Production Plans
  useEffect(() => {
    let isMounted = true;
    const loadDropdowns = async () => {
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
        const execList = Array.isArray(execData.content)
          ? execData.content
          : Array.isArray(execData.items)
            ? execData.items
            : Array.isArray(execData)
              ? execData
              : [];

        const uniqueMap = new Map();
        execList.forEach((p) => {
          const id = Number(p.productionPlanId ?? p.id ?? 0);
          if (id <= 0) return;
          if (!uniqueMap.has(id)) {
            uniqueMap.set(id, {
              id,
              planCode: p.planCode || `PP-${id}`,
              productionDate: p.productionDate || '',
              organizationId: Number(p.organizationId || p.outletId || 0),
              subOutletId: Number(p.subOutletId || 0),
              subLocationId: Number(p.subLocationId || p.kitchenLocationId || 0),
              mealTypeId: Number(p.mealTypeId || 0),
              rawRows: [p],
              meals: extractMealTypesForPlan([p], mtList),
            });
          } else {
            const existing = uniqueMap.get(id);
            existing.rawRows.push(p);
            existing.meals = extractMealTypesForPlan(existing.rawRows, mtList);
          }
        });
        setPlanChoices(Array.from(uniqueMap.values()));
      } catch (err) {
        console.error('Failed to load plate waste dropdowns:', err);
      }
    };
    loadDropdowns();
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch full Production Plan (and Menu Plan Day / Menu Plan if needed) to restrict shifts to the plan's shifts
  useEffect(() => {
    const planNum = Number(productionPlanId || 0);
    if (!planNum) {
      setPlanDetails(null);
      setLoadingPlanShifts(false);
      return;
    }

    const seq = ++planFetchSeqRef.current;
    let isMounted = true;
    setLoadingPlanShifts(true);

    const loadPlanShifts = async () => {
      try {
        const planData = await fetchPlanWithMenuShifts(planNum);
        if (!isMounted || seq !== planFetchSeqRef.current) return;
        setPlanDetails(planData);
      } catch (err) {
        if (isMounted && seq === planFetchSeqRef.current) {
          console.warn('Could not load production plan shifts:', err);
          setPlanDetails(null);
        }
      } finally {
        if (isMounted && seq === planFetchSeqRef.current) {
          setLoadingPlanShifts(false);
        }
      }
    };

    loadPlanShifts();
    return () => {
      isMounted = false;
    };
  }, [productionPlanId]);

  // Default organizationId from scope if not passed
  useEffect(() => {
    if (organizationId) return;
    const fallbackOrg =
      effectiveOutletId ||
      selfOrg?.id ||
      scopeOutlets?.[0]?.id ||
      scopeUnits?.[0]?.id ||
      getOrgIdFromToken() ||
      '';
    if (fallbackOrg) {
      setOrganizationId(String(fallbackOrg));
    }
  }, [organizationId, effectiveOutletId, selfOrg, scopeOutlets, scopeUnits]);

  // Fetch sub-locations for selected organization as backup to useOrgScope
  useEffect(() => {
    const orgNum = Number(organizationId || 0);
    if (!orgNum) {
      setOrgSubLocations([]);
      return;
    }
    let isMounted = true;
    getAllSubLocationsByOrganizationId(orgNum)
      .then((res) => {
        if (!isMounted) return;
        const data = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(data) ? data : data?.items || [];
        setOrgSubLocations(list);
      })
      .catch(() => {
        if (isMounted) setOrgSubLocations([]);
      });
    return () => {
      isMounted = false;
    };
  }, [organizationId]);

  const orgOptions = useMemo(() => {
    const raw = scopeOutlets && scopeOutlets.length > 0 ? scopeOutlets : scopeUnits || [];
    return raw.map((u) => ({
      value: String(u.id),
      label: u.name || u.companyNameEnglish || u.companyName || `Org #${u.id}`,
    }));
  }, [scopeOutlets, scopeUnits]);

  const subOutletOptions = useMemo(() => {
    const list = Array.isArray(scopeSubOutlets) ? scopeSubOutlets : [];
    const filtered = organizationId
      ? list.filter(
        (su) =>
          String(su.organizationId ?? su.orgId ?? su.outletId) === String(organizationId)
      )
      : list;
    return filtered.map((su) => ({
      value: String(su.id),
      label: su.subOutletName || su.name || su.locationName || `Outlet #${su.id}`,
    }));
  }, [scopeSubOutlets, organizationId]);

  const subLocationOptions = useMemo(() => {
    const mergedMap = new Map();
    const scopeList = Array.isArray(scopeSubLocations) ? scopeSubLocations : [];
    [...scopeList, ...orgSubLocations].forEach((loc) => {
      const id = Number(loc?.id || 0);
      if (id > 0 && !mergedMap.has(id)) {
        mergedMap.set(id, loc);
      }
    });
    const allLocs = Array.from(mergedMap.values());
    const filtered = subOutletId
      ? allLocs.filter((loc) => {
        const parentSubOutlet = loc.subOutletId ?? loc.outletId;
        return !parentSubOutlet || String(parentSubOutlet) === String(subOutletId);
      })
      : organizationId
        ? allLocs.filter((loc) => {
          const parentOrg = loc.organizationId ?? loc.orgId;
          return !parentOrg || String(parentOrg) === String(organizationId);
        })
        : allLocs;

    return filtered.map((loc) => ({
      value: String(loc.id),
      label: loc.name || loc.subLocationName || loc.locationName || `Location #${loc.id}`,
    }));
  }, [scopeSubLocations, orgSubLocations, organizationId, subOutletId]);

  const applyGetResponse = useCallback((data, { preserveDraftIdIfUnassigned = false } = {}) => {
    if (!data || typeof data !== 'object') return;

    setPlateWasteContextData(data);

    const resolvedId = Number(data.id ?? 0);
    const resolvedPlateWasteId = Number(data.plateWasteId ?? data.id ?? 0);
    if (resolvedId > 0 || !preserveDraftIdIfUnassigned) {
      setRecordId(resolvedId);
      setPlateWasteId(resolvedPlateWasteId);
    }
    if (resolvedId > 0 && Number(data.mealTypeId || 0) > 0 && initialRecordMealTypeIdRef.current === 0) {
      initialRecordMealTypeIdRef.current = Number(data.mealTypeId);
    }

    if (data.recordingDate || data.productionDate) {
      setRecordingDate(String(data.recordingDate || data.productionDate).split('T')[0]);
    }
    if (data.organizationId) setOrganizationId(String(data.organizationId));
    if (data.subOutletId) setSubOutletId(String(data.subOutletId));
    if (data.subLocationId) setSubLocationId(String(data.subLocationId));
    if (data.mealTypeId) setMealTypeId(String(data.mealTypeId));
    if (data.productionPlanId) setProductionPlanId(String(data.productionPlanId));

    const statusNorm = String(data.status || 'DRAFT').toUpperCase();
    setRecordStatus(statusNorm);

    setTotalProductionPax(Number(data.totalProductionPax ?? data.totalProduction ?? 0));
    setPaxPlanned(Number(data.paxPlanned ?? data.plannedPax ?? 0));
    setTotalPaxServed(Number(data.totalPaxServed ?? data.paxServed ?? 0));
    setTotalMealDispatchedKg(
      Number(data.totalMealDispatchedKg ?? data.dispatchedQtyKg ?? 0)
    );
    setKitchenNotUsedQty(Number(data.kitchenNotUsedQty ?? 0));
    setServiceLeftoverQty(
      Number(data.serviceLeftoverQty ?? data.unservedLeftover ?? 0)
    );
    setTotalPlateWasteKg(Number(data.totalPlateWasteKg ?? 0));

    if (data.mealWasteStatus) {
      setMealWasteStatus(String(data.mealWasteStatus).toUpperCase());
    }
    if (data.primaryReason) {
      setPrimaryReason(data.primaryReason);
    }
    if (data.collectionMethod) {
      setCollectionMethod(data.collectionMethod);
    }
    if (Array.isArray(data.detailedReasons)) {
      setDetailedReasons(data.detailedReasons);
    }
    if (data.remarks !== undefined && data.remarks !== null) {
      setRemarks(String(data.remarks));
    }
    if (data.photoUrl !== undefined && data.photoUrl !== null) {
      setPhotoUrl(String(data.photoUrl));
    }
  }, []);

  const fetchPlateWasteDetails = useCallback(
    async ({
      id = 0,
      pwId = 0,
      planId = 0,
      mtId = 0,
      orgId = 0,
      outletId = 0,
      locId = 0,
      force = false,
      preserveDraftIdIfUnassigned = false,
    }) => {
      const hasIdentity = Number(id) > 0 || Number(pwId) > 0;
      const hasContext = Number(planId) > 0 && Number(mtId) > 0 && Number(orgId) > 0;
      if (!hasIdentity && !hasContext) return;

      const fetchKey = `${id}|${pwId}|${planId}|${mtId}|${orgId}|${outletId}|${locId}`;
      if (!force && lastFetchedKeyRef.current === fetchKey) return;
      lastFetchedKeyRef.current = fetchKey;

      const seq = ++fetchSeqRef.current;
      setLoadingContext(true);
      setContextError(null);

      try {
        const res = await getPlateWaste({
          id: Number(id) || 0,
          plateWasteId: Number(pwId) || 0,
          productionPlanId: Number(planId) || 0,
          mealTypeId: Number(mtId) || 0,
          organizationId: Number(orgId) || 0,
          subOutletId: Number(outletId) || 0,
          subLocationId: Number(locId) || 0,
        });

        if (seq !== fetchSeqRef.current) return;

        if (!isApiSuccess(res)) {
          // If creating new and record doesn't exist yet, surface message only if identity lookup failed
          if (hasIdentity) {
            setContextError(
              getApiMessage(res, null, 'Failed to load plate waste record.')
            );
          }
          return;
        }

        const data = res?.data?.data ?? res?.data ?? {};
        applyGetResponse(data, { preserveDraftIdIfUnassigned });
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        console.error('Failed to fetch plate waste record:', err);
        if (hasIdentity) {
          setContextError(
            getApiMessage(null, err, 'Failed to load plate waste record.')
          );
        }
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoadingContext(false);
        }
      }
    },
    [applyGetResponse]
  );

  // Load initial record when navigated with route state
  useEffect(() => {
    const initId = Number(routeState?.id || 0);
    const initPwId = Number(routeState?.plateWasteId || 0);
    const initPlan = Number(routeState?.productionPlanId || 0);
    const initMt = Number(routeState?.mealTypeId || 0);
    const initOrg = Number(routeState?.organizationId || organizationId || 0);
    const initOutlet = Number(routeState?.subOutletId || 0);
    const initLoc = Number(routeState?.subLocationId || 0);

    if (initId > 0 || initPwId > 0 || (initPlan > 0 && initMt > 0 && initOrg > 0)) {
      fetchPlateWasteDetails({
        id: initId,
        pwId: initPwId,
        planId: initPlan,
        mtId: initMt,
        orgId: initOrg,
        outletId: initOutlet,
        locId: initLoc,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch context when plan + meal type + org change in edit mode (new record)
  useEffect(() => {
    if (recordId > 0 || plateWasteId > 0) return;
    if (!productionPlanId || !mealTypeId || !organizationId) return;

    fetchPlateWasteDetails({
      id: 0,
      pwId: 0,
      planId: Number(productionPlanId),
      mtId: Number(mealTypeId),
      orgId: Number(organizationId),
      outletId: Number(subOutletId || 0),
      locId: Number(subLocationId || 0),
    });
  }, [
    recordId,
    plateWasteId,
    productionPlanId,
    mealTypeId,
    organizationId,
    subOutletId,
    subLocationId,
    fetchPlateWasteDetails,
  ]);

  const metrics = useMemo(
    () =>
      calculatePlateWasteMetrics({
        totalMealDispatchedKg,
        serviceLeftoverQty,
        totalPlateWasteKg,
        totalPaxServed,
      }),
    [totalMealDispatchedKg, serviceLeftoverQty, totalPlateWasteKg, totalPaxServed]
  );

  const isStatusLocked =
    recordStatus === 'SUBMITTED' ||
    recordStatus === 'COMPLETED' ||
    recordStatus === 'APPROVED';
  const isReadOnly = isStatusLocked || viewOnlyMode;

  const primaryReasonChoices = useMemo(() => {
    if (!primaryReason || PRIMARY_REASON_OPTIONS.includes(primaryReason)) {
      return PRIMARY_REASON_OPTIONS;
    }
    return [...PRIMARY_REASON_OPTIONS, primaryReason];
  }, [primaryReason]);

  const collectionMethodChoices = useMemo(() => {
    if (!collectionMethod || COLLECTION_METHOD_OPTIONS.includes(collectionMethod)) {
      return COLLECTION_METHOD_OPTIONS;
    }
    return [...COLLECTION_METHOD_OPTIONS, collectionMethod];
  }, [collectionMethod]);

  const availableMealTypes = useMemo(() => {
    const planNum = Number(productionPlanId || 0);
    if (!planNum) {
      return [];
    }

    const matchedPlanChoice = planChoices.find((p) => Number(p.id) === planNum);
    const planContextMatches =
      plateWasteContextData &&
        Number(plateWasteContextData.productionPlanId || 0) === planNum
        ? plateWasteContextData
        : null;
    const routeContextMatches =
      Number(routeState?.productionPlanId || 0) === planNum ? routeState : null;

    const authoritativeSources = [
      planDetails,
      ...(Array.isArray(matchedPlanChoice?.rawRows) ? matchedPlanChoice.rawRows : []),
    ].filter(Boolean);

    const planScoped = extractMealTypesForPlan(authoritativeSources, mealTypes);
    if (planScoped.length > 0) {
      return planScoped;
    }

    return extractMealTypesForPlan(
      [planContextMatches, routeContextMatches].filter(Boolean),
      mealTypes
    );
  }, [
    mealTypes,
    productionPlanId,
    planChoices,
    planDetails,
    plateWasteContextData,
    routeState,
  ]);

  useEffect(() => {
    if (isReadOnly || recordId > 0 || plateWasteId > 0) return;
    if (!productionPlanId) {
      if (mealTypeId) setMealTypeId('');
      return;
    }
    if (loadingPlanShifts) return;

    if (availableMealTypes.length > 0) {
      const stillValid = availableMealTypes.some(
        (mt) => String(mt.id) === String(mealTypeId)
      );
      if (!stillValid) {
        setMealTypeId(String(availableMealTypes[0].id));
      }
    } else if (mealTypeId) {
      setMealTypeId('');
    }
  }, [
    availableMealTypes,
    isReadOnly,
    loadingPlanShifts,
    mealTypeId,
    plateWasteId,
    productionPlanId,
    recordId,
  ]);

  const fallbackSelectedMealOption = useMemo(() => {
    if (!mealTypeId) return null;
    const exists = availableMealTypes.some(
      (mt) => String(mt.id) === String(mealTypeId)
    );
    if (exists) return null;

    const masterMatch = mealTypes.find(
      (mt) => String(mt?.id ?? mt?.mealTypeId) === String(mealTypeId)
    );
    if (masterMatch) {
      return {
        id: Number(masterMatch.id ?? masterMatch.mealTypeId),
        name:
          masterMatch.name ||
          masterMatch.mealTypeName ||
          `Meal #${mealTypeId}`,
      };
    }

    if (routeState?.mealTypeName && !String(routeState.mealTypeName).includes(',')) {
      return { id: Number(mealTypeId), name: routeState.mealTypeName };
    }

    return { id: Number(mealTypeId), name: `Meal #${mealTypeId}` };
  }, [mealTypeId, availableMealTypes, mealTypes, routeState?.mealTypeName]);

  const handlePlanChange = (newPlanId) => {
    setProductionPlanId(newPlanId);
    if (!newPlanId) {
      setMealTypeId('');
      return;
    }
    const selectedPlan = planChoices.find((p) => String(p.id) === String(newPlanId));
    if (selectedPlan) {
      if (selectedPlan.organizationId && !organizationId) {
        setOrganizationId(String(selectedPlan.organizationId));
      }
      if (selectedPlan.subOutletId && !subOutletId) {
        setSubOutletId(String(selectedPlan.subOutletId));
      }
      if (selectedPlan.subLocationId && !subLocationId) {
        setSubLocationId(String(selectedPlan.subLocationId));
      }
      if (Array.isArray(selectedPlan.meals) && selectedPlan.meals.length > 0) {
        const stillValid = selectedPlan.meals.some(
          (m) => String(m.id) === String(mealTypeId)
        );
        if (!stillValid) {
          setMealTypeId(String(selectedPlan.meals[0].id));
        }
      } else if (selectedPlan.mealTypeId) {
        setMealTypeId(String(selectedPlan.mealTypeId));
      } else {
        setMealTypeId('');
      }
    }
  };

  const handleMealTypeChange = (nextMealTypeId) => {
    setMealTypeId(nextMealTypeId);
    if (!nextMealTypeId || !productionPlanId || !organizationId) return;

    if (recordId > 0 || plateWasteId > 0) {
      fetchPlateWasteDetails({
        id: 0,
        pwId: 0,
        planId: Number(productionPlanId),
        mtId: Number(nextMealTypeId),
        orgId: Number(organizationId),
        outletId: Number(subOutletId || 0),
        locId: Number(subLocationId || 0),
        force: true,
        preserveDraftIdIfUnassigned: initialRecordMealTypeIdRef.current === 0,
      });
    }
  };

  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notify.warning('Image size must be 5MB or less.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateContextAndInputs = (isSubmitAction = false) => {
    if (!productionPlanId || Number(productionPlanId) <= 0) {
      notify.warning('Please select a Production Plan.');
      return false;
    }
    if (!mealTypeId || Number(mealTypeId) <= 0) {
      notify.warning('Please select a Meal Type.');
      return false;
    }
    if (!organizationId || Number(organizationId) <= 0) {
      notify.warning('Please select an Organization.');
      return false;
    }
    if (!recordingDate) {
      notify.warning('Please select a Recording Date.');
      return false;
    }
    if (isSubmitAction) {
      if (Number(totalPlateWasteKg) < 0) {
        notify.warning('Total Plate Waste Quantity cannot be negative.');
        return false;
      }
      if (!primaryReason) {
        notify.warning('Please select a Primary Reason.');
        return false;
      }
      if (!collectionMethod) {
        notify.warning('Please select a Waste Collection Method.');
        return false;
      }
    }
    return true;
  };

  const createRequestPayload = () => {
    const effectiveUserId = Number(getUserIdFromToken() || 1);
    return buildPlateWastePayload({
      id: recordId,
      plateWasteId,
      productionPlanId,
      mealTypeId,
      organizationId,
      subOutletId,
      subLocationId,
      userId: effectiveUserId,
      recordingDate,
      totalProductionPax,
      paxPlanned,
      totalPaxServed,
      totalMealDispatchedKg,
      kitchenNotUsedQty,
      serviceLeftoverQty,
      totalPlateWasteKg,
      mealWasteStatus,
      primaryReason,
      collectionMethod,
      detailedReasons,
      remarks,
      photoUrl,
    });
  };

  const handleSaveDraft = async () => {
    if (isReadOnly || savingDraft || submitting) return;
    if (!validateContextAndInputs(false)) return;

    setSavingDraft(true);
    try {
      const payload = createRequestPayload();
      const res = await savePlateWasteDraft(payload);

      if (!isApiSuccess(res)) {
        notify.error(getApiMessage(res, null, 'Failed to save plate waste draft.'));
        return;
      }

      const data = res?.data?.data ?? res?.data ?? {};
      if (data && typeof data === 'object' && (data.id || data.plateWasteId)) {
        applyGetResponse(data);
      }
      notify.success(getApiMessage(res, null, 'Plate waste draft saved successfully.'));
    } catch (err) {
      console.error('Failed to save plate waste draft:', err);
      notify.error(getApiMessage(null, err, 'Failed to save plate waste draft.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async () => {
    if (isReadOnly || savingDraft || submitting) return;
    if (!validateContextAndInputs(true)) return;

    setSubmitting(true);
    try {
      const payload = createRequestPayload();
      const res = await submitPlateWaste(payload);

      if (!isApiSuccess(res)) {
        notify.error(getApiMessage(res, null, 'Failed to submit plate waste record.'));
        return;
      }

      notify.success(getApiMessage(res, null, 'Plate waste record submitted successfully!'));
      navigate('/production/plate-waste');
    } catch (err) {
      console.error('Failed to submit plate waste:', err);
      notify.error(getApiMessage(null, err, 'Failed to submit plate waste record.'));
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadgeColor =
    recordStatus === 'SUBMITTED' || recordStatus === 'COMPLETED' || recordStatus === 'APPROVED'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-amber-50 text-amber-700 border-amber-200';

  const statusDotColor =
    recordStatus === 'SUBMITTED' || recordStatus === 'COMPLETED' || recordStatus === 'APPROVED'
      ? 'bg-emerald-500'
      : 'bg-amber-500';

  return (
    <Container>
      <div className="space-y-6 pb-16 pt-2">
        <PageHeader
          title="Plate Waste Recording"
          description=""
          actions={
            <div className="flex items-center gap-2">
              {viewOnlyMode && !isStatusLocked && (
                <button
                  type="button"
                  onClick={() => setViewOnlyMode(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#084E92] text-xs font-semibold text-[#084E92] bg-white hover:bg-blue-50 transition cursor-pointer"
                >
                  <Pencil size={13} />
                  Edit Record
                </button>
              )}
              <HeaderActionButton
                to="/production/plate-waste"
                icon={ArrowLeft}
                label="Back to List"
                variant="ghost"
              />
            </div>
          }
        />

        <PageErrorAlert
          error={contextError}
          onRetry={() =>
            fetchPlateWasteDetails({
              id: recordId,
              pwId: plateWasteId,
              planId: Number(productionPlanId || 0),
              mtId: Number(mealTypeId || 0),
              orgId: Number(organizationId || 0),
              outletId: Number(subOutletId || 0),
              locId: Number(subLocationId || 0),
              force: true,
            })
          }
        />

        {/* 1. Meal Context */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
              <Calendar size={14} className="text-[#084E92]" />
              1. Meal Context
            </span>
            <div className="flex items-center gap-2">
              {loadingContext && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#084E92] font-medium">
                  <Loader2 size={12} className="animate-spin" />
                  Loading record...
                </span>
              )}
              <span className="text-[11px] text-gray-400">Service identification</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Recording Date
              </span>
              <input
                type="date"
                value={recordingDate}
                disabled={isReadOnly}
                onChange={(e) => setRecordingDate(e.target.value)}
                className="w-full text-xs font-bold text-gray-800 bg-transparent outline-none mt-0.5 disabled:opacity-70"
              />
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Organization
              </span>
              <select
                value={organizationId}
                disabled={isReadOnly || recordId > 0}
                onChange={(e) => {
                  setOrganizationId(e.target.value);
                  setSubOutletId('');
                  setSubLocationId('');
                }}
                className="w-full text-xs font-bold text-gray-800 bg-transparent outline-none mt-0.5 disabled:opacity-70"
              >
                <option value="">Select Organization</option>
                {orgOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Outlet / Sub-Outlet
              </span>
              <select
                value={subOutletId}
                disabled={isReadOnly}
                onChange={(e) => {
                  setSubOutletId(e.target.value);
                  setSubLocationId('');
                }}
                className="w-full text-xs font-bold text-gray-800 bg-transparent outline-none mt-0.5 disabled:opacity-70"
              >
                <option value="">Select Outlet</option>
                {subOutletOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
                {routeState?.subOutletName &&
                  subOutletId &&
                  !subOutletOptions.some((o) => o.value === subOutletId) && (
                    <option value={subOutletId}>{routeState.subOutletName}</option>
                  )}
              </select>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Sub-Location
              </span>
              <select
                value={subLocationId}
                disabled={isReadOnly}
                onChange={(e) => setSubLocationId(e.target.value)}
                className="w-full text-xs font-bold text-gray-800 bg-transparent outline-none mt-0.5 disabled:opacity-70"
              >
                <option value="">Select Location</option>
                {subLocationOptions.map((loc) => (
                  <option key={loc.value} value={loc.value}>
                    {loc.label}
                  </option>
                ))}
                {routeState?.subLocationName &&
                  subLocationId &&
                  !subLocationOptions.some((l) => l.value === subLocationId) && (
                    <option value={subLocationId}>{routeState.subLocationName}</option>
                  )}
              </select>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Production Plan
              </span>
              <select
                value={productionPlanId}
                disabled={isReadOnly || recordId > 0}
                onChange={(e) => handlePlanChange(e.target.value)}
                className="w-full text-xs font-bold text-[#084E92] bg-transparent outline-none mt-0.5 disabled:opacity-70"
              >
                <option value="">Select Plan</option>
                {planChoices.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.planCode}
                  </option>
                ))}
                {routeState?.planCode &&
                  productionPlanId &&
                  !planChoices.some((p) => String(p.id) === String(productionPlanId)) && (
                    <option value={productionPlanId}>{routeState.planCode}</option>
                  )}
              </select>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase font-bold text-gray-400 block">
                  Meal Type
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeColor}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusDotColor}`} />
                  {recordStatus}
                </span>
              </div>
              <select
                value={mealTypeId}
                disabled={isReadOnly || !productionPlanId}
                onChange={(e) => handleMealTypeChange(e.target.value)}
                className="w-full text-xs font-bold text-gray-800 bg-transparent outline-none mt-0.5 disabled:opacity-70"
              >
                <option value="">
                  {!productionPlanId
                    ? 'Select Plan First'
                    : loadingPlanShifts
                      ? 'Loading shifts...'
                      : availableMealTypes.length === 0
                        ? 'No shifts available'
                        : 'Select Meal'}
                </option>
                {availableMealTypes.map((mt) => (
                  <option key={mt.id} value={String(mt.id)}>
                    {mt.name}
                  </option>
                ))}
                {fallbackSelectedMealOption && (
                  <option value={String(fallbackSelectedMealOption.id)}>
                    {fallbackSelectedMealOption.name}
                  </option>
                )}
              </select>
            </div>
          </div>
        </div>

        {/* 2. Quick Summary */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles size={14} className="text-[#084E92]" />
              2. Quick Summary
            </span>
            <span className="text-[11px] text-gray-400">Real-time metrics</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              icon={Truck}
              label="Total Meal Dispatched"
              value={Number(totalMealDispatchedKg || 0).toLocaleString()}
              subtext="(Kg)"
              tone="default"
            />
            <KpiCard
              icon={Users}
              label="Pax Planned"
              value={Number(paxPlanned || 0).toLocaleString()}
              subtext="(Pax)"
              tone="default"
            />
            <KpiCard
              icon={Users}
              label="Pax Served"
              value={Number(totalPaxServed || 0).toLocaleString()}
              subtext="(Pax)"
              tone="default"
            />
            <KpiCard
              icon={Trash2}
              label="Plate Waste Recorded"
              value={Number(totalPlateWasteKg || 0).toLocaleString()}
              subtext={`(Kg • ${metrics.plateWastePct}%)`}
              tone="amber"
            />
          </div>
        </div>

        {/* 3. Record Meal Plate Waste & 4. Meal-Level Calculation */}
        <div className="space-y-6">
          {/* 3. Record Meal Plate Waste */}
          <div className="bg-white border border-[#E7EAF0] rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Utensils size={16} className="text-[#084E92]" />
                <h3 className="text-sm font-bold text-gray-900">3. Record Meal Plate Waste</h3>
              </div>
              <span className="text-[11px] text-rose-500 font-semibold">* Required fields</span>
            </div>

            {/* Production & PAX Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                  Total Production (Pax)
                </label>
                <div className="flex items-center h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white">
                  <input
                    type="number"
                    min={0}
                    value={totalProductionPax}
                    disabled={isReadOnly}
                    onChange={(e) => setTotalProductionPax(Number(e.target.value) || 0)}
                    className="w-full bg-transparent outline-none text-xs font-semibold text-gray-800 disabled:opacity-70"
                  />
                  <span className="text-gray-400 text-xs">Pax</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                  Total Pax Served <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white">
                  <input
                    type="number"
                    min={0}
                    value={totalPaxServed}
                    disabled={isReadOnly}
                    onChange={(e) => setTotalPaxServed(Number(e.target.value) || 0)}
                    className="w-full bg-transparent outline-none text-xs font-semibold text-gray-800 disabled:opacity-70"
                  />
                  <span className="text-gray-400 text-xs">Pax</span>
                </div>
              </div>
            </div>

            {/* Plate Waste & Calculated Outputs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                  Total Plate Waste <span className="text-rose-500">*</span>
                </label>
                <div className="flex items-center h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={totalPlateWasteKg}
                    disabled={isReadOnly}
                    onChange={(e) => setTotalPlateWasteKg(Number(e.target.value) || 0)}
                    className="w-full bg-transparent outline-none text-xs font-semibold text-gray-800 disabled:opacity-70"
                  />
                  <span className="text-gray-400 text-xs">Kg</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                  Plate Waste %
                </label>
                <div className="flex items-center justify-between gap-2 h-10 px-3 rounded-xl border border-gray-200 bg-slate-50">
                  <span className="text-xs font-bold text-rose-600 whitespace-nowrap">
                    {metrics.plateWastePct}
                  </span>
                  <span className="text-gray-400 text-xs shrink-0 whitespace-nowrap">%</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                  Plate Waste per Person
                </label>
                <div className="flex items-center justify-between gap-2 h-10 px-3 rounded-xl border border-gray-200 bg-slate-50">
                  <span className="text-xs font-semibold text-gray-800 whitespace-nowrap">
                    {metrics.wastePerPersonKg}
                  </span>
                  <span className="text-gray-400 text-xs shrink-0 whitespace-nowrap">
                    Kg ({metrics.wastePerPersonGram} g)
                  </span>
                </div>
              </div>
            </div>

            {/* Primary Reason & Collection Method */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                  Primary Reason <span className="text-rose-500">*</span>
                </label>
                <select
                  value={primaryReason}
                  disabled={isReadOnly}
                  onChange={(e) => setPrimaryReason(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none disabled:bg-gray-50 disabled:opacity-70"
                >
                  {primaryReasonChoices.map((reason) => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                  Waste Collection Method <span className="text-rose-500">*</span>
                </label>
                <select
                  value={collectionMethod}
                  disabled={isReadOnly}
                  onChange={(e) => setCollectionMethod(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none disabled:bg-gray-50 disabled:opacity-70"
                >
                  {collectionMethodChoices.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Remarks */}
            <div>
              <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                Remarks
              </label>
              <div className="relative">
                <textarea
                  rows={2}
                  maxLength={500}
                  value={remarks}
                  disabled={isReadOnly}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Enter remarks (optional)..."
                  className="w-full p-3 rounded-xl border border-[#C3C6D1] text-xs font-medium focus:border-[#084E92] focus:outline-none disabled:bg-gray-50 disabled:opacity-70"
                />
                <span className="absolute right-3 bottom-2 text-[10px] text-gray-400 font-medium">
                  {remarks.length}/500
                </span>
              </div>
            </div>

            {/* Photo Upload */}
            <div>
              <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                Photo (Optional)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              {photoUrl ? (
                <div className="relative rounded-2xl border border-gray-200 p-3 flex items-center justify-between gap-3 bg-slate-50/50">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={photoUrl}
                      alt="Plate waste evidence"
                      className="w-16 h-16 rounded-xl object-cover border border-gray-200 shrink-0"
                    />
                    <span className="text-xs font-medium text-gray-700 truncate">
                      Photo attached
                    </span>
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      title="Remove Photo"
                      className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !isReadOnly && fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (!isReadOnly && (e.key === 'Enter' || e.key === ' ')) {
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`border-2 border-dashed border-gray-200 rounded-2xl p-6 text-center transition ${isReadOnly
                    ? 'opacity-60 cursor-default'
                    : 'hover:border-[#084E92] cursor-pointer'
                    }`}
                >
                  <UploadCloud size={28} className="mx-auto text-gray-400 mb-2" />
                  <p className="text-xs font-semibold text-[#084E92]">
                    Click to upload <span className="text-gray-500 font-normal">image</span>
                  </p>
                  <p className="text-[10px] text-gray-400 mt-0.5">JPG, PNG (Max 5MB)</p>
                </div>
              )}
            </div>
          </div>

          {/* 4. Meal-Level Calculation */}
          <div className="bg-white border border-[#E7EAF0] rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-gray-100">
              <Utensils size={16} className="text-[#084E92]" />
              <h3 className="text-sm font-bold text-gray-900">4. Meal–Level Calculation</h3>
            </div>

            <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-100 flex items-start gap-2.5 text-xs text-[#084E92]">
              <Info size={16} className="shrink-0 mt-0.5" />
              <span className="leading-snug">
                Plate waste is measured collectively after meal service.
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 text-xs">
              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-gray-600 font-medium">Total meal dispatched</span>
                <span className="font-bold text-gray-900">
                  {Number(totalMealDispatchedKg || 0)} kg
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-gray-600 font-medium">
                  Less service leftovers{' '}
                  <span className="text-[10px] text-gray-400 block">(unserved food)</span>
                </span>
                <span className="font-bold text-gray-700">
                  {Number(serviceLeftoverQty || 0)} kg
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-gray-700 font-bold">Estimated served quantity</span>
                <span className="font-bold text-[#084E92]">
                  {metrics.estimatedServedQtyKg} kg
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-gray-600 font-medium">
                  Less plate waste{' '}
                  <span className="text-[10px] text-gray-400 block">(collected)</span>
                </span>
                <span className="font-bold text-rose-600">
                  {Number(totalPlateWasteKg || 0)} kg
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-gray-700 font-bold">Estimated consumed quantity</span>
                <span className="font-bold text-emerald-700">
                  {metrics.estimatedConsumedQtyKg} kg
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 border-b border-gray-100">
                <span className="text-gray-600 font-medium">Kitchen not used</span>
                <span className="font-bold text-gray-700">
                  {Number(kitchenNotUsedQty || 0)} kg
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5 border-b border-gray-100 md:border-b-0">
                <span className="text-gray-600 font-medium">Pax served</span>
                <span className="font-bold text-gray-900">
                  {Number(totalPaxServed || 0)}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#084E92] text-white flex items-center justify-between shadow-xs">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 block">
                  Waste Per Person
                </span>
                <span className="text-[11px] opacity-70">
                  {metrics.wastePerPersonKg} kg / person
                </span>
              </div>
              <span className="text-xl font-bold tracking-tight">
                {metrics.wastePerPersonGram} g
              </span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        {!isReadOnly && (
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-200">
            <button
              type="button"
              disabled={savingDraft || submitting}
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 transition cursor-pointer disabled:opacity-60"
            >
              {savingDraft ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save Draft
            </button>
            <button
              type="button"
              disabled={savingDraft || submitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer disabled:opacity-60"
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              Submit Meal Waste Record
            </button>
          </div>
        )}
      </div>
    </Container>
  );
};

export default PlateWasteRecording;
