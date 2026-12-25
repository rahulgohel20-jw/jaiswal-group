import { ArrowLeft, Building2, ClipboardList, Info, MapPin, Save, Store, Users, Wrench } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useLocation } from 'react-router';
import { Container } from "@/components/common/container";
import { PageHeader } from "@/components/common/PageHeader";
import { usePagePermissions } from '@/utils/permissions';
import { AccessDenied } from '@/components/common/AccessDenied';
import SearchableSelect from '../../../utils/SearchableSelect';
import {
    getRegisteredCompany,
    createAssetMaintenance,
    updateAssetMaintenance,
    getAllAssetsMaintenance,
    getAssetMaintenanceById,
    getAssetById,
    getAssignmentsByAssetId,
    getAllActiveAssignAssets,
} from '../../../services/apiServices';
import { usePaginatedAssets } from '@/hooks/usePaginatedAssets';
import { getUserIdFromToken } from '../../../utils/auth';

const inputCls =
    'w-full border border-gray-200 rounded-lg px-3.5 py-2.5 text-sm text-gray-800 ' +
    'placeholder-gray-400 outline-none transition focus:border-blue-400 focus:ring-1 focus:ring-blue-300 hover:border-gray-300';

const STATUS_OPTIONS = [
    { value: 'COMPLETED', label: 'Completed' },
    { value: 'PENDING', label: 'Pending' },
    { value: 'IN_PROGRESS', label: 'In Progress' },
];

// Org type -> friendly badge label, shown next to the "Company" label
// once something is picked (mirrors AddAssignAsset's Companies field).
const ORG_TYPE_META = {
    GROUP: { label: 'Group', icon: Users },
    SUB_COMPANY: { label: 'Company', icon: Building2 },
    OUTLET: { label: 'Unit', icon: Store },
};
const orgTypeLabel = (orgType) => ORG_TYPE_META[orgType]?.label ?? '—';

// yyyy-MM-dd (native date input) -> dd/MM/yyyy (API format)
const toApiDate = (isoDate) => {
    if (!isoDate) return '';
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
};

// dd/MM/yyyy (API format) -> yyyy-MM-dd (native date input)
const toInputDate = (apiDate) => {
    if (!apiDate) return '';
    const [day, month, year] = apiDate.split('/');
    if (!day || !month || !year) return '';
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
};

const unwrapList = (response) => {
    const raw = response?.data?.data ?? response?.data?.content ?? response?.data ?? [];
    return Array.isArray(raw) ? raw : [];
};

const extractAssignmentsForAsset = (response, assetId) => {
    const payload = response?.data?.data ?? response?.data ?? response;
    if (!payload) return [];
    let list = [];
    if (Array.isArray(payload)) {
        list = payload;
    } else if (Array.isArray(payload?.content)) {
        list = payload.content;
    } else if (typeof payload === 'object') {
        const byKey = payload[String(assetId)] ?? payload[Number(assetId)];
        if (Array.isArray(byKey)) {
            list = byKey;
        } else if (byKey && typeof byKey === 'object') {
            list = [byKey];
        } else if (payload.assetId != null || payload.companiesId != null || payload.organizationId != null) {
            list = [payload];
        }
    }
    const matching = list.filter((item) => item && (item.assetId == null || Number(item.assetId) === Number(assetId)));
    const activeFirst = matching.filter((item) => item.active !== false && item.isActive !== false);
    return activeFirst.length > 0 ? activeFirst : matching;
};

const resolveCompanyAndUnitFromSources = (sources = [], organizations = []) => {
    if (!Array.isArray(organizations) || organizations.length === 0) return null;

    const flatSources = [];
    (sources ?? []).forEach((src) => {
        if (!src || typeof src !== 'object') return;
        flatSources.push(src);
        const nestedAssigns = Array.isArray(src.assignments)
            ? src.assignments
            : Array.isArray(src.assetAssignments)
                ? src.assetAssignments
                : [];
        nestedAssigns.forEach((a) => {
            if (a && typeof a === 'object' && a.active !== false && a.isActive !== false) {
                flatSources.push(a);
            }
        });
    });

    const candidateIds = [];
    flatSources.forEach((src) => {
        [
            src.outletId,
            src.unitId,
            src.companiesId,
            src.assignedOrganizationId,
            src.assignedOrgId,
            src.organizationId,
            src.orgId,
            src.companyId,
            src.outlet?.id,
            src.unit?.id,
            src.organization?.id,
            src.company?.id,
        ].forEach((val) => {
            if (val != null && val !== '' && Number(val) > 0) {
                candidateIds.push(String(val));
            }
        });
    });

    let matchedOutlet = null;
    let matchedCompanyOrGroup = null;

    for (const cid of candidateIds) {
        const org = organizations.find((o) => String(o.id) === cid);
        if (!org) continue;
        if (org.orgType === 'OUTLET' && !matchedOutlet) {
            matchedOutlet = org;
        } else if ((org.orgType === 'SUB_COMPANY' || org.orgType === 'GROUP') && !matchedCompanyOrGroup) {
            matchedCompanyOrGroup = org;
        }
    }

    if (matchedOutlet) {
        const parentCompany =
            matchedOutlet.parentId != null
                ? organizations.find((o) => String(o.id) === String(matchedOutlet.parentId))
                : null;
        return {
            company: parentCompany
                ? String(parentCompany.id)
                : matchedCompanyOrGroup
                    ? String(matchedCompanyOrGroup.id)
                    : (matchedOutlet.parentId != null ? String(matchedOutlet.parentId) : ''),
            unit: String(matchedOutlet.id),
        };
    }

    if (matchedCompanyOrGroup) {
        return {
            company: String(matchedCompanyOrGroup.id),
            unit: '',
        };
    }

    // Fallback by organization/unit name if IDs were not included on the asset/assignment payload
    const candidateNames = [];
    flatSources.forEach((src) => {
        [
            src.unitName,
            src.outletName,
            src.companiesName,
            src.organizationName,
            src.orgName,
            src.companyName,
        ].forEach((name) => {
            const trimmed = String(name ?? '').trim().toLowerCase();
            if (trimmed && trimmed !== '-' && trimmed !== '—') {
                candidateNames.push(trimmed);
            }
        });
    });

    for (const cname of candidateNames) {
        const org = organizations.find((o) => {
            const orgName = String(o.companyNameEnglish || o.organizationName || o.name || '').trim().toLowerCase();
            return orgName && orgName === cname;
        });
        if (!org) continue;
        if (org.orgType === 'OUTLET' && !matchedOutlet) {
            matchedOutlet = org;
        } else if ((org.orgType === 'SUB_COMPANY' || org.orgType === 'GROUP') && !matchedCompanyOrGroup) {
            matchedCompanyOrGroup = org;
        }
    }

    if (matchedOutlet) {
        return {
            company: matchedOutlet.parentId != null
                ? String(matchedOutlet.parentId)
                : (matchedCompanyOrGroup ? String(matchedCompanyOrGroup.id) : ''),
            unit: String(matchedOutlet.id),
        };
    }

    if (matchedCompanyOrGroup) {
        return {
            company: String(matchedCompanyOrGroup.id),
            unit: '',
        };
    }

    return null;
};


const mapMaintenanceToForm = (record) => ({
    assetId: record.assetId != null ? String(record.assetId) : "",
    company: "", // resolved separately once `organizations` has loaded
    unit: "",
    maintenanceDate: toInputDate(record.maintenanceDate),
    engineerName: record.engineerName ?? "",
    complaint: record.complaint ?? "",
    actionTaken: record.actionTaken ?? "",
    maintenanceCost: record.cost != null ? String(record.cost) : "",
    downtime: record.downtimeHours != null ? String(record.downtimeHours) : "",
    status: record.status ?? "",
    nextServiceDate: toInputDate(record.nextServiceDate),
});

const initialForm = {
    assetId: "",
    company: "", // Companies dropdown: holds a GROUP or SUB_COMPANY id
    unit: "", // Unit dropdown: holds an OUTLET id, scoped under `company`
    maintenanceDate: "",
    engineerName: "",
    complaint: "",
    actionTaken: "",
    maintenanceCost: "",
    downtime: "",
    status: "",
    nextServiceDate: "",
};



const AddAssetsMaintenanceLog = () => {
    const { canAdd, canView } = usePagePermissions('Asset Maintenance');
    const navigate = useNavigate();
    const location = useLocation();
    const { id } = useParams();
    const isEditMode = Boolean(id);

    const [form, setForm] = useState(initialForm);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    const {
        assets,
        assetOptions,
        loading: loadingAssets,
        loadingMore: loadingAssetsMore,
        hasMore: hasMoreAssets,
        handleSearch: handleAssetSearch,
        handleLoadMore: handleLoadMoreAssets,
    } = usePaginatedAssets({
        pageSize: 20,
        selectedAssetId: form.assetId,
    });

    const [organizations, setOrganizations] = useState([]);
    const [loadingOrganizations, setLoadingOrganizations] = useState(false);

    const [fetchedRecord, setFetchedRecord] = useState( null);
    const [loadingRecord, setLoadingRecord] = useState(false);

    const assetLookupSeqRef = useRef(0);
    const activeAssignmentsCacheRef = useRef(null);
    const autoFilledFromAssetRef = useRef(false);
    const pendingAssetSourcesRef = useRef(null);

    // Load the full Group/Company/Outlet org list once
    useEffect(() => {
        const loadOrganizations = async () => {
            setLoadingOrganizations(true);

            try {
                const response = await getRegisteredCompany();
                setOrganizations(unwrapList(response));
            } catch (error) {
                console.error(error);
            } finally {
                setLoadingOrganizations(false);
            }
        };

        loadOrganizations();
    }, []);


    useEffect(() => {
        if (!isEditMode || fetchedRecord) return;

        const loadRecord = async () => {
            setLoadingRecord(true);

            try {
                const response = await getAssetMaintenanceById(id);
                const record = response?.data?.data ?? response?.data ?? null;

                if (record) setFetchedRecord(record);
            } catch (error) {
                console.error(error);
            } finally {
                setLoadingRecord(false);
            }
        };

        loadRecord();
    }, [isEditMode, id, fetchedRecord]);
    // Populate simple fields as soon as we have the record.
    useEffect(() => {
        if (!fetchedRecord) return;

        setForm((prev) => ({ ...prev, ...mapMaintenanceToForm(fetchedRecord) }));
    }, [fetchedRecord]);

    // Populate company/unit once organizations are loaded (need org list to
    // know whether organizationId refers to a Group, Company, or Outlet).
    useEffect(() => {
        if (!fetchedRecord || organizations.length === 0) return;

        const orgId = fetchedRecord.orgId ;
        const org = (organizations ?? []).find((o) => String(o.id) === String(orgId));

        if (!org) return;

        if (org.orgType === 'OUTLET') {
            setForm((prev) => ({
                ...prev,
                company: org.parentId != null ? String(org.parentId) : "",
                unit: String(org.id),
            }));
        } else {
            // GROUP or SUB_COMPANY was selected directly, with no Unit.
            setForm((prev) => ({
                ...prev,
                company: String(org.id),
                unit: "",
            }));
        }
    }, [fetchedRecord, organizations]);

    // "Company" dropdown = Group + Company (SUB_COMPANY) orgs only.
    const companyOptions = useMemo(
        () =>
            (organizations ?? [])
                .filter((o) => o.orgType === 'GROUP' || o.orgType === 'SUB_COMPANY')
                .map((o) => ({ value: String(o.id), label: o.companyNameEnglish || orgTypeLabel(o.orgType) })),
        [organizations],
    );


    const selectedCompanyOrg = useMemo(() => {
        if (!form.company) return null;
        return (organizations ?? []).find((o) => String(o.id) === String(form.company)) ?? null;
    }, [organizations, form.company]);

    const unitOptions = useMemo(() => {
        if (!selectedCompanyOrg) return [];

        if (selectedCompanyOrg.orgType === 'SUB_COMPANY') {
            return (organizations ?? [])
                .filter((o) => o.orgType === 'OUTLET' && String(o.parentId) === String(selectedCompanyOrg.id))
                .map((o) => ({ value: String(o.id), label: o.companyNameEnglish }));
        }

        // GROUP: outlets belonging to any company under this group (or directly under the group).
        const companyIds = new Set(
            (organizations ?? [])
                .filter((o) => o.orgType === 'SUB_COMPANY' && String(o.parentId) === String(selectedCompanyOrg.id))
                .map((o) => String(o.id)),
        );

        return (organizations ?? [])
            .filter(
                (o) =>
                    o.orgType === 'OUTLET' &&
                    (String(o.parentId) === String(selectedCompanyOrg.id) || companyIds.has(String(o.parentId))),
            )
            .map((o) => ({ value: String(o.id), label: o.companyNameEnglish }));
    }, [organizations, selectedCompanyOrg]);

    const applyResolvedAssetOrg = useCallback(
        (sources) => {
            const resolved = resolveCompanyAndUnitFromSources(sources, organizations);
            if (resolved) {
                autoFilledFromAssetRef.current = true;
                setForm((prev) => ({
                    ...prev,
                    company: resolved.company,
                    unit: resolved.unit,
                }));
                setErrors((prev) => ({ ...prev, company: undefined, unit: undefined }));
                return true;
            }
            return false;
        },
        [organizations],
    );

    // If user selected an asset while organizations were still loading, apply once organizations arrive
    useEffect(() => {
        const pending = pendingAssetSourcesRef.current;
        if (!pending || organizations.length === 0) return;
        if (String(pending.assetId) !== String(form.assetId)) {
            pendingAssetSourcesRef.current = null;
            return;
        }
        const applied = applyResolvedAssetOrg(pending.sources);
        if (!applied && autoFilledFromAssetRef.current) {
            autoFilledFromAssetRef.current = false;
            setForm((prev) => ({ ...prev, company: '', unit: '' }));
        }
        pendingAssetSourcesRef.current = null;
    }, [organizations, form.assetId, applyResolvedAssetOrg]);

    const set = (key, value) => {
        setForm((prev) => ({
            ...prev,
            [key]: value,
        }));
        setErrors((prev) => ({ ...prev, [key]: undefined }));
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        set(name, value);
    };

    const handleAssetChange = async (e) => {
        const newAssetId = e.target.value;
        const seq = ++assetLookupSeqRef.current;

        set('assetId', newAssetId);

        if (!newAssetId) {
            pendingAssetSourcesRef.current = null;
            if (autoFilledFromAssetRef.current) {
                autoFilledFromAssetRef.current = false;
                setForm((prev) => ({ ...prev, company: '', unit: '' }));
            }
            return;
        }

        const listedAsset = (assets ?? []).find((a) => String(a.id) === String(newAssetId)) ?? null;
        const immediateResolved = listedAsset && organizations.length > 0
            ? resolveCompanyAndUnitFromSources([listedAsset], organizations)
            : null;

        if (immediateResolved) {
            applyResolvedAssetOrg([listedAsset]);
            // If we already found a specific OUTLET unit on the listed asset, no extra assignment fetch needed
            if (immediateResolved.unit) {
                pendingAssetSourcesRef.current = null;
                return;
            }
        }

        try {
            const [assignRes, detailRes] = await Promise.allSettled([
                getAssignmentsByAssetId(newAssetId, { skipGlobalToast: true, skipGlobalLoader: true }),
                getAssetById(newAssetId),
            ]);

            if (seq !== assetLookupSeqRef.current) return;

            const assetAssignments =
                assignRes.status === 'fulfilled'
                    ? extractAssignmentsForAsset(assignRes.value, newAssetId)
                    : [];
            const detailAsset =
                detailRes.status === 'fulfilled'
                    ? (detailRes.value?.data?.data ?? detailRes.value?.data ?? null)
                    : null;

            const combinedSources = [
                ...assetAssignments,
                ...(detailAsset ? [detailAsset] : []),
                ...(listedAsset ? [listedAsset] : []),
            ];

            let matched = organizations.length > 0
                ? resolveCompanyAndUnitFromSources(combinedSources, organizations)
                : null;

            // Fallback: fetch active assignments list (cached) when asset detail & /assets/assignments have no org
            if (!matched && assetAssignments.length === 0) {
                try {
                    if (!Array.isArray(activeAssignmentsCacheRef.current)) {
                        const allAssignRes = await getAllActiveAssignAssets();
                        activeAssignmentsCacheRef.current = unwrapList(allAssignRes);
                    }
                    if (seq !== assetLookupSeqRef.current) return;

                    const fallbackMatches = (activeAssignmentsCacheRef.current ?? []).filter(
                        (a) => Number(a.assetId) === Number(newAssetId) && a.active !== false,
                    );
                    if (fallbackMatches.length > 0) {
                        combinedSources.unshift(...fallbackMatches);
                        matched = organizations.length > 0
                            ? resolveCompanyAndUnitFromSources(combinedSources, organizations)
                            : null;
                    }
                } catch {
                    // Ignore fallback failure; user can still select company/unit manually
                }
            }

            if (seq !== assetLookupSeqRef.current) return;

            if (organizations.length === 0) {
                pendingAssetSourcesRef.current = { assetId: newAssetId, sources: combinedSources };
                return;
            }

            if (matched) {
                applyResolvedAssetOrg(combinedSources);
            } else if (autoFilledFromAssetRef.current) {
                autoFilledFromAssetRef.current = false;
                setForm((prev) => ({ ...prev, company: '', unit: '' }));
            }
        } catch (err) {
            console.error('Failed to auto-fill company and unit for asset:', err);
        }
    };

    // Switching Company resets Unit, since Unit is scoped under Company.
    const handleCompanyChange = (e) => {
        const newCompanyId = e.target.value;
        autoFilledFromAssetRef.current = false;
        pendingAssetSourcesRef.current = null;
        setForm((prev) => ({ ...prev, company: newCompanyId, unit: '' }));
        setErrors((prev) => ({ ...prev, company: undefined }));
    };

    const handleUnitChange = (e) => {
        autoFilledFromAssetRef.current = false;
        pendingAssetSourcesRef.current = null;
        set('unit', e.target.value);
    };

    const handleSelectChange = (e) => {
        const { name, value } = e.target;
        set(name, value);
    };
    const handleNumericChange = (e) => {
    const { name, value } = e.target;

    if (value === "" || /^\d*\.?\d*$/.test(value)) {
        set(name, value);
    }
};

    const Label = ({ children, required, hint }) => (
        <label className="flex items-center gap-1 text-sm font-medium text-gray-700 mb-1.5">
            {children}
            {required && <span className="text-red-500">*</span>}
            {hint && (
                <span className="w-3.5 h-3.5 rounded-full border border-gray-300 text-[9px] leading-3.25 text-gray-400 text-center font-semibold">
                    i
                </span>
            )}
        </label>
    );

    if (!canView || !canAdd) {
        return <AccessDenied pageTitle={isEditMode ? "Edit Maintenance Log" : "Add Maintenance Log"} />;
    }

    const validate = () => {
        const nextErrors = {};

        if (!form.assetId) nextErrors.assetId = "Asset is required";
        if (!form.company) nextErrors.company = "Company is required";

        setErrors(nextErrors);

        return Object.keys(nextErrors).length === 0;
    };

    const buildPayload = () => {
        const createdBy = getUserIdFromToken() || 0;
        const orgId  = Number(form.unit || form.company) || 0;

        return {
            actionTaken: form.actionTaken,
            assetId: Number(form.assetId) || 0,
            complaint: form.complaint,
            cost: Number(form.maintenanceCost) || 0,
            createdBy,
            downtimeHours: Number(form.downtime) || 0,
            engineerName: form.engineerName,
            maintenanceDate: toApiDate(form.maintenanceDate),
            nextServiceDate: toApiDate(form.nextServiceDate),
            status: form.status || "PENDING",
            orgId ,
        };
    };

    const handleSave = async (addAnother = false) => {
        if (!validate()) return;

        setSubmitting(true);

        try {
            const payload = buildPayload();

            if (isEditMode) {
                await updateAssetMaintenance(Number(id), payload);
                navigate('/assets/asset-maintenance');
            } else {
                await createAssetMaintenance(payload);

                if (addAnother) {
                    assetLookupSeqRef.current += 1;
                    autoFilledFromAssetRef.current = false;
                    pendingAssetSourcesRef.current = null;
                    setForm(initialForm);
                } else {
                    navigate('/assets/asset-maintenance');
                }
            }
        } catch (error) {
            console.error(error);
        } finally {
            setSubmitting(false);
        }
    };

    const handleReset = () => {
        assetLookupSeqRef.current += 1;
        autoFilledFromAssetRef.current = false;
        pendingAssetSourcesRef.current = null;
        if (isEditMode && fetchedRecord) {
            setForm((prev) => ({ ...prev, ...mapMaintenanceToForm(fetchedRecord) }));
        } else {
            setForm(initialForm);
        }
        setErrors({});
    };

    const saveLabel = isEditMode
        ? (submitting ? 'Updating...' : 'Update Maintenance Log')
        : (submitting ? 'Saving...' : 'Save Maintenance Log');

    return (
       <Container>
         <div className="mx-auto pt-2 pb-6 space-y-3.5">
            <PageHeader
                title={isEditMode ? 'Update Maintenance Log' : 'Maintenance Log Registration'}
                description=''
                actions={
                    <button
                        type="button"
                        onClick={() => navigate('/assets/asset-maintenance')}
                        className="flex items-center gap-1.5 text-sm font-semibold text-[#084E92] hover:text-[#063b6f] cursor-pointer bg-transparent border-0 p-0 shrink-0"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Back to List
                    </button>
                }
            />

            <div className="mt-8 border rounded-2xl shadow-2xs flex flex-col">
                {loadingRecord && (
                    <div className="px-6 pt-6 text-sm text-gray-500">
                        Loading maintenance record...
                    </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 p-6">

                    <div>
                        <div className="flex items-center gap-2 mb-5">
                            <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center text-[#084E92]">
                                <ClipboardList className="w-4 h-4" />
                            </div>

                            <h2 className="font-semibold text-gray-800">
                                Asset Information
                            </h2>
                        </div>

                        <div className="space-y-4">

                            {/* Asset */}
                            <div>
                                <Label required>Asset</Label>

                                <SearchableSelect
                                    name="assetId"
                                    value={form.assetId}
                                    onChange={handleAssetChange}
                                    placeholder={loadingAssets && assetOptions.length === 0 ? "Loading assets..." : "Select Asset..."}
                                    options={assetOptions}
                                    onSearch={handleAssetSearch}
                                    onLoadMore={handleLoadMoreAssets}
                                    hasMore={hasMoreAssets}
                                    loading={loadingAssets}
                                    loadingMore={loadingAssetsMore}
                                    hasError={!!errors.assetId}
                                />
                                {errors.assetId && (
                                    <p className="text-xs text-red-500 mt-1">{errors.assetId}</p>
                                )}
                            </div>

                            {/* Company + Unit */}
                            <div className="grid sm:grid-cols-2 gap-4 items-center">

                                <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                        <Label required>Company</Label>
                                        {selectedCompanyOrg && (
                                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-blue-50 text-[#084E92] border border-blue-100">
                                                {orgTypeLabel(selectedCompanyOrg.orgType)}
                                            </span>
                                        )}
                                    </div>

                                    <div className="relative">
                                        <SearchableSelect
                                            name="company"
                                            value={form.company}
                                            onChange={handleCompanyChange}
                                            placeholder={loadingOrganizations ? "Loading..." : "Search Group or Company..."}
                                            options={companyOptions}
                                            disabled={loadingOrganizations}
                                            hasError={!!errors.company}
                                        />

                                        {/* <MapPin className="absolute right-10 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" /> */}
                                    </div>
                                    {errors.company && (
                                        <p className="text-xs text-red-500 mt-1">{errors.company}</p>
                                    )}
                                </div>

                                <div className='h-full flex flex-col gap-1.5'>
                                    <Label>Unit</Label>

                                    <SearchableSelect
                                        name="unit"
                                        value={form.unit}
                                        onChange={handleUnitChange}
                                        placeholder={!form.company ? "Select company first" : "Select Unit (Optional)..."}
                                        options={unitOptions}
                                        disabled={!form.company}
                                    />
                                </div>

                            </div>

                            <div className="grid sm:grid-cols-2 gap-4">

                                <div>
                                    <Label>Date</Label>

                                    <input
                                        type="date"
                                        name="maintenanceDate"
                                        value={form.maintenanceDate}
                                        onChange={handleInputChange}
                                        className={inputCls}
                                    />
                                </div>

                                <div>
                                    <Label>Engineer Name</Label>

                                    <input
                                        name="engineerName"
                                        value={form.engineerName}
                                        onChange={handleInputChange}
                                        className={inputCls}
                                        placeholder="John Doe"
                                    />
                                </div>

                            </div>

                            {/* Complaint */}
                            <div>
                                <Label>Complaint Description</Label>

                                <textarea
                                    name="complaint"
                                    value={form.complaint}
                                    onChange={handleInputChange}
                                    rows={5}
                                    placeholder="Describe the issue reported..."
                                    className={`${inputCls} resize-none`}
                                />
                            </div>

                        </div>
                    </div>

                    <div>

                        <div className="flex items-center gap-2 mb-5">

                            <div className="w-8 h-8 rounded-lg bg-blue-50 flex items-center justify-center text-[#084E92]">
                                <Wrench className="w-4 h-4" />
                            </div>

                            <h2 className="font-semibold text-gray-800">
                                Service Details
                            </h2>

                        </div>

                        <div className="space-y-4">

                            {/* Action */}
                            <div>
                                <Label>Action Taken</Label>

                                <textarea
                                    name="actionTaken"
                                    value={form.actionTaken}
                                    onChange={handleInputChange}
                                    rows={4}
                                    className={`${inputCls} resize-none`}
                                    placeholder="Detail the repairs performed..."
                                />
                            </div>

                            {/* Cost + Downtime */}

                            <div className="grid sm:grid-cols-2 gap-4">

                                <div>
                                    <Label>Maintenance Cost</Label>

                                    <div className="relative">
                                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">
                                           ₹
                                        </span>

                                        <input
                                            name="maintenanceCost"
                                            value={form.maintenanceCost}
                                            onChange={handleNumericChange}
                                            className={`${inputCls} pl-7`}
                                            placeholder="0.00"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <Label>Downtime (Hours)</Label>

                                    <div className="relative">
                                        <input
                                            name="downtime"
                                            value={form.downtime}
                                           onChange={handleNumericChange}
                                            className={`${inputCls} pr-12`}
                                            placeholder="e.g. 4.5"
                                        />

                                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400">
                                            HRS
                                        </span>
                                    </div>
                                </div>

                            </div>

                            {/* Status + Next Service */}

                            <div className="grid sm:grid-cols-2 gap-4">

                                <div>
                                    <Label>Status</Label>

                                    <SearchableSelect
                                        name="status"
                                        value={form.status}
                                        onChange={handleSelectChange}
                                        placeholder="Select Status..."
                                        options={STATUS_OPTIONS}
                                    />
                                </div>

                                <div>
                                    <Label>Next Service Date</Label>

                                    <input
                                        type="date"
                                        name="nextServiceDate"
                                        value={form.nextServiceDate}
                                        onChange={handleInputChange}
                                        className={inputCls}
                                    />
                                </div>

                            </div>

                            {/* Information Box */}

                            <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 flex gap-3">

                                <Info className="w-5 h-5 text-[#084E92] mt-0.5" />

                                <p className="text-xs leading-5 text-gray-700">
                                    Maintenance history for this asset will be updated
                                    automatically upon saving this log. Notifications
                                    will be sent to the department head.
                                </p>

                            </div>

                        </div>

                    </div>

                </div>
                {/* Footer Actions */}
                <div className="border-t border-[#DCE5EF] mt-8 p-6 mx-6">
                    <div className="flex items-center justify-end flex-wrap gap-4">

                        {/* Right Side */}
                        <div className="flex items-center gap-3 flex-col md:flex-row">

                            {!isEditMode && (
                                <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleSave(true)}
                                    className="px-6 py-2.5 cursor-pointer rounded-lg text-sm border border-[#084E92] text-[#084E92] font-semibold hover:bg-blue-50 transition disabled:opacity-60"
                                >
                                    Save & Add Another
                                </button>
                            )}

                            <button
                                type="button"
                                disabled={submitting || loadingRecord}
                                onClick={() => handleSave(false)}
                                className="px-6 py-2.5 cursor-pointer rounded-lg text-sm bg-[#084E92] text-white font-semibold hover:bg-[#073e77] transition disabled:opacity-60"
                            >
                                {saveLabel}
                            </button>

                        </div>

                    </div>
                </div>
            </div>

        </div>
       </Container>
    )
}

export default AddAssetsMaintenanceLog;