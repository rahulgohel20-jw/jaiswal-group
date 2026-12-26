// Shared conversions between the /api/vendor/* payload shape and the
// shapes the UI already works with (form state + table rows).
import { formatRemarks } from '@/utils/textUtils';
import { formatToDDMMYYYY } from '@/utils/dateUtils';

export const KYC_DOCUMENT_TYPES = [
  { value: 'AADHAAR', label: 'Aadhaar' },
  { value: 'PAN', label: 'PAN' },
  { value: 'GST', label: 'GST' },
  { value: 'TRADE_LICENSE', label: 'Trade License' },
  { value: 'PASSPORT', label: 'Passport' },
  { value: 'OTHER', label: 'Other' },
];

export const normalizeKycType = (val) => {
  if (!val) return 'OTHER';
  const upper = String(val).trim().toUpperCase().replace(/\s+/g, '_');
  const match = KYC_DOCUMENT_TYPES.find((t) => t.value === upper);
  return match ? match.value : 'OTHER';
};

export const getKycTypeLabel = (val) => {
  const normalized = normalizeKycType(val);
  return KYC_DOCUMENT_TYPES.find((t) => t.value === normalized)?.label || val || 'Other';
};

export const resolveKycFileUrl = (filePath) => {
  if (!filePath || typeof filePath !== 'string') return '';
  const trimmed = filePath.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|blob:|data:)/i.test(trimmed)) return trimmed;
  const apiBase = (import.meta.env.VITE_API_BASE_URL || '')
    .trim()
    .replace(/\/api\/?$/i, '')
    .replace(/\/+$/, '');
  const cleanPath = trimmed.replace(/^\/+/, '');
  return apiBase ? `${apiBase}/${cleanPath}` : `/${cleanPath}`;
};

export const extractKycDocFiles = (doc = {}, idx = 0) => {
  if (Array.isArray(doc.files)) {
    return doc.files.map((f, fIdx) => {
      const rawPath = f.filePath ?? f.path ?? f.url ?? '';
      return {
        id: f.id ?? null,
        uid: f.id != null ? `file-id-${f.id}` : `file-${doc.id ?? idx}-${fIdx}`,
        fileName:
          f.fileName ||
          f.name ||
          (rawPath ? rawPath.split('/').pop() : `Document ${idx + 1}`),
        filePath: rawPath,
        url: resolveKycFileUrl(rawPath),
        fileSize: f.fileSize ?? null,
        fileType: f.fileType ?? '',
      };
    });
  }

  const rawPath = doc.filePath ?? doc.path ?? doc.url ?? '';
  const explicitName =
    (Array.isArray(doc.fileNames) && doc.fileNames[0]) ||
    doc.fileName ||
    doc.name ||
    '';

  if (!rawPath && !explicitName) {
    return [];
  }

  const fileName = explicitName || rawPath.split('/').pop() || `Document ${idx + 1}`;
  return [
    {
      id: null,
      uid: `file-legacy-${doc.id ?? idx}`,
      fileName,
      filePath: rawPath,
      url: resolveKycFileUrl(rawPath),
      fileSize: doc.fileSize ?? null,
      fileType: doc.fileType ?? '',
    },
  ];
};

export const downloadKycFile = async (filePath, fileName) => {
  const url = resolveKycFileUrl(filePath);
  if (!url) return;
  const safeName = fileName || url.split('/').pop() || 'document';
  try {
    const res = await fetch(url);
    if (res.ok) {
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = safeName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 2000);
      return;
    }
  } catch {
    // Fall back to direct link if CORS blocks fetch
  }
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeName);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

const toInputDate = (val) => {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split('/');
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return '';
};

export const VENDOR_APPROVAL_STATUS = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
};

export const VENDOR_STATUS_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Status' },
  { value: VENDOR_APPROVAL_STATUS.PENDING, label: 'Pending' },
  { value: VENDOR_APPROVAL_STATUS.APPROVED, label: 'Approved' },
  { value: VENDOR_APPROVAL_STATUS.REJECTED, label: 'Rejected' },
];

export const VENDOR_APPROVAL_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Status' },
  { value: VENDOR_APPROVAL_STATUS.PENDING, label: 'Pending' },
  { value: VENDOR_APPROVAL_STATUS.REJECTED, label: 'Rejected' },
];

export const VENDOR_ACTIVE_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Status' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'DEACTIVATED', label: 'Deactivated' },
];

export const normalizeVendorStatus = (status) => {
  const upper = String(status || VENDOR_APPROVAL_STATUS.PENDING).trim().toUpperCase();
  if (upper === VENDOR_APPROVAL_STATUS.APPROVED) return VENDOR_APPROVAL_STATUS.APPROVED;
  if (upper === VENDOR_APPROVAL_STATUS.REJECTED) return VENDOR_APPROVAL_STATUS.REJECTED;
  return VENDOR_APPROVAL_STATUS.PENDING;
};

export const isVendorActiveAndApproved = (vendor = {}) => {
  if (!vendor || typeof vendor !== 'object') return false;
  const rawActive = vendor.isActive ?? vendor.active;
  if (
    rawActive === false ||
    String(rawActive).trim().toLowerCase() === 'false' ||
    rawActive === 0
  ) {
    return false;
  }
  const rawStatus = vendor.status ?? vendor.approvalStatus;
  if (rawStatus !== undefined && rawStatus !== null && String(rawStatus).trim() !== '') {
    return normalizeVendorStatus(rawStatus) === VENDOR_APPROVAL_STATUS.APPROVED;
  }
  return true;
};

export const filterActiveApprovedVendors = (list = []) =>
  Array.isArray(list) ? list.filter(isVendorActiveAndApproved) : [];

export const extractPaginatedVendors = (res, fallbackPageSize = 10) => {
  const body = res?.data?.data ?? res?.data ?? res ?? {};
  const list = Array.isArray(body)
    ? body
    : Array.isArray(body.content)
      ? body.content
      : Array.isArray(body.vendors)
        ? body.vendors
        : Array.isArray(body.items)
          ? body.items
          : extractList(res);

  const totalElements = Number(
    body.totalElements ??
      body.totalRecords ??
      body.totalCount ??
      body.total ??
      res?.data?.totalElements ??
      res?.data?.totalCount ??
      list.length
  );

  const totalPages = Number(
    body.totalPages ??
      res?.data?.totalPages ??
      Math.max(1, Math.ceil(totalElements / (fallbackPageSize || 10)))
  );

  return {
    list,
    totalElements: Number.isFinite(totalElements) ? totalElements : list.length,
    totalPages: Math.max(1, Number.isFinite(totalPages) ? totalPages : 1),
  };
};

// Unwraps varying API response shapes into a plain array or object.
export const extractList = (res) => {
  const body = res?.data?.data ?? res?.data ?? res;
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object') {
    const key = Object.keys(body).find((k) => Array.isArray(body[k]));
    if (key) return body[key];
  }
  return [];
};

export const extractItem = (res) => res?.data?.data ?? res?.data ?? res;

export const DEFAULT_ADDRESS = {
  id: null,
  addressLine1: '',
  addressLine2: '',
  countryId: '',
  stateId: '',
  cityId: '',
  pincode: '',
  latitude: '',
  longitude: '',
};

let bankRowSeq = 0;
const nextBankUid = () => `bank-${Date.now()}-${++bankRowSeq}`;

export const makeBank = (overrides = {}) => ({
  uid: nextBankUid(),
  id: null,
  accountHolderName: '',
  bankName: '',
  accountNumber: '',
  reAccountNumber: '',
  ifsc: '',
  isPrimary: false,
  ...overrides,
});

export const DEFAULT_FORM = {
  // Personal information
  id: null,
  vendorName: '', // -> fullName
  username: '', // login username — required by backend, no prior UI field
  vendorCode: 'VEND-2023-001', // display-only, not sent to backend
  contactPersonName: '', // -> contactpersonName
  tradeName: '', // Company Name — defaults to vendorName, editable -> companyName
  email: '', // -> emailid
  password: '',
  mobile: '', // -> mobileNumber
  altMobile: '', // -> alternateMobile
  organizationId: '',
  deptId: '',
  roleId: '',

  // Business details
  isGstApplicable: false,
  gstin: '', // -> gstNumber
  gstCompanyName: '', // -> gstRegisteredName
  registeredName: '', // kept in form only — no matching backend field
  panNumber: '', // -> panNumber (mandatory for non-GST vendors)
  msmeRegistered: false, // -> isMsmeRegistered
  msmeType: '', // -> msmeRegistrationType
  msmeNumber: '', // -> msmeRegistrationNumber
  currency: 'INR - Indian Rupee',
  accountsPayable: 'Trade Creditors', // -> accountsPayableLedger
  openingBalance: '',
  paymentTerms: '',
  tdsApplicability: 'No',
  deducteeTypeId: '',

  // Common address -> sent as top-level fields on the payload (not addresses[])
  commonAddress: { ...DEFAULT_ADDRESS },

  // Bank details -> bankDetails[]
  banks: [makeBank({ isPrimary: true })],

  // KYC Document attachments (optional)
  documents: [],

  // Remarks
  remarks: '',
  termsAndConditions: '',
};

const toAddressForm = (a = {}) => ({
  ...DEFAULT_ADDRESS,
  id: a.id ?? null,
  addressLine1: a.addressLine1 ?? '',
  addressLine2: a.addressLine2 ?? '',
  countryId: a.countryId ?? '',
  stateId: a.stateId ?? '',
  cityId: a.cityId ?? '',
  pincode: a.pincode ?? '',
  latitude: a.latitude ?? '',
  longitude: a.longitude ?? '',
});

// Vendor (from GET /vendor/:id) -> registration form state
export const mapVendorToForm = (vendor = {}) => {
  // The vendor's own "common" address lives on the vendor root, not in addresses[].
  const commonAddress = toAddressForm({
    addressLine1: vendor.addressLine1,
    addressLine2: vendor.addressLine2,
    countryId: vendor.countryId,
    stateId: vendor.stateId,
    cityId: vendor.cityId,
    pincode: vendor.pincode,
    latitude: vendor.latitude,
    longitude: vendor.longitude,
  });

  const rawBanks = vendor.bankDetails ?? [];
  const banks = rawBanks.map((b) => ({
    uid: b.id != null ? `bank-id-${b.id}` : nextBankUid(),
    id: b.id ?? null,
    accountHolderName: b.accountHolderName ?? '',
    bankName: b.bankName ?? '',
    accountNumber: b.accountNumber ?? '',
    reAccountNumber: b.accountNumber ?? '',
    ifsc: b.ifscCode ?? '',
    isPrimary: rawBanks.length === 1 ? true : !!b.isPrimary,
  }));

  const rawDocs =
    vendor.kycDetails ??
    vendor.kycDocuments ??
    vendor.kycs ??
    vendor.documents ??
    vendor.attachments ??
    vendor.images ??
    [];
  const documents = Array.isArray(rawDocs)
    ? rawDocs.map((doc, idx) => {
        const extractedFiles = extractKycDocFiles(doc, idx);
        const firstFile = extractedFiles[0] || {};
        const fileNames = extractedFiles.map((f) => f.fileName).filter(Boolean);
        return {
          uid: doc.id != null ? `doc-id-${doc.id}` : `doc-existing-${idx}`,
          id: doc.id ?? null,
          kycType: normalizeKycType(doc.kycType ?? doc.documentType ?? doc.moduleName ?? doc.type),
          kycNumber: doc.kycNumber ?? doc.documentNumber ?? '',
          expiryDate: toInputDate(doc.expiryDate ?? ''),
          fileName: firstFile.fileName || '',
          fileNames,
          fileSize: firstFile.fileSize ?? doc.fileSize ?? null,
          url: firstFile.url || '',
          files: extractedFiles,
          file: null,
        };
      })
    : [];

  const rawTds = vendor.isTdsApplicable ?? vendor.tdsApplicability;
  const isTdsYes =
    rawTds === true ||
    (typeof rawTds === 'string' &&
      rawTds.trim() !== '' &&
      rawTds.trim().toLowerCase() !== 'no' &&
      rawTds.trim().toLowerCase() !== 'no tds' &&
      rawTds.trim().toLowerCase() !== 'false');

  return {
    ...DEFAULT_FORM,
    id: vendor.id ?? null,
    vendorName: vendor.fullName ?? vendor.name ?? '',
    username: vendor.username ?? '',
    vendorCode: vendor.code ?? DEFAULT_FORM.vendorCode,
    contactPersonName: vendor.contactpersonName ?? '',
    tradeName: vendor.companyName ?? vendor.fullName ?? '',
    email: vendor.emailid ?? '',
    mobile: vendor.mobileNumber ?? '',
    altMobile: vendor.alternateMobile ?? '',
    organizationId: vendor.organizationId ?? '',
    deptId: vendor.deptId ?? vendor.departmentId ?? '',
    roleId: vendor.roleId ?? '',
    isGstApplicable:
      vendor.isGstApplicable !== undefined && vendor.isGstApplicable !== null
        ? !!vendor.isGstApplicable
        : !!vendor.gstNumber,
    gstin: vendor.gstNumber ?? '',
    gstCompanyName: vendor.gstRegisteredName ?? '',
    registeredName: '',
    panNumber: vendor.panNumber ?? vendor.pan ?? '',
    msmeRegistered: !!vendor.isMsmeRegistered,
    msmeType: vendor.msmeRegistrationType ?? '',
    msmeNumber: vendor.msmeRegistrationNumber ?? '',
    accountsPayable: vendor.accountsPayableLedger ?? DEFAULT_FORM.accountsPayable,
    openingBalance:
      vendor.openingBalance !== undefined && vendor.openingBalance !== null
        ? String(vendor.openingBalance)
        : '',
    paymentTerms: vendor.paymentTerms ?? DEFAULT_FORM.paymentTerms,
    tdsApplicability: isTdsYes ? 'Yes' : 'No',
    deducteeTypeId: vendor.deducteeTypeId ?? vendor.deducteeType?.id ?? '',
    remarks: vendor.remarks ?? '',
    termsAndConditions: vendor.termsAndConditions ?? '',
    commonAddress,
    banks: banks.length > 0 ? banks : [makeBank({ isPrimary: true })],
    documents,
  };
};

// Form state -> POST /vendor/save or PUT /vendor/update payload
export const buildVendorPayload = (form, { isEditMode, editingVendor, checks }) => {
  const vendorId = isEditMode ? editingVendor?.id : undefined;

  /*
  const rightsList = checks
    ? Object.entries(checks)
        .filter(([_, r]) => r.add || r.edit || r.view || r.delete)
        .map(([pageId, r]) => ({
          pageid: Number(pageId),
          moduleId: Number(r.moduleId),
          add: Boolean(r.add),
          edit: Boolean(r.edit),
          view: Boolean(r.view),
          delete: Boolean(r.delete),
        }))
    : (form.rightsList || []);
  */

  return {
    ...(isEditMode && vendorId ? { id: vendorId } : {}),
    ...(!isEditMode
      ? { status: VENDOR_APPROVAL_STATUS.PENDING }
      : editingVendor?.status || editingVendor?.approvalStatus
        ? { status: normalizeVendorStatus(editingVendor.status ?? editingVendor.approvalStatus) }
        : {}),
    ...(isEditMode && editingVendor?.isActive !== undefined && editingVendor?.isActive !== null
      ? {
          isActive:
            Boolean(editingVendor.isActive) &&
            String(editingVendor.isActive).toLowerCase() !== 'false',
        }
      : {}),

    fullName: form.vendorName,
    username: form.username?.trim() || form.email?.trim() || form.mobile?.trim() || '',
    contactpersonName: form.contactPersonName,
    companyName: form.tradeName,
    emailid: form.email,
    mobileNumber: form.mobile,
    alternateMobile: form.altMobile,
    organizationId: form.organizationId,
    deptId: form.deptId ? Number(form.deptId) : null,
    roleId: form.roleId ? Number(form.roleId) : null,
    // rightsList,

    isGstApplicable: !!form.isGstApplicable,
    gstNumber: form.isGstApplicable ? (form.gstin || '') : '',
    gstRegisteredName: form.isGstApplicable ? (form.gstCompanyName || '') : '',
    panNumber: form.panNumber ? form.panNumber.trim().toUpperCase() : '',
    isMsmeRegistered: form.msmeRegistered,
    msmeRegistrationType: form.msmeRegistered ? form.msmeType : '',
    msmeRegistrationNumber: form.msmeRegistered ? form.msmeNumber : '',
    gstVerified: false,

    currency: 'INR',
    accountsPayableLedger: form.accountsPayable,
    openingBalance: form.openingBalance === '' ? 0 : Number(form.openingBalance),
    paymentTerms: form.paymentTerms?.trim() ?? '',
    tdsApplicability: form.tdsApplicability,
    isTdsApplicable: form.tdsApplicability === 'Yes',
    deducteeTypeId:
      form.tdsApplicability === 'Yes' && form.deducteeTypeId
        ? Number(form.deducteeTypeId)
        : null,

    // Common address — flat on the payload root.
    addressLine1: form.commonAddress.addressLine1,
    addressLine2: form.commonAddress.addressLine2,
    countryId: form.commonAddress.countryId,
    stateId: form.commonAddress.stateId,
    cityId: form.commonAddress.cityId,
    pincode: form.commonAddress.pincode,
    latitude: form.commonAddress.latitude,
    longitude: form.commonAddress.longitude,

    addresses: [],

    bankDetails: form.banks.map((bank) => ({
      ...(isEditMode && bank.id ? { id: bank.id } : {}),
      ...(isEditMode && vendorId ? { vendorId } : {}),
      accountHolderName: bank.accountHolderName,
      bankName: bank.bankName,
      accountNumber: bank.accountNumber,
      ifscCode: bank.ifsc,
      isPrimary: form.banks.length === 1 ? true : Boolean(bank.isPrimary),
      // NOTE: backend schema has a "username" field per bank entry with no
      // obvious UI equivalent — defaulting to accountHolderName. Confirm
      // with backend what this is actually meant to hold.
      username: bank.accountHolderName,
    })),

    remarks: formatRemarks(form.remarks || ''),
    termsAndConditions: form.termsAndConditions,
    password: form.password,
  };
};

// Builds multipart FormData (`request` JSON Blob + `files` array) for
// POST /vendor/save and PUT /vendor/update.
export const buildVendorFormData = (form, { isEditMode, editingVendor, checks }) => {
  const filesToAppend = [];
  const kycList = (form.documents || []).map((doc) => {
    const fileIndexes = [];
    const fileNames = [];

    if (doc.file instanceof File) {
      const idx = filesToAppend.length;
      filesToAppend.push(doc.file);
      fileIndexes.push(idx);
      fileNames.push(doc.file.name);
    }
    if (Array.isArray(doc.files) && doc.files.length > 0) {
      doc.files.forEach((f) => {
        if (f?.fileName && !fileNames.includes(f.fileName)) {
          fileNames.push(f.fileName);
        }
      });
    } else if (!(doc.file instanceof File) && Array.isArray(doc.fileNames) && doc.fileNames.length > 0) {
      fileNames.push(...doc.fileNames);
    } else if (!(doc.file instanceof File) && doc.fileName) {
      fileNames.push(doc.fileName);
    }

    return {
      ...(isEditMode && doc.id ? { id: doc.id } : {}),
      kycType: doc.kycType || 'OTHER',
      kycNumber: (doc.kycNumber || '').trim(),
      expiryDate: doc.expiryDate ? formatToDDMMYYYY(doc.expiryDate) : '',
      fileIndexes,
      fileNames,
    };
  });

  const requestPayload = {
    ...buildVendorPayload(form, { isEditMode, editingVendor, checks }),
    kycDetails: kycList,
    kycDocuments: kycList,
  };

  const formData = new FormData();
  formData.append(
    'request',
    new Blob([JSON.stringify(requestPayload)], { type: 'application/json' })
  );

  filesToAppend.forEach((file) => {
    formData.append('files', file);
  });

  return formData;
};

// Vendor (from API) -> vendor listing table row
export const mapVendorToRow = (vendor = {}) => {
  const addresses = vendor.addresses ?? [];
  const billing =
    addresses.find((a) => (a.addresstype ?? '').toUpperCase() === 'BILLING') ??
    addresses[0] ??
    {};

  const resolvedCode = vendor.vendorCode ?? vendor.code ?? '';
  const resolvedStatus = normalizeVendorStatus(vendor.status ?? vendor.approvalStatus);

  return {
    id: vendor.id,
    name: vendor.fullName ?? vendor.name ?? '',
    code: resolvedCode,
    vendorCode: resolvedCode,
    emailid: vendor.emailid ?? '',
    createdAt: vendor.createdAt,
    mobile: vendor.mobileNumber ?? '',
    altMobile: vendor.alternateMobile ?? '',
    contactPersonName: vendor.contactpersonName ?? '',
    company: vendor.companyName ?? '',
    category: vendor.category ?? '',
    organizationId: vendor.organizationId ?? '',
    roleId: vendor.roleId ?? '',
    status: resolvedStatus,
    approvalStatus: resolvedStatus,
    approvedBy: vendor.approvedBy ?? null,
    isActive:
      vendor.isActive !== undefined && vendor.isActive !== null
        ? Boolean(vendor.isActive) && String(vendor.isActive).toLowerCase() !== 'false'
        : true,
    isGstApplicable: vendor.isGstApplicable ?? false,
    gstin: vendor.gstNumber ?? '',
    gstCompanyName: vendor.gstRegisteredName ?? '',
    panNumber: vendor.panNumber ?? vendor.pan ?? '',
    registeredName: '',
    kycStatus: vendor.kycStatus ?? 'pending',
    createdOn: vendor.createdAt
      ? new Date(vendor.createdAt).toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : '',
    // "Address" in the listing table reflects the vendor's common (root) address.
    addressLine1: vendor.addressLine1 ?? '',
    addressLine2: vendor.addressLine2 ?? '',
    countryId: vendor.countryId ?? '',
    stateId: vendor.stateId ?? '',
    cityId: vendor.cityId ?? '',
    pincode: vendor.pincode ?? '',
    latitude: vendor.latitude ?? '',
    longitude: vendor.longitude ?? '',
    billingAddressLine1: billing.addressLine1 ?? '',
  };
};
