import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Container } from "@/components/common/container";
import { PageHeader } from "@/components/common/PageHeader";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  Layers,
  Plus,
  ShieldAlert,
  Star,
  Tags,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  addRawMaterialItem,
  getAllRawMaterialCategory,
  getAllRawMaterialCategoryType,
  getAllRawMaterialUnits,
  getAllRowMaterialSubCategory,
  getAllSubCategoryByCategoryId,
  getRawMaterialCategoryBrandsByCategoryId,
  getRawMaterialById,
  updateRawMaterialItem,
} from '../../../services/apiServices';
import { getUserIdFromToken } from '../../../utils/auth';
import { notify } from '@/utils/toast';
import BrandMultiSelect from '../raw-material-brand-mapping/BrandMultiSelect';
import AddRawMaterialBrand from '../raw-material-brand-master/AddRawMaterialBrand';
import AddRawMaterialUnit from '../raw-material-unit-master/AddRawMaterialUnit';
import AddRawMaterialCategoryModal from '../row-material-categories/AddRowMaterialCategoryModel';
import SearchableSelect from '../../../utils/SearchableSelect';
import AddRawMaterialSubCategoryModal from '../raw-material-subcategory/AddRawMaterialSubCategoryModal';
import AddRawMaterialModal from '../raw-material-type/AddRawMaterialModal';

const getLatestImage = (images) => {
  if (!Array.isArray(images) || images.length === 0) return "";
  return [...images].sort((a, b) => Number(b.id) - Number(a.id))[0]?.path || "";
};

const emptyForm = {
  nameEnglish: '',
  rawMaterialCatTypeId: '',
  rawMaterialCatId: '',
  rawMaterialSubCatId: '',
  status: 'Active',
  unitId: '',
  brandId: '',
  brandMappings: [],
  supplierRate: '',
  dailyConsumption: '',
  opbStock: '',
  minStock: '',
  maxStock: '',
  minOrder: '',
  sequence: '',
  weightPer100Pax: '',
  hsnCode: '',
  tax: '',
  isCessApplicable: false,
  isUsedBy: false,
  isGeneralFix: false,
  isApplyCal: false,
  file: null,
  imageUrl: '',
};

const pickDefined = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '');

const normalizeType = (data) => {
  if (!data) return null;
  const rawCat = data.rawMaterialCat || data.rawMaterialCategory;
  const rawType = rawCat?.rawMaterialCatType || data.rawMaterialCatType || data.categoryType;
  const id = pickDefined(
    typeof rawType === 'object' ? rawType?.id : rawType,
    data.rawMaterialCatTypeId,
    data.categoryTypeId
  );
  if (id == null || id === '') return null;
  const name =
    (typeof rawType === 'object' ? rawType?.nameEnglish : '') ||
    data.categoryTypeName ||
    data.typeName ||
    '';
  return { id, nameEnglish: name };
};

const normalizeCategory = (data) => {
  if (!data) return null;
  const id = pickDefined(
    data.rawMaterialCatId,
    data.rawMaterialCat?.id,
    data.rawMaterialCategory?.id,
    data.categoryId,
    data.id,
  );
  if (id == null || id === '') return null;
  const name =
    data.rawMaterialCat?.nameEnglish ||
    data.rawMaterialCategory?.nameEnglish ||
    data.rawMaterialCategoryName ||
    data.categoryName ||
    data.nameEnglish ||
    '';
  return { id, nameEnglish: name };
};

const normalizeSubCategory = (data) => {
  if (!data) return null;
  const rawSubCat = data.subCategoryId;
  const id = pickDefined(
    typeof rawSubCat === 'object' ? rawSubCat?.id : rawSubCat,
    data.subCategory?.id,
  );
  if (id == null || id === '') return null;
  const name =
    data.subCategoryName ||
    data.subCategory?.nameEnglish ||
    (typeof rawSubCat === 'object' ? rawSubCat?.nameEnglish : '') ||
    data.nameEnglish ||
    '';
  return { id, nameEnglish: name };
};

const normalizeUnit = (data) => {
  if (!data) return null;
  const id = pickDefined(data.unitId, data.unit?.id, data.id);
  if (id == null || id === '') return null;
  const name = data.unit?.nameEnglish || data.unitName || data.nameEnglish || '';
  return { id, nameEnglish: name };
};

const normalizeBrand = (data) => {
  if (!data) return null;
  const id = pickDefined(data.brandId, data.brand?.id);
  if (id == null || id === '') return null;
  const name = data.brandName || data.brand?.name || data.name || '';
  return { id, name };
};

const normalizeBrandMappingEntry = (m) => {
  const brandId = Number(m?.brandId ?? m?.brand?.id ?? 0);
  return {
    id: m?.id ? Number(m.id) : 0,
    brandId,
    brandName: m?.brandName || m?.brand?.name || m?.name || (brandId ? `Brand #${brandId}` : ''),
    isDefault: Boolean(m?.isDefault),
    isActive: m?.isActive === undefined || m?.isActive === null ? true : Boolean(m.isActive),
    minStock: m?.minStock !== null && m?.minStock !== undefined && m?.minStock !== '' ? String(m.minStock) : '',
    maxStock: m?.maxStock !== null && m?.maxStock !== undefined && m?.maxStock !== '' ? String(m.maxStock) : '',
    minOrder: m?.minOrder !== null && m?.minOrder !== undefined && m?.minOrder !== '' ? String(m.minOrder) : '',
    hsnCode: m?.hsnCode ?? '',
    tax: m?.tax !== null && m?.tax !== undefined && m?.tax !== '' ? String(m.tax) : '',
    cgst: m?.cgst !== null && m?.cgst !== undefined && m?.cgst !== '' ? String(m.cgst) : '',
    sgst: m?.sgst !== null && m?.sgst !== undefined && m?.sgst !== '' ? String(m.sgst) : '',
    igst: m?.igst !== null && m?.igst !== undefined && m?.igst !== '' ? String(m.igst) : '',
    isCessApplicable: m?.isCessApplicable === null || m?.isCessApplicable === undefined ? false : Boolean(m.isCessApplicable),
    cess: m?.cess !== null && m?.cess !== undefined && m?.cess !== '' ? String(m.cess) : '',
    effectiveMinStock: m?.effectiveMinStock ?? 0,
    effectiveMaxStock: m?.effectiveMaxStock ?? 0,
    effectiveMinOrder: m?.effectiveMinOrder ?? 0,
    effectiveHsnCode: m?.effectiveHsnCode ?? '',
    effectiveTax: m?.effectiveTax ?? 0,
    effectiveCgst: m?.effectiveCgst ?? 0,
    effectiveSgst: m?.effectiveSgst ?? 0,
    effectiveIgst: m?.effectiveIgst ?? 0,
    effectiveIsCessApplicable: Boolean(m?.effectiveIsCessApplicable),
    effectiveCess: m?.effectiveCess ?? 0,
  };
};

const createEmptyBrandMapping = (brandObj, isDefault = false) => ({
  id: 0,
  brandId: Number(brandObj?.id ?? brandObj?.brandId ?? 0),
  brandName: brandObj?.name || brandObj?.brandName || `Brand #${brandObj?.id}`,
  isDefault: Boolean(isDefault),
  isActive: true,
  minStock: '',
  maxStock: '',
  minOrder: '',
  hsnCode: '',
  tax: '',
  cgst: '',
  sgst: '',
  igst: '',
  isCessApplicable: false,
  cess: '',
  effectiveMinStock: 0,
  effectiveMaxStock: 0,
  effectiveMinOrder: 0,
  effectiveHsnCode: '',
  effectiveTax: 0,
  effectiveCgst: 0,
  effectiveSgst: 0,
  effectiveIgst: 0,
  effectiveIsCessApplicable: false,
  effectiveCess: 0,
});

const blurOnWheel = (e) => e.currentTarget.blur();

const SmallToggle = ({ checked, onChange, label, disabled = false }) => (
  <button
    type="button"
    role="switch"
    disabled={disabled}
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    className={`w-9 h-5 rounded-full flex items-center transition-all duration-300 p-0.5 shrink-0 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      } ${checked ? 'bg-[#00376C]' : 'bg-gray-300'}`}
  >
    <span
      className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-all duration-300 ${checked ? 'translate-x-4' : 'translate-x-0'
        }`}
    />
  </button>
);

const AddRawMaterialItemModal = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const isViewOnly = location.pathname.includes('/view/');

  const [editData, setEditData] = useState(null);
  const [loadingItem, setLoadingItem] = useState(Boolean(id));
  const [form, setForm] = useState(emptyForm);

  const [types, setTypes] = useState([]);
  const [units, setUnits] = useState([]);
  const [categories, setCategories] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(false);
  const [subCategories, setSubCategories] = useState([]);
  const [allSubCategories, setAllSubCategories] = useState([]);
  const [loadingSubCategories, setLoadingSubCategories] = useState(false);
  const [brands, setBrands] = useState([]);
  const [errors, setErrors] = useState({});

  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isSubCategoryModalOpen, setIsSubCategoryModalOpen] = useState(false);
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);
  const [expandedBrandIds, setExpandedBrandIds] = useState({});

  const toggleBrandExpand = (brandId) => {
    const key = String(brandId);
    setExpandedBrandIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const userId = getUserIdFromToken();
  const imageRef = useRef(null);

  const set = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const handleClose = () => {
    navigate('/material/items');
  };

  const validate = () => {
    const newErrors = {};
    if (!form.nameEnglish.trim()) newErrors.nameEnglish = 'Raw Material Name is required';
    if (!form.rawMaterialCatTypeId) newErrors.rawMaterialCatTypeId = 'Raw Material Type is required';
    if (!form.rawMaterialCatId) newErrors.rawMaterialCatId = 'Raw Material Category is required';
    if (!form.unitId) newErrors.unitId = 'Unit is required';

    if (form.supplierRate !== '' && Number(form.supplierRate) < 0) newErrors.supplierRate = 'Rate must be positive';
    if (form.opbStock && Number(form.opbStock) < 0) newErrors.opbStock = 'Opening balance must be positive';

    if (form.dailyConsumption !== '' && Number(form.dailyConsumption) < 0) {
      newErrors.dailyConsumption = 'Daily Consumption must be positive';
    }

    for (const bm of form.brandMappings || []) {
      const label = bm.brandName || `Brand #${bm.brandId}`;
      for (const [k, fieldLabel] of [
        ['minStock', 'Min Stock'],
        ['maxStock', 'Max Stock'],
        ['minOrder', 'Min Order'],
        ['tax', 'Tax (%)'],
        ['cgst', 'CGST (%)'],
        ['sgst', 'SGST (%)'],
        ['igst', 'IGST (%)'],
        ['cess', 'Cess (%)'],
      ]) {
        if (bm[k] !== '' && bm[k] !== null && Number(bm[k]) < 0) {
          newErrors.brandMappings = `${label}: ${fieldLabel} must be positive`;
          break;
        }
      }
      if (newErrors.brandMappings) break;
      if (bm.minStock !== '' && bm.maxStock !== '' && Number(bm.maxStock) < Number(bm.minStock)) {
        newErrors.brandMappings = `${label}: Maximum Stock cannot be less than Minimum Stock`;
        break;
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const fetchTypes = async (editType = null) => {
    try {
      const res = await getAllRawMaterialCategoryType();
      const typeData = res?.data?.data?.['Raw Material Category Type Details'] || res?.data?.data || [];
      let activeList = typeData.filter((item) => item.isActive === true);
      if (editType?.id != null && !activeList.some((t) => String(t.id) === String(editType.id))) {
        activeList = [...activeList, { ...editType, isActive: true }];
      }
      setTypes(activeList);
      return activeList;
    } catch (err) {
      console.error('Failed to load types:', err);
      return [];
    }
  };

  const fetchUnits = async (editUnit = null) => {
    try {
      const res = await getAllRawMaterialUnits();
      const unitData = res?.data?.data?.['Unit Details'] || res?.data?.data || [];
      let activeList = unitData.filter((item) => item.isActive === true);
      if (editUnit?.id != null && !activeList.some((u) => String(u.id) === String(editUnit.id))) {
        activeList = [...activeList, { ...editUnit, isActive: true }];
      }
      setUnits(activeList);
    } catch (err) {
      console.error('Failed to load units:', err);
    }
  };

  const fetchAllCategories = async (editCategory = null) => {
    try {
      setLoadingCategories(true);
      const res = await getAllRawMaterialCategory(0);
      const categoryData = res?.data?.data?.['Raw Material Category Details'] || res?.data?.data || [];
      let activeList = Array.isArray(categoryData)
        ? categoryData.filter((item) => item.isActive === true)
        : [];
      if (editCategory?.id != null && !activeList.some((c) => String(c.id) === String(editCategory.id))) {
        activeList = [...activeList, { ...editCategory, isActive: true }];
      }
      setAllCategories(activeList);
      setCategories((prev) => (prev.length > 0 ? prev : activeList));
      return activeList;
    } catch (err) {
      console.error('Failed to load all categories:', err);
      return [];
    } finally {
      setLoadingCategories(false);
    }
  };

  const fetchAllSubCategories = async (editSubCategory = null) => {
    try {
      setLoadingSubCategories(true);
      const res = await getAllRowMaterialSubCategory();
      const raw = Array.isArray(res?.data) ? res.data : res?.data?.data || [];
      let activeList = raw.filter((item) => item.isActive === true || item.active === true);
      if (editSubCategory?.id != null && !activeList.some((s) => String(s.id) === String(editSubCategory.id))) {
        activeList = [...activeList, editSubCategory];
      }
      setAllSubCategories(activeList);
      setSubCategories((prev) => (prev.length > 0 ? prev : activeList));
      return activeList;
    } catch (err) {
      console.error('Failed to load all sub-categories:', err);
      return [];
    } finally {
      setLoadingSubCategories(false);
    }
  };

  const fetchCategories = async (categoryTypeId, editCategory = null) => {
    if (!categoryTypeId) {
      setCategories(allCategories.length > 0 ? allCategories : []);
      return allCategories;
    }
    setLoadingCategories(true);
    try {
      // Pass the primitive ID directly (do not pass an object)
      const res = await getAllRawMaterialCategory(Number(categoryTypeId));
      const categoryData = res?.data?.data?.['Raw Material Category Details'] || res?.data?.data || [];
      let activeList = Array.isArray(categoryData)
        ? categoryData.filter((item) => item.isActive === true)
        : [];
      if (editCategory?.id != null && !activeList.some((c) => String(c.id) === String(editCategory.id))) {
        activeList = [...activeList, { ...editCategory, isActive: true }];
      }
      setCategories(activeList);
      return activeList;
    } catch (err) {
      console.error('Failed to load categories:', err);
      setCategories([]);
      return [];
    } finally {
      setLoadingCategories(false);
    }
  };

  const fetchSubCategoriesForCategory = async (categoryId, editSubCategory = null) => {
    if (!categoryId) {
      setSubCategories(allSubCategories.length > 0 ? allSubCategories : []);
      return allSubCategories;
    }
    setLoadingSubCategories(true);
    try {
      const res = await getAllSubCategoryByCategoryId(categoryId);
      const subCategoryData = Array.isArray(res?.data) ? res.data : res?.data?.data || [];
      let activeList = subCategoryData.filter((item) => item.isActive === true);
      if (editSubCategory?.id != null && !activeList.some((s) => String(s.id) === String(editSubCategory.id))) {
        activeList = [...activeList, editSubCategory];
      }
      setSubCategories(activeList);
      return activeList;
    } catch (err) {
      console.error('Failed to load sub-categories:', err);
      setSubCategories([]);
      return [];
    } finally {
      setLoadingSubCategories(false);
    }
  };

  const fetchBrands = async (categoryId, editBrand = null) => {
    if (!categoryId) {
      setBrands([]);
      return [];
    }
    try {
      const res = await getRawMaterialCategoryBrandsByCategoryId(categoryId);
      const brandData = res?.data?.data?.['Raw Material Brand Details'] || [];
      let brandList = brandData.map((item) => ({ id: item.brandId, name: item.brandName }));
      if (
        editBrand?.id != null &&
        editBrand?.name &&
        !brandList.some((b) => String(b.id) === String(editBrand.id))
      ) {
        brandList = [...brandList, { id: editBrand.id, name: editBrand.name }];
      }
      setBrands(brandList);
      return brandList;
    } catch (err) {
      console.error('Failed to load brands:', err);
      setBrands([]);
      return [];
    }
  };

  useEffect(() => {
    fetchTypes();
    fetchUnits();
    fetchAllCategories();
    fetchAllSubCategories();
  }, []);

  useEffect(() => {
    if (!id) {
      setEditData(null);
      setLoadingItem(false);
      return;
    }

    const loadItem = async () => {
      try {
        setLoadingItem(true);
        const res = await getRawMaterialById(id);
        const item = res?.data?.data?.['Raw Material Details']?.[0];

        if (!item) {
          navigate('/material/items', { replace: true });
          return;
        }
        setEditData(item);
      } catch (err) {
        console.error('Failed to load raw material item:', err);
        navigate('/material/items', { replace: true });
      } finally {
        setLoadingItem(false);
      }
    };

    loadItem();
  }, [id, navigate]);

  // Populate the form from the loaded item
  useEffect(() => {
    if (!editData) {
      setForm(emptyForm);
      return;
    }

    const type = normalizeType(editData);
    const category = normalizeCategory(editData);
    const subCategory = normalizeSubCategory(editData);
    const unit = normalizeUnit(editData);
    const brand = normalizeBrand(editData);
    const latestImage = getLatestImage(editData.images);
    let mappedList = Array.isArray(editData.brandMappings)
      ? editData.brandMappings.map(normalizeBrandMappingEntry).filter((bm) => bm.brandId > 0)
      : [];

    if (mappedList.length === 0 && brand?.id != null) {
      mappedList = [createEmptyBrandMapping(brand, true)];
    }

    const defaultEntry = mappedList.find((bm) => bm.isDefault) || mappedList[0];
    const resolvedBrandId =
      brand?.id != null && brand?.id !== ''
        ? String(brand.id)
        : defaultEntry?.brandId
          ? String(defaultEntry.brandId)
          : '';

    setForm({
      nameEnglish: editData.nameEnglish || '',
      rawMaterialCatTypeId: String(type?.id ?? ''),
      rawMaterialCatId: String(category?.id ?? ''),
      rawMaterialSubCatId: String(subCategory?.id ?? ''),
      unitId: String(unit?.id ?? ''),
      brandId: resolvedBrandId,
      brandMappings: mappedList,
      supplierRate: editData.supplierRate ?? '',
      dailyConsumption: editData.dailyConsumption ?? '',
      opbStock: editData.opbStock ?? '',
      minStock: editData.minStock ?? '',
      maxStock: editData.maxStock ?? '',
      minOrder: editData.minOrder ?? '',
      sequence: editData.sequence ?? '',
      weightPer100Pax: editData.weightPer100Pax ?? '',
      hsnCode: editData.hsnCode ?? '',
      tax: editData.tax ?? '',
      isCessApplicable: Boolean(editData.isCessApplicable || Number(editData.cess) > 0),
      isUsedBy: Boolean(editData.isUsedBy || editData.useByDate),
      isGeneralFix: Boolean(editData.isGeneralFix === true || editData.isGeneralFix === 'true' || editData.isGeneralFix === 1),
      isApplyCal: Boolean(editData.isApplyCal === true || editData.isApplyCal === 'true' || editData.isApplyCal === 1),
      file: null,
      imageUrl: latestImage,
    });
  }, [editData]);

  // Seed saved brand + brandMappings into the options so all display without waiting
  useEffect(() => {
    if (!editData) return;
    const seeds = [];
    const brand = normalizeBrand(editData);
    if (brand?.id != null && brand?.name) {
      seeds.push({ id: Number(brand.id), name: brand.name });
    }
    if (Array.isArray(editData.brandMappings)) {
      editData.brandMappings.forEach((bm) => {
        const bId = Number(bm?.brandId ?? 0);
        if (bId > 0 && bm?.brandName) {
          seeds.push({ id: bId, name: bm.brandName });
        }
      });
    }
    if (seeds.length > 0) {
      setBrands((prev) => {
        const next = [...prev];
        seeds.forEach((s) => {
          if (!next.some((b) => String(b.id) === String(s.id))) {
            next.push(s);
          }
        });
        return next;
      });
    }
  }, [editData]);

  // Load category type's categories whenever the type changes
  useEffect(() => {
    if (!form.rawMaterialCatTypeId) {
      setCategories([]);
      return;
    }
    fetchCategories(form.rawMaterialCatTypeId, normalizeCategory(editData));
  }, [form.rawMaterialCatTypeId]);

  // Load sub-categories & category brands whenever the category changes.
  useEffect(() => {
    if (!form.rawMaterialCatId) {
      setSubCategories([]);
      setBrands([]);
      return;
    }
    fetchSubCategoriesForCategory(form.rawMaterialCatId, normalizeSubCategory(editData));
    fetchBrands(form.rawMaterialCatId, normalizeBrand(editData));
  }, [form.rawMaterialCatId]);

  const [isDragging, setIsDragging] = useState(false);

  const processImageFile = (file) => {
    if (!file || isViewOnly) return;
    if (!file.type.startsWith('image/')) return;
    set('file', file);
  };

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    processImageFile(file);
    e.target.value = '';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isViewOnly) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    processImageFile(file);
  };

  const handleRemoveImage = (e) => {
    e.stopPropagation();
    setForm((prev) => ({ ...prev, file: null, imageUrl: '' }));
    if (imageRef.current) imageRef.current.value = '';
  };

  const imagePreview = form.file ? URL.createObjectURL(form.file) : form.imageUrl;

  const handleSelectedBrandsChange = (nextBrandList) => {
    setForm((prev) => {
      const existingByBrandId = new Map(
        (prev.brandMappings || []).map((bm) => [String(bm.brandId), bm])
      );
      const nextMappings = (nextBrandList || []).map((b, idx) => {
        const key = String(b.id);
        const existing = existingByBrandId.get(key);
        if (existing) return existing;
        const shouldBeDefault =
          (prev.brandMappings || []).length === 0 && idx === 0 && !prev.brandId;
        return createEmptyBrandMapping(b, shouldBeDefault);
      });

      const hasDefault = nextMappings.some((m) => m.isDefault);
      if (!hasDefault && nextMappings.length > 0 && prev.brandId) {
        const match = nextMappings.find((m) => String(m.brandId) === String(prev.brandId));
        if (match) match.isDefault = true;
      }

      const defaultEntry = nextMappings.find((m) => m.isDefault) || nextMappings[0];
      const nextBrandId = defaultEntry ? String(defaultEntry.brandId) : '';

      return {
        ...prev,
        brandId: nextBrandId,
        brandMappings: nextMappings,
      };
    });
    setErrors((prev) => ({ ...prev, brandMappings: '' }));
  };

  const handleSetDefaultBrandMapping = (brandId) => {
    setForm((prev) => ({
      ...prev,
      brandId: String(brandId),
      brandMappings: (prev.brandMappings || []).map((bm) => ({
        ...bm,
        isDefault: String(bm.brandId) === String(brandId),
      })),
    }));
  };

  const updateBrandMappingField = (brandId, key, value) => {
    setForm((prev) => ({
      ...prev,
      brandMappings: (prev.brandMappings || []).map((bm) =>
        String(bm.brandId) === String(brandId) ? { ...bm, [key]: value } : bm
      ),
    }));
    setErrors((prev) => ({ ...prev, brandMappings: '' }));
  };

  const removeBrandMappingRow = (brandId) => {
    setForm((prev) => {
      const filtered = (prev.brandMappings || []).filter(
        (bm) => String(bm.brandId) !== String(brandId)
      );
      let nextBrandId = prev.brandId;
      if (String(prev.brandId) === String(brandId)) {
        const first = filtered[0];
        if (first) {
          first.isDefault = true;
          nextBrandId = String(first.brandId);
        } else {
          nextBrandId = '';
        }
      }
      return {
        ...prev,
        brandId: nextBrandId,
        brandMappings: filtered,
      };
    });
  };

  const copyMasterDefaultsToBrand = (brandId) => {
    setForm((prev) => ({
      ...prev,
      brandMappings: (prev.brandMappings || []).map((bm) => {
        if (String(bm.brandId) !== String(brandId)) return bm;
        return {
          ...bm,
          minStock: bm.minStock !== '' ? bm.minStock : String(prev.minStock || bm.effectiveMinStock || 0),
          maxStock: bm.maxStock !== '' ? bm.maxStock : String(prev.maxStock || bm.effectiveMaxStock || 0),
          minOrder: bm.minOrder !== '' ? bm.minOrder : String(prev.minOrder || bm.effectiveMinOrder || 0),
          hsnCode: bm.hsnCode || prev.hsnCode || bm.effectiveHsnCode || '',
          tax: bm.tax !== '' ? bm.tax : String(prev.tax || bm.effectiveTax || 0),
          cgst: bm.cgst !== '' ? bm.cgst : String(bm.effectiveCgst ?? 0),
          sgst: bm.sgst !== '' ? bm.sgst : String(bm.effectiveSgst ?? 0),
          igst: bm.igst !== '' ? bm.igst : String(bm.effectiveIgst ?? 0),
          isCessApplicable: Boolean(prev.isCessApplicable || bm.effectiveIsCessApplicable),
          cess: bm.cess !== '' ? bm.cess : String(bm.effectiveCess ?? 0),
        };
      }),
    }));
  };

  const handleSave = async () => {
    if (!validate()) {
      notify.error('Please fix the highlighted validation errors before saving.');
      return;
    }

    try {
      const formData = new FormData();
      formData.append('nameEnglish', form.nameEnglish);
      formData.append('rawMaterialCatTypeId', Number(form.rawMaterialCatTypeId));
      formData.append('rawMaterialCatId', Number(form.rawMaterialCatId));
      if (form.rawMaterialSubCatId !== '') formData.append('subCategoryId', Number(form.rawMaterialSubCatId));
      formData.append('unitId', Number(form.unitId));

      const mappings = form.brandMappings || [];
      const defaultMapping = mappings.find((bm) => bm.isDefault) || mappings[0];
      const effectiveBrandId = form.brandId !== '' ? form.brandId : defaultMapping?.brandId ?? '';
      if (effectiveBrandId !== '') {
        formData.append('brandId', Number(effectiveBrandId));
      }

      mappings.forEach((bm, idx) => {
        if (bm.id && Number(bm.id) > 0) {
          formData.append(`brandMappings[${idx}].id`, Number(bm.id));
        }
        formData.append(`brandMappings[${idx}].brandId`, Number(bm.brandId));
        formData.append(`brandMappings[${idx}].isDefault`, Boolean(bm.isDefault));
        formData.append(`brandMappings[${idx}].isActive`, bm.isActive !== false);
        if (bm.minStock !== '' && bm.minStock !== null && bm.minStock !== undefined) {
          formData.append(`brandMappings[${idx}].minStock`, Number(bm.minStock));
        }
        if (bm.maxStock !== '' && bm.maxStock !== null && bm.maxStock !== undefined) {
          formData.append(`brandMappings[${idx}].maxStock`, Number(bm.maxStock));
        }
        if (bm.minOrder !== '' && bm.minOrder !== null && bm.minOrder !== undefined) {
          formData.append(`brandMappings[${idx}].minOrder`, Number(bm.minOrder));
        }
        if (String(bm.hsnCode || '').trim() !== '') {
          formData.append(`brandMappings[${idx}].hsnCode`, String(bm.hsnCode).trim());
        }
        if (bm.tax !== '' && bm.tax !== null && bm.tax !== undefined) {
          formData.append(`brandMappings[${idx}].tax`, Number(bm.tax));
        }
        if (bm.cgst !== '' && bm.cgst !== null && bm.cgst !== undefined) {
          formData.append(`brandMappings[${idx}].cgst`, Number(bm.cgst));
        }
        if (bm.sgst !== '' && bm.sgst !== null && bm.sgst !== undefined) {
          formData.append(`brandMappings[${idx}].sgst`, Number(bm.sgst));
        }
        if (bm.igst !== '' && bm.igst !== null && bm.igst !== undefined) {
          formData.append(`brandMappings[${idx}].igst`, Number(bm.igst));
        }
        formData.append(`brandMappings[${idx}].isCessApplicable`, Boolean(bm.isCessApplicable));
        if (bm.isCessApplicable) {
          if (bm.cess !== '' && bm.cess !== null && bm.cess !== undefined) {
            formData.append(`brandMappings[${idx}].cess`, Number(bm.cess));
          }
        } else {
          formData.append(`brandMappings[${idx}].cess`, 0);
        }
      });

      if (form.supplierRate !== '') formData.append('supplierRate', Number(form.supplierRate));
      if (form.dailyConsumption !== '') formData.append('dailyConsumption', form.dailyConsumption);
      if (form.sequence !== '') formData.append('sequence', Number(form.sequence));
      if (form.weightPer100Pax !== '') formData.append('weightPer100Pax', Number(form.weightPer100Pax));
      if (form.opbStock !== '') formData.append('opbStock', Number(form.opbStock));
      formData.append('isUsedBy', Boolean(form.isUsedBy));
      formData.append('isGeneralFix', Boolean(form.isGeneralFix));
      formData.append('isApplyCal', Boolean(form.isApplyCal));
      formData.append('userId', userId);

      if (form.file) formData.append('file', form.file);

      if (editData?.id) {
        formData.append('id', editData.id);
        await updateRawMaterialItem(formData);
      } else {
        await addRawMaterialItem(formData);
      }

      navigate('/material/items');
    } catch (err) {
      console.error(err);
    }
  };

  if (loadingItem) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-sm text-[#667085]">Loading raw material...</div>
      </div>
    );
  }

  return (
    <Container>
      <div>
        <div className="mx-auto pt-2 pb-6 space-y-3.5">
          <PageHeader
            title={
              isViewOnly
                ? 'View Raw Material Item'
                : editData
                  ? 'Edit Raw Material Item'
                  : 'Add New Raw Material Item'
            }
            description={
              isViewOnly
                ? 'View material properties and supplier associations'
                : editData
                  ? 'Update material properties and supplier associations'
                  : 'Configure material properties and supplier associations'
            }
            actions={
              <button
                type="button"
                onClick={() => navigate('/material/items')}
                className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                {'Back to Raw Material Items'}
              </button>
            }
            className="border-b border-[#C3C6D1] pb-4 mb-2"
          />

          <div className="py-6 flex-1 overflow-y-auto space-y-6">
            {/* Section 1: Basic Information */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-4">
              <h3 className="text-sm font-semibold text-[#00376C] border-b border-gray-100 pb-2.5">
                Basic Information
              </h3>

              {/* Row 1: Raw Material Name, Sub Category, and Category */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    Raw Material Name <span className="text-red-500">*</span>
                  </label>
                  <Input
                    disabled={isViewOnly}
                    placeholder="e.g. High-Grade Aluminum Ingots"
                    className="h-10 text-sm border-[#C3C6D1] rounded-lg focus-visible:ring-1 focus-visible:ring-[#00376C] disabled:bg-gray-100"
                    value={form.nameEnglish}
                    onChange={(e) => set('nameEnglish', e.target.value)}
                  />
                  {errors.nameEnglish && (
                    <p className="text-red-500 text-xs mt-1">{errors.nameEnglish}</p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    Sub Category
                  </label>
                  <div className="flex gap-1.5 items-center">
                    <div className="flex-1 min-w-0">
                      <SearchableSelect
                        name="rawMaterialSubCatId"
                        value={form.rawMaterialSubCatId}
                        onChange={(e) => {
                          const subCatId = String(e.target.value);
                          set('rawMaterialSubCatId', subCatId);
                          const foundSub = allSubCategories.find((s) => String(s.id) === subCatId);
                          const targetCatId = foundSub?.categoryId || foundSub?.rawMaterialCatId;
                          if (targetCatId) {
                            const catIdStr = String(targetCatId);
                            set('rawMaterialCatId', catIdStr);
                            fetchBrands(catIdStr);
                            const foundCat = allCategories.find((c) => String(c.id) === catIdStr);
                            const targetTypeId = foundCat?.rawMaterialCatTypeId || foundCat?.categoryTypeId;
                            if (targetTypeId) {
                              set('rawMaterialCatTypeId', String(targetTypeId));
                            }
                          }
                        }}
                        options={subCategories.map((item) => ({
                          value: String(item.id),
                          label: item.nameEnglish,
                        }))}
                        placeholder={
                          loadingSubCategories
                            ? 'Loading...'
                            : 'Select Sub Category'
                        }
                        disabled={isViewOnly || loadingSubCategories}
                      />
                    </div>
                    {!isViewOnly && (
                      <button
                        type="button"
                        onClick={() => setIsSubCategoryModalOpen(true)}
                        className="w-10 h-10 border border-[#C3C6D1] rounded-lg hover:bg-gray-50 flex items-center justify-center text-[#00376C] shrink-0 transition cursor-pointer"
                        title="Add Sub Category"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-1.5 items-center">
                    <div className="flex-1 min-w-0">
                      <SearchableSelect
                        disabled={isViewOnly || loadingCategories}
                        name="rawMaterialCatId"
                        value={form.rawMaterialCatId}
                        onChange={(e) => {
                          const categoryId = String(e.target.value);
                          set('rawMaterialCatId', categoryId);
                          setForm((prev) => ({
                            ...prev,
                            rawMaterialCatId: categoryId,
                            brandId: '',
                            brandMappings: [],
                          }));
                          fetchBrands(categoryId);
                          fetchSubCategoriesForCategory(categoryId);
                          const foundCat = allCategories.find((c) => String(c.id) === categoryId);
                          const targetTypeId = foundCat?.rawMaterialCatTypeId || foundCat?.categoryTypeId;
                          if (targetTypeId) {
                            set('rawMaterialCatTypeId', String(targetTypeId));
                          }
                        }}
                        options={categories.map((item) => ({
                          value: String(item.id),
                          label: item.nameEnglish,
                        }))}
                        placeholder={
                          loadingCategories
                            ? 'Loading...'
                            : 'Select Category'
                        }
                        error={!!errors.rawMaterialCatId}
                      />
                    </div>
                    {!isViewOnly && (
                      <button
                        type="button"
                        onClick={() => setIsCategoryModalOpen(true)}
                        className="w-10 h-10 border border-[#C3C6D1] rounded-lg hover:bg-gray-50 flex items-center justify-center text-[#00376C] shrink-0 transition cursor-pointer"
                        title="Add Category"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {errors.rawMaterialCatId && (
                    <p className="text-red-500 text-xs mt-1">{errors.rawMaterialCatId}</p>
                  )}
                </div>
              </div>

              {/* Row 2: Type, Unit, and Brand */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    Type <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-1.5 items-center">
                    <div className="flex-1 min-w-0">
                      <SearchableSelect
                        disabled={isViewOnly}
                        name="rawMaterialCatTypeId"
                        value={form.rawMaterialCatTypeId}
                        onChange={(e) => {
                          const typeId = String(e.target.value);
                          set('rawMaterialCatTypeId', typeId);
                          fetchCategories(typeId);
                        }}
                        options={types.map((item) => ({
                          value: String(item.id),
                          label: item.nameEnglish,
                        }))}
                        placeholder="Select Type"
                        error={!!errors.rawMaterialCatTypeId}
                      />
                    </div>
                    {!isViewOnly && (
                      <button
                        type="button"
                        onClick={() => setIsTypeModalOpen(true)}
                        className="w-10 h-10 border border-[#C3C6D1] rounded-lg hover:bg-gray-50 flex items-center justify-center text-[#00376C] shrink-0 transition cursor-pointer"
                        title="Add Type"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {errors.rawMaterialCatTypeId && (
                    <p className="text-red-500 text-xs mt-1">{errors.rawMaterialCatTypeId}</p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    Unit <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-1.5 items-center">
                    <div className="flex-1 min-w-0">
                      <SearchableSelect
                        disabled={isViewOnly}
                        name="unitId"
                        value={form.unitId}
                        onChange={(e) => set('unitId', String(e.target.value))}
                        options={units.map((item) => ({
                          value: String(item.id),
                          label: item.nameEnglish,
                        }))}
                        placeholder="Select Unit"
                        error={!!errors.unitId}
                      />
                    </div>
                    {!isViewOnly && (
                      <button
                        type="button"
                        onClick={() => setIsUnitModalOpen(true)}
                        className="w-10 h-10 border border-[#C3C6D1] rounded-lg hover:bg-gray-50 flex items-center justify-center text-[#00376C] shrink-0 transition cursor-pointer"
                        title="Add Unit"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {errors.unitId && (
                    <p className="text-red-500 text-xs mt-1">{errors.unitId}</p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                    Primary / Default Brand
                  </label>
                  <div className="flex gap-1.5 items-center">
                    <div className="flex-1 min-w-0">
                      <SearchableSelect
                        disabled={isViewOnly}
                        name="brandId"
                        value={form.brandId}
                        onChange={(e) => {
                          const nextBrandId = String(e.target.value);
                          setForm((prev) => {
                            if (!nextBrandId) {
                              return {
                                ...prev,
                                brandId: '',
                                brandMappings: (prev.brandMappings || []).map((bm) => ({
                                  ...bm,
                                  isDefault: false,
                                })),
                              };
                            }
                            const foundOpt = brands.find((b) => String(b.id) === nextBrandId);
                            const existsInMap = (prev.brandMappings || []).some(
                              (bm) => String(bm.brandId) === nextBrandId
                            );
                            const nextMappings = existsInMap
                              ? (prev.brandMappings || []).map((bm) => ({
                                ...bm,
                                isDefault: String(bm.brandId) === nextBrandId,
                              }))
                              : [
                                ...(prev.brandMappings || []).map((bm) => ({
                                  ...bm,
                                  isDefault: false,
                                })),
                                createEmptyBrandMapping(
                                  foundOpt || { id: Number(nextBrandId), name: `Brand #${nextBrandId}` },
                                  true
                                ),
                              ];
                            return {
                              ...prev,
                              brandId: nextBrandId,
                              brandMappings: nextMappings,
                            };
                          });
                        }}
                        options={brands.map((item) => ({
                          value: String(item.id),
                          label: item.name,
                        }))}
                        placeholder="Select Primary Brand"
                      />
                    </div>
                    {!isViewOnly && (
                      <button
                        type="button"
                        onClick={() => setIsBrandModalOpen(true)}
                        className="w-10 h-10 border border-[#C3C6D1] rounded-lg hover:bg-gray-50 flex items-center justify-center text-[#00376C] shrink-0 transition cursor-pointer"
                        title="Add Brand"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: General Configuration */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-4">
              <h3 className="text-sm font-semibold text-[#00376C] border-b border-gray-100 pb-2.5">
                General Configuration
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
                <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-3 flex flex-col justify-center min-h-14.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-gray-700">Is Use By?</span>
                    <SmallToggle
                      disabled={isViewOnly}
                      checked={form.isUsedBy}
                      onChange={() => set('isUsedBy', !form.isUsedBy)}
                      label="Is use by"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-3 flex flex-col justify-center min-h-14.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-gray-700">Is General Fix?</span>
                    <SmallToggle
                      disabled={isViewOnly}
                      checked={form.isGeneralFix}
                      onChange={() => {
                        const nextVal = !form.isGeneralFix;
                        set('isGeneralFix', nextVal);
                        if (!nextVal) set('weightPer100Pax', '');
                      }}
                      label="Is general fix"
                    />
                  </div>
                </div>

                {form.isGeneralFix && (
                  <div>
                    <label className="text-xs font-semibold text-gray-700 block mb-1.5">Weight Per 100 Pax</label>
                    <Input
                      disabled={isViewOnly}
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0"
                      className="h-10 text-sm border-[#C3C6D1] rounded-lg disabled:bg-gray-100"
                      value={form.weightPer100Pax}
                      onWheel={blurOnWheel}
                      onChange={(e) => set('weightPer100Pax', e.target.value)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Section 3: Brand Mappings (Stock Inventory & Taxation per Brand) */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <Tags className="w-4 h-4 text-[#00376C]" />
                  <h3 className="text-sm font-semibold text-[#00376C]">
                    Brand Mappings (Stock Inventory &amp; Taxation)
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-gray-500">
                  {(form.brandMappings || []).length} brand(s) configured
                </span>
              </div>

              {!isViewOnly && (
                <div className="flex items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <BrandMultiSelect
                      label="Select Brands for this Raw Material"
                      placeholder="Choose one or more brands..."
                      disabledPlaceholder="Select a category first to load brands"
                      options={brands}
                      selected={(form.brandMappings || []).map((bm) => ({
                        id: bm.brandId,
                        name: bm.brandName,
                      }))}
                      onChange={handleSelectedBrandsChange}
                      disabled={!form.rawMaterialCatId}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsBrandModalOpen(true)}
                    className="w-10 h-10.5 border border-[#C3C6D1] rounded-xl hover:bg-gray-50 flex items-center justify-center text-[#00376C] shrink-0 transition cursor-pointer"
                    title="Create New Brand"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              )}

              {errors.brandMappings && (
                <p className="text-red-500 text-xs font-medium">{errors.brandMappings}</p>
              )}

              {(form.brandMappings || []).length === 0 ? (
                <p className="text-xs text-gray-400 italic py-2">
                  No brand mappings configured yet. Select brand(s) above to configure brand-wise Stock Inventory and Taxation.
                </p>
              ) : (
                <div className="space-y-4">
                  {(form.brandMappings || []).map((bm) => {
                    const isExpanded = Boolean(expandedBrandIds[String(bm.brandId)]);
                    return (
                    <div
                      key={bm.brandId}
                      className="border border-[#E2E8F0] rounded-xl overflow-hidden bg-slate-50/30"
                    >
                      <div
                        onClick={() => toggleBrandExpand(bm.brandId)}
                        className={`px-4 py-2.5 bg-slate-50 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-100/70 transition ${
                          isExpanded ? 'border-b border-gray-100' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="text-gray-500">
                            {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </span>
                          <span className="text-xs font-bold text-gray-900">
                            {bm.brandName}
                          </span>
                          {bm.isDefault && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Star size={10} />
                              Default
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${bm.isActive
                                ? 'bg-blue-50 text-[#084E92]'
                                : 'bg-gray-100 text-gray-500'
                              }`}
                          >
                            {bm.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>

                        {!isViewOnly && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-3 flex-wrap text-xs"
                          >
                            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-gray-700">
                              <input
                                type="radio"
                                name="defaultBrandMappingRadio"
                                checked={bm.isDefault}
                                onChange={() => handleSetDefaultBrandMapping(bm.brandId)}
                                className="accent-[#084E92]"
                              />
                              Set Default
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-gray-700">
                              <input
                                type="checkbox"
                                checked={bm.isActive}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'isActive', e.target.checked)
                                }
                                className="accent-[#084E92]"
                              />
                              Active
                            </label>
                            <button
                              type="button"
                              onClick={() => copyMasterDefaultsToBrand(bm.brandId)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#084E92] hover:underline cursor-pointer bg-transparent border-0"
                            >
                              <Copy size={11} />
                              Copy Item Defaults
                            </button>
                            <button
                              type="button"
                              onClick={() => removeBrandMappingRow(bm.brandId)}
                              className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer bg-transparent border-0"
                              title="Remove brand mapping"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {isExpanded && (
                      <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-white">
                        {/* Stock Inventory */}
                        <div className="border border-gray-100 rounded-xl p-3 space-y-2.5 bg-gray-50/40">
                          <h4 className="text-xs font-semibold text-[#00376C] flex items-center gap-1.5">
                            <Layers size={13} />
                            Stock Inventory
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                Min Stock
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="number"
                                min="0"
                                step="any"
                                onWheel={blurOnWheel}
                                placeholder={String(form.minStock || bm.effectiveMinStock || 0)}
                                value={bm.minStock}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'minStock', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                Max Stock
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="number"
                                min="0"
                                step="any"
                                onWheel={blurOnWheel}
                                placeholder={String(form.maxStock || bm.effectiveMaxStock || 0)}
                                value={bm.maxStock}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'maxStock', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                Min Order
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="number"
                                min="0"
                                step="any"
                                onWheel={blurOnWheel}
                                placeholder={String(form.minOrder || bm.effectiveMinOrder || 0)}
                                value={bm.minOrder}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'minOrder', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                          </div>
                        </div>

                        {/* Taxation & Compliance */}
                        <div className="border border-gray-100 rounded-xl p-3 space-y-2.5 bg-gray-50/40">
                          <h4 className="text-xs font-semibold text-[#00376C] flex items-center gap-1.5">
                            <ShieldAlert size={13} />
                            Taxation &amp; Compliance
                          </h4>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                HSN Code
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="text"
                                placeholder={form.hsnCode || bm.effectiveHsnCode || 'e.g. 0808'}
                                value={bm.hsnCode}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'hsnCode', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                Tax (%)
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="number"
                                min="0"
                                step="any"
                                onWheel={blurOnWheel}
                                placeholder={String(form.tax || bm.effectiveTax || 0)}
                                value={bm.tax}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'tax', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                CGST (%)
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="number"
                                min="0"
                                step="any"
                                onWheel={blurOnWheel}
                                placeholder={String(bm.effectiveCgst ?? 0)}
                                value={bm.cgst}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'cgst', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                SGST (%)
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="number"
                                min="0"
                                step="any"
                                onWheel={blurOnWheel}
                                placeholder={String(bm.effectiveSgst ?? 0)}
                                value={bm.sgst}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'sgst', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                IGST (%)
                              </label>
                              <Input
                                disabled={isViewOnly}
                                type="number"
                                min="0"
                                step="any"
                                onWheel={blurOnWheel}
                                placeholder={String(bm.effectiveIgst ?? 0)}
                                value={bm.igst}
                                onChange={(e) =>
                                  updateBrandMappingField(bm.brandId, 'igst', e.target.value)
                                }
                                className="h-8 text-xs bg-white disabled:bg-gray-100"
                              />
                            </div>
                            <div className="flex flex-col justify-end">
                              <label className="h-8 px-2.5 rounded-md border border-gray-200 bg-white inline-flex items-center justify-between gap-2 text-[11px] font-medium text-gray-700 cursor-pointer">
                                <span>Cess Applicable</span>
                                <input
                                  disabled={isViewOnly}
                                  type="checkbox"
                                  checked={Boolean(bm.isCessApplicable)}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    updateBrandMappingField(bm.brandId, 'isCessApplicable', checked);
                                    if (!checked) updateBrandMappingField(bm.brandId, 'cess', '0');
                                  }}
                                  className="accent-[#084E92]"
                                />
                              </label>
                            </div>
                            {bm.isCessApplicable && (
                              <div>
                                <label className="text-[11px] font-medium text-gray-600 block mb-1">
                                  Cess (%)
                                </label>
                                <Input
                                  disabled={isViewOnly}
                                  type="number"
                                  min="0"
                                  step="any"
                                  onWheel={blurOnWheel}
                                  placeholder={String(bm.effectiveCess ?? 0)}
                                  value={bm.cess}
                                  onChange={(e) =>
                                    updateBrandMappingField(bm.brandId, 'cess', e.target.value)
                                  }
                                  className="h-8 text-xs bg-white disabled:bg-gray-100"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 5: Image Upload */}
            <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-xs">
              <label className="text-sm font-semibold text-[#00376C] block mb-2">
                Raw Material Image
              </label>

              <div
                onClick={() => {
                  if (!isViewOnly) imageRef.current?.click();
                }}
                onDragOver={handleDragOver}
                onDragEnter={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`relative border-2 border-dashed rounded-xl h-44 flex flex-col items-center justify-center transition ${isViewOnly
                  ? 'cursor-default border-[#C3C6D1] bg-gray-50/60'
                  : isDragging
                    ? 'border-[#00376C] bg-blue-50/60 ring-2 ring-blue-200 cursor-pointer'
                    : 'border-[#C3C6D1] bg-gray-50/60 hover:bg-gray-100/70 cursor-pointer'
                  }`}
              >
                {form.file || form.imageUrl ? (
                  <div className="flex flex-col items-center gap-2">
                    {/* Relative wrapper around the image thumbnail */}
                    <div className="relative inline-block">
                      <img
                        src={imagePreview}
                        alt="Preview"
                        className="w-24 h-24 rounded-lg object-cover shadow-xs border border-gray-200"
                      />

                      {/* Cross icon positioned directly on top-right of the image */}
                      {!isViewOnly && (
                        <button
                          type="button"
                          onClick={handleRemoveImage}
                          title="Remove Image"
                          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-white border border-gray-200 shadow-md flex items-center justify-center text-gray-500 hover:text-red-500 hover:border-red-200 transition cursor-pointer z-10"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <span className="text-xs text-gray-600 font-medium">
                      {form.file ? form.file.name : 'Existing Image'}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-full bg-[#DEE9FC] flex items-center justify-center mb-2">
                      <UploadCloud className="h-6 w-6 text-[#00376C]" />
                    </div>
                    <p className="text-xs font-semibold text-gray-700">
                      {isDragging ? 'Drop image here' : 'Click or drag and drop to upload'}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-0.5">PNG, JPG or WEBP (Max. 5MB)</p>
                  </>
                )}
              </div>

              <input
                ref={imageRef}
                type="file"
                disabled={isViewOnly}
                accept="image/png,image/jpeg,image/jpg,image/webp"
                className="hidden"
                onChange={handleImageChange}
              />
            </div>
          </div>

          {/* Footer */}
          <div className="border-t p-5 flex justify-end border-[#C3C6D1] flex-col sm:flex-row gap-4">
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="border border-[#00376C] text-[#00376C] px-5 py-2 rounded-lg cursor-pointer hover:bg-blue-50"
              >
                {isViewOnly ? 'Close' : 'Cancel'}
              </button>

              {!isViewOnly && (
                <button
                  type="button"
                  onClick={handleSave}
                  className="bg-[#00376C] text-white px-5 py-2 rounded-lg transition cursor-pointer hover:bg-[#002750]"
                >
                  {editData ? 'Update Material' : 'Save Material'}
                </button>
              )}
            </div>
          </div>
        </div>

        {isTypeModalOpen && (
          <AddRawMaterialModal
            isOpen={isTypeModalOpen}
            onClose={() => setIsTypeModalOpen(false)}
            onSaved={async (newType) => {
              const norm = normalizeType(newType) || newType;
              await fetchTypes(norm || null);
              if (norm?.id != null) {
                set('rawMaterialCatTypeId', String(norm.id));
                set('rawMaterialCatId', '');
                set('rawMaterialSubCatId', '');
                set('brandId', '');
                await fetchCategories(norm.id);
              }
            }}
          />
        )}

        {isCategoryModalOpen && (
          <AddRawMaterialCategoryModal
            isOpen={isCategoryModalOpen}
            onClose={() => setIsCategoryModalOpen(false)}
            onSaved={async (newCat) => {
              const norm = normalizeCategory(newCat) || newCat;
              await fetchAllCategories(norm || null);
              if (form.rawMaterialCatTypeId) {
                await fetchCategories(form.rawMaterialCatTypeId, norm || null);
              }
              if (norm?.id != null) {
                set('rawMaterialCatId', String(norm.id));
              }
            }}
          />
        )}

        {isUnitModalOpen && (
          <AddRawMaterialUnit
            isOpen={isUnitModalOpen}
            onClose={() => setIsUnitModalOpen(false)}
            onSaved={async (newUnit) => {
              const norm = normalizeUnit(newUnit) || newUnit;
              await fetchUnits(norm || null);
              if (norm?.id != null) set('unitId', String(norm.id));
            }}
          />
        )}

        {isBrandModalOpen && (
          <AddRawMaterialBrand
            isOpen={isBrandModalOpen}
            onClose={() => setIsBrandModalOpen(false)}
            onSaved={async (newBrand) => {
              const norm = normalizeBrand(newBrand) || newBrand;
              if (form.rawMaterialCatId) await fetchBrands(form.rawMaterialCatId, norm);
              if (norm?.id != null) {
                setForm((prev) => {
                  const bId = Number(norm.id);
                  const exists = (prev.brandMappings || []).some((bm) => Number(bm.brandId) === bId);
                  const nextMappings = exists
                    ? prev.brandMappings
                    : [
                      ...(prev.brandMappings || []),
                      createEmptyBrandMapping(norm, (prev.brandMappings || []).length === 0),
                    ];
                  return {
                    ...prev,
                    brandId: prev.brandId || String(norm.id),
                    brandMappings: nextMappings,
                  };
                });
              }
            }}
          />
        )}

        {isSubCategoryModalOpen && (
          <AddRawMaterialSubCategoryModal
            isOpen={isSubCategoryModalOpen}
            onClose={() => setIsSubCategoryModalOpen(false)}
            onSaved={async (newSub) => {
              const norm = normalizeSubCategory(newSub) || newSub;
              await fetchAllSubCategories(norm || null);
              if (form.rawMaterialCatId) {
                await fetchSubCategoriesForCategory(form.rawMaterialCatId, norm || null);
              }
              if (norm?.id != null) set('rawMaterialSubCatId', String(norm.id));
            }}
          />
        )}
      </div>
    </Container>
  );
};

export default AddRawMaterialItemModal;