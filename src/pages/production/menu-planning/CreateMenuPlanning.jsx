import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  TrendingUp,
  Plus,
  ArrowRight,
  ArrowLeft,
  Utensils,
  Trash2,
  FileText,
  Loader2,
  Coffee,
  Eye,
  Pencil,
  Truck,
  Clock,
  Network,
  Copy,
  Check,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { useOrgScope } from '@/hooks/useOrgScope';
import SearchableSelect from '@/utils/SearchableSelect';
import { notify } from '@/utils/toast';
import {
  saveOrUpdateMenuPlan,
  getMenuPlanById,
  getMealStructureById,
  getMenuPlanDayById,
  saveShiftRecipes,
  GetAllStoreByOrg,
} from '@/services/apiServices';
import AddShiftModal from './AddShiftModal';
import AddDestinationModal from './AddDestinationModal';
import MealStructurePreviewModal from './MealStructurePreviewModal';
import MenuPlanConfirmModal from './MenuPlanConfirmModal';
import CopyMenuPlanModal from './CopyMenuPlanModal';

const EMPTY_ARRAY = [];

const extractStoreByTypeList = (res) => {
  const rawContainer = res?.data?.data ?? res?.data ?? [];
  if (Array.isArray(rawContainer)) return rawContainer;
  return (
    rawContainer?.content ||
    rawContainer?.items ||
    rawContainer?.stores ||
    rawContainer?.subOutlets ||
    rawContainer?.subLocations ||
    []
  );
};

const getTodayDateString = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatDisplayTime = (time24) => {
  if (!time24) return '—';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return time24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${mStr || '00'} ${ampm}`;
};

const CreateMenuPlanning = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const passedPlanId = location.state?.planId || location.state?.menuPlanId || null;
  const approvalMode = location.state?.approvalMode || null; // 'APPROVED' | 'REJECTED' | null
  const isApprovalFlow = Boolean(approvalMode || location.state?.fromApproval);

  const currentOrgId = Number(localStorage.getItem('organizationId') || 18);
  const currentUserId = Number(localStorage.getItem('userId') || 1);

  const {
    showUnitDropdown,
    effectiveOutletId,
    units: scopeUnits,
    outlets: scopeOutlets,
    subOutlets: scopeSubOutlets,
    subLocations: scopeSubLocations,
  } = useOrgScope();

  const units = useMemo(() => {
    return scopeOutlets && scopeOutlets.length > 0 ? scopeOutlets : scopeUnits || EMPTY_ARRAY;
  }, [scopeOutlets, scopeUnits]);

  const subUnits = useMemo(() => {
    return (scopeSubOutlets || EMPTY_ARRAY).filter((su) => {
      const itemType = String(
        su?.subOutletType || su?.type || su?.subLocationType || su?.locationType || ''
      )
        .trim()
        .toUpperCase();
      return itemType !== 'KITCHEN' && itemType !== 'STORE';
    });
  }, [scopeSubOutlets]);

  const unitsRef = useRef(units);
  unitsRef.current = units;
  const subUnitsRef = useRef(subUnits);
  subUnitsRef.current = subUnits;

  // Form State
  const [menuPlanId, setMenuPlanId] = useState(passedPlanId ? Number(passedPlanId) : 0);
  const [unitFilter, setUnitFilter] = useState('');
  const [subUnitFilter, setSubUnitFilter] = useState('');
  const [kitchenFilter, setKitchenFilter] = useState('');
  const [fromDate, setFromDate] = useState(getTodayDateString());
  const [toDate, setToDate] = useState('');
  const [planCode, setPlanCode] = useState('');
  const [remarks, setRemarks] = useState('');

  // Hierarchy-based Sub-Units (type: LOCATION) & Kitchens (type: KITCHEN) via GetAllStoreByOrg
  const [locationSubUnits, setLocationSubUnits] = useState([]);
  const [loadingSubUnits, setLoadingSubUnits] = useState(false);
  const [subUnitsReadyOrg, setSubUnitsReadyOrg] = useState('');
  const [kitchenOptions, setKitchenOptions] = useState([]);
  const [loadingKitchens, setLoadingKitchens] = useState(false);
  const pendingEditHierarchyRef = useRef(null);
  const loadedEditHasKitchenRef = useRef(false);
  const loadedSubUnitsOrgRef = useRef('');

  // UI Loaders & calculation toggle
  const [fetchingPlan, setFetchingPlan] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCalculationDetails, setShowCalculationDetails] = useState(false);

  // Shifts / Demand Rows
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null);
  const [mealDemandRows, setMealDemandRows] = useState([]);

  // Destination Outlets State
  const [destinationRows, setDestinationRows] = useState([]);
  const [isDestinationModalOpen, setIsDestinationModalOpen] = useState(false);
  const [openDestNotes, setOpenDestNotes] = useState({});

  // Snapshot of loaded initial state to track modifications in Edit mode
  const initialDemandSnapshot = useRef(null);

  // Structure Preview Modal State
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [loadingStructure, setLoadingStructure] = useState(false);
  const [previewStructureData, setPreviewStructureData] = useState(null);

  // Backend Regeneration Confirmation Modal State
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [confirmData, setConfirmData] = useState(null);
  const [isConfirmSubmitting, setIsConfirmSubmitting] = useState(false);

  // Copy Menu Plan State
  const [isCopyModalOpen, setIsCopyModalOpen] = useState(false);
  const [copiedPlanInfo, setCopiedPlanInfo] = useState(null);
  const [isCopyingRecipes, setIsCopyingRecipes] = useState(false);

  // Fetch existing plan details when planId exists
  useEffect(() => {
    if (!passedPlanId) return;

    let isCancelled = false;

    const loadPlanDetails = async () => {
      setFetchingPlan(true);
      try {
        const res = await getMenuPlanById(passedPlanId);
        if (isCancelled) return;
        const data = res?.data?.data ?? res?.data;

        if (data) {
          const currentId = Number(data.id || passedPlanId);
          const loadedOrgIdStr = String(data.organizationId || '');
          const loadedSubOutletStr = data.subOutletId ? String(data.subOutletId) : '';
          const loadedSubLocRaw =
            data.subLocationId ?? data.productionLocationId ?? data.kitchenId ?? 0;
          const loadedSubLocStr = Number(loadedSubLocRaw) > 0 ? String(loadedSubLocRaw) : '';

          setMenuPlanId(currentId);
          setPlanCode(data.planCode || '');
          setUnitFilter(loadedOrgIdStr);
          setSubUnitFilter(loadedSubOutletStr);
          setKitchenFilter(loadedSubLocStr);

          loadedEditHasKitchenRef.current = Boolean(loadedSubLocStr);
          if (!loadedSubLocStr && loadedSubOutletStr) {
            pendingEditHierarchyRef.current = {
              orgId: loadedOrgIdStr,
              subOutletId: loadedSubOutletStr,
              resolved: false,
            };
          } else {
            pendingEditHierarchyRef.current = null;
          }

          setFromDate(data.fromDate || getTodayDateString());
          setToDate(data.toDate || '');
          setRemarks(data.remarks || '');

          let mappedStructures = [];
          if (Array.isArray(data.mealStructures)) {
            mappedStructures = data.mealStructures.map((ms) => {
              const expected = Number(ms.expectedPax) || 0;
              const planned = Number(ms.plannedPax) || 0;

              let derivedBufferPax = 0;
              if (ms.bufferPax !== undefined && ms.bufferPax !== null) {
                derivedBufferPax = Number(ms.bufferPax) || 0;
              } else if (ms.bufferPercentage !== undefined && ms.bufferPercentage !== null) {
                derivedBufferPax = Math.round((expected * Number(ms.bufferPercentage)) / 100);
              } else if (planned > expected) {
                derivedBufferPax = planned - expected;
              }

              return {
                id: ms.id || 0,
                mealTypeId: Number(ms.mealTypeId),
                mealTypeName: ms.mealTypeName || `Meal Type #${ms.mealTypeId}`,
                mealStructureId: Number(ms.mealStructureId),
                mealStructureName: ms.mealStructureName || `Structure #${ms.mealStructureId}`,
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
            setMealDemandRows(mappedStructures);
          }

          let mappedDestinations = [];
          const rawDestList = Array.isArray(data.destinationOutlets)
            ? data.destinationOutlets
            : Array.isArray(data.destinations)
              ? data.destinations
              : [];

          const planOrgIdNum = Number(data.organizationId || 0);
          const planSubIdNum = Number(data.subOutletId || 0);
          const planSubLocIdNum = Number(
            data.subLocationId ?? data.productionLocationId ?? data.kitchenId ?? 0
          );

          const currentUnits = unitsRef.current || EMPTY_ARRAY;
          const currentSubUnits = subUnitsRef.current || EMPTY_ARRAY;

          if (rawDestList.length > 0) {
            mappedDestinations = rawDestList.map((dest) => {
              const outletId = Number(dest.destinationOutletId ?? dest.organizationId ?? 0);
              const subOutletIdVal = Number(dest.destinationSubOutletId ?? dest.subOutletId ?? 0);
              const subLocIdVal = Number(dest.destinationSubLocationId ?? 0);

              const foundUnit = currentUnits.find((u) => String(u.id) === String(outletId));
              const foundSubUnit = currentSubUnits.find((su) => String(su.id) === String(subOutletIdVal));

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
                  foundUnit?.name ||
                  foundUnit?.companyNameEnglish ||
                  foundUnit?.companyName ||
                  `Unit #${outletId}`,
                destinationSubOutletId: subOutletIdVal,
                destinationSubLocationId: subLocIdVal,
                subUnitName:
                  dest.destinationSubOutletName ||
                  dest.subUnitName ||
                  dest.subOutletName ||
                  foundSubUnit?.subOutletName ||
                  foundSubUnit?.name ||
                  '',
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
          }

          const foundPlanSubUnitCheck = currentSubUnits.find(
            (su) => String(su.id) === String(planSubIdNum)
          );
          const effectiveLoadedSubId =
            planSubIdNum > 0 && (Boolean(loadedSubLocStr) || Boolean(foundPlanSubUnitCheck))
              ? planSubIdNum
              : 0;

          const hasPlanUnitDest =
            planOrgIdNum > 0 &&
            mappedDestinations.some(
              (d) =>
                Number(d.destinationOutletId) === planOrgIdNum &&
                Number(d.destinationSubOutletId || 0) === effectiveLoadedSubId
            );

          const snapshotDestinations = [...mappedDestinations];

          if (planOrgIdNum > 0 && !hasPlanUnitDest) {
            const foundPlanUnit = currentUnits.find((u) => String(u.id) === String(planOrgIdNum));
            const foundPlanSubUnit = effectiveLoadedSubId > 0 ? foundPlanSubUnitCheck : null;
            mappedDestinations = [
              {
                destinationOutletId: planOrgIdNum,
                unitName:
                  data.organizationName ||
                  foundPlanUnit?.name ||
                  foundPlanUnit?.companyNameEnglish ||
                  foundPlanUnit?.companyName ||
                  `Unit #${planOrgIdNum}`,
                destinationSubOutletId: effectiveLoadedSubId,
                destinationSubLocationId: 0,
                subUnitName: foundPlanSubUnit
                  ? foundPlanSubUnit.subOutletName ||
                    foundPlanSubUnit.name ||
                    foundPlanSubUnit.locationName ||
                    ''
                  : '',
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

          initialDemandSnapshot.current = {
            unitFilter: loadedOrgIdStr,
            subUnitFilter: loadedSubOutletStr,
            kitchenFilter: loadedSubLocStr,
            fromDate: data.fromDate || getTodayDateString(),
            toDate: data.toDate || '',
            remarks: data.remarks || '',
            mealDemandRows: JSON.stringify(mappedStructures),
            destinationRows: JSON.stringify(snapshotDestinations),
          };
        }
      } catch (err) {
        if (!isCancelled) {
          console.error('Failed to load menu plan details:', err);
          notify.error(err, 'Failed to load menu plan details.');
        }
      } finally {
        if (!isCancelled) {
          setFetchingPlan(false);
        }
      }
    };

    loadPlanDetails();

    return () => {
      isCancelled = true;
    };
  }, [passedPlanId]);

  const activeUnitForLookup =
    unitFilter || (!showUnitDropdown && effectiveOutletId ? String(effectiveOutletId) : '');

  // Auto-populate unitFilter for outlet-level users in create mode
  useEffect(() => {
    if (!passedPlanId && !showUnitDropdown && effectiveOutletId && !unitFilter) {
      setUnitFilter(String(effectiveOutletId));
    }
  }, [passedPlanId, showUnitDropdown, effectiveOutletId, unitFilter]);

  // Fetch Sub-Units (type: 'LOCATION') via GetAllStoreByOrg when Unit changes
  useEffect(() => {
    if (!activeUnitForLookup || Number(activeUnitForLookup) <= 0) {
      setLocationSubUnits([]);
      return;
    }

    let isCancelled = false;
    const fetchSubUnitsByOrg = async () => {
      setLoadingSubUnits(true);
      try {
        const res = await GetAllStoreByOrg({
          orgId: Number(activeUnitForLookup),
          type: 'LOCATION',
        });
        if (isCancelled) return;
        const rawList = extractStoreByTypeList(res);

        const list = rawList.filter((su) => {
          if (su?.isActive === false) return false;
          const itemType = String(
            su?.subOutletType || su?.type || su?.subLocationType || su?.locationType || ''
          )
            .trim()
            .toUpperCase();
          return itemType !== 'KITCHEN' && itemType !== 'STORE';
        });
        loadedSubUnitsOrgRef.current = String(activeUnitForLookup);
        setLocationSubUnits(list);
        setSubUnitsReadyOrg(String(activeUnitForLookup));
      } catch (err) {
        console.error('Failed to load sub-units via GetAllStoreByOrg:', err);
        if (!isCancelled) {
          loadedSubUnitsOrgRef.current = String(activeUnitForLookup);
          setLocationSubUnits([]);
          setSubUnitsReadyOrg(String(activeUnitForLookup));
        }
      } finally {
        if (!isCancelled) setLoadingSubUnits(false);
      }
    };

    fetchSubUnitsByOrg();
    return () => {
      isCancelled = true;
    };
  }, [activeUnitForLookup]);

  // Fetch Kitchens (type: 'KITCHEN') via GetAllStoreByOrg when Unit or Sub-Unit changes
  useEffect(() => {
    if (!activeUnitForLookup || Number(activeUnitForLookup) <= 0) {
      setKitchenOptions([]);
      return;
    }

    const hasSubOutlet = Boolean(subUnitFilter && Number(subUnitFilter) > 0);
    if (loadingSubUnits || subUnitsReadyOrg !== String(activeUnitForLookup)) {
      return;
    }

    let isCancelled = false;
    const fetchKitchensByOrg = async () => {
      setLoadingKitchens(true);
      try {
        const subUnitIds = locationSubUnits
          .map((su) => Number(su.subOutletId ?? su.id ?? 0))
          .filter((id) => id > 0);

        // Fetch unit-level kitchens + sub-unit kitchens so we can keep unit kitchens cleanly separated
        // from sub-unit kitchens (and show selected sub-unit kitchens + unit kitchens when a sub-unit is chosen).
        const [unitKitchenRes, selectedSubKitchenRes, ...allSubUnitKitchenResponses] =
          await Promise.all([
            GetAllStoreByOrg({ orgId: Number(activeUnitForLookup), type: 'KITCHEN' }),
            hasSubOutlet
              ? GetAllStoreByOrg({
                  orgId: Number(activeUnitForLookup),
                  subOutletId: Number(subUnitFilter),
                  type: 'KITCHEN',
                }).catch(() => null)
              : Promise.resolve(null),
            ...subUnitIds.map((suId) =>
              GetAllStoreByOrg({
                orgId: Number(activeUnitForLookup),
                subOutletId: suId,
                type: 'KITCHEN',
              }).catch(() => null)
            ),
          ]);
        if (isCancelled) return;

        // Collect all sub-unit kitchen identifiers across LOCATION sub-units so they don't leak into unit-level kitchens
        const locationSubUnitIdSet = new Set(subUnitIds.map(String));
        const subUnitKitchenNames = new Set();
        const subUnitKitchenPairs = new Set();

        allSubUnitKitchenResponses.forEach((suRes) => {
          extractStoreByTypeList(suRes).forEach((sk) => {
            const skName = (
              sk.subLocationName ||
              sk.name ||
              sk.storeName ||
              sk.subOutletName ||
              ''
            )
              .trim()
              .toLowerCase();
            const skId = sk.subLocationId ?? sk.id ?? sk.storeId ?? '';
            if (skName) subUnitKitchenNames.add(skName);
            if (skId !== '' && skName) subUnitKitchenPairs.add(`${skId}::${skName}`);
          });
        });

        (scopeSubLocations || []).forEach((sl) => {
          if (
            String(sl.outletId ?? sl.organizationId ?? '') === String(activeUnitForLookup) &&
            sl.subOutletId
          ) {
            const slName = (sl.locationName || sl.name || '').trim().toLowerCase();
            if (slName) subUnitKitchenNames.add(slName);
          }
        });

        const normalized = [];
        const seenValues = new Set();
        const seenUnitKitchenIds = new Set();

        // 1. When a Sub-Unit is selected, show that Sub-Unit's kitchens first
        if (hasSubOutlet) {
          extractStoreByTypeList(selectedSubKitchenRes).forEach((kt) => {
            if (kt?.isActive === false) return;
            const rawId = kt.subLocationId ?? kt.id ?? kt.storeId ?? kt.subOutletId;
            const name = kt.subLocationName || kt.name || kt.storeName || kt.subOutletName;
            if (!rawId || !name) return;

            const value = String(rawId);
            if (seenValues.has(value)) return;
            seenValues.add(value);

            normalized.push({
              value,
              label: kt.code ? `${name} (${kt.code})` : name,
              rawName: name,
              id: Number(rawId),
              subOutletId: Number(kt.subOutletId ?? subUnitFilter) || 0,
              subLocationId: Number(kt.subLocationId ?? kt.id ?? kt.storeId ?? 0) || 0,
              isSubLocation: true,
            });
          });
        }

        // 2. Always include unit-level kitchens (both when Sub-Unit is blank and when a Sub-Unit is selected)
        extractStoreByTypeList(unitKitchenRes).forEach((kt) => {
          if (kt?.isActive === false) return;
          const rawId = kt.subOutletId ?? kt.id ?? kt.storeId ?? kt.subLocationId;
          const name = kt.subOutletName || kt.name || kt.storeName || kt.subLocationName;
          if (!rawId || !name) return;

          const normName = String(name).trim().toLowerCase();
          const isUnderSubUnit =
            Number(kt?.subLocationId) > 0 ||
            Boolean(kt?.subLocationName) ||
            (kt?.subOutletId != null && locationSubUnitIdSet.has(String(kt.subOutletId))) ||
            subUnitKitchenNames.has(normName) ||
            subUnitKitchenPairs.has(`${rawId}::${normName}`);
          if (isUnderSubUnit) return;

          const rawIdStr = String(rawId);
          if (seenUnitKitchenIds.has(rawIdStr)) return;
          seenUnitKitchenIds.add(rawIdStr);

          const value = hasSubOutlet ? `unit_${rawIdStr}` : rawIdStr;
          if (seenValues.has(value)) return;
          seenValues.add(value);

          normalized.push({
            value,
            label: kt.code ? `${name} (${kt.code})` : name,
            rawName: name,
            id: Number(rawId),
            subOutletId: Number(kt.subOutletId ?? kt.id ?? kt.storeId ?? 0) || 0,
            subLocationId: 0,
            isSubLocation: false,
          });
        });

        setKitchenOptions(normalized);

        // Resolve legacy/unit-level kitchen subOutletId on edit load when subLocationId wasn't saved separately
        const pending = pendingEditHierarchyRef.current;
        if (
          pending &&
          !pending.resolved &&
          String(pending.orgId) === String(activeUnitForLookup) &&
          !hasSubOutlet &&
          pending.subOutletId
        ) {
          const matchedUnitKitchen = normalized.find(
            (k) => String(k.value) === String(pending.subOutletId)
          );
          if (matchedUnitKitchen) {
            pending.resolved = true;
            loadedEditHasKitchenRef.current = true;
            setSubUnitFilter('');
            setKitchenFilter(String(matchedUnitKitchen.value));
            // Keep default destination at the Unit level (not the Kitchen subOutlet)
            const unitIdNum = Number(activeUnitForLookup);
            setDestinationRows((prev) => {
              const filtered = prev.filter(
                (d) =>
                  !(
                    Number(d.destinationOutletId) === unitIdNum &&
                    Number(d.destinationSubOutletId || 0) === Number(pending.subOutletId)
                  )
              );
              const hasUnitRow = filtered.some(
                (d) =>
                  Number(d.destinationOutletId) === unitIdNum &&
                  Number(d.destinationSubOutletId || 0) === 0
              );
              if (hasUnitRow) {
                return filtered.map((d) =>
                  Number(d.destinationOutletId) === unitIdNum &&
                  Number(d.destinationSubOutletId || 0) === 0
                    ? { ...d, isDefault: true, subUnitName: '' }
                    : d
                );
              }
              const foundUnit = (unitsRef.current || []).find(
                (u) => String(u.id) === String(unitIdNum)
              );
              return [
                {
                  destinationOutletId: unitIdNum,
                  unitName:
                    foundUnit?.name ||
                    foundUnit?.companyNameEnglish ||
                    foundUnit?.companyName ||
                    `Unit #${unitIdNum}`,
                  destinationSubOutletId: 0,
                  destinationSubLocationId: 0,
                  subUnitName: '',
                  plannedPax: '',
                  deliveryTime: '',
                  isTransferRequired: false,
                  notes: '',
                  isDefault: true,
                },
                ...filtered,
              ];
            });
            if (initialDemandSnapshot.current) {
              initialDemandSnapshot.current = {
                ...initialDemandSnapshot.current,
                subUnitFilter: '',
                kitchenFilter: String(matchedUnitKitchen.value),
              };
            }
          }
        }
      } catch (err) {
        console.error('Failed to load kitchens via GetAllStoreByOrg:', err);
        if (!isCancelled) setKitchenOptions([]);
      } finally {
        if (!isCancelled) setLoadingKitchens(false);
      }
    };

    fetchKitchensByOrg();
    return () => {
      isCancelled = true;
    };
  }, [activeUnitForLookup, subUnitFilter, loadingSubUnits, subUnitsReadyOrg, locationSubUnits, scopeSubLocations]);

  const filteredSubUnitOptions = useMemo(() => {
    return (locationSubUnits || []).map((su) => {
      const id = su.subOutletId ?? su.id;
      return {
        value: String(id),
        label: su.subOutletName || su.name || su.locationName || `Sub-Unit #${id}`,
      };
    });
  }, [locationSubUnits]);

  // If edit plan's subOutletId matches a LOCATION sub-unit, clear unit-level kitchen ambiguity
  useEffect(() => {
    const pending = pendingEditHierarchyRef.current;
    if (
      !pending ||
      pending.resolved ||
      loadingSubUnits ||
      !pending.subOutletId ||
      String(pending.orgId) !== String(activeUnitForLookup) ||
      loadedSubUnitsOrgRef.current !== String(activeUnitForLookup)
    ) {
      return;
    }
    const matchesLocation = locationSubUnits.some(
      (su) => String(su.subOutletId ?? su.id) === String(pending.subOutletId)
    );
    if (matchesLocation) {
      pending.resolved = true;
    } else if (subUnitFilter === String(pending.subOutletId)) {
      // subOutletId wasn't a LOCATION sub-unit; clear subUnitFilter so unit-level kitchens load and match it
      setSubUnitFilter('');
    }
  }, [locationSubUnits, loadingSubUnits, activeUnitForLookup, subUnitFilter]);

  const handleUnitChange = (val) => {
    setUnitFilter(val);
    setSubUnitFilter('');
    setKitchenFilter('');
  };

  const handleSubUnitChange = (val) => {
    setSubUnitFilter(val);
    setKitchenFilter('');
  };

  const selectedKitchenObj = useMemo(() => {
    return kitchenOptions.find((k) => String(k.value) === String(kitchenFilter)) || null;
  }, [kitchenOptions, kitchenFilter]);

  const resolvedPlanHierarchyIds = useMemo(() => {
    const hasLocationSubUnit = Boolean(subUnitFilter && Number(subUnitFilter) > 0);
    if (hasLocationSubUnit) {
      return {
        subOutletId: Number(subUnitFilter),
        subLocationId: selectedKitchenObj
          ? Number(selectedKitchenObj.subLocationId || selectedKitchenObj.id || 0)
          : kitchenFilter
            ? Number(kitchenFilter)
            : 0,
      };
    }
    if (selectedKitchenObj && !selectedKitchenObj.isSubLocation) {
      return {
        subOutletId: Number(selectedKitchenObj.subOutletId || selectedKitchenObj.id || 0),
        subLocationId: 0,
      };
    }
    return {
      subOutletId: 0,
      subLocationId: kitchenFilter ? Number(kitchenFilter) : 0,
    };
  }, [subUnitFilter, kitchenFilter, selectedKitchenObj]);

  const totalExpected = useMemo(() => {
    return mealDemandRows.reduce((acc, r) => acc + (Number(r.expectedPax) || 0), 0);
  }, [mealDemandRows]);

  const totalPlanned = useMemo(() => {
    return mealDemandRows.reduce((acc, r) => acc + (Number(r.plannedPax) || 0), 0);
  }, [mealDemandRows]);

  const totalDestinationPlannedPax = useMemo(() => {
    return destinationRows.reduce((acc, d) => acc + (Number(d.plannedPax) || 0), 0);
  }, [destinationRows]);

  const handleOpenStructurePreview = async (mealStructureId, fallbackName, fallbackShift) => {
    if (!mealStructureId) {
      notify.warning('Structure ID not found.');
      return;
    }

    setIsPreviewModalOpen(true);
    setLoadingStructure(true);
    setPreviewStructureData({
      name: fallbackName,
      mealTypeName: fallbackShift,
      details: [],
    });

    try {
      const res = await getMealStructureById(mealStructureId);
      const data = res?.data?.data ?? res?.data;
      if (data) {
        setPreviewStructureData(data);
      }
    } catch (err) {
      console.error('Failed to fetch meal structure details:', err);
      notify.error(err, 'Failed to load structure preview.');
    } finally {
      setLoadingStructure(false);
    }
  };

  const handleOpenAddShift = () => {
    if (showUnitDropdown && !unitFilter) {
      notify.warning('Please select a Unit first before adding a shift.');
      return;
    }
    setEditingIndex(null);
    setIsModalOpen(true);
  };

  const handleOpenEditShift = (index) => {
    setEditingIndex(index);
    setIsModalOpen(true);
  };

  const handleModalConfirm = (shiftData) => {
    const isDuplicate = mealDemandRows.some(
      (r, idx) =>
        idx !== editingIndex &&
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
        : shiftData.bufferPercentage !== undefined && shiftData.bufferPercentage !== ''
          ? Math.round((expected * (Number(shiftData.bufferPercentage) || 0)) / 100)
          : 0;

    const normalizedShiftData = {
      ...shiftData,
      expectedPax: shiftData.expectedPax !== undefined ? String(shiftData.expectedPax) : '',
      bufferPax: String(bufferPax),
      plannedPax: expected > 0 ? String(expected + bufferPax) : '',
    };

    if (editingIndex !== null) {
      setMealDemandRows((prev) => {
        const updated = [...prev];
        const existing = updated[editingIndex];
        updated[editingIndex] = {
          ...existing,
          ...normalizedShiftData,
          id: existing.id || normalizedShiftData.id || 0,
        };
        return updated;
      });
      notify.success('Shift updated successfully.');
    } else {
      setMealDemandRows((prev) => [...prev, normalizedShiftData]);
    }

    setIsModalOpen(false);
    setEditingIndex(null);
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

  const handleRemoveRow = (index) => {
    setMealDemandRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Destination Handlers
  const handleAddDestinationConfirm = (destData) => {
    const isDuplicate = destinationRows.some(
      (d) =>
        Number(d.destinationOutletId) === Number(destData.destinationOutletId) &&
        Number(d.destinationSubOutletId || 0) === Number(destData.destinationSubOutletId || 0)
    );

    if (isDuplicate) {
      notify.warning('This destination unit and sub-unit combination is already added.');
      return;
    }

    setDestinationRows((prev) => [...prev, destData]);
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

  const activePlanUnitId =
    unitFilter || (!showUnitDropdown && effectiveOutletId ? String(effectiveOutletId) : '');
  const activePlanSubUnitId = subUnitFilter || '';

  const isDefaultDestination = (dest) => {
    if (!dest) return false;
    if (dest.isDefault) return true;
    if (!activePlanUnitId) return false;
    return (
      Number(dest.destinationOutletId) === Number(activePlanUnitId) &&
      Number(dest.destinationSubOutletId || 0) === Number(activePlanSubUnitId || 0)
    );
  };

  // Keep the selected plan unit (and optional LOCATION sub-unit) added by default in Destination;
  // Kitchen is never added as a Destination.
  useEffect(() => {
    if (passedPlanId || fetchingPlan || !activePlanUnitId) return;

    const targetOutletId = Number(activePlanUnitId);
    const targetSubOutletId = activePlanSubUnitId ? Number(activePlanSubUnitId) : 0;
    if (!targetOutletId) return;

    const foundUnit = units.find((u) => String(u.id) === String(targetOutletId));
    const resolvedUnitName =
      foundUnit?.name ||
      foundUnit?.companyNameEnglish ||
      foundUnit?.companyName ||
      `Unit #${targetOutletId}`;

    const foundSubUnit = subUnitFilter
      ? locationSubUnits.find((su) => String(su.subOutletId ?? su.id) === String(subUnitFilter)) ||
        subUnits.find((su) => String(su.id) === String(subUnitFilter))
      : null;
    const resolvedSubUnitName = foundSubUnit
      ? foundSubUnit.subOutletName ||
        foundSubUnit.name ||
        foundSubUnit.locationName ||
        `Sub-Unit #${foundSubUnit.id}`
      : '';

    setDestinationRows((prev) => {
      const existingDefault = prev.find((d) => d.isDefault);
      const nonDefaultRows = prev.filter((d) => !d.isDefault);

      const matchingManualIdx = nonDefaultRows.findIndex(
        (d) =>
          Number(d.destinationOutletId) === targetOutletId &&
          Number(d.destinationSubOutletId || 0) === targetSubOutletId
      );

      let defaultRow;
      let remainingRows = nonDefaultRows;

      if (matchingManualIdx >= 0) {
        const matched = nonDefaultRows[matchingManualIdx];
        defaultRow = {
          ...matched,
          unitName: resolvedUnitName,
          subUnitName: resolvedSubUnitName,
          destinationSubLocationId: 0,
          isDefault: true,
        };
        remainingRows = nonDefaultRows.filter((_, i) => i !== matchingManualIdx);
      } else {
        const sameOutletAsPrev =
          existingDefault && Number(existingDefault.destinationOutletId) === targetOutletId;
        defaultRow = {
          destinationOutletId: targetOutletId,
          unitName: resolvedUnitName,
          destinationSubOutletId: targetSubOutletId,
          destinationSubLocationId: 0,
          subUnitName: resolvedSubUnitName,
          plannedPax: sameOutletAsPrev ? existingDefault.plannedPax : '',
          deliveryTime: sameOutletAsPrev ? existingDefault.deliveryTime : '',
          isTransferRequired: sameOutletAsPrev ? existingDefault.isTransferRequired : false,
          notes: sameOutletAsPrev ? existingDefault.notes : '',
          isDefault: true,
        };
      }

      if (
        prev.length > 0 &&
        prev[0]?.isDefault &&
        prev[0].destinationOutletId === defaultRow.destinationOutletId &&
        Number(prev[0].destinationSubOutletId || 0) ===
          Number(defaultRow.destinationSubOutletId || 0) &&
        prev[0].unitName === defaultRow.unitName &&
        prev[0].subUnitName === defaultRow.subUnitName &&
        remainingRows.length === nonDefaultRows.length
      ) {
        return prev;
      }

      return [defaultRow, ...remainingRows];
    });
  }, [
    passedPlanId,
    fetchingPlan,
    activePlanUnitId,
    activePlanSubUnitId,
    subUnitFilter,
    units,
    subUnits,
    locationSubUnits,
  ]);

  const handleRemoveDestination = (index) => {
    const target = destinationRows[index];
    if (target && isDefaultDestination(target)) {
      notify.warning('Default destination for the selected unit cannot be deleted.');
      return;
    }
    setDestinationRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const hasDemandChanged = useMemo(() => {
    if (!menuPlanId || !initialDemandSnapshot.current) return true;

    const snapshot = initialDemandSnapshot.current;
    if (snapshot.unitFilter !== unitFilter) return true;
    if (snapshot.subUnitFilter !== subUnitFilter) return true;
    if ((snapshot.kitchenFilter ?? '') !== kitchenFilter) return true;
    if (snapshot.fromDate !== fromDate) return true;
    if (snapshot.toDate !== toDate) return true;
    if (snapshot.remarks !== (remarks || '')) return true;
    if (snapshot.destinationRows !== JSON.stringify(destinationRows)) return true;

    const currentRowsJson = JSON.stringify(mealDemandRows);
    return snapshot.mealDemandRows !== currentRowsJson;
  }, [
    menuPlanId,
    unitFilter,
    subUnitFilter,
    kitchenFilter,
    fromDate,
    toDate,
    remarks,
    mealDemandRows,
    destinationRows,
  ]);

  const navigateToCosting = (targetId, savedPlan = null) => {
    const effectiveUnitId =
      unitFilter || (effectiveOutletId ? String(effectiveOutletId) : String(currentOrgId));

    const selectedDestinationUnits = destinationRows.map((d) => ({
      ...(Number(d.id) > 0 && { id: Number(d.id) }),
      destinationOutletId: Number(d.destinationOutletId),
      organizationId: Number(d.destinationOutletId),
      unitId: Number(d.destinationOutletId),
      unitName: d.unitName,
      destinationSubOutletId: d.destinationSubOutletId ? Number(d.destinationSubOutletId) : null,
      destinationSubLocationId: Number(d.destinationSubLocationId) || 0,
      subOutletId: d.destinationSubOutletId ? Number(d.destinationSubOutletId) : null,
      subUnitId: d.destinationSubOutletId ? Number(d.destinationSubOutletId) : null,
      subUnitName: d.subUnitName || '',
      plannedPax: d.plannedPax !== '' ? Number(d.plannedPax) : 0,
      deliveryTime: d.deliveryTime || '',
      isTransferRequired: Boolean(d.isTransferRequired),
      notes: d.notes || '',
    }));

    navigate('/production/menu-planning/costing', {
      state: {
        menuPlanId: targetId,
        planId: targetId,
        planCode: savedPlan?.planCode || planCode,
        unitId: effectiveUnitId,
        outletId: effectiveUnitId,
        subUnitId: subUnitFilter || '',
        subOutletId: subUnitFilter || '',
        subLocationId: resolvedPlanHierarchyIds.subLocationId
          ? String(resolvedPlanHierarchyIds.subLocationId)
          : '',
        kitchenId: kitchenFilter || '',
        kitchenName: selectedKitchenObj?.rawName || selectedKitchenObj?.label || '',
        fromDate,
        toDate,
        mealDemandRows,
        destinationRows: selectedDestinationUnits,
        selectedDestinations: selectedDestinationUnits,
        destinationUnitIds: [...new Set(selectedDestinationUnits.map((d) => d.destinationOutletId))],
        isLockedScope: true,
        approvalMode,
        fromApproval: isApprovalFlow,
      },
    });
  };

  const buildPayload = (confirmRegenerate = false) => {
    const effectiveUnitId =
      unitFilter || (effectiveOutletId ? String(effectiveOutletId) : String(currentOrgId));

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
      subLocationId: resolvedPlanHierarchyIds.subLocationId,
      subOutletId: resolvedPlanHierarchyIds.subOutletId,
      toDate,
      userId: currentUserId,
    };
  };

  const handleApplyCopiedPlan = (data) => {
    if (!data) return;

    // 1. Map meal structures
    if (Array.isArray(data.mealStructures) && data.mealStructures.length > 0) {
      const mappedStructures = data.mealStructures.map((ms) => {
        const expected = Number(ms.expectedPax) || 0;
        const planned = Number(ms.plannedPax) || 0;
        let derivedBufferPax = 0;
        if (ms.bufferPax !== undefined && ms.bufferPax !== null) {
          derivedBufferPax = Number(ms.bufferPax) || 0;
        } else if (ms.bufferPercentage !== undefined && ms.bufferPercentage !== null) {
          derivedBufferPax = Math.round((expected * Number(ms.bufferPercentage)) / 100);
        } else if (planned > expected) {
          derivedBufferPax = planned - expected;
        }

        return {
          id: 0,
          mealTypeId: Number(ms.mealTypeId),
          mealTypeName: ms.mealTypeName || `Meal Type #${ms.mealTypeId}`,
          mealStructureId: Number(ms.mealStructureId),
          mealStructureName: ms.mealStructureName || `Structure #${ms.mealStructureId}`,
          expectedPax: String(expected || ''),
          bufferPax: String(derivedBufferPax),
          plannedPax: String(planned || expected + derivedBufferPax),
        };
      });
      setMealDemandRows(mappedStructures);
    }

    // 2. Remarks (optional default)
    if (!remarks) {
      setRemarks(`Copied from Plan #${data.planCode || data.id}`);
    }

    // 3. Save copied plan info for later recipe population
    const numDays =
      Array.isArray(data.days) && data.days.length > 0
        ? data.days.length
        : Number(data.totalDays) ||
          (data.fromDate && data.toDate
            ? Math.ceil((new Date(data.toDate) - new Date(data.fromDate)) / 86400000) + 1
            : 4);

    setCopiedPlanInfo({
      id: Number(data.id),
      planCode: data.planCode || `MPL-${data.id}`,
      totalDays: numDays,
      days: Array.isArray(data.days) ? data.days : [],
    });

    notify.success(
      `Plan #${data.planCode || data.id} copied! Please select your Unit and Date Range manually.`
    );
  };

  const copyRecipesFromSourcePlan = async (sourcePlanId, newPlanId, cachedSourceDays = []) => {
    // 1. Fetch new plan details to get its newly generated days
    const newPlanRes = await getMenuPlanById(newPlanId);
    const newPlan = newPlanRes?.data?.data ?? newPlanRes?.data;
    const newDays = Array.isArray(newPlan?.days) ? newPlan.days : [];
    if (newDays.length === 0) return 0;

    // 2. Fetch source plan details if days not cached
    let sourceDays = cachedSourceDays;
    if (!Array.isArray(sourceDays) || sourceDays.length === 0) {
      const sourceRes = await getMenuPlanById(sourcePlanId);
      const sourcePlan = sourceRes?.data?.data ?? sourceRes?.data;
      sourceDays = Array.isArray(sourcePlan?.days) ? sourcePlan.days : [];
    }
    if (sourceDays.length === 0) return 0;

    // Determine how many days to copy (e.g. if new is 10 days, copied is 4 days -> first 4 days)
    const numDaysToCopy = Math.min(sourceDays.length, newDays.length);

    for (let i = 0; i < numDaysToCopy; i++) {
      const sourceDayRef = sourceDays[i];
      const newDayRef = newDays[i];

      try {
        const [sourceDayRes, newDayRes] = await Promise.all([
          getMenuPlanDayById(sourceDayRef.id),
          getMenuPlanDayById(newDayRef.id),
        ]);
        const sourceDay = sourceDayRes?.data?.data ?? sourceDayRes?.data;
        const newDay = newDayRes?.data?.data ?? newDayRes?.data;

        if (!sourceDay || !newDay) continue;

        const sourceShifts = Array.isArray(sourceDay.shifts) ? sourceDay.shifts : [];
        const newShifts = Array.isArray(newDay.shifts) ? newDay.shifts : [];
        const sourceDayItems = Array.isArray(sourceDay.items) ? sourceDay.items : [];

        for (const newShift of newShifts) {
          const matchingSourceShift = sourceShifts.find(
            (ss) => Number(ss.mealTypeId) === Number(newShift.mealTypeId)
          );
          if (!matchingSourceShift) continue;

          const newSlots = Array.isArray(newShift.slots) ? newShift.slots : [];
          const sourceSlots = Array.isArray(matchingSourceShift.slots)
            ? matchingSourceShift.slots
            : [];
          const shiftDayItems = sourceDayItems.filter(
            (it) => Number(it.mealTypeId) === Number(newShift.mealTypeId)
          );

          const slotGroups = [];

          for (const newSlot of newSlots) {
            const detailId = newSlot.mealStructureDetailId || newSlot.daySlotId;
            const slotDetailNum = Number(detailId);

            const matchingSourceSlot = sourceSlots.find(
              (ss) =>
                Number(ss.mealStructureDetailId) === slotDetailNum ||
                (ss.kitchenMenuCategoryId &&
                  Number(ss.kitchenMenuCategoryId) === Number(newSlot.kitchenMenuCategoryId))
            );

            const matchingFromDayItems = shiftDayItems.filter(
              (it) => Number(it.mealStructureDetailId) === slotDetailNum
            );
            const matchingFromSlotRecipes = Array.isArray(matchingSourceSlot?.recipes)
              ? matchingSourceSlot.recipes
              : [];

            const rawRecipes =
              matchingFromDayItems.length > 0 ? matchingFromDayItems : matchingFromSlotRecipes;

            if (rawRecipes.length === 0) continue;

            const seen = new Set();
            const uniqueRecipes = rawRecipes.filter((r) => {
              const kId = Number(r.kitchenMenuItemId || r.id);
              if (seen.has(kId)) return false;
              seen.add(kId);
              return true;
            });

            const mappedSlotRecipes = uniqueRecipes.map((r, rIdx) => {
              const headerPortionSize = Number(r.portionQuantity || r.portionSize) || 150;
              const pax = Number(r.actualPax || r.plannedPax) || Number(newShift.plannedPax) || 0;
              const rateSource = r.rateSource || 'LAST_PURCHASE';

              const rawMaterials = Array.isArray(r.rawMaterials) ? r.rawMaterials : [];
              const captainRecipes = Array.isArray(r.captainRecipes) ? r.captainRecipes : [];

              return {
                costPerPortion: Number(r.costPerPortion) || 0,
                destinations: [],
                kitchenMenuItemId: Number(r.kitchenMenuItemId || r.id),
                plannedPax: pax,
                plannedQty: Number(r.totalPlannedQty || r.plannedQty) || 0,
                portionSize: headerPortionSize,
                portionUnitId: Number(r.portionUnitId || r.unitId) || 0,
                rateSource,
                rawMaterials: rawMaterials.map((rm) => ({
                  ...rm,
                  id: undefined,
                })),
                captainRecipes: captainRecipes.map((cr) => ({
                  ...cr,
                  id: undefined,
                })),
                remarks: r.remarks || '',
                sequenceOrder: rIdx + 1,
                unitId: Number(r.unitId) || 0,
              };
            });

            if (mappedSlotRecipes.length > 0) {
              slotGroups.push({
                daySlotId: Number(newSlot.daySlotId) || 0,
                mealStructureDetailId: slotDetailNum,
                recipes: mappedSlotRecipes,
              });
            }
          }

          if (slotGroups.length > 0) {
            await saveShiftRecipes({
              mealTypeId: Number(newShift.mealTypeId),
              menuPlanDayId: Number(newDay.id),
              remarks: `Copied from Plan #${copiedPlanInfo?.planCode || sourcePlanId}`,
              slots: slotGroups,
              userId: currentUserId,
            });
          }
        }
      } catch (dayCopyErr) {
        console.warn(`Failed to copy recipes for day index ${i}:`, dayCopyErr);
      }
    }

    return numDaysToCopy;
  };

  const handleSaveMenuPlan = async (confirmRegenerate = false) => {
    // In Approval Flow, bypass save and proceed straight to Costing & Approval screen
    if (isApprovalFlow && menuPlanId > 0) {
      navigateToCosting(menuPlanId);
      return menuPlanId;
    }

    const effectiveUnitId =
      unitFilter || (effectiveOutletId ? String(effectiveOutletId) : String(currentOrgId));

    if (showUnitDropdown && !effectiveUnitId) {
      notify.warning('Please select a Unit before proceeding.');
      return false;
    }
    if (loadingKitchens) {
      notify.warning('Loading kitchens, please wait...');
      return false;
    }
    if (subUnitFilter && !kitchenFilter) {
      notify.warning('Please select a Kitchen (Sub-Location) for the selected Sub-Unit.');
      return false;
    }
    if (!subUnitFilter && !kitchenFilter) {
      if (kitchenOptions.length > 0) {
        notify.warning('Please select a Kitchen before proceeding.');
        return false;
      }
      if (filteredSubUnitOptions.length > 0) {
        notify.warning('Menu plans can only be created for kitchens. Please select a Sub-Unit and Kitchen.');
        return false;
      }
      notify.warning('Menu plans can only be created for kitchens. No Kitchen found for this Unit.');
      return false;
    }
    if (!fromDate) {
      notify.warning('Please select a From Date.');
      return false;
    }
    if (!toDate) {
      notify.warning('Please select a To Date.');
      return false;
    }
    if (new Date(fromDate) > new Date(toDate)) {
      notify.warning('To Date cannot be earlier than From Date.');
      return false;
    }
    if (mealDemandRows.length === 0) {
      notify.warning('Please add at least one Shift before proceeding.');
      return false;
    }

    const hasEmptyDemand = mealDemandRows.some(
      (r) => r.expectedPax === '' || r.expectedPax === undefined || Number(r.expectedPax) <= 0
    );
    if (hasEmptyDemand) {
      notify.warning('Please fill in Expected Demand (PAX) for all configured shifts.');
      return false;
    }

    if (!confirmRegenerate && menuPlanId > 0 && !hasDemandChanged) {
      navigateToCosting(menuPlanId);
      return menuPlanId;
    }

    const payload = buildPayload(confirmRegenerate);

    if (confirmRegenerate) {
      setIsConfirmSubmitting(true);
    } else {
      setIsSubmitting(true);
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

      const savedPlan = resData?.data ?? resData;
      const targetId = savedPlan?.id || menuPlanId;

      setMenuPlanId(targetId);

      // If a plan was copied, populate recipes for the first N days
      if (copiedPlanInfo && copiedPlanInfo.id && targetId) {
        setIsCopyingRecipes(true);
        try {
          const copiedDaysCount = await copyRecipesFromSourcePlan(
            copiedPlanInfo.id,
            targetId,
            copiedPlanInfo.days
          );
          if (copiedDaysCount > 0) {
            notify.success(
              `Menu Plan created! First ${copiedDaysCount} days were populated with recipes from Plan #${copiedPlanInfo.planCode}.`
            );
          }
        } catch (copyErr) {
          console.warn('Recipe copy process encountered an issue:', copyErr);
        } finally {
          setIsCopyingRecipes(false);
        }
      }

      initialDemandSnapshot.current = {
        unitFilter,
        subUnitFilter,
        kitchenFilter,
        fromDate,
        toDate,
        remarks: remarks || '',
        mealDemandRows: JSON.stringify(mealDemandRows),
        destinationRows: JSON.stringify(destinationRows),
      };

      setIsConfirmModalOpen(false);
      navigateToCosting(targetId, savedPlan);
      return targetId;
    } catch (err) {
      console.error('Failed to save menu plan:', err);

      const errData = err?.response?.data;

      if (
        errData?.msg === 'CONFIRMATION_REQUIRED' ||
        errData?.requiresConfirmation === true
      ) {
        setConfirmData(errData);
        setIsConfirmModalOpen(true);
        return false;
      }

      notify.error(
        errData?.errorMessage || errData?.message || err?.message || 'Failed to save menu plan'
      );
      return false;
    } finally {
      setIsSubmitting(false);
      setIsConfirmSubmitting(false);
    }
  };

  const handleConfirmRegenerate = async () => {
    await handleSaveMenuPlan(true);
  };

  const isEditMode = Boolean(menuPlanId && menuPlanId > 0);

  return (
    <Container>
      <div className="pt-2 pb-6 mx-auto space-y-4">
        {/* Page Header */}
        <PageHeader
          title={
            <div className="flex items-center gap-2.5 flex-wrap">
              <span>
                {approvalMode === 'APPROVED'
                  ? `Approve Menu Plan (${planCode || `#${menuPlanId}`})`
                  : approvalMode === 'REJECTED'
                    ? `Reject Menu Plan (${planCode || `#${menuPlanId}`})`
                    : isEditMode
                      ? `Continue Menu Planning (${planCode || `#${menuPlanId}`})`
                      : 'Create Menu Planning'}
              </span>
            </div>
          }
          description=''
          actions={
            <div className="flex items-center gap-3">
              {!isApprovalFlow && !isEditMode && (
                <button
                  type="button"
                  onClick={() => setIsCopyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-[#084E92] hover:bg-blue-100 text-xs font-semibold transition cursor-pointer shadow-2xs"
                  title="Copy from an existing approved menu plan"
                >
                  <Copy size={13} />
                  Copy Menu Plan
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  navigate(
                    isApprovalFlow ? '/production/approve-menu-plan' : '/production/menu-planning'
                  )
                }
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                {isApprovalFlow ? 'Back to Approvals' : 'Back to List'}
              </button>
            </div>
          }
        />

        {/* Copied Plan Banner */}
        {copiedPlanInfo && !fetchingPlan && (
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#084E92] flex items-center justify-center shrink-0">
                <Copy size={15} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">
                    Copied from Menu Plan #{copiedPlanInfo.planCode} ({copiedPlanInfo.totalDays} Days)
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white text-[#084E92] border border-blue-200">
                    Active Copy
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Shifts & Demand structures have been loaded. Please select your <strong>Unit</strong> and <strong>Date Range</strong> manually. The first {copiedPlanInfo.totalDays} days will automatically be filled with recipes upon creation.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCopiedPlanInfo(null)}
              className="px-2.5 py-1 text-xs text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded-lg font-semibold transition cursor-pointer shrink-0 ml-3"
            >
              Clear Copy
            </button>
          </div>
        )}

        {fetchingPlan ? (
          <div className="flex items-center justify-center gap-2 py-20 text-gray-500 text-sm bg-white border border-[#E2E8F0] rounded-2xl shadow-xs">
            <Loader2 size={20} className="animate-spin text-[#084E92]" />
            Loading menu plan details…
          </div>
        ) : (
          <>
            {/* Plan Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                  Unit <span className="text-rose-500">*</span>
                </label>
                <SearchableSelect
                  name="unit"
                  value={unitFilter}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  options={units.map((unit) => ({
                    value: String(unit.id),
                    label:
                      unit.name ||
                      unit.companyNameEnglish ||
                      unit.companyName ||
                      `Unit #${unit.id}`,
                  }))}
                  placeholder="Select Unit"
                  disabled={isEditMode || isApprovalFlow}
                  isClearable={false}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                  Sub-Unit
                </label>
                <SearchableSelect
                  name="subUnit"
                  value={subUnitFilter}
                  onChange={(e) => handleSubUnitChange(e.target.value)}
                  options={filteredSubUnitOptions}
                  placeholder={
                    !activeUnitForLookup
                      ? 'Select Unit First'
                      : loadingSubUnits
                        ? 'Loading Sub-Units...'
                        : filteredSubUnitOptions.length === 0
                          ? 'No Sub-Units Found'
                          : 'Select Sub-Unit'
                  }
                  disabled={
                    isEditMode ||
                    isApprovalFlow ||
                    !activeUnitForLookup ||
                    loadingSubUnits
                  }
                  loading={loadingSubUnits}
                  isClearable={true}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                  Kitchen <span className="text-rose-500">*</span>
                </label>
                <SearchableSelect
                  name="kitchen"
                  value={kitchenFilter}
                  onChange={(e) => setKitchenFilter(e.target.value)}
                  options={kitchenOptions}
                  placeholder={
                    !activeUnitForLookup
                      ? 'Select Unit First'
                      : loadingKitchens
                        ? 'Loading Kitchens...'
                        : kitchenOptions.length === 0
                          ? 'No Kitchens Found'
                          : 'Select Kitchen'
                  }
                  disabled={
                    isApprovalFlow ||
                    (isEditMode && loadedEditHasKitchenRef.current) ||
                    !activeUnitForLookup ||
                    loadingKitchens
                  }
                  loading={loadingKitchens}
                  isClearable={false}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                  From Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={fromDate}
                  disabled={isApprovalFlow}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full h-10 px-3 text-xs rounded-xl border border-[#C3C6D1] bg-white disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none focus:border-[#084E92]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                  To Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={toDate}
                  disabled={isApprovalFlow}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full h-10 px-3 text-xs rounded-xl border border-[#C3C6D1] bg-white disabled:bg-slate-50 disabled:text-slate-600 focus:outline-none focus:border-[#084E92]"
                />
              </div>
            </div>

            {/* Meal Demand & Summary Split Section */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Left: Shifts Breakdown */}
              <div className="lg:col-span-8 bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs flex flex-col">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center">
                      <Coffee size={16} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Meal Demand (Daily Basis)
                      </h3>
                    </div>
                  </div>

                  {!isApprovalFlow && (
                    <button
                      type="button"
                      onClick={handleOpenAddShift}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063d73] text-white text-xs font-bold transition shadow-xs cursor-pointer self-start sm:self-auto"
                    >
                      <Plus size={14} />
                      Add Shift
                    </button>
                  )}
                </div>

                <div className="flex-1 flex flex-col">
                  {mealDemandRows.length === 0 ? (
                    <div className="p-8 text-center flex-1 flex flex-col items-center justify-center rounded-xl bg-slate-50/50">
                      <div className="w-12 h-12 rounded-full bg-blue-50 text-[#084E92] flex items-center justify-center mb-2.5">
                        <Utensils size={20} />
                      </div>
                      <h4 className="text-xs font-bold text-slate-800">
                        No Shifts Configured
                      </h4>
                      <p className="text-[11px] text-slate-400 max-w-sm mt-0.5">
                        Click &quot;Add Shift&quot; above to assign meal shifts and set
                        expected PAX with buffer allowances.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-y-auto max-h-[275px] custom-scrollbar">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#f1f5f9]">
                          <tr className="text-slate-400 font-bold uppercase text-[10px] whitespace-nowrap">
                            <th className="py-3 px-4 text-left">MEAL / SHIFT</th>
                            <th className="py-3 px-4 text-left w-36">EXPECTED DEMAND</th>
                            <th className="py-3 px-4 text-left w-28">BUFFER PAX</th>
                            <th className="py-3 px-4 text-left w-32">PLANNED DEMAND</th>
                            {!isApprovalFlow && (
                              <th className="py-3 px-3 text-right w-20">ACTIONS</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {mealDemandRows.map((row, idx) => (
                            <tr
                              key={`${row.mealTypeId}-${row.mealStructureId}-${idx}`}
                              className="hover:bg-slate-50/50"
                            >
                              <td className="py-3.5 px-4">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenStructurePreview(
                                      row.mealStructureId,
                                      row.mealStructureName,
                                      row.mealTypeName
                                    )
                                  }
                                  className="group flex flex-col items-start text-left cursor-pointer transition-colors bg-transparent border-0 p-0 focus:outline-none"
                                  title="Click to view structure preview"
                                >
                                  <span className="font-bold text-slate-900 text-xs uppercase tracking-tight group-hover:text-[#084E92] transition-colors">
                                    {row.mealTypeName}
                                  </span>
                                  <div className="flex items-center gap-1.5 mt-0.5 text-slate-500 group-hover:text-[#084E92] transition-colors">
                                    <span className="text-[11px] font-normal leading-tight">
                                      {row.mealStructureName}
                                    </span>
                                    <Eye
                                      size={13}
                                      className="text-slate-400 group-hover:text-[#084E92] transition-colors shrink-0"
                                    />
                                  </div>
                                </button>
                              </td>

                              <td className="py-3.5 px-4">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  disabled={isApprovalFlow}
                                  value={row.expectedPax}
                                  onChange={(e) =>
                                    handleRowDemandChange(idx, 'expectedPax', e.target.value)
                                  }
                                  className="w-full h-8 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#084E92]"
                                  placeholder="e.g. 150"
                                />
                              </td>

                              <td className="py-3.5 px-4">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  disabled={isApprovalFlow}
                                  value={row.bufferPax}
                                  onChange={(e) =>
                                    handleRowDemandChange(idx, 'bufferPax', e.target.value)
                                  }
                                  className="w-full h-8 px-2.5 text-xs text-center rounded-lg border border-slate-200 bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#084E92]"
                                  placeholder="0"
                                />
                              </td>

                              <td className="py-3.5 px-4 font-extrabold text-slate-900 text-sm">
                                {row.plannedPax !== '' ? row.plannedPax : '0'}
                              </td>

                              {!isApprovalFlow && (
                                <td className="py-3.5 px-3 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditShift(idx)}
                                      className="p-1 text-slate-400 hover:text-[#084E92] hover:bg-blue-50 rounded transition cursor-pointer"
                                      title="Edit shift & structure"
                                    >
                                      <Pencil size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveRow(idx)}
                                      className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded transition cursor-pointer"
                                      title="Delete shift"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Demand Summary */}
              <div className="lg:col-span-4 bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TrendingUp size={16} className="text-[#084E92]" />
                      <h3 className="text-sm font-bold text-slate-900">Demand Summary</h3>
                    </div>
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">
                      Auto-calculated
                    </span>
                  </div>

                  <div className="bg-slate-50/70 rounded-xl p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">
                          Total Expected Demand
                        </span>
                        <span className="text-[10px] text-slate-400">(per day)</span>
                      </div>
                    </div>

                    <div className="text-3xl font-black text-slate-900 mt-2">
                      {totalExpected}
                    </div>

                    {showCalculationDetails && (
                      <div className="text-[11px] text-slate-500 font-medium mt-1 truncate">
                        {mealDemandRows.length > 0
                          ? `${mealDemandRows.map((r) => r.expectedPax || 0).join(' + ')} = ${totalExpected}`
                          : '0'}
                      </div>
                    )}
                  </div>

                  <div className="bg-emerald-50/60 rounded-xl p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold text-slate-800 block">
                          Total Planned Demand
                        </span>
                        <span className="text-[10px] text-slate-400">(per day)</span>
                      </div>
                    </div>

                    <div className="text-3xl font-black text-emerald-600 mt-2">
                      {totalPlanned}
                    </div>

                    {showCalculationDetails && (
                      <div className="text-[11px] text-emerald-700/80 font-medium mt-1 truncate">
                        {mealDemandRows.length > 0
                          ? `${mealDemandRows.map((r) => r.plannedPax || 0).join(' + ')} = ${totalPlanned}`
                          : '0'}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowCalculationDetails((prev) => !prev)}
                  className="w-full py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <FileText size={14} />
                  {showCalculationDetails ? 'Hide Calculation' : 'View Calculation'}
                </button>
              </div>
            </div>

            {/* Destination Section */}
            <div className="bg-white border border-[#E7EAF0] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center">
                    <Truck size={16} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Destination</h3>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-start sm:self-auto">
                  {!isApprovalFlow && (
                    <button
                      type="button"
                      onClick={() => setIsDestinationModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#084E92] hover:bg-[#063d73] text-white text-xs font-bold transition shadow-xs cursor-pointer"
                    >
                      <Plus size={14} />
                      Add Destination
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                {destinationRows.length === 0 ? (
                  <div className="p-8 text-center flex flex-col items-center justify-center rounded-xl bg-slate-50/50">
                    <div className="w-12 h-12 rounded-full bg-blue-50 text-[#084E92] flex items-center justify-center mb-2.5">
                      <Truck size={20} />
                    </div>
                    <h4 className="text-xs font-bold text-slate-800">
                      No Destinations Added
                    </h4>
                    <p className="text-[11px] text-slate-400 max-w-sm mt-0.5">
                      Click &quot;Add Destination&quot; on the top right to select destination units
                      and optionally set PAX, delivery time, and notes.
                    </p>
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-100 text-slate-400 font-bold uppercase text-[10px]">
                        <th className="py-3 px-4 text-left">DESTINATION UNIT/SUB-UNIT</th>
                        <th className="py-3 px-4 text-center w-40">DELIVERY TIME</th>
                        <th className="py-3 px-4 text-center w-36">
                          TRANSFER REQUIRED
                        </th>
                        {!isApprovalFlow && (
                          <th className="py-3 px-4 text-center w-20">ACTION</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {destinationRows.map((dest, idx) => {
                        const isDefault = isDefaultDestination(dest);
                        const noteKey = `${dest.destinationOutletId}-${dest.destinationSubOutletId || 'none'}`;
                        const isNotesOpen = Boolean(openDestNotes[noteKey]);
                        const resolvedUnitName =
                          dest.unitName && !dest.unitName.startsWith('Unit #')
                            ? dest.unitName
                            : units.find((u) => String(u.id) === String(dest.destinationOutletId))?.name ||
                              units.find((u) => String(u.id) === String(dest.destinationOutletId))?.companyNameEnglish ||
                              units.find((u) => String(u.id) === String(dest.destinationOutletId))?.companyName ||
                              dest.unitName ||
                              `Unit #${dest.destinationOutletId}`;
                        const resolvedSubUnitName =
                          dest.subUnitName && !dest.subUnitName.startsWith('Sub-Unit #')
                            ? dest.subUnitName
                            : subUnits.find((su) => String(su.id) === String(dest.destinationSubOutletId))?.subOutletName ||
                              subUnits.find((su) => String(su.id) === String(dest.destinationSubOutletId))?.name ||
                              subUnits.find((su) => String(su.id) === String(dest.destinationSubOutletId))?.locationName ||
                              dest.subUnitName ||
                              '';

                        return (
                        <tr
                          key={`${noteKey}-${idx}`}
                          className="hover:bg-slate-50/50 align-top"
                        >
                          <td className="py-3.5 px-4">
                            <div className="space-y-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-slate-900">
                                  {resolvedUnitName}
                                  {resolvedSubUnitName ? (
                                    <span className="font-semibold text-slate-500">
                                      {' '}
                                      / {resolvedSubUnitName}
                                    </span>
                                  ) : null}
                                </span>
                                {isDefault && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-[#084E92] border border-blue-200">
                                    Default
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenDestNotes((prev) => ({
                                      ...prev,
                                      [noteKey]: !prev[noteKey],
                                    }))
                                  }
                                  title={isNotesOpen ? 'Hide Notes' : dest.notes ? 'Edit Notes' : 'Add Notes'}
                                  className={`p-1 rounded-md transition cursor-pointer ${
                                    isNotesOpen || dest.notes
                                      ? 'text-[#084E92] bg-blue-50 hover:bg-blue-100'
                                      : 'text-slate-400 hover:text-[#084E92] hover:bg-blue-50'
                                  }`}
                                >
                                  <Pencil size={13} />
                                </button>
                              </div>

                              {!isNotesOpen && dest.notes && (
                                <p className="text-[11px] text-slate-500 truncate max-w-md" title={dest.notes}>
                                  Note: {dest.notes}
                                </p>
                              )}

                              {isNotesOpen && (
                                <div className="max-w-md">
                                  <input
                                    type="text"
                                    disabled={isApprovalFlow}
                                    value={dest.notes}
                                    onChange={(e) =>
                                      handleDestinationFieldChange(idx, 'notes', e.target.value)
                                    }
                                    placeholder="Enter notes (e.g. Veg meals only)..."
                                    autoFocus={!isApprovalFlow}
                                    className="w-full h-8 px-2.5 text-xs text-slate-700 rounded-lg border border-slate-200 bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#084E92]"
                                  />
                                </div>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <div className="inline-flex items-center justify-center relative">
                              <input
                                type="time"
                                disabled={isApprovalFlow}
                                value={dest.deliveryTime}
                                onChange={(e) =>
                                  handleDestinationFieldChange(idx, 'deliveryTime', e.target.value)
                                }
                                title={
                                  dest.deliveryTime
                                    ? formatDisplayTime(dest.deliveryTime)
                                    : 'Optional delivery time'
                                }
                                className="w-32 h-8 pl-7 pr-2 text-xs font-medium text-slate-700 rounded-lg border border-slate-200 bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#084E92]"
                              />
                            </div>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={Boolean(dest.isTransferRequired)}
                              disabled={isApprovalFlow}
                              onClick={() =>
                                handleDestinationFieldChange(
                                  idx,
                                  'isTransferRequired',
                                  !dest.isTransferRequired
                                )
                              }
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed ${dest.isTransferRequired ? 'bg-[#084E92]' : 'bg-slate-200'
                                }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${dest.isTransferRequired ? 'translate-x-4' : 'translate-x-0'
                                  }`}
                              />
                            </button>
                          </td>

                          {!isApprovalFlow && (
                            <td className="py-3.5 px-4 text-center">
                              <button
                                type="button"
                                disabled={isDefault}
                                onClick={() => handleRemoveDestination(idx)}
                                className={`p-1.5 rounded-lg transition ${
                                  isDefault
                                    ? 'text-slate-300 cursor-not-allowed'
                                    : 'text-rose-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer'
                                }`}
                                title={
                                  isDefault
                                    ? 'Default selected unit cannot be deleted'
                                    : 'Delete destination'
                                }
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          )}
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

            </div>

            {/* Bottom Actions Bar */}
            <div className="border-t p-5 flex justify-end border-[#C3C6D1] flex-col sm:flex-row gap-4">
              <button
                type="button"
                disabled={isSubmitting || isCopyingRecipes}
                onClick={() => handleSaveMenuPlan(false)}
                className="px-10 py-2 cursor-pointer rounded-lg bg-[#084E92] text-white hover:bg-[#063c70] transition disabled:opacity-60 disabled:cursor-not-allowed text-xs font-semibold flex items-center gap-1.5"
              >
                {isCopyingRecipes ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Copying Recipes ({copiedPlanInfo?.totalDays || 4} Days)...
                  </>
                ) : isSubmitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    {isApprovalFlow
                      ? 'Continue to Recipe Review'
                      : isEditMode
                        ? 'Continue'
                        : 'Build Menu'}
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </div>
          </>
        )}

        <AddShiftModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingIndex(null);
          }}
          onConfirm={handleModalConfirm}
          organizationId={
            unitFilter ||
            (effectiveOutletId ? String(effectiveOutletId) : String(currentOrgId))
          }
          subOutletId={resolvedPlanHierarchyIds.subOutletId ? String(resolvedPlanHierarchyIds.subOutletId) : ''}
          initialData={editingIndex !== null ? mealDemandRows[editingIndex] : null}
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
          onConfirm={handleConfirmRegenerate}
          loading={isConfirmSubmitting}
          confirmationData={confirmData}
        />

        <CopyMenuPlanModal
          isOpen={isCopyModalOpen}
          onClose={() => setIsCopyModalOpen(false)}
          onSelectPlan={handleApplyCopiedPlan}
        />
      </div>
    </Container>
  );
};

export default CreateMenuPlanning;