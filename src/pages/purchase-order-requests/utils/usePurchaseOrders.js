// ============================================
// File: src/pages/purchase-order-requests/utils/usePurchaseOrders.js
// ============================================

import { useState, useCallback } from 'react';
import {
  getPurchaseOrdersByOutlet,
  getPurchaseOrderById,
  getPurchaseOrdersByStatuses,
  getPurchaseOrdersByCreatedBy,
  getPurchaseOrdersByVendors,
  filterPurchaseOrdersByDates,
  filterPurchaseOrdersByDatesAll,
  createPurchaseOrder,
  updatePurchaseOrder,
  updatePurchaseOrderStatus,
  deletePurchaseOrder,
  getPurchaseRequisitionsByOutlet,
  updatePurchaseRequisitionStatus,
  getAuditLogs,
} from '@/services/apiServices';
import { PO_STATUS, getPoStatusLabel } from './poStatus';
import { getUserIdFromToken, getUsernameFromToken } from '@/utils/auth';
import { readBrandId, readBrandName } from '@/components/common/BrandDropdown';

const PR_APPROVED_STATUS = 'APPROVED';
const PR_REJECTED_STATUS = 'REJECTED';


const normalizePo = (po) => {
  const prId =
    po.purchaseRequisitionId ??
    po.prId ??
    po.purchaseRequisition?.id ??
    po.prPoMapping?.[0]?.purchaseRequisitionId ??
    po.prPoMapping?.[0]?.prId ??
    po.details?.[0]?.purchaseRequisitionId ??
    po.details?.[0]?.prId ??
    null;

  const prCodes = Array.from(
    new Set(
      [
        po.prcode,
        po.prCode,
        po.prNumber,
        po.purchaseRequisitionCode,
        po.purchaseRequisition?.prcode,
        po.purchaseRequisition?.prCode,
        ...(Array.isArray(po.prPoMapping)
          ? po.prPoMapping.map(
              (m) => m?.prcode || m?.prCode || m?.prNumber || m?.purchaseRequisitionCode
            )
          : []),
        ...(Array.isArray(po.details)
          ? po.details.map(
              (d) => d?.prcode || d?.prCode || d?.prNumber || d?.purchaseRequisitionCode
            )
          : []),
      ].filter(Boolean)
    )
  );

  const detailsTotal = (po.details || []).reduce((sum, d) => {
    if (d?.totalPrice != null && Number(d.totalPrice) > 0) {
      return sum + Number(d.totalPrice);
    }
    const qty = Number(d?.orderedQuantity ?? d?.quantity ?? 0);
    const unitPrice = Number(d?.unitPrice ?? 0);
    const base = qty * unitPrice;
    const discPct = Number(d?.discountPercentage ?? 0);
    const discAmt =
      d?.discountAmount != null && Number(d.discountAmount) > 0
        ? Number(d.discountAmount)
        : (base * discPct) / 100;
    const taxable = Math.max(0, base - discAmt);
    const explicitTax =
      Number(d?.taxAmount ?? 0) ||
      Number(d?.igstAmount ?? 0) + Number(d?.cgstAmount ?? 0) + Number(d?.sgstAmount ?? 0);
    const cessAmt = Number(d?.cessAmount ?? 0);
    return sum + taxable + explicitTax + cessAmt;
  }, 0);

  const totalOther = po.totalOtherCosts != null ? Number(po.totalOtherCosts) : 0;
  const roundOffVal = po.roundOff != null ? Number(po.roundOff) : 0;
  const computedTotal = Number((detailsTotal + totalOther + roundOffVal).toFixed(2));
  const headerTotalRaw =
    po.totalAmount ?? po.grandTotal ?? po.netAmount ?? po.totalPrice ?? null;
  const resolvedTotalAmount =
    headerTotalRaw != null && Number(headerTotalRaw) > 0
      ? Number(headerTotalRaw)
      : computedTotal > 0
        ? computedTotal
        : Number(headerTotalRaw ?? 0);

  return {
    id: po.id,
    purchaseRequisitionId: prId ? Number(prId) : null,
    prId: prId ? Number(prId) : null,
    prCode: prCodes[0] || '',
    prCodes,
    poCode: po.poCode ?? 'TO BE GENERATED',
    totalAmount: resolvedTotalAmount,
    totalPrice: resolvedTotalAmount,
    outlet: po.outletName ?? '',
    outletId: po.outletId,
    subOutletId: po.subOutletId ?? po.subOutlet?.id ?? null,
    subOutletName: po.subOutletName ?? po.subOutlet?.name ?? po.locationName ?? '',
    date: po.poDate ?? '',
    expectedDeliveryDate: po.expectedDeliveryDate ?? '',
    remarks: po.remarks ?? '',
    discountPercentage: po.discountPercentage != null ? Number(po.discountPercentage) : 0,
    discountAmount: po.discountAmount != null ? Number(po.discountAmount) : 0,
    termsAndConditions: po.termsAndConditions ?? '',
    roundOff: po.roundOff != null ? Number(po.roundOff) : 0,
    raisedBy: po.createdByName ?? po.updatedByName ?? po.updatedBy ?? po.createdBy ?? '',
    status: getPoStatusLabel(po.status),
    rawStatus: po.status,
    vendorId: po.vendorId,
    vendorName:
      po.vendorName ||
      po.vendor?.companyName ||
      po.vendor?.fullName ||
      po.vendor?.name ||
      po.details?.[0]?.vendorName ||
      '',
    billTo: po.billTo ?? null,
    shipTo: po.shipTo ?? null,
    supplierAddress: po.supplierAddress ?? null,
    gstNumber: po.gstNumber ?? '',
    panNumber: po.panNumber ?? '',
    gstRegisteredName: po.gstRegisteredName ?? '',
    gstVerified: po.gstVerified ?? false,
    isGstApplicable:
      po.isGstApplicable !== undefined && po.isGstApplicable !== null
        ? Boolean(po.isGstApplicable)
        : po.vendor?.isGstApplicable !== undefined && po.vendor?.isGstApplicable !== null
        ? Boolean(po.vendor.isGstApplicable)
        : po.billTo?.isGstApplicable !== undefined && po.billTo?.isGstApplicable !== null
        ? Boolean(po.billTo.isGstApplicable)
        : false,
    otherCosts: Array.isArray(po.otherCosts) ? po.otherCosts : [],
    totalOtherCosts: po.totalOtherCosts != null ? Number(po.totalOtherCosts) : 0,
    createdBy: po.createdBy,
    createdByName: po.createdByName,
    updatedBy: po.updatedBy,
    updatedByName: po.updatedByName,
    createdAt: po.createdAt,
    updatedAt: po.updatedAt,
    details: (po.details || []).map((d) => ({
      id: d.id,
      rawMaterialId: d.rawMaterialId,
      rawMaterialName: d.rawMaterialName,
      brandId: readBrandId(d),
      brandName: readBrandName(d),
      uomId: d.uomId,
      uomName: d.uomName,
      quantity: d.orderedQuantity ?? d.quantity,
      orderedQuantity: d.orderedQuantity ?? d.quantity,
      receivedQuantity: d.receivedQuantity ?? 0,
      unitPrice: d.unitPrice ?? 0,
      discountPercentage: d.discountPercentage != null ? Number(d.discountPercentage) : 0,
      discountAmount: d.discountAmount != null ? Number(d.discountAmount) : 0,
      tax: d.tax ?? 0,
      taxAmount: d.taxAmount ?? 0,
      totalPrice: d.totalPrice ?? 0,
      vendorId: d.vendorId,
      vendorName: d.vendorName,
      hsnCode: d.hsnCode ?? d.hsnSacCode ?? '',
      cess: d.cess ?? 0,
      cessAmount: d.cessAmount ?? 0,
      cgst: d.cgst,
      cgstAmount: d.cgstAmount ?? 0,
      sgst: d.sgst,
      sgstAmount: d.sgstAmount ?? 0,
      igst: d.igst,
      igstAmount: d.igstAmount ?? 0,
      remarks: d.remarks ?? '',
      prDetailId: d.prDetailId ?? d.purchaseRequisitionDetailId ?? d.prDetailsId ?? null,
    })),
  };
};

const normalizePurchaseRequest = (pr) => ({
  id: pr.id,
  prId: pr.id,
  purchaseRequisitionId: pr.id,
  prCode: pr.prCode ?? '',
  date: pr.prDate ?? '',
  requiredDate: pr.prRequiredDate ?? '',
  company: pr.companyName ?? '',
  outlet: pr.outletName ?? '',
  outletId: pr.outletId,
  subOutletId: pr.subOutletId ?? null,
  subOutletName: pr.subOutletName ?? pr.locationName ?? '',
  raisedBy: pr.createdByName ?? pr.updatedByName ?? pr.updatedBy ?? pr.createdBy ?? '',
  status: getPoStatusLabel(PO_STATUS.PENDING),
  rawStatus: PO_STATUS.PENDING,
  vendorId: pr.vendorId,
  vendorName: pr.vendorName ?? '',
  createdBy: pr.createdBy,
  createdByName: pr.createdByName,
  updatedBy: pr.updatedBy,
  updatedByName: pr.updatedByName,
  createdAt: pr.createdAt,
  updatedAt: pr.updatedAt,
  prPoMapping: pr.prPoMapping ?? [],
});

export const usePurchaseOrders = () => {
  const [list, setList] = useState([]);
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  // Fetch POs for an outlet with optional status, pagination, and sort parameters.
  const fetchByOutletandStatus = useCallback(async (outletId, status, page, size, search, sortBy = 'createdAt', direction = 'DESC') => {
    const finalOutletId = outletId === 'ALL' || !outletId ? 0 : outletId;

    setLoading(true);
    setError(null);
    try {
      const statusParam =
        typeof status === 'string' && status !== 'ALL' && status !== ''
          ? status
          : undefined;

      const queryParams = {
        sortBy: sortBy || 'createdAt',
        direction: direction || 'DESC',
      };
      if (Array.isArray(finalOutletId)) {
        const validIds = finalOutletId.map(Number).filter((n) => Number.isFinite(n) && n > 0);
        if (validIds.length > 0) {
          queryParams.outletId = validIds;
        }
      } else if (finalOutletId && finalOutletId !== 'ALL') {
        const num = Number(finalOutletId);
        if (Number.isFinite(num) && num > 0) {
          queryParams.outletId = num;
        }
      }
      if (statusParam) queryParams.status = statusParam;
      if (page !== undefined && page !== null) queryParams.page = page;
      if (size !== undefined && size !== null) queryParams.size = size;
      if (search && typeof search === 'string' && search.trim()) queryParams.search = search.trim();

      const res = await getPurchaseOrdersByOutlet(queryParams);
      const body = res?.data || {};
      const raw = Array.isArray(body.data)
        ? body.data
        : Array.isArray(body)
        ? body
        : [];
      const total = Number(body.totalElements ?? raw.length);
      const pages = Number(body.totalPages ?? Math.max(1, Math.ceil(total / (size || 10))));

      setTotalElements(total);
      setTotalPages(pages);

      const data = raw.filter((po) => po && po.id).map(normalizePo);
      setList(data);
      return { data, total, pages };
    } catch (err) {
      setError(err?.message || 'Failed to load purchase orders.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchByOutlet = useCallback(async (outletId, page, size, search, sortBy = 'createdAt', direction = 'DESC') => {
    return fetchByOutletandStatus(outletId, undefined, page, size, search, sortBy, direction);
  }, [fetchByOutletandStatus]);

  const fetchApprovedRequestsByOutlet = useCallback(async (outletId) => {
    const finalOutletId = outletId === 'ALL' || !outletId ? 0 : outletId;

    setLoading(true);
    setError(null);

    try {
      const res = await getPurchaseRequisitionsByOutlet(
        finalOutletId,
        PR_APPROVED_STATUS,
      );

      const responseData = res?.data?.data !== undefined && res?.data?.data !== null ? res?.data?.data : res?.data;
      const raw = Array.isArray(responseData) ? responseData : [];

      // Only show approved PRs for which NO PO has been generated.
      const availablePrs = raw.filter((pr) => {
        if (!pr || !pr.id) return false;
        const mappings = pr.prPoMapping;
        return !Array.isArray(mappings) || mappings.length === 0;
      });

      const data = availablePrs.map(normalizePurchaseRequest);
      setList(data);
      return data;
    } catch (err) {
      setError(
        err?.message || 'Failed to load purchase order requests.',
      );
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchByStatuses = useCallback(async (statuses) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPurchaseOrdersByStatuses({ statuses });
      const raw = res?.data?.data ?? res?.data ?? res ?? [];
      const data = (Array.isArray(raw) ? raw : []).map(normalizePo);
      setList(data);
      return data;
    } catch (err) {
      setError(err?.message || 'Failed to load purchase orders.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchById = useCallback(async (id) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPurchaseOrderById(id);
      const raw = res?.data?.data ?? res?.data ?? res;
      const data = normalizePo(raw);
      setCurrent(data);
      return data;
    } catch (err) {
      setError(err?.message || 'Failed to load purchase order.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const create = useCallback(async (payload) => {
    setLoading(true);
    setError(null);
    try {
      const res = await createPurchaseOrder(payload);
      return res.data;
    } catch (err) {
      setError(err?.message || 'Failed to create purchase order.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const update = useCallback(async (id, payload) => {
    setLoading(true);
    setError(null);
    try {
      const res = await updatePurchaseOrder(id, payload);
      return res.data;
    } catch (err) {
      setError(err?.message || 'Failed to update purchase order.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const updateStatus = useCallback(async (id, status, extra = {}) => {
    setLoading(true);
    setError(null);
    try {
      const res = await updatePurchaseOrderStatus(id, status, extra.actionBy);
      return res.data;
    } catch (err) {
      setError(err?.message || 'Failed to update purchase order status.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const approve = useCallback(
    (id, extra) => updateStatus(id, PO_STATUS.APPROVED, extra),
    [updateStatus],
  );

  const reject = useCallback(
    (id, extra) => updateStatus(id, PO_STATUS.REJECTED, extra),
    [updateStatus],
  );

  const rejectRequest = useCallback(async (id, extra = {}) => {
    setLoading(true);
    setError(null);
    try {
      const res = await updatePurchaseRequisitionStatus(id, {
        status: PR_REJECTED_STATUS,
        ...extra,
      });
      return res.data;
    } catch (err) {
      setError(err?.message || 'Failed to reject purchase order request.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const remove = useCallback(async (id, payload = {}) => {
    setLoading(true);
    setError(null);
    try {
      const userId = getUserIdFromToken();
      const actionBy = getUsernameFromToken() || userId;
      const params = typeof payload === 'object' && payload !== null
        ? { userId, actionBy, ...payload }
        : { userId, actionBy: payload || actionBy };
      const res = await deletePurchaseOrder(id, params);
      return res?.data ?? res;
    } catch (err) {
      setError(err?.message || 'Failed to delete purchase order.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState(null);

  const fetchAuditLogs = useCallback(async (moduleId, moduleName = 'PURCHASE_ORDER', subModuleId) => {
    if (!moduleId) {
      setLogs([]);
      return [];
    }
    setLogsLoading(true);
    setLogsError(null);
    try {
      const res = await getAuditLogs(moduleId, moduleName, subModuleId);
      const raw = res?.data?.data ?? res?.data ?? res ?? [];
      const list = Array.isArray(raw) ? raw : [];
      setLogs(list);
      return list;
    } catch (err) {
      setLogsError(err?.message || 'Failed to load activity log.');
      throw err;
    } finally {
      setLogsLoading(false);
    }
  }, []);

  return {
    list,
    current,
    loading,
    error,
    totalElements,
    totalPages,
    logs,
    logsLoading,
    logsError,
    fetchAuditLogs,
    fetchByOutlet,
    fetchByOutletandStatus,
    fetchApprovedRequestsByOutlet,
    fetchByStatuses,
    fetchById,
    create,
    update,
    approve,
    reject,
    rejectRequest,
    remove,
  };
};