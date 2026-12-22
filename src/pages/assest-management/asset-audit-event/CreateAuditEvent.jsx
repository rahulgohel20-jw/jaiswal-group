import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
    Loader2,
    Play,
    Pause,
    CheckCircle2,
    Ban,
    ArrowLeft,
    ScanLine,
    Plus,
    AlertTriangle,
    CalendarClock,
    Save,
    Camera,
    CameraOff,
    SwitchCamera,
    Flashlight,
    Keyboard,
    FilePlus2,
    Send,
    MapPin,
    UserCheck,
    X,
    XCircle,
    MessageSquare,
    ShieldAlert,
    SlidersHorizontal,
    ChevronDown,
    ChevronUp,
    Info,
} from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Container } from "@/components/common/container";
import { PageHeader } from "@/components/common/PageHeader";
import { PageErrorAlert } from "@/components/common/PageErrorAlert";
import { AccessDenied } from "@/components/common/AccessDenied";
import SearchableSelect from "../../../utils/SearchableSelect";
import { useOrgScope } from "@/hooks/useOrgScope";
import { usePagePermissions } from "@/utils/permissions";
import { getUserIdFromToken } from "@/utils/auth";
import { getApiErrorMessage, notify } from "@/utils/toast";
import {
    getAllSubOutletsByOrganization,
    getAllSubLocationsByOrganizationId,
    getAssetUnitLocationsByOrganization,
    getAllDepartmentMaster,
    getHrmsUsersPaginated,
    createAssetAuditEvent,
    scanAssetAuditQr,
    manualScanAssetAudit,
    reconcileAssetAudit,
    deleteAssetAuditDiscrepancy,
    submitAssetAudit,
    approveAssetAudit,
    rejectAssetAudit,
    updateAssetAuditStatus,
    getScanReportById,
    updateAssetAuditEvent,
} from "../../../services/apiServices";
import {
    AUDIT_STATUS_CONFIG,
    DISCREPANCY_STATUS_OPTIONS,
    fetchAuditUserMap,
    fetchUnscannedAssetsForEvent,
    resolveAuditUserName,
} from "./auditEventHelpers";
import AuditAssetsBreakdown from "./AuditAssetsBreakdown";

const extractArray = (res) => {
    if (!res) return [];
    const raw = res?.data?.data ?? res?.data;
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.content)) return raw.content;
    if (Array.isArray(res?.data?.content)) return res.data.content;
    if (Array.isArray(res?.data)) return res.data;
    return [];
};

/**
 * Parses "DD/MM/YYYY hh:mm:ss A" into a standard Date object
 */
const parseAuditDateTime = (dateTimeStr) => {
    if (!dateTimeStr) return null;
    const parts = dateTimeStr.trim().split(" ");
    if (parts.length < 2) return new Date(dateTimeStr);

    const [day, month, year] = parts[0].split("/").map(Number);
    const timeParts = parts[1].split(":").map(Number);
    let hours = timeParts[0];
    const minutes = timeParts[1] || 0;
    const seconds = timeParts[2] || 0;
    const modifier = parts[2]?.toUpperCase();

    if (modifier === "PM" && hours < 12) hours += 12;
    if (modifier === "AM" && hours === 12) hours = 0;

    return new Date(year, month - 1, day, hours, minutes, seconds);
};

const formatToAuditDateTime = (dateStr, timeSuffix) => {
    if (!dateStr) return "";
    const [year, month, day] = dateStr.split("-");
    return `${day}/${month}/${year} ${timeSuffix}`;
};

const convertToInputDateFormat = (dateTimeStr) => {
    if (!dateTimeStr) return "";
    const parsed = parseAuditDateTime(dateTimeStr);
    if (!parsed || isNaN(parsed.getTime())) return "";
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
};

const getTodayDateString = () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
};

const CreateAuditEvent = () => {
    const navigate = useNavigate();
    const { id: routeEventId } = useParams();
    const [searchParams] = useSearchParams();
    const { canView, canAdd, canApprove, isAdmin } = usePagePermissions("Asset Audit Event");
    const approvalPerms = usePagePermissions(["Asset Audit Approval", "Approve Asset Audit"]);
    const canApproveAudit = Boolean(
        isAdmin ||
        canApprove ||
        approvalPerms.canView ||
        approvalPerms.canAdd ||
        approvalPerms.canEdit ||
        approvalPerms.canApprove
    );
    const currentUserId = useMemo(() => Number(getUserIdFromToken() || 0) || 1, []);

    const {
        loading: orgScopeLoading,
        showUnitDropdown,
        effectiveOutletId,
        isOutletUser,
        units: scopeUnits,
        selfOrg,
    } = useOrgScope();

    // Organization Cascading State
    const [outletId, setOutletId] = useState("");
    const [subOutletId, setSubOutletId] = useState("");
    const [unitLocationId, setUnitLocationId] = useState("");
    const [subLocationId, setSubLocationId] = useState("");

    // Options State
    const [subOutlets, setSubOutlets] = useState([]);
    const [unitLocations, setUnitLocations] = useState([]);
    const [subLocations, setSubLocations] = useState([]);
    const [loadingLocations, setLoadingLocations] = useState(false);

    const todayDate = getTodayDateString();

    // Form Fields
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [rawStartDateTime, setRawStartDateTime] = useState("");
    const [rawEndDateTime, setRawEndDateTime] = useState("");
    const [remarks, setRemarks] = useState("");

    // Lifecycle States
    const [auditEventId, setAuditEventId] = useState(routeEventId ? Number(routeEventId) : null);
    const [eventCode, setEventCode] = useState("");
    const [auditStatus, setAuditStatus] = useState(routeEventId ? "NOT_STARTED" : "UNCREATED");
    const [savingAction, setSavingAction] = useState(false);
    const [updatingDate, setUpdatingDate] = useState(false);
    const [error, setError] = useState(null);

    // Scanned Report & Aggregated Asset Details State
    const [assetDetails, setAssetDetails] = useState([]);
    const [reportMeta, setReportMeta] = useState(null);
    const [userNameMap, setUserNameMap] = useState({});

    // Remaining (Unscanned) Assets & Reconciliation Totals State
    const [unscannedAssets, setUnscannedAssets] = useState([]);
    const [totalUnscannedAssets, setTotalUnscannedAssets] = useState(0);
    const [totalUnscannedItems, setTotalUnscannedItems] = useState(0);
    const [totalReconciledQty, setTotalReconciledQty] = useState(0);
    const [totalUnaccountedQty, setTotalUnaccountedQty] = useState(0);
    const [readyForSubmission, setReadyForSubmission] = useState(false);
    const [loadingUnscanned, setLoadingUnscanned] = useState(false);
    const [unscannedError, setUnscannedError] = useState("");

    // Scan Context (Location, Custodian, Remarks)
    const [observedLocationId, setObservedLocationId] = useState("");
    const [custodianType, setCustodianType] = useState(""); // '' | 'USER' | 'DEPT'
    const [custodianValue, setCustodianValue] = useState("");
    const [scanRemarks, setScanRemarks] = useState("");
    const [departments, setDepartments] = useState([]);
    const [loadingDepartments, setLoadingDepartments] = useState(false);
    const [hrmsUsers, setHrmsUsers] = useState([]);
    const [loadingUsers, setLoadingUsers] = useState(false);
    const [showScanOptions, setShowScanOptions] = useState(false);
    const [lastScannedSummary, setLastScannedSummary] = useState(null);

    // Manual Scan Entry Modal State
    const [manualModal, setManualModal] = useState({
        isOpen: false,
        assetId: "",
        qty: "1",
        uuid: "",
        observedLocationId: "",
        custodianType: "",
        custodianValue: "",
        remarks: "",
        saving: false,
        error: "",
    });

    // Reconciliation Classify Modal State
    const [classifyModal, setClassifyModal] = useState({
        isOpen: false,
        item: null,
        discrepancyStatus: "MISSING",
        qty: "1",
        uuid: "",
        remarks: "",
        saving: false,
        error: "",
    });
    const [deletingDiscrepancyId, setDeletingDiscrepancyId] = useState(null);

    // Submit for Approval Modal State
    const [submitModal, setSubmitModal] = useState({
        isOpen: false,
        comment: "",
        saving: false,
    });

    // Cancel Confirmation Modal State
    const [cancelModal, setCancelModal] = useState({
        isOpen: false,
        remarks: "",
        saving: false,
    });

    // Supervisor Decision State (when viewing a PENDING_APPROVAL event here)
    const [decisionComment, setDecisionComment] = useState("");
    const [submittingDecision, setSubmittingDecision] = useState(false);

    // Scanner Controls
    const [scanMessage, setScanMessage] = useState("");
    const [gunInput, setGunInput] = useState("");
    const [isScanning, setIsScanning] = useState(false);

    // Live Camera State
    const [isCameraActive, setIsCameraActive] = useState(false);
    const [cameraDevices, setCameraDevices] = useState([]);
    const [selectedCameraId, setSelectedCameraId] = useState("");
    const [cameraInitializing, setCameraInitializing] = useState(false);
    const [torchAvailable, setTorchAvailable] = useState(false);
    const [isTorchOn, setIsTorchOn] = useState(false);

    // Hardware & Scanner Refs
    const isProcessingRef = useRef(false);
    const lastScannedCodeRef = useRef("");
    const lastScanTimestampRef = useRef(0);
    const debounceTimerRef = useRef(null);
    const gunInputRef = useRef(null);
    const endDateInputRef = useRef(null);

    // Camera Lifecycle Refs
    const html5QrCodeRef = useRef(null);
    const isStartingCameraRef = useRef(false);
    const isStoppingCameraRef = useRef(false);
    const activeTrackRef = useRef(null);
    const cameraSessionIdRef = useRef(0);

    const playBeep = () => {
        try {
            const AudioContextClass = window.AudioContext;
            if (!AudioContextClass) return;
            const audioCtx = new AudioContextClass();
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.frequency.value = 950;
            gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.12);
        } catch {
            // AudioContext unavailable
        }
    };

    // Expiry calculation based on end date
    const isAuditExpired = useMemo(() => {
        if (!rawEndDateTime && !endDate) return false;
        const end = rawEndDateTime ? parseAuditDateTime(rawEndDateTime) : new Date(`${endDate}T23:59:59`);
        return end && !isNaN(end.getTime()) ? new Date() > end : false;
    }, [rawEndDateTime, endDate]);

    const isTerminalState = auditStatus === "COMPLETED" || auditStatus === "CANCELLED";
    const isPendingApproval = auditStatus === "PENDING_APPROVAL";
    const canExecuteAudit = auditStatus === "STARTED" && !isAuditExpired;

    const scannedUuidsSet = useMemo(() => {
        const set = new Set();
        (assetDetails || []).forEach((asset) => {
            (asset?.subDetails || []).forEach((sub) => {
                if (sub?.uuid) {
                    set.add(String(sub.uuid).trim().toLowerCase());
                }
            });
        });
        return set;
    }, [assetDetails]);

    const outletOptions = useMemo(() => {
        let list = Array.isArray(scopeUnits) ? scopeUnits : [];
        list = list.filter((u) => u?.id != null && String(u.id).toUpperCase() !== "ALL");
        if (list.length === 0 && selfOrg?.id) list = [selfOrg];

        return list.map((unit) => {
            const name = unit.companyNameEnglish || unit.companyName || unit.name || `Outlet #${unit.id}`;
            const code = unit.companyCode || unit.code || "";
            return {
                value: String(unit.id),
                label: code ? `${name} (${code})` : name,
            };
        });
    }, [scopeUnits, selfOrg]);

    // Initial Scope Setting
    useEffect(() => {
        if (orgScopeLoading || auditEventId) return;
        if (isOutletUser && !showUnitDropdown && effectiveOutletId) {
            setOutletId(String(effectiveOutletId));
        } else {
            setOutletId("");
            setSubOutletId("");
            setUnitLocationId("");
            setSubLocationId("");
        }
    }, [orgScopeLoading, isOutletUser, showUnitDropdown, effectiveOutletId, auditEventId]);

    // Load Sub Outlets
    useEffect(() => {
        if (!outletId || outletId === "0" || (showUnitDropdown && !outletId)) {
            setSubOutlets([]);
            setSubOutletId("");
            return;
        }

        let isMounted = true;
        const fetchSubOutlets = async () => {
            try {
                const res = await getAllSubOutletsByOrganization(outletId);
                if (isMounted) setSubOutlets(extractArray(res));
            } catch (err) {
                if (isMounted) setSubOutlets([]);
            }
        };
        fetchSubOutlets();
        return () => { isMounted = false; };
    }, [outletId, showUnitDropdown]);

    // Load Unit Locations & Sub Locations
    useEffect(() => {
        if (!outletId || outletId === "0" || (showUnitDropdown && !outletId)) {
            setUnitLocations([]);
            setSubLocations([]);
            setUnitLocationId("");
            setSubLocationId("");
            return;
        }

        let isMounted = true;
        const fetchLocations = async () => {
            try {
                setLoadingLocations(true);
                const [unitLocRes, subLocRes] = await Promise.all([
                    getAssetUnitLocationsByOrganization(outletId),
                    getAllSubLocationsByOrganizationId(outletId),
                ]);

                if (!isMounted) return;
                setUnitLocations(extractArray(unitLocRes));

                let subList = extractArray(subLocRes);
                if (subOutletId) {
                    subList = subList.filter(
                        (loc) => String(loc.subOutletId || loc.subUnitId) === String(subOutletId)
                    );
                }
                setSubLocations(subList);
            } catch (err) {
                if (isMounted) {
                    setUnitLocations([]);
                    setSubLocations([]);
                }
            } finally {
                if (isMounted) setLoadingLocations(false);
            }
        };
        fetchLocations();
        return () => { isMounted = false; };
    }, [outletId, subOutletId, showUnitDropdown]);

    // Keep observedLocationId synced to the event's location when event is location-specific
    useEffect(() => {
        if (unitLocationId) {
            setObservedLocationId(String(unitLocationId));
        }
    }, [unitLocationId]);

    const activeCustodianType = custodianType || manualModal.custodianType;

    // Fetch Departments when Custodian Type is DEPT (in scan bar or manual modal)
    useEffect(() => {
        if (activeCustodianType !== "DEPT" || departments.length > 0) return;
        let cancelled = false;
        const fetchDepts = async () => {
            try {
                setLoadingDepartments(true);
                const res = await getAllDepartmentMaster();
                const raw = res?.data?.data ?? res?.data;
                const list = Array.isArray(raw?.["Department Details"])
                    ? raw["Department Details"]
                    : Array.isArray(raw?.departmentDetails)
                        ? raw.departmentDetails
                        : Array.isArray(raw)
                            ? raw
                            : Array.isArray(raw?.content)
                                ? raw.content
                                : [];
                if (!cancelled) {
                    setDepartments(list.filter((d) => d?.active !== false && d?.isActive !== false));
                }
            } catch {
                if (!cancelled) setDepartments([]);
            } finally {
                if (!cancelled) setLoadingDepartments(false);
            }
        };
        fetchDepts();
        return () => { cancelled = true; };
    }, [activeCustodianType, departments.length]);

    // Fetch HRMS Users when Custodian Type is USER
    const fetchCustodianUsers = useCallback(async (search = "") => {
        if (!outletId) return;
        try {
            setLoadingUsers(true);
            const params = {
                page: 0,
                pageSize: 100,
                size: 100,
                outletId: Number(outletId),
            };
            if (search && search.trim()) {
                params.search = search.trim();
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
            setHrmsUsers(content);
        } catch {
            setHrmsUsers([]);
        } finally {
            setLoadingUsers(false);
        }
    }, [outletId]);

    useEffect(() => {
        if (activeCustodianType === "USER" && outletId && hrmsUsers.length === 0) {
            fetchCustodianUsers("");
        }
    }, [activeCustodianType, outletId, hrmsUsers.length, fetchCustodianUsers]);

    const loadUnscannedAssets = useCallback(async (eventId) => {
        const resolvedEventId = Number(eventId);
        if (!resolvedEventId) return;
        try {
            setLoadingUnscanned(true);
            setUnscannedError("");
            const result = await fetchUnscannedAssetsForEvent(resolvedEventId);
            setUnscannedAssets(result.items);
            setTotalUnscannedAssets(result.totalAssets);
            setTotalUnscannedItems(result.totalItems);
            setTotalReconciledQty(result.totalReconciledQty);
            setTotalUnaccountedQty(result.totalUnaccountedQty);
            setReadyForSubmission(result.readyForSubmission);
        } catch (err) {
            setUnscannedError(getApiErrorMessage(err, "Failed to load remaining assets."));
            setUnscannedAssets([]);
            setTotalUnscannedAssets(0);
            setTotalUnscannedItems(0);
            setTotalReconciledQty(0);
            setTotalUnaccountedQty(0);
            setReadyForSubmission(false);
        } finally {
            setLoadingUnscanned(false);
        }
    }, []);

    // Function to reload full audit report state
    const fetchLatestReport = useCallback(async (eventId) => {
        if (!eventId) return;
        try {
            const res = await getScanReportById(eventId);
            const reportData = res?.data?.data || res?.data;

            if (reportData) {
                const resolvedEventId = Number(reportData.auditEventId || reportData.id || eventId);

                setReportMeta(reportData);
                fetchAuditUserMap([
                    reportData.submittedBy,
                    reportData.approvedBy,
                    reportData.rejectedBy,
                    reportData.assignedApproverId,
                ])
                    .then(setUserNameMap)
                    .catch(() => {});
                setAuditEventId(resolvedEventId);
                setEventCode(reportData.eventCode || "");
                if (reportData.organizationId) {
                    setOutletId(String(reportData.organizationId));
                }
                setSubOutletId(String(reportData.subOutletId || ""));
                const evLocId = String(reportData.assetUnitLocationId || "");
                setUnitLocationId(evLocId);
                if (evLocId) {
                    setObservedLocationId(evLocId);
                }
                setSubLocationId(String(reportData.assetSubLocationId || ""));
                setRemarks(reportData.remarks || "");
                setAuditStatus(reportData.status || "NOT_STARTED");

                if (Array.isArray(reportData.assetDetails)) {
                    setAssetDetails(reportData.assetDetails);
                }

                if (reportData.auditStartDateTime) {
                    setRawStartDateTime(reportData.auditStartDateTime);
                    setStartDate(convertToInputDateFormat(reportData.auditStartDateTime));
                }
                if (reportData.auditEndDateTime) {
                    setRawEndDateTime(reportData.auditEndDateTime);
                    setEndDate(convertToInputDateFormat(reportData.auditEndDateTime));
                }

                loadUnscannedAssets(resolvedEventId);
            }
        } catch (err) {
            setError("Failed to fetch audit report details.");
        }
    }, [loadUnscannedAssets]);

    // Initial load when opening existing audit event
    useEffect(() => {
        if (!routeEventId) return;
        fetchLatestReport(routeEventId);

        if (searchParams.get("mode") === "edit-date") {
            setTimeout(() => {
                if (endDateInputRef.current && !endDateInputRef.current.disabled) {
                    endDateInputRef.current.focus();
                }
            }, 300);
        }
    }, [routeEventId, searchParams, fetchLatestReport]);

    // Auto focus scanner input when audit is active & no modals are open
    useEffect(() => {
        if (
            auditStatus === "STARTED" &&
            !isAuditExpired &&
            !isCameraActive &&
            !manualModal.isOpen &&
            !classifyModal.isOpen &&
            !submitModal.isOpen &&
            !cancelModal.isOpen
        ) {
            gunInputRef.current?.focus();
        }
    }, [
        auditStatus,
        isAuditExpired,
        isCameraActive,
        manualModal.isOpen,
        classifyModal.isOpen,
        submitModal.isOpen,
        cancelModal.isOpen,
    ]);

    const applyScanMismatchFeedback = useCallback((res, fallbackUuid = "", mode = "QR_SCAN", assetLabel = "") => {
        const data = res?.data?.data ?? res?.data ?? {};
        const locMismatch = Boolean(data?.locationMismatch);
        const custMismatch = Boolean(data?.custodianMismatch);

        setLastScannedSummary({
            uuid: data?.uuid || fallbackUuid || "",
            itemName: data?.itemName || data?.assetName || assetLabel || "",
            assetCode: data?.assetCode || "",
            scanMode: data?.scanMode || mode,
            observedLocationName: data?.observedLocationName || "",
            expectedLocationNames: Array.isArray(data?.expectedLocationNames)
                ? data.expectedLocationNames
                : [],
            locationMismatch: locMismatch,
            observedCustodianType: data?.observedCustodianType || "",
            observedCustodianName: data?.observedCustodianName || "",
            expectedCustodians: Array.isArray(data?.expectedCustodians)
                ? data.expectedCustodians
                : [],
            custodianMismatch: custMismatch,
            remarks: data?.remarks || "",
        });

        if (locMismatch || custMismatch) {
            const parts = [];
            if (locMismatch) parts.push("location");
            if (custMismatch) parts.push("custodian");
            notify.warning(
                `Scan saved with ${parts.join(" & ")} mismatch against assignment.`,
                { id: `scan-mismatch-${fallbackUuid || Date.now()}` }
            );
        }
    }, []);

    // Unified QR & Barcode Processing Handler (Invoked by Camera, Gun & Input)
    const handleProcessScan = useCallback(async (rawUuid) => {
        const trimmedUuid = (rawUuid || "").trim();
        if (!trimmedUuid || isProcessingRef.current || !auditEventId || auditStatus !== "STARTED") {
            return;
        }

        if (isAuditExpired) {
            notify.warning("Audit window has elapsed. Extend the end date before scanning.");
            return;
        }

        if (custodianType && !custodianValue) {
            notify.warning("Please select the Custodian user/department or clear Custodian Type.");
            return;
        }

        // Prevent rapid repeated scan spam on identical code (2.5s cooldown threshold)
        const now = Date.now();
        if (trimmedUuid === lastScannedCodeRef.current && now - lastScanTimestampRef.current < 2500) {
            return;
        }

        // Cancel any pending text debounce timer
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }

        // Block re-scanning items that have already been audited in this event
        if (scannedUuidsSet.has(trimmedUuid.toLowerCase())) {
            lastScannedCodeRef.current = trimmedUuid;
            lastScanTimestampRef.current = now;
            setScanMessage(`Already audited: ${trimmedUuid} (re-scan blocked)`);
            setGunInput("");
            notify.warning(
                `Item "${trimmedUuid}" has already been audited in this event.`,
                { id: `already-audited-${trimmedUuid.toLowerCase()}` }
            );
            if (!isCameraActive) {
                gunInputRef.current?.focus();
            }
            return;
        }

        isProcessingRef.current = true;
        setIsScanning(true);
        lastScannedCodeRef.current = trimmedUuid;
        lastScanTimestampRef.current = now;
        setScanMessage(`Scanning QR: ${trimmedUuid}...`);

        try {
            const effectiveLocId = Number(observedLocationId || unitLocationId || 0);
            const payload = {
                auditEventId: Number(auditEventId),
                uuid: trimmedUuid,
                organizationId: Number(outletId) || 0,
                subOutletId: Number(subOutletId) || 0,
                ...(effectiveLocId > 0 && {
                    observedLocationId: effectiveLocId,
                    assetUnitLocationId: effectiveLocId,
                }),
                assetSubLocationId: Number(subLocationId) || 0,
                ...(custodianType && custodianValue
                    ? {
                        custodianType,
                        custodianValue: Number(custodianValue),
                      }
                    : {}),
                ...(scanRemarks.trim() ? { remarks: scanRemarks.trim() } : {}),
                scanBy: currentUserId,
            };

            const res = await scanAssetAuditQr(payload);
            playBeep();
            applyScanMismatchFeedback(res, trimmedUuid, "QR_SCAN");
            setScanMessage(`Logged asset: ${trimmedUuid}`);
            setGunInput("");

            // Re-fetch report & remaining unscanned assets after each successful scan
            await fetchLatestReport(auditEventId);
        } catch (err) {
            const errMsg = getApiErrorMessage(err, "Scan rejected");
            setScanMessage(`Scan rejected for ${trimmedUuid}: ${errMsg}`);
            setGunInput("");
            if (/already|duplicate|audited|scanned/i.test(errMsg)) {
                fetchLatestReport(auditEventId);
            }
        } finally {
            setTimeout(() => {
                isProcessingRef.current = false;
                setIsScanning(false);
                if (!isCameraActive && !manualModal.isOpen) {
                    gunInputRef.current?.focus();
                }
            }, 450);
        }
    }, [
        auditEventId,
        auditStatus,
        outletId,
        subOutletId,
        unitLocationId,
        observedLocationId,
        subLocationId,
        custodianType,
        custodianValue,
        scanRemarks,
        currentUserId,
        isAuditExpired,
        isCameraActive,
        manualModal.isOpen,
        scannedUuidsSet,
        applyScanMismatchFeedback,
        fetchLatestReport,
    ]);

    // Input change and auto-trigger on complete UUID
    const onInputChange = (e) => {
        const value = e.target.value;
        setGunInput(value);

        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
        }

        if (value.trim().length >= 36) {
            debounceTimerRef.current = setTimeout(() => {
                handleProcessScan(value);
            }, 350);
        }
    };

    // Stop Camera Stream Utility (Explicitly releases tracks & resets torch)
    const stopCamera = useCallback(async () => {
        if (isStoppingCameraRef.current) return;
        isStoppingCameraRef.current = true;

        try {
            // 1. Force hardware torch off before killing tracks
            if (activeTrackRef.current) {
                try {
                    await activeTrackRef.current.applyConstraints({
                        advanced: [{ torch: false }],
                    });
                } catch {
                    // Ignored if track is already closing or unsupported
                }
            }

            // 2. Stop html5QrCode scanner instance
            if (html5QrCodeRef.current) {
                if (html5QrCodeRef.current.isScanning) {
                    await html5QrCodeRef.current.stop();
                }
                await html5QrCodeRef.current.clear();
            }

            // 3. Explicitly kill video track at browser MediaStreamTrack level
            if (activeTrackRef.current) {
                activeTrackRef.current.stop();
                activeTrackRef.current = null;
            }
        } catch {
            // Handled cleanup error
        } finally {
            html5QrCodeRef.current = null;
            isStartingCameraRef.current = false;
            isStoppingCameraRef.current = false;
            setIsTorchOn(false);
            setTorchAvailable(false);
            setCameraInitializing(false);
        }
    }, []);

    // Start Camera Stream Utility
    const startCamera = useCallback(async (cameraId = null) => {
        if (isStartingCameraRef.current || isTerminalState || auditStatus !== "STARTED" || isAuditExpired) {
            return;
        }

        isStartingCameraRef.current = true;
        setCameraInitializing(true);

        try {
            await stopCamera();

            // Session ID set AFTER stopCamera finishes so it doesn't self-cancel
            const currentSession = ++cameraSessionIdRef.current;

            // Give React 1 tick to ensure DOM container #asset-audit-qr-reader is rendered
            await new Promise((r) => setTimeout(r, 60));

            const container = document.getElementById("asset-audit-qr-reader");
            if (!container || currentSession !== cameraSessionIdRef.current) {
                return;
            }

            const devices = await Html5Qrcode.getCameras();
            if (Array.isArray(devices) && devices.length > 0) {
                setCameraDevices(devices);
            }

            const qrCodeScanner = new Html5Qrcode("asset-audit-qr-reader", {
                formatsToSupport: [
                    Html5QrcodeSupportedFormats.QR_CODE,
                    Html5QrcodeSupportedFormats.CODE_128,
                    Html5QrcodeSupportedFormats.EAN_13,
                    Html5QrcodeSupportedFormats.DATA_MATRIX,
                ],
                verbose: false,
            });

            html5QrCodeRef.current = qrCodeScanner;

            const cameraConfig = cameraId
                ? { deviceId: { exact: cameraId } }
                : { facingMode: "environment" };

            const config = {
                fps: 10,
                qrbox: (viewfinderWidth, viewfinderHeight) => {
                    const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
                    const qrboxEdge = Math.floor(minEdge * 0.72);
                    return { width: qrboxEdge, height: qrboxEdge };
                },
                aspectRatio: 1.0,
            };

            await qrCodeScanner.start(
                cameraConfig,
                config,
                (decodedText) => {
                    handleProcessScan(decodedText);
                },
                () => { }
            );

            // Abort if camera mode was closed during start()
            if (currentSession !== cameraSessionIdRef.current) {
                await stopCamera();
                return;
            }

            // Cache active video track for explicit torch & shutdown control
            try {
                const capabilities = qrCodeScanner.getRunningTrackCapabilities();
                if (capabilities && capabilities.torch) {
                    setTorchAvailable(true);
                }
                const videoEl = document.querySelector("#asset-audit-qr-reader video");
                if (videoEl && videoEl.srcObject) {
                    const tracks = videoEl.srcObject.getVideoTracks();
                    if (tracks && tracks.length > 0) {
                        activeTrackRef.current = tracks[0];
                    }
                }
            } catch {
                setTorchAvailable(false);
            }
        } catch (err) {
            notify.error(err, "Unable to access camera. Check browser permissions or use scanner gun.");
            setIsCameraActive(false);
            await stopCamera();
        } finally {
            isStartingCameraRef.current = false;
            setCameraInitializing(false);
        }
    }, [isTerminalState, auditStatus, isAuditExpired, stopCamera, handleProcessScan]);

    // Handle toggling the torch / flashlight
    const handleToggleTorch = async () => {
        if (!html5QrCodeRef.current || !torchAvailable) return;
        try {
            const nextState = !isTorchOn;
            await html5QrCodeRef.current.applyVideoConstraints({
                advanced: [{ torch: nextState }],
            });
            setIsTorchOn(nextState);
        } catch {
            notify.error("Flashlight control is not supported on this device.");
        }
    };

    // Cycle camera lens (switch front/back or next device)
    const handleSwitchCamera = async () => {
        if (cameraDevices.length <= 1) return;
        const currentIndex = cameraDevices.findIndex((d) => d.id === selectedCameraId);
        const nextIndex = (currentIndex + 1) % cameraDevices.length;
        const nextCameraId = cameraDevices[nextIndex].id;
        setSelectedCameraId(nextCameraId);
        await startCamera(nextCameraId);
    };

    // Handle camera active state transitions
    useEffect(() => {
        if (isCameraActive && auditStatus === "STARTED" && !manualModal.isOpen && !isAuditExpired) {
            startCamera(selectedCameraId || null);
        } else {
            stopCamera();
        }

        return () => {
            stopCamera();
        };
    }, [isCameraActive, auditStatus, manualModal.isOpen, isAuditExpired, selectedCameraId, startCamera, stopCamera]);

    // Safety cleanup on unmount
    useEffect(() => {
        return () => {
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
            stopCamera();
        };
    }, [stopCamera]);

    // Global KeyDown listener for hardware barcode guns and auto-focus (only when no modals are open)
    useEffect(() => {
        if (
            auditStatus !== "STARTED" ||
            isAuditExpired ||
            manualModal.isOpen ||
            classifyModal.isOpen ||
            submitModal.isOpen ||
            cancelModal.isOpen
        ) {
            return;
        }

        const handleGlobalKeyDown = (e) => {
            if (
                e.target !== gunInputRef.current &&
                (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")
            ) {
                return;
            }

            if (e.ctrlKey || e.metaKey || e.altKey) {
                return;
            }

            if (
                e.key === "Shift" ||
                e.key === "Control" ||
                e.key === "Alt" ||
                e.key === "Meta" ||
                e.key === "Tab" ||
                e.key === "Escape"
            ) {
                return;
            }

            if (!isCameraActive && document.activeElement !== gunInputRef.current) {
                gunInputRef.current?.focus();
                if (e.key.length === 1) {
                    setGunInput((prev) => prev + e.key);
                }
            }
        };

        const handleGlobalPaste = (e) => {
            if (
                e.target !== gunInputRef.current &&
                (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")
            ) {
                return;
            }

            const pastedData = (e.clipboardData || window.clipboardData).getData("text");
            if (pastedData) {
                e.preventDefault();
                const sanitized = pastedData.trim();
                setGunInput(sanitized);
                handleProcessScan(sanitized);
            }
        };

        window.addEventListener("keydown", handleGlobalKeyDown);
        window.addEventListener("paste", handleGlobalPaste);

        return () => {
            window.removeEventListener("keydown", handleGlobalKeyDown);
            window.removeEventListener("paste", handleGlobalPaste);
        };
    }, [
        auditStatus,
        isAuditExpired,
        manualModal.isOpen,
        classifyModal.isOpen,
        submitModal.isOpen,
        cancelModal.isOpen,
        isCameraActive,
        handleProcessScan,
    ]);

    // Phase 1: Handle Event Creation
    const handleCreateEvent = async () => {
        if (!outletId) {
            notify.warning("Please select a Unit");
            return;
        }
        if (!startDate || !endDate) {
            notify.warning("Please select Start and End dates");
            return;
        }
        if (startDate < todayDate) {
            notify.warning("Start date cannot be earlier than current date");
            return;
        }
        if (new Date(endDate) < new Date(startDate)) {
            notify.warning("End date cannot be earlier than start date");
            return;
        }

        setSavingAction(true);

        const formattedStart = formatToAuditDateTime(startDate, "12:00:00 AM");
        const formattedEnd = formatToAuditDateTime(endDate, "11:59:59 PM");

        const payload = {
            organizationId: Number(outletId),
            subOutletId: Number(subOutletId) || 0,
            assetUnitLocationId: Number(unitLocationId) || 0,
            assetSubLocationId: Number(subLocationId) || 0,
            auditStartDateTime: formattedStart,
            auditEndDateTime: formattedEnd,
            createdBy: currentUserId,
            remarks: remarks.trim(),
        };

        try {
            const res = await createAssetAuditEvent(payload);
            const newId = res?.data?.data?.id || res?.data?.id || res?.data?.auditEventId;

            if (!newId) throw new Error("Missing auditEventId in response");

            const createdEventId = Number(newId);
            setAuditEventId(createdEventId);
            setRawStartDateTime(formattedStart);
            setRawEndDateTime(formattedEnd);
            setAuditStatus("NOT_STARTED");

            fetchLatestReport(createdEventId);
        } catch (err) {
            if (!err?.isHandled) {
                notify.error(err, "Failed to create audit event.");
            }
        } finally {
            setSavingAction(false);
        }
    };

    // Phase: Update Event Setup / Schedule / Remarks via PUT /asset-audit/update?id={id}
    // Allowed in NOT_STARTED (org/location + dates/remarks) and STARTED / PAUSED / PENDING_APPROVAL (dates/remarks/approver)
    const handleUpdateEndDate = async () => {
        if (!auditEventId || !outletId || !startDate || !endDate) {
            if (!outletId) notify.warning("Please select a Unit.");
            return;
        }
        if (!["NOT_STARTED", "STARTED", "PAUSED", "PENDING_APPROVAL"].includes(auditStatus)) {
            return;
        }

        const existingStartDate = convertToInputDateFormat(rawStartDateTime);
        if (startDate !== existingStartDate && startDate < todayDate) {
            notify.warning("Start date cannot be earlier than current date");
            return;
        }
        if (new Date(endDate) < new Date(startDate)) {
            notify.warning("End date cannot be earlier than start date");
            return;
        }

        setUpdatingDate(true);

        const formattedEnd = formatToAuditDateTime(endDate, "11:59:59 PM");
        const formattedStart = formatToAuditDateTime(startDate, "12:00:00 AM");

        const updatePayload = {
            organizationId: Number(outletId) || 0,
            subOutletId: Number(subOutletId) || 0,
            assetUnitLocationId: Number(unitLocationId) || 0,
            assetSubLocationId: Number(subLocationId) || 0,
            auditStartDateTime: formattedStart,
            auditEndDateTime: formattedEnd,
            createdBy: currentUserId,
            remarks: remarks.trim(),
            ...(reportMeta?.assignedApproverId
                ? { assignedApproverId: Number(reportMeta.assignedApproverId) }
                : {}),
        };

        try {
            await updateAssetAuditEvent(auditEventId, updatePayload);
            setRawStartDateTime(formattedStart);
            setRawEndDateTime(formattedEnd);
            await fetchLatestReport(auditEventId);
        } catch (err) {
            if (!err?.isHandled) {
                notify.error(err, "Failed to update audit event details.");
            }
        } finally {
            setUpdatingDate(false);
        }
    };

    // Status Lifecycle Transition
    const handleStatusTransition = async (nextStatus, customRemarks = "") => {
        if (!auditEventId) return;

        if (nextStatus === "COMPLETED") {
            notify.warning("Audits must be submitted for supervisor approval before closing.");
            return;
        }

        if (nextStatus === "STARTED" && isAuditExpired) {
            notify.warning("Cannot start or resume an expired audit. Please extend the end date first.");
            return;
        }

        setSavingAction(true);
        try {
            await updateAssetAuditStatus(auditEventId, {
                status: nextStatus,
                remarks: customRemarks || `Audit status set to ${nextStatus}`,
                updatedBy: currentUserId,
            });

            setAuditStatus(nextStatus);

            if (nextStatus === "STARTED") {
                await fetchLatestReport(auditEventId);
            } else if (nextStatus === "PAUSED") {
                setIsCameraActive(false);
                await stopCamera();
            } else if (nextStatus === "CANCELLED") {
                setIsCameraActive(false);
                await stopCamera();
                navigate("/assets/asset-audit-event");
            }
        } catch (err) {
            if (!err?.isHandled) {
                notify.error(err, `Failed to transition status to ${nextStatus}.`);
            }
        } finally {
            setSavingAction(false);
        }
    };

    const handleConfirmCancel = async () => {
        setCancelModal((prev) => ({ ...prev, saving: true }));
        try {
            await handleStatusTransition("CANCELLED", cancelModal.remarks.trim() || "Audit cancelled");
        } finally {
            setCancelModal({ isOpen: false, remarks: "", saving: false });
        }
    };

    // Selected asset item for Manual Entry Modal
    const selectedManualAsset = useMemo(() => {
        if (!manualModal.assetId) return null;
        return unscannedAssets.find((item) => String(item.assetId) === String(manualModal.assetId)) || null;
    }, [unscannedAssets, manualModal.assetId]);

    const manualAssetOptions = useMemo(() => {
        return unscannedAssets
            .filter((item) => Number(item.unaccountedQty || 0) > 0 && item.assetId)
            .map((item) => ({
                value: String(item.assetId),
                label: `${item.itemName}${item.assetCode ? ` (${item.assetCode})` : ""} — Unaccounted: ${item.unaccountedQty}`,
            }));
    }, [unscannedAssets]);

    const openManualModal = useCallback(async (preselectedItem = null) => {
        if (auditStatus !== "STARTED" || isAuditExpired) {
            notify.warning("Manual entry is only allowed while the audit is STARTED.");
            return;
        }
        cameraSessionIdRef.current += 1;
        setIsCameraActive(false);
        await stopCamera();
        setManualModal({
            isOpen: true,
            assetId: preselectedItem?.assetId ? String(preselectedItem.assetId) : "",
            qty: "1",
            uuid: "",
            observedLocationId: observedLocationId || (unitLocationId ? String(unitLocationId) : ""),
            custodianType: custodianType || "",
            custodianValue: custodianValue || "",
            remarks: scanRemarks || "",
            saving: false,
            error: "",
        });
    }, [auditStatus, isAuditExpired, stopCamera, observedLocationId, unitLocationId, custodianType, custodianValue, scanRemarks]);

    // Handle Manual Asset Scan (only in STARTED)
    const handleManualScanSubmit = async (e) => {
        e.preventDefault();
        setManualModal((prev) => ({ ...prev, error: "" }));
        if (!auditEventId || auditStatus !== "STARTED" || isAuditExpired) {
            setManualModal((prev) => ({
                ...prev,
                error: "Manual entry is only allowed while the audit is STARTED and within window.",
            }));
            return;
        }
        if (!manualModal.assetId || !selectedManualAsset) {
            setManualModal((prev) => ({ ...prev, error: "Please select an asset." }));
            return;
        }
        const trimmedUuid = manualModal.uuid.trim();
        const qtyNum = trimmedUuid ? 1 : Number(manualModal.qty);
        const maxAllowed = Number(selectedManualAsset.unaccountedQty || 0);
        if (!Number.isInteger(qtyNum) || qtyNum < 1) {
            setManualModal((prev) => ({ ...prev, error: "Quantity must be at least 1." }));
            return;
        }
        if (qtyNum > maxAllowed) {
            setManualModal((prev) => ({
                ...prev,
                error: `Quantity (${qtyNum}) exceeds remaining unaccounted quantity (${maxAllowed}).`,
            }));
            return;
        }
        if (manualModal.custodianType && !manualModal.custodianValue) {
            setManualModal((prev) => ({
                ...prev,
                error: "Please select the Custodian user/department or clear Custodian Type.",
            }));
            return;
        }

        setManualModal((prev) => ({ ...prev, saving: true, error: "" }));
        try {
            const effectiveLocId = Number(manualModal.observedLocationId || unitLocationId || 0);
            const payload = {
                auditEventId: Number(auditEventId),
                assetId: Number(manualModal.assetId),
                qty: qtyNum,
                ...(trimmedUuid ? { uuid: trimmedUuid } : {}),
                ...(effectiveLocId > 0
                    ? {
                        observedLocationId: effectiveLocId,
                        assetUnitLocationId: effectiveLocId,
                      }
                    : {}),
                ...(manualModal.custodianType && manualModal.custodianValue
                    ? {
                        custodianType: manualModal.custodianType,
                        custodianValue: Number(manualModal.custodianValue),
                      }
                    : {}),
                ...(manualModal.remarks.trim() ? { remarks: manualModal.remarks.trim() } : {}),
                scanBy: currentUserId,
            };

            const res = await manualScanAssetAudit(payload);
            applyScanMismatchFeedback(
                res,
                trimmedUuid,
                "MANUAL",
                selectedManualAsset?.itemName || ""
            );
            setManualModal({
                isOpen: false,
                assetId: "",
                qty: "1",
                uuid: "",
                observedLocationId: "",
                custodianType: "",
                custodianValue: "",
                remarks: "",
                saving: false,
                error: "",
            });
            await fetchLatestReport(auditEventId);
        } catch (err) {
            const msg = getApiErrorMessage(err, "Failed to record manual scan.");
            setManualModal((prev) => ({ ...prev, saving: false, error: msg }));
        }
    };

    // Open Classify Discrepancy Modal (only in STARTED)
    const openClassifyModal = useCallback((item) => {
        if (auditStatus !== "STARTED" || isAuditExpired) {
            notify.warning("Reconciliation is only allowed while the audit is STARTED.");
            return;
        }
        setClassifyModal({
            isOpen: true,
            item,
            discrepancyStatus: "MISSING",
            qty: "1",
            uuid: "",
            remarks: "",
            saving: false,
            error: "",
        });
    }, [auditStatus, isAuditExpired]);

    const handleReconcileSubmit = async (e) => {
        e.preventDefault();
        const item = classifyModal.item;
        if (!item || !auditEventId || auditStatus !== "STARTED") return;

        const trimmedUuid = classifyModal.uuid.trim();
        const qtyNum = trimmedUuid ? 1 : Number(classifyModal.qty);
        const maxAllowed = Number(item.unaccountedQty || 0);

        if (!Number.isInteger(qtyNum) || qtyNum < 1) {
            setClassifyModal((prev) => ({ ...prev, error: "Quantity must be at least 1." }));
            return;
        }
        if (qtyNum > maxAllowed) {
            setClassifyModal((prev) => ({
                ...prev,
                error: `Quantity (${qtyNum}) exceeds unaccounted quantity (${maxAllowed}).`,
            }));
            return;
        }

        setClassifyModal((prev) => ({ ...prev, saving: true, error: "" }));
        try {
            await reconcileAssetAudit({
                auditEventId: Number(auditEventId),
                recordedBy: currentUserId,
                replaceExisting: false,
                items: [
                    {
                        assetId: Number(item.assetId),
                        ...(trimmedUuid ? { uuid: trimmedUuid } : {}),
                        qty: qtyNum,
                        discrepancyStatus: classifyModal.discrepancyStatus,
                        remarks: classifyModal.remarks.trim(),
                    },
                ],
            });
            setClassifyModal({
                isOpen: false,
                item: null,
                discrepancyStatus: "MISSING",
                qty: "1",
                uuid: "",
                remarks: "",
                saving: false,
                error: "",
            });
            await fetchLatestReport(auditEventId);
        } catch (err) {
            setClassifyModal((prev) => ({
                ...prev,
                saving: false,
                error: getApiErrorMessage(err, "Failed to classify discrepancy."),
            }));
        }
    };

    const handleDeleteDiscrepancy = useCallback(async (discrepancyId) => {
        if (!discrepancyId || auditStatus !== "STARTED" || isAuditExpired) {
            notify.warning("Discrepancies can only be removed while the audit is STARTED.");
            return;
        }
        setDeletingDiscrepancyId(discrepancyId);
        try {
            await deleteAssetAuditDiscrepancy(discrepancyId);
            await fetchLatestReport(auditEventId);
        } catch (err) {
            if (!err?.isHandled) {
                notify.error(err, "Failed to delete discrepancy.");
            }
        } finally {
            setDeletingDiscrepancyId(null);
        }
    }, [auditStatus, isAuditExpired, auditEventId, fetchLatestReport]);

    // Open Submit for Approval Modal (only in STARTED and when readyForSubmission)
    const openSubmitModal = () => {
        if (auditStatus !== "STARTED") return;
        if (!readyForSubmission || totalUnaccountedQty > 0) {
            notify.warning(
                `All assets must be scanned or reconciled before submitting (${totalUnaccountedQty} unaccounted remaining).`
            );
            return;
        }

        setSubmitModal({
            isOpen: true,
            comment: "",
            saving: false,
        });
    };

    const handleSubmitForApproval = async (e) => {
        e.preventDefault();
        if (!auditEventId || auditStatus !== "STARTED") return;

        setSubmitModal((prev) => ({ ...prev, saving: true }));
        try {
            await submitAssetAudit({
                auditEventId: Number(auditEventId),
                submittedBy: currentUserId,
                ...(submitModal.comment.trim() ? { comment: submitModal.comment.trim() } : {}),
            });
            setSubmitModal({ isOpen: false, comment: "", saving: false });
            setIsCameraActive(false);
            await stopCamera();
            await fetchLatestReport(auditEventId);
        } catch (err) {
            if (!err?.isHandled) {
                notify.error(err, "Failed to submit audit for approval.");
            }
            setSubmitModal((prev) => ({ ...prev, saving: false }));
        }
    };

    const handleSupervisorDecision = async (action) => {
        if (!auditEventId || !isPendingApproval) return;
        const trimmedComment = decisionComment.trim();
        if (!trimmedComment) {
            notify.warning("Please enter a comment before approving or rejecting.");
            return;
        }
        setSubmittingDecision(true);
        try {
            if (action === "APPROVE") {
                await approveAssetAudit({
                    auditEventId: Number(auditEventId),
                    actionBy: currentUserId,
                    comment: trimmedComment,
                });
            } else {
                await rejectAssetAudit({
                    auditEventId: Number(auditEventId),
                    actionBy: currentUserId,
                    comment: trimmedComment,
                });
            }
            setDecisionComment("");
            await fetchLatestReport(auditEventId);
        } catch (err) {
            if (!err?.isHandled) {
                notify.error(err, "Failed to submit decision.");
            }
        } finally {
            setSubmittingDecision(false);
        }
    };

    const isFormLocked = auditStatus !== "UNCREATED" && auditStatus !== "NOT_STARTED";
    const canEditScheduleFields =
        auditStatus === "UNCREATED" ||
        ["NOT_STARTED", "STARTED", "PAUSED", "PENDING_APPROVAL"].includes(auditStatus);

    const assignedApproverId = reportMeta?.assignedApproverId
        ? Number(reportMeta.assignedApproverId)
        : null;
    const isAssignedToAnotherUser = Boolean(
        assignedApproverId && (!currentUserId || Number(currentUserId) !== assignedApproverId)
    );

    const statusBadgeMeta = AUDIT_STATUS_CONFIG[auditStatus] || {
        label: auditStatus,
        className: "bg-blue-50 text-[#084E92] border-blue-200",
    };

    const canSubmitAudit =
        auditStatus === "STARTED" &&
        !loadingUnscanned &&
        !unscannedError &&
        readyForSubmission &&
        totalUnaccountedQty === 0;

    if (!canView || (!routeEventId && !canAdd)) {
        return <AccessDenied pageTitle="Asset Audit Event" />;
    }

    return (
        <Container>
            <div className="mx-auto pt-2 pb-6 space-y-4">
                {/* Header */}
                <PageHeader
                    title={
                        auditEventId
                            ? `Audit Event - ${eventCode || `EVT-${String(auditEventId).padStart(4, "0")}`}`
                            : "Create Audit Event"
                    }
                    description=""
                    actions={
                        <button
                            type="button"
                            onClick={() => navigate("/assets/asset-audit-event")}
                            className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Back to Events
                        </button>
                    }
                />

                <PageErrorAlert error={error} onRetry={() => setError(null)} />

                {/* Expired Window Warning */}
                {isAuditExpired && !isTerminalState && !isPendingApproval && auditStatus !== "UNCREATED" && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start justify-between gap-3 shadow-2xs">
                        <div className="flex items-start gap-2.5">
                            <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                            <div>
                                <h4 className="text-xs font-bold text-amber-900">Audit Window Expired</h4>
                                <p className="text-xs text-amber-700 mt-0.5">
                                    {auditStatus === "NOT_STARTED"
                                        ? "The scheduled end date has passed. Update the end date before starting the audit."
                                        : "The scheduled end date has passed. Extend the end date to continue scanning or submit."}
                                </p>
                            </div>
                        </div>
                        {canEditScheduleFields && (
                            <button
                                type="button"
                                onClick={() => endDateInputRef.current?.focus()}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold shrink-0 transition cursor-pointer"
                            >
                                <CalendarClock size={14} />
                                <span>Edit End Date</span>
                            </button>
                        )}
                    </div>
                )}

                {/* Supervisor Rejection Banner (when reopened back to STARTED) */}
                {auditStatus === "STARTED" && (reportMeta?.rejectedAt || reportMeta?.rejectionComment) && (
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3 shadow-2xs">
                        <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                        <div className="text-xs text-amber-900 space-y-0.5">
                            <p className="font-bold">
                                Sent Back by Supervisor
                                {(reportMeta?.rejectedByName || reportMeta?.rejectedBy)
                                    ? ` (${resolveAuditUserName(reportMeta?.rejectedBy, reportMeta?.rejectedByName, userNameMap)})`
                                    : ""}
                                {reportMeta?.rejectedAt ? ` • ${reportMeta.rejectedAt}` : ""}
                            </p>
                            {reportMeta?.rejectionComment && (
                                <p className="text-amber-800">
                                    <span className="font-semibold">Comment: </span>
                                    {reportMeta.rejectionComment}
                                </p>
                            )}
                        </div>
                    </div>
                )}

                {/* Paused Read-Only Notice */}
                {auditStatus === "PAUSED" && (
                    <div className="p-3.5 bg-orange-50 border border-orange-200 rounded-2xl flex items-center justify-between gap-3 text-xs text-orange-900">
                        <span>
                            Audit is currently <strong>PAUSED</strong>. QR scanning, manual entry, reconciliation, and submission are disabled until you resume the audit.
                        </span>
                    </div>
                )}

                {/* 1. Cascading Setup Form */}
                <div className="bg-white rounded-2xl border border-[#E7EAF0] p-4 sm:p-5 shadow-2xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                        {/* Unit */}
                        <div className="lg:col-span-6">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                                Unit <span className="text-red-500">*</span>
                            </label>
                            <SearchableSelect
                                name="outletId"
                                value={outletId}
                                disabled={isFormLocked || !showUnitDropdown || orgScopeLoading}
                                onChange={(e) => {
                                    setOutletId(e.target.value);
                                    setSubOutletId("");
                                    setUnitLocationId("");
                                    setSubLocationId("");
                                }}
                                options={outletOptions}
                                placeholder="Select Unit *"
                            />
                        </div>

                        {/* Sub Unit */}
                        {/* <div className="lg:col-span-4">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">Sub Unit</label>
                            <SearchableSelect
                                name="subOutletId"
                                value={subOutletId}
                                disabled={isFormLocked || !outletId}
                                onChange={(e) => {
                                    setSubOutletId(e.target.value);
                                    setSubLocationId("");
                                }}
                                options={subOutlets.map((so) => ({
                                    value: String(so.id),
                                    label: so.subOutletName || so.name || `Sub Unit #${so.id}`,
                                }))}
                                placeholder="All Sub Units"
                            />
                        </div> */}

                        {/* Location */}
                        <div className="lg:col-span-6">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">Location</label>
                            <SearchableSelect
                                name="unitLocationId"
                                value={unitLocationId}
                                disabled={isFormLocked || !outletId || loadingLocations}
                                onChange={(e) => setUnitLocationId(e.target.value)}
                                options={unitLocations.map((loc) => ({
                                    value: String(loc.id),
                                    label: loc.locationName || `Location #${loc.id}`,
                                }))}
                                placeholder={loadingLocations ? "Loading..." : "All Locations"}
                            />
                        </div>

                        {/* Start Date */}
                        <div className="lg:col-span-3">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">
                                Start Date <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="date"
                                min={auditStatus === "UNCREATED" ? todayDate : undefined}
                                disabled={!canEditScheduleFields}
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92] disabled:bg-gray-100 disabled:text-gray-400"
                            />
                        </div>

                        {/* End Date */}
                        <div className="lg:col-span-3">
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-semibold text-gray-700">
                                    End Date <span className="text-red-500">*</span>
                                </label>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <input
                                    ref={endDateInputRef}
                                    type="date"
                                    min={startDate || todayDate}
                                    disabled={!canEditScheduleFields}
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    className={`w-full h-10 px-3 bg-white border rounded-xl text-xs outline-none transition ${isAuditExpired && canEditScheduleFields
                                        ? "border-amber-400 focus:border-amber-500 bg-amber-50/30 text-amber-900"
                                        : "border-[#C3C6D1] focus:border-[#084E92] text-gray-800"
                                        } disabled:bg-gray-100 disabled:text-gray-400`}
                                />
                                {auditEventId &&
                                    ["NOT_STARTED", "STARTED", "PAUSED", "PENDING_APPROVAL"].includes(auditStatus) && (
                                        <button
                                            type="button"
                                            title="Save Changes"
                                            disabled={updatingDate || !outletId || !startDate || !endDate}
                                            onClick={handleUpdateEndDate}
                                            className="h-10 px-3 bg-[#084E92] hover:bg-[#073c6f] text-white rounded-xl flex items-center justify-center shrink-0 disabled:opacity-50 transition cursor-pointer"
                                        >
                                            {updatingDate ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                        </button>
                                    )}
                            </div>
                        </div>

                        {/* Remarks */}
                        <div className="lg:col-span-6">
                            <label className="text-xs font-semibold text-gray-700 block mb-1.5">Remarks</label>
                            <input
                                type="text"
                                disabled={!canEditScheduleFields}
                                placeholder="Audit description or remarks..."
                                value={remarks}
                                onChange={(e) => setRemarks(e.target.value)}
                                className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92] disabled:bg-gray-100 disabled:text-gray-400"
                            />
                        </div>
                    </div>

                    {/* Action State Buttons */}
                    <div className="flex items-center justify-between pt-4 mt-4 border-t border-gray-100 flex-wrap gap-3">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-gray-500">Status:</span>
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeMeta.className}`}>
                                {statusBadgeMeta.label}
                            </span>

                            {auditStatus !== "UNCREATED" && (auditStatus === "STARTED" || auditStatus === "PAUSED") && (
                                <span
                                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                        totalUnaccountedQty === 0 && readyForSubmission
                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                            : "bg-amber-50 text-amber-800 border-amber-200"
                                    }`}
                                >
                                    {loadingUnscanned
                                        ? "Checking unaccounted..."
                                        : `Unaccounted Qty: ${totalUnaccountedQty} | Reconciled: ${totalReconciledQty}`}
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                            {/* State 1: UNCREATED */}
                            {auditStatus === "UNCREATED" && (
                                <button
                                    type="button"
                                    disabled={savingAction || !outletId || !startDate || !endDate}
                                    onClick={handleCreateEvent}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#084E92] hover:bg-[#00376C] text-white text-xs font-semibold rounded-xl transition disabled:opacity-50 cursor-pointer shadow-xs"
                                >
                                    {savingAction ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                                    <span>Create</span>
                                </button>
                            )}

                            {/* State 2: NOT_STARTED */}
                            {auditStatus === "NOT_STARTED" && (
                                <>
                                    <button
                                        type="button"
                                        disabled={savingAction}
                                        onClick={() => setCancelModal({ isOpen: true, remarks: "", saving: false })}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                                    >
                                        <Ban size={14} />
                                        <span>Cancel</span>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={savingAction || isAuditExpired}
                                        onClick={() => handleStatusTransition("STARTED")}
                                        title={isAuditExpired ? "Extend end date first" : "Start Audit"}
                                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#084E92] hover:bg-[#00376C] text-white text-xs font-semibold rounded-xl transition cursor-pointer shadow-xs disabled:opacity-40"
                                    >
                                        {savingAction ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                                        <span>Start Audit</span>
                                    </button>
                                </>
                            )}

                            {/* State 3: STARTED */}
                            {auditStatus === "STARTED" && (
                                <>
                                    <button
                                        type="button"
                                        disabled={savingAction}
                                        onClick={() => setCancelModal({ isOpen: true, remarks: "", saving: false })}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                                    >
                                        <Ban size={14} />
                                        <span>Cancel</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingAction}
                                        onClick={() => handleStatusTransition("PAUSED")}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                                    >
                                        <Pause size={14} />
                                        <span>Pause</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingAction || !canSubmitAudit}
                                        onClick={openSubmitModal}
                                        title={
                                            !canSubmitAudit
                                                ? `Cannot submit: ${totalUnaccountedQty} unaccounted item(s) remaining`
                                                : "Submit audit for supervisor approval"
                                        }
                                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                    >
                                        <Send size={14} />
                                        <span>Submit for Approval</span>
                                    </button>
                                </>
                            )}

                            {/* State 4: PAUSED (Scanning, Manual, Reconcile, and Submit disabled in PAUSED) */}
                            {auditStatus === "PAUSED" && (
                                <>
                                    <button
                                        type="button"
                                        disabled={savingAction}
                                        onClick={() => setCancelModal({ isOpen: true, remarks: "", saving: false })}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                                    >
                                        <Ban size={14} />
                                        <span>Cancel</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={savingAction || isAuditExpired}
                                        onClick={() => handleStatusTransition("STARTED")}
                                        title={isAuditExpired ? "Extend end date first" : "Resume Audit"}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#084E92] hover:bg-[#00376C] text-white text-xs font-semibold rounded-xl transition cursor-pointer disabled:opacity-40"
                                    >
                                        <Play size={14} />
                                        <span>Resume</span>
                                    </button>
                                </>
                            )}

                            {/* State 5: PENDING_APPROVAL */}
                            {isPendingApproval && (
                                <>
                                    <button
                                        type="button"
                                        disabled={savingAction}
                                        onClick={() => setCancelModal({ isOpen: true, remarks: "", saving: false })}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                                    >
                                        <Ban size={14} />
                                        <span>Cancel</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => navigate(`/assets/asset-audit-event/view/${auditEventId}`)}
                                        className="px-3.5 py-2 text-xs font-semibold text-[#084E92] bg-blue-50 hover:bg-blue-100 rounded-xl transition cursor-pointer"
                                    >
                                        View Full Report
                                    </button>
                                </>
                            )}

                            {/* State 6: COMPLETED or CANCELLED */}
                            {isTerminalState && (
                                <button
                                    type="button"
                                    onClick={() => navigate("/assets/asset-audit-event")}
                                    className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
                                >
                                    Back to Events
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* Supervisor Approval Panel (visible in PENDING_APPROVAL) */}
                {isPendingApproval && (
                    <div className="bg-white rounded-2xl border border-purple-200 p-4 sm:p-5 shadow-2xs space-y-3">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                            <div>
                                <h3 className="text-sm font-bold text-purple-900">
                                    Submitted for Supervisor Approval
                                </h3>
                                <p className="text-xs text-gray-600 mt-0.5">
                                    Submitted by{" "}
                                    <span className="font-semibold text-gray-900">
                                        {resolveAuditUserName(
                                            reportMeta?.submittedBy,
                                            reportMeta?.submittedByName,
                                            userNameMap,
                                            "Auditor"
                                        )}
                                    </span>
                                    {reportMeta?.submittedAt ? ` on ${reportMeta.submittedAt}` : ""}
                                    {reportMeta?.assignedApproverId && (
                                        <>
                                            {" "}• Assigned Approver:{" "}
                                            <span className="font-semibold text-purple-800">
                                                {resolveAuditUserName(
                                                    reportMeta?.assignedApproverId,
                                                    reportMeta?.assignedApproverName,
                                                    userNameMap
                                                )}
                                            </span>
                                        </>
                                    )}
                                </p>
                                {reportMeta?.submissionComment && (
                                    <p className="text-xs text-gray-700 bg-purple-50/70 border border-purple-100 rounded-xl px-3 py-2 mt-2">
                                        <span className="font-semibold text-purple-900">Submission Comment: </span>
                                        {reportMeta.submissionComment}
                                    </p>
                                )}
                            </div>
                        </div>

                        {!canApproveAudit ? (
                            <p className="text-xs text-gray-500">
                                Scanning and reconciliation are locked while awaiting supervisor review.
                            </p>
                        ) : isAssignedToAnotherUser ? (
                            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-900">
                                <ShieldAlert size={16} className="text-amber-600 mt-0.5 shrink-0" />
                                <div>
                                    <p className="font-bold">Assigned to Another Approver</p>
                                    <p className="text-amber-800 mt-0.5">
                                        Only{" "}
                                        <span className="font-semibold">
                                            {reportMeta?.assignedApproverName || `User #${assignedApproverId}`}
                                        </span>{" "}
                                        can approve or reject this audit.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-3 pt-1">
                                <div>
                                    <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5 mb-1.5">
                                        <MessageSquare size={13} className="text-[#084E92]" />
                                        <span>
                                            Supervisor Comment <span className="text-red-500">*</span>
                                        </span>
                                    </label>
                                    <textarea
                                        rows={2}
                                        disabled={submittingDecision}
                                        value={decisionComment}
                                        onChange={(e) => setDecisionComment(e.target.value)}
                                        placeholder="Enter approval or rejection comment (required)..."
                                        className="w-full p-2.5 text-xs bg-white border border-[#C3C6D1] rounded-xl outline-none focus:border-[#084E92]"
                                    />
                                </div>
                                <div className="flex items-center justify-end gap-2">
                                    <button
                                        type="button"
                                        disabled={submittingDecision || !decisionComment.trim()}
                                        onClick={() => handleSupervisorDecision("REJECT")}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-xl transition cursor-pointer disabled:opacity-45"
                                    >
                                        {submittingDecision ? <Loader2 size={13} className="animate-spin" /> : <XCircle size={13} />}
                                        <span>Reject / Send Back</span>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={submittingDecision || !decisionComment.trim()}
                                        onClick={() => handleSupervisorDecision("APPROVE")}
                                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer disabled:opacity-45"
                                    >
                                        {submittingDecision ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                                        <span>Approve</span>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* 2. Execution Panel: QR Scanner + Manual Entry Modal Trigger (ONLY in STARTED and not expired) */}
                {canExecuteAudit && (
                    <div className="bg-white rounded-2xl border border-[#E7EAF0] p-4 sm:p-5 shadow-2xs space-y-4">
                        {/* Scanner Mode Selector + Manual Entry Modal Button */}
                        <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-gray-100">
                            <div className="flex sm:items-center gap-2 sm:flex-row flex-col">
                                <span className="text-xs font-bold text-gray-800">Scan Input:</span>
                                <div className="inline-flex p-0.5 bg-gray-100 rounded-xl border border-gray-200">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            cameraSessionIdRef.current += 1;
                                            setIsCameraActive(false);
                                            await stopCamera();
                                        }}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition ${!isCameraActive
                                            ? "bg-white text-[#084E92] shadow-2xs"
                                            : "text-gray-600 hover:text-gray-900"
                                            }`}
                                    >
                                        <Keyboard size={13} className="shrink-0" />
                                        <span>Barcode Gun / Input</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setIsCameraActive(true)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition ${isCameraActive
                                            ? "bg-[#084E92] text-white shadow-2xs"
                                            : "text-gray-600 hover:text-gray-900"
                                            }`}
                                    >
                                        <Camera size={13} />
                                        <span>Webcam / Mobile Camera</span>
                                    </button>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                                {isCameraActive && (
                                    <>
                                        {torchAvailable && (
                                            <button
                                                type="button"
                                                onClick={handleToggleTorch}
                                                className={`h-8 px-2.5 rounded-lg text-xs font-medium border flex items-center gap-1 transition ${isTorchOn
                                                    ? "bg-amber-100 text-amber-900 border-amber-300"
                                                    : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                                                    }`}
                                            >
                                                <Flashlight size={13} className={isTorchOn ? "text-amber-600" : "text-gray-500"} />
                                                <span>{isTorchOn ? "Flash On" : "Flash"}</span>
                                            </button>
                                        )}

                                        {cameraDevices.length > 1 && (
                                            <button
                                                type="button"
                                                onClick={handleSwitchCamera}
                                                className="h-8 px-2.5 bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-lg text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                                                title="Switch Camera (Front / Rear)"
                                            >
                                                <SwitchCamera size={13} className="text-[#084E92]" />
                                                <span>Flip Lens</span>
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            onClick={async () => {
                                                cameraSessionIdRef.current += 1;
                                                setIsCameraActive(false);
                                                await stopCamera();
                                            }}
                                            className="h-8 px-2.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                                        >
                                            <CameraOff size={13} />
                                            <span>Close Feed</span>
                                        </button>
                                    </>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setShowScanOptions((prev) => !prev)}
                                    title="Optional observed location, custodian & remarks for scanning"
                                    className={`h-8 px-2.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition cursor-pointer ${
                                        showScanOptions || custodianType || scanRemarks.trim() || (!unitLocationId && observedLocationId)
                                            ? "bg-blue-50 text-[#084E92] border-blue-200"
                                            : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                    }`}
                                >
                                    <SlidersHorizontal size={13} />
                                    <span>Scan Options</span>
                                    {(custodianType || scanRemarks.trim() || (!unitLocationId && observedLocationId)) && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#084E92]" />
                                    )}
                                    {showScanOptions ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                </button>

                                <button
                                    type="button"
                                    disabled={manualAssetOptions.length === 0}
                                    onClick={() => openManualModal(null)}
                                    title={
                                        manualAssetOptions.length === 0
                                            ? "All assigned units are accounted for"
                                            : "Add asset manually without QR"
                                    }
                                    className="h-8 px-3 bg-[#084E92] hover:bg-[#00376C] text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-2xs"
                                >
                                    <FilePlus2 size={13} />
                                    <span>Manual Entry</span>
                                </button>
                            </div>
                        </div>

                        {/* Optional Observed Context Bar (Collapsed by default for fast QR scanning) */}
                        {showScanOptions && (
                            <div className="p-3.5 rounded-xl bg-gray-50/80 border border-gray-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                                {!unitLocationId && (
                                    <div className="lg:col-span-3">
                                        <label className="text-[11px] font-semibold text-gray-600 flex items-center gap-1 mb-1">
                                            <MapPin size={12} className="text-[#084E92]" />
                                            <span>Observed Location</span>
                                        </label>
                                        <SearchableSelect
                                            name="observedLocationId"
                                            value={observedLocationId}
                                            disabled={loadingLocations}
                                            onChange={(e) => setObservedLocationId(e.target.value)}
                                            options={unitLocations.map((loc) => ({
                                                value: String(loc.id),
                                                label: loc.locationName || `Location #${loc.id}`,
                                            }))}
                                            placeholder={loadingLocations ? "Loading..." : "Optional Observed Location"}
                                            isClearable={true}
                                        />
                                    </div>
                                )}

                                <div className={unitLocationId ? "lg:col-span-3" : "lg:col-span-2"}>
                                    <label className="text-[11px] font-semibold text-gray-600 flex items-center gap-1 mb-1">
                                        <UserCheck size={12} className="text-[#084E92]" />
                                        <span>Custodian Type</span>
                                    </label>
                                    <select
                                        value={custodianType}
                                        onChange={(e) => {
                                            setCustodianType(e.target.value);
                                            setCustodianValue("");
                                        }}
                                        className="w-full h-10 px-2.5 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                                    >
                                        <option value="">None (Skip)</option>
                                        <option value="USER">User</option>
                                        <option value="DEPT">Department</option>
                                    </select>
                                </div>

                                <div className={unitLocationId ? "lg:col-span-5" : "lg:col-span-4"}>
                                    <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                                        Observed Custodian {custodianType ? <span className="text-red-500">*</span> : ""}
                                    </label>
                                    <SearchableSelect
                                        name="custodianValue"
                                        value={custodianValue}
                                        disabled={!custodianType || (custodianType === "DEPT" ? loadingDepartments : loadingUsers)}
                                        onChange={(e) => setCustodianValue(e.target.value)}
                                        options={
                                            custodianType === "DEPT"
                                                ? departments.map((d) => ({
                                                      value: String(d.id),
                                                      label: d.name || d.departmentName || `Dept #${d.id}`,
                                                  }))
                                                : custodianType === "USER"
                                                    ? hrmsUsers.map((u) => {
                                                          const name =
                                                              u.empname ||
                                                              u.fullName ||
                                                              u.name ||
                                                              `User #${u.id}`;
                                                          return {
                                                              value: String(u.id),
                                                              label: u.empcode ? `${name} (${u.empcode})` : name,
                                                          };
                                                      })
                                                    : []
                                        }
                                        placeholder={
                                            !custodianType
                                                ? "Select Custodian Type first"
                                                : custodianType === "DEPT"
                                                    ? loadingDepartments
                                                        ? "Loading departments..."
                                                        : "Select Department..."
                                                    : loadingUsers
                                                        ? "Loading users..."
                                                        : "Select User..."
                                        }
                                        isClearable={true}
                                    />
                                </div>

                                <div className={unitLocationId ? "lg:col-span-4" : "lg:col-span-3"}>
                                    <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                                        Scan Remarks
                                    </label>
                                    <input
                                        type="text"
                                        value={scanRemarks}
                                        onChange={(e) => setScanRemarks(e.target.value)}
                                        placeholder="Optional note for scan..."
                                        className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                                    />
                                </div>
                            </div>
                        )}

                        {/* Last Scanned Asset & Mismatch Summary Card */}
                        {lastScannedSummary && (() => {
                            const hasMismatch =
                                lastScannedSummary.locationMismatch || lastScannedSummary.custodianMismatch;
                            return (
                                <div
                                    className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 text-xs ${
                                        hasMismatch
                                            ? "bg-amber-50 border-amber-300 text-amber-950"
                                            : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                                    }`}
                                >
                                    <div className="flex items-start gap-2.5 min-w-0">
                                        {hasMismatch ? (
                                            <AlertTriangle size={16} className="text-amber-600 mt-0.5 shrink-0" />
                                        ) : (
                                            <CheckCircle2 size={16} className="text-emerald-600 mt-0.5 shrink-0" />
                                        )}
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-bold">
                                                    {hasMismatch ? "Scan Saved with Mismatch" : "Last Scanned"}
                                                </span>
                                                {lastScannedSummary.itemName && (
                                                    <span className="font-semibold">
                                                        {lastScannedSummary.itemName}
                                                        {lastScannedSummary.assetCode
                                                            ? ` (${lastScannedSummary.assetCode})`
                                                            : ""}
                                                    </span>
                                                )}
                                                <span className="px-1.5 py-0.5 rounded bg-white/80 border border-black/10 text-[10px] font-semibold">
                                                    {lastScannedSummary.scanMode === "MANUAL" ? "Manual" : "QR Scan"}
                                                </span>
                                                {lastScannedSummary.uuid && (
                                                    <span className="font-mono text-[11px] opacity-80 truncate max-w-64">
                                                        {lastScannedSummary.uuid}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-[11px]">
                                                {(lastScannedSummary.observedLocationName ||
                                                    lastScannedSummary.expectedLocationNames.length > 0) && (
                                                    <span>
                                                        <strong>Location:</strong>{" "}
                                                        {lastScannedSummary.observedLocationName || "Default"}
                                                        {lastScannedSummary.expectedLocationNames.length > 0 && (
                                                            <span className="opacity-80">
                                                                {" "}
                                                                (Expected:{" "}
                                                                {lastScannedSummary.expectedLocationNames.join(", ")})
                                                            </span>
                                                        )}
                                                        {lastScannedSummary.locationMismatch && (
                                                            <span className="ml-1 font-bold text-amber-800">
                                                                [Mismatch]
                                                            </span>
                                                        )}
                                                    </span>
                                                )}

                                                {(lastScannedSummary.observedCustodianName ||
                                                    lastScannedSummary.expectedCustodians.length > 0) && (
                                                    <span>
                                                        <strong>Custodian:</strong>{" "}
                                                        {lastScannedSummary.observedCustodianName
                                                            ? `${
                                                                  lastScannedSummary.observedCustodianType
                                                                      ? `${lastScannedSummary.observedCustodianType}: `
                                                                      : ""
                                                              }${lastScannedSummary.observedCustodianName}`
                                                            : "Not recorded"}
                                                        {lastScannedSummary.expectedCustodians.length > 0 && (
                                                            <span className="opacity-80">
                                                                {" "}
                                                                (Expected:{" "}
                                                                {lastScannedSummary.expectedCustodians
                                                                    .map((c) => c?.name || `${c?.type || ""} #${c?.id || ""}`)
                                                                    .join(", ")}
                                                                )
                                                            </span>
                                                        )}
                                                        {lastScannedSummary.custodianMismatch && (
                                                            <span className="ml-1 font-bold text-rose-700">
                                                                [Mismatch]
                                                            </span>
                                                        )}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setLastScannedSummary(null)}
                                        className="opacity-70 hover:opacity-100 p-0.5 rounded cursor-pointer shrink-0"
                                        title="Dismiss"
                                    >
                                        <X size={15} />
                                    </button>
                                </div>
                            );
                        })()}

                        {/* Scanner Gun View */}
                        {!isCameraActive && (
                            <div className="max-w-xl mx-auto space-y-2">
                                <div className="relative">
                                    <ScanLine size={16} className="absolute left-3.5 top-3 text-gray-400" />
                                    <input
                                        ref={gunInputRef}
                                        type="text"
                                        autoFocus
                                        value={gunInput}
                                        disabled={isScanning}
                                        onChange={onInputChange}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                handleProcessScan(e.currentTarget.value);
                                            }
                                        }}
                                        placeholder="Awaiting QR UUID from scanner gun or manual entry..."
                                        className="w-full h-11 pl-10 pr-10 text-xs bg-gray-50/70 border border-[#C3C6D1] rounded-xl focus:bg-white focus:border-[#084E92] outline-none font-mono transition shadow-2xs"
                                    />
                                    {isScanning && (
                                        <Loader2 size={16} className="absolute right-3.5 top-3 text-[#084E92] animate-spin" />
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Live Camera Viewport */}
                        {isCameraActive && (
                            <div className="max-w-md mx-auto space-y-2.5">
                                <div className="relative w-full aspect-square max-h-80 mx-auto bg-black rounded-2xl overflow-hidden border-2 border-[#084E92] shadow-md flex items-center justify-center">
                                    <div id="asset-audit-qr-reader" className="w-full h-full object-cover" />

                                    {cameraInitializing && (
                                        <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-2 text-white z-20">
                                            <Loader2 size={24} className="animate-spin text-blue-400" />
                                            <span className="text-xs font-medium tracking-wide">Starting Camera Stream...</span>
                                        </div>
                                    )}

                                    {isScanning && (
                                        <div className="absolute inset-0 bg-emerald-500/20 border-4 border-emerald-400 z-10 animate-pulse pointer-events-none" />
                                    )}

                                    <div className="absolute inset-10 border-2 border-dashed border-white/60 rounded-xl pointer-events-none z-10 flex flex-col justify-between p-2">
                                        <div className="flex justify-between">
                                            <span className="w-4 h-4 border-t-2 border-l-2 border-white" />
                                            <span className="w-4 h-4 border-t-2 border-r-2 border-white" />
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="w-4 h-4 border-b-2 border-l-2 border-white" />
                                            <span className="w-4 h-4 border-b-2 border-r-2 border-white" />
                                        </div>
                                    </div>
                                </div>

                                <p className="text-[11px] text-gray-500 text-center font-medium">
                                    Align the QR code within the central square. Point phone rear camera or desktop webcam.
                                </p>
                            </div>
                        )}

                        {scanMessage && (
                            <p className="text-[11px] font-semibold text-center text-[#084E92] animate-pulse">
                                {scanMessage}
                            </p>
                        )}
                    </div>
                )}

                {/* 3. Scanned, Remaining (with Reconcile Classify) & Discrepancies Breakdown */}
                {auditStatus !== "UNCREATED" && (
                    <AuditAssetsBreakdown
                        scannedAssets={assetDetails}
                        unscannedAssets={unscannedAssets}
                        discrepancies={Array.isArray(reportMeta?.discrepancies) ? reportMeta.discrepancies : undefined}
                        totalUnscannedAssets={totalUnscannedAssets}
                        loadingUnscanned={loadingUnscanned}
                        unscannedError={unscannedError}
                        onRefreshRemaining={() => loadUnscannedAssets(auditEventId)}
                        canReconcile={canExecuteAudit}
                        onClassifyAsset={openClassifyModal}
                        onManualScanAsset={openManualModal}
                        onDeleteDiscrepancy={handleDeleteDiscrepancy}
                        deletingDiscrepancyId={deletingDiscrepancyId}
                    />
                )}
            </div>

            {/* Manual Entry Modal */}
            {manualModal.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-lg overflow-hidden">
                        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                            <div>
                                <h3 className="text-sm font-bold text-gray-900">Manual Asset Entry</h3>
                            </div>
                            <button
                                type="button"
                                disabled={manualModal.saving}
                                onClick={() => setManualModal((prev) => ({ ...prev, isOpen: false }))}
                                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleManualScanSubmit} className="p-5 space-y-3.5 text-xs max-h-[80vh] overflow-y-auto">
                            <div>
                                <label className="text-xs font-semibold text-gray-700 block mb-1">
                                    Asset <span className="text-red-500">*</span>
                                </label>
                                <SearchableSelect
                                    name="manualModalAssetId"
                                    value={manualModal.assetId}
                                    onChange={(e) =>
                                        setManualModal((prev) => ({
                                            ...prev,
                                            assetId: e.target.value,
                                            uuid: "",
                                            qty: "1",
                                            error: "",
                                        }))
                                    }
                                    options={manualAssetOptions}
                                    placeholder={
                                        manualAssetOptions.length === 0
                                            ? "No unaccounted assets left"
                                            : "Select Asset *"
                                    }
                                    isClearable={true}
                                />
                            </div>

                            {selectedManualAsset && (
                                <div className="p-3 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                                    <p className="text-[11px] text-gray-600">
                                        Assigned: <strong className="text-gray-900">{selectedManualAsset.assignedQty}</strong> •{" "}
                                        Scanned: <strong className="text-emerald-700">{selectedManualAsset.scannedQty}</strong> •{" "}
                                        Reconciled: <strong className="text-purple-700">{selectedManualAsset.reconciledQty}</strong> •{" "}
                                        Unaccounted: <strong className="text-amber-700">{selectedManualAsset.unaccountedQty}</strong>
                                    </p>
                                    {selectedManualAsset.locationName && (
                                        <p className="text-[11px] text-gray-500">
                                            Expected Location: <span className="text-gray-800">{selectedManualAsset.locationName}</span>
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                                        Quantity <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={manualModal.uuid.trim() ? 1 : (selectedManualAsset?.unaccountedQty || undefined)}
                                        disabled={Boolean(manualModal.uuid.trim())}
                                        value={manualModal.uuid.trim() ? "1" : manualModal.qty}
                                        onChange={(e) =>
                                            setManualModal((prev) => ({
                                                ...prev,
                                                qty: e.target.value,
                                                error: "",
                                            }))
                                        }
                                        className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92] disabled:bg-gray-100"
                                    />
                                </div>

                                <div>
                                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                                        QR UUID (Optional)
                                    </label>
                                    <input
                                        type="text"
                                        list="manual-modal-unscanned-uuids"
                                        value={manualModal.uuid}
                                        onChange={(e) =>
                                            setManualModal((prev) => ({
                                                ...prev,
                                                uuid: e.target.value,
                                                qty: e.target.value.trim() ? "1" : prev.qty,
                                                error: "",
                                            }))
                                        }
                                        placeholder="Optional specific QR UUID"
                                        className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-mono text-gray-800 outline-none focus:border-[#084E92]"
                                    />
                                    <datalist id="manual-modal-unscanned-uuids">
                                        {(selectedManualAsset?.unscannedQrUuids || []).map((u) => (
                                            <option key={u} value={u} />
                                        ))}
                                    </datalist>
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-semibold text-gray-700 block mb-1">
                                    Observed Location
                                </label>
                                <SearchableSelect
                                    name="manualModalObservedLocationId"
                                    value={manualModal.observedLocationId}
                                    disabled={Boolean(unitLocationId) || loadingLocations}
                                    onChange={(e) =>
                                        setManualModal((prev) => ({
                                            ...prev,
                                            observedLocationId: e.target.value,
                                        }))
                                    }
                                    options={unitLocations.map((loc) => ({
                                        value: String(loc.id),
                                        label: loc.locationName || `Location #${loc.id}`,
                                    }))}
                                    placeholder={
                                        unitLocationId ? "Locked to Event Location" : "Optional Observed Location"
                                    }
                                    isClearable={!unitLocationId}
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                                        Custodian Type
                                    </label>
                                    <select
                                        value={manualModal.custodianType}
                                        onChange={(e) =>
                                            setManualModal((prev) => ({
                                                ...prev,
                                                custodianType: e.target.value,
                                                custodianValue: "",
                                                error: "",
                                            }))
                                        }
                                        className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                                    >
                                        <option value="">None (Skip)</option>
                                        <option value="USER">User</option>
                                        <option value="DEPT">Department</option>
                                    </select>
                                </div>

                                <div>
                                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                                        Observed Custodian{" "}
                                        {manualModal.custodianType ? <span className="text-red-500">*</span> : ""}
                                    </label>
                                    <SearchableSelect
                                        name="manualModalCustodianValue"
                                        value={manualModal.custodianValue}
                                        disabled={
                                            !manualModal.custodianType ||
                                            (manualModal.custodianType === "DEPT"
                                                ? loadingDepartments
                                                : loadingUsers)
                                        }
                                        onChange={(e) =>
                                            setManualModal((prev) => ({
                                                ...prev,
                                                custodianValue: e.target.value,
                                                error: "",
                                            }))
                                        }
                                        options={
                                            manualModal.custodianType === "DEPT"
                                                ? departments.map((d) => ({
                                                      value: String(d.id),
                                                      label: d.name || d.departmentName || `Dept #${d.id}`,
                                                  }))
                                                : manualModal.custodianType === "USER"
                                                    ? hrmsUsers.map((u) => {
                                                          const name =
                                                              u.empname ||
                                                              u.fullName ||
                                                              u.name ||
                                                              `User #${u.id}`;
                                                          return {
                                                              value: String(u.id),
                                                              label: u.empcode ? `${name} (${u.empcode})` : name,
                                                          };
                                                      })
                                                    : []
                                        }
                                        placeholder={
                                            !manualModal.custodianType
                                                ? "Select Type first"
                                                : manualModal.custodianType === "DEPT"
                                                    ? loadingDepartments
                                                        ? "Loading..."
                                                        : "Select Department..."
                                                    : loadingUsers
                                                        ? "Loading..."
                                                        : "Select User..."
                                        }
                                        isClearable={true}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-semibold text-gray-700 block mb-1">
                                    Remarks
                                </label>
                                <textarea
                                    rows={2}
                                    value={manualModal.remarks}
                                    onChange={(e) =>
                                        setManualModal((prev) => ({ ...prev, remarks: e.target.value }))
                                    }
                                    placeholder="Optional remarks for manual entry..."
                                    className="w-full p-2.5 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                                />
                            </div>

                            {manualModal.error && (
                                <p className="text-xs font-medium text-red-600">{manualModal.error}</p>
                            )}

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    disabled={manualModal.saving}
                                    onClick={() => setManualModal((prev) => ({ ...prev, isOpen: false }))}
                                    className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={manualModal.saving || !manualModal.assetId}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#00376C] rounded-xl cursor-pointer disabled:opacity-50"
                                >
                                    {manualModal.saving ? (
                                        <Loader2 size={13} className="animate-spin" />
                                    ) : (
                                        <Plus size={13} />
                                    )}
                                    <span>Add Manual Entry</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Reconcile Classify Modal */}
            {classifyModal.isOpen && classifyModal.item && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-lg overflow-hidden">
                        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                            <div>
                                <h3 className="text-sm font-bold text-gray-900">
                                    Classify Unscanned Asset
                                </h3>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    {classifyModal.item.itemName}{" "}
                                    {classifyModal.item.assetCode ? `(${classifyModal.item.assetCode})` : ""}
                                </p>
                            </div>
                            <button
                                type="button"
                                disabled={classifyModal.saving}
                                onClick={() => setClassifyModal((prev) => ({ ...prev, isOpen: false }))}
                                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <form onSubmit={handleReconcileSubmit} className="p-5 space-y-3.5 text-xs">
                            <div className="p-3 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                                <p>
                                    <span className="font-semibold text-gray-600">Expected Location: </span>
                                    <span className="text-gray-900">{classifyModal.item.locationName || "-"}</span>
                                </p>
                                {Array.isArray(classifyModal.item.custodians) && classifyModal.item.custodians.length > 0 && (
                                    <p>
                                        <span className="font-semibold text-gray-600">Expected Custodians: </span>
                                        <span className="text-gray-900">
                                            {classifyModal.item.custodians
                                                .map((c) => (c.type ? `${c.type}: ${c.name}` : c.name))
                                                .join(", ")}
                                        </span>
                                    </p>
                                )}
                                <p>
                                    <span className="font-semibold text-gray-600">Remaining Unaccounted Qty: </span>
                                    <span className="font-bold text-amber-700">
                                        {classifyModal.item.unaccountedQty}
                                    </span>
                                </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                                        Discrepancy Status <span className="text-red-500">*</span>
                                    </label>
                                    <select
                                        value={classifyModal.discrepancyStatus}
                                        onChange={(e) =>
                                            setClassifyModal((prev) => ({
                                                ...prev,
                                                discrepancyStatus: e.target.value,
                                            }))
                                        }
                                        className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                                    >
                                        {DISCREPANCY_STATUS_OPTIONS.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="text-xs font-semibold text-gray-700 block mb-1">
                                        Quantity <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={classifyModal.uuid.trim() ? 1 : classifyModal.item.unaccountedQty}
                                        disabled={Boolean(classifyModal.uuid.trim())}
                                        value={classifyModal.uuid.trim() ? "1" : classifyModal.qty}
                                        onChange={(e) =>
                                            setClassifyModal((prev) => ({
                                                ...prev,
                                                qty: e.target.value,
                                                error: "",
                                            }))
                                        }
                                        className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92] disabled:bg-gray-100"
                                    />
                                </div>
                            </div>

                            {Array.isArray(classifyModal.item.unscannedQrUuids) &&
                                classifyModal.item.unscannedQrUuids.length > 0 && (
                                    <div>
                                        <label className="text-xs font-semibold text-gray-700 block mb-1">
                                            Specific Unscanned QR UUID (Optional)
                                        </label>
                                        <select
                                            value={classifyModal.uuid}
                                            onChange={(e) =>
                                                setClassifyModal((prev) => ({
                                                    ...prev,
                                                    uuid: e.target.value,
                                                    qty: e.target.value ? "1" : prev.qty,
                                                }))
                                            }
                                            className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs font-mono text-gray-800 outline-none focus:border-[#084E92]"
                                        >
                                            <option value="">Any / Bulk Quantity</option>
                                            {classifyModal.item.unscannedQrUuids.map((u) => (
                                                <option key={u} value={u}>
                                                    {u}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                            <div>
                                <label className="text-xs font-semibold text-gray-700 block mb-1">
                                    Remarks
                                </label>
                                <textarea
                                    rows={2}
                                    value={classifyModal.remarks}
                                    onChange={(e) =>
                                        setClassifyModal((prev) => ({ ...prev, remarks: e.target.value }))
                                    }
                                    placeholder="Optional details about why this item was not scanned..."
                                    className="w-full p-2.5 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                                />
                            </div>

                            {classifyModal.error && (
                                <p className="text-xs font-medium text-red-600">{classifyModal.error}</p>
                            )}

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    disabled={classifyModal.saving}
                                    onClick={() => setClassifyModal((prev) => ({ ...prev, isOpen: false }))}
                                    className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={classifyModal.saving}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#084E92] hover:bg-[#00376C] rounded-xl cursor-pointer disabled:opacity-50"
                                >
                                    {classifyModal.saving && <Loader2 size={13} className="animate-spin" />}
                                    <span>Save Classification</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Submit for Approval Modal */}
            {submitModal.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-md">
                        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70 rounded-t-2xl">
                            <h3 className="text-sm font-bold text-gray-900">Submit Audit for Approval</h3>
                            <div className="flex items-center gap-1.5">
                                <div className="relative group">
                                    <button
                                        type="button"
                                        aria-label="Submission Info"
                                        className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 p-1 rounded-lg cursor-pointer transition"
                                    >
                                        <Info size={16} />
                                    </button>
                                    <div className="pointer-events-none opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-within:opacity-100 group-focus-within:visible transition-all duration-150 absolute right-0 top-full mt-1.5 w-72 p-3 rounded-xl bg-gray-900 text-white text-[11px] leading-relaxed shadow-lg z-30">
                                        Once submitted, the audit moves to <strong>PENDING_APPROVAL</strong> and becomes read-only for supervisor review.
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={submitModal.saving}
                                    onClick={() => setSubmitModal((prev) => ({ ...prev, isOpen: false }))}
                                    className="text-gray-400 hover:text-gray-600 p-1 rounded-lg cursor-pointer"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        <form onSubmit={handleSubmitForApproval} className="p-5 space-y-4 text-xs">
                            <div>
                                <textarea
                                    rows={3}
                                    disabled={submitModal.saving}
                                    value={submitModal.comment}
                                    onChange={(e) =>
                                        setSubmitModal((prev) => ({ ...prev, comment: e.target.value }))
                                    }
                                    placeholder="Add summary or remarks for the supervisor..."
                                    className="w-full p-2.5 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    disabled={submitModal.saving}
                                    onClick={() => setSubmitModal((prev) => ({ ...prev, isOpen: false }))}
                                    className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitModal.saving}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl cursor-pointer disabled:opacity-50"
                                >
                                    {submitModal.saving ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                                    <span>Submit for Approval</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Confirm Cancel Modal */}
            {cancelModal.isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-md p-5 space-y-4 text-xs">
                        <h3 className="text-sm font-bold text-gray-900">Cancel Asset Audit Event?</h3>
                        <p className="text-gray-600">
                            This will permanently move the audit event to <strong>CANCELLED</strong>.
                        </p>
                        <div>
                            <label className="text-xs font-semibold text-gray-700 block mb-1">
                                Cancellation Reason (Optional)
                            </label>
                            <input
                                type="text"
                                value={cancelModal.remarks}
                                onChange={(e) => setCancelModal((prev) => ({ ...prev, remarks: e.target.value }))}
                                placeholder="Reason for cancelling..."
                                className="w-full h-10 px-3 bg-white border border-[#C3C6D1] rounded-xl text-xs text-gray-800 outline-none focus:border-[#084E92]"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                disabled={cancelModal.saving}
                                onClick={() => setCancelModal({ isOpen: false, remarks: "", saving: false })}
                                className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
                            >
                                Keep Audit
                            </button>
                            <button
                                type="button"
                                disabled={cancelModal.saving}
                                onClick={handleConfirmCancel}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl cursor-pointer disabled:opacity-50"
                            >
                                {cancelModal.saving && <Loader2 size={13} className="animate-spin" />}
                                <span>Confirm Cancel</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </Container>
    );
};
export default CreateAuditEvent;
