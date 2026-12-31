import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileText,
  Loader2,
  Package,
  Pencil,
  Plus,
  Save,
  Search,
  Send,
  Store,
  Trash2,
  Upload,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import { AccessDenied } from '@/components/common/AccessDenied';
import SearchableSelect from '@/utils/SearchableSelect';
import BrandDropdown, { toBrandIdPayload, readBrandId, readBrandName } from '@/components/common/BrandDropdown';
import { CompanyFormSelect } from '@/components/common/CompanyFormSelect';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useOrgScope } from '@/hooks/useOrgScope';
import { usePagePermissions } from '@/utils/permissions';
import { getOrgIdFromToken, getUserIdFromToken } from '@/utils/auth';
import { formatRemarks } from '@/utils/textUtils';
import { notify, getApiErrorMessage } from '@/utils/toast';
import { formatBytes } from '@/hooks/use-file-upload';
import { checkIsInterState, formatCurrency } from '@/pages/purchase-order-requests/utils/taxUtils';
import { filterActiveApprovedVendors } from '../vendors/vendorHelper';
import {
  createManualPurchase,
  deleteManualPurchaseFile,
  getActiveAssetUnits,
  getAssetUnits,
  getAllActiveVendors,
  getAllActiveWithSearchPaginated,
  getAllKitchenMenuItem,
  getAllRawMaterialItems,
  getAllRawMaterialUnits,
  getAllVendorOutletMappings,
  getCompanyById,
  getEligibleJwosForPurchase,
  getJobWorkOrderById,
  getManualPurchaseById,
  getManualPurchaseFiles,
  getPaymentModesLookup,
  getVendorById,
  lookupManualPurchaseItems,
  updateManualPurchase,
  uploadManualPurchaseFiles,
} from '@/services/apiServices';
import {
  calculateManualPurchaseTotals,
  DEFAULT_PAYMENT_MODES,
  extractArrayEnvelope,
  extractFilesList,
  getItemTypeLabel,
  MANUAL_PURCHASE_ITEM_TYPES,
  MANUAL_PURCHASE_STATUS,
  normalizeLookupItems,
  normalizeManualPurchaseStatus,
  parseDateToInput,
  PURCHASE_TYPES,
  todayISODate,
} from './manualPurchaseUtils';

const BRAND_CAPABLE_TYPES = new Set([
  'RAW_MATERIAL',
  'PACKAGING',
  'KITCHEN_CONSUMABLE',
  'SEMI_FINISHED',
]);

let rowKeySeq = 1;
const nextRowKey = () => `mp_row_${Date.now()}_${rowKeySeq++}`;

const SectionCard = ({ children, className = '' }) => (
  <div className={`bg-white border border-[#E2E8F0] rounded-2xl shadow-sm ${className}`}>
    {children}
  </div>
);

const SectionHeader = ({ icon: Icon, title, right }) => (
  <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3 flex-wrap">
    <div className="flex items-center gap-2">
      {Icon && (
        <span className="w-7 h-7 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
          <Icon size={15} />
        </span>
      )}
      <h2 className="text-sm sm:text-base font-semibold text-[#1E293B]">{title}</h2>
    </div>
    {right}
  </div>
);

const CreateManualPurchase = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const initialJwoId = searchParams.get('jwoId');
  const isEditMode = Boolean(id);
  const navigate = useNavigate();

  const { canAdd, canEdit, canView } = usePagePermissions([
    'Generate Purchase Order',
    'Edit Purchase Order',
    'View Purchase Order'
  ]);

  const {
    loading: scopeLoading,
    isOutletUser,
    units,
    selectedUnitId,
    effectiveOutletId,
    userCompanyId,
    getSubOutlets,
    getSubLocations,
  } = useOrgScope();

  const [initialLoading, setInitialLoading] = useState(isEditMode);
  const [submitting, setSubmitting] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(null);
  const [currentStatus, setCurrentStatus] = useState(MANUAL_PURCHASE_STATUS.PENDING);

  // Organization / Location
  const [formCompanyId, setFormCompanyId] = useState(null);
  const [outletId, setOutletId] = useState('');

  useEffect(() => {
    if (!outletId || formCompanyId) return;
    const match = units.find((u) => String(u.id) === String(outletId));
    const compId = match?.companyId ?? match?.subCompanyId ?? match?.parentId;
    if (compId) setFormCompanyId(Number(compId));
  }, [outletId, formCompanyId, units]);

  const filteredUnits = useMemo(() => {
    if (!formCompanyId) return units;
    return units.filter((u) => Number(u.companyId ?? u.subCompanyId ?? u.parentId) === Number(formCompanyId));
  }, [units, formCompanyId]);
  const [subOutletId, setSubOutletId] = useState('');
  const [subLocationId, setSubLocationId] = useState('');
  const [outletStateId, setOutletStateId] = useState(null);

  // Header & Purchase fields
  const [purchaseCode, setPurchaseCode] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayISODate());
  const [purchaseType, setPurchaseType] = useState('CREDIT_PURCHASE');
  const [vendorBillNumber, setVendorBillNumber] = useState('');
  const [vendorBillDate, setVendorBillDate] = useState(todayISODate());
  const [dueDate, setDueDate] = useState('');
  const [remarks, setRemarks] = useState('');

  // Vendor fields
  const [isWalkInVendor, setIsWalkInVendor] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [vendorDetails, setVendorDetails] = useState(null);
  const [walkInVendorName, setWalkInVendorName] = useState('');
  const [walkInVendorPhone, setWalkInVendorPhone] = useState('');
  const [walkInVendorGstin, setWalkInVendorGstin] = useState('');
  const [isGstApplicable, setIsGstApplicable] = useState(true);
  const [manualInterState, setManualInterState] = useState(false);

  // Reference lists
  const [vendors, setVendors] = useState([]);
  const [vendorsLoading, setVendorsLoading] = useState(false);
  const [vendorOutletMappings, setVendorOutletMappings] = useState([]);
  const [paymentModes, setPaymentModes] = useState(DEFAULT_PAYMENT_MODES);
  const [rmUnits, setRmUnits] = useState([]);
  const [assetUnits, setAssetUnits] = useState([]);

  // Item Lookup Picker
  const [lookupItemType, setLookupItemType] = useState('RAW_MATERIAL');
  const [lookupSearch, setLookupSearch] = useState('');
  const [lookupResults, setLookupResults] = useState([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const pickerRef = useRef(null);
  const lookupSeqRef = useRef(0);

  // Line items
  const [rows, setRows] = useState([]);
  const [openRemarksMap, setOpenRemarksMap] = useState({});

  // Job Work Purchase integration
  const [isJobWork, setIsJobWork] = useState(Boolean(initialJwoId));
  const [jobWorkOrderId, setJobWorkOrderId] = useState(initialJwoId || '');
  const [eligibleJwos, setEligibleJwos] = useState([]);
  const [selectedJwo, setSelectedJwo] = useState(null);
  const [jobWorkLineDesc, setJobWorkLineDesc] = useState('');

  // Other costs & discounts
  const [otherCosts, setOtherCosts] = useState([{ id: Date.now(), label: '', cost: '' }]);
  const [overallDiscountPct, setOverallDiscountPct] = useState('');
  const [manualRoundOff, setManualRoundOff] = useState(null);

  // Payment fields
  const [paymentStatus, setPaymentStatus] = useState('UNPAID');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentMode, setPaymentMode] = useState('BANK_TRANSFER');
  const [paymentReference, setPaymentReference] = useState('');

  // Documents / Files
  const [pendingFiles, setPendingFiles] = useState([]);
  const [savedFiles, setSavedFiles] = useState([]);
  const [fileToDelete, setFileToDelete] = useState(null);
  const [deletingFile, setDeletingFile] = useState(false);

  // Close lookup dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setLookupOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Initialize outletId from orgScope in create mode
  useEffect(() => {
    if (isEditMode || scopeLoading || outletId) return;
    if (isOutletUser && effectiveOutletId) {
      setOutletId(String(effectiveOutletId));
      return;
    }
    if (selectedUnitId) {
      setOutletId(String(selectedUnitId));
      return;
    }
    if (units.length === 1) {
      setOutletId(String(units[0].id));
    }
  }, [isEditMode, scopeLoading, outletId, isOutletUser, effectiveOutletId, selectedUnitId, units]);

  // Fetch initial vendors, mappings, payment modes, units
  useEffect(() => {
    const loadRefData = async () => {
      setVendorsLoading(true);
      try {
        const [vRes, mapRes, payRes, rmUnitsRes, assetUnitsRes] = await Promise.allSettled([
          getAllActiveVendors(),
          getAllVendorOutletMappings(),
          getPaymentModesLookup(),
          getAllRawMaterialUnits(),
          getActiveAssetUnits().catch(() => getAssetUnits()),
        ]);

        if (vRes.status === 'fulfilled') {
          const raw = filterActiveApprovedVendors(extractArrayEnvelope(vRes.value));
          setVendors(
            raw.map((v) => {
              const person = (v.fullName || v.vendorName || v.name || '').trim();
              const company = (
                v.companyName ||
                v.companyNameEnglish ||
                v.tradeName ||
                v.gstRegisteredName ||
                ''
              ).trim();
              const displayName =
                company && person && company.toLowerCase() !== person.toLowerCase()
                  ? `${company} (${person})`
                  : company || person || `Vendor #${v.id}`;
              return {
                id: v.id,
                name: displayName,
                gstNumber: v.gstNumber || v.gstin || '',
                phone: v.mobileNumber || v.phoneNumber || '',
                stateId: v.stateId ?? v.state?.id ?? null,
                isGstApplicable:
                  v.isGstApplicable !== undefined && v.isGstApplicable !== null
                    ? Boolean(v.isGstApplicable)
                    : Boolean(v.gstNumber || v.gstin),
                raw: v,
              };
            })
          );
        }

        if (mapRes.status === 'fulfilled') {
          setVendorOutletMappings(extractArrayEnvelope(mapRes.value));
        }

        if (payRes.status === 'fulfilled') {
          const list = extractArrayEnvelope(payRes.value);
          if (list.length > 0) {
            const mapped = list.map((item) =>
              typeof item === 'string'
                ? { value: item, label: item.replace(/_/g, ' ') }
                : {
                    value: String(item.code || item.value || item.id),
                    label: item.name || item.label || String(item.code || item.value),
                  }
            );
            setPaymentModes(mapped);
          }
        }

        if (rmUnitsRes.status === 'fulfilled') {
          const rmList = extractArrayEnvelope(rmUnitsRes.value, 'Unit Details')
            .filter((u) => u?.id != null && u?.isActive !== false)
            .map((u) => ({
              id: Number(u.id),
              nameEnglish:
                u.nameEnglish || u.unitName || u.symbolEnglish || u.name || `Unit #${u.id}`,
              symbolEnglish: u.symbolEnglish || u.symbol || '',
            }));
          setRmUnits(rmList);
        }

        if (assetUnitsRes.status === 'fulfilled') {
          let rawAssetUnits = extractArrayEnvelope(assetUnitsRes.value, 'Asset Unit Details');
          if (rawAssetUnits.length === 0) {
            try {
              const fallbackRes = await getAssetUnits();
              rawAssetUnits = extractArrayEnvelope(fallbackRes, 'Asset Unit Details');
            } catch {
              rawAssetUnits = [];
            }
          }
          const assetList = rawAssetUnits
            .filter((u) => u?.id != null && u?.active !== false && u?.isActive !== false)
            .map((u) => ({
              id: Number(u.id),
              nameEnglish:
                u.name || u.unitName || u.assetUnitName || u.nameEnglish || u.symbol || `Unit #${u.id}`,
              symbolEnglish: u.symbol || u.unitSymbol || u.symbolEnglish || '',
            }));
          setAssetUnits(assetList);
        }
      } catch (err) {
        console.error('Failed loading reference data:', err);
      } finally {
        setVendorsLoading(false);
      }
    };
    loadRefData();
  }, []);

  // Fetch outlet stateId when outletId changes
  useEffect(() => {
    if (!outletId) {
      setOutletStateId(null);
      return;
    }
    let cancelled = false;
    getCompanyById(Number(outletId))
      .then((res) => {
        if (cancelled) return;
        const c = res?.data?.data ?? res?.data;
        setOutletStateId(c?.stateId ?? c?.state?.id ?? null);
      })
      .catch(() => {
        if (!cancelled) setOutletStateId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [outletId]);

  // Fetch vendor details when system vendor changes
  useEffect(() => {
    if (isWalkInVendor || !vendorId) {
      setVendorDetails(null);
      return;
    }
    let cancelled = false;
    getVendorById(Number(vendorId))
      .then((res) => {
        if (cancelled) return;
        const v = res?.data?.data ?? res?.data;
        if (v) {
          setVendorDetails(v);
        }
      })
      .catch(() => {
        if (!cancelled) setVendorDetails(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isWalkInVendor, vendorId]);

  // Load existing manual purchase in Edit mode
  useEffect(() => {
    if (!isEditMode || !id) return;
    let cancelled = false;
    const loadRecord = async () => {
      setInitialLoading(true);
      try {
        const [recRes, filesRes] = await Promise.allSettled([
          getManualPurchaseById(id),
          getManualPurchaseFiles(id),
        ]);

        if (cancelled) return;

        if (recRes.status !== 'fulfilled') {
          throw recRes.reason || new Error('Failed to load manual purchase');
        }

        const record = recRes.value?.data?.data ?? recRes.value?.data ?? recRes.value;
        if (!record) {
          notify.warning('Manual purchase not found.');
          navigate('/purchase-order-request/purchase');
          return;
        }

        const statusUpper = normalizeManualPurchaseStatus(record.status);
        setCurrentStatus(statusUpper);
        if (
          statusUpper === MANUAL_PURCHASE_STATUS.APPROVED ||
          statusUpper === MANUAL_PURCHASE_STATUS.REJECTED ||
          statusUpper === MANUAL_PURCHASE_STATUS.CANCELLED
        ) {
          notify.info('Completed manual purchases are read-only.');
          navigate(`/purchase/manual-purchase/view/${id}`);
          return;
        }

        setPurchaseCode(
          record.manualPurchaseCode || record.purchaseCode || record.code || `MP-${record.id}`
        );
        const resolvedOutlet = record.outletId ?? record.organizationId ?? '';
        setOutletId(resolvedOutlet ? String(resolvedOutlet) : '');
        setSubOutletId(record.subOutletId ? String(record.subOutletId) : '');
        setSubLocationId(record.subLocationId ? String(record.subLocationId) : '');

        setPurchaseDate(parseDateToInput(record.purchaseDate) || todayISODate());
        setPurchaseType(record.purchaseType || 'CREDIT_PURCHASE');
        setVendorBillNumber(record.vendorBillNumber || '');
        setVendorBillDate(parseDateToInput(record.vendorBillDate) || '');
        setDueDate(parseDateToInput(record.dueDate) || '');
        setRemarks(record.remarks || '');

        if (record.isJobWork && record.jobWorkOrderId) {
          setIsJobWork(true);
          setJobWorkOrderId(String(record.jobWorkOrderId));
          setLookupItemType('JOB_WORK_SERVICE');
          getJobWorkOrderById(record.jobWorkOrderId)
            .then((jwoRes) => {
              const jwo = jwoRes?.data?.data ?? jwoRes?.data;
              if (jwo) setSelectedJwo(jwo);
            })
            .catch(() => {});
        }

        const walkIn = Boolean(record.isWalkInVendor);
        setIsWalkInVendor(walkIn);
        if (walkIn) {
          setWalkInVendorName(record.walkInVendorName || '');
          setWalkInVendorPhone(record.walkInVendorPhone || '');
          setWalkInVendorGstin(record.walkInVendorGstin || '');
          setVendorId('');
        } else {
          setVendorId(record.vendorId ? String(record.vendorId) : '');
        }

        setIsGstApplicable(
          record.isGstApplicable !== undefined && record.isGstApplicable !== null
            ? Boolean(record.isGstApplicable)
            : true
        );

        const rawItems = Array.isArray(record.items)
          ? record.items
          : Array.isArray(record.details)
            ? record.details
            : [];

        const anyInterState = rawItems.some((it) => Number(it.igstRate) > 0);
        setManualInterState(anyInterState);

        setRows(
          rawItems.map((it) => {
            const igst = Number(it.igstRate ?? it.igst ?? 0) || 0;
            const cgst = Number(it.cgstRate ?? it.cgst ?? 0) || 0;
            const sgst = Number(it.sgstRate ?? it.sgst ?? 0) || 0;
            const gstRate = igst > 0 ? igst : cgst + sgst;
            return {
              rowKey: nextRowKey(),
              id: it.id,
              itemId: Number(it.itemId || it.rawMaterialId || 0),
              itemType: it.itemType || 'RAW_MATERIAL',
              itemName:
                it.itemName ||
                it.rawMaterialName ||
                it.assetName ||
                it.menuItemName ||
                `Item #${it.itemId}`,
              itemCode: it.itemCode || '',
              brandId: readBrandId(it),
              brandName: readBrandName(it),
              unitId: it.unitId != null ? Number(it.unitId) : '',
              unitName: it.unitName || it.uomName || '',
              allowedUnits:
                it.unitId && (it.unitName || it.uomName)
                  ? [{ id: Number(it.unitId), nameEnglish: it.unitName || it.uomName }]
                  : [],
              quantity: it.quantity ?? 1,
              unitPrice: it.unitPrice ?? '',
              discountPercentage: it.discountPercentage ?? 0,
              hsnCode: it.hsnCode || '',
              gstRate,
              cessRate: Number(it.cessRate ?? it.cess ?? 0) || 0,
              isCessApplicable: Number(it.cessRate ?? it.cess ?? 0) > 0,
              batchNumber: it.batchNumber || '',
              serialNumber: it.serialNumber || '',
              expiryDate: parseDateToInput(it.expiryDate) || '',
              remarks: it.remarks || '',
            };
          })
        );

        if (Array.isArray(record.otherCosts) && record.otherCosts.length > 0) {
          setOtherCosts(
            record.otherCosts.map((c, idx) => ({
              id: c.id || Date.now() + idx,
              label: c.label || '',
              cost: c.cost !== undefined && c.cost !== null ? String(c.cost) : '',
              moduleName: c.moduleName || 'PO',
            }))
          );
        }

        if (record.discountPercentage != null) {
          setOverallDiscountPct(String(record.discountPercentage));
        }
        if (record.roundOff != null) {
          setManualRoundOff(String(record.roundOff));
        }

        setPaymentStatus(record.paymentStatus || 'UNPAID');
        setPaidAmount(
          record.paidAmount !== undefined && record.paidAmount !== null
            ? String(record.paidAmount)
            : '0'
        );
        setPaymentMode(record.paymentMode || 'BANK_TRANSFER');
        setPaymentReference(record.paymentReference || '');

        if (filesRes.status === 'fulfilled') {
          setSavedFiles(extractFilesList(filesRes.value));
        } else if (Array.isArray(record.files)) {
          setSavedFiles(extractFilesList({ data: record.files }));
        }
      } catch (err) {
        console.error('Failed to load manual purchase:', err);
        notify.error(err, 'Failed to load manual purchase details.');
        navigate('/purchase-order-request/purchase');
      } finally {
        if (!cancelled) setInitialLoading(false);
      }
    };
    loadRecord();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, id, navigate]);

  const subOutlets = useMemo(() => {
    if (!outletId) return [];
    return getSubOutlets(Number(outletId)) || [];
  }, [outletId, getSubOutlets]);

  const subLocations = useMemo(() => {
    if (!subOutletId) return [];
    return getSubLocations(Number(subOutletId)) || [];
  }, [subOutletId, getSubLocations]);

  const mappedVendors = useMemo(() => {
    if (!outletId || !vendorOutletMappings.length) return vendors;
    const mappedIds = new Set(
      vendorOutletMappings
        .filter((m) => String(m.outletId) === String(outletId))
        .map((m) => Number(m.vendorId))
    );
    const filtered = vendors.filter((v) => mappedIds.has(Number(v.id)));
    return filtered.length > 0 ? filtered : vendors;
  }, [vendors, vendorOutletMappings, outletId]);

  const selectedVendorObj = useMemo(
    () => vendors.find((v) => String(v.id) === String(vendorId)) || null,
    [vendors, vendorId]
  );

  // Auto-sync supply type when system vendor or outlet state changes
  useEffect(() => {
    if (isWalkInVendor) return;
    const vStateId =
      vendorDetails?.stateId ??
      vendorDetails?.state?.id ??
      selectedVendorObj?.stateId ??
      null;
    if (vStateId != null && outletStateId != null) {
      setManualInterState(
        checkIsInterState({ stateId: vStateId }, { stateId: outletStateId })
      );
    }
  }, [isWalkInVendor, vendorDetails, selectedVendorObj, outletStateId]);

  const isInterState = isGstApplicable && manualInterState;

  const handleSelectVendor = (newVendorId) => {
    setVendorId(newVendorId);
    const vObj = vendors.find((v) => String(v.id) === String(newVendorId));
    if (vObj) {
      setIsGstApplicable(Boolean(vObj.isGstApplicable));
      if (vObj.stateId != null && outletStateId != null) {
        setManualInterState(Number(vObj.stateId) !== Number(outletStateId));
      }
    }
  };

  const getMasterUnitsForType = useCallback(
    (itemType) => {
      if (itemType === 'ASSET') {
        return assetUnits.length > 0 ? assetUnits : rmUnits;
      }
      return rmUnits;
    },
    [assetUnits, rmUnits]
  );

  // Fetch lookup items when itemType / search / picker open changes
  const fetchLookupItems = useCallback(
    async (itemTypeArg, searchArg) => {
      const seq = ++lookupSeqRef.current;
      setLookupLoading(true);
      try {
        const res = await lookupManualPurchaseItems({
          itemType: itemTypeArg,
          ...(searchArg?.trim() ? { search: searchArg.trim() } : {}),
          ...(outletId ? { organizationId: Number(outletId), outletId: Number(outletId) } : {}),
          ...(subOutletId ? { subOutletId: Number(subOutletId) } : {}),
        });
        if (seq !== lookupSeqRef.current) return;
        const normalized = normalizeLookupItems(res, itemTypeArg).filter(
          (it) => !it.itemType || it.itemType === itemTypeArg
        );
        setLookupResults(normalized);
      } catch (err) {
        if (seq !== lookupSeqRef.current) return;
        // Fallback to standard catalog endpoints only if /lookup-items is unavailable
        try {
          if (itemTypeArg === 'RAW_MATERIAL' || itemTypeArg === 'PACKAGING' || itemTypeArg === 'KITCHEN_CONSUMABLE' || itemTypeArg === 'SEMI_FINISHED') {
            const rmRes = await getAllRawMaterialItems(
              0,
              0,
              true,
              searchArg || '',
              1,
              50,
              outletId || '',
              subOutletId || ''
            );
            if (seq !== lookupSeqRef.current) return;
            setLookupResults(normalizeLookupItems(rmRes, itemTypeArg));
          } else if (itemTypeArg === 'ASSET') {
            const aRes = await getAllActiveWithSearchPaginated({
              page: 0,
              size: 50,
              search: (searchArg || '').trim() || undefined,
            });
            if (seq !== lookupSeqRef.current) return;
            setLookupResults(normalizeLookupItems(aRes, 'ASSET'));
          } else if (itemTypeArg === 'MENU_ITEM' || itemTypeArg === 'FINISHED_FOOD') {
            const mRes = await getAllKitchenMenuItem({
              page: 1,
              size: 50,
              ...(searchArg ? { search: searchArg } : {}),
            });
            if (seq !== lookupSeqRef.current) return;
            setLookupResults(normalizeLookupItems(mRes, itemTypeArg));
          } else {
            setLookupResults([]);
          }
        } catch (fallbackErr) {
          console.error('Lookup items failed:', err, fallbackErr);
          if (seq === lookupSeqRef.current) setLookupResults([]);
        }
      } finally {
        if (seq === lookupSeqRef.current) setLookupLoading(false);
      }
    },
    [outletId, subOutletId]
  );

  useEffect(() => {
    if (!lookupOpen) return;
    const delay = lookupSearch.trim() === '' ? 0 : 250;
    const timer = setTimeout(() => {
      fetchLookupItems(lookupItemType, lookupSearch);
    }, delay);
    return () => clearTimeout(timer);
  }, [lookupOpen, lookupItemType, lookupSearch, fetchLookupItems]);

  // Reset search/results and open lookup for newly selected Item Type
  const handleLookupItemTypeChange = (nextType) => {
    setLookupItemType(nextType);
    setLookupSearch('');
    setLookupResults([]);
    setLookupOpen(true);
  };

  const handlePickLookupItem = (item) => {
    const effectiveItemType = item.itemType || lookupItemType;
    const masterUnits = getMasterUnitsForType(effectiveItemType);

    let resolvedUnitId = item.unitId || item.allowedUnits?.[0]?.id || '';
    if (!resolvedUnitId && item.unitName) {
      const targetName = item.unitName.trim().toLowerCase();
      const matched = masterUnits.find(
        (u) =>
          u.nameEnglish?.trim().toLowerCase() === targetName ||
          u.symbolEnglish?.trim().toLowerCase() === targetName
      );
      if (matched) resolvedUnitId = matched.id;
    }

    const masterUnitObj = resolvedUnitId
      ? masterUnits.find((u) => Number(u.id) === Number(resolvedUnitId))
      : null;

    const defaultUnitName =
      masterUnitObj?.nameEnglish ||
      item.unitName ||
      item.unitSymbol ||
      item.allowedUnits?.[0]?.nameEnglish ||
      item.allowedUnits?.[0]?.name ||
      '';

    const newRow = {
      rowKey: nextRowKey(),
      itemId: Number(item.itemId),
      itemType: effectiveItemType,
      itemName: item.itemName,
      itemCode: item.itemCode || '',
      brandId: BRAND_CAPABLE_TYPES.has(effectiveItemType)
        ? item.brandId != null
          ? Number(item.brandId)
          : undefined
        : null,
      brandName: item.brandName || '',
      unitId: resolvedUnitId ? Number(resolvedUnitId) : '',
      unitName: defaultUnitName,
      unitSymbol: item.unitSymbol || masterUnitObj?.symbolEnglish || '',
      allowedUnits: item.allowedUnits || [],
      quantity: 1,
      unitPrice: item.unitPrice !== '' && item.unitPrice != null ? item.unitPrice : '',
      discountPercentage: overallDiscountPct !== '' ? Number(overallDiscountPct) || 0 : 0,
      hsnCode: item.hsnCode || '',
      gstRate: item.gstRate != null && item.gstRate !== '' ? Number(item.gstRate) : 0,
      cessRate: item.cessRate != null && item.cessRate !== '' ? Number(item.cessRate) : 0,
      isCessApplicable: Boolean(item.isCessApplicable || Number(item.cessRate) > 0),
      supportsExpiry: item.supportsExpiry !== undefined ? Boolean(item.supportsExpiry) : true,
      supportsSerialNumber:
        item.supportsSerialNumber !== undefined ? Boolean(item.supportsSerialNumber) : true,
      batchNumber: '',
      serialNumber: '',
      expiryDate: '',
      remarks: '',
    };

    setRows((prev) => [...prev, newRow]);
    setLookupSearch('');
    setLookupOpen(false);
  };

  const handleCopyRow = (row) => {
    const copied = {
      ...row,
      id: undefined,
      rowKey: nextRowKey(),
      batchNumber: '',
      serialNumber: '',
    };
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.rowKey === row.rowKey);
      if (idx === -1) return [...prev, copied];
      const next = [...prev];
      next.splice(idx + 1, 0, copied);
      return next;
    });
  };

  const handleRemoveRow = (rowKey) => {
    setRows((prev) => prev.filter((r) => r.rowKey !== rowKey));
  };

  const updateRowField = (rowKey, field, value) => {
    setRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, [field]: value } : r))
    );
  };

  const handleOverallDiscountChange = (val) => {
    setOverallDiscountPct(val);
    const num = Math.max(0, Math.min(100, Number(val) || 0));
    setRows((prev) => prev.map((r) => ({ ...r, discountPercentage: num })));
  };

  const totals = useMemo(
    () =>
      calculateManualPurchaseTotals(rows, otherCosts, {
        isGstApplicable,
        isInterState,
        manualRoundOff,
      }),
    [rows, otherCosts, isGstApplicable, isInterState, manualRoundOff]
  );

  // Keep paidAmount synced when paymentStatus is PAID or UNPAID
  useEffect(() => {
    if (paymentStatus === 'UNPAID') {
      setPaidAmount('0');
    } else if (paymentStatus === 'PAID') {
      setPaidAmount(String(totals.netAmount || 0));
    }
  }, [paymentStatus, totals.netAmount]);

  const handlePurchaseTypeChange = (nextType) => {
    setPurchaseType(nextType);
    if (!isEditMode) {
      if (nextType === 'CASH_PURCHASE' || nextType === 'PETTY_CASH') {
        setPaymentStatus('PAID');
        setPaymentMode('CASH');
      } else if (nextType === 'CREDIT_PURCHASE') {
        setPaymentStatus('UNPAID');
        if (paymentMode === 'CASH') setPaymentMode('BANK_TRANSFER');
      }
    }
  };

  // Other costs handlers
  const handleAddOtherCost = () => {
    setOtherCosts((prev) => [...prev, { id: Date.now() + Math.random(), label: '', cost: '' }]);
  };

  const handleRemoveOtherCost = (costId) => {
    setOtherCosts((prev) => {
      if (prev.length <= 1) return [{ id: Date.now(), label: '', cost: '' }];
      return prev.filter((c) => c.id !== costId);
    });
  };

  const handleOtherCostChange = (costId, field, value) => {
    setOtherCosts((prev) =>
      prev.map((c) => (c.id === costId ? { ...c, [field]: value } : c))
    );
  };

  // File handlers
  const handlePendingFilesChange = (e) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;
    setPendingFiles((prev) => {
      const existing = new Set(prev.map((f) => `${f.name}_${f.size}_${f.lastModified}`));
      const unique = selected.filter((f) => !existing.has(`${f.name}_${f.size}_${f.lastModified}`));
      if (unique.length < selected.length) {
        notify.info('Duplicate file(s) skipped.');
      }
      return [...prev, ...unique];
    });
    e.target.value = '';
  };

  const handlePreviewLocalFile = (file) => {
    if (!(file instanceof File)) return;
    const url = URL.createObjectURL(file);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const handleDeleteSavedFile = async () => {
    if (!id || !fileToDelete) return;
    setDeletingFile(true);
    try {
      await deleteManualPurchaseFile(id, fileToDelete.id);
      setSavedFiles((prev) => prev.filter((f) => String(f.id) !== String(fileToDelete.id)));
      setFileToDelete(null);
    } catch (err) {
      console.error('Failed to delete file:', err);
      notify.error(err, 'Failed to delete document.');
    } finally {
      setDeletingFile(false);
    }
  };

  const resolvedCompanyId = useMemo(() => {
    const outletObj = units.find((u) => String(u.id) === String(outletId));
    return Number(
      outletObj?.subCompanyId ||
        outletObj?.parentId ||
        userCompanyId ||
        getOrgIdFromToken() ||
        outletId ||
        0
    );
  }, [units, outletId, userCompanyId]);

  useEffect(() => {
    if (!isJobWork) return;
    let cancelled = false;
    getEligibleJwosForPurchase({ organizationId: outletId || undefined })
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.data ?? res?.data ?? [];
        setEligibleJwos(Array.isArray(list) ? list : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isJobWork, outletId]);

  useEffect(() => {
    if (!initialJwoId) return;
    setIsJobWork(true);
    setJobWorkOrderId(String(initialJwoId));
    setLookupItemType('JOB_WORK_SERVICE');
    getJobWorkOrderById(initialJwoId)
      .then((res) => {
        const jwo = res?.data?.data ?? res?.data;
        if (jwo) {
          setSelectedJwo(jwo);
          if (jwo.organizationId) setOutletId(String(jwo.organizationId));
          if (jwo.subOutletId) setSubOutletId(String(jwo.subOutletId));
          if (jwo.vendorId) {
            setIsWalkInVendor(false);
            setVendorId(String(jwo.vendorId));
          }
        }
      })
      .catch(() => {});
  }, [initialJwoId]);

  const validateAndBuildPayload = (targetStatus = MANUAL_PURCHASE_STATUS.PENDING) => {
    if (isJobWork && !jobWorkOrderId) {
      notify.warning('Please select a Job Work Order.');
      return null;
    }
    if (!outletId) {
      notify.warning('Please select a Unit.');
      return null;
    }
    if (!purchaseDate) {
      notify.warning('Please select Purchase Date.');
      return null;
    }
    if (isWalkInVendor) {
      if (!walkInVendorName.trim()) {
        notify.warning('Please enter Walk-In Vendor Name.');
        return null;
      }
    } else if (!vendorId) {
      notify.warning('Please select a Vendor.');
      return null;
    } else if (
      !vendorsLoading &&
      vendors.length > 0 &&
      !vendors.some((v) => String(v.id) === String(vendorId))
    ) {
      notify.warning('Selected vendor is deactivated or unapproved. Please select an active vendor.');
      return null;
    }
    if (rows.length === 0) {
      notify.warning('Please add at least one item.');
      return null;
    }

    for (const row of rows) {
      const qty = Number(row.quantity);
      if (!qty || qty <= 0 || isNaN(qty)) {
        notify.warning(`Quantity must be greater than 0 for "${row.itemName}".`);
        return null;
      }
      const price = row.unitPrice;
      if (price === '' || price === null || price === undefined || isNaN(Number(price)) || Number(price) < 0) {
        notify.warning(`Please enter a valid unit price for "${row.itemName}".`);
        return null;
      }
      if (!row.unitId) {
        notify.warning(`Please select a unit for "${row.itemName}".`);
        return null;
      }
      const disc = Number(row.discountPercentage || 0);
      if (disc < 0 || disc > 100 || isNaN(disc)) {
        notify.warning(`Discount % must be between 0 and 100 for "${row.itemName}".`);
        return null;
      }
    }

    const paid = Number(paidAmount) || 0;
    if (paid < 0) {
      notify.warning('Paid amount cannot be negative.');
      return null;
    }
    if (paymentStatus === 'PARTIAL' && (paid <= 0 || paid >= totals.netAmount)) {
      notify.warning('For PARTIAL payment status, paid amount must be greater than 0 and less than Net Amount.');
      return null;
    }

    const userId = Number(getUserIdFromToken()) || 0;
    const outletNum = Number(outletId);

    const itemsPayload = rows.map((row) => {
      const calc = totals.rowMetricsMap[row.rowKey] || {};
      return {
        batchNumber: (row.batchNumber || '').trim(),
        brandId: BRAND_CAPABLE_TYPES.has(row.itemType)
          ? toBrandIdPayload(row.brandId) ?? 0
          : 0,
        cessRate: isGstApplicable ? Number(calc.cessRate || 0) : 0,
        cgstRate: isGstApplicable ? Number(calc.cgstRate || 0) : 0,
        discountAmount: Number((calc.discountAmount || 0).toFixed(2)),
        discountPercentage: Number(row.discountPercentage || 0),
        expiryDate: row.expiryDate || null,
        hsnCode: isGstApplicable ? (row.hsnCode || '').trim() : '',
        igstRate: isGstApplicable ? Number(calc.igstRate || 0) : 0,
        itemId: Number(row.itemId || 0),
        itemName: row.itemName || '',
        itemType: row.itemType,
        quantity: Number(row.quantity),
        remarks: formatRemarks(row.remarks || ''),
        serialNumber: (row.serialNumber || '').trim(),
        sgstRate: isGstApplicable ? Number(calc.sgstRate || 0) : 0,
        unitId: Number(row.unitId),
        unitPrice: Number(row.unitPrice),
      };
    });

    const otherCostsPayload = otherCosts
      .filter((c) => (c.label && c.label.trim()) || (c.cost !== '' && Number(c.cost) > 0))
      .map((c) => ({
        id: c.id && typeof c.id === 'number' && c.id < 1000000000 ? Number(c.id) : 0,
        label: (c.label || '').trim(),
        cost: Number(c.cost) || 0,
        moduleName: c.moduleName || 'PO',
      }));

    const resolvedStatus = normalizeManualPurchaseStatus(targetStatus);
    return {
      autoApprove: resolvedStatus === MANUAL_PURCHASE_STATUS.APPROVED,
      companyId: resolvedCompanyId,
      discountAmount: Number(totals.totalDiscount.toFixed(2)),
      discountPercentage: Number(
        overallDiscountPct !== ''
          ? overallDiscountPct
          : totals.effectiveDiscountPercentage
      ) || 0,
      dueDate: dueDate || null,
      isGstApplicable: Boolean(isGstApplicable),
      isJobWork: Boolean(isJobWork),
      jobWorkOrderId: isJobWork && jobWorkOrderId ? Number(jobWorkOrderId) : null,
      assetReturned: true,
      isWalkInVendor: Boolean(isWalkInVendor),
      items: itemsPayload,
      organizationId: outletNum,
      otherCosts: otherCostsPayload,
      outletId: outletNum,
      paidAmount: Number(paid.toFixed(2)),
      paymentMode: paymentMode || 'BANK_TRANSFER',
      paymentReference: (paymentReference || '').trim(),
      paymentStatus: paymentStatus || 'UNPAID',
      purchaseDate,
      purchaseType,
      remarks: formatRemarks(remarks || ''),
      roundOff: Number(totals.roundOff || 0),
      status: resolvedStatus,
      subLocationId: subLocationId ? Number(subLocationId) : null,
      subOutletId: subOutletId ? Number(subOutletId) : null,
      userId,
      vendorBillDate: vendorBillDate || null,
      vendorBillNumber: (vendorBillNumber || '').trim(),
      vendorId: isWalkInVendor ? null : Number(vendorId),
      walkInVendorGstin: isWalkInVendor ? (walkInVendorGstin || '').trim().toUpperCase() : '',
      walkInVendorName: isWalkInVendor ? (walkInVendorName || '').trim() : '',
      walkInVendorPhone: isWalkInVendor ? (walkInVendorPhone || '').trim() : '',
    };
  };

  const handleSubmit = async (targetStatus = MANUAL_PURCHASE_STATUS.PENDING) => {
    const resolvedStatus = normalizeManualPurchaseStatus(targetStatus);
    const payload = validateAndBuildPayload(resolvedStatus);
    if (!payload) return;

    setSubmitting(true);
    setSubmittingAction(
      resolvedStatus === MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL ? 'SEND_FOR_APPROVAL' : 'DRAFT'
    );
    try {
      const res = isEditMode
        ? await updateManualPurchase(id, payload)
        : await createManualPurchase(payload);

      const resData = res?.data?.data ?? res?.data ?? {};
      const recordId = isEditMode
        ? Number(id)
        : Number(resData?.id || resData?.manualPurchaseId);

      if (recordId && pendingFiles.length > 0) {
        try {
          await uploadManualPurchaseFiles(recordId, pendingFiles);
        } catch (fileErr) {
          console.error('Manual purchase saved, but file upload failed:', fileErr);
          notify.warning(
            getApiErrorMessage(
              fileErr,
              'Purchase saved, but uploading attached document(s) failed. You can re-upload from the detail view.'
            )
          );
        }
      }

      navigate(
        resolvedStatus === MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL
          ? '/purchase-order-request/purchase'
          : recordId
            ? `/purchase/manual-purchase/view/${recordId}`
            : '/purchase-order-request/purchase'
      );
    } catch (err) {
      console.error('Failed to save manual purchase:', err);
    } finally {
      setSubmitting(false);
      setSubmittingAction(null);
    }
  };

  if (!canView || (!isEditMode && !canAdd) || (isEditMode && !canEdit)) {
    return <AccessDenied pageTitle={isEditMode ? 'Edit Manual Purchase' : 'Create Manual Purchase'} />;
  }

  if (initialLoading) {
    return (
      <Container width="fluid">
        <div className="flex items-center justify-center gap-2 py-24 text-gray-500 text-sm">
          <Loader2 size={18} className="animate-spin text-[#084E92]" />
          Loading manual purchase details...
        </div>
      </Container>
    );
  }

  const balanceDue = Math.max(0, Number((totals.netAmount - (Number(paidAmount) || 0)).toFixed(2)));

  return (
    <Container width="fluid" className="w-full max-w-full overflow-x-hidden px-2 sm:px-4 lg:px-6">
      <div className="mx-auto pt-2 pb-8 space-y-4">
        <PageHeader
          title={
            isEditMode
              ? `Edit Manual Purchase${purchaseCode ? ` (${purchaseCode})` : ''}`
              : 'Create Manual Purchase'
          }
          description=''
          actions={
            <button
              type="button"
              onClick={() => navigate('/purchase-order-request/purchase')}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Purchase Orders
            </button>
          }
        />

        {/* Job Work Order Integration Toggle & Picker */}
        <SectionCard>
          <SectionHeader
            icon={Wrench}
            title="Purchase Mode & Job Work Order Link"
            right={
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#084E92] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isJobWork}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsJobWork(checked);
                    if (checked) {
                      setIsWalkInVendor(false);
                      setLookupItemType('JOB_WORK_SERVICE');
                    } else {
                      setJobWorkOrderId('');
                      setSelectedJwo(null);
                      setLookupItemType('RAW_MATERIAL');
                    }
                  }}
                  className="w-4 h-4 rounded accent-[#084E92] cursor-pointer"
                />
                Job Work Purchase (Asset Repair Bill)
              </label>
            }
          />
          {isJobWork && (
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1 block">
                    Select Job Work Order (JWO) <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    name="jobWorkOrderId"
                    value={jobWorkOrderId}
                    onChange={async (e) => {
                      const val = e.target.value;
                      setJobWorkOrderId(val);
                      if (!val) {
                        setSelectedJwo(null);
                        return;
                      }
                      try {
                        const res = await getJobWorkOrderById(val);
                        const jwo = res?.data?.data ?? res?.data;
                        if (jwo) {
                          setSelectedJwo(jwo);
                          if (jwo.organizationId) setOutletId(String(jwo.organizationId));
                          if (jwo.subOutletId) setSubOutletId(String(jwo.subOutletId));
                          if (jwo.vendorId) {
                            setIsWalkInVendor(false);
                            setVendorId(String(jwo.vendorId));
                          }
                        }
                      } catch {
                        // handled silently
                      }
                    }}
                    options={(selectedJwo && !eligibleJwos.some((j) => String(j.id) === String(selectedJwo.id))
                      ? [selectedJwo, ...eligibleJwos]
                      : eligibleJwos
                    ).map((j) => ({
                      value: String(j.id),
                      label: `${j.jwoNumber} — ${j.assetCode} (${j.assetName}) • ${j.vendorName}`,
                    }))}
                    placeholder="Select issued Job Work Order..."
                  />
                </div>
                {selectedJwo && (
                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs space-y-1">
                    <div className="font-bold text-[#084E92]">
                      Asset: {selectedJwo.assetCode} — {selectedJwo.assetName}
                    </div>
                    <div className="text-gray-700">
                      Supplier: <span className="font-semibold">{selectedJwo.vendorName}</span> • Site:{' '}
                      <span className="font-semibold">{selectedJwo.subOutletName || selectedJwo.organizationName}</span>
                    </div>
                    <div className="text-gray-600 truncate" title={selectedJwo.faultDescription}>
                      Fault: {selectedJwo.faultDescription}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </SectionCard>

        {/* Section 1: Location & Purchase Information */}
        <SectionCard>
          <SectionHeader icon={Building2} title="Purchase & Location Information" />
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <CompanyFormSelect
              value={formCompanyId}
              onChange={(cid) => {
                setFormCompanyId(cid);
                setOutletId('');
                setSubOutletId('');
                setSubLocationId('');
              }}
              disabled={isOutletUser || scopeLoading}
              labelClassName="text-xs font-medium text-[#475569] mb-1 block"
            />
            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Unit <span className="text-red-500">*</span>
              </label>
              <SearchableSelect
                name="outletId"
                value={outletId}
                onChange={(e) => {
                  setOutletId(e.target.value);
                  setSubOutletId('');
                  setSubLocationId('');
                }}
                options={filteredUnits.map((u) => ({
                  value: String(u.id),
                  label: u.code ? `${u.name} (${u.code})` : u.name,
                }))}
                placeholder={scopeLoading ? 'Loading units...' : 'Select unit...'}
                disabled={isOutletUser || scopeLoading}
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Sub-Unit <span className="text-gray-400 font-normal">(Optional)</span>
              </label>
              <SearchableSelect
                name="subOutletId"
                value={subOutletId}
                onChange={(e) => {
                  setSubOutletId(e.target.value);
                  setSubLocationId('');
                }}
                options={subOutlets.map((s) => ({
                  value: String(s.id),
                  label: s.name || s.subOutletName || `Sub-Unit #${s.id}`,
                }))}
                placeholder={!outletId ? 'Select unit first' : 'Select sub-unit...'}
                disabled={!outletId}
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Sub-Location <span className="text-gray-400 font-normal">(Optional)</span>
              </label>
              <SearchableSelect
                name="subLocationId"
                value={subLocationId}
                onChange={(e) => setSubLocationId(e.target.value)}
                options={subLocations.map((l) => ({
                  value: String(l.id),
                  label: `${l.name || l.subLocationName || `Location #${l.id}`}${
                    l.locationType ? ` (${l.locationType})` : ''
                  }`,
                }))}
                placeholder={!subOutletId ? 'Select sub-unit first' : 'Select sub-location...'}
                disabled={!subOutletId}
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Purchase Type <span className="text-red-500">*</span>
              </label>
              <Select value={purchaseType} onValueChange={handlePurchaseTypeChange}>
                <SelectTrigger className="h-10 w-full rounded-lg border border-gray-200 bg-white text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PURCHASE_TYPES.map((pt) => (
                    <SelectItem key={pt.value} value={pt.value}>
                      {pt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Purchase Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-800 bg-white outline-none focus:border-[#084E92]"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Vendor Bill Number
              </label>
              <input
                type="text"
                value={vendorBillNumber}
                onChange={(e) => setVendorBillNumber(e.target.value)}
                placeholder="e.g. INV-2026-001"
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-800 bg-white outline-none focus:border-[#084E92]"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Vendor Bill Date
              </label>
              <input
                type="date"
                value={vendorBillDate}
                onChange={(e) => setVendorBillDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-800 bg-white outline-none focus:border-[#084E92]"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                min={purchaseDate || undefined}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-800 bg-white outline-none focus:border-[#084E92]"
              />
            </div>
          </div>
        </SectionCard>

        {/* Section 2: Vendor Details (System vs Walk-In) */}
        <SectionCard>
          <SectionHeader
            icon={isWalkInVendor ? Store : UserCheck}
            title="Vendor & Tax Configuration"
            right={
              <div className="flex items-center gap-5 flex-wrap">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E293B] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isWalkInVendor}
                    onChange={(e) => setIsWalkInVendor(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#084E92] cursor-pointer"
                  />
                  Walk-In Vendor
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E293B] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isGstApplicable}
                    onChange={(e) => setIsGstApplicable(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#084E92] cursor-pointer"
                  />
                  GST Applicable
                </label>
              </div>
            }
          />

          <div className="p-5 space-y-4">
            {!isWalkInVendor ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className={isGstApplicable ? 'md:col-span-8' : 'md:col-span-12'}>
                  <label className="text-xs font-medium text-[#475569] mb-1 block">
                    Select Registered Vendor <span className="text-red-500">*</span>
                  </label>
                  <SearchableSelect
                    name="vendorId"
                    value={vendorId}
                    onChange={(e) => handleSelectVendor(e.target.value)}
                    options={mappedVendors.map((v) => ({
                      value: String(v.id),
                      label: v.gstNumber ? `${v.name} — ${v.gstNumber}` : v.name,
                    }))}
                    placeholder={vendorsLoading ? 'Loading vendors...' : 'Search & select vendor...'}
                    disabled={vendorsLoading}
                  />
                </div>

                {isGstApplicable && (
                  <div className="md:col-span-4">
                    <label className="text-xs font-medium text-[#475569] mb-1 block">
                      Tax Supply Type
                    </label>
                    <Select
                      value={isInterState ? 'INTER_STATE' : 'INTRA_STATE'}
                      onValueChange={(val) => setManualInterState(val === 'INTER_STATE')}
                    >
                      <SelectTrigger className="h-10 w-full rounded-lg border border-gray-200 bg-white text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INTRA_STATE">Intra-State (CGST + SGST)</SelectItem>
                        <SelectItem value="INTER_STATE">Inter-State (IGST)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {selectedVendorObj && (
                  <div className="md:col-span-12 rounded-xl border border-gray-100 bg-gray-50/70 px-4 py-2.5 flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-600">
                    <span>
                      <strong className="text-gray-800">Vendor:</strong> {selectedVendorObj.name}
                    </span>
                    <span>
                      <strong className="text-gray-800">Phone:</strong>{' '}
                      {vendorDetails?.mobileNumber || selectedVendorObj.phone || '—'}
                    </span>
                    <span>
                      <strong className="text-gray-800">GSTIN:</strong>{' '}
                      {vendorDetails?.gstNumber || selectedVendorObj.gstNumber || 'N/A'}
                    </span>
                    <span>
                      <strong className="text-gray-800">State:</strong>{' '}
                      {vendorDetails?.stateName || '—'}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1 block">
                    Walk-In Vendor Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={walkInVendorName}
                    onChange={(e) => setWalkInVendorName(e.target.value)}
                    placeholder="Enter vendor or shop name"
                    className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-800 bg-white outline-none focus:border-[#084E92]"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1 block">
                    Walk-In Vendor Phone
                  </label>
                  <input
                    type="text"
                    value={walkInVendorPhone}
                    onChange={(e) => setWalkInVendorPhone(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-800 bg-white outline-none focus:border-[#084E92]"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#475569] mb-1 block">
                    Walk-In Vendor GSTIN <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={walkInVendorGstin}
                    onChange={(e) => setWalkInVendorGstin(e.target.value.toUpperCase())}
                    placeholder="e.g. 27AABCU9603R1ZM"
                    maxLength={15}
                    className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm font-mono text-gray-800 bg-white outline-none focus:border-[#084E92] uppercase"
                  />
                </div>

                {isGstApplicable && (
                  <div>
                    <label className="text-xs font-medium text-[#475569] mb-1 block">
                      Tax Supply Type
                    </label>
                    <Select
                      value={manualInterState ? 'INTER_STATE' : 'INTRA_STATE'}
                      onValueChange={(val) => setManualInterState(val === 'INTER_STATE')}
                    >
                      <SelectTrigger className="h-10 w-full rounded-lg border border-gray-200 bg-white text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INTRA_STATE">Intra-State (CGST + SGST)</SelectItem>
                        <SelectItem value="INTER_STATE">Inter-State (IGST)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}
          </div>
        </SectionCard>

        {/* Section 3: Line Items */}
        <SectionCard className="overflow-visible">
          <SectionHeader
            icon={Package}
            title={`Purchase Items (${rows.length})`}
            right=''
          />

          {/* Item Lookup Bar */}
          <div className="p-4 bg-[#F8FAFC] border-b border-[#E2E8F0]">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="text-xs font-medium text-[#475569] mb-1 block">
                  Item Type
                </label>
                <Select
                  value={lookupItemType}
                  onValueChange={handleLookupItemTypeChange}
                >
                  <SelectTrigger className="h-10 w-full rounded-lg border border-gray-200 bg-white text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MANUAL_PURCHASE_ITEM_TYPES.map((it) => (
                      <SelectItem key={it.value} value={it.value}>
                        {it.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="md:col-span-8 relative" ref={pickerRef}>
                {lookupItemType === 'JOB_WORK_SERVICE' ? (
                  <div className="flex gap-2 items-end">
                    <div className="flex-1">
                      <label className="text-xs font-medium text-[#475569] mb-1 block">
                        Repair Charge / Spare Part / Service Description
                      </label>
                      <input
                        type="text"
                        value={jobWorkLineDesc}
                        onChange={(e) => setJobWorkLineDesc(e.target.value)}
                        placeholder="e.g. Repair Charges, Compressor Spare Part, Additional Service..."
                        className="w-full h-10 px-3 rounded-lg border border-gray-200 bg-white text-sm text-gray-800 outline-none focus:border-[#084E92]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const desc = jobWorkLineDesc.trim();
                        if (!desc) return notify.warning('Enter a repair/service line description.');
                        const defaultUnit = assetUnits?.[0] || rmUnits?.[0];
                        setRows((prev) => [
                          ...prev,
                          {
                            rowKey: nextRowKey(),
                            itemType: 'JOB_WORK_SERVICE',
                            itemId: 0,
                            itemName: desc,
                            itemCode: 'JWS',
                            hsnCode: '9987',
                            unitId: defaultUnit ? String(defaultUnit.id) : '1',
                            quantity: '1',
                            unitPrice: '0',
                            discountPercentage: '0',
                            cgstRate: '9',
                            sgstRate: '9',
                            igstRate: '0',
                            cessRate: '0',
                            brandId: '',
                            batchNumber: '',
                            expiryDate: '',
                            serialNumber: '',
                            remarks: '',
                          },
                        ]);
                        setJobWorkLineDesc('');
                      }}
                      className="h-10 px-4 rounded-lg bg-[#084E92] text-white text-xs font-semibold hover:bg-[#063a6e] inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Plus size={14} /> Add Line
                    </button>
                  </div>
                ) : (
                <>
                <label className="text-xs font-medium text-[#475569] mb-1 block">
                  Lookup &amp; Add {getItemTypeLabel(lookupItemType)}
                </label>
                <div className="relative">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={lookupSearch}
                    onFocus={() => setLookupOpen(true)}
                    onChange={(e) => {
                      setLookupSearch(e.target.value);
                      if (!lookupOpen) setLookupOpen(true);
                    }}
                    placeholder={`Search ${getItemTypeLabel(lookupItemType).toLowerCase()} by name or code...`}
                    className="w-full h-10 pl-9 pr-9 rounded-lg border border-gray-200 bg-white text-sm text-gray-800 outline-none focus:border-[#084E92] focus:ring-2 focus:ring-[#084E92]/15"
                  />
                  {lookupLoading && (
                    <Loader2
                      size={15}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#084E92] animate-spin"
                    />
                  )}
                </div>

                {lookupOpen && (
                  <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-gray-200 rounded-xl shadow-xl max-h-72 overflow-y-auto">
                    {lookupLoading && lookupResults.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-6 text-xs text-gray-500">
                        <Loader2 size={14} className="animate-spin text-[#084E92]" />
                        Searching items...
                      </div>
                    ) : lookupResults.length === 0 ? (
                      <div className="py-6 px-4 text-center text-xs text-gray-400">
                        No {getItemTypeLabel(lookupItemType).toLowerCase()} items found.
                      </div>
                    ) : (
                      <div className="divide-y divide-gray-100">
                        {lookupResults.map((item) => {
                          const masterUnits = getMasterUnitsForType(
                            item.itemType || lookupItemType
                          );
                          const matchedMaster = item.unitId
                            ? masterUnits.find((u) => Number(u.id) === Number(item.unitId))
                            : null;
                          const resolvedUnitLabel =
                            item.unitName && item.unitSymbol && item.unitName !== item.unitSymbol
                              ? `${item.unitName} (${item.unitSymbol})`
                              : item.unitName ||
                                item.unitSymbol ||
                                matchedMaster?.nameEnglish ||
                                '';
                          return (
                            <button
                              key={`${item.itemType}_${item.itemId}`}
                              type="button"
                              onClick={() => handlePickLookupItem(item)}
                              className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/70 transition flex items-center justify-between gap-3 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-gray-900 truncate">
                                    {item.itemName}
                                  </span>
                                  {item.itemCode && (
                                    <span className="text-[10px] font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                      {item.itemCode}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 text-[11px] text-gray-500 mt-0.5">
                                  {resolvedUnitLabel && <span>Unit: {resolvedUnitLabel}</span>}
                                  {item.hsnCode && <span>HSN: {item.hsnCode}</span>}
                                  {item.gstRate > 0 && <span>GST: {item.gstRate}%</span>}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {item.unitPrice !== '' && item.unitPrice != null && (
                                  <span className="text-xs font-mono font-semibold text-[#084E92]">
                                    {formatCurrency(item.unitPrice)}
                                  </span>
                                )}
                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-blue-50 text-[#084E92] text-[11px] font-semibold">
                                  <Plus size={12} />
                                  Add
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                </>
                )}
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[1120px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] font-semibold uppercase text-[11px] whitespace-nowrap">
                  <th className="py-2.5 px-2 text-center w-9">#</th>
                  <th className="py-2.5 px-2 text-left min-w-[180px]">Item &amp; Type</th>
                  <th className="py-2.5 px-2 text-left w-40 min-w-[160px]">Brand</th>
                  <th className="py-2.5 px-2 text-right w-20 min-w-[76px]">Qty</th>
                  <th className="py-2.5 px-2 text-left w-20 min-w-[68px]">Unit</th>
                  <th className="py-2.5 px-2 text-right w-24 min-w-[84px]">Rate (₹)</th>
                  <th className="py-2.5 px-2 text-center w-16">Disc %</th>
                  <th className="py-2.5 px-2 text-left w-24 min-w-[84px]">Batch No.</th>
                  <th className="py-2.5 px-2 text-left w-32">Expiry Date</th>
                  {isGstApplicable && (
                    <>
                      <th className="py-2.5 px-2 text-left w-24 min-w-[84px]">HSN</th>
                      <th className="py-2.5 px-2 text-center w-16">GST %</th>
                      <th className="py-2.5 px-2 text-center w-16">CESS %</th>
                      <th className="py-2.5 px-2 text-right w-20">Tax (₹)</th>
                    </>
                  )}
                  <th className="py-2.5 px-2 text-right w-24">Total (₹)</th>
                  <th className="py-2.5 px-2 text-center w-16">Act</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isGstApplicable ? 15 : 11}
                      className="py-10 text-center text-gray-400 text-sm"
                    >
                      No items added yet. Use the Item Type &amp; Lookup bar above to add items.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => {
                    const calc = totals.rowMetricsMap[row.rowKey] || {
                      taxableAmount: 0,
                      totalTax: 0,
                      lineTotal: 0,
                    };
                    const masterUnitsForRow = getMasterUnitsForType(row.itemType);
                    const matchedMasterUnit = row.unitId
                      ? masterUnitsForRow.find((u) => Number(u.id) === Number(row.unitId))
                      : null;
                    const displayUnitLabel =
                      row.unitName ||
                      row.unitSymbol ||
                      matchedMasterUnit?.nameEnglish ||
                      matchedMasterUnit?.symbolEnglish ||
                      (row.unitId ? `Unit #${row.unitId}` : '—');

                    const isBrandCapable = BRAND_CAPABLE_TYPES.has(row.itemType);

                    return (
                      <tr key={row.rowKey} className="hover:bg-gray-50/70 align-top">
                        <td className="py-2 px-2 text-center text-gray-400 font-medium pt-3">
                          {String(idx + 1).padStart(2, '0')}
                        </td>

                        <td className="py-2 px-2">
                          <div className="flex flex-col gap-1">
                            <div className="inline-flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-gray-900 leading-snug">
                                {row.itemName}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenRemarksMap((prev) => ({
                                    ...prev,
                                    [row.rowKey]: !prev[row.rowKey],
                                  }))
                                }
                                title="Add/Edit item remarks"
                                className={`p-0.5 rounded hover:bg-blue-50 cursor-pointer shrink-0 ${
                                  row.remarks ? 'text-[#084E92]' : 'text-gray-400'
                                }`}
                              >
                                <Pencil size={11} />
                              </button>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-medium text-slate-500">
                                {getItemTypeLabel(row.itemType)}
                              </span>
                              {row.itemCode && (
                                <span className="text-[10px] font-mono text-gray-400">
                                  {row.itemCode}
                                </span>
                              )}
                            </div>
                            {openRemarksMap[row.rowKey] ? (
                              <input
                                type="text"
                                value={row.remarks || ''}
                                onChange={(e) =>
                                  updateRowField(row.rowKey, 'remarks', e.target.value)
                                }
                                onBlur={() =>
                                  updateRowField(
                                    row.rowKey,
                                    'remarks',
                                    formatRemarks(row.remarks || '')
                                  )
                                }
                                placeholder="Item remarks..."
                                className="w-full h-6 border border-[#CBD5E1] rounded px-1.5 text-[11px] bg-white outline-none focus:border-[#084E92]"
                              />
                            ) : row.remarks ? (
                              <p
                                onClick={() =>
                                  setOpenRemarksMap((prev) => ({
                                    ...prev,
                                    [row.rowKey]: true,
                                  }))
                                }
                                className="text-[10px] text-gray-500 italic truncate max-w-[170px] cursor-pointer"
                              >
                                {row.remarks}
                              </p>
                            ) : null}
                          </div>
                        </td>

                        <td className="py-2 px-2">
                          {isBrandCapable ? (
                            <div className="min-w-[152px]">
                              <BrandDropdown
                                rawMaterialId={row.itemId}
                                outletId={outletId ? Number(outletId) : undefined}
                                subOutletId={subOutletId ? Number(subOutletId) : undefined}
                                value={row.brandId}
                                savedBrandName={row.brandName}
                                onChange={(bId, bObj) => {
                                  setRows((prev) =>
                                    prev.map((r) =>
                                      r.rowKey === row.rowKey
                                        ? { ...r, brandId: bId, brandName: bObj?.name || '' }
                                        : r
                                    )
                                  );
                                }}
                                className="!h-8 !py-1 !pl-2.5 !pr-8 !text-xs"
                              />
                            </div>
                          ) : (
                            <span className="text-gray-400 inline-block pt-1.5">—</span>
                          )}
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min="0.001"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              updateRowField(row.rowKey, 'quantity', e.target.value)
                            }
                            onWheel={(e) => e.currentTarget.blur()}
                            className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1.5 text-right font-semibold outline-none focus:border-[#084E92]"
                          />
                        </td>

                        <td className="py-2 px-2 pt-3">
                          <span
                            className="inline-flex items-center px-2 py-1 rounded-md bg-gray-100 text-gray-700 font-semibold text-xs whitespace-nowrap"
                            title={displayUnitLabel}
                          >
                            {displayUnitLabel}
                          </span>
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.unitPrice}
                            onChange={(e) =>
                              updateRowField(row.rowKey, 'unitPrice', e.target.value)
                            }
                            onWheel={(e) => e.currentTarget.blur()}
                            placeholder="0.00"
                            className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1.5 text-right font-mono outline-none focus:border-[#084E92]"
                          />
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={row.discountPercentage}
                            onChange={(e) =>
                              updateRowField(row.rowKey, 'discountPercentage', e.target.value)
                            }
                            onWheel={(e) => e.currentTarget.blur()}
                            className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1 text-center outline-none focus:border-[#084E92]"
                          />
                        </td>

                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={row.batchNumber}
                            onChange={(e) =>
                              updateRowField(row.rowKey, 'batchNumber', e.target.value)
                            }
                            placeholder="Batch"
                            className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1.5 text-xs outline-none focus:border-[#084E92]"
                          />
                        </td>

                        <td className="py-2 px-2">
                          {row.supportsExpiry === false ? (
                            <span className="text-gray-400 inline-block pt-1.5 px-1">—</span>
                          ) : (
                            <input
                              type="date"
                              value={row.expiryDate || ''}
                              onChange={(e) =>
                                updateRowField(row.rowKey, 'expiryDate', e.target.value)
                              }
                              className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1.5 text-[11px] outline-none focus:border-[#084E92]"
                            />
                          )}
                        </td>

                        {isGstApplicable && (
                          <>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={row.hsnCode}
                                onChange={(e) =>
                                  updateRowField(row.rowKey, 'hsnCode', e.target.value)
                                }
                                placeholder="HSN"
                                className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1.5 text-xs outline-none focus:border-[#084E92]"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                value={row.gstRate}
                                onChange={(e) =>
                                  updateRowField(row.rowKey, 'gstRate', e.target.value)
                                }
                                onWheel={(e) => e.currentTarget.blur()}
                                className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1 text-center outline-none focus:border-[#084E92]"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                value={row.cessRate}
                                onChange={(e) =>
                                  updateRowField(row.rowKey, 'cessRate', e.target.value)
                                }
                                onWheel={(e) => e.currentTarget.blur()}
                                className="w-full h-8 border border-[#E2E8F0] rounded-lg px-1 text-center outline-none focus:border-[#084E92]"
                              />
                            </td>
                            <td className="py-2 px-2 text-right font-mono text-amber-700 pt-3 whitespace-nowrap">
                              {formatCurrency(calc.totalTax)}
                            </td>
                          </>
                        )}

                        <td className="py-2 px-2 text-right font-bold text-gray-900 font-mono pt-3 whitespace-nowrap">
                          {formatCurrency(
                            isGstApplicable ? calc.lineTotal : calc.taxableAmount
                          )}
                        </td>

                        <td className="py-2 px-2 pt-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopyRow(row)}
                              title="Duplicate row"
                              className="p-1 rounded text-gray-400 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer"
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.rowKey)}
                              title="Remove item"
                              className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Summary & Other Costs & Tax Breakdown */}
          <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-5">
            {/* Other Costs */}
            <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-2xs">
              <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-gray-100">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#084E92]">
                  Other Costs / Charges (Freight, Loading, Handling, etc.)
                </h3>
                <button
                  type="button"
                  onClick={handleAddOtherCost}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#084E92] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition cursor-pointer"
                >
                  <Plus size={13} />
                  Add Cost
                </button>
              </div>

              <div className="space-y-2">
                {otherCosts.map((costItem, index) => (
                  <div key={costItem.id || index} className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      value={costItem.label}
                      onChange={(e) =>
                        handleOtherCostChange(costItem.id, 'label', e.target.value)
                      }
                      placeholder="e.g. Delivery Charge, Packing..."
                      className="w-64 sm:w-80 max-w-full h-9 border border-[#E2E8F0] rounded-lg px-2.5 text-xs bg-white outline-none focus:border-[#084E92]"
                    />
                    <div className="w-36 relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 text-xs">
                        ₹
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={costItem.cost}
                        onChange={(e) =>
                          handleOtherCostChange(costItem.id, 'cost', e.target.value)
                        }
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0.00"
                        className="w-full h-9 border border-[#E2E8F0] rounded-lg pl-6 pr-2 text-right text-xs font-mono bg-white outline-none focus:border-[#084E92]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveOtherCost(costItem.id)}
                      disabled={otherCosts.length === 1 && !costItem.label && !costItem.cost}
                      className="w-8 h-8 rounded-lg border border-gray-200 text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Tax Breakdown */}
              {isGstApplicable ? (
                <div className="xl:col-span-7 bg-white rounded-xl border border-gray-200 p-4 shadow-2xs">
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#084E92]">
                      Tax Breakdown {isInterState ? '(Inter-State IGST)' : '(Intra-State CGST + SGST)'}
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-gray-200 text-gray-500 font-bold uppercase text-[11px]">
                          <th className="pb-2 px-2">GST Rate</th>
                          <th className="pb-2 px-2 text-right">Taxable Amt</th>
                          {!isInterState ? (
                            <>
                              <th className="pb-2 px-2 text-right">SGST</th>
                              <th className="pb-2 px-2 text-right">CGST</th>
                            </>
                          ) : (
                            <th className="pb-2 px-2 text-right">IGST</th>
                          )}
                          {totals.totalCESS > 0 && <th className="pb-2 px-2 text-right">CESS</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-mono">
                        {totals.taxBreakdowns.length > 0 ? (
                          totals.taxBreakdowns.map((rate, i) => (
                            <tr key={`${rate.gstPct}_${rate.cessPct}_${i}`}>
                              <td className="py-2 px-2 font-sans font-semibold text-[#084E92]">
                                {Number(rate.gstPct).toFixed(2)}%
                              </td>
                              <td className="py-2 px-2 text-right">
                                {formatCurrency(rate.taxable)}
                              </td>
                              {!isInterState ? (
                                <>
                                  <td className="py-2 px-2 text-right">
                                    {formatCurrency(rate.sgstAmt)}
                                  </td>
                                  <td className="py-2 px-2 text-right">
                                    {formatCurrency(rate.cgstAmt)}
                                  </td>
                                </>
                              ) : (
                                <td className="py-2 px-2 text-right">
                                  {formatCurrency(rate.igstAmt)}
                                </td>
                              )}
                              {totals.totalCESS > 0 && (
                                <td className="py-2 px-2 text-right">
                                  {formatCurrency(rate.cessAmt)}
                                </td>
                              )}
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td
                              colSpan={isInterState ? 4 : 5}
                              className="py-4 text-center text-gray-400 italic font-sans"
                            >
                              No taxable line items
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="xl:col-span-7 bg-white rounded-xl border border-gray-200 p-4 shadow-2xs text-xs text-gray-500">
                  Non-GST Purchase selected. Taxes are excluded from line items and totals.
                </div>
              )}

              {/* Totals Summary */}
              <div className="xl:col-span-5 bg-white rounded-xl border border-gray-200 p-4 shadow-2xs space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Sub Total:</span>
                  <span className="font-semibold text-gray-800 font-mono">
                    {formatCurrency(totals.subtotal)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Overall Discount (%):</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={overallDiscountPct}
                      onChange={(e) => handleOverallDiscountChange(e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      placeholder={String(totals.effectiveDiscountPercentage)}
                      className="w-16 h-7 px-2 rounded border border-gray-200 text-right outline-none focus:border-[#084E92]"
                    />
                    <span>%</span>
                  </div>
                </div>

                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Discount Amount:</span>
                  <span className="font-semibold text-red-600 font-mono">
                    -{formatCurrency(totals.totalDiscount)}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">
                    {isGstApplicable ? 'Taxable Amount:' : 'Amount After Discount:'}
                  </span>
                  <span className="font-semibold text-gray-800 font-mono">
                    {formatCurrency(totals.totalTaxable)}
                  </span>
                </div>

                {isGstApplicable && (
                  <div className="flex justify-between py-1 border-b border-gray-100">
                    <span className="text-gray-500">Total Tax:</span>
                    <span className="font-semibold text-gray-800 font-mono">
                      {formatCurrency(totals.totalTax)}
                    </span>
                  </div>
                )}

                {totals.totalOtherCosts > 0 && (
                  <div className="flex justify-between py-1 border-b border-gray-100">
                    <span className="text-gray-500">Other Costs:</span>
                    <span className="font-semibold text-gray-800 font-mono">
                      +{formatCurrency(totals.totalOtherCosts)}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Round Off:</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      value={manualRoundOff !== null ? manualRoundOff : totals.roundOff}
                      onChange={(e) => setManualRoundOff(e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      className="w-20 h-7 px-2 rounded border border-gray-200 text-right font-mono outline-none focus:border-[#084E92]"
                    />
                    {manualRoundOff !== null && (
                      <button
                        type="button"
                        onClick={() => setManualRoundOff(null)}
                        title="Reset auto round off"
                        className="text-[10px] text-[#084E92] underline cursor-pointer"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex justify-between items-center pt-2">
                  <span className="text-sm font-bold text-gray-800 uppercase">Net Amount:</span>
                  <span className="text-xl font-bold text-[#084E92] font-mono">
                    {formatCurrency(totals.netAmount)}
                  </span>
                </div>

                {totals.amountInWords && (
                  <div className="mt-2 pt-2 border-t border-dashed border-gray-200 bg-blue-50/50 rounded-lg p-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                      Amount in Words
                    </p>
                    <p className="text-xs font-semibold text-[#084E92] italic">
                      {totals.amountInWords}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </SectionCard>

        {/* Section 4: Payment Details */}
        {/* <SectionCard>
          <SectionHeader icon={CreditCard} title="Payment Details" />
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Payment Status <span className="text-red-500">*</span>
              </label>
              <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                <SelectTrigger className="h-10 w-full rounded-lg border border-gray-200 bg-white text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_STATUSES.map((ps) => (
                    <SelectItem key={ps.value} value={ps.value}>
                      {ps.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Payment Mode
              </label>
              <Select value={paymentMode} onValueChange={setPaymentMode}>
                <SelectTrigger className="h-10 w-full rounded-lg border border-gray-200 bg-white text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {paymentModes.map((pm) => (
                    <SelectItem key={pm.value} value={pm.value}>
                      {pm.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Paid Amount (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={paidAmount}
                disabled={paymentStatus === 'UNPAID'}
                onChange={(e) => setPaidAmount(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm font-mono text-gray-800 bg-white outline-none focus:border-[#084E92] disabled:bg-gray-50 disabled:text-gray-400"
              />
              {paymentStatus === 'PARTIAL' && (
                <p className="text-[11px] text-amber-700 mt-1 font-medium">
                  Balance Due: {formatCurrency(balanceDue)}
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-[#475569] mb-1 block">
                Payment Reference
              </label>
              <input
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="UTR / Cheque / Receipt No."
                className="w-full h-10 px-3 rounded-lg border border-gray-200 text-sm text-gray-800 bg-white outline-none focus:border-[#084E92]"
              />
            </div>
          </div>
        </SectionCard> */}

        {/* Section 5: Supporting Documents */}
        <SectionCard>
          <SectionHeader icon={Upload} title="Supporting Documents / Bills" />
          <div className="p-5 space-y-4">
            <label className="w-full border-2 border-dashed border-gray-300 rounded-xl px-4 py-5 flex flex-col items-center justify-center gap-1.5 bg-gray-50/60 hover:bg-blue-50/30 hover:border-[#084E92]/50 transition cursor-pointer">
              <div className="w-9 h-9 rounded-full bg-blue-50 text-[#084E92] flex items-center justify-center">
                <Upload className="w-4 h-4" />
              </div>
              <p className="text-xs sm:text-sm font-semibold text-[#084E92]">
                Click to upload bills, receipts, or supporting documents
              </p>
              <p className="text-[11px] text-gray-400">
                Multiple files supported — PDF, PNG, JPG, DOC, DOCX, XLS, XLSX
              </p>
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.csv,image/*"
                onChange={handlePendingFilesChange}
                className="hidden"
              />
            </label>

            {savedFiles.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                  Uploaded Documents ({savedFiles.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {savedFiles.map((fileItem) => (
                    <div
                      key={fileItem.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-gray-200 bg-white"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                          <FileText size={14} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-gray-800 truncate" title={fileItem.fileName}>
                            {fileItem.fileName}
                          </p>
                          <p className="text-[10px] text-gray-400">
                            {fileItem.fileSize ? formatBytes(fileItem.fileSize) : 'Uploaded file'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {fileItem.fileUrl && (
                          <>
                            <a
                              href={fileItem.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="View document"
                              className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-[#084E92] hover:border-[#084E92]"
                            >
                              <Eye size={13} />
                            </a>
                            <a
                              href={fileItem.fileUrl}
                              download={fileItem.fileName}
                              title="Download document"
                              className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:text-[#084E92] hover:border-[#084E92]"
                            >
                              <Download size={13} />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setFileToDelete(fileItem)}
                          title="Delete document"
                          className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center text-gray-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {pendingFiles.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                    Queued for Upload ({pendingFiles.length})
                  </p>
                  {pendingFiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPendingFiles([])}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {pendingFiles.map((file, idx) => (
                    <div
                      key={`${file.name}_${file.size}_${file.lastModified}_${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/30"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-blue-100 text-[#084E92] flex items-center justify-center shrink-0">
                          <FileText size={14} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-gray-800 truncate" title={file.name}>
                            {file.name}
                          </p>
                          <p className="text-[10px] text-gray-500">
                            {formatBytes(file.size)} • Pending upload
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePreviewLocalFile(file)}
                          title="Preview"
                          className="w-7 h-7 rounded-lg border border-gray-200 bg-white flex items-center justify-center text-gray-500 hover:text-[#084E92] cursor-pointer"
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          title="Remove"
                          className="w-7 h-7 rounded-lg border border-gray-200 bg-white flex items-center justify-center text-gray-500 hover:text-red-600 cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </SectionCard>

        {/* Section 6: Remarks */}
        <SectionCard>
          <SectionHeader icon={FileText} title="Remarks" />
          <div className="p-5">
            <textarea
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              onBlur={() => setRemarks((prev) => formatRemarks(prev))}
              placeholder="Add purchase notes, delivery remarks, or reference details..."
              className="w-full p-3.5 rounded-xl border border-[#E2E8F0] focus:border-[#084E92] text-sm outline-none resize-none transition"
            />
          </div>
        </SectionCard>

        {/* Action Footer */}
        <div className="flex items-center justify-between gap-3 pt-2 flex-wrap">
          <button
            type="button"
            disabled={submitting}
            onClick={() => navigate('/purchase-order-request/purchase')}
            className="px-5 py-2.5 border border-[#E2E8F0] rounded-lg text-sm font-medium text-[#475569] hover:bg-gray-50 bg-white cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          <div className="flex items-center gap-3 ml-auto flex-wrap">
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                handleSubmit(
                  currentStatus === MANUAL_PURCHASE_STATUS.IN_PROGRESS
                    ? MANUAL_PURCHASE_STATUS.IN_PROGRESS
                    : MANUAL_PURCHASE_STATUS.PENDING
                )
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#084E92] text-[#084E92] rounded-lg hover:bg-[#EFF6FF] cursor-pointer disabled:opacity-50 font-semibold text-sm transition bg-white"
            >
              {submitting && submittingAction === 'DRAFT' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Save size={15} />
              )}
              {submitting && submittingAction === 'DRAFT' ? 'Saving...' : 'Save as Draft'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#084E92] text-white rounded-lg hover:bg-[#063d73] cursor-pointer disabled:opacity-50 font-semibold text-sm transition shadow-sm"
            >
              {submitting && submittingAction === 'SEND_FOR_APPROVAL' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Send size={15} />
              )}
              {submitting && submittingAction === 'SEND_FOR_APPROVAL'
                ? 'Sending...'
                : 'Send for Approval'}
            </button>
          </div>
        </div>
      </div>

      <DeleteConfirmModal
        isOpen={Boolean(fileToDelete)}
        onClose={() => {
          if (!deletingFile) setFileToDelete(null);
        }}
        onConfirm={handleDeleteSavedFile}
        itemLabel={fileToDelete?.fileName}
        saving={deletingFile}
        title="Delete Document"
      />
    </Container>
  );
};

export default CreateManualPurchase;
