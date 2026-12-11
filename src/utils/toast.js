import { toast } from "sonner";

/**
 * Single fixed toast ID so only ONE toast is ever active in the UI.
 * Prevents N stacked/queued toasts from appearing and hiding one after another.
 */
const GLOBAL_TOAST_ID = "app-global-toast";
const DEDUPE_WINDOW_MS = 1200;
const GLOBAL_ERROR_LOCK_MS = 150;

let lastToast = { type: null, message: "", timestamp: 0 };
let lastGlobalErrorAt = 0;

const isCanceledError = (err) =>
  err?.name === "CanceledError" ||
  err?.name === "AbortError" ||
  err?.code === "ERR_CANCELED" ||
  err?.message === "canceled";

const isNetworkErr = (err) =>
  err?.code === "ERR_NETWORK" ||
  (err?.name === "AxiosError" && !err?.response) ||
  err?.message === "Network Error" ||
  (typeof err?.message === "string" &&
    err.message.toLowerCase().includes("network error"));

export const getApiErrorMessage = (
  err,
  fallback = "Something went wrong. Please try again.",
) => {
  if (typeof err === "string") return err;
  if (isNetworkErr(err)) return "Network Error";

  const data = err?.response?.data || err?.data;
  if (data) {
    if (data.errorMessage) return data.errorMessage;
    if (data.message) return data.message;
    if (data.error) {
      return typeof data.error === "string"
        ? data.error
        : data.error.message || data.error.errorMessage;
    }
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      const first = data.errors[0];
      return typeof first === "string"
        ? first
        : first?.message || first?.errorMessage;
    }
    if (data.msg && data.msg !== "FAILED" && data.msg !== "ERROR") {
      return data.msg;
    }
    if (typeof data === "string") return data;
  }
  return err?.errorMessage || err?.message || fallback;
};

const showSingleToast = (type, message, options = {}) => {
  if (!message) return undefined;

  const normalizedMsg =
    typeof message === "string" ? message.trim() : String(message);
  if (!normalizedMsg) return undefined;

  const now = Date.now();
  if (
    lastToast.type === type &&
    lastToast.message === normalizedMsg &&
    now - lastToast.timestamp < DEDUPE_WINDOW_MS
  ) {
    return GLOBAL_TOAST_ID;
  }

  lastToast = { type, message: normalizedMsg, timestamp: now };

  // Strip per-call position/id/duration overrides so style & behavior stay uniform across the system
  const { id: _id, position: _pos, duration: _dur, ...safeOptions } = options || {};
  const payload = {
    description: undefined,
    action: undefined,
    cancel: undefined,
    ...safeOptions,
    id: GLOBAL_TOAST_ID,
  };

  switch (type) {
    case "success":
      return toast.success(normalizedMsg, payload);
    case "warning":
      return toast.warning(normalizedMsg, payload);
    case "error":
      return toast.error(normalizedMsg, payload);
    case "info":
      return toast.info(normalizedMsg, payload);
    default:
      return toast(normalizedMsg, payload);
  }
};

export const notify = {
  /** Green toast for successful actions */
  success: (message, options = {}) =>
    showSingleToast("success", message, options),

  /** Amber toast for client-side validations and business restrictions */
  warning: (message, options = {}) =>
    showSingleToast("warning", message, options),

  /** Alias for validation/restriction messages (renders with warning/amber style) */
  validation: (message, options = {}) =>
    showSingleToast("warning", message, options),

  /** Red toast for backend/server/network errors */
  error: (errOrMessage, fallback, options = {}) => {
    if (isCanceledError(errOrMessage)) return undefined;

    // Skip if axiosInstance already displayed a global error toast for this error
    if (
      errOrMessage &&
      typeof errOrMessage === "object" &&
      errOrMessage.isHandled
    ) {
      return undefined;
    }

    // If axiosInstance just toasted a backend error in the same promise turn and a catch block
    // calls notify.error("Generic fallback") without passing `err`, keep the backend error visible
    const now = Date.now();
    if (
      typeof errOrMessage === "string" &&
      !options?.fromInterceptor &&
      now - lastGlobalErrorAt < GLOBAL_ERROR_LOCK_MS
    ) {
      return GLOBAL_TOAST_ID;
    }

    let msg;
    if (typeof errOrMessage === "string") {
      msg = errOrMessage;
    } else {
      msg = getApiErrorMessage(errOrMessage, fallback);
    }

    if (options?.fromInterceptor) {
      lastGlobalErrorAt = now;
    }

    const { fromInterceptor: _fi, ...restOptions } = options || {};
    return showSingleToast("error", msg, restOptions);
  },

  /** Blue toast for neutral informational messages */
  info: (message, options = {}) =>
    showSingleToast("info", message, options),

  /** Generic neutral toast mapped to info for consistent styling */
  message: (message, options = {}) =>
    showSingleToast("info", message, options),

  dismiss: () => toast.dismiss(GLOBAL_TOAST_ID),
};
