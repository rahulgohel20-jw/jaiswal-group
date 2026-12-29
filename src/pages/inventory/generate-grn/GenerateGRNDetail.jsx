// ============================================
// File: src/pages/inventory/generate-grn/GenerateGRNDetail.jsx
// ============================================

import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router';
import {
  ArrowLeft,
  Loader2,
  CheckCircle2,
  Building2,
  MapPin,
  Upload,
  Pencil,
  RotateCcw,
  X,
  Copy,
  Trash2,
  FileText,
  Eye,
} from 'lucide-react';
import { Container } from '@/components/common/container';
import { PageHeader } from '@/components/common/PageHeader';
import {
  createGrn,
  getPOByIdAndOpenItem,
  getPOByidandopenitems,
  getGrnById,
  getGrnDetailById,
} from '@/services/apiServices';
import { useOrgScope } from '@/hooks/useOrgScope';
import { getUserIdFromToken } from '@/utils/auth';
import { formatRemarks } from '@/utils/textUtils';
import { getTodayInputDate } from '@/utils/GetCurrentToday';
import { notify } from '@/utils/toast';
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import { formatBytes } from '@/hooks/use-file-upload';
import BrandDropdown, { toBrandIdPayload, readBrandId, readBrandName } from '@/components/common/BrandDropdown';

const inputCls =
  'w-full border border-gray-200 rounded-lg px-3.5 py-2.5 text-sm text-gray-800 bg-white ' +
  'placeholder-gray-400 outline-none transition focus:border-blue-400 focus:ring-1 focus:ring-blue-300 hover:border-gray-300';

const labelCls = 'text-sm font-medium text-gray-700 mb-1.5 block';

const SectionCard = ({ children, className = '' }) => (
  <div className={`w-full min-w-0 max-w-full bg-white border border-gray-200 rounded-2xl shadow-2xs ${className}`}>
    {children}
  </div>
);

const GenerateGRNDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { canAdd, canView } = usePagePermissions('Generate GRN');
  const [searchParams] = useSearchParams();
  const location = useLocation();

  const poIds = useMemo(() => {
    if (location.state?.poIds && Array.isArray(location.state.poIds) && location.state.poIds.length > 0) {
      return location.state.poIds.map(Number);
    }
    if (location.state?.poId) {
      return [Number(location.state.poId)];
    }
    if (location.state?.returnItem?.purchaseOrderId || location.state?.returnItem?.poId) {
      return [Number(location.state?.returnItem?.purchaseOrderId || location.state?.returnItem?.poId)];
    }
    const allParams = searchParams.getAll('poIds');
    if (allParams && allParams.length > 0) {
      return allParams
        .flatMap((p) => String(p).split(','))
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number);
    }
    const idParam = searchParams.get('id') || id;
    if (!idParam) return [];
    return String(idParam)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number);
  }, [id, searchParams, location.state]);

  const oldGrnId = searchParams.get('oldGrnId') || location.state?.oldGrnId;
  const grnCodeParam = searchParams.get('grnCode') || location.state?.grnCode;
  const returnGrnDetailId = searchParams.get('returnGrnDetailId') || searchParams.get('returnDetailId') || location.state?.returnGrnDetailId || location.state?.returnDetailId || location.state?.returnItem?.id;
  const returnDetailId = returnGrnDetailId;
  const purchaseOrderDetailIdParam = searchParams.get('purchaseOrderDetailId') || location.state?.purchaseOrderDetailId || location.state?.returnItem?.purchaseOrderDetailId;
  const returnQtyParam = searchParams.get('returnQty') || location.state?.returnQty || location.state?.returnItem?.returnQuantity;
  const returnRawMaterialId = searchParams.get('rawMaterialId') || location.state?.rawMaterialId || location.state?.returnItem?.rawMaterialId;

  const [resolvedGrnCode, setResolvedGrnCode] = useState(grnCodeParam || '');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [po, setPo] = useState(null);

  const [subOutlets, setSubOutlets] = useState([]);
  const [selectedSubOutletId, setSelectedSubOutletId] = useState('');
  const [loadingSubOutlets, setLoadingSubOutlets] = useState(false);

  const [subLocations, setSubLocations] = useState([]);
  const [selectedSubLocationId, setSelectedSubLocationId] = useState('');
  const [loadingSubLocations, setLoadingSubLocations] = useState(false);

  const sortedSubOutlets = useMemo(() => {
    return [...subOutlets].sort((a, b) => {
      const typeA = String(a.subOutletType || a.type || a.locationType || '').toUpperCase();
      const typeB = String(b.subOutletType || b.type || b.locationType || '').toUpperCase();
      const isStoreA = typeA === 'STORE' ? 1 : 0;
      const isStoreB = typeB === 'STORE' ? 1 : 0;
      if (isStoreA !== isStoreB) {
        return isStoreB - isStoreA; // STORE first
      }
      const nameA = a.subOutletName || a.name || '';
      const nameB = b.subOutletName || b.name || '';
      return nameA.localeCompare(nameB);
    });
  }, [subOutlets]);

  const handleSubOutletChange = (newSubOutletId) => {
    setSelectedSubOutletId(newSubOutletId);
    setSelectedSubLocationId('');
  };

  const { getSubOutlets, getSubLocations } = useOrgScope();

  useEffect(() => {
    const orgId = po?.outletId || po?.orgId;
    if (orgId) {
      const rawSubs = getSubOutlets(orgId);
      if (Array.isArray(rawSubs) && rawSubs.length > 0) {
        setSubOutlets(rawSubs);
      }
      setLoadingSubOutlets(false);
    }
  }, [po?.outletId, po?.orgId, getSubOutlets]);

  useEffect(() => {
    if (!selectedSubOutletId) {
      setSubLocations([]);
      setSelectedSubLocationId('');
      return;
    }
    const locs = getSubLocations(selectedSubOutletId);
    setSubLocations(Array.isArray(locs) ? locs : []);
    setLoadingSubLocations(false);
  }, [selectedSubOutletId, getSubLocations]);

  const [grnDate, setGrnDate] = useState(getTodayInputDate());
  const [remarks, setRemarks] = useState('');
  const [invoiceFiles, setInvoiceFiles] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedItemIds, setSelectedItemIds] = useState([]);
  const [globalBestBeforeDate, setGlobalBestBeforeDate] = useState('');
  const [openRemarksMap, setOpenRemarksMap] = useState({});

  const fetchPoData = async () => {
    if (poIds.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getPOByIdAndOpenItem(poIds);
      const rawPo = res?.data?.data ?? res?.data ?? res;

      if (!rawPo || (Array.isArray(rawPo) && rawPo.length === 0)) {
        const errMsg =
          res?.data?.message ||
          res?.data?.msg ||
          'Purchase Order has no open items or is closed.';
        throw new Error(errMsg);
      }

      let normalizedPo = null;
      let combinedDetails = [];
      let poCodeString = '';

      if (Array.isArray(rawPo)) {
        if (rawPo.length === 0) throw new Error('No purchase order data found.');
        const firstPo = rawPo[0];
        poCodeString = rawPo.map((p) => p.poCode || `PO-${p.id}`).filter(Boolean).join(', ');
        combinedDetails = rawPo.flatMap((p) =>
          (p.details || []).map((d) => ({
            ...d,
            poCode: p.poCode || `PO-${p.id}`,
            purchaseOrderId: p.id,
          }))
        );
        normalizedPo = {
          ...firstPo,
          poCodes: poCodeString,
          poCode: poCodeString,
          poIds: rawPo.map((p) => p.id),
          details: combinedDetails,
        };
      } else if (rawPo && typeof rawPo === 'object') {
        poCodeString = Array.isArray(rawPo.poCodes)
          ? rawPo.poCodes.join(', ')
          : (rawPo.poCode || `PO-${rawPo.id}`);

        combinedDetails = (rawPo.details || []).map((d) => ({
          ...d,
          poCode: d.poCode || d.purchaseOrderCode || rawPo.poCode || `PO-${rawPo.id}`,
          purchaseOrderId: d.purchaseOrderId || d.poId || rawPo.id,
        }));

        normalizedPo = {
          ...rawPo,
          poCodes: poCodeString,
          poCode: poCodeString,
          poIds: Array.isArray(rawPo.poIds) ? rawPo.poIds : (rawPo.id ? [rawPo.id] : poIds),
          details: combinedDetails,
        };
      } else {
        throw new Error('Purchase order data not found.');
      }

      setPo(normalizedPo);

      // Previous GRN details map
      const prevGrnDetailsMap = {};

      if (oldGrnId) {
        try {
          const oldGrnRes = await getGrnById(oldGrnId);
          const oldGrn = oldGrnRes?.data?.data ?? oldGrnRes?.data ?? oldGrnRes;
          const oldDetails = Array.isArray(oldGrn?.details) ? oldGrn.details : [];
          oldDetails.forEach((od) => {
            if (od.purchaseOrderDetailId) prevGrnDetailsMap[od.purchaseOrderDetailId] = od;
            if (od.rawMaterialId) prevGrnDetailsMap[`rm_${od.rawMaterialId}`] = od;
          });
        } catch (oldErr) {
          console.warn('Could not fetch previous GRN details:', oldErr);
        }
      }

      // Fetch return GRN detail if returnGrnDetailId is provided
      let returnDetailData = null;
      let targetPoDetailId = purchaseOrderDetailIdParam ? Number(purchaseOrderDetailIdParam) : null;
      let targetRawMaterialId = returnRawMaterialId ? Number(returnRawMaterialId) : null;
      let targetReturnQty = returnQtyParam !== null && returnQtyParam !== undefined ? Number(returnQtyParam) : null;
      let dynamicGrnCode = grnCodeParam;

      if (returnGrnDetailId) {
        try {
          const detailRes = await getGrnDetailById(returnGrnDetailId);
          returnDetailData = detailRes?.data?.data ?? detailRes?.data ?? detailRes;
          if (returnDetailData) {
            if (returnDetailData.grnCode) dynamicGrnCode = returnDetailData.grnCode;
            if (returnDetailData.purchaseOrderDetailId) targetPoDetailId = Number(returnDetailData.purchaseOrderDetailId);
            if (returnDetailData.rawMaterialId) targetRawMaterialId = Number(returnDetailData.rawMaterialId);
            if (returnDetailData.returnQuantity !== undefined && returnDetailData.returnQuantity !== null) {
              targetReturnQty = Number(returnDetailData.returnQuantity);
            }

            const parentGrnId = returnDetailData.grnId || returnDetailData.grnHeaderId || returnDetailData.oldGrnId || returnDetailData.grn?.id;
            if (parentGrnId) {
              try {
                const parentGrnRes = await getGrnById(parentGrnId);
                const parentGrn = parentGrnRes?.data?.data ?? parentGrnRes?.data ?? parentGrnRes;
                const pDetails = Array.isArray(parentGrn?.details) ? parentGrn.details : [];
                pDetails.forEach((od) => {
                  if (od.purchaseOrderDetailId) prevGrnDetailsMap[od.purchaseOrderDetailId] = od;
                  if (od.rawMaterialId) prevGrnDetailsMap[`rm_${od.rawMaterialId}`] = od;
                });
              } catch (pErr) {
                console.warn('Could not fetch parent GRN by ID:', pErr);
              }
            }
          }
        } catch (detailErr) {
          console.warn('Could not fetch return GRN detail by ID:', detailErr);
        }
      }

      setResolvedGrnCode(dynamicGrnCode || '');

      // Populate sub-outlets for this organization / outlet
      const orgId = normalizedPo.outletId || normalizedPo.orgId;
      if (orgId) {
        const rawSubs = getSubOutlets(orgId);
        setSubOutlets(Array.isArray(rawSubs) ? rawSubs : []);
        setLoadingSubOutlets(false);
      }

      // Populate line items
      const rawDetails = normalizedPo.details || [];
      const mappedItems = rawDetails.map((d, index) => {
        const orderedQty = Number(d.orderedQuantity ?? d.quantity ?? 0);
        const alreadyReceivedQty = Number(d.receivedQuantity ?? 0);
        const remaining = Math.max(0, orderedQty - alreadyReceivedQty);

        // Check if this item is the target return replacement item
        const isDirectTarget =
          Boolean(targetPoDetailId && (Number(d.id) === targetPoDetailId || Number(d.purchaseOrderDetailId) === targetPoDetailId)) ||
          Boolean(targetRawMaterialId && Number(d.rawMaterialId) === targetRawMaterialId) ||
          Boolean(returnGrnDetailId && (Number(d.id) === Number(returnGrnDetailId) || Number(d.purchaseOrderDetailId) === Number(returnGrnDetailId)));

        const prevDetail = prevGrnDetailsMap[d.id] || prevGrnDetailsMap[`rm_${d.rawMaterialId}`];
        const prevReturnQty = Number(prevDetail?.returnQuantity ?? prevDetail?.rejectedQuantity ?? 0);
        const prevStatus = prevDetail?.returnReplacementStatus;

        // Item was only returned in previous GRN (without replacement requested)
        const isReturnOnly = prevStatus === 'RETURN_REQUESTED';

        // Check completion conditions:
        // 1. received quantity >= ordered quantity
        // 2. return_requested items where received quantity + return quantity >= ordered quantity
        const isFullyReceived =
          alreadyReceivedQty >= orderedQty &&
          !isDirectTarget &&
          !(prevDetail && prevStatus === 'RETURN_REPLACEMENT_REQUESTED');

        const isReturnCompleted =
          isReturnOnly && alreadyReceivedQty + prevReturnQty >= orderedQty;

        const isCompleted =
          !isDirectTarget &&
          !(prevDetail && prevStatus === 'RETURN_REPLACEMENT_REQUESTED') &&
          (isFullyReceived || isReturnCompleted || String(d.status).toUpperCase() === 'CLOSED');

        let initialApproved = 0;
        let initialReturn = 0;
        let lineReturnGrnDetailId = null;
        let lineStatus = 'RETURN_REQUESTED';

        if (isCompleted) {
          initialApproved = 0;
          initialReturn = 0;
          lineReturnGrnDetailId = null;
        } else if (isDirectTarget) {
          // Return replacement item: replacement goods are now received in Approved Quantity
          const replQty =
            returnQtyParam !== null && returnQtyParam !== undefined
              ? Number(returnQtyParam)
              : Number(prevDetail?.returnQuantity ?? prevDetail?.rejectedQuantity ?? remaining ?? orderedQty);
          initialApproved = replQty;
          initialReturn = 0;
          lineReturnGrnDetailId = returnGrnDetailId ? Number(returnGrnDetailId) : (prevDetail?.id ? Number(prevDetail.id) : null);
          lineStatus = 'RETURN_REQUESTED';
        } else if (prevDetail && prevStatus === 'RETURN_REPLACEMENT_REQUESTED') {
          // Other replacement item from the same previous GRN
          initialApproved = Number(prevDetail.returnQuantity || prevDetail.rejectedQuantity || 0);
          initialReturn = 0;
          lineReturnGrnDetailId = Number(prevDetail.id);
          lineStatus = 'RETURN_REQUESTED';
        } else if (remaining > 0) {
          // Unreceived item from PO
          initialApproved = remaining;
          initialReturn = 0;
          lineReturnGrnDetailId = null;
          lineStatus = 'RETURN_REQUESTED';
        } else {
          initialApproved = 0;
          initialReturn = 0;
          lineReturnGrnDetailId = null;
          lineStatus = 'RETURN_REQUESTED';
        }

        return {
          id: d.id || index + 1,
          purchaseOrderDetailId: d.id,
          purchaseOrderId: d.purchaseOrderId || normalizedPo.id,
          poCode: d.poCode || normalizedPo.poCode,
          rawMaterialId: d.rawMaterialId,
          // Carried forward from the PO line: number or null (never undefined, so no default auto-select)
          brandId: readBrandId(d),
          brandName: readBrandName(d),
          itemName: d.rawMaterialName || d.itemName || `Item #${d.rawMaterialId || index + 1}`,
          itemCode: d.rawMaterialCode || d.hsnCode || `RM-${d.rawMaterialId || index + 1}`,
          uomName: d.uomName || d.unitName || d.uom || 'Unit',
          orderedQty: orderedQty,
          receivedQuantity: alreadyReceivedQty,
          unitPrice: d.unitPrice ?? d.rate ?? null,
          recQty: initialApproved,
          returnQty: initialReturn,
          returnReplacementStatus: lineStatus,
          approvedQty: initialApproved,
          totalReceivedQty: initialApproved + initialReturn,
          isPoDetailClosed:
            !isCompleted &&
            orderedQty > 0 &&
            initialApproved + initialReturn > 0 &&
            Math.round((alreadyReceivedQty + initialApproved + initialReturn) * 10000) / 10000 ===
              Math.round(orderedQty * 10000) / 10000,
          isClosePoManual: false,
          remarks: d.remarks || '',
          isReplacementItem: !isCompleted && (isDirectTarget || Boolean(prevDetail && prevStatus === 'RETURN_REPLACEMENT_REQUESTED')),
          isCompleted: isCompleted,
          returnGrnDetailId: lineReturnGrnDetailId,
          oldGrnId: oldGrnId ? Number(oldGrnId) : undefined,
          batchNo: d.batchNo || d.batchNumber || '',
          useByDate: d.useByDate ? (d.useByDate.includes('T') ? d.useByDate.split('T')[0] : d.useByDate) : '',
        };
      });
      setItems(mappedItems);
    } catch (err) {
      console.error('Failed to load PO for GRN generation:', err);
      const errMsg =
        err?.response?.data?.message ||
        err?.response?.data?.msg ||
        err?.message ||
        'Failed to load purchase order.';
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPoData();
  }, [poIds.join(','), oldGrnId, returnGrnDetailId, grnCodeParam]);

  const shippingAddress = useMemo(() => {
    const s = po?.shipTo;
    if (s) {
      return [
        s.addressEnglish || s.addressline1 || s.address,
        s.addressline2,
        s.cityName,
        s.stateName,
        s.pincode,
      ]
        .filter(Boolean)
        .join(', ');
    }
    return po?.outletName || 'Outlet Address';
  }, [po]);

  const billingAddress = useMemo(() => {
    const b = po?.billTo;
    if (b) {
      return [
        b.addressLine1 || b.address,
        b.addressLine2,
        b.cityName,
        b.stateName,
        b.pincode,
      ]
        .filter(Boolean)
        .join(', ');
    }
    return po?.vendorName || 'Vendor Address';
  }, [po]);

  const poCodesList = useMemo(() => {
    if (!po) return [];
    return (po.poCodes || po.poCode || `PO-${po.id}`)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [po]);

  const toggleItemRemarks = (itemId) => {
    setOpenRemarksMap((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  const handleItemRemarksChange = (itemId, val) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          return { ...item, remarks: val };
        }
        return item;
      })
    );
  };

  const roundQty = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

  const getPoLineKey = (item) =>
    item?.purchaseOrderDetailId != null
      ? `pod_${item.purchaseOrderDetailId}`
      : `rm_${item?.rawMaterialId ?? item?.itemName ?? item?.id}`;

  const syncAutoClosePo = (rows) => {
    const runningPriorByKey = new Map();
    return rows.map((row) => {
      if (row.isCompleted) return row;
      const key = getPoLineKey(row);
      const baseReceived = roundQty(row.receivedQuantity);
      const priorConsumed = runningPriorByKey.get(key) || 0;
      const receivedTillNow = roundQty(baseReceived + priorConsumed);
      const currentApproved = Number(row.approvedQty) || 0;
      const currentReturn = Number(row.returnQty) || 0;
      const currentTotal = roundQty(currentApproved + currentReturn);
      const orderedQty = roundQty(row.orderedQty);
      const remainingQty = Math.max(0, roundQty(orderedQty - receivedTillNow));

      runningPriorByKey.set(key, roundQty(priorConsumed + currentTotal));

      if (row.isClosePoManual) return row;

      const shouldClose =
        orderedQty > 0 &&
        remainingQty > 0 &&
        currentTotal > 0 &&
        currentTotal === remainingQty;

      return row.isPoDetailClosed === shouldClose
        ? row
        : { ...row, isPoDetailClosed: shouldClose };
    });
  };

  const rowQtyMetricsMap = React.useMemo(() => {
    const groups = new Map();
    items.forEach((item, idx) => {
      const key = getPoLineKey(item);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ item, idx });
    });

    const map = new Map();
    groups.forEach((entries) => {
      let runningPriorConsumed = 0;
      entries.forEach(({ item }) => {
        const orderedQty = roundQty(item.orderedQty);
        const baseReceivedQty = roundQty(item.receivedQuantity);

        if (item.isCompleted) {
          map.set(item.id, {
            orderedQty,
            receivedTillNow: baseReceivedQty,
            remainingQty: Math.max(0, roundQty(orderedQty - baseReceivedQty)),
          });
          return;
        }

        const currentApproved = Number(item.approvedQty) || 0;
        const currentReturn = Number(item.returnQty) || 0;
        const receivedTillNow = roundQty(baseReceivedQty + runningPriorConsumed);
        const remainingQty = Math.max(0, roundQty(orderedQty - receivedTillNow));

        map.set(item.id, {
          orderedQty,
          receivedTillNow,
          remainingQty,
        });

        runningPriorConsumed = roundQty(runningPriorConsumed + currentApproved + currentReturn);
      });
    });

    return map;
  }, [items]);

  const clampRowQuantities = (row, maxAllowed) => {
    const hasApproved = row.approvedQty !== '';
    const hasReturn = row.returnQty !== '';
    let nextApproved = hasApproved ? Math.max(0, roundQty(row.approvedQty)) : '';
    let nextReturn = hasReturn ? Math.max(0, roundQty(row.returnQty)) : '';

    const numReturn = nextReturn === '' ? 0 : nextReturn;
    const clampedReturn = Math.min(numReturn, maxAllowed);
    if (nextReturn !== '' && clampedReturn !== numReturn) {
      nextReturn = clampedReturn;
    }

    const remainingForApproved = Math.max(0, roundQty(maxAllowed - clampedReturn));
    const numApproved = nextApproved === '' ? 0 : nextApproved;
    const clampedApproved = Math.min(numApproved, remainingForApproved);
    if (nextApproved !== '' && clampedApproved !== numApproved) {
      nextApproved = clampedApproved;
    }

    const changed = nextApproved !== row.approvedQty || nextReturn !== row.returnQty;
    return {
      row: changed
        ? {
            ...row,
            approvedQty: nextApproved,
            returnQty: nextReturn,
            isClosePoManual: false,
          }
        : row,
      consumed: roundQty(clampedApproved + clampedReturn),
    };
  };

  const updateRowQuantities = (itemId, val, computeTargetPatch) => {
    if (val !== '' && Number(val) < 0) {
      notify.warning('Negative numbers are not allowed.');
      return;
    }
    const numericVal = val === '' ? '' : Math.max(0, Number(val));
    setItems((prev) => {
      const targetIndex = prev.findIndex((i) => i.id === itemId);
      if (targetIndex === -1) return prev;

      const target = prev[targetIndex];
      const key = getPoLineKey(target);
      const orderedQty = roundQty(target.orderedQty);
      const baseReceivedQty = roundQty(target.receivedQuantity);

      let priorConsumed = 0;
      for (let i = 0; i < targetIndex; i += 1) {
        const row = prev[i];
        if (!row.isCompleted && getPoLineKey(row) === key) {
          priorConsumed = roundQty(
            priorConsumed + (Number(row.approvedQty) || 0) + (Number(row.returnQty) || 0)
          );
        }
      }

      const rowRemaining = Math.max(
        0,
        roundQty(orderedQty - baseReceivedQty - priorConsumed)
      );

      const { patch, consumed: targetConsumed } = computeTargetPatch(
        target,
        numericVal,
        rowRemaining
      );
      let runningConsumed = roundQty(priorConsumed + targetConsumed);

      const nextItems = prev.map((item, idx) => {
        if (idx === targetIndex) {
          return {
            ...item,
            ...patch,
            isClosePoManual: false,
          };
        }

        if (idx > targetIndex && !item.isCompleted && getPoLineKey(item) === key) {
          const rowMaxRemaining = Math.max(
            0,
            roundQty(orderedQty - baseReceivedQty - runningConsumed)
          );
          const { row: clampedRow, consumed } = clampRowQuantities(item, rowMaxRemaining);
          runningConsumed = roundQty(runningConsumed + consumed);
          return clampedRow;
        }

        return item;
      });

      return syncAutoClosePo(nextItems);
    });
  };

  const handleApprovedQtyChange = (itemId, val) => {
    updateRowQuantities(itemId, val, (target, numericVal, rowRemaining) => {
      const currentReturn = roundQty(Number(target.returnQty) || 0);
      const maxAllowed = Math.max(0, roundQty(rowRemaining - currentReturn));

      let finalApproved = numericVal;
      if (finalApproved !== '' && roundQty(Number(finalApproved)) > maxAllowed) {
        notify.warning(
          `Approved quantity cannot exceed remaining quantity (${maxAllowed}) for "${target.itemName}".`
        );
        finalApproved = maxAllowed;
      }

      const numApproved = finalApproved === '' ? 0 : roundQty(Number(finalApproved));
      return {
        patch: { approvedQty: finalApproved },
        consumed: roundQty(numApproved + currentReturn),
      };
    });
  };

  const handleReturnQtyChange = (itemId, val) => {
    updateRowQuantities(itemId, val, (target, numericVal, rowRemaining) => {
      let finalReturn = numericVal;
      if (finalReturn !== '' && roundQty(Number(finalReturn)) > rowRemaining) {
        notify.warning(
          `Return quantity cannot exceed remaining quantity (${rowRemaining}) for "${target.itemName}".`
        );
        finalReturn = rowRemaining;
      }

      const oldReturn = roundQty(Number(target.returnQty) || 0);
      const newReturn = finalReturn === '' ? 0 : roundQty(Number(finalReturn));
      const deltaReturn = roundQty(newReturn - oldReturn);
      const oldApproved = roundQty(Number(target.approvedQty) || 0);
      const nextApproved = Math.min(
        Math.max(0, roundQty(rowRemaining - newReturn)),
        Math.max(0, roundQty(oldApproved - deltaReturn))
      );

      return {
        patch: {
          approvedQty: nextApproved,
          returnQty: finalReturn,
          returnReplacementStatus:
            target.returnReplacementStatus || 'RETURN_REQUESTED',
        },
        consumed: roundQty(nextApproved + newReturn),
      };
    });
  };

  const handleReturnStatusChange = (itemId, val) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          return { ...item, returnReplacementStatus: val };
        }
        return item;
      })
    );
  };

  const handleCloseItemChange = (itemId, isChecked) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          return { ...item, isPoDetailClosed: isChecked, isClosePoManual: true };
        }
        return item;
      })
    );
  };

  const handleBatchNoChange = (itemId, val) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          return { ...item, batchNo: val };
        }
        return item;
      })
    );
  };

  const handleUseByDateChange = (itemId, val) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === itemId) {
          return { ...item, useByDate: val };
        }
        return item;
      })
    );
  };

  const activeItems = useMemo(() => items.filter((item) => !item.isCompleted), [items]);

  const selectedActiveIdSet = useMemo(() => {
    const activeIds = new Set(activeItems.map((i) => i.id));
    return new Set(selectedItemIds.filter((idVal) => activeIds.has(idVal)));
  }, [activeItems, selectedItemIds]);

  const isAllRowsSelected =
    activeItems.length > 0 && selectedActiveIdSet.size === activeItems.length;

  const isAllSameBestBefore = useMemo(() => {
    if (activeItems.length === 0) return false;
    const first = activeItems[0]?.useByDate || '';
    return Boolean(first) && activeItems.every((i) => (i.useByDate || '') === first);
  }, [activeItems]);

  const displayedGlobalDate = isAllSameBestBefore
    ? activeItems[0]?.useByDate || ''
    : globalBestBeforeDate;

  const handleToggleSelectAllRows = (checked) => {
    if (!checked) {
      setSelectedItemIds([]);
      return;
    }
    const allIds = activeItems.map((i) => i.id);
    setSelectedItemIds(allIds);
    const targetDate = displayedGlobalDate || globalBestBeforeDate;
    if (targetDate) {
      setItems((prev) =>
        prev.map((item) => (item.isCompleted ? item : { ...item, useByDate: targetDate }))
      );
    }
  };

  const handleToggleSelectRow = (itemId, checked) => {
    setSelectedItemIds((prev) =>
      checked ? (prev.includes(itemId) ? prev : [...prev, itemId]) : prev.filter((x) => x !== itemId)
    );
    if (checked && globalBestBeforeDate) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId && !item.isCompleted && !item.useByDate
            ? { ...item, useByDate: globalBestBeforeDate }
            : item
        )
      );
    }
  };

  const handleGlobalBestBeforeChange = (val) => {
    setGlobalBestBeforeDate(val);
    if (selectedActiveIdSet.size === 0) {
      if (val) {
        notify.info('Select item row(s) or check "All items same date" to apply Best Before date.');
      }
      return;
    }
    setItems((prev) =>
      prev.map((item) =>
        !item.isCompleted && selectedActiveIdSet.has(item.id)
          ? { ...item, useByDate: val }
          : item
      )
    );
  };

  const handleItemBrandChange = (itemId, brandId, brand) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, brandId: toBrandIdPayload(brandId), brandName: brand?.name || '' }
          : item
      )
    );
  };

  const handleCopyItem = (itemToCopy) => {
    const newItem = {
      ...itemToCopy,
      id: `copy_${itemToCopy.purchaseOrderDetailId || itemToCopy.rawMaterialId || Date.now()}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      purchaseOrderDetailId: itemToCopy.purchaseOrderDetailId,
      purchaseOrderId: itemToCopy.purchaseOrderId,
      poCode: itemToCopy.poCode,
      rawMaterialId: itemToCopy.rawMaterialId,
      brandId: toBrandIdPayload(itemToCopy.brandId),
      brandName: itemToCopy.brandName || '',
      itemName: itemToCopy.itemName,
      itemCode: itemToCopy.itemCode,
      uomName: itemToCopy.uomName,
      orderedQty: itemToCopy.orderedQty,
      receivedQuantity: itemToCopy.receivedQuantity,
      recQty: 0,
      approvedQty: 0,
      returnQty: 0,
      totalReceivedQty: 0,
      returnReplacementStatus: 'RETURN_REQUESTED',
      isPoDetailClosed: false,
      isClosePoManual: false,
      remarks: '',
      isReplacementItem: Boolean(itemToCopy.isReplacementItem),
      isCompleted: false,
      returnGrnDetailId: itemToCopy.returnGrnDetailId,
      oldGrnId: itemToCopy.oldGrnId,
      batchNo: '',
      useByDate: '',
      isCopied: true,
    };

    setItems((prev) => {
      const index = prev.findIndex((i) => i.id === itemToCopy.id);
      if (index === -1) return [...prev, newItem];
      const next = [...prev];
      next.splice(index + 1, 0, newItem);
      return next;
    });

    notify.success(`Copied line item for "${itemToCopy.itemName}"`);
  };

  const handleRemoveItem = (itemId) => {
    setSelectedItemIds((prev) => prev.filter((x) => x !== itemId));
    setItems((prev) => syncAutoClosePo(prev.filter((i) => i.id !== itemId)));
  };

  const handleInvoiceFilesChange = (e) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;

    setInvoiceFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}_${f.size}_${f.lastModified}`));
      const uniqueNew = selected.filter((f) => !existingKeys.has(`${f.name}_${f.size}_${f.lastModified}`));
      if (uniqueNew.length < selected.length) {
        notify.info('Duplicate file(s) skipped.');
      }
      return [...prev, ...uniqueNew];
    });

    e.target.value = '';
  };

  const handleRemoveInvoiceFile = (indexToRemove) => {
    setInvoiceFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handlePreviewInvoiceFile = (file) => {
    if (!(file instanceof File)) return;
    const url = URL.createObjectURL(file);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const handleGenerateGRN = async () => {
    if (!po) {
      notify.warning('Purchase order details not loaded.');
      return;
    }

    if (!grnDate) {
      notify.warning('Please specify a valid GRN Date.');
      return;
    }

    const todayStr = getTodayInputDate();
    if (grnDate < todayStr) {
      notify.warning('Past date is not allowed for GRN Date.');
      return;
    }

    if (!invoiceFiles || invoiceFiles.length === 0) {
      notify.warning('Please upload at least one invoice / document file.');
      return;
    }

    // Validate quantities
    for (const item of items) {
      if (Number(item.approvedQty) < 0 || Number(item.returnQty) < 0) {
        notify.warning(`Negative quantities not allowed for ${item.itemName}.`);
        return;
      }
      if (!item.isCompleted) {
        const metrics = rowQtyMetricsMap.get(item.id);
        const remainingLimit =
          metrics?.remainingQty ??
          Math.max(0, roundQty((Number(item.orderedQty) || 0) - (Number(item.receivedQuantity) || 0)));
        const approvedQtyVal = Number(item.approvedQty || 0);
        const returnQtyVal = Number(item.returnQty || 0);
        if (roundQty(approvedQtyVal + returnQtyVal) > remainingLimit) {
          notify.warning(
            `Approved + Return quantity (${roundQty(approvedQtyVal + returnQtyVal)}) cannot exceed remaining quantity (${remainingLimit}) for "${item.itemName}".`
          );
          return;
        }
      }
    }

    // Check if the same raw material has multiple copies and approved + return quantity is 0
    const rawMaterialCounts = {};
    for (const item of items) {
      if (item.isCompleted) continue;
      const key = item.rawMaterialId || item.purchaseOrderDetailId || item.itemName;
      rawMaterialCounts[key] = (rawMaterialCounts[key] || 0) + 1;
    }

    for (const item of items) {
      if (item.isCompleted) continue;
      const key = item.rawMaterialId || item.purchaseOrderDetailId || item.itemName;
      if (rawMaterialCounts[key] > 1) {
        const totalRowQty = roundQty((Number(item.approvedQty) || 0) + (Number(item.returnQty) || 0));
        if (!totalRowQty || totalRowQty <= 0) {
          notify.warning(`Please enter quantity greater than 0 for "${item.itemName}" or remove copied raw material.`);
          return;
        }
      }
    }

    // Filter out completed items and items without quantities
    const activeItems = items.filter(
      (item) => !item.isCompleted && (Number(item.approvedQty) > 0 || Number(item.returnQty) > 0 || item.isReplacementItem || item.isPoDetailClosed)
    );

    if (activeItems.length === 0) {
      notify.warning('No pending items with quantities to generate GRN.');
      return;
    }

    // Block GRN generation for PO items with 0 or invalid rate when unitPrice is present
    for (const item of activeItems) {
      if (
        Number(item.approvedQty) > 0 &&
        item.unitPrice !== null &&
        item.unitPrice !== undefined &&
        (isNaN(Number(item.unitPrice)) || Number(item.unitPrice) <= 0)
      ) {
        notify.error(
          `Rate is mandatory and must be greater than 0 for "${item.itemName}". Update the Purchase Order rate first.`
        );
        return;
      }
    }

    // Validate mandatory Best Before date for active items receiving approved quantity
    for (const item of activeItems) {
      if (Number(item.approvedQty) > 0 && !item.useByDate) {
        notify.warning(`Best Before date is mandatory for "${item.itemName}".`);
        return;
      }
    }

    // Validate batch number: check if line items of the same raw material have duplicate batch numbers
    const rawMaterialBatches = {};
    for (const item of activeItems) {
      const batch = item.batchNo ? item.batchNo.trim() : '';
      if (batch) {
        const key = item.rawMaterialId || item.purchaseOrderDetailId || item.itemName;
        if (!rawMaterialBatches[key]) {
          rawMaterialBatches[key] = new Set();
        }
        const normalizedBatch = batch.toLowerCase();
        if (rawMaterialBatches[key].has(normalizedBatch)) {
          notify.warning(`Duplicate batch number "${batch}" found for "${item.itemName}". Please add a unique batch number or keep it blank.`);
          return;
        }
        rawMaterialBatches[key].add(normalizedBatch);
      }
    }

    const subOutletId = selectedSubOutletId ? Number(selectedSubOutletId) : null;
    const subLocationId = selectedSubLocationId ? Number(selectedSubLocationId) : null;

    // Validate details
    const detailsPayload = activeItems.map((item) => {
      const apprQty = Number(item.approvedQty) || 0;
      const retQty = Number(item.returnQty) || 0;
      const itemReturnGrnDetailId = item.returnGrnDetailId
        ? Number(item.returnGrnDetailId)
        : (returnGrnDetailId && item.isReplacementItem ? Number(returnGrnDetailId) : null);

      const formattedUseByDate = (() => {
        if (!item.useByDate) return null;
        const [y, m, d] = item.useByDate.split('-');
        if (!d || !m || !y) return item.useByDate;
        return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
      })();

      return {
        acceptedQuantity: apprQty,
        purchaseOrderDetailId: Number(item.purchaseOrderDetailId || item.id || 0),
        brandId: toBrandIdPayload(item.brandId),
        returnGrnDetailId: itemReturnGrnDetailId,
        returnReplacementStatus: retQty > 0 ? (item.returnReplacementStatus || 'RETURN_REQUESTED') : null,
        returnedQuantity: retQty,
        isPoDetailClosed: Boolean(item.isPoDetailClosed),
        batchNo: item.batchNo ? item.batchNo.trim() : null,
        useByDate: formattedUseByDate,
        subOutletId: subOutletId,
        subLocationId: subLocationId,
      };
    });

    if (detailsPayload.length === 0) {
      notify.warning('No items found to generate GRN.');
      return;
    }

    const userId = Number(getUserIdFromToken() || 0);
    const orgId = Number(po.outletId || po.orgId || 0);
    const vendorId = Number(po.vendorId || 0);

    const formattedGrnDate = (() => {
      if (!grnDate) return '';
      const [y, m, d] = grnDate.split('-');
      if (!d || !m || !y) return grnDate;
      return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
    })();

    const effectivePoIds = (po.poIds && po.poIds.length > 0)
      ? po.poIds.map(Number)
      : (poIds && poIds.length > 0 ? poIds.map(Number) : (po.id ? [Number(po.id)] : []));

    const isMultiPo = effectivePoIds.length > 1;

    const grnRequest = {
      details: detailsPayload,
      grnDate: formattedGrnDate,
      orgId: orgId,
      purchaseOrderIds: effectivePoIds,
      remarks: formatRemarks(remarks || ''),
      subOutletId: subOutletId,
      subLocationId: subLocationId,
      userId: userId,
      vendorId: vendorId,
    };

    if (!isMultiPo) {
      grnRequest.purchaseOrderId = Number(effectivePoIds[0] || po.id || 0);
    }

    // Create multipart/form-data
    const formData = new FormData();

    // 1. Append File (array[file] in Swagger)
    invoiceFiles.forEach((file) => {
      if (file instanceof File) {
        formData.append('File', file);
      }
    });

    // 2. Append request body part as application/json Blob
    formData.append(
      'request',
      new Blob([JSON.stringify(grnRequest)], { type: 'application/json' })
    );

    setGenerating(true);
    try {
      await createGrn(formData);
      navigate('/inventory/grn-listing');
    } catch (err) {
      console.error('Failed to create GRN:', err);
    } finally {
      setGenerating(false);
    }
  };

  if (!canView || !canAdd) {
    return <AccessDenied pageTitle="Generate GRN" />;
  }

  if (loading) {
    return (
      <Container>
        <div className="pt-2 pb-6 mx-auto min-h-screen flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      </Container>
    );
  }

  if (error || !po) {
    return (
      <Container>
        <div className="pt-2 pb-6 mx-auto min-h-screen">
          <SectionCard className="mt-10 p-8 text-center">
            <p className="text-sm text-red-500 font-medium">{error || 'Purchase Order not found'}</p>
            <button
              type="button"
              onClick={() => navigate('/inventory/generate-grn')}
              className="mt-4 px-5 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition cursor-pointer bg-white"
            >
              Back to Generate GRN
            </button>
          </SectionCard>
        </div>
      </Container>
    );
  }

  return (
    <Container width="fluid" className="w-full max-w-full overflow-x-hidden px-2 sm:px-4 lg:px-6">
      <div className="pt-2 pb-6 mx-auto space-y-3 w-full min-w-0 max-w-full">
        <PageHeader
          title="Generate GRN"
          description="Generate Goods Received Note."
          actions={
            <button
              type="button"
              onClick={() => navigate('/inventory/generate-grn')}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Generate GRN
            </button>
          }
          className="mt-1"
        />

        {/* Return & Replacement Banner */}
        {resolvedGrnCode || returnGrnDetailId ? (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 mt-3 flex items-center justify-between gap-2.5 shadow-2xs">
            <div className="flex items-center gap-2">
              <RotateCcw size={15} className="text-[#084E92] shrink-0" />
              <p className="text-xs font-semibold text-[#084E92]">
                Processing Return / Replacement {resolvedGrnCode ? `against GRN (${resolvedGrnCode})` : `(Detail #${returnGrnDetailId})`}
              </p>
            </div>
            {resolvedGrnCode ? (
              <span className="text-[10px] font-semibold text-blue-700 bg-white border border-blue-200 px-2 py-0.5 rounded shrink-0 font-mono">
                {resolvedGrnCode}
              </span>
            ) : returnGrnDetailId ? (
              <span className="text-[10px] font-semibold text-blue-700 bg-white border border-blue-200 px-2 py-0.5 rounded shrink-0 font-mono">
                Return Detail #{returnGrnDetailId}
              </span>
            ) : null}
          </div>
        ) : null}

        {/* General Information Card */}
        <SectionCard className="mt-3 p-3.5 sm:p-4 overflow-hidden">
          <h2 className="text-sm font-semibold text-gray-900 pb-2 border-b border-gray-100 mb-3">
            General Information
          </h2>

          {/* Row 1: PO Code(s) & Date */}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                PO Code{poCodesList.length > 1 ? 's' : ''}
              </label>
              <div className="w-full min-h-[34px] border border-gray-200 rounded-lg p-1 px-2.5 flex items-center bg-[#F8FAFC]">
                <div className="flex flex-wrap items-center gap-1.5 w-full">
                  {poCodesList.map((code, idx) => (
                    <span
                      key={idx}
                      className="font-mono text-[11px] font-bold text-[#084E92] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md text-center whitespace-nowrap"
                      title={code}
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={grnDate}
                min={getTodayInputDate()}
                onChange={(e) => setGrnDate(e.target.value)}
                className="w-full h-8.5 border border-gray-200 rounded-lg px-2.5 text-xs sm:text-sm font-medium text-gray-800 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]"
              />
            </div>
          </div>

          {/* Row 2: Unit Name & Sub-unit / Location */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">Unit Name</label>
              <div className="w-full h-8.5 border border-gray-200 rounded-lg px-2.5 flex items-center bg-gray-50">
                <span className="text-xs sm:text-sm font-medium text-gray-800 truncate">{po.outletName || po.outlet || `Unit #${po.outletId}`}</span>
              </div>
            </div>

            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                Sub-unit <span className="text-gray-400 font-normal">(Optional)</span>
              </label>
              <select
                value={selectedSubOutletId}
                onChange={(e) => handleSubOutletChange(e.target.value)}
                disabled={loadingSubOutlets}
                className="w-full h-8.5 border border-gray-200 rounded-lg px-2.5 text-xs sm:text-sm font-medium text-gray-800 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92] transition cursor-pointer disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value="">None (Direct to {po.outletName || po.outlet || 'Unit'})</option>
                {sortedSubOutlets.map((sub) => {
                  const name = sub.subOutletName || sub.name || `Sub-unit #${sub.id}`;
                  const type = sub.subOutletType || sub.type || sub.locationType;
                  return (
                    <option key={sub.id} value={sub.id}>
                      {name}{type ? ` (${type})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Row 3: Sub Location & Invoice Upload */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                Sub Location <span className="text-gray-400 font-normal">(Optional)</span>
              </label>
              <select
                value={selectedSubLocationId}
                onChange={(e) => setSelectedSubLocationId(e.target.value)}
                disabled={!selectedSubOutletId || loadingSubLocations}
                className="w-full h-8.5 border border-gray-200 rounded-lg px-2.5 text-xs sm:text-sm font-medium text-gray-800 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92] transition cursor-pointer disabled:bg-gray-50 disabled:text-gray-400"
              >
                <option value="">
                  {!selectedSubOutletId
                    ? 'None (Select Sub-unit first)'
                    : loadingSubLocations
                    ? 'Loading sub locations...'
                    : subLocations.length === 0
                    ? 'None (No sub locations available)'
                    : 'None (Direct to Sub-unit)'}
                </option>
                {subLocations.map((loc) => {
                  const name = loc.subLocationName || loc.locationName || loc.name || `Sub Location #${loc.id}`;
                  const type = loc.locationType || loc.type || loc.subLocationType;
                  return (
                    <option key={loc.id} value={loc.id}>
                      {name}{type ? ` (${type})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                Documents / Invoice Upload <span className="text-red-500">*</span>
              </label>
              <div className="relative min-w-0">
                <label className="w-full h-8.5 border border-dashed border-gray-300 rounded-lg px-2.5 flex items-center justify-between bg-white cursor-pointer hover:bg-gray-50 hover:border-[#084E92]/60 transition">
                  <span className={`text-xs sm:text-sm truncate pr-2 ${invoiceFiles.length > 0 ? 'font-semibold text-[#084E92]' : 'text-gray-400'}`}>
                    {invoiceFiles.length > 0
                      ? `Add more documents (${invoiceFiles.length} selected)`
                      : 'Upload documents (PDF, Excel, Doc, Image)...'}
                  </span>
                  <Upload size={14} className="text-[#084E92] shrink-0" />
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.xlsx,.xls,.csv,.doc,.docx,.png,.jpg,.jpeg,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/*"
                    className="hidden"
                    onChange={handleInvoiceFilesChange}
                  />
                </label>
              </div>
            </div>
          </div>

          {invoiceFiles.length > 0 && (
            <div className="mb-3 rounded-lg border border-gray-200 bg-[#F8FAFC] p-2.5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-gray-600">
                  Attached Documents ({invoiceFiles.length})
                </span>
                {invoiceFiles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setInvoiceFiles([])}
                    className="text-[11px] font-medium text-red-600 hover:text-red-700 hover:underline cursor-pointer bg-transparent border-0 p-0"
                  >
                    Remove all
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {invoiceFiles.map((file, idx) => (
                  <div
                    key={`${file.name}_${file.size}_${file.lastModified}_${idx}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white shadow-2xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-md bg-blue-50 text-[#084E92] flex items-center justify-center shrink-0">
                        <FileText size={13} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-gray-800 truncate" title={file.name}>
                          {file.name}
                        </p>
                        <p className="text-[10px] text-gray-400">
                          {formatBytes(file.size)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePreviewInvoiceFile(file)}
                        title="Preview document"
                        className="w-6 h-6 rounded-md border border-gray-200 bg-white text-gray-500 hover:text-[#084E92] hover:border-[#084E92] flex items-center justify-center transition cursor-pointer"
                      >
                        <Eye size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveInvoiceFile(idx)}
                        title="Remove document"
                        className="w-6 h-6 rounded-md border border-gray-200 bg-white text-gray-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 flex items-center justify-center transition cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Row 4: Remarks / Notes */}
          <div className="grid grid-cols-1 mb-3">
            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                Remarks / Notes
              </label>
              <input
                type="text"
                placeholder="e.g. Received in good condition"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                onBlur={() => setRemarks((prev) => formatRemarks(prev))}
                className="w-full h-8.5 border border-gray-200 rounded-lg px-2.5 text-xs sm:text-sm text-gray-800 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]"
              />
            </div>
          </div>

          {/* Address Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                Shipping Details (Unit Address)
              </label>
              <div className="border border-gray-200 rounded-lg p-2.5 flex items-start gap-2 bg-white min-h-[52px] shadow-2xs">
                <MapPin size={15} className="text-[#084E92] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">
                    {po?.shipTo?.companyNameEnglish || po?.outletName || 'Unit'}
                  </p>
                  <p className="text-[11px] text-gray-600 mt-0.5 leading-snug line-clamp-2">
                    {shippingAddress}
                  </p>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <label className="text-xs font-medium text-gray-600 mb-1 block">
                Billing Details (Vendor Address)
              </label>
              <div className="border border-gray-200 rounded-lg p-2.5 flex items-start gap-2 bg-white min-h-[52px] shadow-2xs">
                <Building2 size={15} className="text-[#084E92] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">
                    {po?.vendorName || 'Vendor'}
                  </p>
                  <p className="text-[11px] text-gray-600 mt-0.5 leading-snug line-clamp-2">
                    {billingAddress}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </SectionCard>

        {/* Received Items */}
        <SectionCard className="mt-3 p-3.5 sm:p-4 overflow-hidden">
          <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-gray-900">Received Items</h2>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <label
                className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 cursor-pointer select-none"
                title="Select all rows and apply the same Best Before date"
              >
                <input
                  type="checkbox"
                  checked={isAllRowsSelected}
                  disabled={activeItems.length === 0}
                  onChange={(e) => handleToggleSelectAllRows(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer accent-[#084E92]"
                />
                <span>All items same date</span>
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-gray-600 whitespace-nowrap">
                  Global Best Before:
                </span>
                <input
                  type="date"
                  value={displayedGlobalDate}
                  min={getTodayInputDate()}
                  onChange={(e) => handleGlobalBestBeforeChange(e.target.value)}
                  title="Set Best Before date for selected GRN items"
                  className="h-7 border border-gray-200 rounded-lg px-2 text-xs text-gray-800 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 transition"
                />
              </div>
              <span className="text-xs font-semibold text-[#084E92] bg-blue-50 border border-blue-100 rounded-lg px-2 py-0.5">
                Total: {items.length} {items.length === 1 ? 'item' : 'items'}
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 max-w-full rounded-xl border border-gray-200 bg-white shadow-2xs overflow-x-hidden">
            <table className="w-full table-auto text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-gray-200 text-[10px] font-bold uppercase tracking-tight text-[#64748B]">
                  <th className="text-center px-1 py-1.5 w-11 whitespace-nowrap">
                    <div className="inline-flex items-center justify-center gap-1">
                      <input
                        type="checkbox"
                        checked={isAllRowsSelected}
                        disabled={activeItems.length === 0}
                        onChange={(e) => handleToggleSelectAllRows(e.target.checked)}
                        title="Select all items for global Best Before date"
                        className="w-3 h-3 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer accent-[#084E92]"
                      />
                      <span>#</span>
                    </div>
                  </th>
                  {po?.poIds && po.poIds.length > 1 && (
                    <th className="text-left px-1 py-1.5 w-16 whitespace-nowrap">PO Code</th>
                  )}
                  <th className="text-left px-1.5 py-1.5 min-w-[115px] whitespace-nowrap">Item Description</th>
                  <th className="text-left px-1 py-1.5 w-24 whitespace-nowrap" title="Brand delivered (carried from PO; change if vendor delivered a different brand)">Brand</th>
                  <th className="text-center px-1 py-1.5 w-9 whitespace-nowrap">Unit</th>
                  <th className="text-right px-1 py-1.5 w-11 whitespace-nowrap">Ordered</th>
                  <th className="text-right px-1 py-1.5 w-11 whitespace-nowrap" title="Total quantity received till now (previous GRNs + prior rows)">
                    Received
                  </th>
                  <th className="text-center px-1 py-1.5 w-[68px] whitespace-nowrap" title="Remaining quantity available for this row (Ordered - Received)">
                    Rem. Qty
                  </th>
                  <th className="text-right px-1 py-1.5 w-14 whitespace-nowrap">
                    Approved<span className="text-red-500 inline-block ml-0.5">*</span>
                  </th>
                  <th className="text-left px-1 py-1.5 w-14 whitespace-nowrap" title="Leave blank to auto-generate batch number from backend">
                    Batch No
                  </th>
                  <th className="text-left px-1 py-1.5 w-[98px] whitespace-nowrap" title="Best before / Use by date (Mandatory)">
                    Best Before<span className="text-red-500 inline-block ml-0.5">*</span>
                  </th>
                  <th className="text-right px-1 py-1.5 w-11 whitespace-nowrap">Return</th>
                  <th className="text-left px-1 py-1.5 w-[78px] whitespace-nowrap">Return Status</th>
                  <th className="text-center px-1 py-1.5 w-14" title="Close PO if items are completed / short received">
                    <div className="flex items-center justify-center gap-1">
                      <span className="whitespace-nowrap">Close PO</span>
                      <input
                        type="checkbox"
                        checked={
                          items.filter((i) => !i.isCompleted).length > 0 &&
                          items.filter((i) => !i.isCompleted).every((i) => i.isPoDetailClosed)
                        }
                        onChange={(e) => {
                          const isChecked = e.target.checked;
                          setItems((prev) =>
                            prev.map((item) =>
                              item.isCompleted
                                ? item
                                : { ...item, isPoDetailClosed: isChecked, isClosePoManual: true }
                            )
                          );
                        }}
                        className="w-3 h-3 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer accent-[#084E92]"
                        title="Toggle Close PO for all items"
                      />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={(po?.poIds && po.poIds.length > 1 ? 1 : 0) + 13} className="px-4 py-8 text-center text-gray-400">
                      No items found on this order.
                    </td>
                  </tr>
                ) : (
                  items.map((item, i) => (
                    <tr key={item.id} className="border-b border-gray-100 last:border-b-0 hover:bg-[#F8FAFC]/70 transition-colors">
                      <td className="px-1 py-1 text-center text-gray-400 font-medium whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1">
                          {!item.isCompleted && (
                            <input
                              type="checkbox"
                              checked={selectedActiveIdSet.has(item.id)}
                              onChange={(e) => handleToggleSelectRow(item.id, e.target.checked)}
                              title="Select item for global Best Before date"
                              className="w-3 h-3 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer accent-[#084E92]"
                            />
                          )}
                          <span>{String(i + 1).padStart(2, '0')}</span>
                        </div>
                      </td>
                      {po?.poIds && po.poIds.length > 1 && (
                        <td className="px-1.5 py-1 text-left whitespace-nowrap">
                          <span className="font-mono text-[10px] font-semibold text-[#084E92] bg-blue-50 border border-blue-200 px-1 py-0.5 rounded inline-block">
                            {item.poCode || `PO-${item.purchaseOrderId}`}
                          </span>
                        </td>
                      )}
                      <td className="px-1.5 py-1 min-w-[115px]">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-semibold text-[#084E92] text-xs truncate max-w-[105px] xl:max-w-[165px]" title={item.itemName}>
                              {item.itemName}
                            </span>
                            {item.isReplacementItem ? (
                              <span className="text-[9px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1 py-0.2 rounded shrink-0">
                                Replacement
                              </span>
                            ) : null}
                            {item.isCopied ? (
                              <span className="text-[9px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-1 py-0.2 rounded shrink-0">
                                Copied
                              </span>
                            ) : null}
                            {!item.isCompleted &&
                            item.unitPrice !== null &&
                            item.unitPrice !== undefined &&
                            Number(item.unitPrice) <= 0 ? (
                              <span
                                className="text-[9px] font-semibold text-red-700 bg-red-50 border border-red-200 px-1 py-0.2 rounded shrink-0"
                                title="PO item rate is 0; update the Purchase Order before generating GRN or invoice."
                              >
                                Rate ₹0
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => toggleItemRemarks(item.id)}
                              title={openRemarksMap[item.id] ? 'Close remarks' : 'Add/Edit remarks'}
                              className={`p-0.5 rounded hover:bg-blue-50 transition cursor-pointer shrink-0 ${
                                item.remarks ? 'text-[#084E92]' : 'text-gray-400 hover:text-gray-600'
                              }`}
                            >
                              <Pencil size={10} />
                            </button>
                            {!item.isCompleted && (
                              <button
                                type="button"
                                onClick={() => handleCopyItem(item)}
                                title="Copy line item"
                                className="p-0.5 rounded text-gray-400 hover:text-[#084E92] hover:bg-blue-50 transition cursor-pointer shrink-0"
                              >
                                <Copy size={11} />
                              </button>
                            )}
                            {item.isCopied && (
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(item.id)}
                                title="Remove copied item"
                                className="p-0.5 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 transition cursor-pointer shrink-0"
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                          {openRemarksMap[item.id] ? (
                            <div className="mt-0.5">
                              <input
                                type="text"
                                autoFocus
                                value={item.remarks || ''}
                                onChange={(e) => handleItemRemarksChange(item.id, e.target.value)}
                                onBlur={() => handleItemRemarksChange(item.id, formatRemarks(item.remarks || ''))}
                                placeholder="Add remarks..."
                                className="w-full max-w-[120px] h-5.5 border border-[#CBD5E1] rounded px-1 text-xs text-[#1E293B] outline-none focus:border-[#084E92] bg-white"
                              />
                            </div>
                          ) : item.remarks ? (
                            <p
                              onClick={() => toggleItemRemarks(item.id)}
                              title="Click to edit remarks"
                              className="text-[10px] text-gray-500 italic truncate max-w-[120px] cursor-pointer hover:text-gray-700"
                            >
                              {item.remarks}
                            </p>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-1 py-1 text-left w-24">
                        <BrandDropdown
                          rawMaterialId={item.rawMaterialId}
                          outletId={po?.outletId || po?.orgId}
                          subOutletId={selectedSubOutletId || undefined}
                          value={item.brandId}
                          savedBrandName={item.brandName}
                          onChange={(brandId, brand) => handleItemBrandChange(item.id, brandId, brand)}
                          readOnly={Boolean(item.isCompleted)}
                          className="!h-7 !py-1 !pl-2 !pr-7 !text-[11px]"
                        />
                      </td>
                      <td className="px-1 py-1 text-center w-9">
                        <span className="inline-block text-[10px] font-semibold text-gray-700 bg-gray-100 px-1 py-0.5 rounded whitespace-nowrap">
                          {item.uomName}
                        </span>
                      </td>
                      {/* Ordered Qty (Read-Only) */}
                      <td className="px-1 py-1 text-right w-11 whitespace-nowrap">
                        <span className="inline-flex items-center justify-center min-w-[22px] h-5.5 px-1 rounded bg-gray-50 border border-gray-200 text-xs font-bold text-gray-800">
                          {item.orderedQty}
                        </span>
                      </td>
                      {/* Received Qty (Total Received till now) */}
                      <td className="px-1 py-1 text-right w-11 whitespace-nowrap">
                        <span className="inline-flex items-center justify-center min-w-[22px] h-5.5 px-1 rounded bg-gray-50 border border-gray-200 text-xs font-bold text-gray-600">
                          {rowQtyMetricsMap.get(item.id)?.receivedTillNow ?? item.receivedQuantity}
                        </span>
                      </td>
                      {/* Remaining Qty (Ordered - Received) */}
                      <td className="px-1 py-1 text-center w-[68px] whitespace-nowrap">
                        {item.isCompleted ? (
                          <span className="text-gray-400 text-xs font-medium">—</span>
                        ) : (
                          <span className="inline-flex items-center justify-center min-w-[22px] h-5.5 px-1 rounded bg-blue-50/60 border border-blue-200 text-xs font-bold text-[#084E92]">
                            {rowQtyMetricsMap.get(item.id)?.remainingQty ??
                              Math.max(
                                0,
                                roundQty((Number(item.orderedQty) || 0) - (Number(item.receivedQuantity) || 0))
                              )}
                          </span>
                        )}
                      </td>
                      {/* Approved Qty (Editable / Completed) */}
                      <td className="px-1 py-1 text-right w-14 whitespace-nowrap">
                        {item.isCompleted ? (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1 py-0.5 rounded whitespace-nowrap">
                            <CheckCircle2 size={9} />
                            Completed
                          </span>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            max={Math.max(
                              0,
                              roundQty(
                                (rowQtyMetricsMap.get(item.id)?.remainingQty ??
                                  Math.max(
                                    0,
                                    roundQty((Number(item.orderedQty) || 0) - (Number(item.receivedQuantity) || 0))
                                  )) - (Number(item.returnQty) || 0)
                              )
                            )}
                            value={item.approvedQty}
                            onChange={(e) => handleApprovedQtyChange(item.id, e.target.value)}
                            className="w-11 h-5.5 border border-gray-200 rounded px-1 text-right font-bold text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 transition"
                          />
                        )}
                      </td>
                      {/* Batch No (Editable / Auto) */}
                      <td className="px-1 py-1 text-left w-14 whitespace-nowrap">
                        {item.isCompleted ? (
                          <span className="text-gray-400 text-xs font-medium">—</span>
                        ) : (
                          <input
                            type="text"
                            value={item.batchNo || ''}
                            onChange={(e) => handleBatchNoChange(item.id, e.target.value)}
                            placeholder="Auto"
                            title="Leave blank to auto-generate batch number from backend"
                            className="w-full min-w-0 h-5.5 border border-gray-200 rounded px-1 text-xs font-medium text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 transition placeholder:text-gray-400 placeholder:italic"
                          />
                        )}
                      </td>
                      {/* Best Before Date (Editable) */}
                      <td className="px-1 py-1 text-left w-[98px] whitespace-nowrap">
                        {item.isCompleted ? (
                          <span className="text-gray-400 text-xs font-medium">—</span>
                        ) : (
                          <input
                            type="date"
                            value={item.useByDate || ''}
                            onChange={(e) => handleUseByDateChange(item.id, e.target.value)}
                            min={getTodayInputDate()}
                            title="Best before / Use by date"
                            className="w-full min-w-0 h-5.5 border border-gray-200 rounded px-1 text-[11px] text-gray-800 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 transition"
                          />
                        )}
                      </td>
                      {/* Return Qty (Editable / Completed) */}
                      <td className="px-1 py-1 text-right w-11 whitespace-nowrap">
                        {item.isCompleted ? (
                          <span className="text-gray-400 text-xs font-medium">—</span>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            max={
                              rowQtyMetricsMap.get(item.id)?.remainingQty ??
                              Math.max(
                                0,
                                roundQty((Number(item.orderedQty) || 0) - (Number(item.receivedQuantity) || 0))
                              )
                            }
                            value={item.returnQty}
                            onChange={(e) => handleReturnQtyChange(item.id, e.target.value)}
                            className="w-9 h-5.5 border border-gray-200 rounded px-1 text-right font-bold text-xs text-gray-900 bg-white outline-none focus:border-[#084E92] focus:ring-1 focus:ring-[#084E92]/20 transition"
                          />
                        )}
                      </td>
                      {/* Return Status */}
                      <td className="px-1 py-1 text-left w-[78px]">
                        {item.isCompleted ? (
                          <span className="text-gray-400 text-xs pl-1">—</span>
                        ) : (
                          <select
                            value={item.returnReplacementStatus || 'RETURN_REQUESTED'}
                            onChange={(e) => handleReturnStatusChange(item.id, e.target.value)}
                            disabled={!Number(item.returnQty)}
                            className={`h-5.5 w-full border rounded px-0.5 text-[9px] font-semibold outline-none transition ${
                              Number(item.returnQty) > 0
                                ? 'border-amber-300 bg-amber-50/50 text-amber-900 cursor-pointer focus:border-[#084E92]'
                                : 'border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed'
                            }`}
                          >
                            <option value="RETURN_REQUESTED">Return</option>
                            <option value="RETURN_REPLACEMENT_REQUESTED">Return & Replace</option>
                          </select>
                        )}
                      </td>
                      {/* Close PO Checkbox */}
                      <td className="px-1 py-1 text-center w-14 whitespace-nowrap">
                        {item.isCompleted ? (
                          <span className="text-gray-400 text-xs font-medium">—</span>
                        ) : (
                          <label className="inline-flex items-center gap-1 cursor-pointer justify-center select-none" title="Close this PO line item">
                            <input
                              type="checkbox"
                              checked={Boolean(item.isPoDetailClosed)}
                              onChange={(e) => handleCloseItemChange(item.id, e.target.checked)}
                              className="w-3.5 h-3.5 rounded text-[#084E92] focus:ring-[#084E92] border-gray-300 cursor-pointer accent-[#084E92]"
                            />
                            {item.isPoDetailClosed && (
                              <span className="text-[9px] font-bold text-red-600 bg-red-50 border border-red-200 px-1 py-0.2 rounded">
                                Closed
                              </span>
                            )}
                          </label>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-3 mt-5">
          <button
            type="button"
            onClick={() => navigate('/inventory/generate-grn')}
            disabled={generating}
            className="px-5 py-2.5 rounded-lg border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition cursor-pointer bg-white disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleGenerateGRN}
            disabled={generating || !canAdd}
            title={!canAdd ? 'You do not have permission to generate GRN' : 'Generate GRN'}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-white bg-[#084E92] text-sm font-semibold border-0 cursor-pointer hover:bg-[#073e77] transition disabled:opacity-60 shadow-sm"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating GRN...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Generate GRN
              </>
            )}
          </button>
        </div>
      </div>
    </Container>
  );
};

export default GenerateGRNDetail;
