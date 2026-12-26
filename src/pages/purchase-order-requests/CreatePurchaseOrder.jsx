// ============================================
// File: src/pages/CreatePurchaseOrder.jsx
// ============================================

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  ArrowLeft,
  FileText,
  Package,
  Plus,
  PlusCircle,
  Trash2,
  MapPin,
  Phone,
  Mail,
  Pencil,
  Loader2,
  ArrowLeftRight,
  Calendar,
} from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { notify } from '@/utils/toast';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import SearchableSelect from '@/utils/SearchableSelect';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import VendorPriceComparisonModal from './VendorPriceComparisonModal';
import VendorChangeConfirmModal from './VendorChangeConfirmModal';
import {
  VENDOR_APPROVAL_STATUS,
  filterActiveApprovedVendors,
  normalizeVendorStatus,
} from '../vendors/vendorHelper';
import { GenerateStockTransferModal } from './GenerateStockTransferModal';
import { usePurchaseRequisitions } from '../purchase-requisition/utils/usePurchaseRequisitions';
import { usePurchaseOrders } from './utils/usePurchaseOrders';
import {
  checkIsInterState,
  numberToWords,
  formatCurrency,
} from './utils/taxUtils';
import {
  getAllActiveVendors,
  getAllVendorOutletMappings,
  getActiveVendorPriceConfigsByDate,
  getVendorPriceConfigsByVendorId,
  getAllRawMaterialItems,
  getVendorById,
  getCompanyById,
} from '@/services/apiServices';
import {
  getUserIdFromToken,
  getUsernameFromToken,
  getOrgIdFromToken,
} from '../../utils/auth';
import { useOrgScope } from '@/hooks/useOrgScope';
import { OrgTypes } from '@/constants/orgTypes';
import { getApiErrorMessage } from '@/utils/toast';
import { PO_STATUS } from './utils/poStatus';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import RawMaterialSearchPicker from '@/components/common/RawMaterialSearchPicker';
import { formatRemarks } from '@/utils/textUtils';
import BrandDropdown, { toBrandIdPayload, readBrandId, readBrandName } from '@/components/common/BrandDropdown';

const htmlToPlainText = (html = '') => {
  if (!html) return '';

  const temp = document.createElement('div');
  temp.innerHTML = html;

  return (temp.textContent || temp.innerText || '')
    .replace(/\u00a0/g, ' ')
    .trim();
};

const apiDateToInputDate = (str) => {
  if (!str) return '';
  const [d, m, y] = str.split('/');
  if (!d || !m || !y) return '';
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
};


const getTodayForDateInput = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getTodayForApiDate = () => {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

const inputDateToApiDate = (str) => {
  if (!str) return '';
  const [y, m, d] = str.split('-');
  if (!d || !m || !y) return '';
  return `${d}/${m}/${y}`;
};

const formatDisplayDate = (val) => {
  if (!val) return '—';
  if (typeof val === 'string') {
    const s = val.trim();
    if (!s) return '—';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [y, m, d] = s.split('-');
      return `${d}/${m}/${y}`;
    }
    if (s.includes('T')) {
      const datePart = s.split('T')[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        const [y, m, d] = datePart.split('-');
        return `${d}/${m}/${y}`;
      }
    }
  }
  if (val instanceof Date && !isNaN(val)) {
    const d = String(val.getDate()).padStart(2, '0');
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const y = val.getFullYear();
    return `${d}/${m}/${y}`;
  }
  return String(val);
};

const getAvailableStock = (item) => {
  if (typeof item?.currentStock === 'object' && item?.currentStock !== null) {
    return Number(item.currentStock.currentStock ?? item.currentStock.stock ?? item.currentStock.availableStock ?? 0);
  }
  if (typeof item?.currentStock === 'number') {
    return Number(item.currentStock);
  }
  if (item?.availableStock != null) {
    return Number(item.availableStock);
  }
  if (item?.stock != null) {
    return Number(item.stock);
  }
  return 0;
};



const Field = ({ label, value, required }) => (
  <div>
    <label className="text-xs font-medium text-[#475569] mb-1 block">
      {label} {required && <span className="text-red-500">*</span>}
    </label>
    <div className="w-full h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 flex items-center text-xs sm:text-sm text-[#1E293B]">
      {value || '—'}
    </div>
  </div>
);


const DateField = ({ label, value, onChange, min, disabled = false, required = false }) => {
  const displayValue = value ? formatDisplayDate(value) : 'dd/mm/yyyy';

  return (
    <div>
      <label className="text-xs font-medium text-[#475569] mb-1 block">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <div
        className={`relative w-full h-9 rounded-lg border px-2.5 flex items-center justify-between text-xs sm:text-sm transition-colors ${
          disabled
            ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#1E293B] cursor-not-allowed'
            : 'border-[#CBD5E1] bg-white text-[#1E293B] hover:border-[#0B5CAD] focus-within:border-[#0B5CAD] focus-within:ring-1 focus-within:ring-[#0B5CAD]/20'
        }`}
      >
        <span className={value ? '' : 'text-gray-400'}>{displayValue}</span>

        {!disabled && (
          <Calendar size={16} className="text-[#084E92] shrink-0 pointer-events-none" />
        )}

        {!disabled && (
          <input
            type="date"
            value={value || ''}
            min={min}
            onChange={(e) => onChange?.(e.target.value)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        )}
      </div>
    </div>
  );
};

const CreatePurchaseOrder = () => {
  const location = useLocation();
  const { state } = location;
  const { id: routeId } = useParams();
  const navigate = useNavigate();

  const poPerms = usePagePermissions('Purchase Order Requests');
  const approvalPerms = usePagePermissions('Approve Purchase Order');

  const { current: pr, loading: prLoading, error: prError, fetchById } = usePurchaseRequisitions();
  const {
    current: poRecord,
    fetchById: fetchPoById,
    create,
    update,
    loading: poSaving,
    error: poSaveError,
  } = usePurchaseOrders();

  const [vendors, setVendors] = useState([]);
  const [vendorsLoading, setVendorsLoading] = useState(false);

  const [quotationItem, setQuotationItem] = useState(null);

  const [quotations, setQuotations] = useState([]);
  const [quotationsLoading, setQuotationsLoading] = useState(false);

  const [rawMaterials, setRawMaterials] = useState([]);
  const [rawMaterialsLoading, setRawMaterialsLoading] = useState(false);
  const [itemPickError, setItemPickError] = useState('');
  const [manualItems, setManualItems] = useState([]);
  const [deletedRawMaterialIds, setDeletedRawMaterialIds] = useState(new Set());

  const [vendorMap, setVendorMap] = useState({});
  const [poQtyMap, setPoQtyMap] = useState({});
  const [uomMap, setUomMap] = useState({});
  const [priceMap, setPriceMap] = useState({});
  const [discountMap, setDiscountMap] = useState({});
  const [overallDiscountPercentage, setOverallDiscountPercentage] = useState(0);
  const [hsnMap, setHsnMap] = useState({});
  const [gstMap, setGstMap] = useState({});
  const [cessMap, setCessMap] = useState({});
  const [itemRemarksMap, setItemRemarksMap] = useState({});
  // Per-line brand keyed by rawMaterialId: { brandId: number|null, brandName }.
  // A missing entry means "not chosen yet" (BrandDropdown pre-selects the default brand).
  const [brandMap, setBrandMap] = useState({});
  const [openRemarksMap, setOpenRemarksMap] = useState({});
  const toggleItemRemarks = (id) => setOpenRemarksMap((prev) => ({ ...prev, [id]: !prev[id] }));
  const [commonVendorId, setCommonVendorId] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [poDate, setPoDate] = useState(getTodayForDateInput());
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [pendingVendorId, setPendingVendorId] = useState(null);
  const [showVendorChangeModal, setShowVendorChangeModal] = useState(false);
  const [isSwitchingVendor, setIsSwitchingVendor] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [rowSelection, setRowSelection] = useState({});
  const [showStockTransferModal, setShowStockTransferModal] = useState(false);

  const [termsAndConditions, setTermsAndConditions] = useState('');

  const [otherCosts, setOtherCosts] = useState(() => {
    const initial = poRecord?.otherCosts || state?.otherCosts;
    if (Array.isArray(initial) && initial.length > 0) {
      return initial.map((c, i) => ({
        id: c.id || Date.now() + i,
        label: c.label || '',
        cost: c.cost !== undefined && c.cost !== null ? String(c.cost) : '',
      }));
    }
    return [{ id: Date.now(), label: '', cost: '' }];
  });

  const handleAddOtherCost = () => {
    setOtherCosts((prev) => [...prev, { id: Date.now() + Math.random(), label: '', cost: '' }]);
  };

  const handleRemoveOtherCost = (id) => {
    setOtherCosts((prev) => {
      if (prev.length <= 1) {
        return [{ id: Date.now(), label: '', cost: '' }];
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleOtherCostChange = (id, field, value) => {
    setOtherCosts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const totalOtherCosts = useMemo(() => {
    return otherCosts.reduce((sum, item) => {
      const val = Number(item.cost);
      return sum + (!isNaN(val) && val > 0 ? val : 0);
    }, 0);
  }, [otherCosts]);

  const {
    loading: outletsLoading,
    orgType,
    units: outlets,
    selectedUnitId: orgScopeOutletId,
    getSubOutlets,
  } = useOrgScope();

  const hasOutletDropdownAccess = orgType === OrgTypes.GROUP || orgType === OrgTypes.SUB_COMPANY;
  const isOutletUser = orgType === OrgTypes.OUTLET || orgType === 'OUTLET' || (!hasOutletDropdownAccess && !outletsLoading);
  const [selectedOutletId, setSelectedOutletId] = useState(
    state?.outletId != null ? String(state.outletId) : '',
  );
  const [selectedSubOutletId, setSelectedSubOutletId] = useState(
    state?.subOutletId != null ? String(state.subOutletId) : '',
  );
  const [subOutlets, setSubOutlets] = useState([]);
  const [subOutletsLoading, setSubOutletsLoading] = useState(false);

  const activeOutletId =
    selectedOutletId ||
    (poRecord?.outletId != null ? String(poRecord.outletId) : '') ||
    (pr?.outletId != null ? String(pr.outletId) : '') ||
    (state?.outletId != null ? String(state.outletId) : '') ||
    (isOutletUser ? (orgScopeOutletId != null ? String(orgScopeOutletId) : (getOrgIdFromToken() ? String(getOrgIdFromToken()) : '')) : '');

  // Populate subOutlets from useOrgScope for activeOutletId
  useEffect(() => {
    if (!activeOutletId) {
      setSubOutlets([]);
      return;
    }
    const list = getSubOutlets(activeOutletId);
    setSubOutlets(Array.isArray(list) ? list : []);
    setSubOutletsLoading(false);
  }, [activeOutletId, getSubOutlets]);

  useEffect(() => {
    if (pr?.subOutletId && !selectedSubOutletId) {
      setSelectedSubOutletId(String(pr.subOutletId));
    }
    if (poRecord?.subOutletId && !selectedSubOutletId) {
      setSelectedSubOutletId(String(poRecord.subOutletId));
    }
  }, [pr?.subOutletId, poRecord?.subOutletId, selectedSubOutletId]);

  const isEditRoute = location.pathname.includes('/edit-purchase-order') || !!routeId;
  const isEditingExistingPo = isEditRoute && !state?.isCopyPr;
  const targetPoId = isEditingExistingPo ? (routeId || state?.id) : null;
  const isCopyPr = !!state?.isCopyPr;
  const isGeneratePo = Boolean(
    state?.isGeneratePo ||
    (state?.stage === 'PR_NO_PO' && !state?.isCopyPr && !isEditingExistingPo),
  );
  const isSingleVendorPo = !isGeneratePo && (isEditingExistingPo || Boolean(state?.reviewMode) || Boolean(poRecord?.id && (poRecord?.vendorId || poRecord?.billTo)));

  const [fetchedVendorAddress, setFetchedVendorAddress] = useState(null);
  const [fetchedShipTo, setFetchedShipTo] = useState(null);
  const [fetchedBillTo, setFetchedBillTo] = useState(null);

  // Vendor / Supplier details (from poRecord.supplierAddress or fetched dynamically)
  const vendorAddressData = useMemo(() => {
    if (fetchedVendorAddress) return fetchedVendorAddress;
    if (poRecord?.supplierAddress) {
      return {
        vendorId: poRecord.vendorId,
        vendorName: poRecord.vendorName,
        isGstApplicable: poRecord.isGstApplicable ?? true,
        addressLine1: poRecord.supplierAddress.addressLine1 || '',
        addressLine2: poRecord.supplierAddress.addressLine2 || '',
        cityName: poRecord.supplierAddress.cityName || '',
        stateId: poRecord.supplierAddress.stateId,
        stateName: poRecord.supplierAddress.stateName || '',
        countryName: poRecord.supplierAddress.countryName || '',
        pincode: poRecord.supplierAddress.pincode || '',
        phoneNumber: poRecord.supplierAddress.phoneNumber || '',
        gstNumber: poRecord.gstNumber || '',
        panNumber: poRecord.panNumber || '',
      };
    }
    return null;
  }, [fetchedVendorAddress, poRecord]);

  // Billing entity (Sub-Company)
  const billToOrg = poRecord?.billTo || state?.billTo || fetchedBillTo || null;

  // Delivery outlet
  const shipTo = fetchedShipTo || poRecord?.shipTo || state?.shipTo || null;

  // Inter-state supply check between Supplier and Ship To
  const isInterState = useMemo(() => checkIsInterState(vendorAddressData, shipTo), [vendorAddressData, shipTo]);

  // Fetch or update supplier address dynamically whenever selected vendor changes
  useEffect(() => {
    // If editing existing PO and poRecord is still loading, wait for it
    if (isEditingExistingPo && !poRecord) {
      return;
    }

    const currentVendorId = commonVendorId || poRecord?.vendorId || state?.vendorId || Object.values(vendorMap).find(Boolean);
    if (!currentVendorId) {
      setFetchedVendorAddress(null);
      return;
    }

    // If poRecord already has supplierAddress for this vendor, use it directly without API call
    if (poRecord?.supplierAddress && String(poRecord.vendorId) === String(currentVendorId)) {
      setFetchedVendorAddress(null);
      return;
    }

    let isCancelled = false;
    getVendorById(currentVendorId)
      .then((res) => {
        if (isCancelled) return;
        const v = res?.data?.data ?? res?.data;
        if (v) {
          setFetchedVendorAddress({
            vendorId: v.id,
            vendorName: v.name || v.vendorName || v.companyName,
            isGstApplicable:
              v.isGstApplicable !== undefined && v.isGstApplicable !== null
                ? Boolean(v.isGstApplicable)
                : false,
            addressLine1: v.addressLine1 || v.address,
            addressLine2: v.addressLine2,
            cityName: v.cityName || v.city,
            stateId: v.stateId,
            stateName: v.stateName || v.state,
            countryName: v.countryName || v.country,
            pincode: v.pincode,
            phoneNumber: v.phoneNumber || v.phone,
            gstNumber: v.gstNumber || v.gstin,
            panNumber: v.panNumber || v.pan,
          });
        }
      })
      .catch(() => {
        if (!isCancelled) setFetchedVendorAddress(null);
      });
    return () => {
      isCancelled = true;
    };
  }, [commonVendorId, isEditingExistingPo, poRecord, state?.vendorId, vendorMap]);

  // Fetch or update outlet shipping address whenever selected outlet changes
  useEffect(() => {
    // If editing existing PO and poRecord is still loading, wait for it
    if (isEditingExistingPo && !poRecord) {
      return;
    }

    const outletId = activeOutletId || selectedOutletId || poRecord?.outletId || state?.outletId || pr?.outletId;
    if (!outletId) {
      setFetchedShipTo(null);
      return;
    }

    // If poRecord already has shipTo for this outlet, use it directly without API call
    if (poRecord?.shipTo && String(poRecord.outletId) === String(outletId)) {
      setFetchedShipTo(null);
      return;
    }

    let isCancelled = false;
    getCompanyById(outletId)
      .then((res) => {
        if (isCancelled) return;
        const c = res?.data?.data ?? res?.data;
        if (c) {
          setFetchedShipTo({
            id: c.id,
            companyNameEnglish: c.companyNameEnglish || c.name,
            companyCode: c.companyCode || c.code,
            addressEnglish: c.addressEnglish || c.address,
            addressline2: c.addressline2,
            cityName: c.cityName || c.city,
            stateId: c.stateId,
            stateName: c.stateName || c.state,
            countryName: c.countryName || c.country,
            pincode: c.pincode,
            mobilenumber: c.mobilenumber || c.phone,
            emailid: c.emailid || c.email,
            gstNumber: c.gstNumber,
            panNumber: c.panNumber,
          });

          if (!poRecord?.billTo && !state?.billTo) {
            if (c.parentId) {
              getCompanyById(c.parentId)
                .then((bRes) => {
                  if (isCancelled) return;
                  const b = bRes?.data?.data ?? bRes?.data;
                  if (b) setFetchedBillTo(b);
                })
                .catch(() => {});
            } else if (c.orgType === 'SUB_COMPANY' || c.orgType === 'COMPANY') {
              setFetchedBillTo(c);
            }
          }
        }
      })
      .catch(() => {
        if (!isCancelled) setFetchedShipTo(null);
      });
    return () => {
      isCancelled = true;
    };
  }, [activeOutletId, isEditingExistingPo, poRecord, selectedOutletId, state?.outletId, pr?.outletId]);

  const reviewMode = state?.reviewMode;
  const isApproveMode = reviewMode === 'approve';
  const isRejectMode = reviewMode === 'reject';
  const isReviewMode = isApproveMode || isRejectMode;

  const currentPerms = isReviewMode ? approvalPerms : poPerms;
  const canView = currentPerms.canView;
  const canAdd = currentPerms.canAdd;
  const canEdit = currentPerms.canEdit;
  const canDelete = currentPerms.canDelete;

  const isExistingInProgress =
    poRecord?.rawStatus === PO_STATUS.IN_PROGRESS ||
    state?.rawStatus === PO_STATUS.IN_PROGRESS ||
    state?.status === 'IN_PROGRESS';
  const canPerformAction = isEditingExistingPo ? canEdit : canAdd;
  const isReadOnly = isReviewMode ? (!canEdit || isRejectMode) : !canPerformAction;

  useEffect(() => {
    if (!selectedOutletId && orgScopeOutletId) {
      setSelectedOutletId(String(orgScopeOutletId));
    }
  }, [selectedOutletId, orgScopeOutletId]);

  useEffect(() => {
    if (poRecord?.outletId && !selectedOutletId) {
      setSelectedOutletId(String(poRecord.outletId));
    }
  }, [poRecord?.outletId, selectedOutletId]);

  useEffect(() => {
    if (isEditingExistingPo && targetPoId) {
      fetchPoById(targetPoId);
    }
  }, [isEditingExistingPo, targetPoId, fetchPoById]);

  useEffect(() => {
    const prTargetId =
      state?.prId ||
      state?.purchaseRequisitionId ||
      poRecord?.purchaseRequisitionId ||
      poRecord?.prId ||
      (!isEditingExistingPo ? state?.id : undefined);

    if (prTargetId && !pr) {
      fetchById(prTargetId);
    }
  }, [state?.prId, state?.purchaseRequisitionId, state?.id, isEditingExistingPo, poRecord?.purchaseRequisitionId, poRecord?.prId, pr, fetchById]);

  useEffect(() => {
    if (isEditingExistingPo || !pr?.details) return;
    setPoQtyMap((prev) => {
      const next = { ...prev };
      pr.details.forEach((d) => {
        if (next[d.rawMaterialId] === undefined) next[d.rawMaterialId] = d.quantity;
      });
      return next;
    });
    setUomMap((prev) => {
      const next = { ...prev };
      pr.details.forEach((d) => {
        if (next[d.rawMaterialId] === undefined && (d.uomId || d.uomName)) {
          next[d.rawMaterialId] = { uomId: d.uomId, uomName: d.uomName };
        }
      });
      return next;
    });
    setItemRemarksMap((prev) => {
      const next = { ...prev };
      pr.details.forEach((d) => {
        if (next[d.rawMaterialId] === undefined && d.remarks) {
          next[d.rawMaterialId] = d.remarks;
        }
      });
      return next;
    });
    // Carry the PR line's brand forward to the PO line (null stays "Without Brand").
    setBrandMap((prev) => {
      const next = { ...prev };
      pr.details.forEach((d) => {
        if (next[d.rawMaterialId] === undefined) {
          next[d.rawMaterialId] = { brandId: readBrandId(d), brandName: readBrandName(d) };
        }
      });
      return next;
    });
  }, [pr, isEditingExistingPo]);

  // Load PO Record into form states when in edit mode
  useEffect(() => {
    if (!isEditingExistingPo || !poRecord) return;
    if (poRecord.poDate) setPoDate(apiDateToInputDate(poRecord.poDate));
    if (poRecord.expectedDeliveryDate) {
      setExpectedDeliveryDate(apiDateToInputDate(poRecord.expectedDeliveryDate));
    }
    if (poRecord.remarks) setRemarks(poRecord.remarks);
    if (poRecord.termsAndConditions) setTermsAndConditions(htmlToPlainText(poRecord.termsAndConditions));
    if (poRecord.discountPercentage != null) {
      setOverallDiscountPercentage(Number(poRecord.discountPercentage) || 0);
    }
    if (poRecord.vendorId && !commonVendorId) {
      setCommonVendorId(String(poRecord.vendorId));
    }
    if (poRecord.outletId && !selectedOutletId) {
      setSelectedOutletId(String(poRecord.outletId));
    }

    const qtyNext = {};
    const uomNext = {};
    const priceNext = {};
    const discountNext = {};
    const vendorNext = {};
    const remarksNext = {};
    const hsnNext = {};
    const gstNext = {};
    const cessNext = {};
    const brandNext = {};

    (poRecord.details || []).forEach((d) => {
      qtyNext[d.rawMaterialId] = d.orderedQuantity ?? d.quantity ?? 0;
      brandNext[d.rawMaterialId] = { brandId: readBrandId(d), brandName: readBrandName(d) };
      if (d.uomId || d.uomName) {
        uomNext[d.rawMaterialId] = { uomId: d.uomId, uomName: d.uomName };
      }
      priceNext[d.rawMaterialId] = d.unitPrice;
      discountNext[d.rawMaterialId] = Number(d.discountPercentage) || 0;
      if (d.vendorId) vendorNext[d.rawMaterialId] = d.vendorId;
      if (d.remarks) remarksNext[d.rawMaterialId] = d.remarks;
      if (d.hsnCode) hsnNext[d.rawMaterialId] = d.hsnCode;
      if (d.cess != null && d.cess !== '') cessNext[d.rawMaterialId] = Number(d.cess);

      const hasCgst = d.cgst != null && Number(d.cgst) > 0;
      const hasSgst = d.sgst != null && Number(d.sgst) > 0;
      const hasIgst = d.igst != null && Number(d.igst) > 0;
      const hasTax = d.tax != null && Number(d.tax) > 0;

      if (hasIgst) gstNext[d.rawMaterialId] = Number(d.igst);
      else if (hasCgst && hasSgst) gstNext[d.rawMaterialId] = Number(d.cgst) + Number(d.sgst);
      else if (hasCgst) gstNext[d.rawMaterialId] = Number(d.cgst) * 2;
      else if (hasTax) gstNext[d.rawMaterialId] = Number(d.tax);
      else gstNext[d.rawMaterialId] = 18;
    });

    setPoQtyMap((prev) => ({ ...prev, ...qtyNext }));
    setUomMap((prev) => ({ ...prev, ...uomNext }));
    setPriceMap((prev) => ({ ...prev, ...priceNext }));
    setDiscountMap((prev) => ({ ...prev, ...discountNext }));
    setVendorMap((prev) => ({ ...prev, ...vendorNext }));
    setItemRemarksMap((prev) => ({ ...prev, ...remarksNext }));
    setHsnMap((prev) => ({ ...prev, ...hsnNext }));
    setGstMap((prev) => ({ ...prev, ...gstNext }));
    setCessMap((prev) => ({ ...prev, ...cessNext }));
    setBrandMap((prev) => ({ ...prev, ...brandNext }));
    if (poRecord.otherCosts && Array.isArray(poRecord.otherCosts) && poRecord.otherCosts.length > 0) {
      setOtherCosts(
        poRecord.otherCosts.map((c, i) => ({
          id: c.id || Date.now() + i,
          label: c.label || '',
          cost: c.cost !== undefined && c.cost !== null ? String(c.cost) : '',
        }))
      );
    }
  }, [poRecord, isEditingExistingPo]);

  const [vendorOutletMappings, setVendorOutletMappings] = useState([]);

  const loadVendorOutletMappings = useCallback(async () => {
    try {
      const res = await getAllVendorOutletMappings();
      const raw = res?.data?.data ?? res?.data ?? res ?? [];
      setVendorOutletMappings(Array.isArray(raw) ? raw : []);
    } catch (err) {
      console.error('Failed to load vendor outlet mappings', err);
    }
  }, []);

  useEffect(() => {
    loadVendorOutletMappings();
  }, [loadVendorOutletMappings]);

  useEffect(() => {
    (async () => {
      setVendorsLoading(true);
      try {
        const res = await getAllActiveVendors();
        const raw = res?.data?.data ?? res?.data ?? res ?? [];
        const list = filterActiveApprovedVendors(Array.isArray(raw) ? raw : []).map((v) => {
          const personName = (v.fullName || v.vendorName || v.name || '').trim();
          const companyName = (v.companyName || v.companyNameEnglish || v.tradeName || v.gstRegisteredName || '').trim();

          let displayName = companyName;
          if (companyName && personName && companyName.toLowerCase() !== personName.toLowerCase()) {
            displayName = `${companyName} (${personName})`;
          } else {
            displayName = companyName || personName || `Vendor #${v.id}`;
          }

          return {
            id: v.id,
            name: displayName,
            personName,
            companyName,
            isGstApplicable:
              v.isGstApplicable !== undefined && v.isGstApplicable !== null
                ? Boolean(v.isGstApplicable)
                : false,
            gstNumber: v.gstNumber || v.gstin || '',
            rawVendor: v,
          };
        });
        setVendors(list);
      } catch (err) {
        console.error('Failed to load vendors', err);
      } finally {
        setVendorsLoading(false);
      }
    })();
  }, []);

  const mappedVendors = useMemo(() => {
    if (!activeOutletId || !vendorOutletMappings.length) return vendors;
    const mappedVendorIds = new Set(
      vendorOutletMappings
        .filter((m) => String(m.outletId) === String(activeOutletId))
        .map((m) => Number(m.vendorId)),
    );
    const filtered = vendors.filter((v) => mappedVendorIds.has(Number(v.id)));
    return filtered.length > 0 ? filtered : vendors;
  }, [vendors, vendorOutletMappings, activeOutletId]);

  const activeVendorObj = useMemo(() => {
    const targetId =
      commonVendorId ||
      poRecord?.vendorId ||
      state?.vendorId ||
      vendorAddressData?.vendorId ||
      Object.values(vendorMap).find(Boolean);
    if (!targetId) return null;
    return vendors.find((v) => String(v.id) === String(targetId)) || null;
  }, [vendors, commonVendorId, poRecord?.vendorId, state?.vendorId, vendorAddressData?.vendorId, vendorMap]);

  const isGstApplicable = useMemo(() => {
    if (activeVendorObj && activeVendorObj.isGstApplicable !== undefined && activeVendorObj.isGstApplicable !== null) {
      return Boolean(activeVendorObj.isGstApplicable);
    }
    if (poRecord && poRecord.isGstApplicable !== undefined && poRecord.isGstApplicable !== null) {
      return Boolean(poRecord.isGstApplicable);
    }
    if (vendorAddressData && vendorAddressData.isGstApplicable !== undefined && vendorAddressData.isGstApplicable !== null) {
      return Boolean(vendorAddressData.isGstApplicable);
    }
    if (state && state.isGstApplicable !== undefined && state.isGstApplicable !== null) {
      return Boolean(state.isGstApplicable);
    }
    return false;
  }, [activeVendorObj, poRecord, vendorAddressData, state]);

  const handleVendorChange = async (rawMaterialId, vendorId) => {
    if (!vendorId) {
      setVendorMap((prev) => {
        const next = { ...prev };
        delete next[rawMaterialId];
        return next;
      });
      setPriceMap((prev) => ({
        ...prev,
        [rawMaterialId]: '',
      }));
      return;
    }

    try {
      const res = await getVendorPriceConfigsByVendorId(Number(vendorId));
      const raw = res?.data?.data ?? res?.data ?? res ?? [];
      const configs = Array.isArray(raw) ? raw : [];
      const matched = configs.find((c) => Number(c.rawMaterialId) === Number(rawMaterialId));

      setVendorMap((prev) => ({
        ...prev,
        [rawMaterialId]: vendorId,
      }));
      setPriceMap((prev) => ({
        ...prev,
        [rawMaterialId]: matched?.price != null && Number(matched.price) > 0 ? matched.price : '',
      }));
    } catch (err) {
      console.error('Failed to fetch vendor price for raw material', err);
      setVendorMap((prev) => ({
        ...prev,
        [rawMaterialId]: vendorId,
      }));
      setPriceMap((prev) => ({
        ...prev,
        [rawMaterialId]: '',
      }));
    }
  };

  useEffect(() => {
    (async () => {
      const targetOrg = activeOutletId;
      if (!targetOrg) {
        setRawMaterials([]);
        return;
      }
      setRawMaterialsLoading(true);
      try {
        const targetSub =
          selectedSubOutletId ||
          poRecord?.subOutletId ||
          pr?.subOutletId ||
          state?.subOutletId ||
          '';
        const res = await getAllRawMaterialItems(0, 0, true, '', '', '', targetOrg, targetSub);
        const raw = res?.data?.data?.['Raw Material Details'] || res?.data?.['Raw Material Details'] || [];
        const rawItems = Array.isArray(raw) ? raw : [];

        setRawMaterials(rawItems);
      } catch (err) {
        console.error('Failed to load raw materials', err);
        setRawMaterials([]);
      } finally {
        setRawMaterialsLoading(false);
      }
    })();
  }, [
    activeOutletId,
    selectedSubOutletId,
    poRecord?.subOutletId,
    pr?.subOutletId,
    state?.subOutletId,
  ]);

  const handleOverallDiscountChange = (value) => {
    const discount = Math.max(0, Math.min(100, Number(value) || 0));
    setOverallDiscountPercentage(value);
    setDiscountMap((prev) => {
      const next = { ...prev };
      purchaseItems.forEach((item) => {
        next[item.rawMaterialId] = discount;
      });
      return next;
    });
  };

  const handleItemDiscountChange = (rawMaterialId, value) => {
    const v = value === '' ? '' : Math.max(0, Math.min(100, Number(value)));
    setDiscountMap((prev) => {
      const next = { ...prev, [rawMaterialId]: v };
      let sub = 0;
      let disc = 0;
      includedItems.forEach((item) => {
        const q = Number(poQtyMap[item.rawMaterialId]) || 0;
        const p = Number(priceMap[item.rawMaterialId]) || 0;
        const d = item.rawMaterialId === rawMaterialId ? (Number(v) || 0) : (Number(next[item.rawMaterialId]) || 0);
        const base = q * p;
        sub += base;
        disc += (base * d) / 100;
      });
      const effectivePct = sub > 0 ? Number(((disc / sub) * 100).toFixed(2)) : (Number(v) || 0);
      setOverallDiscountPercentage(effectivePct);
      return next;
    });
  };

  const handleGlobalVendorChange = async (vendorId) => {
    if (!vendorId) {
      setCommonVendorId('');
      return;
    }

    if (isSingleVendorPo) {
      const currentVendorId = commonVendorId || poRecord?.vendorId || state?.vendorId || '';
      if (String(vendorId) === String(currentVendorId)) return;
      setPendingVendorId(vendorId);
      setShowVendorChangeModal(true);
    } else {
      setCommonVendorId(vendorId);
      const selectedVendor = vendors.find(
        (vendor) => String(vendor.id) === String(vendorId)
      );

      if (selectedVendor?.rawVendor?.termsAndConditions) {
        setTermsAndConditions(htmlToPlainText(selectedVendor.rawVendor.termsAndConditions));
      } else {
        setTermsAndConditions('');
      }
      applyCommonVendorToChecked(vendorId, rowSelection, purchaseItems);
    }
  };

  const handleConfirmVendorChange = async () => {
    if (!pendingVendorId) return;
    setIsSwitchingVendor(true);
    try {
      await applyVendorSwitch(pendingVendorId);
      const selectedVendor = vendors.find(
        (vendor) => String(vendor.id) === String(pendingVendorId)
      );

      if (selectedVendor?.rawVendor?.termsAndConditions) {
        setTermsAndConditions(htmlToPlainText(selectedVendor.rawVendor.termsAndConditions));
      } else {
        setTermsAndConditions('');
      }
      setShowVendorChangeModal(false);
      setPendingVendorId(null);
    } finally {
      setIsSwitchingVendor(false);
    }
  };

  const applyVendorSwitch = async (vendorId) => {
    const vendorObj = vendors.find((v) => String(v.id) === String(vendorId));
    const vendorName = vendorObj?.name || 'Selected Vendor';

    let configs = [];
    try {
      const res = await getVendorPriceConfigsByVendorId(Number(vendorId));
      const raw = res?.data?.data ?? res?.data ?? res ?? [];
      configs = Array.isArray(raw) ? raw : [];
    } catch (err) {
      console.error('Failed to fetch vendor price configs', err);
    }

    const priceLookup = {};
    configs.forEach((c) => {
      if (c?.rawMaterialId != null && c.price != null) {
        priceLookup[Number(c.rawMaterialId)] = c.price;
      }
    });

    setCommonVendorId(vendorId);

    setVendorMap((prev) => {
      const next = { ...prev };
      purchaseItems.forEach((item) => {
        if (item?.rawMaterialId) {
          next[item.rawMaterialId] = vendorId;
        }
      });
      return next;
    });

    setPriceMap((prev) => {
      const next = { ...prev };
      purchaseItems.forEach((item) => {
        if (item?.rawMaterialId) {
          const p = priceLookup[Number(item.rawMaterialId)];
          next[item.rawMaterialId] = p != null && Number(p) > 0 ? p : '';
        }
      });
      return next;
    });

    try {
      const vendorRes = await getVendorById(Number(vendorId));
      const v = vendorRes?.data?.data ?? vendorRes?.data;
      if (v) {
        const newBillTo = {
          vendorId: v.id,
          vendorName: v.name || v.vendorName || v.companyName,
          isGstApplicable:
            v.isGstApplicable !== undefined && v.isGstApplicable !== null
              ? Boolean(v.isGstApplicable)
              : false,
          addressLine1: v.addressLine1 || v.address,
          addressLine2: v.addressLine2,
          cityName: v.cityName || v.city,
          stateId: v.stateId,
          stateName: v.stateName || v.state,
          countryName: v.countryName || v.country,
          pincode: v.pincode,
          phoneNumber: v.phoneNumber || v.phone,
          gstNumber: v.gstNumber || v.gstin,
          panNumber: v.panNumber || v.pan,
        };
        setFetchedVendorAddress(newBillTo);

        const outletId = activeOutletId || selectedOutletId || poRecord?.outletId || state?.outletId || pr?.outletId;
        let currentShipTo = shipTo || poRecord?.shipTo;
        if (!currentShipTo && outletId) {
          const companyRes = await getCompanyById(Number(outletId));
          const c = companyRes?.data?.data ?? companyRes?.data;
          if (c) {
            currentShipTo = {
              id: c.id,
              companyNameEnglish: c.companyNameEnglish || c.name,
              cityName: c.cityName || c.city,
              stateId: c.stateId,
              stateName: c.stateName || c.state,
            };
            setFetchedShipTo(currentShipTo);
          }
        }

        purchaseItems.forEach((item) => {
          const defaultTax = item.tax != null && Number(item.tax) > 0 ? Number(item.tax) : 18;
          setGstMap((prev) => ({ ...prev, [item.rawMaterialId]: prev[item.rawMaterialId] ?? defaultTax }));
        });

        notify.success(`Vendor switched to ${vendorName}. Prices and tax rates recalculated.`);
      }
    } catch (err) {
      console.error('Failed to fetch new vendor details', err);
      notify.error(err, 'Failed to fetch vendor details.');
    }
  };

  const applyCommonVendorToChecked = async (vendorId, selection, rows, passedConfigs = null, passedVendorName = null) => {
    if (!vendorId) return;
    const selectedIndexes = Object.keys(selection).filter((k) => selection[k]);
    if (selectedIndexes.length === 0) return;

    const targetRows = selectedIndexes.map((idx) => rows[Number(idx)]).filter(Boolean);
    if (targetRows.length === 0) return;

    let configs = passedConfigs;
    if (!configs) {
      try {
        const res = await getVendorPriceConfigsByVendorId(Number(vendorId));
        const raw = res?.data?.data ?? res?.data ?? res ?? [];
        configs = Array.isArray(raw) ? raw : [];
      } catch (err) {
        console.error('Failed to fetch vendor price configs for checked items', err);
        configs = [];
      }
    }

    const priceLookup = {};
    configs.forEach((c) => {
      if (c?.rawMaterialId != null && c.price != null) {
        priceLookup[Number(c.rawMaterialId)] = c.price;
      }
    });

    setVendorMap((prev) => {
      const next = { ...prev };
      targetRows.forEach((item) => {
        if (item?.rawMaterialId) {
          next[item.rawMaterialId] = vendorId;
        }
      });
      return next;
    });

    setPriceMap((prev) => {
      const next = { ...prev };
      targetRows.forEach((item) => {
        if (item?.rawMaterialId) {
          const p = priceLookup[Number(item.rawMaterialId)];
          next[item.rawMaterialId] = p != null && Number(p) > 0 ? p : '';
        }
      });
      return next;
    });
  };

  const handleAddRawMaterialItem = async (item) => {
    const uomId = item.currentStock?.unitId ?? item.unitId ?? item.unit?.id ?? 0;
    const uomName =
      item.currentStock?.unitName ||
      item.currentStock?.unitSymbol ||
      item.unit?.nameEnglish ||
      item.unit?.symbolEnglish ||
      item.unitName ||
      '';

    if (!uomId || !uomName) {
      setItemPickError(
        `"${item.nameEnglish}" has no unit configured and can't be added. Set a unit on the item first.`,
      );
      return;
    }
    setItemPickError('');

    setUomMap((prev) => ({
      ...prev,
      [item.id]: { uomId, uomName },
    }));

    const targetVendor = isSingleVendorPo
      ? (commonVendorId || poRecord?.vendorId || state?.vendorId || '')
      : (commonVendorId || '');

    let vendorAssigned = targetVendor;
    let initialPrice =
      item.supplierRate != null && Number(item.supplierRate) > 0 ? item.supplierRate : '';

    if (targetVendor) {
      try {
        const res = await getVendorPriceConfigsByVendorId(Number(targetVendor));
        const raw = res?.data?.data ?? res?.data ?? res ?? [];
        const configs = Array.isArray(raw) ? raw : [];
        const matched = configs.find((c) => Number(c.rawMaterialId) === Number(item.id));
        initialPrice =
          matched?.price != null && Number(matched.price) > 0 ? matched.price : initialPrice;
      } catch (err) {
        console.error('Failed to verify vendor config for added item', err);
        initialPrice = '';
      }
    }

    if (vendorAssigned) {
      setVendorMap((prev) => ({ ...prev, [item.id]: String(vendorAssigned) }));
    }

    setDeletedRawMaterialIds((prev) => {
      const next = new Set(prev);
      next.delete(String(item.id));
      return next;
    });

    const inBaseline = (isEditingExistingPo ? poRecord?.details : pr?.details)?.some(
      (d) => String(d.rawMaterialId) === String(item.id),
    );

    if (!inBaseline) {
      // New material line: clear any brand so the material's default brand is pre-selected.
      setBrandMap((prev) => {
        if (prev[item.id] === undefined) return prev;
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setManualItems((prev) => {
        if (prev.some((m) => String(m.rawMaterialId) === String(item.id))) return prev;
        return [
          ...prev,
          {
            rawMaterialId: item.id,
            itemName: item.nameEnglish,
            unit: uomName,
            uomId,
            uomName,
            vendorId: vendorAssigned || null,
          },
        ];
      });
    }

    setPoQtyMap((prev) => ({ ...prev, [item.id]: prev[item.id] || 1 }));
    setPriceMap((prev) => ({ ...prev, [item.id]: prev[item.id] ?? initialPrice }));
    setDiscountMap((prev) => ({ ...prev, [item.id]: prev[item.id] ?? overallDiscountPercentage ?? 0 }));
    if (item.hsnCode) {
      setHsnMap((prev) => ({ ...prev, [item.id]: prev[item.id] ?? item.hsnCode }));
    }
    const itemTax = item.tax != null && item.tax !== '' ? Number(item.tax) : 18;
    setGstMap((prev) => ({ ...prev, [item.id]: prev[item.id] ?? itemTax }));
    const itemCess = item.isCessApplicable ? (item.cess != null && item.cess !== '' ? Number(item.cess) : 0) : 0;
    setCessMap((prev) => ({ ...prev, [item.id]: prev[item.id] ?? itemCess }));
  };

  const handleUnitChange = (rawMaterialId, selectedUnitId) => {
    const rm = rawMaterials.find((r) => r.id === rawMaterialId);
    const allowedList = Array.isArray(rm?.allowedUnits) && rm.allowedUnits.length > 0
      ? rm.allowedUnits
      : (rm?.unit ? [rm.unit] : []);
    const selected = allowedList.find((u) => String(u.id) === String(selectedUnitId));
    if (selected) {
      const uName = selected.nameEnglish || selected.symbolEnglish || `Unit #${selected.id}`;
      setUomMap((prev) => ({
        ...prev,
        [rawMaterialId]: { uomId: Number(selected.id), uomName: uName },
      }));
    } else if (selectedUnitId) {
      setUomMap((prev) => ({
        ...prev,
        [rawMaterialId]: { uomId: Number(selectedUnitId), uomName: prev[rawMaterialId]?.uomName || '' },
      }));
    }
  };

  const handleRemoveItem = (rawMaterialId) => {
    setDeletedRawMaterialIds((prev) => {
      const next = new Set(prev);
      next.add(String(rawMaterialId));
      return next;
    });
    setManualItems((prev) => prev.filter((m) => String(m.rawMaterialId) !== String(rawMaterialId)));
    setPoQtyMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setUomMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setPriceMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setDiscountMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setVendorMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setHsnMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setGstMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setCessMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
    setBrandMap((prev) => {
      const next = { ...prev };
      delete next[rawMaterialId];
      return next;
    });
  };

  const openQuotationModal = async (item) => {
    const enteredQty = poQtyMap[item.rawMaterialId];
    const currentQty =
      enteredQty !== undefined && enteredQty !== ''
        ? enteredQty
        : (item.approvedQty ?? item.quantity ?? null);

    setQuotationItem({
      ...item,
      quantity: currentQty,
      approvedQty: currentQty,
      outletId: activeOutletId ? Number(activeOutletId) : undefined,
    });
    setQuotations([]);
    setQuotationsLoading(true);
    try {
      const targetOrgId = activeOutletId ? Number(activeOutletId) : getOrgIdFromToken();
      const res = await getActiveVendorPriceConfigsByDate({
        isNullConsidered: false,
        organizationId: targetOrgId,
        rawMaterialId: item.rawMaterialId,
        targetDate: getTodayForApiDate(),
      });
      const raw = res?.data?.data ?? res?.data ?? res ?? [];
      const mappedVendorIds = new Set(
        vendorOutletMappings
          .filter((m) => String(m.outletId) === String(activeOutletId))
          .map((m) => Number(m.vendorId)),
      );
      const activeVendorIds = new Set(vendors.map((v) => Number(v.id)));
      const list = (Array.isArray(raw) ? raw : [])
        .filter((c) => {
          if (c?.isActive === false || c?.vendorIsActive === false || c?.active === false) {
            return false;
          }
          if (
            c?.vendorStatus &&
            normalizeVendorStatus(c.vendorStatus) !== VENDOR_APPROVAL_STATUS.APPROVED
          ) {
            return false;
          }
          if (!vendorsLoading && vendors.length > 0 && c?.vendorId != null) {
            return activeVendorIds.has(Number(c.vendorId));
          }
          return true;
        })
        .map((c) => ({
          id: c.id,
          vendorId: c.vendorId,
          vendorName: c.vendorName ?? `Vendor #${c.vendorId}`,
          vendorCode: c.vendorCode ?? null,
          vendorCompanyName: c.vendorCompanyName ?? null,
          price: c.price ?? 0,
          isMapped: !!c.isMapped || mappedVendorIds.has(Number(c.vendorId)),
        }));
      setQuotations(list);
    } catch (err) {
      console.error('Failed to load vendor price configs', err);
      setQuotations([]);
    } finally {
      setQuotationsLoading(false);
    }
  };

  const closeQuotationModal = () => {
    setQuotationItem(null);
    setQuotations([]);
  };

  const handleSelectPrice = (quotation, item) => {
    setPriceMap((prev) => ({
      ...prev,
      [item.rawMaterialId]: quotation.price,
    }));
    if (quotation.vendorId) {
      setVendorMap((prev) => ({
        ...prev,
        [item.rawMaterialId]: quotation.vendorId,
      }));
    }
    if (quotation.quantity !== undefined && quotation.quantity !== '' && !isNaN(Number(quotation.quantity))) {
      setPoQtyMap((prev) => ({
        ...prev,
        [item.rawMaterialId]: Number(quotation.quantity),
      }));
    }
    closeQuotationModal();
  };

  const purchaseItems = useMemo(() => {
    const baseline = isEditingExistingPo
      ? (poRecord?.details || []).map((d, idx) => ({
        rawMaterialId: d.rawMaterialId,
        poDetailId: d.id != null ? Number(d.id) : null,
        prDetailId: d.prDetailId != null ? Number(d.prDetailId) : null,
        srNo: String(idx + 1).padStart(2, '0'),
        itemName: d.rawMaterialName,
        unit: d.uomName,
        uomId: d.uomId,
        uomName: d.uomName,
        approvedQty: d.quantity,
        remarks: d.remarks || '',
        source: d.prDetailId ? 'pr' : 'manual',
        isCessApplicable: Boolean(d.isCessApplicable),
      }))
      : (pr?.details || []).map((d, idx) => ({
        rawMaterialId: d.rawMaterialId,
        poDetailId: null,
        prDetailId: d.id != null ? Number(d.id) : (d.prDetailId != null ? Number(d.prDetailId) : null),
        srNo: String(idx + 1).padStart(2, '0'),
        itemName: d.rawMaterialName,
        unit: d.uomName,
        uomId: d.uomId,
        uomName: d.uomName,
        approvedQty: d.quantity ?? d.orderedQuantity,
        remarks: d.remarks || '',
        source: 'pr',
        isCessApplicable: Boolean(d.isCessApplicable),
      }));
    const fromManual = manualItems.map((m, idx) => ({
      rawMaterialId: m.rawMaterialId,
      poDetailId: null,
      prDetailId: null,
      srNo: String(baseline.length + idx + 1).padStart(2, '0'),
      itemName: m.itemName,
      unit: m.unit,
      uomId: m.uomId,
      uomName: m.uomName,
      approvedQty: null,
      remarks: m.remarks || '',
      source: 'manual',
      isCessApplicable: Boolean(m.isCessApplicable),
    }));
    return [...baseline, ...fromManual]
      .filter((item) => !deletedRawMaterialIds.has(String(item.rawMaterialId)))
      .map((item, idx) => ({
        ...item,
        srNo: String(idx + 1).padStart(2, '0'),
      }));
  }, [pr, poRecord, isEditingExistingPo, manualItems, deletedRawMaterialIds]);

  useEffect(() => {
    if (!rawMaterials.length || !purchaseItems.length) return;
    const rmMap = {};
    rawMaterials.forEach((rm) => {
      rmMap[rm.id] = rm;
    });

    setHsnMap((prev) => {
      const next = { ...prev };
      purchaseItems.forEach((item) => {
        if (next[item.rawMaterialId] === undefined) {
          const rm = rmMap[item.rawMaterialId];
          if (rm?.hsnCode) next[item.rawMaterialId] = rm.hsnCode;
        }
      });
      return next;
    });

    setCessMap((prev) => {
      const next = { ...prev };
      purchaseItems.forEach((item) => {
        if (next[item.rawMaterialId] === undefined) {
          const rm = rmMap[item.rawMaterialId];
          next[item.rawMaterialId] = rm?.cess != null && rm.cess !== '' ? Number(rm.cess) : 0;
        }
      });
      return next;
    });

    setGstMap((prev) => {
      const next = { ...prev };
      purchaseItems.forEach((item) => {
        if (next[item.rawMaterialId] === undefined) {
          const rm = rmMap[item.rawMaterialId];
          const rmTax = rm?.tax != null && rm.tax !== '' ? Number(rm.tax) : 18;
          next[item.rawMaterialId] = rmTax;
        }
      });
      return next;
    });
  }, [rawMaterials, purchaseItems]);

  const alreadyAddedIds = useMemo(
    () => new Set(purchaseItems.map((item) => String(item.rawMaterialId))),
    [purchaseItems],
  );

  const selectedItemsForTransfer = useMemo(() => {
    return purchaseItems
      .filter((_, idx) => Boolean(rowSelection[idx]))
      .map((item) => {
        const rm = (rawMaterials || []).find((r) => Number(r.id) === Number(item.rawMaterialId));
        const masterUnitName =
          rm?.unit?.nameEnglish ||
          rm?.unit?.symbolEnglish ||
          (typeof rm?.unit === 'string' ? rm.unit : '') ||
          rm?.unitName ||
          '';
        const masterUnitId = rm?.unitId ?? (typeof rm?.unit === 'object' ? rm?.unit?.id : null) ?? null;

        const vId =
          vendorMap[item.rawMaterialId] ||
          (isSingleVendorPo ? (commonVendorId || poRecord?.vendorId || state?.vendorId || '') : '') ||
          commonVendorId ||
          '';
        const vObj = mappedVendors.find((v) => String(v.id) === String(vId));
        const vName = vObj?.name || item.vendorName || (vId ? `Vendor #${vId}` : 'No vendor assigned');
        const remarks = itemRemarksMap[item.rawMaterialId] ?? item.remarks ?? '';
        const currentQty = Number(poQtyMap[item.rawMaterialId]) || 1;

        const resolvedUnitName =
          masterUnitName ||
          item.uomName ||
          item.unit ||
          'Unit';
        const resolvedUnitId =
          masterUnitId ||
          item.uomId ||
          item.unitId ||
          null;

        return {
          id: item.rawMaterialId,
          rawMaterialId: item.rawMaterialId,
          itemId: item.rawMaterialId,
          itemName: item.itemName || rm?.nameEnglish || rm?.itemName || `Item #${item.rawMaterialId}`,
          source: item.source,
          unit: resolvedUnitName,
          unitName: resolvedUnitName,
          masterUnitName: masterUnitName || resolvedUnitName,
          masterUnitId: resolvedUnitId,
          uomId: resolvedUnitId,
          unitId: resolvedUnitId,
          uomName: resolvedUnitName,
          vendorId: vId,
          vendorName: vName,
          brandId: toBrandIdPayload(brandMap[item.rawMaterialId]?.brandId),
          brandName: brandMap[item.rawMaterialId]?.brandName || '',
          remarks: remarks,
          orderedQty: currentQty,
          transferQuantity: currentQty,
          currentStock: rm?.currentStock ?? rm?.currentstock ?? item.currentStock ?? item.currentstock ?? null,
        };
      });
  }, [
    purchaseItems,
    rowSelection,
    rawMaterials,
    vendorMap,
    isSingleVendorPo,
    commonVendorId,
    poRecord?.vendorId,
    state?.vendorId,
    mappedVendors,
    itemRemarksMap,
    poQtyMap,
    brandMap,
  ]);

  const includedItems = purchaseItems.filter(
    (item) => poQtyMap[item.rawMaterialId] !== undefined && poQtyMap[item.rawMaterialId] !== '',
  );

  const getPurchaseRequisitionId = () => {
    const rawId =
      state?.purchaseRequisitionId ??
      state?.prId ??
      poRecord?.purchaseRequisitionId ??
      poRecord?.prId ??
      pr?.id ??
      (!isEditingExistingPo ? state?.id : undefined);
    return rawId ? Number(rawId) || rawId : undefined;
  };

  const calculatedTotals = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTaxable = 0;
    let totalCGST = 0;
    let totalSGST = 0;
    let totalIGST = 0;
    let totalCESS = 0;

    const itemCalculations = {};
    const taxRateGroups = {};

    includedItems.forEach((item) => {
      const qty = Number(poQtyMap[item.rawMaterialId]) || 0;
      const price = Number(priceMap[item.rawMaterialId]) || 0;
      const discountPct = Number(discountMap[item.rawMaterialId]) || 0;

      const baseAmount = qty * price;
      const discountAmt = (baseAmount * discountPct) / 100;
      const taxable = Math.max(0, baseAmount - discountAmt);

      subtotal += baseAmount;
      totalDiscount += discountAmt;
      totalTaxable += taxable;

      const cessPct =
        isGstApplicable && cessMap[item.rawMaterialId] !== undefined && cessMap[item.rawMaterialId] !== ''
          ? Number(cessMap[item.rawMaterialId])
          : 0;
      const cessAmt = (taxable * cessPct) / 100;
      totalCESS += cessAmt;

      const gstPct =
        isGstApplicable && gstMap[item.rawMaterialId] !== undefined && gstMap[item.rawMaterialId] !== ''
          ? Number(gstMap[item.rawMaterialId])
          : (isGstApplicable ? 18 : 0);

      let itemTax = 0;
      let cgstPct = 0;
      let sgstPct = 0;
      let igstPct = 0;
      let cgstAmt = 0;
      let sgstAmt = 0;
      let igstAmt = 0;
      let gstAmt = 0;

      if (isGstApplicable) {
        if (isInterState) {
          igstPct = gstPct;
          igstAmt = (taxable * igstPct) / 100;
          gstAmt = igstAmt;
          totalIGST += igstAmt;
        } else {
          cgstPct = gstPct / 2;
          sgstPct = gstPct / 2;
          cgstAmt = (taxable * cgstPct) / 100;
          sgstAmt = (taxable * sgstPct) / 100;
          gstAmt = cgstAmt + sgstAmt;
          totalCGST += cgstAmt;
          totalSGST += sgstAmt;
        }
        itemTax = gstAmt + cessAmt;
      }

      const itemTotal = taxable + itemTax;

      itemCalculations[item.rawMaterialId] = {
        qty,
        price,
        baseAmount,
        discountPct,
        discountAmt,
        taxable,
        gstPct,
        gstAmt,
        cgstPct,
        sgstPct,
        igstPct,
        cgstAmt,
        sgstAmt,
        igstAmt,
        cessPct,
        cessAmt,
        itemTax,
        itemTotal,
      };

      if (isGstApplicable) {
        const rateKey = `${gstPct}_${cessPct}`;
        if (!taxRateGroups[rateKey]) {
          taxRateGroups[rateKey] = {
            gstPct,
            cessPct,
            cgstPct,
            sgstPct,
            igstPct,
            taxable: 0,
            cgstAmt: 0,
            sgstAmt: 0,
            igstAmt: 0,
            gstAmt: 0,
            cessAmt: 0,
          };
        }
        taxRateGroups[rateKey].taxable += taxable;
        taxRateGroups[rateKey].cgstAmt += cgstAmt;
        taxRateGroups[rateKey].sgstAmt += sgstAmt;
        taxRateGroups[rateKey].igstAmt += igstAmt;
        taxRateGroups[rateKey].gstAmt += gstAmt;
        taxRateGroups[rateKey].cessAmt += cessAmt;
      }
    });

    const taxBreakdowns = Object.values(taxRateGroups).sort((a, b) => b.gstPct - a.gstPct || b.cessPct - a.cessPct);

    const totalGST = isInterState ? totalIGST : totalCGST + totalSGST;
    const totalTax = isGstApplicable ? totalGST + totalCESS : 0;
    const rawNet = totalTaxable + totalTax + totalOtherCosts;
    const roundedNet = Math.round(rawNet);
    const roundOff = Number((roundedNet - rawNet).toFixed(2));
    const netAmount = roundedNet;

    return {
      itemCalculations,
      taxBreakdowns,
      subtotal,
      totalDiscount,
      totalTaxable,
      totalCGST,
      totalSGST,
      totalIGST,
      totalGST,
      totalCESS,
      totalTax,
      totalOtherCosts,
      rawNet,
      netAmount,
      roundedNet,
      roundOff,
      amountInWords: numberToWords(netAmount),
    };
  }, [includedItems, poQtyMap, priceMap, discountMap, gstMap, cessMap, isInterState, isGstApplicable, totalOtherCosts]);

  const buildSinglePayload = (status) => {
    const reqId = getPurchaseRequisitionId();
    const outletId = Number(selectedOutletId) || pr?.outletId || poRecord?.outletId || state?.outletId;
    const activeSubOutletId = selectedSubOutletId || pr?.subOutletId || poRecord?.subOutletId || state?.subOutletId;
    const activeSubOutletObj = subOutlets.find((s) => String(s.id) === String(activeSubOutletId));
    const activeSubOutletName = activeSubOutletObj?.name || activeSubOutletObj?.subOutletName || activeSubOutletObj?.locationName || pr?.subOutletName || poRecord?.subOutletName || state?.subOutletName || '';
    const formattedPoDate = inputDateToApiDate(poDate);
    const formattedExpectedDate = inputDateToApiDate(expectedDeliveryDate);
    const userId = getUserIdFromToken();
    const actionBy = getUsernameFromToken();
    const firstVendorId = Object.values(vendorMap).find(Boolean) || commonVendorId || poRecord?.vendorId;

    const otherCostsPayload = otherCosts
      .filter((c) => (c.label && c.label.trim()) || (c.cost !== '' && !isNaN(Number(c.cost))))
      .map((c) => ({
        ...(c.id && typeof c.id === 'number' && c.id < 1000000000 ? { id: c.id } : {}),
        label: (c.label || '').trim(),
        cost: Number(c.cost) || 0,
      }));

    const details = [...includedItems]
      .map((item) => {
        const itemVendorId = vendorMap[item.rawMaterialId] || commonVendorId || firstVendorId;
        const vendorObj = vendors.find((v) => String(v.id) === String(itemVendorId));
        const qty = Number(poQtyMap[item.rawMaterialId]) || 0;
        const unitPrice = Number(priceMap[item.rawMaterialId]) || 0;
        const currentUom = uomMap[item.rawMaterialId] || { uomId: item.uomId, uomName: item.uomName || item.unit };
        const calc = calculatedTotals.itemCalculations[item.rawMaterialId] || {};
        const poDetailId = item.poDetailId != null ? Number(item.poDetailId) : (isEditingExistingPo && item.id != null ? Number(item.id) : undefined);
        const validPrDetailId = item.prDetailId != null ? Number(item.prDetailId) : undefined;
        const discountPercentage = Number(discountMap[item.rawMaterialId]) || 0;
        const discountAmount = Number((calc.discountAmt || 0).toFixed(2));

        if (isGeneratePo || !isGstApplicable) {
          return {
            ...(poDetailId ? { id: poDetailId } : {}),
            uomId: currentUom.uomId,
            uomName: currentUom.uomName,
            rawMaterialId: item.rawMaterialId,
            rawMaterialName: item.itemName,
            brandId: toBrandIdPayload(brandMap[item.rawMaterialId]?.brandId),
            quantity: qty,
            unitPrice: unitPrice,
            discountPercentage,
            discountAmount,
            vendorId: itemVendorId ? Number(itemVendorId) : undefined,
            vendorName: vendorObj?.name ?? item.vendorName ?? '',
            orderedQuantity: qty,
            receivedQuantity: 0,
            tax: 0,
            taxAmount: 0,
            totalPrice: Number((calc.taxable || (qty * unitPrice - discountAmount)).toFixed(2)),
            hsnCode: '',
            cess: 0,
            cessAmount: 0,
            cgst: 0,
            cgstAmount: 0,
            sgst: 0,
            sgstAmount: 0,
            igst: 0,
            igstAmount: 0,
            ...(validPrDetailId ? { prDetailId: validPrDetailId } : {}),
            remarks: itemRemarksMap[item.rawMaterialId] ?? item.remarks ?? '',
            termsAndConditions: termsAndConditions || null,
          };
        }

        const hsn = hsnMap[item.rawMaterialId] || '';
        const cess = calc.cessPct ?? 0;

        let taxRate = 0;
        let cgstRate = 0;
        let cgstAmount = 0;
        let sgstRate = 0;
        let sgstAmount = 0;
        let igstRate = 0;
        let igstAmount = 0;
        const cessAmount = Number((calc.cessAmt || 0).toFixed(2));
        const taxAmount = Number((calc.itemTax || 0).toFixed(2));
        const totalPrice = Number((calc.itemTotal || (calc.taxable + (calc.itemTax || 0))).toFixed(2));

        if (isInterState) {
          igstRate = Number(calc.igstPct ?? 18);
          igstAmount = Number((calc.igstAmt || 0).toFixed(2));
          cgstRate = 0;
          cgstAmount = 0;
          sgstRate = 0;
          sgstAmount = 0;
          taxRate = igstRate + cess;
        } else {
          cgstRate = Number(calc.cgstPct ?? 9);
          cgstAmount = Number((calc.cgstAmt || 0).toFixed(2));
          sgstRate = Number(calc.sgstPct ?? 9);
          sgstAmount = Number((calc.sgstAmt || 0).toFixed(2));
          igstRate = 0;
          igstAmount = 0;
          taxRate = cgstRate + sgstRate + cess;
        }

        return {
          ...(poDetailId ? { id: poDetailId } : {}),
          uomId: currentUom.uomId,
          uomName: currentUom.uomName,
          rawMaterialId: item.rawMaterialId,
          rawMaterialName: item.itemName,
          brandId: toBrandIdPayload(brandMap[item.rawMaterialId]?.brandId),
          quantity: qty,
          unitPrice: unitPrice,
          discountPercentage,
          discountAmount,
          vendorId: itemVendorId ? Number(itemVendorId) : undefined,
          vendorName: vendorObj?.name ?? item.vendorName ?? '',
          orderedQuantity: qty,
          receivedQuantity: 0,
          tax: taxRate,
          taxAmount: taxAmount,
          totalPrice: totalPrice,
          hsnCode: hsn,
          cess: cess,
          cessAmount: cessAmount,
          cgst: cgstRate,
          cgstAmount: cgstAmount,
          sgst: sgstRate,
          sgstAmount: sgstAmount,
          igst: igstRate,
          igstAmount: igstAmount,
          ...(validPrDetailId ? { prDetailId: validPrDetailId } : {}),
          remarks: formatRemarks(itemRemarksMap[item.rawMaterialId] ?? item.remarks ?? ''),
          termsAndConditions: termsAndConditions || null,
        };
      })
      .sort((a, b) => (Number(a.vendorId) || 0) - (Number(b.vendorId) || 0));

    if (isGeneratePo) {
      return {
        ...(reqId ? { purchaseRequisitionId: reqId, prId: reqId } : {}),
        outletId,
        subOutletId: activeSubOutletId ? Number(activeSubOutletId) : undefined,
        subOutletName: activeSubOutletName,
        poDate: formattedPoDate,
        expectedDeliveryDate: formattedExpectedDate,
        remarks: formatRemarks(remarks),
        termsAndConditions: termsAndConditions || null,
        discountPercentage: Number(overallDiscountPercentage) || 0,
        discountAmount: Number(calculatedTotals.totalDiscount.toFixed(2)),
        roundOff: calculatedTotals.roundOff,
        subtotal: Number(calculatedTotals.subtotal.toFixed(2)),
        totalAmount: calculatedTotals.netAmount != null ? Number(calculatedTotals.netAmount.toFixed(2)) : undefined,
        vendorId: firstVendorId ? Number(firstVendorId) : undefined,
        status,
        userId,
        actionBy,
        otherCosts: otherCostsPayload,
        totalOtherCosts: Number(totalOtherCosts.toFixed(2)),
        details,
      };
    }

    return {
      ...(reqId ? { purchaseRequisitionId: reqId, prId: reqId } : {}),
      outletId,
      subOutletId: activeSubOutletId ? Number(activeSubOutletId) : undefined,
      subOutletName: activeSubOutletName,
      poDate: formattedPoDate,
      expectedDeliveryDate: formattedExpectedDate,
      remarks: formatRemarks(remarks),
      termsAndConditions: termsAndConditions || null,
      discountPercentage: Number(overallDiscountPercentage) || 0,
      discountAmount: Number(calculatedTotals.totalDiscount.toFixed(2)),
      subtotal: Number(calculatedTotals.subtotal.toFixed(2)),
      roundOff: calculatedTotals.roundOff,
      totalAmount: calculatedTotals.netAmount != null ? Number(calculatedTotals.netAmount.toFixed(2)) : undefined,
      vendorId: firstVendorId ? Number(firstVendorId) : undefined,
      status,
      userId,
      actionBy,
      otherCosts: otherCostsPayload,
      totalOtherCosts: Number(totalOtherCosts.toFixed(2)),
      details,
    };
  };

  const validateForm = () => {
    const failValidation = (message) => {
      setSubmitError('');
      notify.error(message);
      return false;
    };

    const activeOutletId = Number(selectedOutletId) || pr?.outletId || poRecord?.outletId || state?.outletId;
    if (!activeOutletId) {
      return failValidation('Please select an outlet.');
    }
    if (!poDate) {
      return failValidation('PO Date is required.');
    }
    if (!expectedDeliveryDate) {
      return failValidation('Expected Delivery Date is required.');
    }
    if (poDate && expectedDeliveryDate && expectedDeliveryDate < poDate) {
      return failValidation('Expected Delivery Date cannot be less than PO Date.');
    }
    if (includedItems.length === 0) {
      return failValidation('Please include at least one item with a valid quantity.');
    }
    for (const item of includedItems) {
      const qty = Number(poQtyMap[item.rawMaterialId]);
      if (qty === undefined || qty === null || qty <= 0 || isNaN(qty)) {
        return failValidation(`Please enter a valid quantity greater than 0 for "${item.itemName}".`);
      }
      const vendorId = vendorMap[item.rawMaterialId] || (isSingleVendorPo ? commonVendorId : '');
      if (!vendorId) {
        return failValidation(`Please select a valid vendor for "${item.itemName}".`);
      }
      if (
        !vendorsLoading &&
        vendors.length > 0 &&
        !vendors.some((v) => String(v.id) === String(vendorId))
      ) {
        return failValidation(
          `Vendor for "${item.itemName}" is deactivated or unapproved. Please select an active vendor.`,
        );
      }
      const price = priceMap[item.rawMaterialId];
      if (price === '' || price === undefined || price === null || isNaN(Number(price)) || Number(price) <= 0) {
        return failValidation(`Rate is mandatory and must be greater than 0 for "${item.itemName}".`);
      }
      const discount = discountMap[item.rawMaterialId];
      if (discount !== '' && discount !== undefined && (isNaN(Number(discount)) || Number(discount) < 0 || Number(discount) > 100)) {
        return failValidation(`Please enter a valid discount percentage (0-100) for "${item.itemName}".`);
      }
      if (!isGeneratePo && isGstApplicable) {
        const gst = gstMap[item.rawMaterialId];
        if (gst !== '' && gst !== undefined && (isNaN(Number(gst)) || Number(gst) < 0 || Number(gst) > 100)) {
          return failValidation(`Please enter a valid GST percentage (0-100) for "${item.itemName}".`);
        }
        const cess = cessMap[item.rawMaterialId];
        if (cess !== '' && cess !== undefined && (isNaN(Number(cess)) || Number(cess) < 0 || Number(cess) > 100)) {
          return failValidation(`Please enter a valid CESS percentage (0-100) for "${item.itemName}".`);
        }
      }
    }
    setSubmitError('');
    return true;
  };

  const handleSaveDraft = async () => {
    if (!validateForm()) return;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const currentRawStatus = poRecord?.rawStatus || state?.rawStatus;
      const targetStatus = currentRawStatus === PO_STATUS.IN_PROGRESS ? PO_STATUS.IN_PROGRESS : PO_STATUS.PENDING;
      const payload = buildSinglePayload(targetStatus);
      if (isEditingExistingPo && targetPoId) {
        await update(targetPoId, payload);
      } else {
        await create(payload);
      }
      navigate(-1);
    } catch (err) {
      console.error(err);
      setSubmitError(getApiErrorMessage(err, 'Failed to save purchase order draft.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGenerate = async () => {
    if (!validateForm()) return;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const payload = buildSinglePayload(PO_STATUS.SENT_FOR_APPROVAL);
      if (isEditingExistingPo && targetPoId) {
        await update(targetPoId, payload);
      } else {
        await create(payload);
      }
      navigate('/purchase-order-request/purchase');
    } catch (err) {
      console.error(err);
      setSubmitError(getApiErrorMessage(err, 'Failed to generate purchase order.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveInProgress = async () => {
    if (!validateForm()) return;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const payload = buildSinglePayload(PO_STATUS.IN_PROGRESS);
      if (targetPoId) {
        await update(targetPoId, payload);
      }
      navigate(-1);
    } catch (err) {
      console.error(err);
      setSubmitError(getApiErrorMessage(err, 'Failed to save purchase order progress.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApprovePO = async () => {
    if (!validateForm()) return;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const payload = buildSinglePayload(PO_STATUS.APPROVED);
      if (targetPoId) {
        await update(targetPoId, payload);
      }
      navigate(-1);
    } catch (err) {
      console.error(err);
      setSubmitError(getApiErrorMessage(err, 'Failed to approve purchase order.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenRejectConfirm = () => {
    if (!remarks.trim()) {
      setRemarksError('Add a reason for rejecting this purchase order.');
      return;
    }
    setRemarksError('');
    setShowRejectModal(true);
  };

  const handleRejectPO = async () => {
    if (!remarks.trim()) {
      setRemarksError('Add a reason for rejecting this purchase order.');
      setShowRejectModal(false);
      return;
    }
    setRemarksError('');
    setIsSubmitting(true);
    setSubmitError('');
    try {
      const payload = buildSinglePayload(PO_STATUS.REJECTED);
      if (targetPoId) {
        await update(targetPoId, payload);
      }
      setShowRejectModal(false);
      navigate(-1);
    } catch (err) {
      console.error(err);
      setSubmitError(getApiErrorMessage(err, 'Failed to reject purchase order.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const approvalDateDisplay =
    poRecord?.rawStatus === PO_STATUS.APPROVED
      ? formatDisplayDate(poRecord?.updatedAt || poRecord?.approvalDate)
      : pr?.approvalDate || pr?.approvedAt || state?.approvalDate || state?.approvedAt || ((state?.status === 'APPROVED' || state?.rawStatus === 'APPROVED') ? (state?.updatedAt || state?.date) : null) || ((pr?.status === 'APPROVED' || pr?.rawStatus === 'APPROVED') ? (pr?.updatedAt || pr?.date) : null)
      ? formatDisplayDate(pr?.approvalDate || pr?.approvedAt || state?.approvalDate || state?.approvedAt || ((state?.status === 'APPROVED' || state?.rawStatus === 'APPROVED') ? (state?.updatedAt || state?.date) : null) || ((pr?.status === 'APPROVED' || pr?.rawStatus === 'APPROVED') ? (pr?.updatedAt || pr?.date) : null))
      : '—';

  const prRequiredDateDisplay = formatDisplayDate(
    pr?.requiredDate ??
    pr?.prRequiredDate ??
    state?.requiredDate ??
    state?.prRequiredDate
  );

  const prApprovedByDisplay =
    pr?.updatedByName ||
    pr?.actionBy ||
    pr?.updatedBy ||
    state?.updatedByName ||
    state?.actionBy ||
    state?.updatedBy ||
    '—';

  const isSaving = poSaving || isSubmitting;

  if (!canView) {
    return <AccessDenied pageTitle={isReviewMode ? "Approve Purchase Order" : "Purchase Order Requests"} />;
  }

  if (!isEditingExistingPo && !canAdd && !isReviewMode) {
    return <AccessDenied pageTitle="Purchase Order Requests" />;
  }
  const hasAnyCessApplicable = useMemo(() => {
    return purchaseItems.some((item) => {
      const rm = rawMaterials.find((r) => Number(r.id) === Number(item.rawMaterialId));
      return Boolean(item.isCessApplicable || rm?.isCessApplicable);
    });
  }, [purchaseItems, rawMaterials]);

  return (
    <Container width="fluid" className="w-full max-w-full overflow-x-hidden px-2 sm:px-4 lg:px-6">
      <div className="mx-auto pt-2 pb-6 space-y-3.5">
        <PageHeader
          title={
            isRejectMode
              ? 'Reject Purchase Order'
              : isApproveMode && !isExistingInProgress
                ? 'Approve Purchase Order'
                : isEditingExistingPo
                  ? 'Edit Purchase Order'
                  : 'Create Purchase Order'
          }
          description=''
          actions={
            <button
              type="button"
              onClick={() => navigate('/purchase-order-request/purchase')}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Orders
            </button>
          }
          className="my-2"
        />

        {prError && isGeneratePo && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {prError?.message || 'Failed to load the source purchase requisition.'}
          </div>
        )}

        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm mt-6">
          <div className="px-6 py-5 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              {/* <Info size={18} className="text-[#0B5CAD]" /> */}
              <h2 className="text-xl font-semibold text-[#1E293B]">Purchase Order Information</h2>
            </div>
          </div>
          <div className="p-6">
            {isGeneratePo ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <Field
                    label="PO Code"
                    value={poRecord?.poCode || state?.poCode || 'TO BE GENERATED'}
                  />
                  <Field label="PR Code" value={pr?.prCode ?? state?.prCode} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  <Field label="PR Date" value={formatDisplayDate(pr?.date ?? state?.date)} />
                  <Field label="PR Required Date" value={prRequiredDateDisplay} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  <Field label="Approval Date" value={approvalDateDisplay} />
                  <Field label="PR Approved By" value={prApprovedByDisplay} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  <Field label="Outlet Name" value={pr?.outlet ?? poRecord?.outlet ?? state?.outlet} />
                  <Field label="Location / Sub-Unit" value={pr?.subOutletName ?? poRecord?.subOutletName ?? state?.subOutletName ?? '—'} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  <DateField
                    label="PO Date"
                    value={poDate || getTodayForDateInput()}
                    disabled
                    required
                  />
                  <DateField
                    label="Expected Delivery Date"
                    value={expectedDeliveryDate}
                    min={poDate || getTodayForDateInput()}
                    onChange={setExpectedDeliveryDate}
                    disabled={isRejectMode}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  <div>
                    <label className="text-xs font-medium text-[#475569] mb-1 block">
                      Vendor Name <span className="text-red-500">*</span>
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <SearchableSelect
                          name="vendorId"
                          value={commonVendorId}
                          onChange={(e) => handleGlobalVendorChange(e.target.value)}
                          options={mappedVendors.map((v) => ({
                            value: String(v.id),
                            label: v.name,
                          }))}
                          placeholder={vendorsLoading ? 'Loading vendors...' : 'Select vendor...'}
                          disabled={vendorsLoading || isRejectMode}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : isEditingExistingPo ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <Field
                    label="PO Code"
                    value={poRecord?.poCode || state?.poCode || 'TO BE GENERATED'}
                  />
                  <Field label="Outlet Name" value={poRecord?.outletName || pr?.outlet || poRecord?.outlet || state?.outlet} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5">
                  <Field label="Location / Sub-Unit" value={poRecord?.subOutletName || pr?.subOutletName || state?.subOutletName || '—'} />
                  <Field label="PR Code" value={poRecord?.prCode || pr?.prCode || state?.prCode || '—'} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mt-3.5">
                  <DateField
                    label="PO Date"
                    value={poDate || getTodayForDateInput()}
                    disabled
                    required
                  />
                  <DateField
                    label="Expected Delivery Date"
                    value={expectedDeliveryDate}
                    min={poDate || getTodayForDateInput()}
                    onChange={setExpectedDeliveryDate}
                    disabled={isReadOnly}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mt-3.5">
                  <div>
                    <label className="text-xs font-medium text-[#475569] mb-1 block">
                      Vendor Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <SearchableSelect
                        name="vendorId"
                        value={commonVendorId}
                        onChange={(e) => handleGlobalVendorChange(e.target.value)}
                        options={mappedVendors.map((v) => ({
                          value: String(v.id),
                          label: v.name,
                        }))}
                        placeholder={vendorsLoading ? 'Loading vendors...' : 'Select vendor...'}
                        disabled={vendorsLoading || isReadOnly || isSwitchingVendor}
                      />
                      {isSwitchingVendor ? (
                        <Loader2 size={16} className="absolute right-8 top-1/2 -translate-y-1/2 text-[#084E92] animate-spin pointer-events-none" />
                      ) : null}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {hasOutletDropdownAccess && (
                    <div>
                      <label className="text-xs font-medium text-[#475569] mb-1 block">
                        Unit <span className="text-red-500">*</span>
                      </label>
                      <SearchableSelect
                        name="outletId"
                        value={selectedOutletId ? String(selectedOutletId) : ''}
                        onChange={(e) => {
                          setSelectedOutletId(e.target.value);
                          setSelectedSubOutletId('');
                        }}
                        options={outlets.map((o) => ({
                          value: String(o.id),
                          label: `${o.name}${o.code ? ` (${o.code})` : ''}`,
                        }))}
                        placeholder={outletsLoading ? 'Loading units...' : 'Select unit...'}
                        disabled={outletsLoading || isReadOnly || isSwitchingVendor}
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-medium text-[#475569] mb-1 block">
                      Location / Sub-Unit
                    </label>
                    <SearchableSelect
                      name="subOutletId"
                      value={selectedSubOutletId ? String(selectedSubOutletId) : ''}
                      onChange={(e) => setSelectedSubOutletId(e.target.value)}
                      options={subOutlets.map((s) => ({
                        value: String(s.id),
                        label: `${s.name || s.subOutletName || s.locationName || ''}${s.shortCode || s.code ? ` (${s.shortCode || s.code})` : ''}`,
                      }))}
                      placeholder={subOutletsLoading ? 'Loading locations...' : (!activeOutletId ? 'Select unit first' : 'Select location (Optional)...')}
                      disabled={subOutletsLoading || !activeOutletId || isReadOnly || isSwitchingVendor}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-[#475569] mb-1 block">
                      Vendor Name <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <SearchableSelect
                        name="vendorId"
                        value={commonVendorId}
                        onChange={(e) => handleGlobalVendorChange(e.target.value)}
                        options={mappedVendors.map((v) => ({
                          value: String(v.id),
                          label: v.name,
                        }))}
                        placeholder={vendorsLoading ? 'Loading vendors...' : 'Select vendor...'}
                        disabled={vendorsLoading || isRejectMode}
                      />
                      {isSwitchingVendor ? (
                        <Loader2 size={16} className="absolute right-8 top-1/2 -translate-y-1/2 text-[#084E92] animate-spin pointer-events-none" />
                      ) : null}
                    </div>
                  </div>

                  <DateField
                    label="PO Date"
                    value={poDate || getTodayForDateInput()}
                    disabled
                    required
                  />

                  <DateField
                    label="Expected Delivery Date"
                    value={expectedDeliveryDate}
                    min={poDate || getTodayForDateInput()}
                    onChange={setExpectedDeliveryDate}
                    disabled={isReadOnly}
                    required
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* 3-Section Address Configuration: Supplier Details, Bill To, and Ship To */}
        {isSingleVendorPo && (vendorAddressData || billToOrg || shipTo) && (
          <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm mt-6 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between flex-wrap gap-3 bg-[#F8FAFC]">
              <div className="flex items-center gap-2">
                <MapPin size={18} className="text-[#084E92]" />
                <h2 className="text-base font-semibold text-[#1E293B]">Address & Tax Configuration</h2>
              </div>
              <div className="flex items-center gap-2">
                {isGstApplicable ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${isInterState
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isInterState ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                    {isInterState
                      ? 'Inter-State Supply (IGST 18%)'
                      : 'Intra-State Supply (CGST 9% + SGST 9%)'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-600 border border-gray-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                    Non-GST Supply
                  </span>
                )}
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {/* 1. Supplier Details (Vendor Address) */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-4 relative flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-gray-200">
                    <div className="flex items-center gap-2">
                      {/* <Building2 className="w-4 h-4 text-[#084E92]" /> */}
                      <span className="text-xs font-bold uppercase tracking-wider text-[#084E92]">
                        Supplier Details (Vendor)
                      </span>
                    </div>
                  </div>

                  {vendorAddressData ? (
                    <div className="space-y-1.5 text-xs text-gray-700">
                      <p className="font-bold text-sm text-gray-900">
                        {vendorAddressData.vendorName || poRecord?.vendorName || state?.vendorName || 'Vendor'}
                      </p>
                      {vendorAddressData.addressLine1 && <p>{vendorAddressData.addressLine1}</p>}
                      {vendorAddressData.addressLine2 && <p>{vendorAddressData.addressLine2}</p>}
                      <p className="font-medium text-gray-800">
                        {[vendorAddressData.cityName, vendorAddressData.stateName, vendorAddressData.pincode, vendorAddressData.countryName].filter(Boolean).join(', ')}
                      </p>
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 space-y-1">
                      <p className="font-semibold text-gray-800">
                        {commonVendorId
                          ? mappedVendors.find((v) => String(v.id) === String(commonVendorId))?.name || 'Selected Vendor'
                          : 'Vendor not yet selected'}
                      </p>
                      <p className="text-gray-400 italic">
                        Select a vendor above to view supplier address details.
                      </p>
                    </div>
                  )}
                </div>

                {vendorAddressData && (
                  <div className="pt-2 mt-3 border-t border-gray-200/60 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                    {vendorAddressData.phoneNumber && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3 text-gray-400" />
                        {vendorAddressData.phoneNumber}
                      </span>
                    )}
                    {isGstApplicable && (vendorAddressData.gstNumber || poRecord?.gstNumber) && (
                      <span>
                        <strong className="text-gray-700">GSTIN:</strong> {vendorAddressData.gstNumber || poRecord?.gstNumber}
                      </span>
                    )}
                    {vendorAddressData.panNumber && (
                      <span>
                        <strong className="text-gray-700">PAN:</strong> {vendorAddressData.panNumber}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Bill To (Company / Sub-Company Invoicing Details) */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-4 relative flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-gray-200">
                    <div className="flex items-center gap-2">
                      {/* <Receipt className="w-4 h-4 text-[#084E92]" /> */}
                      <span className="text-xs font-bold uppercase tracking-wider text-[#084E92]">
                        Bill To (Invoicing Entity)
                      </span>
                    </div>
                  </div>

                  {billToOrg ? (
                    <div className="space-y-1.5 text-xs text-gray-700">
                      <p className="font-bold text-sm text-gray-900">
                        {billToOrg.companyNameEnglish || billToOrg.name || 'Company'}
                        {billToOrg.companyCode ? ` (${billToOrg.companyCode})` : ''}
                      </p>
                      {billToOrg.addressEnglish && <p>{billToOrg.addressEnglish}</p>}
                      {billToOrg.addressline2 && <p>{billToOrg.addressline2}</p>}
                      <p className="font-medium text-gray-800">
                        {[billToOrg.cityName, billToOrg.stateName, billToOrg.pincode, billToOrg.countryName].filter(Boolean).join(', ')}
                      </p>
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 space-y-1">
                      <p className="font-semibold text-gray-800">
                        {poRecord?.billTo?.companyNameEnglish || 'Billing Entity'}
                      </p>
                      <p className="text-gray-400 italic">
                        Invoicing entity details are attached from the organization master.
                      </p>
                    </div>
                  )}
                </div>

                {billToOrg && (
                  <div className="pt-2 mt-3 border-t border-gray-200/60 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                    {billToOrg.emailid && (
                      <span className="flex items-center gap-1">
                        <Mail className="w-3 h-3 text-gray-400" />
                        {billToOrg.emailid}
                      </span>
                    )}
                    {(billToOrg.gstNumber || billToOrg.gstin || billToOrg.gst) && (
                      <span>
                        <strong className="text-gray-700">GSTIN:</strong> {billToOrg.gstNumber || billToOrg.gstin || billToOrg.gst}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Ship To (Outlet Delivery Address) */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-4 relative flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-gray-200">
                    <div className="flex items-center gap-2">
                      {/* <Truck className="w-4 h-4 text-[#084E92]" /> */}
                      <span className="text-xs font-bold uppercase tracking-wider text-[#084E92]">
                        Ship To (Outlet Delivery Address)
                      </span>
                    </div>
                  </div>

                  {shipTo ? (
                    <div className="space-y-1.5 text-xs text-gray-700">
                      <p className="font-bold text-sm text-gray-900">
                        {shipTo.companyNameEnglish || poRecord?.outletName || poRecord?.outlet || state?.outlet || 'Outlet'}
                        {shipTo.companyCode ? ` (${shipTo.companyCode})` : ''}
                      </p>
                      {shipTo.addressEnglish && <p>{shipTo.addressEnglish}</p>}
                      {shipTo.addressline2 && <p>{shipTo.addressline2}</p>}
                      <p className="font-medium text-gray-800">
                        {[shipTo.cityName, shipTo.stateName, shipTo.pincode, shipTo.countryName].filter(Boolean).join(', ')}
                      </p>
                    </div>
                  ) : (
                    <div className="text-xs text-gray-500 space-y-1">
                      <p className="font-semibold text-gray-800">
                        {pr?.outlet || poRecord?.outletName || poRecord?.outlet || state?.outlet || 'Assigned Outlet'}
                      </p>
                      <p className="text-gray-400 italic">
                        Delivery address configured for this outlet will be bound upon PO generation.
                      </p>
                    </div>
                  )}
                </div>

                {shipTo && (
                  <div className="pt-2 mt-3 border-t border-gray-200/60 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                    {(shipTo.mobilenumber || shipTo.alternatemobilenumber) && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3 text-gray-400" />
                        {shipTo.mobilenumber || shipTo.alternatemobilenumber}
                      </span>
                    )}
                    {shipTo.emailid && (
                      <span className="flex items-center gap-1">
                        <Mail className="w-3 h-3 text-gray-400" />
                        {shipTo.emailid}
                      </span>
                    )}
                    {(shipTo.gstNumber || shipTo.gstin || shipTo.gst) && (
                      <span>
                        <strong className="text-gray-700">GSTIN:</strong> {shipTo.gstNumber || shipTo.gstin || shipTo.gst}
                      </span>
                    )}
                    {(shipTo.panNumber || shipTo.pan) && (
                      <span>
                        <strong className="text-gray-700">PAN:</strong> {shipTo.panNumber || shipTo.pan}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="w-full my-6 bg-white border border-[#E2E8F0] rounded-2xl shadow-sm">
          {(isEditingExistingPo ? poSaving && !poRecord : prLoading) && (
            <div className="p-4 text-sm text-gray-500 bg-blue-50/50 border-b border-blue-100 flex items-center gap-2">
              <span className="inline-block w-4 h-4 border-2 border-[#084E92] border-t-transparent rounded-full animate-spin" />
              Loading purchase items...
            </div>
          )}
          <div className="px-6 py-4 border-b border-[#E2E8F0] bg-white space-y-3">
            <div>
              <h2 className="text-base font-bold text-gray-900">Purchase Items</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Select items, assign vendors, quantities, rates
              </p>
            </div>

            {!isReadOnly && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-gray-100">
                <div className="w-full max-w-lg">
                  <RawMaterialSearchPicker
                    items={activeOutletId ? rawMaterials : []}
                    alreadyAddedIds={alreadyAddedIds}
                    onSelect={handleAddRawMaterialItem}
                    loading={rawMaterialsLoading}
                    disabled={!activeOutletId}
                    placeholder={!activeOutletId ? 'Please select a unit first to search raw materials...' : 'Search raw material by name or code...'}
                    label={null}
                    isSticky={false}
                  />
                  {itemPickError && (
                    <p className="text-xs text-red-500 mt-1.5">{itemPickError}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={selectedItemsForTransfer.length === 0}
                  onClick={() => setShowStockTransferModal(true)}
                  className={`inline-flex items-center justify-center gap-2 h-9.5 px-4 rounded-xl text-xs font-semibold transition-all cursor-pointer shrink-0 self-start sm:self-center ${
                    selectedItemsForTransfer.length > 0
                      ? 'bg-[#084E92] text-white hover:bg-blue-800 shadow-sm active:scale-[0.98]'
                      : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed opacity-70'
                  }`}
                  title={
                    selectedItemsForTransfer.length === 0
                      ? 'Select at least one item from the table below to generate stock transfer'
                      : `Generate Stock Transfer for ${selectedItemsForTransfer.length} selected item(s)`
                  }
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  <span>Generate Stock Transfer</span>
                  {selectedItemsForTransfer.length > 0 && (
                    <span className="inline-flex items-center justify-center bg-white/25 text-white text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                      {selectedItemsForTransfer.length}
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-semibold tracking-wider text-[#475569] uppercase">
                  <th className="py-2.5 px-1 w-7 text-center">
                    <input
                      type="checkbox"
                      disabled={isReadOnly}
                      checked={purchaseItems.length > 0 && purchaseItems.every((_, idx) => !!rowSelection[idx])}
                      onChange={() => {
                        const allSelected = purchaseItems.length > 0 && purchaseItems.every((_, idx) => !!rowSelection[idx]);
                        if (allSelected) {
                          setRowSelection({});
                        } else {
                          const next = {};
                          purchaseItems.forEach((_, idx) => { next[idx] = true; });
                          setRowSelection(next);
                        }
                      }}
                      className="w-3.5 h-3.5 rounded border-[#CBD5E1] accent-[#084E92] cursor-pointer disabled:cursor-not-allowed"
                    />
                  </th>
                  <th className="py-2.5 px-1.5 text-left w-32 min-w-[100px] max-w-[140px]">Item Description</th>
                  <th className="py-2.5 px-1 text-left w-32 min-w-[125px]">Unit</th>
                  <th className="py-2.5 px-1 text-left w-36 min-w-[140px]">Brand</th>
                  <th className="py-2.5 px-1 text-left w-48 min-w-[180px]">Vendor Name</th>
                  <th className="py-2.5 px-1 text-center w-14">Qty</th>
                  <th className="py-2.5 px-1 text-right w-16">Rate (₹) <span className="text-red-500">*</span></th>
                  <th className="py-2.5 px-1 text-right w-14">Disc (%)</th>
                  {!isGeneratePo && isGstApplicable && (
                    <>
                      <th className="py-2.5 px-1 text-center w-16">HSN</th>
                      <th className="py-2.5 px-0.5 text-center w-12">GST (%)</th>
                      {hasAnyCessApplicable && (
                        <th className="py-2.5 px-0.5 text-center w-12">CESS (%)</th>
                      )}
                      <th className="py-2.5 px-1 text-right w-20">Taxable (₹)</th>
                      <th className="py-2.5 px-1 text-right w-16">Tax (₹)</th>
                      <th className="py-2.5 px-1.5 text-right w-20">Total (₹)</th>
                    </>
                  )}
                  {(isGeneratePo || !isGstApplicable) && (
                    <th className="py-2.5 px-2 text-right w-24">Amount (₹)</th>
                  )}
                  <th className="py-2.5 px-1 text-center w-9">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {purchaseItems.length === 0 ? (
                  <tr>
                    <td colSpan={(!isGeneratePo && isGstApplicable) ? (hasAnyCessApplicable ? 14 : 13) : 10} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                        <div className="w-10 h-10 rounded-2xl bg-blue-50 flex items-center justify-center text-[#084E92] mb-2.5">
                          <Package className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-semibold text-gray-800">No purchase items added</p>
                        <p className="text-[11px] text-gray-400 mt-0.5">Search and select raw material items above to include them in this purchase order.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  purchaseItems.map((item, idx) => {
                    const isSelected = !!rowSelection[idx];
                    const calc = calculatedTotals.itemCalculations[item.rawMaterialId] || {
                      qty: Number(poQtyMap[item.rawMaterialId]) || 0,
                      price: Number(priceMap[item.rawMaterialId]) || 0,
                      discountPct: Number(discountMap[item.rawMaterialId]) || 0,
                      discountAmt: 0,
                      taxable: 0,
                      gstPct: 18,
                      gstAmt: 0,
                      cgstPct: 9,
                      sgstPct: 9,
                      igstPct: 18,
                      cessPct: 0,
                      itemTax: 0,
                      itemTotal: 0,
                    };
                    const itemRemarks = itemRemarksMap[item.rawMaterialId] ?? item.remarks ?? '';
                    const isRemarksOpen = Boolean(openRemarksMap[item.rawMaterialId]);

                    return (
                      <tr key={item.rawMaterialId} className={`hover:bg-blue-50/20 transition-colors ${isSelected ? 'bg-blue-50/30' : ''}`}>
                        <td className="py-2 px-1 text-center align-top pt-2.5 w-7">
                          <input
                            type="checkbox"
                            disabled={isReadOnly}
                            checked={isSelected}
                            onChange={() => setRowSelection(prev => ({ ...prev, [idx]: !prev[idx] }))}
                            className="w-3.5 h-3.5 rounded border-[#CBD5E1] accent-[#084E92] cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="py-2 px-1.5 align-top w-32 min-w-[100px] max-w-[140px]">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => openQuotationModal(item)}
                                title="Click to compare vendor prices"
                                className="text-[#084E92] font-semibold underline underline-offset-2 hover:text-[#063d73] cursor-pointer text-left inline-flex items-center gap-1 text-xs truncate max-w-[110px]"
                              >
                                <span className="truncate">{item.itemName}</span>
                              </button>
                              {item.source === 'manual' && (
                                <span className="text-[8px] font-semibold uppercase tracking-wide text-[#0B5CAD] bg-[#EFF6FF] px-1 py-0.2 rounded shrink-0">
                                  Added
                                </span>
                              )}
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => toggleItemRemarks(item.rawMaterialId)}
                                  title={isRemarksOpen ? 'Close remarks' : 'Add/Edit remarks'}
                                  className={`p-0.5 rounded hover:bg-blue-50 transition cursor-pointer shrink-0 ${itemRemarks ? 'text-[#084E92]' : 'text-gray-400 hover:text-gray-600'
                                    }`}
                                >
                                  <Pencil size={10} />
                                </button>
                              )}
                            </div>

                            {isRemarksOpen ? (
                              <div className="mt-0.5">
                                <input
                                  type="text"
                                  autoFocus
                                  value={itemRemarks}
                                  onChange={(e) =>
                                    setItemRemarksMap((prev) => ({
                                      ...prev,
                                      [item.rawMaterialId]: e.target.value,
                                    }))
                                  }
                                  onBlur={() =>
                                    setItemRemarksMap((prev) => ({
                                      ...prev,
                                      [item.rawMaterialId]: formatRemarks(prev[item.rawMaterialId] || ''),
                                    }))
                                  }
                                  disabled={isReadOnly}
                                  placeholder="Remarks..."
                                  className="w-full max-w-[120px] h-5.5 border border-[#CBD5E1] rounded px-1 text-[10px] text-[#1E293B] outline-none focus:border-[#084E92] bg-white disabled:bg-[#F8FAFC]"
                                />
                              </div>
                            ) : itemRemarks ? (
                              <p
                                onClick={() => !isReadOnly && toggleItemRemarks(item.rawMaterialId)}
                                title="Click to edit remarks"
                                className="text-[10px] text-gray-500 italic truncate max-w-[120px] cursor-pointer hover:text-gray-700 mt-0.5"
                              >
                                {itemRemarks}
                              </p>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-2 px-1 align-top pt-1.5 w-32 min-w-[125px]">
                          {(() => {
                            const currentUom = uomMap[item.rawMaterialId] || {
                              uomId: item.uomId,
                              uomName: item.uomName || item.unit || '—',
                            };
                            const rm = rawMaterials.find((r) => r.id === item.rawMaterialId);
                            const allowedList = Array.isArray(rm?.allowedUnits) && rm.allowedUnits.length > 0
                              ? rm.allowedUnits
                              : (rm?.unit ? [rm.unit] : []);

                            let options = allowedList.map((u) => ({
                              value: String(u.id),
                              label: u.nameEnglish || u.symbolEnglish || `Unit #${u.id}`,
                            }));

                            if (currentUom.uomId && !options.some((opt) => String(opt.value) === String(currentUom.uomId))) {
                              options = [
                                { value: String(currentUom.uomId), label: currentUom.uomName || `Unit #${currentUom.uomId}` },
                                ...options,
                              ];
                            }

                            if (isReadOnly) {
                              return (
                                <span className="inline-block bg-gray-100 px-1.5 py-0.5 rounded font-medium text-[10px] text-gray-700">
                                  {currentUom.uomName || '—'}
                                </span>
                              );
                            }

                            return (
                              <div className="w-full min-w-[120px]">
                                <SearchableSelect
                                  name={`unit-${item.rawMaterialId}`}
                                  value={currentUom.uomId ? String(currentUom.uomId) : ''}
                                  onChange={(e) => handleUnitChange(item.rawMaterialId, e.target.value)}
                                  options={options}
                                  placeholder="Select unit"
                                  disabled={isReadOnly}
                                  isClearable={false}
                                  hasError={!currentUom.uomId || !currentUom.uomName}
                                />
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-2 px-1 align-top pt-1.5 w-36 min-w-[140px]">
                          <div className="w-full min-w-[135px]">
                            <BrandDropdown
                              name={`brand-${item.rawMaterialId}`}
                              rawMaterialId={item.rawMaterialId}
                              outletId={activeOutletId ? Number(activeOutletId) : undefined}
                              subOutletId={
                                (selectedSubOutletId || pr?.subOutletId || poRecord?.subOutletId || state?.subOutletId)
                                  ? Number(selectedSubOutletId || pr?.subOutletId || poRecord?.subOutletId || state?.subOutletId)
                                  : undefined
                              }
                              value={brandMap[item.rawMaterialId]?.brandId}
                              savedBrandName={brandMap[item.rawMaterialId]?.brandName || ''}
                              onChange={(brandId, brand) =>
                                setBrandMap((prev) => ({
                                  ...prev,
                                  [item.rawMaterialId]: { brandId, brandName: brand?.name || '' },
                                }))
                              }
                              readOnly={isReadOnly}
                            />
                          </div>
                        </td>
                        <td className="py-2 px-1 align-top pt-1.5 w-48 min-w-[180px]">
                          <div className="relative w-full min-w-[175px]">
                            <SearchableSelect
                              name={`vendor-${item.rawMaterialId}`}
                              value={
                                vendorMap[item.rawMaterialId] ||
                                (isSingleVendorPo
                                  ? (commonVendorId || poRecord?.vendorId || state?.vendorId || '')
                                  : '')
                              }
                              onChange={(e) =>
                                handleVendorChange(item.rawMaterialId, e.target.value)
                              }
                              options={mappedVendors.map((v) => ({
                                value: String(v.id),
                                label: v.name,
                              }))}
                              placeholder="Select Vendor"
                              disabled={isReadOnly || isSingleVendorPo}
                            />
                          </div>
                        </td>
                        <td className="py-2 px-1 text-center align-top pt-1.5 w-14">
                          <input
                            type="number"
                            min="1"
                            value={poQtyMap[item.rawMaterialId] ?? ''}
                            onKeyDown={(e) => {
                              if (e.key === '-' || e.key === 'e') e.preventDefault();
                            }}
                            onChange={(e) =>
                              setPoQtyMap((prev) => ({
                                ...prev,
                                [item.rawMaterialId]: e.target.value === '' ? '' : Math.max(1, Number(e.target.value)),
                              }))
                            }
                            disabled={isReadOnly}
                            onWheel={(e) => {
                              e.currentTarget.blur();
                            }}
                            placeholder="0"
                            className="w-12 h-7.5 border border-[#E2E8F0] rounded-lg text-center font-bold text-xs outline-none focus:border-[#084E92] disabled:bg-[#F8FAFC] disabled:text-[#475467]"
                          />
                        </td>
                        <td className="py-2 px-1 text-right align-top pt-1.5 w-16">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={priceMap[item.rawMaterialId] ?? ''}
                            onKeyDown={(e) => {
                              if (e.key === '-' || e.key === 'e') e.preventDefault();
                            }}
                            onChange={(e) =>
                              setPriceMap((prev) => ({
                                ...prev,
                                [item.rawMaterialId]: e.target.value === '' ? '' : Math.max(0, Number(e.target.value)),
                              }))
                            }
                            disabled={isReadOnly}
                            onWheel={(e) => {
                              e.currentTarget.blur();
                            }}
                            placeholder="0.00"
                            className={`w-14 h-7.5 border rounded-lg text-right px-1 font-medium text-xs outline-none focus:border-[#084E92] disabled:bg-[#F8FAFC] ${
                              !isReadOnly &&
                              (priceMap[item.rawMaterialId] === '' ||
                                priceMap[item.rawMaterialId] === undefined ||
                                priceMap[item.rawMaterialId] === null ||
                                isNaN(Number(priceMap[item.rawMaterialId])) ||
                                Number(priceMap[item.rawMaterialId]) <= 0)
                                ? 'border-red-400 bg-red-50/40'
                                : 'border-[#E2E8F0]'
                            }`}
                          />
                        </td>
                        <td className="py-2 px-1 text-right align-top pt-1.5 w-14">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={discountMap[item.rawMaterialId] ?? 0}
                            onKeyDown={(e) => {
                              if (e.key === '-' || e.key === 'e') e.preventDefault();
                            }}
                            onChange={(e) =>{
                                handleItemDiscountChange(item.rawMaterialId, e.target.value);
                            }}
                            disabled={isReadOnly}
                            onWheel={(e) => {
                              e.currentTarget.blur();
                            }}
                            placeholder="0"
                            className="w-12 h-7.5 border border-[#E2E8F0] rounded-lg text-right px-1 font-medium text-xs outline-none focus:border-[#084E92] disabled:bg-[#F8FAFC]"
                          />
                        </td>
                        {!isGeneratePo && isGstApplicable ? (
                          <>
                            <td className="py-2 px-1 text-center align-top pt-1.5 w-16">
                              <input
                                type="text"
                                value={hsnMap[item.rawMaterialId] ?? ''}
                                onChange={(e) =>
                                  setHsnMap((prev) => ({
                                    ...prev,
                                    [item.rawMaterialId]: e.target.value,
                                  }))
                                }
                                disabled={isReadOnly}
                                placeholder="HSN"
                                className="w-14 h-7.5 border border-[#E2E8F0] rounded-lg px-1 text-center text-xs font-mono outline-none focus:border-[#084E92] disabled:bg-[#F8FAFC]"
                              />
                            </td>
                            <td className="py-2 px-0.5 text-center align-top pt-1.5 w-12">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                value={gstMap[item.rawMaterialId] ?? 18}
                                onKeyDown={(e) => {
                                  if (e.key === '-' || e.key === 'e') e.preventDefault();
                                }}
                                onChange={(e) => {
                                  const v = e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                                  setGstMap((prev) => ({ ...prev, [item.rawMaterialId]: v }));
                                }}
                                onWheel={(e) => e.currentTarget.blur()}
                                disabled={isReadOnly}
                                placeholder="18"
                                className="w-10 h-7.5 border border-[#E2E8F0] rounded-lg text-center text-xs px-0.5 outline-none focus:border-[#084E92] disabled:bg-[#F8FAFC]"
                              />
                            </td>
                           {hasAnyCessApplicable && (
                              <td className="py-2 px-0.5 text-center align-top pt-1.5 w-12">
                                {(item.isCessApplicable || rawMaterials.find((r) => Number(r.id) === Number(item.rawMaterialId))?.isCessApplicable) ? (
                                  <input
                                    type="number"
                                    min="0"
                                    max="100"
                                    step="0.01"
                                    value={cessMap[item.rawMaterialId] ?? 0}
                                    onKeyDown={(e) => {
                                      if (e.key === '-' || e.key === 'e') e.preventDefault();
                                    }}
                                    onChange={(e) => {
                                      const v = e.target.value === '' ? '' : Math.max(0, Number(e.target.value));
                                      setCessMap((prev) => ({ ...prev, [item.rawMaterialId]: v }));
                                    }}
                                    onWheel={(e) => e.currentTarget.blur()}
                                    disabled={isReadOnly}
                                    placeholder="0"
                                    className="w-10 h-7.5 border border-[#E2E8F0] rounded-lg text-center text-xs px-0.5 outline-none focus:border-[#084E92] disabled:bg-[#F8FAFC]"
                                  />
                                ) : (
                                  <span className="text-gray-400 font-medium">-</span>
                                )}
                              </td>
                            )}
                            <td className="py-2 px-1 text-right font-medium text-xs text-gray-700 font-mono align-top pt-2 w-20 whitespace-nowrap">
                              ₹{calc.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2 px-1 text-right font-medium text-xs text-amber-700 font-mono align-top pt-2 w-16 whitespace-nowrap">
                              ₹{calc.itemTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2 px-1.5 text-right font-bold text-xs text-gray-900 font-mono align-top pt-2 w-20 whitespace-nowrap">
                              ₹{calc.itemTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </>
                        ) : (
                          <td className="py-2 px-2 text-right font-bold text-xs text-gray-900 font-mono align-top pt-2 w-24 whitespace-nowrap">
                            ₹{calc.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        )}
                        <td className="py-2 px-1 text-center align-top pt-2 w-9">
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => setItemToDelete(item)}
                              className="w-6 h-6 rounded-lg flex items-center justify-center text-gray-400 hover:!text-red-600 hover:!bg-red-50 transition-colors duration-150 cursor-pointer mx-auto group"
                              title="Remove from PO"
                            >
                              <Trash2 size={13} className="text-gray-400 group-hover:!text-red-600 transition-colors duration-150" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Summary Section */}
          {isGeneratePo ? (
            <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4 flex items-center justify-between">
              <span className="text-xs text-gray-500 font-medium">
                Total Items: <strong className="text-gray-800">{includedItems.length}</strong>
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-600 font-bold uppercase tracking-wide">Total Amount:</span>
                <span className="text-lg font-bold text-[#084E92] font-mono">
                  ₹{calculatedTotals.totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          ) : (
            <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-6">
              {isGstApplicable && (
                <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm mb-6">
                  <div className="flex items-center justify-between pb-3 mb-3 border-b border-gray-100">
                    <div className="flex items-center gap-2">
                      {/* <PlusCircle size={16} className="text-[#084E92]" /> */}
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#084E92]">
                        Other Costing / Charges (Transportation, Handling, etc.)
                      </h3>
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={handleAddOtherCost}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#084E92] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition cursor-pointer"
                      >
                        <Plus size={13} />
                        Add Cost
                      </button>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {otherCosts.map((costItem, index) => (
                      <div key={costItem.id || index} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={costItem.label}
                          onChange={(e) => handleOtherCostChange(costItem.id, 'label', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="e.g. Delivery Charge, Packaging, Freight..."
                          className="w-64 sm:w-80 md:w-96 max-w-full h-9 border border-[#E2E8F0] rounded-lg px-2.5 text-xs text-[#1E293B] outline-none focus:border-[#084E92] bg-white disabled:bg-[#F8FAFC]"
                        />
                        <div className="w-36 relative">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs font-medium">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={costItem.cost}
                            onKeyDown={(e) => {
                              if (e.key === '-' || e.key === 'e') e.preventDefault();
                            }}
                            onChange={(e) => handleOtherCostChange(costItem.id, 'cost', e.target.value)}
                            disabled={isReadOnly}
                            placeholder="0.00"
                            onWheel={(e) => e.currentTarget.blur()}
                            className="w-full h-9 border border-[#E2E8F0] rounded-lg pl-6 pr-2 text-right text-xs font-mono text-[#1E293B] outline-none focus:border-[#084E92] bg-white disabled:bg-[#F8FAFC]"
                          />
                        </div>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemoveOtherCost(costItem.id)}
                            disabled={otherCosts.length === 1 && !costItem.label && !costItem.cost}
                            className="w-8 h-8 rounded-lg border border-gray-200 text-gray-400 hover:text-red-600 hover:bg-red-50 hover:border-red-200 flex items-center justify-center transition cursor-pointer disabled:opacity-40 shrink-0"
                            title="Remove cost"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {totalOtherCosts > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-gray-100 flex justify-start items-center gap-2 text-xs">
                      <span className="font-semibold text-gray-500 uppercase tracking-wider">Total Other Costs:</span>
                      <span className="font-bold text-gray-900 font-mono">
                        ₹{totalOtherCosts.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {isGstApplicable ? (
                  <div className="xl:col-span-7 bg-white rounded-xl border border-gray-200 p-4 sm:p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4 pb-2.5 border-b border-gray-100">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#084E92] flex items-center gap-1.5">
                    
                        Tax Breakdown {isInterState ? '(Inter-State IGST)' : '(Intra-State CGST + SGST)'}
                      </h3>
                      <span className="text-[10px] font-semibold bg-blue-50 text-[#084E92] px-2.5 py-0.5 rounded-full border border-blue-100">
                        GST Rate Breakdown
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-gray-200 text-gray-500 font-bold uppercase text-[11px]">
                            <th className="pb-2.5 px-2 text-left whitespace-nowrap">TAX RATE</th>
                            <th className="pb-2.5 px-2 text-right whitespace-nowrap">TAXABLE AMT</th>
                            {!isInterState ? (
                              <>
                                <th className="pb-2.5 px-2 text-right whitespace-nowrap">SGST</th>
                                <th className="pb-2.5 w-6 text-center"></th>
                                <th className="pb-2.5 px-2 text-right whitespace-nowrap">CGST</th>
                              </>
                            ) : (
                              <th className="pb-2.5 px-2 text-right whitespace-nowrap">IGST</th>
                            )}
                            {calculatedTotals.totalCESS > 0 && (
                              <>
                                <th className="pb-2.5 w-6 text-center"></th>
                                <th className="pb-2.5 px-2 text-right whitespace-nowrap">CESS</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 font-mono">
                          {calculatedTotals.taxBreakdowns && calculatedTotals.taxBreakdowns.length > 0 ? (
                            calculatedTotals.taxBreakdowns.map((rate, idx) => (
                              <tr key={`${rate.gstPct}_${rate.cessPct || 0}_${idx}`} className="hover:bg-gray-50/60 transition-colors">
                                <td className="py-2.5 px-2 font-sans whitespace-nowrap">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-blue-50 text-[#084E92] border border-blue-100">
                                    {Number(rate.gstPct).toFixed(2)}% GST
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1.5 font-mono">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded font-sans">
                                      of
                                    </span>
                                    <span className="font-semibold text-gray-800">
                                      ₹{Number(rate.taxable).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                    <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-gray-100/90 text-gray-500 font-bold text-[11px] font-sans">
                                      =
                                    </span>
                                  </div>
                                </td>
                                {!isInterState ? (
                                  <>
                                    <td className="py-2.5 px-2 text-right whitespace-nowrap font-mono font-semibold text-gray-800">
                                      ₹{Number(rate.sgstAmt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-2.5 w-6 px-0.5 text-center">
                                      <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-blue-50 text-[#084E92] font-bold text-[11px] font-sans border border-blue-100">
                                        +
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-2 text-right whitespace-nowrap font-mono font-semibold text-gray-800">
                                      ₹{Number(rate.cgstAmt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </td>
                                  </>
                                ) : (
                                  <td className="py-2.5 px-2 text-right whitespace-nowrap font-mono font-semibold text-gray-800">
                                    ₹{Number(rate.igstAmt).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                )}
                                {calculatedTotals.totalCESS > 0 && (
                                  <>
                                    <td className="py-2.5 w-6 px-0.5 text-center">
                                      <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-blue-50 text-[#084E92] font-bold text-[11px] font-sans border border-blue-100">
                                        +
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-2 text-right whitespace-nowrap font-mono font-semibold text-gray-800">
                                      <div className="inline-flex items-center justify-end gap-1.5 font-mono">
                                        <span>
                                          ₹{Number(rate.cessAmt || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </span>
                                        {Number(rate.cessPct || 0) > 0 ? (
                                          <span className="text-[10px] font-sans font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                            ({Number(rate.cessPct)}% CESS)
                                          </span>
                                        ) : null}
                                      </div>
                                    </td>
                                  </>
                                )}
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={!isInterState ? (calculatedTotals.totalCESS > 0 ? 7 : 5) : (calculatedTotals.totalCESS > 0 ? 5 : 3)} className="py-4 text-center text-gray-400 italic">
                                No taxable line items
                              </td>
                            </tr>
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-dashed border-gray-300 font-bold text-gray-900 font-mono">
                            <td className="pt-3 px-2 font-sans uppercase tracking-wider text-xs whitespace-nowrap">TOTAL</td>
                            <td className="pt-3 px-2 text-right whitespace-nowrap">
                              ₹{Number(calculatedTotals.totalTaxable).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            {!isInterState ? (
                              <>
                                <td className="pt-3 px-2 text-right text-[#084E92] whitespace-nowrap">
                                  ₹{Number(calculatedTotals.totalSGST).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                                <td className="pt-3 w-6 px-0.5"></td>
                                <td className="pt-3 px-2 text-right text-[#084E92] whitespace-nowrap">
                                  ₹{Number(calculatedTotals.totalCGST).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                              </>
                            ) : (
                              <td className="pt-3 px-2 text-right text-[#084E92] whitespace-nowrap">
                                ₹{Number(calculatedTotals.totalIGST).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            )}
                            {calculatedTotals.totalCESS > 0 && (
                              <>
                                <td className="pt-3 w-6 px-0.5"></td>
                                <td className="pt-3 px-2 text-right text-[#084E92] whitespace-nowrap">
                                  ₹{Number(calculatedTotals.totalCESS).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                              </>
                            )}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="xl:col-span-7 bg-white rounded-xl border border-gray-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-3 mb-3 border-b border-gray-100">
                        <div className="flex items-center gap-2">
                          <PlusCircle size={16} className="text-[#084E92]" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[#084E92]">
                            Other Costing / Charges
                          </h3>
                        </div>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={handleAddOtherCost}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#084E92] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition cursor-pointer"
                          >
                            <Plus size={13} />
                            Add Cost
                          </button>
                        )}
                      </div>
                      <div className="space-y-2.5">
                        {otherCosts.map((costItem, index) => (
                          <div key={costItem.id || index} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={costItem.label}
                              onChange={(e) => handleOtherCostChange(costItem.id, 'label', e.target.value)}
                              disabled={isReadOnly}
                              placeholder="e.g. Delivery, Packaging, Handling..."
                              className="flex-1 h-9 border border-[#E2E8F0] rounded-lg px-2.5 text-xs text-[#1E293B] outline-none focus:border-[#084E92] bg-white disabled:bg-[#F8FAFC]"
                            />
                            <div className="w-32 relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs font-medium">₹</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={costItem.cost}
                                onKeyDown={(e) => {
                                  if (e.key === '-' || e.key === 'e') e.preventDefault();
                                }}
                                onChange={(e) => handleOtherCostChange(costItem.id, 'cost', e.target.value)}
                                disabled={isReadOnly}
                                onWheel={(e) => e.currentTarget.blur()}
                                placeholder="0.00"
                                className="w-full h-9 border border-[#E2E8F0] rounded-lg pl-6 pr-2 text-right text-xs font-mono text-[#1E293B] outline-none focus:border-[#084E92] bg-white disabled:bg-[#F8FAFC]"
                              />
                            </div>
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOtherCost(costItem.id)}
                                disabled={otherCosts.length === 1 && !costItem.label && !costItem.cost}
                                className="w-8 h-8 rounded-lg border border-gray-200 text-gray-400 hover:text-red-600 hover:bg-red-50 hover:border-red-200 flex items-center justify-center transition cursor-pointer disabled:opacity-40 shrink-0"
                                title="Remove cost"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    {totalOtherCosts > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-gray-100 flex justify-between items-center text-xs">
                        <span className="font-semibold text-gray-500 uppercase tracking-wider">Total Other Costs:</span>
                        <span className="font-bold text-gray-900 font-mono">
                          ₹{totalOtherCosts.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Right Column: Grand Total & Amount In Words */}
                <div className="xl:col-span-5 bg-white rounded-xl border border-gray-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Sub Total:</span>
                      <span className="font-semibold text-gray-800 font-mono">{formatCurrency(calculatedTotals.subtotal)}</span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-1 border-b border-gray-100">
                      <span className="text-gray-500">Overall Discount (%):</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={overallDiscountPercentage}
                          onChange={(e) => handleOverallDiscountChange(e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          disabled={isReadOnly}
                          className="w-16 h-7 px-2 rounded-lg border border-[#E2E8F0] text-xs text-right outline-none focus:border-[#084E92] disabled:bg-[#F8FAFC]"
                        />
                        <span>%</span>
                      </div>
                    </div>

                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Discount Amount:</span>
                      <span className="font-semibold text-red-600 font-mono">-{formatCurrency(calculatedTotals.totalDiscount)}</span>
                    </div>

                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">{isGstApplicable ? 'Sub Total (Taxable):' : 'Amount after Discount:'}</span>
                      <span className="font-semibold text-gray-800 font-mono">{formatCurrency(calculatedTotals.totalTaxable)}</span>
                    </div>

                    {isGstApplicable && (
                      <div className="flex justify-between py-1 border-b border-gray-100">
                        <span className="text-gray-500">Total Tax:</span>
                        <span className="font-semibold text-gray-800 font-mono">{formatCurrency(calculatedTotals.totalTax)}</span>
                      </div>
                    )}
                    {totalOtherCosts > 0 && (() => {
                      const labels = otherCosts
                        .map((c) => (c.label || '').trim())
                        .filter(Boolean);
                      const displayTitle = labels.length > 0
                        ? `Other Costs (${labels.join(', ')}):`
                        : 'Other Costs:';
                      return (
                        <div className="flex justify-between py-1 border-b border-gray-100">
                          <span className="text-gray-500 truncate max-w-[220px]" title={displayTitle}>
                            {displayTitle}
                          </span>
                          <span className="font-semibold text-gray-800 font-mono">
                            +{formatCurrency(totalOtherCosts)}
                          </span>
                        </div>
                      );
                    })()}
                    <div className="flex justify-between py-1 border-b border-gray-100">
                      <span className="text-gray-500">Round Off:</span>
                      <span className="font-semibold text-gray-600 font-mono">
                        {calculatedTotals.roundOff >= 0 ? `+${calculatedTotals.roundOff}` : `${calculatedTotals.roundOff}`}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-2 border-t border-gray-200">
                      <span className="text-sm font-bold text-gray-800 uppercase tracking-wide">Net Amount:</span>
                      <span className="text-2xl font-bold text-[#084E92] font-mono">
                        {formatCurrency(calculatedTotals.netAmount)}
                      </span>
                    </div>
                  </div>

                  {calculatedTotals.amountInWords && (
                    <div className="mt-3 pt-2.5 border-t border-dashed border-gray-200 bg-blue-50/50 rounded-lg p-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 mb-0.5">Amount in Words</p>
                      <p className="text-xs font-semibold text-[#084E92] italic">
                        {calculatedTotals.amountInWords}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm mt-6">
          <div className="px-6 py-5 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-[#0B5CAD]" />
              <h2 className="text-sm font-semibold text-[#1E293B]">
                Remarks {isRejectMode && <span className="text-red-500">*</span>}
              </h2>
            </div>
          </div>
          <div className="p-6">
            <textarea
              rows={4}
              value={remarks}
              disabled={isReadOnly && !isRejectMode}
              onChange={(e) => {
                setRemarks(e.target.value);
                if (remarksError) setRemarksError('');
              }}
              onBlur={() => setRemarks((prev) => formatRemarks(prev))}
              placeholder={
                isRejectMode
                  ? 'Please state the reason for rejecting this purchase order...'
                  : 'Add any specific terms, instructions, or notes for the vendor...'
              }
              className={`w-full p-4 rounded-xl border ${remarksError ? 'border-red-400 focus:border-red-500' : 'border-[#E2E8F0] focus:border-[#0B5CAD]'
                } text-sm outline-none resize-none transition disabled:bg-[#F8FAFC]`}
            />
            {remarksError && (
              <p className="text-xs text-red-500 mt-1.5">{remarksError}</p>
            )}
          </div>
        </div>

        {submitError && (
          <div className="mt-4 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {submitError}
          </div>
        )}

        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-sm mt-6">
          <div className="px-6 py-5 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-[#0B5CAD]" />
              <h2 className="text-sm font-semibold text-[#1E293B]">
                Terms &amp; Conditions
              </h2>
            </div>
          </div>
          <div className="p-6">
            <textarea
              rows={4}
              value={termsAndConditions}
              disabled={isReadOnly && !isRejectMode}
              onChange={(e) => setTermsAndConditions(e.target.value)}
              placeholder="Vendor's terms & conditions will auto-fill here on vendor selection — you can edit them."
              className="w-full p-4 rounded-xl border border-[#E2E8F0] focus:border-[#0B5CAD] text-sm outline-none resize-none transition disabled:bg-[#F8FAFC]"
            />
          </div>
        </div>

        <div className="flex justify-between items-center mt-6">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="px-6 py-2.5 border border-[#E2E8F0] rounded-lg text-sm font-medium text-[#475569] hover:bg-gray-50 cursor-pointer"
          >
            Cancel
          </button>
          {isReviewMode || isExistingInProgress ? (
            <div className="flex gap-3 ml-auto">
              {!isRejectMode && (isApproveMode || isExistingInProgress) && (
                <>
                  <button
                    type="button"
                    disabled={isSaving || !canEdit}
                    onClick={handleSaveInProgress}
                    className="px-6 py-2.5 border border-[#084E92] text-[#084E92] rounded-lg hover:bg-[#EFF6FF] cursor-pointer disabled:opacity-50 font-medium text-sm transition"
                  >
                    {isSaving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving || !canEdit}
                    onClick={handleApprovePO}
                    className="px-6 py-2.5 bg-[#14804A] text-white rounded-lg hover:bg-[#106b3d] cursor-pointer disabled:opacity-50 font-medium text-sm transition"
                  >
                    {isSaving ? 'Approving...' : 'Approve purchase order'}
                  </button>
                </>
              )}
              {isRejectMode && (
                <button
                  type="button"
                  disabled={isSaving || !canEdit}
                  onClick={handleOpenRejectConfirm}
                  className="px-6 py-2.5 border border-red-300 text-red-600 rounded-lg hover:bg-red-50 cursor-pointer disabled:opacity-50 font-medium text-sm transition"
                >
                  {isSaving ? 'Rejecting...' : 'Reject purchase order'}
                </button>
              )}
            </div>
          ) : isGeneratePo ? (
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isSaving || isReadOnly}
                onClick={handleSaveDraft}
                className="px-6 py-2.5 bg-[#084E92] text-white rounded-lg hover:bg-[#063d73] cursor-pointer disabled:opacity-50 font-medium text-sm transition shadow-sm"
              >
                {isSaving ? 'Generating...' : 'Generate Purchase Order'}
              </button>
            </div>
          ) : canPerformAction ? (
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isSaving || isReadOnly}
                onClick={handleSaveDraft}
                className="px-6 py-2.5 border border-[#084E92] text-[#084E92] rounded-lg hover:bg-[#EFF6FF] cursor-pointer disabled:opacity-50 font-medium text-sm transition"
              >
                {isSaving ? 'Saving...' : 'Save Draft'}
              </button>
              <button
                type="button"
                disabled={isSaving || isReadOnly}
                onClick={handleGenerate}
                className="px-6 py-2.5 bg-[#084E92] text-white rounded-lg hover:bg-[#063d73] cursor-pointer disabled:opacity-50 font-medium text-sm transition shadow-sm"
              >
                {isSaving ? 'Sending...' : 'Sent For Approval'}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <VendorPriceComparisonModal
        open={!!quotationItem}
        item={quotationItem}
        quotations={quotations}
        loading={quotationsLoading}
        onClose={closeQuotationModal}
        onSelectPrice={handleSelectPrice}
        outletId={activeOutletId}
        lockedVendorId={isSingleVendorPo ? (commonVendorId || poRecord?.vendorId || state?.vendorId || vendorMap[quotationItem?.rawMaterialId] || '') : null}
        onVendorMapped={async () => {
          await loadVendorOutletMappings();
          if (quotationItem) {
            openQuotationModal(quotationItem);
          }
        }}
      />

      <DeleteConfirmModal
        isOpen={showRejectModal}
        onClose={() => {
          if (!isSubmitting && !poSaving) setShowRejectModal(false);
        }}
        onConfirm={handleRejectPO}
        title="Reject Purchase Order"
        itemLabel={poRecord?.poCode || state?.poCode || (targetPoId ? `PO #${targetPoId}` : 'this purchase order')}
        description="Are you sure you want to reject this purchase order? This action cannot be undone."
        saving={isSubmitting || poSaving}
      />

      <DeleteConfirmModal
        isOpen={Boolean(itemToDelete)}
        onClose={() => setItemToDelete(null)}
          onConfirm={() => {
          if (itemToDelete?.rawMaterialId) {
            handleRemoveItem(itemToDelete.rawMaterialId);
          }
          setItemToDelete(null);
        }}
        title="Remove Raw Material"
        itemLabel={itemToDelete?.itemName}
        description={`Are you sure you want to remove "${itemToDelete?.itemName}" from this purchase order?`}
      />

      <VendorChangeConfirmModal
        isOpen={showVendorChangeModal}
        onClose={() => {
          if (!isSwitchingVendor) {
            setShowVendorChangeModal(false);
            setPendingVendorId(null);
          }
        }}
        onConfirm={handleConfirmVendorChange}
        vendorName={vendors.find((v) => String(v.id) === String(pendingVendorId))?.name || 'Selected Vendor'}
        loading={isSwitchingVendor}
      />

      <GenerateStockTransferModal
        isOpen={showStockTransferModal}
        onClose={() => setShowStockTransferModal(false)}
        initialItems={selectedItemsForTransfer}
        currentOutletId={activeOutletId}
        onSuccess={() => {
          setRowSelection({});
        }}
      />
    </Container>
  );
};

export default CreatePurchaseOrder;