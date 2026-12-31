import axios from "axios";
import { notify } from "../utils/toast";
import { formatRemarks, isRemarksKey, transformRemarksInPayload } from "../utils/textUtils";

const READ_LIKE_POST_URL_RE =
  /(\/auth\/|\/get(all|by|[\W_]|$)|\/list([\W_]|$)|\/filter|\/search|\/report|\/export|\/calculate|\/portion-calculator|\/effective-prices|\/analytics\/|\/raw-material-usage|\/prefill-|\/l1-report|\/generateBarcode|\/screen-data)/i;

let activeRequests = 0;

const updateLoader = (delta, config) => {
  if (!config || config.skipGlobalLoader) return;

  // Only show the global backdrop loader for mutating requests (POST, PUT, DELETE).
  // Background GET requests should not block the user interface.
  const method = config.method?.toUpperCase();
  if (method === 'GET' && !config.showGlobalLoader) return;

  activeRequests += delta;
  if (activeRequests < 0) activeRequests = 0;

  console.log(`[axiosInstance] activeRequests: ${activeRequests}, delta: ${delta}, url: ${config.url}`);

  if (typeof window !== 'undefined') {
    if (activeRequests === 1 && delta > 0) {
      console.log("[axiosInstance] Dispatching show-global-loader event");
      window.dispatchEvent(new CustomEvent("show-global-loader"));
    } else if (activeRequests === 0 && delta < 0) {
      console.log("[axiosInstance] Dispatching hide-global-loader event");
      window.dispatchEvent(new CustomEvent("hide-global-loader"));
    }
  }
};


const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
  timeout: 1800000,
});

axiosInstance.interceptors.request.use((config) => {
  updateLoader(1, config);
  if (config.url?.includes("/v1/api/auth/login")) {
    const systemToken = localStorage.getItem("token");
    config.headers["x-am-authorization"] = systemToken || "__token__";
  } else {
    const userToken = localStorage.getItem("userToken");

    if (userToken) {
      // ✅ Logged-in users: their own userToken
      config.headers["Authorization"] = `Bearer ${userToken}`;
    } else {
      // ✅ Share page users: the owner's userToken passed via URL → sessionStorage
      const shareToken = sessionStorage.getItem("shareToken");
      if (shareToken) {
        config.headers["Authorization"] = `Bearer ${shareToken}`;
      }
    }

    const systemToken = localStorage.getItem("token");
    config.headers["x-am-authorization"] = systemToken || "__token__";
  }

  if (!(config.data instanceof FormData)) {
    config.headers["Content-Type"] = "application/json";
  } else {
    delete config.headers["Content-Type"];
  }

  // Automatically format remarks to Title Case in payload (data), query params, or URL
  // e.g. "contact site manager for further details" -> "Contact Site Manager For Further Details"
  if (config.data) {
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      try {
        for (const [key, val] of Array.from(config.data.entries())) {
          if (isRemarksKey(key) && typeof val === 'string') {
            config.data.set(key, formatRemarks(val));
          }
        }
      } catch (e) {
        console.error('[axiosInstance] Error formatting FormData remarks:', e);
      }
    } else if (typeof config.data === 'string') {
      try {
        const parsed = JSON.parse(config.data);
        if (parsed && typeof parsed === 'object') {
          config.data = JSON.stringify(transformRemarksInPayload(parsed));
        }
      } catch {
        // Not a JSON string, leave unchanged
      }
    } else if (typeof config.data === 'object') {
      config.data = transformRemarksInPayload(config.data);
    }
  }

  if (config.params && typeof config.params === 'object') {
    config.params = transformRemarksInPayload(config.params);
    ['organizationId', 'outletId', 'organizationIds', 'outletIds'].forEach((key) => {
      if (Array.isArray(config.params[key])) {
        config.params[key] = config.params[key].join(',');
      }
    });
  }

  if (typeof config.url === 'string' && /remarks?=/i.test(config.url)) {
    config.url = config.url.replace(/([?&][^&=]*remarks?[^&=]*=)([^&]*)/gi, (match, prefix, val) => {
      try {
        const decoded = decodeURIComponent(val);
        return `${prefix}${encodeURIComponent(formatRemarks(decoded))}`;
      } catch {
        return match;
      }
    });
  }

  return config;
}, (error) => {
  updateLoader(-1, error?.config);
  return Promise.reject(error);
});

export const getNewToken = async () => {
  try {
    const response = await fetch(
      "http://172.105.39.203:38246/api/system-api/admin/token?=null",
      {
        method: "POST",
        headers: {
          "x-am-response-case": "noChange",
          "x-am-response-object-type": "no_action",
          "x-am-meta": "false",
          "x-am-secret": "685e86fde0b506ce98e9f399",
          "x-am-internationalization": "DEFAULT",
          "x-am-run-in-sandbox": "0",
          "x-am-content-type-response": "application/json",
          "x-am-cache-control": "no_action",
          "x-am-get-encrypted-data": "no_encryption",
          "x-am-sandbox-timeout": "13000",
          "x-no-compression": "true",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          authTokenType: "AM",
          authTokenAM: {
            u: "default",
            p: "default",
          },
        }),
      },
    );

    const data = await response.json();
    localStorage.setItem("token", data.data.token);
    return data.data.token;
  } catch (error) {
    console.error("Failed to get new token", error);
    throw error;
  }
};

axiosInstance.interceptors.response.use(
  (response) => {
    updateLoader(-1, response.config);
    const method = response.config?.method?.toUpperCase();
    const skipToast = response.config?.skipGlobalToast;
    const isBlob = response.config?.responseType === 'blob' || (typeof Blob !== 'undefined' && response.data instanceof Blob);

    const data = response.data;
    const isExplicitFailure =
      data &&
      typeof data === 'object' &&
      !isBlob &&
      (data.success === false ||
       data.isSuccess === false ||
       data.status === false ||
       data.status === 'FAILED' ||
       data.status === 'ERROR' ||
       data.status === 'error' ||
       data.result === 'FAILED' ||
       data.result === 'ERROR');

    if (isExplicitFailure) {
      const errMsg =
        data.errorMessage ||
        data.message ||
        data.error ||
        (data.msg && data.msg !== 'FAILED' && data.msg !== 'ERROR' ? data.msg : null) ||
        "Operation failed.";
      if (!skipToast) {
        notify.error(errMsg, undefined, { fromInterceptor: true });
      }
      const customError = new Error(errMsg);
      customError.response = response;
      customError.data = data;
      customError.isHandled = !skipToast;
      return Promise.reject(customError);
    }

    const requestUrl = response.config?.url || "";
    const isReadLikePost = READ_LIKE_POST_URL_RE.test(requestUrl);
    if (method && method !== 'GET' && !skipToast && !isBlob && !isReadLikePost) {
      const msg = response.data?.message || response.data?.msg || "Operation completed successfully.";
      notify.success(msg);
    }
    return response;
  },
  async (error) => {
    updateLoader(-1, error.config);
    if (axios.isCancel(error) || error?.code === "ERR_CANCELED" || error?.name === "CanceledError") {
      return Promise.reject(error);
    }
    const originalRequest = error.config;
    const isSharePage = window.location.pathname.includes("/menu-share");

    const isUnauthorized =
      error.response?.status === 401 &&
      error.response?.data?.errors?.[0]?.message?.includes(
        "Authorization header 'x-am-authorization' is not valid",
      );

    const willRetry = isUnauthorized && !originalRequest?._retry;

    if (error.config && !error.config.skipGlobalToast && !willRetry) {
      const isAuthPath =
        error.config.url?.includes("/auth/login") ||
        error.config.url?.includes("/auth/forgot-password") ||
        error.config.url?.includes("/auth/reset-password") ||
        error.config.url?.includes("/system-api/admin/token");
      if (!isAuthPath) {
        notify.error(error, "An error occurred.", { fromInterceptor: true });
        error.isHandled = true;
      }
    }

    if (isUnauthorized && !originalRequest._retry) {
      originalRequest._retry = true;
      try {
        const newToken = await getNewToken();
        originalRequest.headers["x-am-authorization"] = newToken;
        return axiosInstance(originalRequest);
      } catch (err) {
        localStorage.removeItem("token");
        localStorage.removeItem("userToken");
        localStorage.removeItem("userId");

        if (!isSharePage) {
          window.location.href = "/auth/login"; // ← skip for share users
        }
        return Promise.reject(err);
      }
    }

    if (
      error.response?.status === 401 &&
      originalRequest?.url?.includes("/v1/api/auth/") &&
      !isSharePage // ← skip for share users
    ) {
      localStorage.removeItem("userToken");
      localStorage.removeItem("userData");
      localStorage.removeItem("userId");
      window.location.href = "/auth/login";
      return Promise.reject(error);
    }

    return Promise.reject(error);
  },
);

// === Helpers ===
const inFlightGets = new Map();

function stableSerialize(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableSerialize(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function buildGetDedupeKey(url, params, config = {}) {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('userToken') || sessionStorage.getItem('shareToken') || ''
      : '';
  const tokenSuffix = token ? token.slice(-12) : '';
  const respType = config.responseType || 'json';
  return `${url}|${stableSerialize(params)}|${respType}|${tokenSuffix}`;
}

export const POST = (url, data, config = {}) => axiosInstance.post(url, data, config);
export const GET = (url, params, config = {}) => {
  if (config?.dedupe === false || config?.signal) {
    return axiosInstance.get(url, { params, ...config });
  }
  const key = buildGetDedupeKey(url, params, config);
  const existing = inFlightGets.get(key);
  if (existing) {
    return existing;
  }
  const reqPromise = axiosInstance.get(url, { params, ...config }).finally(() => {
    inFlightGets.delete(key);
  });
  inFlightGets.set(key, reqPromise);
  return reqPromise;
};
export const PUT = (url, data, params, config = {}) => axiosInstance.put(url, data, { params, ...config });
export const DELETE = (url, params, config = {}) => axiosInstance.delete(url, { params, ...config });
export const UPLOAD = (url, formData, config = {}) =>
  axiosInstance.post(url, formData, config);

export default axiosInstance;
