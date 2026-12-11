import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router';
import {
  ArrowLeft,
  Boxes,
  ChevronDown,
  Copy,
  Landmark,
  Package,
  QrCode,
  ScanLine,
  ShieldCheck,
  Wrench,
  Save,
  ImagePlus,
  X,
} from 'lucide-react';
import { QuickAddIcon, findCreatedMasterItem } from '@/components/common/QuickAddIcon';
import AddCategoryModal from '../categories/AddCategoryModal';
import AddSubCategoryModal from '../sub-categories/AddSubCategoryModal';
import ConditionModal from '../conditions/ConditionModal';
import StatusModal from '../status/StatusModal';
import AssetUnitLocationModal from '../asset-location/AssetUnitLocationModal';
import {
  getAssetCategories,
  getSubCategoriesByCategory,
  getActiveSubCategories,
  getActiveAssetTypes,
  getActiveAssetBrands,
  createAsset,
  updateAsset,
  getActiveConditions,
  getActiveStatuses,
  createCondition,
  createStatus,
  getOrganizationByType,
  getAssetUnitLocationsByOrganization,
  createAssignAsset,
  updateAssignAsset,
  getAssetById,
  getAllAssignAssets,
  getHrmsUsersPaginated,
  getAllDepartmentMaster,
} from '@/services/apiServices';
import { OrgTypes } from '@/constants/orgTypes';

const CUSTODIAN_TYPE_OPTIONS = [
  { value: 'USER', label: 'Individual' },
  { value: 'DEPT', label: 'Department' },
];
import { useOrgScope } from '@/hooks/useOrgScope';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import AddAssetTypeModal from '../assets-type/AddAssetTypeModal';
import AddAssetBrandModal from '../asset-brand/AddAssetBrandModal';
import { notify } from "@/utils/toast";
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import SearchableSelect from '../../../utils/SearchableSelect';
import { Container } from "@/components/common/container";
import { PageHeader } from "@/components/common/PageHeader";

const inputCls =
  'w-full border border-gray-200 rounded-lg px-3.5 py-2.5 text-sm text-gray-800 bg-white ' +
  'placeholder-gray-400 outline-none transition focus:border-blue-400 focus:ring-1 focus:ring-blue-300 hover:border-gray-300';

const errorInputCls =
  'w-full border border-red-400 rounded-lg px-3.5 py-2.5 text-sm text-gray-800 bg-white ' +
  'placeholder-gray-400 outline-none transition focus:border-red-400 focus:ring-1 focus:ring-red-300';

const frequencyOptions = [
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
];

const Label = ({ children, required, hint, className = "mb-1.5" }) => (
  <label className={`flex items-center gap-1 text-sm font-medium text-gray-700 ${className}`}>
    {children}
    {required && <span className="text-red-500">*</span>}
    {hint && (
      <span className="w-3.5 h-3.5 rounded-full border border-gray-300 text-[9px] leading-3.25 text-gray-400 text-center font-semibold">
        i
      </span>
    )}
  </label>
);

const MiniLabel = ({ children }) => (
  <label className="block text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">
    {children}
  </label>
);

const ErrorText = ({ message }) =>
  message ? <p className="text-xs text-red-500 mt-1">{message}</p> : null;

const Toggle = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex items-center gap-2 cursor-pointer bg-transparent border-0 p-0 select-none"
  >
    <span
      className={`relative inline-flex w-9 h-5 rounded-full transition-colors duration-200 shrink-0 ${checked ? 'bg-[#084E92]' : 'bg-gray-300'
        }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${checked ? 'translate-x-4' : 'translate-x-0'
          }`}
      />
    </span>
    {label && <span className="text-xs font-medium text-gray-600 whitespace-nowrap">{label}</span>}
  </button>
);

const SectionCard = ({ children, className = '' }) => (
  <div className={`bg-white rounded-2xl border border-gray-100 shadow-sm ${className}`}>
    {children}
  </div>
);

const SectionHeader = ({ icon: Icon, title, subtitle, open, onToggle }) => (
  <div
    className="flex items-center gap-3 px-6 py-4 border-b border-gray-100 cursor-pointer select-none"
    onClick={onToggle}
  >
    <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center text-blue-500 shrink-0">
      <Icon className="w-4 h-4" />
    </div>
    <div className="flex-1">
      <h2 className="text-sm font-bold text-gray-800 leading-none">{title}</h2>
      {subtitle && <p className="text-xs text-gray-400 mt-1">{subtitle}</p>}
    </div>
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition cursor-pointer bg-white"
    >
      <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
    </button>
  </div>
);

const SubHeading = ({ icon: Icon, title }) => (
  <div className="flex items-center gap-2 pt-1">
    <Icon className="w-3.5 h-3.5 text-blue-500" />
    <h3 className="text-xs font-bold uppercase tracking-wide text-gray-500">{title}</h3>
  </div>
);


const CodeBox = ({ label, icon: Icon, actions, qrUrl }) => (
  <div>
    <Label>{label}</Label>

    <div className="w-full border border-gray-200 rounded-lg p-3 bg-gray-50/60">
      <div className="flex items-center gap-4">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt="QR Code"
            className="w-16 h-16 rounded border border-gray-200 bg-white p-1"
          />
        ) : (
          <div className="w-16 h-16 rounded border border-gray-200 bg-white flex items-center justify-center">
            <Icon className="w-6 h-6 text-gray-400" />
          </div>
        )}

        <div className="flex flex-col gap-2">
          {actions.map(({ label: a, icon: AIcon, onClick }) => (
            <button
              key={a}
              type="button"
              onClick={onClick}
              className="flex items-center gap-1 text-[#084E92] text-sm font-medium hover:underline cursor-pointer"
            >
              <AIcon className="w-4 h-4" />
              {a}
            </button>
          ))}
        </div>
      </div>
    </div>
  </div>
);

const ImageUpload = ({ value, onChange }) => {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = React.useRef(null);

  const handleFiles = (files) => {
    const file = files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return;
    if (file.size > 5 * 1024 * 1024) return;
    onChange(file);
  };

  const previewUrl =
    value instanceof File
      ? URL.createObjectURL(value)
      : value || null;

  if (previewUrl) {
    return (
      <div>
        <Label>Asset Image</Label>
        <div className="relative w-fit h-30 rounded-lg border border-gray-200 overflow-hidden bg-gray-50">
          <img src={previewUrl} alt="Asset preview" className="w-full h-full object-cover" />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/90 border border-gray-200 flex items-center justify-center text-gray-500 hover:text-red-500 hover:bg-white transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Label>Asset Image</Label>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`w-full h-20 rounded-lg border border-dashed flex flex-col items-center justify-center gap-1.5 cursor-pointer transition ${dragActive ? 'border-blue-400 bg-blue-50/60' : 'border-gray-300 bg-gray-50/40 hover:border-gray-400'
          }`}
      >
        <ImagePlus className="w-4 h-4 text-blue-400" />
        <p className="text-xs text-gray-500 text-center px-2">Click or drag to upload asset photo</p>
        <p className="text-[10px] text-gray-400">PNG, JPG or WEBP (max. 5MB)</p>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>
    </div>
  );
};

// Normalizes list-endpoint responses that may come back as {data:[...]}, {content:[...]}, or [...]
const unwrapList = (res) => {
  const raw = res?.data?.data ?? res?.data?.content ?? res?.data ?? [];
  return Array.isArray(raw) ? raw : [];
};

// <input type="date"> gives "yyyy-mm-dd"; backend expects "dd/mm/yyyy". Returns null for empty/invalid input.
const toDDMMYYYY = (dateStr) => {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-');
  if (!year || !month || !day) return null;
  return `${day}/${month}/${year}`;
};
const toInputDate = (dateStr) => {
  if (!dateStr) return '';
  if (dateStr.includes('-')) return dateStr;
  const [day, month, year] = dateStr.split('/');

  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
};

const handleQuantityKeyDown = (e) => {
  if (["e", "E", "+", "-", ".", ","].includes(e.key)) {
    e.preventDefault();
  }
};
const AddAsset = () => {
  const { id: assetIdParam } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const fromUnassigned = Boolean(location.state?.fromUnassigned);
  const returnPath = fromUnassigned ? '/unassigned-assets' : '/assets/all-assets';
  const isEditMode = !!assetIdParam;
  const { canAdd, canEdit, canView } = usePagePermissions('Assets');

  const [openSections, setOpenSections] = useState({
    identification: true,
    product: true,
    status: true,
    assignment: true,
  });
  const toggleSection = (s) => setOpenSections((p) => ({ ...p, [s]: !p[s] }));

  const [amcActive, setAmcActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [existingAssignmentId, setExistingAssignmentId] = useState(null);

  // ---- Validation ----
  const [errors, setErrors] = useState({});

  // ---- Dynamic dropdown data ----
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);

  const [subCategories, setSubCategories] = useState([]);
  const [subCategoriesLoading, setSubCategoriesLoading] = useState(true);

  const [assetTypes, setAssetTypes] = useState([]);
  const [assetTypesLoading, setAssetTypesLoading] = useState(true);

  const [assetBrand, setAssetBrand] = useState([]);
  const [assetBrandsLoading, setAssetBrandsLoading] = useState(true);

  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [showAddSubCategoryModal, setShowAddSubCategoryModal] = useState(false);
  const [showAddAssetTypeCategoryModal, setShowAssetTypeCategoryModal] = useState(false);
  const [showAddAssetBrandCategoryModal, setShowAddAssetBrandCategoryModal] = useState(false);
  const [showConditionModal, setShowConditionModal] = useState(false);
  const [conditionForm, setConditionForm] = useState({ name: '', status: 'Active' });
  const [conditionError, setConditionError] = useState(null);
  const [savingCondition, setSavingCondition] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusForm, setStatusForm] = useState({ name: '', description: '', active: true });
  const [statusError, setStatusError] = useState(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);

  const [conditions, setConditions] = useState([]);
  const [conditionsLoading, setConditionsLoading] = useState(true);

  const [statuses, setStatuses] = useState([]);
  const [statusesLoading, setStatusesLoading] = useState(true);

  // ---- Unit & Location assignment scope and options ----
  const { isGroupUser, isCompanyUser, isOutletUser, selfOrg, units: scopedUnits, effectiveOutletId, userCompanyId } = useOrgScope();
  const [units, setUnits] = useState([]);
  const [loadingUnits, setLoadingUnits] = useState(false);
  const [locations, setLocations] = useState([]);
  const [loadingLocations, setLoadingLocations] = useState(false);

  const [originalForm, setOriginalForm] = useState(null);
  const [originalAmcActive, setOriginalAmcActive] = useState(false);

  const [showQrPreview, setShowQrPreview] = useState(false);

  const initialFormState = {
    assetId: '',
    category: '',
    subCategory: '',
    assetType: '',

    itemName: '',
    brand: '',
    modelNumber: '',
    serialNumber: '',
    assetImage: null,
    existingImage: '',

    purchaseDate: '',
    vendor: '',
    invoiceNumber: '',
    purchaseCost: '',
    currentValue: '',
    depreciation: '10',

    warrantyStart: '',
    warrantyEnd: '',
    amcExpiry: '',
    amcProvider: '',

    lastMaintenance: '',
    nextMaintenance: '',
    frequency: '',
    maintenanceCost: '',

    condition: '',
    status: '',
    totalQty: '1',
    availableQty: '1',
    reservedQty: '0',

    unitId: '',
    assetUnitLocationId: '',
    assignQty: '',
    custodianType: 'USER',
    custodianValue: '',
  };

  const [form, setForm] = useState(initialFormState);

  const set = (key, val) => {
    setForm((f) => ({ ...f, [key]: val }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  };

  // Pre-fill asset details and assignment in edit mode
  useEffect(() => {
    if (!isEditMode) return;

    const fetchAsset = async () => {
      try {
        const res = await getAssetById(assetIdParam);
        const asset = res?.data?.data ?? res?.data;

        if (!asset) return;

        if (asset.categoryId) {
          await fetchSubCategories(asset.categoryId);
        }

        const loadedDepreciation =
          asset.depreciationPercentage != null
            ? String(asset.depreciationPercentage)
            : '10';

        let assignUnitId = '';
        let assignLocationId = '';
        let assignQtyVal = '';
        let assignCustodianType = 'USER';
        let assignCustodianVal = '';

        // Fetch existing assignment to autofill unit, location, and quantity
        try {
          const assignRes = await getAllAssignAssets();
          const allAssignments = unwrapList(assignRes);
          const currentAssign = allAssignments.find(
            (a) => Number(a.assetId) === Number(assetIdParam) && a.active !== false
          );

          if (currentAssign) {
            setExistingAssignmentId(currentAssign.id);
            assignUnitId = currentAssign.companiesId ? String(currentAssign.companiesId) : '';
            assignLocationId = currentAssign.assetUnitLocationId ? String(currentAssign.assetUnitLocationId) : '';
            assignQtyVal = currentAssign.quantity != null
              ? String(currentAssign.quantity)
              : currentAssign.qty != null
                ? String(currentAssign.qty)
                : currentAssign.assetItems?.[0]?.qty != null
                  ? String(currentAssign.assetItems[0].qty)
                  : '';
            assignCustodianType = currentAssign.custodianType || (currentAssign.assignToId ? 'USER' : 'USER');
            assignCustodianVal = currentAssign.custodianValue
              ? String(currentAssign.custodianValue)
              : currentAssign.assignToId
                ? String(currentAssign.assignToId)
                : '';
          }
        } catch (assignFetchErr) {
          console.error('Failed to load assignments for autofill:', assignFetchErr);
        }

        const loadedForm = {
          ...initialFormState,

          existingImage:
            Array.isArray(asset.images) && asset.images.length > 0
              ? asset.images[asset.images.length - 1].path
              : Array.isArray(asset.assetImagePaths) && asset.assetImagePaths.length > 0
                ? asset.assetImagePaths[0]
                : '',

          assetId: asset.assetCode || '',

          category: String(asset.categoryId || ''),
          subCategory: String(asset.subCategoryId || ''),
          assetType: String(asset.assetTypeId || ''),

          itemName: asset.itemName || '',
          brand: String(asset.brandName || ''),

          modelNumber: asset.modelNumber || '',
          serialNumber: asset.serialNumber || '',

          purchaseDate: toInputDate(asset.purchaseDate),

          vendor: String(asset.vendorId || ''),
          invoiceNumber: asset.invoiceNumber || '',

          purchaseCost: asset.purchaseCost != null ? String(asset.purchaseCost) : '',
          currentValue: asset.currentValue != null ? String(asset.currentValue) : '',
          depreciation: loadedDepreciation,

          warrantyStart: toInputDate(asset.warrantyStartDate),
          warrantyEnd: toInputDate(asset.warrantyEndDate),

          lastMaintenance: toInputDate(asset.lastMaintenance),
          nextMaintenance: toInputDate(asset.nextMaintenance),

          frequency: asset.maintenanceFrequency || '',
          maintenanceCost: String(asset.maintenanceCost || ''),

          condition: String(asset.conditionId || ''),
          status: String(asset.statusId || ''),

          totalQty: String(asset.totalQuantity || 0),
          availableQty: String(asset.availableQuantity || 0),
          reservedQty: String(asset.reservedQuantity || 0),

          unitId: assignUnitId,
          assetUnitLocationId: assignLocationId,
          assignQty: assignQtyVal,
          custodianType: assignCustodianType,
          custodianValue: assignCustodianVal,
        };

        setForm(loadedForm);
        setOriginalForm(loadedForm);
        setOriginalAmcActive(Boolean(asset.amcActive));
        setAmcActive(Boolean(asset.amcActive));

        set('amcProvider', asset.amcProvider || '');
        set('amcExpiry', toInputDate(asset.amcExpiryDate));
      } catch (err) {
        console.error('Failed to load asset', err);
      }
    };

    fetchAsset();
  }, [assetIdParam, isEditMode]);

  const handleReset = () => {
    if (isEditMode && originalForm) {
      setForm(originalForm);
      setAmcActive(originalAmcActive);
    } else {
      setForm(initialFormState);
      setAmcActive(false);
      if (isOutletUser) {
        const targetUnitId = effectiveOutletId || selfOrg?.id || getOrgIdFromToken();
        if (targetUnitId) {
          set('unitId', String(targetUnitId));
        }
      }
    }
    setErrors({});
  };


  const fetchCategories = async () => {
    setCategoriesLoading(true);
    try {
      const res = await getAssetCategories();
      const allCategories = unwrapList(res);

      const activeCategories = allCategories.filter(
        (category) => category.active === true
      );

      setCategories(activeCategories);
    } catch (err) {
      console.error(err);
    } finally {
      setCategoriesLoading(false);
    }
  };

  const fetchAssetTypes = async () => {
    setAssetTypesLoading(true);
    try {
      const res = await getActiveAssetTypes();
      const activeAssetTypes = unwrapList(res).filter(
        (assetType) => assetType.active === true
      );

      setAssetTypes(activeAssetTypes);
    } catch (err) {
      console.error(err);
    } finally {
      setAssetTypesLoading(false);
    }
  };



  // categoryId = null -> all active sub categories; otherwise scoped to that category
  const fetchSubCategories = async (categoryId) => {
    setSubCategoriesLoading(true);
    try {
      const res = categoryId
        ? await getSubCategoriesByCategory(categoryId)
        : await getActiveSubCategories();
      const allSubCategories = unwrapList(res);

      const activeSubCategories = allSubCategories.filter(
        (subCategory) => subCategory.active === true
      );

      setSubCategories(activeSubCategories);
    } catch (err) {
      console.error(err);
      setSubCategories([]);
    } finally {
      setSubCategoriesLoading(false);
    }
  };

  const fetchAssetBrand = async () => {
    setAssetBrandsLoading(true);
    try {
      const res = await getActiveAssetBrands();
      const activeBrands = unwrapList(res).filter(
        (brand) => brand.active === true
      );

      setAssetBrand(activeBrands);
    } catch (err) {
      console.error(err);
    } finally {
      setAssetBrandsLoading(false);
    }
  };


  const fetchConditions = async () => {
    setConditionsLoading(true);
    try {
      const res = await getActiveConditions();
      const activeConditions = unwrapList(res).filter(
        (condition) => condition.active === true
      );

      setConditions(activeConditions);
      return activeConditions;
    } catch (err) {
      console.error(err);
      return [];
    } finally {
      setConditionsLoading(false);
    }
  };

  const fetchStatuses = async () => {
    setStatusesLoading(true);
    try {
      const res = await getActiveStatuses();
      const activeStatuses = unwrapList(res).filter(
        (status) => status.active === true
      );

      setStatuses(activeStatuses);
      return activeStatuses;
    } catch (err) {
      console.error(err);
      return [];
    } finally {
      setStatusesLoading(false);
    }
  };

  const handleSaveCondition = async () => {
    if (!conditionForm.name.trim()) {
      setConditionError('Condition name is required');
      return;
    }
    setSavingCondition(true);
    setConditionError(null);
    try {
      const payload = {
        name: conditionForm.name.trim(),
        status: conditionForm.status,
        active: conditionForm.status === 'Active',
      };
      const res = await createCondition(payload);
      const created = res?.data?.data ?? res?.data;
      const refreshed = await fetchConditions();
      const matched = findCreatedMasterItem(refreshed, {
        id: created?.id ?? null,
        name: created?.name ?? payload.name,
      });
      if (matched) {
        set('condition', String(matched.id));
        setErrors((prev) => ({ ...prev, condition: undefined }));
      }
      setShowConditionModal(false);
    } catch (err) {
      setConditionError(err?.message || 'Failed to save condition');
      notify.error(err, 'Failed to save condition');
    } finally {
      setSavingCondition(false);
    }
  };

  const handleSaveStatus = async () => {
    if (!statusForm.name.trim()) {
      setStatusError('Status name is required');
      return;
    }
    setSavingStatus(true);
    setStatusError(null);
    try {
      const payload = {
        active: statusForm.active,
        createdBy: Number(getUserIdFromToken() || 1),
        name: statusForm.name.trim(),
        ...(statusForm.description?.trim() ? { description: statusForm.description.trim() } : {}),
      };
      const res = await createStatus(payload);
      const created = res?.data?.data ?? res?.data;
      const refreshed = await fetchStatuses();
      const matched = findCreatedMasterItem(refreshed, {
        id: created?.id ?? null,
        name: created?.name ?? payload.name,
      });
      if (matched) {
        set('status', String(matched.id));
        setErrors((prev) => ({ ...prev, status: undefined }));
      }
      setShowStatusModal(false);
    } catch (err) {
      setStatusError(err?.message || 'Failed to save status');
      notify.error(err, 'Failed to save status');
    } finally {
      setSavingStatus(false);
    }
  };

  useEffect(() => {
    fetchCategories();
    fetchAssetTypes();
    fetchSubCategories(null);
    fetchAssetBrand();
    fetchConditions();
    fetchStatuses();
  }, []);

  const normalizeUnit = (item) => ({
    value: String(item.id),
    label: item.companyNameEnglish || item.name || item.organizationName || `Unit #${item.id}`,
  });

  // Fetch unit list according to role
  useEffect(() => {
    const fetchUnits = async () => {
      if (isOutletUser) {
        const targetUnitId = effectiveOutletId || selfOrg?.id || getOrgIdFromToken();
        if (targetUnitId) {
          set('unitId', String(targetUnitId));
        }
        return;
      }

      setLoadingUnits(true);
      try {
        if (isGroupUser) {
          const res = await getOrganizationByType(OrgTypes.OUTLET);
          const list = unwrapList(res);
          const unitOpts = list.length > 0 ? list.map(normalizeUnit) : (scopedUnits || []).map(normalizeUnit);
          setUnits(unitOpts);
        } else if (isCompanyUser) {
          const mapped = (scopedUnits || []).map(normalizeUnit);
          setUnits(mapped);
          if (mapped.length === 1 && !form.unitId) {
            set('unitId', String(mapped[0].value));
          }
        }
      } catch (err) {
        console.error('Failed to load units:', err);
        setUnits((scopedUnits || []).map(normalizeUnit));
      } finally {
        setLoadingUnits(false);
      }
    };

    fetchUnits();
  }, [isGroupUser, isCompanyUser, isOutletUser, scopedUnits, selfOrg, effectiveOutletId]);

  // Fetch locations under selected unit
  const fetchLocationsForUnit = useCallback(async (unitIdVal) => {
    if (!unitIdVal) {
      setLocations([]);
      return [];
    }

    setLoadingLocations(true);
    try {
      const res = await getAssetUnitLocationsByOrganization(unitIdVal);
      const list = unwrapList(res);
      const mapped = list
        .filter((l) => l.active !== false && l.isActive !== false)
        .map((l) => ({
          value: String(l.id),
          label: l.locationName || l.name || `Location #${l.id}`,
        }));
      setLocations(mapped);
      return mapped;
    } catch (err) {
      console.error('Failed to load locations:', err);
      setLocations([]);
      return [];
    } finally {
      setLoadingLocations(false);
    }
  }, []);

  useEffect(() => {
    fetchLocationsForUnit(form.unitId);
  }, [form.unitId, fetchLocationsForUnit]);

  // ---- HRMS Users & Departments for Custodian ----
  const [hrmsUsers, setHrmsUsers] = useState([]);
  const [userPage, setUserPage] = useState(0);
  const [hasMoreUsers, setHasMoreUsers] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingUsersMore, setLoadingUsersMore] = useState(false);
  const userPageRef = useRef(0);
  const hasMoreUsersRef = useRef(true);
  const loadingUsersMoreRef = useRef(false);

  const [departments, setDepartments] = useState([]);
  const [loadingDepartments, setLoadingDepartments] = useState(false);

  const fetchDepartments = async () => {
    try {
      setLoadingDepartments(true);
      const res = await getAllDepartmentMaster();
      const raw = res?.data?.data ?? res?.data;
      const list = Array.isArray(raw?.['Department Details'])
        ? raw['Department Details']
        : Array.isArray(raw?.departmentDetails)
          ? raw.departmentDetails
          : Array.isArray(raw)
            ? raw
            : Array.isArray(raw?.content)
              ? raw.content
              : Array.isArray(res?.data)
                ? res.data
                : [];
      setDepartments(list);
    } catch (err) {
      console.error('Failed to load departments:', err);
    } finally {
      setLoadingDepartments(false);
    }
  };

  useEffect(() => {
    if (form.custodianType === 'DEPT') {
      fetchDepartments();
    }
  }, [form.custodianType]);

  const fetchUsersPage = async (pageToFetch = 0, isInitial = false) => {
    if (loadingUsersMoreRef.current) return;
    try {
      if (isInitial) {
        setLoadingUsers(true);
      } else {
        loadingUsersMoreRef.current = true;
        setLoadingUsersMore(true);
      }

      const params = {
        page: pageToFetch,
        pageSize: 20,
        size: 20,
      };
      if (userCompanyId || selfOrg?.id) {
        params.companyId = Number(userCompanyId || selfOrg?.id);
      }
      if (form.unitId) {
        params.outletId = Number(form.unitId);
      }

      const res = await getHrmsUsersPaginated(params);
      const raw = res?.data?.data ?? res?.data;
      const content = Array.isArray(raw?.content)
        ? raw.content
        : Array.isArray(raw)
          ? raw
          : Array.isArray(res?.data?.content)
            ? res.data.content
            : [];
      const isLast = raw?.last ?? (content.length < 20);

      setHrmsUsers((prev) => {
        if (pageToFetch === 0) {
          return content;
        }
        const existingIds = new Set(prev.map((u) => String(u.id)));
        const newItems = content.filter((u) => !existingIds.has(String(u.id)));
        return [...prev, ...newItems];
      });

      userPageRef.current = pageToFetch;
      setUserPage(pageToFetch);
      hasMoreUsersRef.current = !isLast;
      setHasMoreUsers(!isLast);
    } catch (err) {
      console.error('Failed to load HRMS users:', err);
    } finally {
      if (isInitial) setLoadingUsers(false);
      loadingUsersMoreRef.current = false;
      setLoadingUsersMore(false);
    }
  };

  useEffect(() => {
    if (form.custodianType === 'USER') {
      userPageRef.current = 0;
      hasMoreUsersRef.current = true;
      fetchUsersPage(0, true);
    }
  }, [form.custodianType, form.unitId, userCompanyId, selfOrg]);

  const handleLoadMoreUsers = useCallback(() => {
    if (hasMoreUsersRef.current && !loadingUsersMoreRef.current) {
      fetchUsersPage(userPageRef.current + 1, false);
    }
  }, [form.unitId, userCompanyId, selfOrg]);

  const userOptions = useMemo(() => {
    return (hrmsUsers || []).map((u) => {
      const name =
        u.empname ||
        u.empName ||
        u.fullName ||
        [u.firstName, u.lastName].filter(Boolean).join(' ') ||
        u.name ||
        u.userName ||
        u.email ||
        `User #${u.id}`;
      const code = u.empcode || u.empCode || u.employeeCode || u.code || '';
      const designation = u.designationName || u.designation || u.departmentName || '';
      const nameWithCode = code ? `${name} - ${code}` : name;
      return {
        value: String(u.id),
        label: designation ? `${nameWithCode} (${designation})` : nameWithCode,
      };
    });
  }, [hrmsUsers]);

  const departmentOptions = useMemo(() => {
    return (departments || []).map((d) => {
      const name = d.name || d.departmentName || d.deptName || `Department #${d.id}`;
      const code = d.departmentCode || d.shortCode || '';
      return {
        value: String(d.id),
        label: code ? `${name} (${code})` : name,
      };
    });
  }, [departments]);

  const qrAssetCode = form.assetId;
  const qrUrl = qrAssetCode
    ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrAssetCode)}`
    : null;

  const handleCategoryChange = (e) => {
    const value = e.target.value;
    set('category', value);
    set('subCategory', '');
    fetchSubCategories(value || null);
  };

  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));
  const subCategoryOptions = subCategories.map((c) => ({ value: c.id, label: c.name }));
  const assetTypeOptions = assetTypes.map((c) => ({ value: c.id, label: c.name }));
  const assetBrandOptions = assetBrand.map((c) => ({ value: c.id, label: c.name }));
  const conditionOptions = conditions.map((c) => ({ value: c.id, label: c.name }));
  const statusOptions = statuses.map((c) => ({ value: c.id, label: c.name }));

  const buildAssetPayload = () => ({
    categoryId: form.category,
    subCategoryId: form.subCategory,
    assetTypeId: form.assetType,
    itemName: form.itemName,
    brandName: assetBrand.find((b) => String(b.id) === String(form.brand))?.id || 'dd',
    modelNumber: form.modelNumber,
    serialNumber: form.serialNumber,
    purchaseDate: toDDMMYYYY(form.purchaseDate),
    vendorId: 0,
    invoiceNumber: form.invoiceNumber,
    purchaseCost: form.purchaseCost ? Number(form.purchaseCost) : null,
    currentValue: form.currentValue ? Number(form.currentValue) : null,
    depreciationPercentage: form.depreciation ? Number(form.depreciation) : null,
    warrantyStartDate: toDDMMYYYY(form.warrantyStart),
    warrantyEndDate: toDDMMYYYY(form.warrantyEnd),
    amcActive,
    amcExpiryDate: amcActive ? toDDMMYYYY(form.amcExpiry) : null,
    amcProvider: amcActive ? form.amcProvider : null,
    lastMaintenance: toDDMMYYYY(form.lastMaintenance),
    nextMaintenance: toDDMMYYYY(form.nextMaintenance),
    maintenanceFrequency: form.frequency || null,
    maintenanceCost: form.maintenanceCost ? Number(form.maintenanceCost) : null,
    conditionId: form.condition || null,
    statusId: form.status || null,
    totalQuantity: form.totalQty ? Number(form.totalQty) : null,
    availableQuantity: form.availableQty !== "" ? Number(form.availableQty) : null,
    reservedQuantity: form.reservedQty !== "" ? Number(form.reservedQty) : null,
  });
  const handleQuantityChange = (key, value) => {
    setForm((prev) => {
      const updated = {
        ...prev,
        [key]: value,
      };

      const total = Number(updated.totalQty || 0);
      const available = Number(updated.availableQty || 0);

      if (key === "availableQty" && value !== "" && available > total) {
        return prev;
      }

      updated.reservedQty = String(
        Math.max(total - available, 0)
      );

      return updated;
    });

    setErrors((prev) =>
      prev[key] ? { ...prev, [key]: undefined } : prev
    );
  };


  const calculateCurrentValue = (purchaseDate, purchaseCost, depreciation) => {
    if (!purchaseDate || !purchaseCost || !depreciation) {
      return '';
    }

    const purchase = new Date(purchaseDate);
    const today = new Date();

    if (Number.isNaN(purchase.getTime())) {
      return '';
    }

    const cost = Number(purchaseCost);
    const depreciationRate = Number(depreciation);

    if (cost <= 0 || depreciationRate < 0) {
      return '';
    }

    // Calculate completed years
    let years = today.getFullYear() - purchase.getFullYear();

    const anniversaryNotReached =
      today.getMonth() < purchase.getMonth() ||
      (
        today.getMonth() === purchase.getMonth() &&
        today.getDate() < purchase.getDate()
      );

    if (anniversaryNotReached) {
      years--;
    }

    years = Math.max(years, 0);

    const accumulatedDepreciation =
      cost * (depreciationRate / 100) * years;

    const currentValue = Math.max(
      cost - accumulatedDepreciation,
      0
    );

    return currentValue.toFixed(2);
  };

  const handleAssetValueChange = (key, value) => {
    setForm((prev) => {
      const updated = {
        ...prev,
        [key]: value,
      };

      updated.currentValue = calculateCurrentValue(
        updated.purchaseDate,
        updated.purchaseCost,
        updated.depreciation
      );

      return updated;
    });

    setErrors((prev) =>
      prev[key] ? { ...prev, [key]: undefined } : prev
    );
  };
  // Central validation — required fields + basic numeric sanity checks.
  const validate = () => {
    const e = {};

    if (!form.category) e.category = 'Category is required';
    if (!form.subCategory) e.subCategory = 'Sub category is required';
    if (!form.assetType) e.assetType = 'Asset type is required';
    if (!form.condition) e.condition = 'Condition is required';
    if (!form.status) e.status = 'Status is required';

    if (!form.itemName.trim()) e.itemName = 'Item name is required';
    if (!form.depreciation) e.depreciation = 'Depreciation required';
    if (form.totalQty === '' || isNaN(Number(form.totalQty)) || Number(form.totalQty) < 0)
      e.totalQty = 'Total quantity must be positive';
    if (form.availableQty === '' || isNaN(Number(form.availableQty)) || Number(form.availableQty) < 0)
      e.availableQty = 'Available quantity must be positive';

    if (amcActive && !form.amcExpiry) e.amcExpiry = 'AMC expiry date is required when AMC is active';

    // Quantity validation: assignQty must not exceed availableQty
    if (form.unitId || form.custodianValue) {
      const assign = Number(form.assignQty || form.availableQty || 1);
      const avail = Number(form.availableQty || 0);

      if (assign <= 0) {
        e.assignQty = 'Assign quantity must be greater than 0';
      } else if (assign > avail) {
        e.assignQty = `Cannot assign more than available quantity (${avail})`;
      }
    }

    return e;
  };

  const focusFirstError = (errs) => {
    const firstKey = Object.keys(errs)[0];
    if (!firstKey) return;
    const el = document.querySelector(`[name="${firstKey}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus?.();
  };

  const handleSaveAsset = async () => {
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      focusFirstError(errs);
      notify.warning('Please fill all required fields');
      return;
    }

    try {
      setSaving(true);

      const fd = new FormData();
      fd.append(
        'assetData',
        new Blob([JSON.stringify(buildAssetPayload())], { type: 'application/json' })
      );
      if (form.assetImage) {
        fd.append('assetImages', form.assetImage);
      }

      let res;

      if (isEditMode) {
        res = await updateAsset(assetIdParam, fd);
      } else {
        res = await createAsset(fd);
      }
      if (res?.status === 200 || res?.status === 201) {
        const createdAssetId = res?.data?.data?.id || res?.data?.id || assetIdParam;

        // 3. Handle Assignment if Unit or Custodian is selected
        if ((form.unitId || form.custodianValue) && createdAssetId) {
          try {
            const assignQtyVal = form.assignQty ? Number(form.assignQty) : Number(form.availableQty || 1);
            const selectedType = assetTypes.find((t) => String(t.id) === String(form.assetType));
            const assignPayload = {
              active: true,
              assetId: Number(createdAssetId),
              assetItems: [
                {
                  assetId: Number(createdAssetId),
                  qty: assignQtyVal,
                },
              ],
              assetType: selectedType?.name || (form.custodianType === 'DEPT' ? 'company_outlet' : 'individual'),
              companiesId: Number(form.unitId || userCompanyId || selfOrg?.id || 0),
              assetUnitLocationId: form.assetUnitLocationId ? Number(form.assetUnitLocationId) : 0,
              custodianType: form.custodianValue ? form.custodianType : null,
              custodianValue: form.custodianValue ? Number(form.custodianValue) : 0,
              remarks: 'Assigned during asset registration',
              subOutletId: 0,
            };

            // Updates if assignment already exists, otherwise creates
            if (isEditMode && existingAssignmentId) {
              await updateAssignAsset({
                id: existingAssignmentId,
                ...assignPayload,
              });
            } else {
              await createAssignAsset(assignPayload);
            }
          } catch (assignErr) {
            console.error('Failed to assign/update asset unit location:', assignErr);
            notify.error(assignErr, 'Asset saved, but failed to assign to unit location');
          }
        }

        setForm(initialFormState);
        setAmcActive(false);
        setErrors({});
        navigate(returnPath);
      }
    } catch (err) {
      notify.error(err, 'Failed to save asset')
    } finally {
      setSaving(false);
    }
  };

  if (!canView || (isEditMode ? !canEdit : !canAdd)) {
    return <AccessDenied pageTitle={isEditMode ? 'Edit Asset' : 'Asset Registration'} />;
  }

  return (
    <Container>
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title={isEditMode ? 'Edit Asset' : 'Asset Registration'}
          description=""
          actions={
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate(returnPath)}
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0"
              >
                <ArrowLeft className="w-4 h-4" />
                {fromUnassigned ? 'Back to Unassigned Assets' : 'Back to Assets'}
              </button>
              <button
                type="button"
                onClick={handleSaveAsset}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-white bg-[#084E92] text-sm font-semibold border-0 cursor-pointer transition shrink-0"
              >
                <Save className="w-4 h-4" />
                {saving
                  ? 'Saving...'
                  : isEditMode
                    ? 'Update Asset'
                    : 'Save Asset'}
              </button>
            </div>
          }
        />

        <SectionCard className="mt-4">
          <SectionHeader
            icon={Package}
            title="Asset Identification & Classification"
            subtitle=""
            open={openSections.identification}
            onToggle={() => toggleSection('identification')}
          />
          {openSections.identification && (
            <div className="px-6 py-6 space-y-5">
              {isEditMode && (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <Label>Asset ID</Label>
                    <div className="relative">
                      <input
                        value={form.assetId}
                        disabled
                        className={`${inputCls} bg-gray-50 text-gray-400 cursor-not-allowed pr-9`}
                      />
                      <Copy className="w-3.5 h-3.5 text-gray-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <CodeBox
                    label="QR Code"
                    icon={QrCode}
                    qrUrl={qrUrl}
                    actions={[
                      {
                        label: 'Preview',
                        icon: ScanLine,
                        onClick: () => setShowQrPreview(true),
                      },
                    ]}
                  />
                </div>
              )}

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="flex flex-col justify-end">
                  <div className="flex items-center gap-2 justify-between mb-1.5">
                    <Label required className="mb-0">Category</Label>
                    <QuickAddIcon
                      title="Add Category"
                      onClick={() => setShowAddCategoryModal(true)}
                    />
                  </div>
                  <SearchableSelect
                    name="category"
                    value={form.category}
                    onChange={handleCategoryChange}
                    placeholder={categoriesLoading ? 'Loading categories...' : 'Select category'}
                    options={categoryOptions}
                    disabled={categoriesLoading}
                    hasError={!!errors.category}
                  />
                  <ErrorText message={errors.category} />
                </div>

                <div className="flex flex-col justify-end">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Label required className="mb-0">Sub Category</Label>
                    <QuickAddIcon
                      title="Add Sub Category"
                      onClick={() => setShowAddSubCategoryModal(true)}
                    />
                  </div>
                  <SearchableSelect
                    name="subCategory"
                    value={form.subCategory}
                    onChange={(e) => set('subCategory', e.target.value)}
                    placeholder={subCategoriesLoading ? 'Loading sub categories...' : 'Select sub category'}
                    options={subCategoryOptions}
                    disabled={subCategoriesLoading}
                    hasError={!!errors.subCategory}
                  />
                  <ErrorText message={errors.subCategory} />
                </div>

                <div className="flex flex-col justify-end">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Label required className="mb-0">Asset Type</Label>
                    <QuickAddIcon
                      title="Add Asset Type"
                      onClick={() => setShowAssetTypeCategoryModal(true)}
                    />
                  </div>
                  <SearchableSelect
                    name="assetType"
                    value={form.assetType}
                    onChange={(e) => set('assetType', e.target.value)}
                    placeholder={assetTypesLoading ? 'Loading asset types...' : 'Select asset type'}
                    options={assetTypeOptions}
                    disabled={assetTypesLoading}
                    hasError={!!errors.assetType}
                  />
                  <ErrorText message={errors.assetType} />
                </div>
              </div>
            </div>
          )}
        </SectionCard>

        {/* Product Information — item, purchase, warranty/AMC, maintenance */}
        <SectionCard className="mt-4">
          <SectionHeader
            icon={Boxes}
            title="Product Information"
            subtitle=""
            open={openSections.product}
            onToggle={() => toggleSection('product')}
          />
          {openSections.product && (
            <div className="px-6 py-6 space-y-6">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <Label required>Item Name</Label>
                  </div>
                  <input
                    name="itemName"
                    value={form.itemName}
                    onChange={(e) => set('itemName', e.target.value)}
                    placeholder="e.g. Commercial Freezer 400L"
                    className={errors.itemName ? errorInputCls : inputCls}
                  />
                  <ErrorText message={errors.itemName} />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Label className="mb-0">Brand</Label>
                    <QuickAddIcon
                      title="Add Asset Brand"
                      onClick={() => setShowAddAssetBrandCategoryModal(true)}
                    />
                  </div>
                  <SearchableSelect
                    name="brand"
                    value={form.brand}
                    onChange={(e) => set('brand', e.target.value)}
                    placeholder={assetBrandsLoading ? 'Loading asset brands...' : 'Select asset brand'}
                    options={assetBrandOptions}
                    disabled={assetBrandsLoading}
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label>Model Number</Label>
                  <input
                    value={form.modelNumber}
                    onChange={(e) => set('modelNumber', e.target.value)}
                    placeholder="SM-FZ-400-X"
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label>Serial Number</Label>
                  <input
                    value={form.serialNumber}
                    onChange={(e) => set('serialNumber', e.target.value)}
                    placeholder="SN-2938475610"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <ImageUpload
                  value={form.assetImage || form.existingImage}
                  onChange={(file) => {
                    set('assetImage', file);
                    set('existingImage', '');
                  }}
                />
              </div>

              <div className="border-t border-gray-100 pt-5 space-y-5">
                <SubHeading icon={Landmark} title="Purchase Information" />
                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <Label>Purchase Date</Label>
                    <input
                      type="date"
                      value={form.purchaseDate}
                      onChange={(e) => handleAssetValueChange("purchaseDate", e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label>Invoice Number</Label>
                    <input
                      value={form.invoiceNumber}
                      onChange={(e) => set('invoiceNumber', e.target.value)}
                      placeholder="INV-2023-001"
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <Label>Purchase Cost (₹)</Label>
                    <input
                      type='number'
                      name="purchaseCost"
                      value={form.purchaseCost}
                      onChange={(e) => handleAssetValueChange("purchaseCost", e.target.value)}
                      placeholder="55000"
                      onWheel={(e) => e.currentTarget.blur()}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label>Current Value (₹)</Label>
                    <input
                      type='number'
                      name="currentValue"
                      value={form.currentValue}
                      readOnly
                      placeholder="48500"
                      className={`${inputCls} bg-gray-50 text-gray-500 cursor-not-allowed`}
                    />
                  </div>
                  <div>
                    <Label required>Depreciation % (p.a.)</Label>
                    <input
                      type='number'
                      name="depreciation"
                      value={form.depreciation ?? ""}
                      onWheel={(e) => e.currentTarget.blur()}
                      onChange={(e) => handleAssetValueChange("depreciation", e.target.value)}
                      placeholder="10"
                      className={inputCls}
                    />
                    <ErrorText message={errors.depreciation} />
                  </div>
                </div>

                {(form.currentValue || form.purchaseCost) && (
                  <div className="flex items-center gap-2 bg-blue-50/60 border border-blue-100 rounded-lg px-4 py-3">
                    <Landmark className="w-4 h-4 text-blue-500" />
                    <span className="text-sm text-gray-600">Current Value after Depreciation:</span>
                    <span className="text-sm font-bold text-[#084E92] ml-auto">
                      ₹{form.currentValue || '0'}
                    </span>
                  </div>
                )}
              </div>

              <div className="border-t border-gray-100 pt-5 space-y-4">
                <SubHeading icon={ShieldCheck} title="Warranty & AMC" />

                <div className="border border-gray-200 rounded-xl px-6 py-5 grid sm:grid-cols-2 gap-x-10 gap-y-5">
                  {/* Manufacturer warranty */}
                  <div className="space-y-3">
                    <h4 className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                      Manufacturer Warranty
                    </h4>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <MiniLabel>Start Date</MiniLabel>
                        <input
                          type="date"
                          value={form.warrantyStart}
                          onChange={(e) => set('warrantyStart', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <MiniLabel>End Date</MiniLabel>
                        <input
                          type="date"
                          value={form.warrantyEnd}
                          onChange={(e) => set('warrantyEnd', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>

                  {/* AMC coverage */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[11px] font-bold uppercase tracking-wide text-gray-500">AMC Coverage</h4>
                      <Toggle
                        checked={amcActive}
                        onChange={(val) => {
                          setAmcActive(val);
                          setErrors((prev) => ({ ...prev, amcExpiry: undefined }));
                        }}
                        label={amcActive ? 'AMC Active' : 'AMC Inactive'}
                      />
                    </div>

                    {amcActive ? (
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <MiniLabel>AMC Expiry</MiniLabel>
                          <input
                            name="amcExpiry"
                            type="date"
                            value={form.amcExpiry}
                            onChange={(e) => set('amcExpiry', e.target.value)}
                            className={errors.amcExpiry ? errorInputCls : inputCls}
                          />
                          <ErrorText message={errors.amcExpiry} />
                        </div>
                        <div>
                          <MiniLabel>Provider</MiniLabel>
                          <input
                            value={form.amcProvider}
                            onChange={(e) => set('amcProvider', e.target.value)}
                            placeholder="KitchenCare Pro"
                            className={inputCls}
                          />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 pt-1.5">Turn on AMC Coverage to add expiry and provider.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="border-t border-gray-100 pt-5 space-y-5">
                <SubHeading icon={Wrench} title="Maintenance Info" />
                <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <Label>Last Maintenance</Label>
                    <input
                      type="date"
                      value={form.lastMaintenance}
                      onChange={(e) => set('lastMaintenance', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label>Next Maintenance</Label>
                    <input
                      type="date"
                      value={form.nextMaintenance}
                      onChange={(e) => set('nextMaintenance', e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label>Frequency</Label>
                    <SearchableSelect
                      name="frequency"
                      value={form.frequency}
                      onChange={(e) => set('frequency', e.target.value)}
                      placeholder="Select frequency"
                      options={frequencyOptions}
                    />
                  </div>
                  <div>
                    <Label>Maintenance Cost (₹)</Label>
                    <input
                      type='number'
                      name="maintenanceCost"
                      value={form.maintenanceCost}
                      onChange={(e) => set('maintenanceCost', e.target.value)}
                      placeholder="2500"
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={handleQuantityKeyDown}
                      className={errors.maintenanceCost ? errorInputCls : inputCls}
                    />
                    <ErrorText message={errors.maintenanceCost} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </SectionCard>

        {/* Asset Status */}
        <SectionCard className="mt-4">
          <SectionHeader
            icon={Boxes}
            title="Asset Status"
            open={openSections.status}
            onToggle={() => toggleSection('status')}
          />
          {openSections.status && (
            <div className="px-6 py-6">
              <div className="grid lg:grid-cols-5 md:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Label required className="mb-0">Condition</Label>
                    <QuickAddIcon
                      title="Add Condition"
                      onClick={() => {
                        setConditionForm({ name: '', status: 'Active' });
                        setConditionError(null);
                        setShowConditionModal(true);
                      }}
                    />
                  </div>
                  <SearchableSelect
                    value={form.condition}
                    onChange={(e) => set('condition', e.target.value)}
                    placeholder={conditionsLoading ? 'Loading conditions...' : 'Select condition'}
                    options={conditionOptions}
                    disabled={conditionsLoading}
                    hasError={!!errors.condition}
                  />
                  <ErrorText message={errors.condition} />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Label required className="mb-0">Status</Label>
                    <QuickAddIcon
                      title="Add Status"
                      onClick={() => {
                        setStatusForm({ name: '', description: '', active: true });
                        setStatusError(null);
                        setShowStatusModal(true);
                      }}
                    />
                  </div>
                  <SearchableSelect
                    value={form.status}
                    onChange={(e) => set('status', e.target.value)}
                    placeholder={statusesLoading ? 'Loading statuses...' : 'Select status'}
                    options={statusOptions}
                    disabled={statusesLoading}
                    hasError={!!errors.status}
                  />
                  <ErrorText message={errors.status} />
                </div>
                <div>
                  <Label>Total Quantity</Label>
                  <input
                    type='number'
                    name="totalQty"
                    min="1"
                    step="1"
                    value={form.totalQty}
                    onChange={(e) => handleQuantityChange("totalQty", e.target.value)}
                    onKeyDown={handleQuantityKeyDown}
                    onWheel={(e) => e.currentTarget.blur()}
                    className={errors.totalQty ? errorInputCls : inputCls}
                  />
                  <ErrorText message={errors.totalQty} />
                </div>
                <div>
                  <Label>Available Qty</Label>
                  <input
                    type='number'
                    name="availableQty"
                    min="0"
                    step="1"
                    value={form.availableQty}
                    onChange={(e) => handleQuantityChange("availableQty", e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    onKeyDown={handleQuantityKeyDown}
                    className={`${errors.availableQty ? errorInputCls : inputCls} bg-gray-50 text-gray-400`}
                  />
                  <ErrorText message={errors.availableQty} />
                </div>
                <div>
                  <Label>Reserved Qty</Label>
                  <input
                    type='number'
                    name="reservedQty"
                    value={form.reservedQty}
                    readOnly
                    className={`${inputCls} bg-gray-50 text-gray-400 cursor-not-allowed`}
                    onWheel={(e) => e.currentTarget.blur()}
                  />
                </div>
              </div>
            </div>
          )}
        </SectionCard>

        {/* Unit & Location Assignment (Optional) */}
        <SectionCard className="mt-4">
          <SectionHeader
            icon={Landmark}
            title="Unit & Location Assignment"
            subtitle="Optionally assign this asset to a unit and location immediately upon creation."
            open={openSections.assignment}
            onToggle={() => toggleSection('assignment')}
          />
          {openSections.assignment && (
            <div className="px-6 py-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

                {/* Unit / Outlet Dropdown - Shown ONLY for Group and Company Users */}
                {!isOutletUser && (
                  <div>
                    <Label>Unit</Label>
                    <SearchableSelect
                      name="unitId"
                      value={form.unitId}
                      onChange={(e) => {
                        set('unitId', e.target.value);
                        set('assetUnitLocationId', '');
                        if (form.custodianType === 'USER') {
                          set('custodianValue', '');
                        }
                      }}
                      placeholder={loadingUnits ? 'Loading units...' : 'Select unit (Optional)'}
                      options={units}
                      disabled={loadingUnits}
                      isClearable={true}
                    />
                  </div>
                )}

                {/* Location Dropdown */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Label className="mb-0">Location</Label>
                    <QuickAddIcon
                      title="Add Unit Location"
                      onClick={() => setShowLocationModal(true)}
                    />
                  </div>
                  <SearchableSelect
                    name="assetUnitLocationId"
                    value={form.assetUnitLocationId}
                    onChange={(e) => set('assetUnitLocationId', e.target.value)}
                    placeholder={
                      !form.unitId
                        ? 'Select Unit first'
                        : loadingLocations
                          ? 'Loading locations...'
                          : 'Select location (Optional)'
                    }
                    options={locations}
                    disabled={!form.unitId || loadingLocations}
                    isClearable={true}
                  />
                </div>

                {/* Assign Quantity */}
                <div>
                  <Label>Assign Quantity</Label>
                  <input
                    type="number"
                    name="assignQty"
                    min="1"
                    step="1"
                    disabled={!form.unitId && !form.custodianValue}
                    placeholder={form.unitId || form.custodianValue ? `Default (${form.availableQty || 1})` : 'Select unit or custodian first'}
                    value={form.assignQty}
                    onChange={(e) => set('assignQty', e.target.value)}
                    onKeyDown={handleQuantityKeyDown}
                    onWheel={(e) => e.currentTarget.blur()}
                    className={`${errors.assignQty ? errorInputCls : inputCls} ${!form.unitId && !form.custodianValue ? 'bg-gray-50 text-gray-400 cursor-not-allowed' : ''
                      }`}
                  />
                  <ErrorText message={errors.assignQty} />
                </div>

                {/* Custodian Type */}
                <div>
                  <Label>Custodian Type</Label>
                  <SearchableSelect
                    name="custodianType"
                    value={form.custodianType}
                    onChange={(e) => {
                      set('custodianType', e.target.value);
                      set('custodianValue', '');
                    }}
                    placeholder="Select Custodian Type"
                    options={CUSTODIAN_TYPE_OPTIONS}
                    isClearable={false}
                  />
                </div>

                {/* Custodian Dropdown */}
                <div>
                  <Label>
                    {form.custodianType === 'DEPT' ? 'Custodian (Department)' : 'Custodian (User)'}
                  </Label>
                  {form.custodianType === 'DEPT' ? (
                    <SearchableSelect
                      name="custodianValue"
                      value={form.custodianValue}
                      onChange={(e) => set('custodianValue', e.target.value)}
                      placeholder={loadingDepartments ? 'Loading departments...' : 'Select department (Optional)'}
                      options={departmentOptions}
                      disabled={loadingDepartments}
                      isClearable={true}
                    />
                  ) : (
                    <SearchableSelect
                      name="custodianValue"
                      value={form.custodianValue}
                      onChange={(e) => set('custodianValue', e.target.value)}
                      placeholder={
                        loadingUsers && userOptions.length === 0
                          ? 'Loading users...'
                          : 'Select user (Optional)'
                      }
                      options={userOptions}
                      hasMore={hasMoreUsers}
                      loadingMore={loadingUsersMore}
                      onLoadMore={handleLoadMoreUsers}
                      disabled={loadingUsers && userOptions.length === 0}
                      isClearable={true}
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </SectionCard>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-3 pb-2 mt-6 border-t border-gray-200 pt-6 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="px-5 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition cursor-pointer bg-white"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleSaveAsset}
              disabled={saving}
              className="px-5 py-2.5 rounded-lg text-[#084E92] border border-[#084E92] font-semibold text-sm hover:bg-blue-50/40 transition cursor-pointer bg-white"
            >
              {saving
                ? 'Saving...'
                : isEditMode
                  ? 'Update Asset'
                  : 'Save Asset'}
            </button>
          </div>
        </div>

        <AddCategoryModal
          isOpen={showAddCategoryModal}
          onClose={() => setShowAddCategoryModal(false)}
          onSaved={fetchCategories}
          initialData={null}
        />

        <AddSubCategoryModal
          isOpen={showAddSubCategoryModal}
          onClose={() => setShowAddSubCategoryModal(false)}
          onSaved={() => fetchSubCategories(form.category || null)}
          initialData={null}
        />

        <AddAssetTypeModal
          isOpen={showAddAssetTypeCategoryModal}
          onClose={() => setShowAssetTypeCategoryModal(false)}
          onSaved={fetchAssetTypes}
          initialData={null}
        />

        <AddAssetBrandModal
          isOpen={showAddAssetBrandCategoryModal}
          onClose={() => setShowAddAssetBrandCategoryModal(false)}
          onSaved={fetchAssetBrand}
          initialData={null}
        />

        <ConditionModal
          mode={showConditionModal ? 'add' : null}
          formData={conditionForm}
          loading={false}
          error={conditionError}
          saving={savingCondition}
          onChange={setConditionForm}
          onClose={() => setShowConditionModal(false)}
          onSave={handleSaveCondition}
        />

        <StatusModal
          mode={showStatusModal ? 'add' : null}
          formData={statusForm}
          loading={false}
          error={statusError}
          saving={savingStatus}
          onChange={setStatusForm}
          onClose={() => setShowStatusModal(false)}
          onSave={handleSaveStatus}
        />

        <AssetUnitLocationModal
          isOpen={showLocationModal}
          onClose={() => setShowLocationModal(false)}
          units={units}
          defaultOrganizationId={form.unitId}
          onSuccess={async (createdInfo) => {
            const targetUnitId = createdInfo?.organizationId
              ? String(createdInfo.organizationId)
              : form.unitId;
            if (!targetUnitId) return;
            if (!form.unitId) {
              set('unitId', targetUnitId);
            }
            if (String(targetUnitId) === String(form.unitId || targetUnitId)) {
              const refreshed = await fetchLocationsForUnit(targetUnitId);
              const created = findCreatedMasterItem(
                refreshed.map((l) => ({ id: l.value, name: l.label })),
                createdInfo
              );
              if (created) {
                set('assetUnitLocationId', String(created.id));
              }
            }
          }}
        />

        {showQrPreview && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center">
            <div className="bg-white rounded-2xl p-6 w-87.5 relative">
              <button
                type="button"
                onClick={() => setShowQrPreview(false)}
                className="absolute top-3 right-3"
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className="text-lg font-semibold text-center mb-4">
                Scan Asset QR Code
              </h3>

              <div className="flex flex-col items-center">
                <img
                  src={qrUrl}
                  alt="QR Code"
                  className="w-64 h-64"
                />

                <p className="mt-3 text-sm text-gray-500">
                  {form.assetId}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </Container>
  );
};

export default AddAsset;