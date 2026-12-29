import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileText,
  Loader2,
  Package,
  Send,
  SquarePen,
  Store,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { AccessDenied } from '@/components/common/AccessDenied';
import DeleteConfirmModal from '@/utils/DeleteConfirmModal';
import { usePagePermissions } from '@/utils/permissions';
import { getUserIdFromToken } from '@/utils/auth';
import { notify } from '@/utils/toast';
import { formatBytes } from '@/hooks/use-file-upload';
import { formatCurrency } from '@/pages/purchase-order-requests/utils/taxUtils';
import {
  deleteManualPurchase,
  deleteManualPurchaseFile,
  getManualPurchaseById,
  getManualPurchaseFiles,
  updateManualPurchase,
} from '@/services/apiServices';
import {
  calculateManualPurchaseTotals,
  extractFilesList,
  formatDisplayDate,
  formatEnumLabel,
  getItemTypeLabel,
  getManualPurchaseStatusLabel,
  getPaymentStatusLabel,
  getPurchaseTypeLabel,
  MANUAL_PURCHASE_STATUS,
  normalizeManualPurchaseStatus,
  PAYMENT_STATUS_COLORS,
  parseDateToInput,
  STATUS_COLORS,
} from './manualPurchaseUtils';

const SectionCard = ({ children, className = '' }) => (
  <div className={`bg-white rounded-2xl border border-gray-100 shadow-sm ${className}`}>
    {children}
  </div>
);

const SectionHeader = ({ icon: Icon, title, trailing }) => (
  <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-4 border-b border-gray-100">
    <div className="flex items-center gap-2 min-w-0">
      {Icon && (
        <span className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center text-[#084E92] shrink-0">
          <Icon className="w-3.5 h-3.5" />
        </span>
      )}
      <span className="text-xs font-bold text-gray-700 uppercase tracking-wide truncate">
        {title}
      </span>
    </div>
    {trailing}
  </div>
);

const InfoTile = ({ label, value, icon: Icon }) => (
  <div className="rounded-xl border border-gray-100 bg-gray-50/50 px-4 py-3">
    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide flex items-center gap-1.5 mb-1">
      {Icon && <Icon className="w-3 h-3" />}
      {label}
    </p>
    <p className="text-sm font-semibold text-gray-800 break-words">{value ?? '—'}</p>
  </div>
);

const ManualPurchaseView = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backPath = location.state?.from || '/purchase-order-request/purchase';

  const mpPerms = usePagePermissions([
    'Manual Purchase',
    'Manual Purchases',
    'Manual Purchase List',
  ]);
  const poReqPerms = usePagePermissions('Generate Purchase Order');
  const poAppPerms = usePagePermissions('Approve Purchase Order');
  const canEdit = mpPerms.canEdit || poReqPerms.canEdit || poAppPerms.canEdit || poAppPerms.canView;
  const canDelete = mpPerms.canDelete || poReqPerms.canDelete;
  const canView = mpPerms.canView || poReqPerms.canView || poAppPerms.canView;

  const [record, setRecord] = useState(null);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [statusUpdating, setStatusUpdating] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [fileToDelete, setFileToDelete] = useState(null);
  const [deletingFile, setDeletingFile] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [recRes, filesRes] = await Promise.allSettled([
        getManualPurchaseById(id),
        getManualPurchaseFiles(id),
      ]);

      if (recRes.status !== 'fulfilled') {
        throw recRes.reason || new Error('Failed to load manual purchase');
      }

      const data = recRes.value?.data?.data ?? recRes.value?.data ?? recRes.value;
      if (!data) throw new Error('Manual purchase not found.');

      setRecord(data);

      if (filesRes.status === 'fulfilled') {
        setFiles(extractFilesList(filesRes.value));
      } else if (Array.isArray(data.files)) {
        setFiles(extractFilesList({ data: data.files }));
      } else {
        setFiles([]);
      }
    } catch (err) {
      console.error('Failed to load manual purchase:', err);
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.msg ||
          err?.message ||
          'Failed to load manual purchase details.'
      );
      setRecord(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const normalizedItems = useMemo(() => {
    const rawItems = Array.isArray(record?.items)
      ? record.items
      : Array.isArray(record?.details)
        ? record.details
        : [];
    return rawItems.map((it, idx) => {
      const igst = Number(it.igstRate ?? it.igst ?? 0) || 0;
      const cgst = Number(it.cgstRate ?? it.cgst ?? 0) || 0;
      const sgst = Number(it.sgstRate ?? it.sgst ?? 0) || 0;
      return {
        ...it,
        rowKey: it.id || `${idx}_${it.itemId}`,
        itemName:
          it.itemName ||
          it.rawMaterialName ||
          it.assetName ||
          it.menuItemName ||
          `Item #${it.itemId}`,
        unitName: it.unitName || it.uomName || (it.unitId ? `Unit #${it.unitId}` : '—'),
        brandName: it.brandName || it.brand?.name || (it.brandId ? `Brand #${it.brandId}` : '—'),
        gstRate: igst > 0 ? igst : cgst + sgst,
        cessRate: Number(it.cessRate ?? it.cess ?? 0) || 0,
      };
    });
  }, [record]);

  const isGstApplicable = Boolean(record?.isGstApplicable);
  const isInterState = useMemo(
    () => normalizedItems.some((it) => Number(it.igstRate ?? it.igst ?? 0) > 0),
    [normalizedItems]
  );

  const totals = useMemo(() => {
    return calculateManualPurchaseTotals(normalizedItems, record?.otherCosts || [], {
      isGstApplicable,
      isInterState,
      manualRoundOff: record?.roundOff ?? null,
    });
  }, [normalizedItems, record?.otherCosts, record?.roundOff, isGstApplicable, isInterState]);

  const displayNetAmount =
    record?.netAmount ?? record?.totalAmount ?? totals.netAmount;
  const paidAmount = Number(record?.paidAmount) || 0;
  const balanceDue = Math.max(0, Number((Number(displayNetAmount || 0) - paidAmount).toFixed(2)));

  const handleStatusUpdate = async (targetStatus) => {
    if (!record) return;
    setStatusUpdating(targetStatus);
    try {
      const userId = Number(getUserIdFromToken()) || record.userId || 0;
      const resolvedStatus = normalizeManualPurchaseStatus(targetStatus);
      const payload = {
        autoApprove: resolvedStatus === MANUAL_PURCHASE_STATUS.APPROVED,
        companyId: Number(record.companyId || 0),
        discountAmount: Number(record.discountAmount ?? totals.totalDiscount) || 0,
        discountPercentage: Number(record.discountPercentage ?? totals.effectiveDiscountPercentage) || 0,
        dueDate: parseDateToInput(record.dueDate) || null,
        isGstApplicable: Boolean(record.isGstApplicable),
        isWalkInVendor: Boolean(record.isWalkInVendor),
        items: normalizedItems.map((it) => ({
          batchNumber: it.batchNumber || '',
          brandId: Number(it.brandId) || 0,
          cessRate: Number(it.cessRate) || 0,
          cgstRate: Number(it.cgstRate) || 0,
          discountAmount: Number(it.discountAmount) || 0,
          discountPercentage: Number(it.discountPercentage) || 0,
          expiryDate: parseDateToInput(it.expiryDate) || null,
          hsnCode: it.hsnCode || '',
          igstRate: Number(it.igstRate) || 0,
          itemId: Number(it.itemId),
          itemType: it.itemType || 'RAW_MATERIAL',
          quantity: Number(it.quantity) || 0,
          remarks: it.remarks || '',
          serialNumber: it.serialNumber || '',
          sgstRate: Number(it.sgstRate) || 0,
          unitId: Number(it.unitId) || 0,
          unitPrice: Number(it.unitPrice) || 0,
        })),
        organizationId: Number(record.organizationId ?? record.outletId ?? 0),
        otherCosts: Array.isArray(record.otherCosts)
          ? record.otherCosts.map((c) => ({
              id: Number(c.id) || 0,
              label: c.label || '',
              cost: Number(c.cost) || 0,
              moduleName: c.moduleName || 'PO',
            }))
          : [],
        outletId: Number(record.outletId ?? record.organizationId ?? 0),
        paidAmount: Number(record.paidAmount) || 0,
        paymentMode: record.paymentMode || 'BANK_TRANSFER',
        paymentReference: record.paymentReference || '',
        paymentStatus: record.paymentStatus || 'UNPAID',
        purchaseDate: parseDateToInput(record.purchaseDate) || '',
        purchaseType: record.purchaseType || 'CREDIT_PURCHASE',
        remarks: record.remarks || '',
        roundOff: Number(record.roundOff ?? totals.roundOff) || 0,
        status: resolvedStatus,
        subLocationId: record.subLocationId ? Number(record.subLocationId) : null,
        subOutletId: record.subOutletId ? Number(record.subOutletId) : null,
        userId,
        vendorBillDate: parseDateToInput(record.vendorBillDate) || null,
        vendorBillNumber: record.vendorBillNumber || '',
        vendorId: record.isWalkInVendor ? null : Number(record.vendorId || 0),
        walkInVendorGstin: record.walkInVendorGstin || '',
        walkInVendorName: record.walkInVendorName || '',
        walkInVendorPhone: record.walkInVendorPhone || '',
      };

      await updateManualPurchase(id, payload);
      await loadData();
    } catch (err) {
      console.error('Failed to update manual purchase status:', err);
      notify.error(err, 'Failed to update manual purchase status.');
    } finally {
      setStatusUpdating(null);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      const userId = getUserIdFromToken();
      await deleteManualPurchase(id, userId ? { userId } : {});
      setShowDeleteModal(false);
      navigate('/purchase-order-request/purchase');
    } catch (err) {
      console.error('Failed to delete manual purchase:', err);
      notify.error(err, 'Failed to delete manual purchase.');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteFileConfirm = async () => {
    if (!fileToDelete) return;
    setDeletingFile(true);
    try {
      await deleteManualPurchaseFile(id, fileToDelete.id);
      setFiles((prev) => prev.filter((f) => String(f.id) !== String(fileToDelete.id)));
      setFileToDelete(null);
    } catch (err) {
      console.error('Failed to delete file:', err);
      notify.error(err, 'Failed to delete document.');
    } finally {
      setDeletingFile(false);
    }
  };

  if (!canView) {
    return <AccessDenied pageTitle="Manual Purchase Details" />;
  }

  if (loading) {
    return (
      <Container width="fluid">
        <div className="flex items-center justify-center gap-2 py-24 text-gray-500 text-sm">
          <Loader2 size={18} className="animate-spin text-[#084E92]" />
          Loading manual purchase...
        </div>
      </Container>
    );
  }

  if (error || !record) {
    return (
      <Container width="fluid">
        <SectionCard className="mt-8 p-8 text-center">
          <p className="text-sm text-red-600 font-medium">{error || 'Manual purchase not found.'}</p>
          <button
            type="button"
            onClick={() => navigate(backPath)}
            className="mt-4 px-5 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            Back to Purchase Orders
          </button>
        </SectionCard>
      </Container>
    );
  }

  const statusUpper = normalizeManualPurchaseStatus(record.status);
  const isDraft = statusUpper === MANUAL_PURCHASE_STATUS.PENDING;
  const isEditableStatus =
    isDraft ||
    statusUpper === MANUAL_PURCHASE_STATUS.IN_PROGRESS ||
    statusUpper === MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL;
  const isApprovableStatus =
    statusUpper === MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL ||
    statusUpper === MANUAL_PURCHASE_STATUS.IN_PROGRESS;
  const canApprove = poAppPerms.canEdit || poAppPerms.canView || canEdit;
  const statusStyle = STATUS_COLORS[statusUpper] || {
    badge: 'bg-gray-100 text-gray-700 border-gray-200',
    dot: 'bg-gray-400',
  };
  const statusLabel = getManualPurchaseStatusLabel(statusUpper);
  const paymentStatusUpper = String(record.paymentStatus || 'UNPAID').toUpperCase();
  const paymentBadgeCls =
    PAYMENT_STATUS_COLORS[paymentStatusUpper] || 'bg-gray-100 text-gray-700 border-gray-200';
  const displayCode =
    record.manualPurchaseCode || record.purchaseCode || record.code || `MP-${record.id}`;

  return (
    <Container width="fluid" className="w-full max-w-full overflow-x-hidden px-2 sm:px-4 lg:px-6">
      <div className="mx-auto pt-3 pb-8 space-y-4">
        {/* Header card */}
        <div className="rounded-2xl bg-gradient-to-r from-[#084E92] to-[#0B65BD] px-6 py-5 flex items-center justify-between gap-4 flex-wrap shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate(backPath)}
              title="Back to Purchase Orders"
              className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center text-white hover:bg-white/25 transition cursor-pointer border-0 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight truncate">
                {displayCode}
              </h1>
              <p className="text-blue-100/80 text-xs mt-0.5">
                Manual purchase details, items, and documents
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-sm font-semibold ${statusStyle.badge}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`} />
              {statusLabel}
            </span>

            {isEditableStatus && canEdit && (
              <button
                type="button"
                onClick={() => navigate(`/purchase/manual-purchase/edit/${id}`)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/95 text-sm font-semibold text-[#084E92] hover:bg-white transition cursor-pointer border-0 shadow-sm"
              >
                <SquarePen className="w-4 h-4" />
                Edit
              </button>
            )}

            {isDraft && canEdit && (
              <button
                type="button"
                disabled={Boolean(statusUpdating)}
                onClick={() => handleStatusUpdate(MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/95 text-[#084E92] text-sm font-semibold hover:bg-white transition cursor-pointer border-0 shadow-sm disabled:opacity-60"
              >
                {statusUpdating === MANUAL_PURCHASE_STATUS.SENT_FOR_APPROVAL ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                Send for Approval
              </button>
            )}

            {isApprovableStatus && canApprove && (
              <>
                <button
                  type="button"
                  disabled={Boolean(statusUpdating)}
                  onClick={() => handleStatusUpdate(MANUAL_PURCHASE_STATUS.APPROVED)}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#14804A] text-white text-sm font-semibold hover:bg-[#106b3d] transition cursor-pointer border-0 shadow-sm disabled:opacity-60"
                >
                  {statusUpdating === MANUAL_PURCHASE_STATUS.APPROVED ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Approve
                </button>
                <button
                  type="button"
                  disabled={Boolean(statusUpdating)}
                  onClick={() => handleStatusUpdate(MANUAL_PURCHASE_STATUS.REJECTED)}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition cursor-pointer border-0 shadow-sm disabled:opacity-60"
                >
                  {statusUpdating === MANUAL_PURCHASE_STATUS.REJECTED ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <XCircle className="w-4 h-4" />
                  )}
                  Reject
                </button>
              </>
            )}

            {isDraft && canDelete && (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/95 text-sm font-semibold text-red-600 hover:bg-white transition cursor-pointer border-0 shadow-sm"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            )}
          </div>
        </div>

        {/* General & Location Information */}
        <SectionCard>
          <SectionHeader icon={Building2} title="Purchase & Location Information" />
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <InfoTile
              label="Purchase Date"
              value={formatDisplayDate(record.purchaseDate)}
              icon={Calendar}
            />
            <InfoTile
              label="Purchase Type"
              value={getPurchaseTypeLabel(record.purchaseType)}
            />
            <InfoTile
              label="Vendor Bill Number"
              value={record.vendorBillNumber || '—'}
            />
            <InfoTile
              label="Vendor Bill Date"
              value={formatDisplayDate(record.vendorBillDate)}
              icon={Calendar}
            />
            {record.isJobWork && (
              <InfoTile
                label="Job Work Order / Asset"
                value={
                  <span>
                    <a
                      href={`/assets/job-work-orders/view/${record.jobWorkOrderId}`}
                      className="text-[#084E92] hover:underline font-bold"
                    >
                      {record.jwoNumber || `JWO #${record.jobWorkOrderId}`}
                    </a>
                    {record.assetName ? ` • ${record.assetCode} (${record.assetName})` : ''}
                  </span>
                }
              />
            )}
            <InfoTile
              label="Unit"
              value={
                record.outletName ||
                record.organizationName ||
                (record.outletId ? `Unit #${record.outletId}` : '—')
              }
            />
            <InfoTile
              label="Sub-Unit"
              value={
                record.subOutletName ||
                (record.subOutletId ? `Sub-Unit #${record.subOutletId}` : '—')
              }
            />
            <InfoTile
              label="Sub-Location"
              value={
                record.subLocationName ||
                (record.subLocationId ? `Location #${record.subLocationId}` : '—')
              }
            />
            <InfoTile
              label="Due Date"
              value={formatDisplayDate(record.dueDate)}
              icon={Calendar}
            />
          </div>
        </SectionCard>

        {/* Vendor Information */}
        <SectionCard>
          <SectionHeader
            icon={record.isWalkInVendor ? Store : UserCheck}
            title="Vendor Information"
            trailing={
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                    record.isWalkInVendor
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-blue-50 text-[#084E92] border-blue-200'
                  }`}
                >
                  {record.isWalkInVendor ? 'Walk-In Vendor' : 'System Vendor'}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
                    isGstApplicable
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-gray-100 text-gray-600 border-gray-200'
                  }`}
                >
                  {isGstApplicable ? 'GST Applicable' : 'Non-GST'}
                </span>
              </div>
            }
          />
          <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {record.isWalkInVendor ? (
              <>
                <InfoTile label="Walk-In Vendor Name" value={record.walkInVendorName || '—'} />
                <InfoTile label="Walk-In Vendor Phone" value={record.walkInVendorPhone || '—'} />
                <InfoTile label="Walk-In Vendor GSTIN" value={record.walkInVendorGstin || '—'} />
              </>
            ) : (
              <>
                <InfoTile
                  label="Vendor Name"
                  value={
                    record.vendorName ||
                    record.vendorCompanyName ||
                    (record.vendorId ? `Vendor #${record.vendorId}` : '—')
                  }
                />
                <InfoTile label="Vendor Phone" value={record.vendorPhone || '—'} />
                <InfoTile label="Vendor GSTIN" value={record.vendorGstin || record.gstNumber || '—'} />
              </>
            )}
          </div>
        </SectionCard>

        {/* Line Items Table */}
        <SectionCard className="overflow-hidden">
          <SectionHeader icon={Package} title={`Purchased Items (${normalizedItems.length})`} />
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-gray-200 text-gray-500 font-semibold uppercase text-[11px] whitespace-nowrap">
                  <th className="py-2.5 px-3 text-center w-10">#</th>
                  <th className="py-2.5 px-3 text-left">Item &amp; Type</th>
                  <th className="py-2.5 px-3 text-left">Brand</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-center">Unit</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  <th className="py-2.5 px-3 text-right">Disc</th>
                  <th className="py-2.5 px-3 text-left">Batch / Expiry</th>
                  {isGstApplicable && (
                    <>
                      <th className="py-2.5 px-3 text-left">HSN</th>
                      <th className="py-2.5 px-3 text-right">GST %</th>
                      <th className="py-2.5 px-3 text-right">CESS %</th>
                      <th className="py-2.5 px-3 text-right">Tax</th>
                    </>
                  )}
                  <th className="py-2.5 px-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {normalizedItems.map((item, idx) => {
                  const calc = totals.rowMetricsMap[item.rowKey] || {
                    discountAmount: 0,
                    totalTax: 0,
                    lineTotal: 0,
                    taxableAmount: 0,
                  };
                  return (
                    <tr key={item.rowKey} className="hover:bg-gray-50/70">
                      <td className="py-2.5 px-3 text-center text-gray-400">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-gray-900">{item.itemName}</p>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="text-[10px] font-medium text-slate-500">
                            {getItemTypeLabel(item.itemType)}
                          </span>
                          {item.remarks && (
                            <span className="text-[10px] text-gray-500 italic">
                              {item.remarks}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-gray-700">{item.brandName}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-gray-900">
                        {item.quantity}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-medium">
                          {item.unitName}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {formatCurrency(item.unitPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {Number(item.discountPercentage || 0) > 0
                          ? `${item.discountPercentage}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-gray-600">
                        <div className="space-y-0.5">
                          {item.batchNumber && <div>Batch: {item.batchNumber}</div>}
                          {item.expiryDate && (
                            <div>Exp: {formatDisplayDate(item.expiryDate)}</div>
                          )}
                          {!item.batchNumber && !item.expiryDate && '—'}
                        </div>
                      </td>
                      {isGstApplicable && (
                        <>
                          <td className="py-2.5 px-3 font-mono text-gray-700">
                            {item.hsnCode || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {Number(item.gstRate || 0)}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {Number(item.cessRate || 0) > 0 ? `${item.cessRate}%` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                            {formatCurrency(calc.totalTax)}
                          </td>
                        </>
                      )}
                      <td className="py-2.5 px-3 text-right font-bold font-mono text-gray-900">
                        {formatCurrency(
                          item.totalAmount ??
                            (isGstApplicable ? calc.lineTotal : calc.taxableAmount)
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Financial Summary & Other Costs */}
          <div className="border-t border-gray-100 bg-[#F8FAFC] p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-7 space-y-4">
              {Array.isArray(record.otherCosts) && record.otherCosts.length > 0 && (
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#084E92] mb-2.5">
                    Other Costs / Charges
                  </h3>
                  <div className="divide-y divide-gray-100 text-xs">
                    {record.otherCosts.map((c, idx) => (
                      <div key={c.id || idx} className="py-1.5 flex justify-between">
                        <span className="text-gray-700 font-medium">{c.label || 'Charge'}</span>
                        <span className="font-mono font-semibold text-gray-900">
                          {formatCurrency(c.cost)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isGstApplicable && totals.taxBreakdowns.length > 0 && (
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#084E92] mb-2.5">
                    Tax Breakdown {isInterState ? '(Inter-State IGST)' : '(Intra-State CGST + SGST)'}
                  </h3>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-200 text-gray-500 uppercase text-[11px]">
                        <th className="pb-2 text-left">GST Rate</th>
                        <th className="pb-2 text-right">Taxable</th>
                        {!isInterState ? (
                          <>
                            <th className="pb-2 text-right">SGST</th>
                            <th className="pb-2 text-right">CGST</th>
                          </>
                        ) : (
                          <th className="pb-2 text-right">IGST</th>
                        )}
                        {totals.totalCESS > 0 && <th className="pb-2 text-right">CESS</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 font-mono">
                      {totals.taxBreakdowns.map((r, i) => (
                        <tr key={i}>
                          <td className="py-1.5 font-sans font-semibold text-[#084E92]">
                            {Number(r.gstPct).toFixed(2)}%
                          </td>
                          <td className="py-1.5 text-right">{formatCurrency(r.taxable)}</td>
                          {!isInterState ? (
                            <>
                              <td className="py-1.5 text-right">{formatCurrency(r.sgstAmt)}</td>
                              <td className="py-1.5 text-right">{formatCurrency(r.cgstAmt)}</td>
                            </>
                          ) : (
                            <td className="py-1.5 text-right">{formatCurrency(r.igstAmt)}</td>
                          )}
                          {totals.totalCESS > 0 && (
                            <td className="py-1.5 text-right">{formatCurrency(r.cessAmt)}</td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="xl:col-span-5 bg-white rounded-xl border border-gray-200 p-4 space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="text-gray-500">Sub Total:</span>
                <span className="font-semibold font-mono">{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="text-gray-500">
                  Discount ({record.discountPercentage ?? totals.effectiveDiscountPercentage}%):
                </span>
                <span className="font-semibold text-red-600 font-mono">
                  -{formatCurrency(record.discountAmount ?? totals.totalDiscount)}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="text-gray-500">Taxable Amount:</span>
                <span className="font-semibold font-mono">{formatCurrency(totals.totalTaxable)}</span>
              </div>
              {isGstApplicable && (
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Total Tax:</span>
                  <span className="font-semibold font-mono">{formatCurrency(totals.totalTax)}</span>
                </div>
              )}
              {totals.totalOtherCosts > 0 && (
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500">Other Costs:</span>
                  <span className="font-semibold font-mono">
                    +{formatCurrency(totals.totalOtherCosts)}
                  </span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="text-gray-500">Round Off:</span>
                <span className="font-semibold font-mono">
                  {Number(record.roundOff ?? totals.roundOff)}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2">
                <span className="text-sm font-bold text-gray-800 uppercase">Net Amount:</span>
                <span className="text-xl font-bold text-[#084E92] font-mono">
                  {formatCurrency(displayNetAmount)}
                </span>
              </div>
              {totals.amountInWords && (
                <div className="mt-2 pt-2 border-t border-dashed border-gray-200 bg-blue-50/50 rounded-lg p-2">
                  <p className="text-[10px] font-bold uppercase text-gray-500">Amount in Words</p>
                  <p className="text-xs font-semibold text-[#084E92] italic">
                    {totals.amountInWords}
                  </p>
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        {/* Payment Summary */}
        <SectionCard>
          <SectionHeader
            icon={CreditCard}
            title="Payment Information"
            trailing={
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-semibold ${paymentBadgeCls}`}
              >
                {getPaymentStatusLabel(paymentStatusUpper)}
              </span>
            }
          />
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <InfoTile label="Payment Mode" value={formatEnumLabel(record.paymentMode)} />
            <InfoTile label="Paid Amount" value={formatCurrency(paidAmount)} />
            <InfoTile label="Balance Due" value={formatCurrency(balanceDue)} />
            <InfoTile label="Payment Reference" value={record.paymentReference || '—'} />
          </div>
        </SectionCard>

        {/* Documents Section */}
        <SectionCard>
          <SectionHeader
            icon={FileText}
            title={`Supporting Documents (${files.length})`}
          />
          <div className="p-5">
            {files.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-4">
                No documents uploaded for this manual purchase.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {files.map((fileItem) => (
                  <div
                    key={fileItem.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50/40"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                        <FileText size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-gray-800 truncate" title={fileItem.fileName}>
                          {fileItem.fileName}
                        </p>
                        <p className="text-[10px] text-gray-400">
                          {fileItem.fileSize ? formatBytes(fileItem.fileSize) : 'Attachment'}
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
                            title="View"
                            className="w-7 h-7 rounded-lg border border-gray-200 bg-white flex items-center justify-center text-gray-500 hover:text-[#084E92]"
                          >
                            <Eye size={13} />
                          </a>
                          <a
                            href={fileItem.fileUrl}
                            download={fileItem.fileName}
                            title="Download"
                            className="w-7 h-7 rounded-lg border border-gray-200 bg-white flex items-center justify-center text-gray-500 hover:text-[#084E92]"
                          >
                            <Download size={13} />
                          </a>
                        </>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setFileToDelete(fileItem)}
                          title="Delete document"
                          className="w-7 h-7 rounded-lg border border-gray-200 bg-white flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SectionCard>

        {record.remarks && (
          <SectionCard>
            <SectionHeader icon={FileText} title="Remarks" />
            <div className="p-5 text-sm text-gray-700 whitespace-pre-wrap">{record.remarks}</div>
          </SectionCard>
        )}
      </div>

      <DeleteConfirmModal
        isOpen={showDeleteModal}
        onClose={() => {
          if (!deleting) setShowDeleteModal(false);
        }}
        onConfirm={handleConfirmDelete}
        itemLabel={displayCode}
        saving={deleting}
        title="Delete Manual Purchase"
      />

      <DeleteConfirmModal
        isOpen={Boolean(fileToDelete)}
        onClose={() => {
          if (!deletingFile) setFileToDelete(null);
        }}
        onConfirm={handleDeleteFileConfirm}
        itemLabel={fileToDelete?.fileName}
        saving={deletingFile}
        title="Delete Document"
      />
    </Container>
  );
};

export default ManualPurchaseView;
