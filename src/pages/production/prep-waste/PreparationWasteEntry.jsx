import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Layers,
  Trash2,
  Scale,
  Plus,
  Save,
  Check,
  Info,
  Loader2,
  Lock,
  ImagePlus,
  X,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { HeaderActionButton } from '@/components/common/HeaderActionButton';
import { KpiCard } from '@/components/production/KpiCard';
import { QtyInput } from '@/components/production/QtyInput';
import SearchableSelect from '@/utils/SearchableSelect';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import {
  GetPrepWaste,
  SavePreWaste,
  getAllMealTypes,
  getAllProductionExecutions,
  getAllRawMaterialItems,
} from '@/services/apiServices';
import { extractPlanCatalog } from '../costing/productionCostingData';
import { extractMealTypesForPlan, fetchPlanWithMenuShifts } from '../utils/planShiftUtils';

const WASTE_TYPES = [
  { value: 'PEELING', label: 'Peeling' },
  { value: 'TRIMMING', label: 'Trimming' },
  { value: 'SPOILED', label: 'Spoiled' },
  { value: 'CLEANING', label: 'Cleaning' },
  { value: 'CUTTING', label: 'Cutting' },
  { value: 'EXCESS', label: 'Excess' },
  { value: 'OTHER', label: 'Other' },
];

const normalizeIncomingImageItems = (rawValue) => {
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    return trimmed ? [{ id: null, url: trimmed, file: null }] : [];
  }
  if (!Array.isArray(rawValue)) return [];
  return rawValue
    .map((img) => {
      if (typeof img === 'string') {
        const trimmed = img.trim();
        return trimmed ? { id: null, url: trimmed, file: null } : null;
      }
      if (img && typeof img === 'object') {
        const url = String(
          img.url || img.imageUrl || img.path || img.filePath || img.dataUrl || ''
        ).trim();
        if (!url) return null;
        const rawId = img.id ?? img.imageId ?? null;
        const numericId = rawId != null && Number(rawId) > 0 ? Number(rawId) : null;
        return { id: numericId, url, file: null };
      }
      return null;
    })
    .filter(Boolean);
};

const normalizeIncomingEntry = (item, idx) => {
  const issued = Number(item.issuedQuantity ?? item.totalQty ?? 0);
  const waste = Number(item.wasteQuantity ?? item.wasteQty ?? 0);
  const actual = Number(item.actualUsedQuantity ?? 0);
  const wastePct =
    item.wastePercentage !== undefined && item.wastePercentage !== null
      ? Number(item.wastePercentage)
      : issued > 0
        ? Number(((waste / issued) * 100).toFixed(2))
        : 0;
  const rawType = String(item.wasteType || 'PEELING').toUpperCase();
  const validType = WASTE_TYPES.some((w) => w.value === rawType) ? rawType : 'PEELING';
  const imageItems = normalizeIncomingImageItems(
    item.images ?? item.imageList ?? item.imageUrls ?? item.photoUrls ?? item.imageUrl
  );

  return {
    localKey: `entry-${item.id || idx}-${idx}-${Date.now()}`,
    id: Number(item.id) || 0,
    rawMaterialId: Number(item.rawMaterialId) || 0,
    rawMaterialName:
      item.rawMaterialName || item.ingredient || (item.rawMaterialId ? `Material #${item.rawMaterialId}` : ''),
    brandId: item.brandId != null && Number(item.brandId) > 0 ? Number(item.brandId) : null,
    uom: item.uomSymbol || item.unitSymbol || item.unitName || item.uomName || item.uom || 'kg',
    unitId: Number(item.unitId ?? item.uomId) || 0,
    mealTypeId: Number(item.mealTypeId) || 0,
    materialSource: item.materialSource || 'RECIPE',
    issuedQuantity: issued,
    wasteQuantity: waste,
    actualUsedQuantity: actual,
    wastePercentage: wastePct,
    wasteType: validType,
    remarks: item.remarks ?? '',
    imageItems,
    images: imageItems.map((img) => img.url),
    deleteImageIds: [],
  };
};

export const PreparationWasteEntry = () => {
  const navigate = useNavigate();
  const { planId } = useParams();
  const location = useLocation();
  const navState = useMemo(() => location.state || {}, [location.state]);
  const existingRecord = navState.prepWasteRecord || null;
  const isViewOnly = navState.mode === 'view';

  const { effectiveOutletId, selectedUnitId, selfOrg } = useOrgScope();
  const resolvedOrgId =
    Number(selectedUnitId || effectiveOutletId || selfOrg?.id || getOrgIdFromToken() || 0) || '';

  const initialPlanId =
    Number(navState.productionPlanId ?? existingRecord?.productionPlanId ?? planId ?? 0) || '';
  const [productionPlanId, setProductionPlanId] = useState(() =>
    initialPlanId ? String(initialPlanId) : ''
  );
  const [planCode, setPlanCode] = useState(
    navState.planCode || existingRecord?.planCode || ''
  );
  const [productionDate, setProductionDate] = useState(
    navState.productionDate || existingRecord?.productionDate || new Date().toISOString().split('T')[0]
  );
  const [kitchenName, setKitchenName] = useState(
    navState.kitchenLocationName || existingRecord?.kitchenLocationName || existingRecord?.kitchenName || ''
  );

  const [productionPlans, setProductionPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(false);

  const [mealTypes, setMealTypes] = useState([]);
  const [mealTypeId, setMealTypeId] = useState(() =>
    String(navState.mealTypeId ?? existingRecord?.mealTypeId ?? '')
  );
  const [planDetails, setPlanDetails] = useState(null);
  const [loadingPlanShifts, setLoadingPlanShifts] = useState(false);
  const [execRowsByPlanId, setExecRowsByPlanId] = useState({});

  const [rawMaterials, setRawMaterials] = useState([]);
  const [loadingRawMaterials, setLoadingRawMaterials] = useState(false);
  const [selectedRawMaterialId, setSelectedRawMaterialId] = useState('');

  const [entries, setEntries] = useState(() => {
    const incoming = Array.isArray(navState.entries)
      ? navState.entries
      : Array.isArray(existingRecord?.entries)
        ? existingRecord.entries
        : [];
    return incoming.map(normalizeIncomingEntry);
  });

  const [notes, setNotes] = useState(navState.notes || existingRecord?.notes || '');
  const [loadingPrepWaste, setLoadingPrepWaste] = useState(false);
  const [summaryUom, setSummaryUom] = useState('kg');
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [imageModalState, setImageModalState] = useState(null); // { localKey, activeIndex }
  const prepWasteFetchSeqRef = useRef(0);
  const planShiftFetchSeqRef = useRef(0);

  // Load shift preparation waste data from /production-plan/prep-waste/get
  const fetchPrepWasteDetails = useCallback(async (planIdVal, mealIdVal) => {
    const pId = Number(planIdVal || 0);
    const mId = Number(mealIdVal || 0);
    if (!pId || !mId) return;

    const seq = ++prepWasteFetchSeqRef.current;
    setLoadingPrepWaste(true);
    try {
      const res = await GetPrepWaste({
        mealTypeId: mId,
        productionPlanId: pId,
      });
      if (seq !== prepWasteFetchSeqRef.current) return;

      const data = res?.data?.data ?? res?.data;
      if (!data || typeof data !== 'object') return;

      const ctx = data.productionContext || {};
      if (ctx.planCode) setPlanCode(ctx.planCode);
      if (ctx.productionDate) setProductionDate(String(ctx.productionDate).split('T')[0]);
      if (ctx.kitchenName) setKitchenName(ctx.kitchenName);

      if (data.quickSummary?.uomSymbol) {
        setSummaryUom(data.quickSummary.uomSymbol);
      }

      if (Array.isArray(data.entries)) {
        setEntries(data.entries.map((item, idx) => normalizeIncomingEntry(item, idx)));
      }
      setNotes(data.notes ?? '');
    } catch (err) {
      if (seq !== prepWasteFetchSeqRef.current) return;
      console.error('Failed to fetch shift preparation waste details:', err);
    } finally {
      if (seq === prepWasteFetchSeqRef.current) {
        setLoadingPrepWaste(false);
      }
    }
  }, []);

  useEffect(() => {
    if (Number(productionPlanId) > 0 && Number(mealTypeId) > 0) {
      fetchPrepWasteDetails(productionPlanId, mealTypeId);
    }
  }, [productionPlanId, mealTypeId, fetchPrepWasteDetails]);

  // Load Production Plans and Meal Types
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

        // Ensure navigated/editing plan remains selectable even if outside first page
        const initialIdNum = Number(initialPlanId || 0);
        if (initialIdNum > 0 && !catalog.some((p) => Number(p.id) === initialIdNum)) {
          catalog.unshift({
            id: initialIdNum,
            planCode: navState.planCode || existingRecord?.planCode || `PP-${initialIdNum}`,
            productionDate: navState.productionDate || existingRecord?.productionDate || '',
            kitchenName:
              navState.kitchenLocationName ||
              existingRecord?.kitchenLocationName ||
              existingRecord?.kitchenName ||
              '—',
            meals: [],
            hasSpecificMeals: false,
          });
        }

        setProductionPlans(catalog);

        // Sync metadata if opening via /plans/:planId/prep-waste without full navState
        if (initialIdNum > 0) {
          const matched = catalog.find((p) => Number(p.id) === initialIdNum);
          if (matched) {
            setPlanCode((prev) => prev || matched.planCode);
            setProductionDate((prev) =>
              navState.productionDate || existingRecord?.productionDate
                ? prev
                : matched.productionDate || prev
            );
            setKitchenName((prev) =>
              prev || (matched.kitchenName !== '—' ? matched.kitchenName : '')
            );
          }
        }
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
  }, [initialPlanId, navState.planCode, navState.productionDate, navState.kitchenLocationName, existingRecord]);

  // Fetch Production Plan & linked Menu Plan shifts when productionPlanId changes
  useEffect(() => {
    const planNum = Number(productionPlanId || 0);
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
      })
      .catch((err) => {
        if (isMounted && seq === planShiftFetchSeqRef.current) {
          console.warn('Failed to load production plan shifts in PreparationWasteEntry:', err);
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
  }, [productionPlanId]);

  // Load Raw Materials for dropdown addition
  useEffect(() => {
    let isMounted = true;
    const loadRawMaterials = async () => {
      setLoadingRawMaterials(true);
      try {
        const res = await getAllRawMaterialItems(
          null,
          0,
          true,
          '',
          '',
          '',
          resolvedOrgId,
          ''
        );
        const list =
          res?.data?.data?.['Raw Material Details'] ||
          res?.data?.['Raw Material Details'] ||
          [];
        if (isMounted && Array.isArray(list)) {
          setRawMaterials(list);
        }
      } catch (err) {
        console.error('Failed to load raw materials:', err);
      } finally {
        if (isMounted) setLoadingRawMaterials(false);
      }
    };
    loadRawMaterials();
    return () => {
      isMounted = false;
    };
  }, [resolvedOrgId]);

  const rawMaterialOptions = useMemo(() => {
    const addedIds = new Set(entries.map((e) => Number(e.rawMaterialId)));
    return rawMaterials
      .filter((rm) => !addedIds.has(Number(rm.id)))
      .map((rm) => {
        const uom =
          rm.currentStock?.unitSymbol ||
          rm.currentStock?.unitName ||
          rm.unit?.symbolEnglish ||
          rm.unit?.nameEnglish ||
          rm.unitSymbol ||
          rm.unitName ||
          'kg';
        return {
          value: String(rm.id),
          label: `${rm.nameEnglish || rm.name || `Material #${rm.id}`} (${uom})`,
        };
      });
  }, [rawMaterials, entries]);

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

  const handleProductionPlanChange = (e) => {
    const nextId = String(e?.target?.value ?? e?.value ?? '');
    setProductionPlanId(nextId);
    const selectedPlan = productionPlans.find((p) => String(p.id) === nextId);
    if (selectedPlan) {
      setPlanCode(selectedPlan.planCode || '');
      if (selectedPlan.productionDate) {
        setProductionDate(selectedPlan.productionDate);
      }
      setKitchenName(selectedPlan.kitchenName && selectedPlan.kitchenName !== '—' ? selectedPlan.kitchenName : '');
      if (selectedPlan.hasSpecificMeals && selectedPlan.meals?.length > 0) {
        const currentMealValid = selectedPlan.meals.some(
          (m) => String(m.mealTypeId) === String(mealTypeId)
        );
        if (!currentMealValid) {
          setMealTypeId(String(selectedPlan.meals[0].mealTypeId));
        }
      } else {
        setMealTypeId('');
      }
    } else if (!nextId) {
      setPlanCode('');
      setKitchenName('');
      setMealTypeId('');
    }
  };

  const availableMealTypes = useMemo(() => {
    const planNum = Number(productionPlanId || 0);
    if (!planNum) return [];

    const matchingExecRows = execRowsByPlanId[planNum] || [];
    const authoritative = extractMealTypesForPlan(
      [planDetails, ...matchingExecRows].filter(Boolean),
      mealTypes
    );
    if (authoritative.length > 0) {
      return authoritative;
    }

    const existingPlanNum = Number(
      navState.productionPlanId ?? existingRecord?.productionPlanId ?? 0
    );
    if (existingPlanNum === planNum) {
      return extractMealTypesForPlan(
        [existingRecord, navState].filter(Boolean),
        mealTypes
      );
    }
    return [];
  }, [
    productionPlanId,
    planDetails,
    execRowsByPlanId,
    mealTypes,
    existingRecord,
    navState,
  ]);

  useEffect(() => {
    if (isViewOnly || existingRecord) return;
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
    existingRecord,
    isViewOnly,
    loadingPlanShifts,
    mealTypeId,
    productionPlanId,
  ]);

  const mealTypeOptions = useMemo(
    () =>
      availableMealTypes.map((mt) => ({
        value: String(mt.id),
        label: mt.name || `Meal #${mt.id}`,
      })),
    [availableMealTypes]
  );

  const handleAddEntry = () => {
    if (!selectedRawMaterialId) {
      notify.warning('Please select a raw material to add.');
      return;
    }
    const rm = rawMaterials.find((r) => String(r.id) === String(selectedRawMaterialId));
    if (!rm) return;

    const uom =
      rm.currentStock?.unitSymbol ||
      rm.currentStock?.unitName ||
      rm.unit?.symbolEnglish ||
      rm.unit?.nameEnglish ||
      rm.unitSymbol ||
      rm.unitName ||
      'kg';

    setEntries((prev) => [
      ...prev,
      {
        localKey: `entry-${rm.id}-${Date.now()}`,
        id: 0,
        rawMaterialId: Number(rm.id),
        rawMaterialName: rm.nameEnglish || rm.name || `Material #${rm.id}`,
        brandId: rm.brandId != null && Number(rm.brandId) > 0 ? Number(rm.brandId) : null,
        uom,
        unitId: Number(rm.currentStock?.unitId ?? rm.unit?.id ?? rm.unitId) || 0,
        mealTypeId: Number(mealTypeId) || 0,
        materialSource: 'RECIPE',
        issuedQuantity: 0,
        wasteQuantity: 0,
        actualUsedQuantity: 0,
        wastePercentage: 0,
        wasteType: 'PEELING',
        remarks: '',
        imageItems: [],
        images: [],
        deleteImageIds: [],
      },
    ]);
    setSelectedRawMaterialId('');
  };

  const handleActualUsedChange = (localKey, newActual) => {
    setEntries((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        const actual = newActual === '' ? '' : Math.max(0, Number(newActual) || 0);
        return {
          ...item,
          actualUsedQuantity: actual,
        };
      })
    );
  };

  const handleWasteChange = (localKey, newWaste) => {
    setEntries((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        const waste = newWaste === '' ? 0 : Math.max(0, Number(newWaste) || 0);
        const issued = Number(item.issuedQuantity) || 0;
        const wastePct = issued > 0 ? Number(((waste / issued) * 100).toFixed(2)) : 0;
        return {
          ...item,
          wasteQuantity: newWaste === '' ? '' : waste,
          wastePercentage: wastePct,
        };
      })
    );
  };

  const handleWasteTypeChange = (localKey, newType) => {
    setEntries((prev) =>
      prev.map((item) => (item.localKey === localKey ? { ...item, wasteType: newType } : item))
    );
  };

  const handleRemarksChange = (localKey, value) => {
    setEntries((prev) =>
      prev.map((item) => (item.localKey === localKey ? { ...item, remarks: value } : item))
    );
  };

  const handleDelete = (localKey) => {
    setEntries((prev) => prev.filter((item) => item.localKey !== localKey));
    if (imageModalState?.localKey === localKey) {
      setImageModalState(null);
    }
    notify.info('Entry removed');
  };

  const handleAddItemImages = (localKey, fileList) => {
    if (isViewOnly || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const validFiles = [];

    files.forEach((file) => {
      if (!file.type.startsWith('image/')) {
        notify.warning(`"${file.name}" is not a valid image file.`);
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        notify.warning(`"${file.name}" exceeds the 5MB size limit.`);
        return;
      }
      validFiles.push(file);
    });

    if (validFiles.length === 0) return;

    Promise.all(
      validFiles.map(
        (file) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve(
                typeof reader.result === 'string' && reader.result
                  ? { id: null, url: reader.result, file }
                  : null
              );
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          })
      )
    ).then((results) => {
      const addedItems = results.filter(Boolean);
      if (addedItems.length === 0) return;
      setEntries((prev) =>
        prev.map((item) => {
          if (item.localKey !== localKey) return item;
          const prevItems = Array.isArray(item.imageItems) ? item.imageItems : [];
          const nextItems = [...prevItems, ...addedItems];
          return {
            ...item,
            imageItems: nextItems,
            images: nextItems.map((img) => img.url),
          };
        })
      );
    });
  };

  const handleRemoveItemImage = (localKey, imgIndex) => {
    if (isViewOnly) return;
    setEntries((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        const prevItems = Array.isArray(item.imageItems) ? item.imageItems : [];
        const removedItem = prevItems[imgIndex];
        const prevDeleted = Array.isArray(item.deleteImageIds) ? item.deleteImageIds : [];
        const nextDeleted =
          removedItem?.id != null && Number(removedItem.id) > 0
            ? Array.from(new Set([...prevDeleted, Number(removedItem.id)]))
            : prevDeleted;
        const nextItems = prevItems.filter((_, idx) => idx !== imgIndex);
        return {
          ...item,
          imageItems: nextItems,
          images: nextItems.map((img) => img.url),
          deleteImageIds: nextDeleted,
        };
      })
    );
    setImageModalState((prev) => {
      if (!prev || prev.localKey !== localKey) return prev;
      const targetRow = entries.find((e) => e.localKey === localKey);
      const remainingCount = Math.max(0, (targetRow?.images?.length || 1) - 1);
      if (remainingCount === 0) return null;
      return {
        ...prev,
        activeIndex: Math.min(prev.activeIndex, remainingCount - 1),
      };
    });
  };

  const activeModalEntry = useMemo(() => {
    if (!imageModalState?.localKey) return null;
    return entries.find((e) => e.localKey === imageModalState.localKey) || null;
  }, [entries, imageModalState]);

  const formatQtyValue = (val) => {
    const num = Number(val || 0);
    return Number.isFinite(num) ? Number(num.toFixed(3)).toString() : '0';
  };
  const totalIssuedRecorded = formatQtyValue(
    entries.reduce((sum, item) => sum + (Number(item.issuedQuantity) || 0), 0)
  );
  const totalWasteRecorded = formatQtyValue(
    entries.reduce((sum, item) => sum + (Number(item.wasteQuantity) || 0), 0)
  );
  const totalActualUsedRecorded = formatQtyValue(
    entries.reduce((sum, item) => sum + (Number(item.actualUsedQuantity) || 0), 0)
  );

  const validateEntries = () => {
    setValidationAttempted(true);
    if (!productionPlanId || Number(productionPlanId) <= 0) {
      notify.warning('Please select a Production Plan.');
      return false;
    }
    if (!mealTypeId || Number(mealTypeId) <= 0) {
      notify.warning('Please select a Meal Type.');
      return false;
    }
    if (entries.length === 0) {
      notify.warning('Please add at least one ingredient entry.');
      return false;
    }

    const missingOtherRemarks = entries.find(
      (item) => item.wasteType === 'OTHER' && !String(item.remarks || '').trim()
    );
    if (missingOtherRemarks) {
      notify.error(
        `Remarks is compulsory when Waste Type is "Other" (${missingOtherRemarks.rawMaterialName}).`
      );
      return false;
    }

    const invalidQty = entries.find(
      (item) =>
        (Number(item.issuedQuantity) || 0) <= 0 &&
        (Number(item.actualUsedQuantity) || 0) <= 0 &&
        (Number(item.wasteQuantity) || 0) <= 0
    );
    if (invalidQty) {
      notify.error(
        `Please enter Actual Used Quantity or Waste Quantity for "${invalidQty.rawMaterialName}".`
      );
      return false;
    }

    return true;
  };

  const handleSavePrepWaste = async (isDraft) => {
    if (!validateEntries()) return;

    const formData = new FormData();
    formData.append('productionPlanId', String(Number(productionPlanId)));
    formData.append('mealTypeId', String(Number(mealTypeId)));
    formData.append('userId', String(Number(getUserIdFromToken()) || 1));
    formData.append('isDraft', String(Boolean(isDraft)));
    formData.append('notes', String(notes || '').trim());

    entries.forEach((item, idx) => {
      const issued = Number(item.issuedQuantity) || 0;
      const waste = Number(item.wasteQuantity) || 0;
      const actual = Math.max(0, Number(item.actualUsedQuantity) || 0);
      const wastePct = issued > 0 ? Number(((waste / issued) * 100).toFixed(2)) : 0;
      const prefix = `entries[${idx}]`;

      formData.append(`${prefix}.id`, String(Number(item.id) || 0));
      formData.append(`${prefix}.rawMaterialId`, String(Number(item.rawMaterialId) || 0));
      formData.append(`${prefix}.unitId`, String(Number(item.unitId) || 0));
      formData.append(
        `${prefix}.mealTypeId`,
        String(Number(item.mealTypeId || mealTypeId) || 0)
      );
      if (item.brandId != null && Number(item.brandId) > 0) {
        formData.append(`${prefix}.brandId`, String(Number(item.brandId)));
      }
      formData.append(`${prefix}.materialSource`, item.materialSource || 'RECIPE');
      formData.append(`${prefix}.issuedQuantity`, String(issued));
      formData.append(`${prefix}.actualUsedQuantity`, String(actual));
      formData.append(`${prefix}.wasteQuantity`, String(waste));
      formData.append(`${prefix}.wastePercentage`, String(wastePct));
      formData.append(`${prefix}.wasteType`, item.wasteType);
      formData.append(`${prefix}.remarks`, String(item.remarks || '').trim());

      const newFiles = (item.imageItems || [])
        .map((img) => img?.file)
        .filter((file) => file instanceof File);

      newFiles.forEach((file) => {
        formData.append(`${prefix}.imageFiles`, file);
      });

      const deletedIds = Array.isArray(item.deleteImageIds) ? item.deleteImageIds : [];
      deletedIds.forEach((delId) => {
        formData.append(`${prefix}.deleteImageIds`, String(delId));
      });
    });

    if (isDraft) {
      setSavingDraft(true);
    } else {
      setSubmitting(true);
    }

    try {
      await SavePreWaste(formData);
      notify.success(
        isDraft
          ? 'Preparation waste draft saved successfully!'
          : 'Preparation waste records submitted successfully!'
      );
      navigate('/production/prep-waste');
    } catch (err) {
      console.error('Failed to save preparation waste:', err);
      notify.error(
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        'Failed to save preparation waste records.'
      );
    } finally {
      setSavingDraft(false);
      setSubmitting(false);
    }
  };

  const busy = savingDraft || submitting;

  return (
    <Container>
      <div className="space-y-5 pb-16 pt-2">
        {/* Standardized PageHeader with HeaderActionButton */}
        <PageHeader
          title="Preparation Waste Entry"
          description=""
          actions={
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/production/prep-waste')}
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to List
              </button>
              {!isViewOnly && (
                <HeaderActionButton
                  onClick={() => handleSavePrepWaste(false)}
                  icon={submitting ? Loader2 : Check}
                  label={submitting ? 'Submitting...' : 'Submit Waste Records'}
                  disabled={busy}
                />
              )}
            </div>
          }
        />

        {isViewOnly && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs text-[#084E92] font-semibold">
            <Lock size={15} className="shrink-0" />
            <span>Viewing preparation waste in read-only mode.</span>
          </div>
        )}

        {/* Production Context (no outer border container to avoid double borders) */}
        <div className="space-y-3">

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Production Plan <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                name="productionPlanId"
                value={productionPlanId}
                onChange={handleProductionPlanChange}
                options={productionPlanOptions}
                placeholder={loadingPlans ? 'Loading plans...' : 'Select Production Plan'}
                loading={loadingPlans}
                hasError={validationAttempted && (!productionPlanId || Number(productionPlanId) <= 0)}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Production Date
              </label>
              <div className="h-10.5 px-3 rounded-lg border border-gray-200 bg-white flex items-center text-xs font-bold text-gray-800">
                {productionDate || '—'}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Meal Type <span className="text-rose-500">*</span>
              </label>
              <SearchableSelect
                name="mealTypeId"
                value={mealTypeId}
                onChange={(e) => setMealTypeId(String(e?.target?.value ?? e?.value ?? ''))}
                options={mealTypeOptions}
                disabled={isViewOnly || !productionPlanId || loadingPlanShifts}
                placeholder={
                  !productionPlanId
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
                {kitchenName || 'Central Kitchen'}
              </div>
            </div>
          </div>
        </div>

        {/* Quick Summary */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
            Quick Summary
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiCard icon={Layers} label="Total Issued Qty" value={`${totalIssuedRecorded} ${summaryUom}`} tone="default" />
            <KpiCard icon={Trash2} label="Waste Entries" value={entries.length} tone="amber" />
            <KpiCard icon={Scale} label="Total Prep Waste" value={`${totalWasteRecorded} ${summaryUom}`} tone="emerald" />
          </div>
        </div>

        {/* Entries Table */}
        <div className="bg-white border border-[#E7EAF0] rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                Preparation Waste Entries
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#084E92] border border-blue-100">
                {entries.length} {entries.length === 1 ? 'Record' : 'Records'}
              </span>
            </div>

            {/* Add Raw Material Control */}
            {!isViewOnly && (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="w-64">
                  <SearchableSelect
                    name="addRawMaterial"
                    value={selectedRawMaterialId}
                    onChange={(e) =>
                      setSelectedRawMaterialId(String(e?.target?.value ?? e?.value ?? ''))
                    }
                    options={rawMaterialOptions}
                    placeholder={loadingRawMaterials ? 'Loading materials...' : 'Select ingredient...'}
                    disabled={loadingRawMaterials}
                  />
                </div>
                <HeaderActionButton
                  onClick={handleAddEntry}
                  icon={Plus}
                  label="Add Item"
                  className="h-10 shrink-0"
                />
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            {loadingPrepWaste ? (
              <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 size={16} className="animate-spin text-[#084E92]" />
                Loading shift preparation waste details...
              </div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-50 border-b border-gray-100 text-[10px] font-bold uppercase text-slate-400 tracking-wide whitespace-nowrap">
                    <th className="py-3 px-2.5 whitespace-nowrap">Ingredient</th>
                    <th className="py-3 px-2 whitespace-nowrap">Waste Type</th>
                    <th className="py-3 px-2 text-right whitespace-nowrap">Issued Qty</th>
                    <th className="py-3 px-2 text-center whitespace-nowrap">Actual Used Qty</th>
                    <th className="py-3 px-2 text-center whitespace-nowrap">Waste Qty</th>
                    <th className="py-3 px-2 text-right whitespace-nowrap">Waste %</th>
                    <th className="py-3 px-2 whitespace-nowrap">Remarks</th>
                    <th className="py-3 px-2 whitespace-nowrap">Images</th>
                    {!isViewOnly && (
                      <th className="py-3 px-2 text-center whitespace-nowrap">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {entries.length === 0 ? (
                    <tr>
                      <td colSpan={isViewOnly ? 8 : 9} className="py-10 text-center text-xs text-slate-400">
                        No ingredients added yet. Select an ingredient above and click &quot;Add Item&quot;.
                      </td>
                    </tr>
                  ) : (
                    entries.map((row) => {
                      const isOther = row.wasteType === 'OTHER';
                      const remarksMissing =
                        validationAttempted && isOther && !String(row.remarks || '').trim();

                      return (
                        <tr key={row.localKey} className="hover:bg-slate-50/50 transition">
                          <td className="py-3 px-2.5 font-bold text-gray-900 max-w-[150px]">
                            <span className="block truncate" title={row.rawMaterialName}>
                              {row.rawMaterialName}
                            </span>
                          </td>
                          <td className="py-3 px-2 whitespace-nowrap">
                            <select
                              value={row.wasteType}
                              disabled={isViewOnly}
                              onChange={(e) => handleWasteTypeChange(row.localKey, e.target.value)}
                              className="h-8 px-2 rounded-lg border border-[#C3C6D1] bg-white text-xs font-medium focus:border-[#084E92] focus:outline-none cursor-pointer disabled:bg-slate-50 disabled:cursor-not-allowed"
                            >
                              {WASTE_TYPES.map((wt) => (
                                <option key={wt.value} value={wt.value}>
                                  {wt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-2 text-right font-semibold text-gray-800 whitespace-nowrap tabular-nums">
                            {formatQtyValue(row.issuedQuantity)} {row.uom}
                          </td>
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            <QtyInput
                              value={row.actualUsedQuantity}
                              unit={row.uom}
                              disabled={isViewOnly}
                              onChange={(val) => handleActualUsedChange(row.localKey, val)}
                            />
                          </td>
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            <QtyInput
                              value={row.wasteQuantity}
                              unit={row.uom}
                              disabled={isViewOnly}
                              onChange={(val) => handleWasteChange(row.localKey, val)}
                            />
                          </td>
                          <td className="py-3 px-2 text-right font-semibold text-amber-700 whitespace-nowrap tabular-nums">
                            {Number(row.wastePercentage || 0).toFixed(2)}%
                          </td>
                          <td className="py-3 px-2">
                            <input
                              type="text"
                              disabled={isViewOnly}
                              value={row.remarks}
                              onChange={(e) => handleRemarksChange(row.localKey, e.target.value)}
                              placeholder={isOther ? 'Remarks required *' : 'Optional remarks'}
                              className={`w-36 h-8 px-2.5 rounded-lg border text-xs outline-none transition disabled:bg-slate-50 disabled:text-slate-600 ${remarksMissing
                                ? 'border-rose-500 ring-1 ring-rose-300 bg-rose-50/30'
                                : isOther
                                  ? 'border-amber-300 focus:border-[#084E92] bg-white'
                                  : 'border-[#C3C6D1] focus:border-[#084E92] bg-white'
                                }`}
                            />
                            {isOther && (
                              <span className="block text-[10px] text-rose-500 font-semibold mt-0.5">
                                * Required for Other
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {(row.images || []).slice(0, 2).map((imgSrc, imgIdx) => (
                                <div
                                  key={`${row.localKey}-img-${imgIdx}`}
                                  className="relative group/thumb w-8 h-8 shrink-0"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setImageModalState({
                                        localKey: row.localKey,
                                        activeIndex: imgIdx,
                                      })
                                    }
                                    title="Preview image"
                                    className="w-8 h-8 rounded-md overflow-hidden border border-slate-200 hover:border-[#084E92] transition block cursor-pointer bg-slate-50"
                                  >
                                    <img
                                      src={imgSrc}
                                      alt={`${row.rawMaterialName} ${imgIdx + 1}`}
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                  {!isViewOnly && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveItemImage(row.localKey, imgIdx)}
                                      title="Remove image"
                                      className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-gray-200 shadow-xs text-gray-500 hover:text-rose-600 hidden group-hover/thumb:flex items-center justify-center cursor-pointer"
                                    >
                                      <X size={10} />
                                    </button>
                                  )}
                                </div>
                              ))}
                              {(row.images || []).length > 2 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setImageModalState({
                                      localKey: row.localKey,
                                      activeIndex: 2,
                                    })
                                  }
                                  className="h-8 px-1.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-bold text-[#084E92] cursor-pointer"
                                  title="View all images"
                                >
                                  +{row.images.length - 2}
                                </button>
                              )}
                              {!isViewOnly ? (
                                <label
                                  className="inline-flex items-center gap-1 h-8 px-2 rounded-lg border border-dashed border-[#C3C6D1] hover:border-[#084E92] hover:bg-blue-50/50 text-[11px] font-semibold text-[#084E92] cursor-pointer transition whitespace-nowrap"
                                  title="Add images for this item"
                                >
                                  <ImagePlus size={13} />
                                  <span>{(row.images || []).length > 0 ? 'Add More' : 'Add Image'}</span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/jpg,image/webp"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => {
                                      handleAddItemImages(row.localKey, e.target.files);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              ) : (
                                (row.images || []).length === 0 && (
                                  <span className="text-slate-400">—</span>
                                )
                              )}
                            </div>
                          </td>
                          {!isViewOnly && (
                            <td className="py-3 px-2 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleDelete(row.localKey)}
                                className="p-1.5 rounded text-gray-400 hover:text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                                title="Remove entry"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}

                  {/* Totals Row */}
                  {entries.length > 0 && (
                    <tr className="bg-slate-50 font-bold border-t-2 border-gray-200 text-xs whitespace-nowrap">
                      <td colSpan={2} className="py-3 px-2.5 text-gray-900 uppercase tracking-wider whitespace-nowrap">
                        Total Prep Waste Recorded
                      </td>
                      <td className="py-3 px-2 text-right text-[#084E92] tabular-nums">
                        {totalIssuedRecorded} kg
                      </td>
                      <td className="py-3 px-2 text-center text-emerald-700 tabular-nums">
                        {totalActualUsedRecorded} kg
                      </td>
                      <td className="py-3 px-2 text-center text-rose-600 tabular-nums">
                        {totalWasteRecorded} kg
                      </td>
                      <td className="py-3 px-2" />
                      <td colSpan={isViewOnly ? 2 : 3} className="py-3 px-2" />
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Notes */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-gray-800 uppercase tracking-wider block">
            Notes
          </label>
          <div className="relative">
            <textarea
              rows={3}
              maxLength={500}
              disabled={isViewOnly}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isViewOnly ? 'No notes added.' : 'Enter your notes here...'}
              className="block w-full p-3 pb-7 rounded-xl border border-[#C3C6D1] bg-white text-xs font-medium resize-none focus:border-[#084E92] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
            />
            {!isViewOnly && (
              <span className="absolute right-3 bottom-2.5 text-[10px] text-gray-400 font-medium">
                {notes.length}/500
              </span>
            )}
          </div>
        </div>

        {/* Info Box */}
        <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100 flex items-center gap-2 text-xs text-[#084E92]">
          <Info size={16} className="shrink-0" />
          <span>Submitted records will be used in actual production costing.</span>
        </div>

        {/* Footer Actions */}
        {!isViewOnly && (
          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-gray-200">
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSavePrepWaste(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#084E92] text-xs font-semibold text-[#084E92] bg-white hover:bg-blue-50/60 transition cursor-pointer disabled:opacity-50"
              >
                {savingDraft ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Save as Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSavePrepWaste(false)}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#084E92] hover:bg-[#063c70] transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                Submit Waste Records
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Item Image Gallery / Preview Modal */}
      {activeModalEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setImageModalState(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-gray-900 truncate">
                  {activeModalEntry.rawMaterialName} — Images ({activeModalEntry.images?.length || 0})
                </h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isViewOnly && (
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#084E92] text-[11px] font-semibold text-[#084E92] hover:bg-blue-50 cursor-pointer transition">
                    <ImagePlus size={12} />
                    <span>Add More</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        handleAddItemImages(activeModalEntry.localKey, e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => setImageModalState(null)}
                  className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {activeModalEntry.images?.length > 0 && (
              <>
                <div className="relative w-full h-72 rounded-xl overflow-hidden bg-slate-50 border border-gray-100 flex items-center justify-center">
                  <img
                    src={
                      activeModalEntry.images[
                        Math.min(
                          imageModalState.activeIndex || 0,
                          activeModalEntry.images.length - 1
                        )
                      ]
                    }
                    alt={activeModalEntry.rawMaterialName}
                    className="max-w-full max-h-full object-contain"
                  />
                </div>

                <div className="flex items-center gap-2 overflow-x-auto py-1">
                  {activeModalEntry.images.map((src, idx) => {
                    const isActive =
                      idx ===
                      Math.min(
                        imageModalState.activeIndex || 0,
                        activeModalEntry.images.length - 1
                      );
                    return (
                      <div key={`modal-thumb-${idx}`} className="relative shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setImageModalState((prev) =>
                              prev ? { ...prev, activeIndex: idx } : prev
                            )
                          }
                          className={`w-14 h-14 rounded-lg overflow-hidden border-2 transition cursor-pointer ${
                            isActive
                              ? 'border-[#084E92]'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <img src={src} alt="" className="w-full h-full object-cover" />
                        </button>
                        {!isViewOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveItemImage(activeModalEntry.localKey, idx)
                            }
                            title="Remove image"
                            className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-gray-200 shadow-xs text-gray-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Container>
  );
};

export default PreparationWasteEntry;
