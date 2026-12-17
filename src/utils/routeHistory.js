const MODULE_STORAGE_PREFIX = 'ERP_MODULE_';
const LEGACY_LAST_PATH_PREFIX = 'ERP_LAST_PATH_';

let currentPathname = '';
let previousPathname = '';
let legacyKeysCleaned = false;

// Tracks active module state keys so navigating outside a module and its child routes
// cleans up stale sessionStorage entries instead of leaving them behind.
const registeredModules = new Map();

function cleanLegacyLastPathKeys() {
  if (legacyKeysCleaned || typeof window === 'undefined' || !window.sessionStorage) {
    return;
  }
  legacyKeysCleaned = true;
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(LEGACY_LAST_PATH_PREFIX)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

export function matchesRoutePattern(pathname, pattern) {
  if (!pathname || !pattern) return false;
  const cleanPath = pathname.split('?')[0].split('#')[0];
  const cleanPattern = pattern.split('?')[0].split('#')[0];
  if (!cleanPattern) return false;

  if (!cleanPattern.startsWith('/')) {
    return cleanPath.includes(cleanPattern);
  }

  if (cleanPattern.includes(':')) {
    const escaped = cleanPattern
      .split('/')
      .map((segment) =>
        segment.startsWith(':')
          ? '[^/]+'
          : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      )
      .join('/');
    const regex = new RegExp(`^${escaped}(?:/.*)?$`);
    return regex.test(cleanPath);
  }

  const normalizedPattern = cleanPattern.endsWith('/')
    ? cleanPattern.slice(0, -1)
    : cleanPattern;

  return (
    cleanPath === normalizedPattern ||
    cleanPath.startsWith(`${normalizedPattern}/`)
  );
}

function normalizePath(pathname) {
  const clean = (pathname || '').split('?')[0].split('#')[0];
  return clean.length > 1 && clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

function pruneInactiveModuleStates(nextPathname) {
  if (typeof window === 'undefined' || !window.sessionStorage) return;

  const normalizedNext = normalizePath(nextPathname);

  for (const [storageKey, meta] of registeredModules.entries()) {
    const isOwner = normalizedNext === normalizePath(meta.ownerPath);
    const isChild = meta.childRoutePrefixes.some((prefix) =>
      matchesRoutePattern(nextPathname, prefix)
    );

    if (!isOwner && !isChild) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // Ignore storage access errors
      }
      registeredModules.delete(storageKey);
    }
  }
}

export function registerModuleRoute(storageKey, ownerPath, childRoutePrefixes = []) {
  if (!storageKey || !storageKey.startsWith(MODULE_STORAGE_PREFIX)) return;
  registeredModules.set(storageKey, {
    ownerPath,
    childRoutePrefixes: Array.isArray(childRoutePrefixes) ? childRoutePrefixes : [],
  });
}

export function recordRouteRender(pathname) {
  cleanLegacyLastPathKeys();
  if (!pathname || pathname === currentPathname) return;
  previousPathname = currentPathname;
  currentPathname = pathname;
  pruneInactiveModuleStates(pathname);
}

export function getPreviousPathname() {
  return previousPathname;
}

export function getCurrentPathname() {
  if (currentPathname) return currentPathname;
  if (typeof window !== 'undefined') return window.location.pathname;
  return '';
}
