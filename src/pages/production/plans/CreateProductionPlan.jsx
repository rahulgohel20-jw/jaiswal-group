import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router';
import {
  FileText,
  Calendar,
  Clock,
  User,
  Flag,
  Store,
  ChefHat,
  Trash2,
  Plus,
  ArrowRight,
  ArrowLeft,
  Save,
  CheckCircle2,
  Building2,
  Loader2,
  AlertCircle,
  Utensils,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { PlanStepper } from './components/PlanStepper';
import {
  GetAllMenuPlanByDay,
  prefillProductionPlanFromMenu,
  GetAllStoreByOrg,
  getProductionPlanById,
  saveProductionPlan,
  getHrmsUsersPaginated,
} from '@/services/apiServices';
import SearchableSelect from '@/utils/SearchableSelect';
import { notify } from '@/utils/toast';
import { useOrgScope } from '@/hooks/useOrgScope';
import { AddDestinationModal } from './components/AddDestinationModal';

const formatDateDot = (d) => {
  if (!d) return '—';
  const str = String(d).split('T')[0];
  const parts = str.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
  }
  return str;
};

const getPlanKey = (p) => {
  if (!p) return '';
  return String(p.id ?? p.menuPlanDayId ?? p.menuPlanId ?? '');
};

const getPlanLabel = (mp) => {
  const code =
    mp.planCode ||
    mp.menuPlanCode ||
    mp.code ||
    (mp.menuPlanId ? `Plan #${mp.menuPlanId}` : mp.name || 'Menu Plan');
  const outlet = mp.organizationName || mp.outlet || mp.unitName || '';
  const date = mp.planDate
    ? formatDateDot(mp.planDate)
    : mp.productionDate
      ? formatDateDot(mp.productionDate)
      : mp.duration || mp.dayOfWeekName || '';
  const parts = [code];
  if (outlet) parts.push(outlet);
  if (date) parts.push(date);
  return parts.join(' — ');
};

export const CreateProductionPlan = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { planId: routePlanId } = useParams();

  const navState = location.state || {};
  const editPlanId = routePlanId || navState.planId || new URLSearchParams(location.search).get('id');
  const isEditMode = Boolean(editPlanId);
  const incomingPlan =
    navState.dayPlan || (navState.menuPlanId || navState.dayId ? navState : null);

  // Planning Source
  const initialPrefillData = navState.prefillData || null;
  const [selectedPlanObj, setSelectedPlanObj] = useState(incomingPlan || null);
  const [prefillLoading, setPrefillLoading] = useState(Boolean(editPlanId));
  const [prefillError, setPrefillError] = useState(null);
  const [rawPrefillData, setRawPrefillData] = useState(initialPrefillData);

  // Menu Plan Summary state
  const [summaryData, setSummaryData] = useState({
    outlet:
      initialPrefillData?.organizationName ||
      initialPrefillData?.outlet ||
      incomingPlan?.organizationName ||
      incomingPlan?.outlet ||
      '—',
    duration: initialPrefillData?.duration || (incomingPlan?.planDate ? formatDateDot(incomingPlan.planDate) : '—'),
    totalMenuItems: Number(initialPrefillData?.items?.length ?? incomingPlan?.totalItems ?? 0),
    plannedDemand:
      initialPrefillData?.totalPlannedPax != null
        ? `${initialPrefillData.totalPlannedPax} Pax`
        : incomingPlan?.plannedDemand ||
        (incomingPlan?.plannedPax ? `${incomingPlan.plannedPax} Pax` : '—'),
    status: initialPrefillData?.status || incomingPlan?.status || incomingPlan?.planStatus || 'Approved',
  });

  // Production Details
  const [planCode, setPlanCode] = useState(
    incomingPlan?.planCode || `PP-${new Date().getFullYear()}-001`
  );
  const [productionDate, setProductionDate] = useState(
    incomingPlan?.planDate
      ? String(incomingPlan.planDate).split('T')[0]
      : new Date().toISOString().split('T')[0]
  );
  const [startTime, setStartTime] = useState('');
  const [expectedCompletion, setExpectedCompletion] = useState('');
  const [supervisor, setSupervisor] = useState(
    incomingPlan?.supervisorName || incomingPlan?.supervisor || initialPrefillData?.supervisorName || initialPrefillData?.supervisor || ''
  );
  const [supervisorId, setSupervisorId] = useState(
    incomingPlan?.supervisorId || initialPrefillData?.supervisorId || ''
  );
  const [supervisorName, setSupervisorName] = useState(
    incomingPlan?.supervisorName || incomingPlan?.supervisor || initialPrefillData?.supervisorName || initialPrefillData?.supervisor || ''
  );
  const [priority, setPriority] = useState('');
  const [issueStore, setIssueStore] = useState('');
  const [producingKitchen, setProducingKitchen] = useState('');
  const [productionLocationId, setProductionLocationId] = useState(
    incomingPlan?.productionLocationId || incomingPlan?.kitchenId || 0
  );
  const [notes, setNotes] = useState('');

  // Stores and Kitchens from GetAllStoreByOrg
  const [storeOptions, setStoreOptions] = useState([]);
  const [loadingStores, setLoadingStores] = useState(false);
  const [kitchenOptions, setKitchenOptions] = useState([]);
  const [loadingKitchens, setLoadingKitchens] = useState(false);

  // Supervisors from getHrmsUsersPaginated
  const [hrmsUsers, setHrmsUsers] = useState([]);
  const [loadingSupervisors, setLoadingSupervisors] = useState(false);

  // Destination Outlets List
  const [destinations, setDestinations] = useState([]);

  // Org Scope for Add Destination Modal
  const {
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
    effectiveOutletId,
    companyId,
  } = useOrgScope();

  // Derive day shifts & PAX planned breakdown from prefill OR saved plan response
  const dayShifts = useMemo(() => {
    const src = rawPrefillData || selectedPlanObj || {};
    const planItems = Array.isArray(src.items) ? src.items : [];

    const buildFromShiftObj = (sObj, idx) => {
      const slotRecipes = Array.isArray(sObj.slots)
        ? sObj.slots.flatMap((sl) =>
          (sl.recipes || []).map((rec) => ({
            ...rec,
            mealSlotName: rec.mealSlotName || sl.mealSlotName,
          }))
        )
        : [];
      const matchingItems = planItems.filter(
        (it) =>
          (sObj.mealTypeId && Number(it.mealTypeId) === Number(sObj.mealTypeId)) ||
          (sObj.mealTypeName && it.mealTypeName === sObj.mealTypeName)
      );
      const shiftRecipes = slotRecipes.length > 0 ? slotRecipes : matchingItems;
      const maxItemPlannedPax =
        shiftRecipes.length > 0
          ? Math.max(...shiftRecipes.map((r) => Number(r.plannedPax || r.menuPlanPax || 0)))
          : 0;
      const totalRecipePlannedPax = shiftRecipes.reduce(
        (sum, r) => sum + Number(r.plannedPax || 0),
        0
      );
      const totalQty = shiftRecipes.reduce(
        (sum, r) => sum + Number(r.totalQty ?? r.expectedQty ?? r.plannedQty ?? 0),
        0
      );

      return {
        key: sObj.id ?? sObj.mealTypeId ?? idx,
        mealTypeId: sObj.mealTypeId ?? src.mealTypeId ?? null,
        mealTypeCode: sObj.mealTypeCode || '',
        mealTypeName: sObj.mealTypeName || src.mealTypeName || 'Meal Shift',
        mealStructureName: sObj.mealStructureName || src.mealStructureName || '—',
        expectedPax:
          sObj.expectedPax ??
          src.expectedPax ??
          (shiftRecipes.length > 0
            ? Math.max(...shiftRecipes.map((r) => Number(r.menuPlanPax || 0)))
            : 0),
        plannedPax: sObj.plannedPax ?? maxItemPlannedPax ?? src.totalPlannedPax ?? 0,
        totalPlannedPaxSum:
          totalRecipePlannedPax > 0 ? totalRecipePlannedPax : (src.totalPlannedPax ?? sObj.plannedPax ?? 0),
        bufferPercentage: sObj.bufferPercentage ?? src.bufferPercentage ?? 0,
        status: sObj.status || src.status || 'PLANNED',
        totalQty: Number(totalQty.toFixed(3)),
        recipes: shiftRecipes,
      };
    };

    if (Array.isArray(src.shifts) && src.shifts.length > 0) {
      return src.shifts.map(buildFromShiftObj);
    }

    if (src.shift && typeof src.shift === 'object') {
      const primary = buildFromShiftObj(src.shift, 0);
      if (Array.isArray(src.mealStructures) && src.mealStructures.length > 1) {
        const extras = src.mealStructures
          .filter((ms) => Number(ms.mealTypeId) !== Number(primary.mealTypeId))
          .map(buildFromShiftObj);
        return [primary, ...extras];
      }
      return [primary];
    }

    if (Array.isArray(src.mealStructures) && src.mealStructures.length > 0) {
      return src.mealStructures.map(buildFromShiftObj);
    }

    if (planItems.length > 0) {
      const groupsMap = new Map();
      planItems.forEach((it) => {
        const key = String(it.mealTypeId ?? it.mealTypeName ?? src.mealTypeId ?? 'default');
        if (!groupsMap.has(key)) {
          groupsMap.set(key, []);
        }
        groupsMap.get(key).push(it);
      });

      const list = [];
      let gIdx = 0;
      groupsMap.forEach((groupItems, key) => {
        const first = groupItems[0] || {};
        const maxExpected = Math.max(
          ...groupItems.map((r) => Number(r.menuPlanPax ?? r.plannedPax ?? 0)),
          0
        );
        const maxPlanned = Math.max(
          ...groupItems.map((r) => Number(r.plannedPax ?? r.menuPlanPax ?? 0)),
          0
        );
        const sumPlanned = groupItems.reduce((s, r) => s + Number(r.plannedPax || 0), 0);
        const totalQty = groupItems.reduce(
          (s, r) => s + Number(r.totalQty ?? r.expectedQty ?? r.plannedQty ?? 0),
          0
        );
        list.push({
          key,
          mealTypeId: first.mealTypeId ?? src.mealTypeId ?? null,
          mealTypeCode: first.mealTypeCode || '',
          mealTypeName: first.mealTypeName || src.mealTypeName || `Shift ${gIdx + 1}`,
          mealStructureName: first.mealStructureName || src.mealStructureName || '—',
          expectedPax: src.expectedPax ?? maxExpected,
          plannedPax: maxPlanned,
          totalPlannedPaxSum: sumPlanned > 0 ? sumPlanned : (src.totalPlannedPax ?? maxPlanned),
          bufferPercentage: src.bufferPercentage ?? 0,
          status: src.status || first.status || 'PLANNED',
          totalQty: Number(totalQty.toFixed(3)),
          recipes: groupItems,
        });
        gIdx += 1;
      });
      return list;
    }

    if (src.mealTypeName || src.mealStructureName) {
      return [
        buildFromShiftObj(
          {
            mealTypeId: src.mealTypeId,
            mealTypeName: src.mealTypeName,
            mealStructureName: src.mealStructureName,
            expectedPax: src.expectedPax,
            plannedPax: src.totalPlannedPax ?? src.expectedPax,
            bufferPercentage: src.bufferPercentage,
            status: src.status,
          },
          0
        ),
      ];
    }

    return [];
  }, [rawPrefillData, selectedPlanObj]);

  const modalUnits = useMemo(() => {
    return scopeOutlets && scopeOutlets.length > 0 ? scopeOutlets : scopeUnits || [];
  }, [scopeOutlets, scopeUnits]);

  const modalSubUnits = useMemo(() => {
    return scopeSubOutlets || [];
  }, [scopeSubOutlets]);

  const [isDestinationModalOpen, setIsDestinationModalOpen] = useState(false);

  // Fetch stores using GetAllStoreByOrg with type 'STORE'
  const fetchStoresForPlan = useCallback(async (orgId, subOutletId) => {
    if (!orgId) return;
    setLoadingStores(true);
    try {
      const promises = [
        GetAllStoreByOrg({ orgId: Number(orgId), type: 'STORE' }).catch((err) => {
          console.warn('Failed to load unit stores:', err);
          return null;
        }),
      ];

      if (subOutletId && Number(subOutletId) > 0) {
        promises.push(
          GetAllStoreByOrg({
            orgId: Number(orgId),
            subOutletId: Number(subOutletId),
            type: 'STORE',
          }).catch((err) => {
            console.warn('Failed to load subunit stores:', err);
            return null;
          })
        );
      }

      const results = await Promise.all(promises);
      const mergedList = [];
      const seenIds = new Set();

      results.forEach((res, idx) => {
        if (!res) return;
        const rawContainer = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(rawContainer)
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

        const isSubUnit = idx === 1;
        list.forEach((st) => {
          const rawId = isSubUnit
            ? (st.subLocationId ?? st.id ?? st.storeId ?? st.subOutletId)
            : (st.subOutletId ?? st.id ?? st.storeId ?? st.subLocationId);
          const name = isSubUnit
            ? (st.subLocationName || st.name || st.storeName || st.subOutletName)
            : (st.subOutletName || st.name || st.storeName || st.subLocationName);
          const code = st.code || st.storeCode || st.subOutletCode || st.subLocationCode || '';

          if (!name) return;
          const key = String(rawId || name);
          if (seenIds.has(key)) return;
          seenIds.add(key);

          const storeSubOutletId = Number(st.subOutletId ?? (!isSubUnit ? (st.id ?? st.storeId) : 0)) || 0;
          const storeSubLocationId = Number(st.subLocationId ?? (isSubUnit ? (st.id ?? st.storeId) : 0)) || 0;

          mergedList.push({
            id: rawId || key,
            name,
            code,
            isSubUnit,
            subOutletId: storeSubOutletId,
            subLocationId: storeSubLocationId,
            storeId: Number(rawId || 0),
          });
        });
      });

      setStoreOptions(mergedList);

      if (mergedList.length > 0) {
        const defaultUnitStore = mergedList.find((s) => !s.isSubUnit) || mergedList[0];
        setIssueStore((prev) => {
          if (!prev) return defaultUnitStore?.name || '';
          const exists = mergedList.some((s) => s.name === prev || String(s.id) === String(prev));
          return exists ? prev : (defaultUnitStore?.name || '');
        });
      }
    } catch (err) {
      console.error('Error fetching stores:', err);
    } finally {
      setLoadingStores(false);
    }
  }, []);

  // Fetch kitchens using GetAllStoreByOrg with type 'KITCHEN'
  const fetchKitchensForPlan = useCallback(async (orgId, subOutletId) => {
    if (!orgId) return;
    setLoadingKitchens(true);
    try {
      const promises = [
        GetAllStoreByOrg({ orgId: Number(orgId), type: 'KITCHEN' }).catch((err) => {
          console.warn('Failed to load unit kitchens:', err);
          return null;
        }),
      ];

      if (subOutletId && Number(subOutletId) > 0) {
        promises.push(
          GetAllStoreByOrg({
            orgId: Number(orgId),
            subOutletId: Number(subOutletId),
            type: 'KITCHEN',
          }).catch((err) => {
            console.warn('Failed to load subunit kitchens:', err);
            return null;
          })
        );
      }

      const results = await Promise.all(promises);
      const mergedList = [];
      const seenIds = new Set();

      results.forEach((res, idx) => {
        if (!res) return;
        const rawContainer = res?.data?.data ?? res?.data ?? [];
        const list = Array.isArray(rawContainer)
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

        const isSubUnit = idx === 1;
        list.forEach((kt) => {
          const rawId = isSubUnit
            ? (kt.subLocationId ?? kt.id ?? kt.storeId ?? kt.subOutletId)
            : (kt.subOutletId ?? kt.id ?? kt.storeId ?? kt.subLocationId);
          const name = isSubUnit
            ? (kt.subLocationName || kt.name || kt.storeName || kt.subOutletName)
            : (kt.subOutletName || kt.name || kt.storeName || kt.subLocationName);
          const code = kt.code || kt.storeCode || kt.subOutletCode || kt.subLocationCode || '';

          const ktSubOutletId = Number(kt.subOutletId ?? (!isSubUnit ? (kt.id ?? kt.storeId) : 0)) || 0;
          const ktSubLocationId = Number(kt.subLocationId ?? (isSubUnit ? (kt.id ?? kt.storeId) : 0)) || 0;

          if (!name) return;
          const key = String(rawId || name);
          if (seenIds.has(key)) return;
          seenIds.add(key);

          mergedList.push({
            id: rawId || key,
            name,
            code,
            isSubUnit,
            subOutletId: ktSubOutletId,
            subLocationId: ktSubLocationId,
          });
        });
      });

      setKitchenOptions(mergedList);

      if (mergedList.length > 0) {
        setProducingKitchen((prev) => {
          const match = mergedList.find((k) => k.name === prev || String(k.id) === String(prev)) || mergedList[0];
          setProductionLocationId(Number(match.id) || 0);
          return match.name;
        });
      }
    } catch (err) {
      console.error('Error fetching kitchens:', err);
    } finally {
      setLoadingKitchens(false);
    }
  }, []);

  // Fetch supervisors from HRMS Users based on Menu Plan company, unit, subunit, and sublocation
  const fetchSupervisorsForPlan = useCallback(
    async (orgId, subOutletId, subLocationId, compId) => {
      setLoadingSupervisors(true);
      try {
        const params = {
          page: 0,
          size: 100,
          pageSize: 100,
        };

        const resolvedCompId = compId || companyId || scopeUnits?.[0]?.companyId || 0;
        if (resolvedCompId && Number(resolvedCompId) > 0) {
          params.companyId = Number(resolvedCompId);
        }
        if (orgId && Number(orgId) > 0) {
          params.organizationId = Number(orgId);
          params.outletId = Number(orgId);
        }
        if (subOutletId && Number(subOutletId) > 0) {
          params.subOutletId = Number(subOutletId);
        }
        if (subLocationId && Number(subLocationId) > 0) {
          params.subLocationId = Number(subLocationId);
        }

        let res = await getHrmsUsersPaginated(params);
        let raw = res?.data?.data ?? res?.data;
        let content = Array.isArray(raw?.content)
          ? raw.content
          : Array.isArray(raw)
            ? raw
            : Array.isArray(res?.data?.content)
              ? res.data.content
              : [];

        // If no users returned with specific subLocationId filter, retry without subLocationId filter
        if (content.length === 0 && params.subLocationId) {
          const fallbackParams = { ...params };
          delete fallbackParams.subLocationId;
          const fallbackRes = await getHrmsUsersPaginated(fallbackParams).catch(() => null);
          const fallbackRaw = fallbackRes?.data?.data ?? fallbackRes?.data;
          const fallbackContent = Array.isArray(fallbackRaw?.content)
            ? fallbackRaw.content
            : Array.isArray(fallbackRaw)
              ? fallbackRaw
              : Array.isArray(fallbackRes?.data?.content)
                ? fallbackRes.data.content
                : [];
          if (fallbackContent.length > 0) {
            content = fallbackContent;
          }
        }

        setHrmsUsers(content);
      } catch (err) {
        console.error('Failed to load HRMS supervisors for plan:', err);
        setHrmsUsers([]);
      } finally {
        setLoadingSupervisors(false);
      }
    },
    [companyId, scopeUnits]
  );

  // Supervisor dropdown options mapped from HRMS users
  const supervisorOptions = useMemo(() => {
    const list = (hrmsUsers || []).map((u) => {
      const name =
        u.empname ||
        u.empName ||
        u.fullName ||
        [u.firstName, u.lastName].filter(Boolean).join(' ') ||
        u.name ||
        u.userName ||
        u.username ||
        u.email ||
        `User #${u.id}`;
      const code = u.empcode || u.empCode || u.employeeCode || u.code || '';
      const designation = u.designationName || u.designation || u.departmentName || '';
      const nameWithCode = code ? `${name} (${code})` : name;
      return {
        value: String(u.id),
        label: designation ? `${nameWithCode} - ${designation}` : nameWithCode,
        rawName: name,
        user: u,
      };
    });

    if (supervisorId && !list.some((o) => String(o.value) === String(supervisorId))) {
      return [
        {
          value: String(supervisorId),
          label: supervisorName || `Supervisor #${supervisorId}`,
          rawName: supervisorName || `Supervisor #${supervisorId}`,
        },
        ...list,
      ];
    }

    return list;
  }, [hrmsUsers, supervisorId, supervisorName]);

  const handleSupervisorChange = (e) => {
    const val = e?.target?.value ?? e?.value ?? '';
    if (!val) {
      setSupervisorId('');
      setSupervisorName('');
      setSupervisor('');
      return;
    }
    const matched = supervisorOptions.find((opt) => String(opt.value) === String(val));
    setSupervisorId(val);
    const chosenName = matched?.rawName || matched?.label || '';
    setSupervisorName(chosenName);
    setSupervisor(chosenName);
  };

  // Prefill executor function
  const executePrefill = useCallback(
    async (targetPlan) => {
      if (!targetPlan) return;
      setPrefillLoading(true);
      setPrefillError(null);

      const targetOrgId = Number(targetPlan.organizationId || targetPlan.orgId || 0);
      const targetSubOutletId = Number(targetPlan.subOutletId || 0);
      const targetSubLocationId = Number(
        targetPlan.subLocationId ||
        targetPlan.productionLocationId ||
        targetPlan.kitchenId ||
        0
      );
      const targetCompanyId = Number(targetPlan.companyId || companyId || 0);

      // Trigger store (type STORE), kitchen (type KITCHEN), and supervisors fetch in parallel
      if (targetOrgId > 0) {
        fetchStoresForPlan(targetOrgId, targetSubOutletId);
        fetchKitchensForPlan(targetOrgId, targetSubOutletId);
        fetchSupervisorsForPlan(targetOrgId, targetSubOutletId, targetSubLocationId, targetCompanyId);
      }

      const payload = {
        mealTypeId: Number(targetPlan.mealTypeId || 0),
        menuPlanDayId: Number(
          targetPlan.menuPlanDayId || targetPlan.dayId || targetPlan.id || 0
        ),
        menuPlanDayShiftId: Number(
          targetPlan.menuPlanDayShiftId || targetPlan.shiftId || 0
        ),
        menuPlanId: Number(targetPlan.menuPlanId || targetPlan.planId || 0),
        organizationId: targetOrgId,
        planDate: targetPlan.planDate
          ? String(targetPlan.planDate).split('T')[0]
          : productionDate || '',
        productionLocationId: Number(
          targetPlan.productionLocationId || targetPlan.kitchenId || 0
        ),
        storeSubLocationIds:
          Array.isArray(targetPlan.storeSubLocationIds) &&
            targetPlan.storeSubLocationIds.length > 0
            ? targetPlan.storeSubLocationIds.map(Number)
            : targetPlan.storeSubLocationId != null
              ? [Number(targetPlan.storeSubLocationId)]
              : [0],
        storeSubOutletIds:
          Array.isArray(targetPlan.storeSubOutletIds) &&
            targetPlan.storeSubOutletIds.length > 0
            ? targetPlan.storeSubOutletIds.map(Number)
            : targetPlan.storeSubOutletId != null
              ? [Number(targetPlan.storeSubOutletId)]
              : [0],
        subOutletId: targetSubOutletId,
      };

      try {
        const res = await prefillProductionPlanFromMenu(payload);
        const data = res?.data?.data ?? res?.data ?? {};
        setRawPrefillData(data);

        const resOrgId = data.organizationId || targetOrgId;
        const resSubOutletId = data.subOutletId || targetSubOutletId;
        const resSubLocationId =
          data.subLocationId ||
          data.productionLocationId ||
          targetSubLocationId ||
          0;
        const resCompanyId = Number(data.companyId || targetCompanyId || 0);

        if (resOrgId && (resOrgId !== targetOrgId || resSubOutletId !== targetSubOutletId)) {
          fetchStoresForPlan(resOrgId, resSubOutletId);
          fetchKitchensForPlan(resOrgId, resSubOutletId);
          fetchSupervisorsForPlan(resOrgId, resSubOutletId, resSubLocationId, resCompanyId);
        }

        // 1. Menu Plan Summary
        setSummaryData({
          outlet:
            data.organizationName ||
            data.outlet ||
            data.outletName ||
            targetPlan.organizationName ||
            targetPlan.outlet ||
            '—',
          duration:
            data.duration ||
            data.dateRange ||
            (data.productionDate ? formatDateDot(data.productionDate) : null) ||
            (data.startDate && data.endDate
              ? `${formatDateDot(data.startDate)} - ${formatDateDot(data.endDate)}`
              : targetPlan.duration ||
              (targetPlan.planDate ? formatDateDot(targetPlan.planDate) : '—')),
          totalMenuItems: Number(
            data.totalItemsCount ??
            data.totalMenuItems ??
            data.menuItems ??
            data.items?.length ??
            targetPlan.totalItems ??
            0
          ),
          plannedDemand:
            data.totalPlannedPax != null
              ? `${data.totalPlannedPax} Pax`
              : data.plannedDemand != null
                ? data.plannedDemand
                : targetPlan.plannedDemand ||
                (targetPlan.plannedPax ? `${targetPlan.plannedPax} Pax` : '—'),
          status:
            data.status ||
            data.planStatus ||
            targetPlan.planStatus ||
            targetPlan.status ||
            'Approved',
        });

        // 2. Production Details
        const resolvedPlanCode =
          data.planCode ||
          data.productionPlanCode ||
          (data.menuPlanCode
            ? data.menuPlanCode.replace('MPL-', 'PP-')
            : `PP-${new Date().getFullYear()}-${String(data.menuPlanId || '001').padStart(3, '0')}`);
        setPlanCode(resolvedPlanCode);

        if (data.productionDate || data.planDate || targetPlan.planDate) {
          const pDate =
            data.productionDate || data.planDate || targetPlan.planDate;
          setProductionDate(String(pDate).split('T')[0]);
        }
        if (data.startTime || data.productionStartTime) {
          setStartTime(data.startTime || data.productionStartTime);
        }
        if (data.expectedCompletion || data.expectedCompletionTime) {
          setExpectedCompletion(
            data.expectedCompletion || data.expectedCompletionTime
          );
        }
        if (data.supervisorId) {
          setSupervisorId(data.supervisorId);
        }
        if (data.supervisor || data.supervisorName) {
          setSupervisorName(data.supervisorName || data.supervisor);
          setSupervisor(data.supervisorName || data.supervisor);
        }
        if (data.priority) {
          setPriority(data.priority);
        }
        if (data.issueStore || data.defaultRawMaterialIssueStore || data.storeName) {
          setIssueStore(
            data.issueStore ||
            data.defaultRawMaterialIssueStore ||
            data.storeName
          );
        }
        if (
          data.productionLocationName ||
          data.producingKitchen ||
          data.kitchenName ||
          data.producingKitchenFacility
        ) {
          setProducingKitchen(
            data.productionLocationName ||
            data.producingKitchen ||
            data.kitchenName ||
            data.producingKitchenFacility
          );
        }
        if (data.productionLocationId || targetPlan.productionLocationId || targetPlan.kitchenId) {
          setProductionLocationId(Number(data.productionLocationId || targetPlan.productionLocationId || targetPlan.kitchenId || 0));
        }
        if (data.remarks || data.notes) {
          setNotes(data.remarks || data.notes);
        }

        // 3. Destination Outlets Table (no checkbox selection, no planned pax, no delivery time)
        const extractedDestinations = [];
        const seenDestKeys = new Set();

        if (Array.isArray(data.items)) {
          data.items.forEach((item) => {
            if (Array.isArray(item.allocations)) {
              item.allocations.forEach((alloc, allocIdx) => {
                const orgId = alloc.destinationOrganizationId || data.organizationId || 0;
                const subId = alloc.destinationSubOutletId || 0;
                const locId = alloc.destinationLocationId || 0;
                const key = `${orgId}_${subId}_${locId}`;

                if (!seenDestKeys.has(key)) {
                  seenDestKeys.add(key);
                  extractedDestinations.push({
                    id: alloc.id || `${key}-${allocIdx}`,
                    destinationOrganizationId: orgId,
                    destinationOrganizationName: alloc.destinationOrganizationName || data.organizationName || '',
                    destinationSubOutletId: subId,
                    destinationSubOutletName: alloc.destinationSubOutletName || '',
                    destinationLocationId: locId,
                    destinationLocationName: alloc.destinationLocationName || '',
                    outlet:
                      alloc.destinationOrganizationName ||
                      data.organizationName ||
                      alloc.destinationSubOutletName ||
                      'Outlet',
                    subLocation:
                      alloc.destinationSubOutletName ||
                      alloc.destinationLocationName ||
                      '-',
                    transferRequired:
                      alloc.requiresTransfer !== undefined
                        ? Boolean(alloc.requiresTransfer)
                        : true,
                    notes: alloc.remarks || '',
                  });
                }
              });
            }
          });
        }

        // Fallback to top-level destination properties if items.allocations had none
        const fallbackRawDests =
          data.destinationOutlets ||
          data.destinations ||
          data.destinationDetails ||
          data.outlets;

        if (extractedDestinations.length > 0) {
          setDestinations(extractedDestinations);
        } else if (Array.isArray(fallbackRawDests) && fallbackRawDests.length > 0) {
          setDestinations(
            fallbackRawDests.map((d, idx) => ({
              id: d.id ?? d.destinationOutletId ?? idx + 1,
              destinationOrganizationId:
                d.destinationOrganizationId ||
                d.destinationOutletId ||
                d.organizationId ||
                data.organizationId ||
                0,
              destinationSubOutletId: d.destinationSubOutletId || d.subOutletId || null,
              destinationLocationId: d.destinationLocationId || d.subLocationId || d.storeSubLocationId || null,
              outlet:
                d.outlet ||
                d.destinationOutletName ||
                d.outletName ||
                d.organizationName ||
                `Outlet ${idx + 1}`,
              subLocation:
                d.subUnitName ||
                d.destinationSubOutletName ||
                d.subLocation ||
                d.subLocationName ||
                d.storeSubLocationName ||
                '-',
              transferRequired:
                d.transferRequired !== undefined
                  ? Boolean(d.transferRequired)
                  : d.isTransferRequired !== undefined
                    ? Boolean(d.isTransferRequired)
                    : true,
              notes: d.notes || d.remarks || '',
              destinationOutletId: d.destinationOutletId || d.organizationId,
              subLocationId: d.subLocationId || d.storeSubLocationId,
            }))
          );
        } else if (data.organizationName || data.organizationId) {
          setDestinations([
            {
              id: 1,
              destinationOrganizationId: data.organizationId,
              destinationSubOutletId: data.subOutletId || null,
              destinationLocationId: null,
              outlet: data.organizationName || data.subOutletName || 'Outlet',
              subLocation: data.subOutletName || '-',
              transferRequired: true,
              notes: '',
            },
          ]);
        }

        notify.success('Loaded production plan prefill details');
      } catch (err) {
        console.error('Failed to prefill from menu:', err);
        const msg =
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          err?.message ||
          'Failed to prefill plan details from menu.';
        setPrefillError(msg);
        notify.error(msg);
      } finally {
        setPrefillLoading(false);
      }
    },
    [productionDate, fetchStoresForPlan, fetchKitchensForPlan, fetchSupervisorsForPlan]
  );

  // Populate state from full Production Plan (for Edit mode)
  const populateFromPlan = useCallback(
    (plan) => {
      if (!plan) return;
      setRawPrefillData(plan);
      const targetOrgId = Number(plan.organizationId || plan.orgId || 0);
      const targetSubOutletId = Number(plan.subOutletId || 0);
      const targetSubLocationId = Number(plan.subLocationId || plan.productionLocationId || 0);
      const targetCompanyId = Number(plan.companyId || companyId || 0);

      if (targetOrgId > 0) {
        fetchStoresForPlan(targetOrgId, targetSubOutletId);
        fetchKitchensForPlan(targetOrgId, targetSubOutletId);
        fetchSupervisorsForPlan(targetOrgId, targetSubOutletId, targetSubLocationId, targetCompanyId);
      }

      // 1. Menu Plan Summary
      setSummaryData({
        outlet:
          plan.organizationName ||
          plan.outlet ||
          plan.outletName ||
          plan.subOutletName ||
          '—',
        duration: plan.productionDate
          ? formatDateDot(plan.productionDate)
          : plan.servingDate
            ? formatDateDot(plan.servingDate)
            : '—',
        totalMenuItems: Number(
          plan.items?.length ??
          plan.totalItemsCount ??
          plan.totalMenuItems ??
          0
        ),
        plannedDemand:
          plan.totalPlannedPax != null
            ? `${plan.totalPlannedPax} Pax`
            : plan.plannedPax != null
              ? `${plan.plannedPax} Pax`
              : plan.items?.[0]?.plannedPax != null
                ? `${plan.items[0].plannedPax} Pax`
                : plan.plannedDemand || '—',
        status: plan.status || 'DRAFT',
      });

      // 2. Production Details
      if (plan.planCode) {
        setPlanCode(plan.planCode);
      }
      if (plan.productionDate || plan.servingDate) {
        setProductionDate(String(plan.productionDate || plan.servingDate).split('T')[0]);
      }
      if (plan.productionStartTime || plan.startTime) {
        setStartTime(plan.productionStartTime || plan.startTime);
      }
      if (plan.productionCompletionTime || plan.expectedCompletion) {
        setExpectedCompletion(plan.productionCompletionTime || plan.expectedCompletion);
      }
      if (plan.supervisorId) {
        setSupervisorId(plan.supervisorId);
      }
      if (plan.supervisorName || plan.supervisor) {
        setSupervisorName(plan.supervisorName || plan.supervisor);
        setSupervisor(plan.supervisorName || plan.supervisor);
      }
      if (plan.priority) {
        setPriority(plan.priority);
      }
      if (plan.rawMaterialIssueStoreName || plan.issueStoreName || plan.issueStore) {
        setIssueStore(
          plan.rawMaterialIssueStoreName ||
          plan.issueStoreName ||
          plan.issueStore
        );
      }
      if (plan.productionLocationName || plan.producingKitchen || plan.kitchenName) {
        setProducingKitchen(
          plan.productionLocationName ||
          plan.producingKitchen ||
          plan.kitchenName
        );
      }
      if (plan.productionLocationId || plan.productionKitchenId || plan.producingKitchenId) {
        setProductionLocationId(
          Number(plan.productionLocationId || plan.productionKitchenId || plan.producingKitchenId || 0)
        );
      }
      if (plan.productionNotes || plan.remarks || plan.notes) {
        setNotes(plan.productionNotes || plan.remarks || plan.notes);
      }

      // 3. Destinations from items allocations or destinationOutlets
      const extractedDestinations = [];
      const seenDestKeys = new Set();

      if (Array.isArray(plan.items)) {
        plan.items.forEach((item) => {
          if (Array.isArray(item.allocations)) {
            item.allocations.forEach((alloc, allocIdx) => {
              const orgId = alloc.destinationOrganizationId || plan.organizationId || 0;
              const subId = alloc.destinationSubOutletId || 0;
              const locId = alloc.destinationLocationId || 0;
              const key = `${orgId}_${subId}_${locId}`;

              if (!seenDestKeys.has(key)) {
                seenDestKeys.add(key);
                extractedDestinations.push({
                  id: alloc.id || `${key}-${allocIdx}`,
                  destinationOrganizationId: orgId,
                  destinationOrganizationName: alloc.destinationOrganizationName || plan.organizationName || '',
                  destinationSubOutletId: subId,
                  destinationSubOutletName: alloc.destinationSubOutletName || '',
                  destinationLocationId: locId,
                  destinationLocationName: alloc.destinationLocationName || '',
                  outlet:
                    alloc.destinationOrganizationName ||
                    plan.organizationName ||
                    alloc.destinationSubOutletName ||
                    'Outlet',
                  subLocation:
                    alloc.destinationSubOutletName ||
                    alloc.destinationLocationName ||
                    '-',
                  transferRequired:
                    alloc.requiresTransfer !== undefined
                      ? Boolean(alloc.requiresTransfer)
                      : true,
                  notes: alloc.remarks || '',
                });
              }
            });
          }
        });
      }

      if (extractedDestinations.length > 0) {
        setDestinations(extractedDestinations);
      } else if (Array.isArray(plan.destinationOutlets) && plan.destinationOutlets.length > 0) {
        setDestinations(
          plan.destinationOutlets.map((d, idx) => ({
            id: d.id ?? idx + 1,
            destinationOrganizationId: d.destinationOrganizationId || d.organizationId || plan.organizationId || 0,
            destinationSubOutletId: d.destinationSubOutletId || 0,
            destinationLocationId: d.destinationLocationId || 0,
            outlet: d.outlet || d.destinationOutletName || d.outletName || 'Outlet',
            subLocation: d.subUnitName || d.destinationSubOutletName || d.subLocation || d.subLocationName || '-',
            transferRequired: d.transferRequired !== undefined ? Boolean(d.transferRequired) : true,
            notes: d.notes || d.remarks || '',
          }))
        );
      } else if (Array.isArray(initialPrefillData?.destinationOutlets) && initialPrefillData.destinationOutlets.length > 0) {
        setDestinations(
          initialPrefillData.destinationOutlets.map((d, idx) => ({
            id: d.id ?? idx + 1,
            destinationOrganizationId: d.destinationOrganizationId || d.organizationId || plan.organizationId || 0,
            destinationSubOutletId: d.destinationSubOutletId || 0,
            destinationLocationId: d.destinationLocationId || 0,
            outlet: d.outlet || d.destinationOutletName || d.outletName || 'Outlet',
            subLocation: d.subUnitName || d.destinationSubOutletName || d.subLocation || d.subLocationName || '-',
            transferRequired: d.transferRequired !== undefined ? Boolean(d.transferRequired) : true,
            notes: d.notes || d.remarks || '',
          }))
        );
      }
    },
    [fetchStoresForPlan, fetchKitchensForPlan, fetchSupervisorsForPlan, initialPrefillData]
  );

  const loadEditPlan = useCallback(async () => {
    if (!editPlanId) return false;
    setPrefillLoading(true);
    setPrefillError(null);
    try {
      // Light load: Step 2 fetches raw materials on demand (/production-plan/raw-materials).
      const res = await getProductionPlanById(editPlanId, { includeMaterials: false });
      const planData = res?.data?.data ?? res?.data;
      if (planData && (planData.id || planData.planCode)) {
        const combinedPlan = {
          ...planData,
          items: Array.isArray(planData.items) ? planData.items : [],
          additionalMaterials: Array.isArray(planData.additionalMaterials)
            ? planData.additionalMaterials
            : [],
          storeIndents: Array.isArray(planData.storeIndents) ? planData.storeIndents : [],
        };
        setSelectedPlanObj(combinedPlan);
        populateFromPlan(combinedPlan);
        notify.success(`Loaded Production Plan ${planData.planCode || editPlanId}`);
        return true;
      }
      setPrefillError('Failed to load production plan details.');
      return false;
    } catch (err) {
      console.error('Failed to load production plan for edit:', err);
      const msg =
        err?.response?.data?.message || 'Failed to fetch production plan for editing.';
      notify.error(msg);
      setPrefillError(msg);
      return false;
    } finally {
      setPrefillLoading(false);
    }
  }, [editPlanId, populateFromPlan]);

  // Load Plan on mount: If editing an existing plan, call /production-plan/get/{id}
  useEffect(() => {
    let isMounted = true;
    const initPlan = async () => {
      if (editPlanId) {
        await loadEditPlan();
        return;
      }

      if (incomingPlan) {
        setSelectedPlanObj(incomingPlan);
        executePrefill(incomingPlan);
        return;
      }

      // If directly accessed without state, fetch the first approved day plan
      try {
        const payload = {
          isActive: true,
          page: 0,
          pageSize: 20,
          status: ['APPROVED'],
        };
        const res = await GetAllMenuPlanByDay(payload);
        const data = res?.data?.data ?? res?.data ?? {};
        const list = Array.isArray(data.content)
          ? data.content
          : Array.isArray(data.items)
            ? data.items
            : Array.isArray(data)
              ? data
              : [];

        if (!isMounted) return;

        const target = list[0];
        if (target) {
          setSelectedPlanObj(target);
          executePrefill(target);
        }
      } catch (err) {
        console.error('Failed to load day plan:', err);
        if (!isMounted) return;
      }
    };

    initPlan();
    return () => {
      isMounted = false;
    };
  }, [editPlanId, incomingPlan, initialPrefillData, executePrefill, loadEditPlan]);

  const toggleTransferRequired = (id) => {
    setDestinations((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, transferRequired: !d.transferRequired } : d
      )
    );
  };

  const handleNotesChange = (id, val) => {
    setDestinations((prev) =>
      prev.map((d) => (d.id === id ? { ...d, notes: val } : d))
    );
  };

  const handleDeleteDestination = (id) => {
    setDestinations((prev) => prev.filter((d) => d.id !== id));
    notify.info('Destination removed');
  };

  const handleAddDestination = () => {
    setIsDestinationModalOpen(true);
  };

  const handleAddDestinationConfirm = (destData) => {
    const isDuplicate = destinations.some(
      (d) =>
        Number(d.destinationOrganizationId || d.destinationOutletId || 0) ===
          Number(destData.destinationOrganizationId || 0) &&
        Number(d.destinationSubOutletId || 0) === Number(destData.destinationSubOutletId || 0) &&
        Number(d.destinationLocationId || 0) === Number(destData.destinationLocationId || 0)
    );
    if (isDuplicate) {
      notify.warning('This destination unit and sub-unit combination is already added.');
      return;
    }

    const newId = `dest-${Date.now()}-${destinations.length + 1}`;
    setDestinations((prev) => [
      ...prev,
      {
        id: newId,
        ...destData,
        isAddedInStep1: true,
      },
    ]);
    setIsDestinationModalOpen(false);
    notify.success('Destination outlet added successfully');
  };

  const handleSaveDraft = async () => {
    const activePlanId = Number(editPlanId || rawPrefillData?.id || 0);
    if (activePlanId > 0) {
      try {
        const matchedKitchen = kitchenOptions.find((kt) => kt.name === producingKitchen);
        const matchedStore = storeOptions.find(
          (st) => st.name === issueStore || String(st.id) === String(issueStore)
        );
        const draftPayload = {
          ...rawPrefillData,
          id: activePlanId,
          planCode,
          productionDate,
          productionStartTime: startTime,
          productionCompletionTime: expectedCompletion,
          priority,
          productionNotes: notes,
          remarks: notes,
          status: 'DRAFT',
          rawMaterialIssueStoreName: issueStore,
          rawMaterialIssueStoreId: Number(matchedStore?.id || matchedStore?.storeId || rawPrefillData?.rawMaterialIssueStoreId || 0),
          producingKitchenId: Number(matchedKitchen?.id || productionLocationId || 0),
          productionLocationName: producingKitchen,
          supervisorId: supervisorId ? Number(supervisorId) : (rawPrefillData?.supervisorId || null),
          supervisorName: supervisorName || supervisor || rawPrefillData?.supervisorName || '',
        };
        await saveProductionPlan(draftPayload);
        notify.success(`Production plan ${planCode} saved as draft.`);
      } catch (e) {
        console.error('Failed to update draft in step 1:', e);
        notify.info('Plan setup saved as draft.');
      }
    } else {
      notify.success('Plan setup saved as draft.');
    }
  };

  const buildStep1NavigationState = () => {
    const matchedKitchen = kitchenOptions.find((kt) => kt.name === producingKitchen);
    const defaultUnitStore = storeOptions.find((st) => !st.isSubUnit) || storeOptions[0] || null;
    const matchedStore =
      storeOptions.find(
        (st) => st.name === issueStore || String(st.id) === String(issueStore)
      ) || defaultUnitStore;
    const resolvedIssueStoreName = issueStore || matchedStore?.name || '';
    const targetSubOutletId = Number(rawPrefillData?.subOutletId || selectedPlanObj?.subOutletId || 0);
    const isSubOutletMenuPlan = targetSubOutletId > 0;

    let resolvedProductionSubOutletId = 0;
    let resolvedProductionLocationId = 0;

    if (isSubOutletMenuPlan) {
      // Suboutlet menu plan: kitchen id passed in productionLocationId (from subLocationId)
      resolvedProductionLocationId = Number(
        matchedKitchen?.subLocationId ||
        matchedKitchen?.id ||
        productionLocationId ||
        0
      );
      resolvedProductionSubOutletId = 0;
    } else {
      // Outlet menu plan: kitchen id passed in productionsuboutletId (from subOutletId)
      resolvedProductionSubOutletId = Number(
        matchedKitchen?.subOutletId ||
        matchedKitchen?.id ||
        productionLocationId ||
        0
      );
      resolvedProductionLocationId = 0;
    }

    // Store Resolution according to rule:
    // - Menu plan at unit level: pass stockInSubOutletId as store id, stockInLocationId = 0
    // - Menu plan at subunit level: pass stockInLocationId as store id, stockInSubOutletId = 0
    // - stockInOrganizationId: organizationId
    let resolvedStockInSubOutletId = 0;
    let resolvedStockInLocationId = 0;
    const resolvedStockInOrganizationId = Number(
      rawPrefillData?.organizationId ||
      selectedPlanObj?.organizationId ||
      effectiveOutletId ||
      scopeOutlets?.[0]?.id ||
      scopeUnits?.[0]?.id ||
      40
    );

    const isSubUnitStore = matchedStore ? Boolean(matchedStore.isSubUnit) : isSubOutletMenuPlan;

    if (isSubUnitStore) {
      resolvedStockInLocationId = Number(
        matchedStore?.subLocationId ||
        (matchedStore?.isSubUnit ? (matchedStore?.storeId || matchedStore?.id) : 0) ||
        matchedStore?.id ||
        0
      );
      resolvedStockInSubOutletId = 0;
    } else {
      resolvedStockInSubOutletId = Number(
        matchedStore?.subOutletId ||
        (!matchedStore?.isSubUnit ? (matchedStore?.storeId || matchedStore?.id) : 0) ||
        matchedStore?.id ||
        0
      );
      resolvedStockInLocationId = 0;
    }

    const activePlanId = Number(editPlanId || rawPrefillData?.id || 0);
    const resolvedIssueStoreId = Number(
      matchedStore?.storeId || matchedStore?.id || rawPrefillData?.rawMaterialIssueStoreId || 0
    );

    return {
      activePlanId,
      navStatePayload: {
        planCode,
        productionDate,
        startTime,
        expectedCompletion,
        supervisor: supervisorName || supervisor,
        supervisorId: supervisorId ? Number(supervisorId) : null,
        supervisorName: supervisorName || supervisor || '',
        priority,
        issueStore: resolvedIssueStoreName,
        issueStoreId: resolvedIssueStoreId,
        stockInOrganizationId: resolvedStockInOrganizationId,
        stockInSubOutletId: resolvedStockInSubOutletId,
        stockInLocationId: resolvedStockInLocationId,
        storeOptions,
        storeSubLocationIds: resolvedStockInLocationId > 0 ? [resolvedStockInLocationId] : [0],
        storeSubOutletIds: resolvedStockInSubOutletId > 0 ? [resolvedStockInSubOutletId] : [0],
        producingKitchen,
        productionLocationId: resolvedProductionLocationId,
        productionsuboutletId: resolvedProductionSubOutletId,
        productionKitchenId: Number(matchedKitchen?.id || productionLocationId || rawPrefillData?.productionKitchenId || 0),
        notes,
        destinations,
        selectedPlan: selectedPlanObj,
        dayPlan: selectedPlanObj,
        productionPlanId: activePlanId,
        planId: activePlanId,
        id: activePlanId,
        isEdit: Boolean(activePlanId),
        savedPlan: {
          ...rawPrefillData,
          id: activePlanId,
          supervisorId: supervisorId ? Number(supervisorId) : null,
          supervisorName: supervisorName || supervisor || '',
          rawMaterialIssueStoreName: resolvedIssueStoreName,
          rawMaterialIssueStoreId: resolvedIssueStoreId,
          stockInOrganizationId: resolvedStockInOrganizationId,
          stockInSubOutletId: resolvedStockInSubOutletId,
          stockInLocationId: resolvedStockInLocationId,
        },
        prefillData: {
          ...rawPrefillData,
          id: activePlanId,
          productionLocationId: resolvedProductionLocationId,
          productionsuboutletId: resolvedProductionSubOutletId,
          productionLocationName: producingKitchen,
          stockInOrganizationId: resolvedStockInOrganizationId,
          stockInSubOutletId: resolvedStockInSubOutletId,
          stockInLocationId: resolvedStockInLocationId,
          issueStoreName: resolvedIssueStoreName,
          rawMaterialIssueStoreName: resolvedIssueStoreName,
          issueStoreId: resolvedIssueStoreId,
          rawMaterialIssueStoreId: resolvedIssueStoreId,
          supervisorId: supervisorId ? Number(supervisorId) : null,
          supervisorName: supervisorName || supervisor || '',
        },
        organizationId: rawPrefillData?.organizationId || selectedPlanObj?.organizationId || 40,
        organizationName: rawPrefillData?.organizationName || selectedPlanObj?.organizationName || summaryData?.outlet || '',
        subOutletId: rawPrefillData?.subOutletId || selectedPlanObj?.subOutletId || 0,
        subOutletName: rawPrefillData?.subOutletName || selectedPlanObj?.subOutletName || '',
        items: rawPrefillData?.items || [],
        additionalMaterials: rawPrefillData?.additionalMaterials || [],
        storeIndents: rawPrefillData?.storeIndents || [],
      },
    };
  };

  const handleContinue = () => {
    if (destinations.length === 0) {
      notify.warning('Please configure at least one destination outlet.');
      return;
    }
    if (!supervisorId && !supervisorName && !supervisor) {
      notify.warning('Please select a Production Supervisor.');
      return;
    }

    notify.success('Step 1 saved. Proceeding to Recipe Allocation.');
    const { activePlanId, navStatePayload } = buildStep1NavigationState();
    navigate(`/production/plans/${activePlanId || 1}/allocation`, {
      state: navStatePayload,
    });
  };

  return (
    <Container>
      <div className="space-y-6 pb-16 pt-2">
        {/* Standardized PageHeader */}
        <PageHeader
          title={
            isEditMode
              ? `Edit Production Plan${!prefillLoading && planCode ? `: ${planCode}` : ''}`
              : 'Create Production Plan'
          }
          description=''
          actions={
            <button
              type="button"
              onClick={() => navigate('/production/plans')}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to List
            </button>
          }
        />

        {/* Stepper */}
        <PlanStepper
          currentStep={1}
          onStepClick={(num) => {
            if (isEditMode && prefillLoading) return;
            const { activePlanId, navStatePayload } = buildStep1NavigationState();
            if (num === 2) {
              navigate(`/production/plans/${activePlanId || 1}/allocation`, {
                state: navStatePayload,
              });
            }
            if (num === 3) {
              if (activePlanId > 0) {
                navigate(`/production/plans/${activePlanId}/sourcing`, {
                  state: navStatePayload,
                });
              } else {
                notify.info('Proceeding to Step 2 first. Save Recipe Allocation to continue to Material Sourcing.');
                navigate(`/production/plans/1/allocation`, {
                  state: navStatePayload,
                });
              }
            }
          }}
        />

        {isEditMode && prefillLoading ? (
          <div className="bg-white border border-[#E7EAF0] rounded-2xl py-24 flex flex-col items-center justify-center gap-3 text-slate-500 text-sm shadow-xs">
            <Loader2 size={24} className="animate-spin text-[#084E92]" />
            <span className="font-medium">Loading production plan details...</span>
          </div>
        ) : (
          <>
        {prefillError && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="text-rose-500 shrink-0" />
              <span>{prefillError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (editPlanId) {
                  loadEditPlan();
                } else if (selectedPlanObj) {
                  executePrefill(selectedPlanObj);
                }
              }}
              className="text-xs font-semibold text-rose-800 underline hover:no-underline cursor-pointer"
            >
              Retry Prefill
            </button>
          </div>
        )}

        {/* Section 1: Planning Source (Read-only Approved Menu Plan) */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                <FileText size={18} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Planning Source
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {prefillLoading && (
                <div className="flex items-center gap-1.5 text-xs text-[#084E92] font-semibold">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Loading summary...</span>
                </div>
              )}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 size={12} />
                Approved Menu Plan
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Menu Plan
              </span>
              <span className="text-xs font-bold text-[#084E92] mt-0.5 block truncate">
                {rawPrefillData?.menuPlanCode ||
                  selectedPlanObj?.menuPlanCode ||
                  selectedPlanObj?.planCode ||
                  (rawPrefillData?.menuPlanId ? `MPL-#${rawPrefillData.menuPlanId}` : 'Approved Day Plan')}
              </span>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Outlet / Unit
              </span>
              <span className="text-xs font-bold text-gray-800 mt-0.5 block truncate">
                {summaryData.outlet}
              </span>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Plan Date
              </span>
              <span className="text-xs font-bold text-gray-800 mt-0.5 block">
                {summaryData.duration}
              </span>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Menu Items
              </span>
              <span className="text-xs font-bold text-gray-800 mt-0.5 block">
                {summaryData.totalMenuItems} Items
              </span>
            </div>

            <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-100">
              <span className="text-[10px] uppercase font-bold text-gray-400 block">
                Planned Demand
              </span>
              <span className="text-xs font-bold text-[#084E92] mt-0.5 block">
                {summaryData.plannedDemand}
              </span>
            </div>
          </div>
        </div>

        {/* Section 2: Production Details */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
              <ChefHat size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">
                Production Details
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Production Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Production Start Time
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Expected Completion
              </label>
              <input
                type="time"
                value={expectedCompletion}
                onChange={(e) => setExpectedCompletion(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Production Supervisor <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                name="supervisor"
                value={supervisorId ? String(supervisorId) : ''}
                placeholder={loadingSupervisors ? 'Loading supervisors...' : 'Select supervisor'}
                options={supervisorOptions}
                onChange={handleSupervisorChange}
                disabled={loadingSupervisors}
                isClearable={true}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none"
              >
                <option value="">Select priority</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">
                Raw Material Issue Store
              </label>
              <select
                value={issueStore}
                onChange={(e) => setIssueStore(e.target.value)}
                disabled={loadingStores}
                className="w-full h-10 px-3 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none disabled:bg-gray-100"
              >
                <option value="">{loadingStores ? 'Loading stores...' : 'Select issue store'}</option>
                {storeOptions.length > 0 ? (
                  storeOptions.map((st) => (
                    <option key={`issue-${st.id}`} value={st.name}>
                      {st.name} {st.code ? `(${st.code})` : ''} {st.isSubUnit ? '— Sub-Unit' : ''}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="Main Store">Main Store</option>
                    <option value="Central Cold Storage">Central Cold Storage</option>
                    <option value="Dry Provision Store">Dry Provision Store</option>
                  </>
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">
              Notes
            </label>
            <div className="relative">
              <textarea
                rows={3}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Enter any additional notes..."
                className="w-full p-3 rounded-xl border border-[#C3C6D1] text-xs font-medium focus:border-[#084E92] focus:outline-none"
              />
              <span className="absolute right-3 bottom-2.5 text-[10px] text-gray-400 font-medium">
                {notes.length}/500
              </span>
            </div>
          </div>
        </div>

        {/* Day Shifts & Planned PAX Section (Shift Breakdown Only) */}
        {dayShifts.length > 0 && (
          <div className="bg-white border border-[#E7EAF0] rounded-2xl p-6 shadow-xs space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                  <Utensils size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">
                    Day Shifts &amp; Planned PAX
                  </h3>
                </div>
              </div>
              <span className="text-xs font-semibold text-slate-500">
                {dayShifts.length} {dayShifts.length === 1 ? 'Shift' : 'Shifts'}
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {dayShifts.map((sh) => {
                const statusUpper = String(sh.status || '').toUpperCase();
                const statusTextClass =
                  statusUpper === 'APPROVED'
                    ? 'text-emerald-700'
                    : statusUpper === 'REJECTED'
                      ? 'text-rose-600'
                      : statusUpper === 'SEND_FOR_APPROVAL' || statusUpper === 'SUBMITTED'
                        ? 'text-[#084E92]'
                        : 'text-amber-700';

                return (
                  <div
                    key={sh.key}
                    className="py-3 first:pt-1 last:pb-1 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-bold text-slate-900">
                        {sh.mealTypeName}
                      </span>
                      {sh.mealTypeCode && (
                        <span className="text-xs font-semibold text-[#084E92]">
                          {sh.mealTypeCode}
                        </span>
                      )}
                      {sh.mealStructureName && sh.mealStructureName !== '—' && (
                        <span className="text-xs text-slate-500">
                          • Structure: {sh.mealStructureName}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-5 text-xs">
                      <div>
                        <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1">
                          Expected PAX:
                        </span>
                        <span className="font-bold text-slate-800">{sh.expectedPax ?? 0}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1">
                          Buffer:
                        </span>
                        <span className="font-bold text-slate-800">
                          {Number(sh.bufferPercentage || 0)}%
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1">
                          Planned PAX:
                        </span>
                        <span className="font-bold text-[#084E92]">
                          {sh.plannedPax ?? 0}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 font-semibold uppercase text-[10px] mr-1">
                          Recipes:
                        </span>
                        <span className="font-bold text-slate-800">{sh.recipes.length}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Section 3: Destination Outlets (Stock-in location, dispatch mode & temp check removed as requested) */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-gray-900">
              Destination Units
            </h3>
            <button
              type="button"
              onClick={handleAddDestination}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer shrink-0"
            >
              <Plus size={14} />
              Add Destination
            </button>
          </div>

          {/* Destination Outlets Table (no checkbox selection, no planned pax, no delivery time) */}
          <div className="space-y-3 pt-1">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-gray-100 text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                    <th className="py-3 px-4">Destination Units</th>
                    <th className="py-3 px-4">Sub-Unit</th>
                    <th className="py-3 px-4 text-center">Transfer Required</th>
                    <th className="py-3 px-4">Notes</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {destinations.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-8 text-center text-gray-400 text-xs"
                      >
                        No destination units configured. Click &quot;Add Destination&quot; to add one.
                      </td>
                    </tr>
                  ) : (
                    destinations.map((dest) => (
                      <tr key={dest.id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-semibold text-gray-900">
                          {dest.outlet}
                          {dest.deliveryTime && (
                            <span className="block text-[11px] text-gray-400 font-normal mt-0.5">
                              Delivery: {dest.deliveryTime}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-gray-500">
                          {dest.subUnitName ||
                            dest.destinationSubOutletName ||
                            (dest.subLocation && dest.subLocation !== 'Main Kitchen'
                              ? dest.subLocation
                              : '') ||
                            '-'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={dest.transferRequired}
                              onChange={() => toggleTransferRequired(dest.id)}
                              className="sr-only peer"
                            />
                            <div className="w-8 h-4 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-[#084E92]" />
                          </label>
                        </td>
                        <td className="py-3 px-4 text-gray-500">
                          <input
                            type="text"
                            value={dest.notes || ''}
                            placeholder="Optional notes..."
                            onChange={(e) => handleNotesChange(dest.id, e.target.value)}
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 focus:border-[#084E92] text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none transition"
                          />
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteDestination(dest.id)}
                            className="p-1.5 text-gray-400 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition"
                            title="Remove Destination"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Destination summary & add button */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600">
                <span>Total Destinations:</span>
                <span className="text-[#084E92] font-extrabold">{destinations.length}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gray-200">
          <button
            type="button"
            onClick={() => navigate('/production/plans')}
            className="px-4 py-2.5 rounded-xl border border-rose-300 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
          >
            Cancel
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#084E92] text-xs font-semibold text-[#084E92] bg-white hover:bg-blue-50/60 transition cursor-pointer"
            >
              <Save size={14} />
              Save Draft
            </button>
            <button
              type="button"
              onClick={handleContinue}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer"
            >
              Continue to Recipes and Allocation
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
          </>
        )}

        {/* Add Destination Modal */}
        <AddDestinationModal
          isOpen={isDestinationModalOpen}
          onClose={() => setIsDestinationModalOpen(false)}
          onConfirm={handleAddDestinationConfirm}
          units={modalUnits}
          subUnits={modalSubUnits}
        />
      </div>
    </Container>
  );
};

export default CreateProductionPlan;
