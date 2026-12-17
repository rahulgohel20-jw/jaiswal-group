import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router';
import {
    getCurrentPathname,
    getPreviousPathname,
    matchesRoutePattern,
    registerModuleRoute,
} from '@/utils/routeHistory';

/**
 * Persists filters/selections when returning from child actions/routes,
 * but clears them when arriving fresh from another sidebar module.
 */
export function useModuleState(moduleKey, initialValues, childRoutePrefixes = []) {
    const location = useLocation();
    const storageKey = `ERP_MODULE_${moduleKey}`;
    const childPrefixesRef = useRef(childRoutePrefixes);
    childPrefixesRef.current = childRoutePrefixes;
    const ownerPathRef = useRef(location.pathname);

    const [state, setState] = useState(() => {
        try {
            const raw = sessionStorage.getItem(storageKey);
            const prevPath = getPreviousPathname();

            if (raw) {
                const parsed = JSON.parse(raw);

                // Check if returning from a child route (e.g., /view-recipe/12, /details/5, or /edit)
                const isFromChildRoute = childRoutePrefixes.some((prefix) =>
                    matchesRoutePattern(prevPath, prefix)
                );

                const hasExplicitFlag = Boolean(
                    location.state?.fromChild ||
                    location.state?.preserveFilter ||
                    window.history.state?.usr?.fromChild
                );

                // If coming back from a child screen, KEEP the state
                if (isFromChildRoute || hasExplicitFlag) {
                    return parsed;
                }

                // If coming from another module entirely, clear state
                sessionStorage.removeItem(storageKey);
                return initialValues;
            }
        } catch (e) {
            console.error('Failed to parse module state:', e);
        }
        return initialValues;
    });

    // Register this module's owner and child routes so navigating elsewhere clears stale keys
    useEffect(() => {
        ownerPathRef.current = location.pathname;
        registerModuleRoute(storageKey, location.pathname, childPrefixesRef.current);
    }, [storageKey, location.pathname]);

    // Persist state on change
    useEffect(() => {
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(state));
        } catch (e) {
            console.error('Failed to persist module state:', e);
        }
    }, [storageKey, state]);

    // Clean up module state on unmount if navigating to a non-child route
    useEffect(() => {
        return () => {
            const nextPath = getCurrentPathname();
            const ownerPath = ownerPathRef.current;
            if (!nextPath || nextPath === ownerPath) return;

            const isChild = childPrefixesRef.current.some((prefix) =>
                matchesRoutePattern(nextPath, prefix)
            );
            if (!isChild) {
                try {
                    sessionStorage.removeItem(storageKey);
                } catch {
                    // Ignore storage errors
                }
            }
        };
    }, [storageKey]);

    const resetModuleState = useCallback(() => {
        try {
            sessionStorage.removeItem(storageKey);
        } catch {
            // Ignore storage errors
        }
        setState(initialValues);
    }, [storageKey, initialValues]);

    return [state, setState, resetModuleState];
}

export default useModuleState;