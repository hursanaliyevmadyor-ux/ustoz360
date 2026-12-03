type Meta = { title: string; subject: string; tags: string };
type Doc = { indexed: boolean; duplicate?: boolean };
type Transfer = { token: string; bucket: string; path: string; endpoint: string };
const chunk = 6 * 1024 * 1024;
const retry = "Aloqa uzildi. Davom ettirish uchun Yuklash tugmasini bosing.";

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error ?? "Yuklash amalga oshmadi."), { code: data.code });
  return data;
}

export async function uploadLibraryFile(file: File, meta: Meta, progress: (n: number) => void): Promise<Doc> {
  const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
  const call = <T>(action: string) => request<T>("/api/library/transfer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, name: file.name, size: file.size, hash, meta }) });
  const prepared = await call<{ doc?: Doc; transfer: Transfer & { local?: boolean } }>("prepare");
  if (prepared.doc) return prepared.doc;
  const t = prepared.transfer;
  if (t.local) {
    const body = new FormData();
    body.append("file", file);
    for (const [k, v] of Object.entries(meta)) body.append(k, v);
    return request("/api/library", { method: "POST", body });
  }
  const key = ["library-upload", t.endpoint, t.bucket, t.path, hash].join("|");
  const headers = { "tus-resumable": "1.0.0", "x-signature": t.token, "x-upsert": "true" };
  let url = sessionStorage.getItem(key);
  let offset = 0;
  const valid = (value: string) => {
    const u = new URL(value, t.endpoint);
    if (u.origin !== new URL(t.endpoint).origin || !u.pathname.startsWith(new URL(t.endpoint).pathname + "/")) throw new Error("Yuklash manzili mos emas.");
    return u.href;
  };
  if (url && url !== "complete") {
    const head = await fetch(valid(url), { method: "HEAD", headers, cache: "no-store", redirect: "error" });
    if (head.ok && head.headers.has("upload-offset")) offset = Number(head.headers.get("upload-offset"));
    else if ([404, 410].includes(head.status)) url = null;
    else throw new Error(retry);
  }
  if (!url) {
    const extension = file.name.split(".").pop()?.toLowerCase();
    const contentType = extension === "pdf" ? "application/pdf" : extension === "txt" ? "text/plain" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const metadata = Object.entries({ bucketName: t.bucket, objectName: t.path, contentType }).map(([k, v]) => k + " " + btoa(v)).join(",");
    const r = await fetch(t.endpoint, { method: "POST", headers: { ...headers, "upload-length": String(file.size), "upload-metadata": metadata }, redirect: "error" });
    if (!r.ok || !r.headers.get("location")) throw new Error("Saqlash xizmati yuklashni boshlay olmadi.");
    url = valid(r.headers.get("location")!);
    sessionStorage.setItem(key, url);
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > file.size) throw new Error("Yuklangan qism hajmi mos emas.");
  while (url !== "complete" && offset < file.size) {
    progress(Math.floor(100 * offset / file.size));
    const end = Math.min(offset + chunk, file.size);
    const r = await fetch(url, { method: "PATCH", headers: { ...headers, "upload-offset": String(offset), "content-type": "application/offset+octet-stream" }, body: file.slice(offset, end), redirect: "error" });
    if (!r.ok || Number(r.headers.get("upload-offset")) !== end) throw new Error(retry);
    offset = end;
  }
  progress(100);
  sessionStorage.setItem(key, "complete");
  try {
    const doc = await call<Doc>("finish");
    sessionStorage.removeItem(key);
    return doc;
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === "restart_upload") sessionStorage.removeItem(key);
    throw e;
  }
}
