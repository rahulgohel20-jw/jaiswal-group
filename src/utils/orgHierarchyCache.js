/**
 * Shared reader for the org hierarchy cache stored in sessionStorage.
 * Key format: `org_hierarchy_cache_{orgId}` (e.g. org_hierarchy_cache_18)
 */

const CACHE_PREFIX = 'org_hierarchy_cache_';

const safeParse = (raw) => {
    try {
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

export const readOrgHierarchyCache = () => {
    try {
        const keys = [];
        for (let i = 0; i < sessionStorage.length; i += 1) {
            const key = sessionStorage.key(i);
            if (key && key.startsWith(CACHE_PREFIX)) keys.push(key);
        }
        for (const key of keys) {
            const parsed = safeParse(sessionStorage.getItem(key));
            if (parsed && Array.isArray(parsed.outlets)) return parsed;
        }
        return null;
    } catch {
        return null;
    }
};

/** Units (outlets): [{ id, name }] */
export const getUnits = () => {
    const cache = readOrgHierarchyCache();
    return (cache?.outlets || [])
        .map((o) => ({
            id: Number(o?.id ?? o?.internalId ?? 0),
            name: o?.name || o?.subOutletName || o?.locationName || '',
        }))
        .filter((o) => o.id > 0 && o.name);
};

/** Sub units of one unit: [{ id, name }] (uses subOutletsByOutletId, not the flat list) */
export const getSubUnits = (unitId) => {
    if (!unitId) return [];
    const cache = readOrgHierarchyCache();
    const list = cache?.subOutletsByOutletId?.[String(unitId)] || [];
    return list
        .map((s) => ({
            id: Number(s?.id ?? s?.internalId ?? 0),
            name: s?.subOutletName || s?.name || s?.locationName || '',
        }))
        .filter((s) => s.id > 0 && s.name);
};