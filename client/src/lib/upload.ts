import type { ApiResponse, StagedUploadDTO } from "@shared/types";
import { ensureCsrfToken } from "./queryClient";

export interface UploadProgressOptions {
  kind?: "image" | "video" | "audio" | "voice" | "document";
  durationMs?: number;
  waveform?: number[];
  onProgress?: (percent: number) => void;
}

export async function uploadMediaWithProgress(
  file: File | Blob,
  fileName: string,
  options: UploadProgressOptions = {},
): Promise<StagedUploadDTO> {
  const csrfToken = await ensureCsrfToken();

  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file, fileName);
    if (options.kind) formData.append("kind", options.kind);
    if (options.durationMs !== undefined) {
      formData.append("durationMs", String(Math.round(options.durationMs)));
    }
    if (options.waveform && options.waveform.length > 0) {
      formData.append("waveform", JSON.stringify(options.waveform));
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads", true);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-CSRF-Token", csrfToken);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && options.onProgress) {
        options.onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as ApiResponse<{ upload: StagedUploadDTO }>;
        if (xhr.status >= 200 && xhr.status < 300 && body.success) {
          resolve(body.data.upload);
        } else {
          reject(new Error(!body.success ? body.error.message : "Upload failed"));
        }
      } catch {
        reject(new Error(`Upload failed with status ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(formData);
  });
}

export async function uploadAvatarFile(file: File): Promise<string> {
  const csrfToken = await ensureCsrfToken();
  const formData = new FormData();
  formData.append("file", file, file.name);

  const res = await fetch("/api/uploads/avatar", {
    method: "POST",
    credentials: "include",
    headers: { "X-CSRF-Token": csrfToken },
    body: formData,
  });

  const body = (await res.json()) as ApiResponse<{ avatarUrl: string }>;
  if (!res.ok || !body.success) {
    throw new Error(!body.success ? body.error.message : "Avatar upload failed");
  }
  return body.data.avatarUrl;
}

export async function uploadWallpaperFile(file: File): Promise<string> {
  const csrfToken = await ensureCsrfToken();
  const formData = new FormData();
  formData.append("file", file, file.name);

  const res = await fetch("/api/uploads/wallpaper", {
    method: "POST",
    credentials: "include",
    headers: { "X-CSRF-Token": csrfToken },
    body: formData,
  });

  const body = (await res.json()) as ApiResponse<{ wallpaperUrl: string }>;
  if (!res.ok || !body.success) {
    throw new Error(!body.success ? body.error.message : "Wallpaper upload failed");
  }
  return body.data.wallpaperUrl;
}
