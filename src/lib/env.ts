export { isFileSystemAccessSupported } from "./storage/handleStore";

/**
 * Permanent URL pointing to the newest published desktop release.
 * Can be overridden with `VITE_DOWNLOAD_URL`.
 */
export const DOWNLOAD_URL: string =
  import.meta.env.VITE_DOWNLOAD_URL?.trim() ||
  "https://github.com/BasicExp/write-plenumonary/releases/latest";
