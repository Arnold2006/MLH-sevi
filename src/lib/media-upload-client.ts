interface MediaUploadResponse {
  ok?: boolean;
  error?: string;
  uploaded?: number;
  paths?: string[];
}

interface MediaUploadResult {
  ok: boolean;
  data: MediaUploadResponse;
}

export function filesFromInput(
  input: HTMLInputElement | null | undefined
): File[] {
  return input?.files ? Array.from(input.files) : [];
}

export function buildMediaUploadFormData(
  files: File[],
  folderId = ""
): FormData {
  const formData = new FormData();
  for (const file of files) formData.append("files", file);
  if (folderId) formData.append("folderId", folderId);
  return formData;
}

export async function postMediaUpload(
  body: FormData
): Promise<MediaUploadResult> {
  const response = await fetch("/api/admin/media/upload", {
    method: "POST",
    body,
  });
  let data: MediaUploadResponse = {};
  try {
    data = (await response.json()) as MediaUploadResponse;
  } catch {}
  return { ok: response.ok && !data.error, data };
}
