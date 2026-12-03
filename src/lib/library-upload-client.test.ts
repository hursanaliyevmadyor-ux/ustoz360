import { afterEach, expect, it, vi } from "vitest";
import { uploadLibraryFile } from "./library-upload-client";

afterEach(() => vi.unstubAllGlobals());

it("uzilishdan keyin tasdiqlangan bo'lakni qayta jo'natmaydi", async () => {
  const saved = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => saved.get(key),
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
  const chunk = 6 * 1024 * 1024;
  const endpoint = "https://storage.example/storage/v1/upload/resumable/sign";
  let interrupted = false;
  const offsets: number[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/library/transfer") {
      const action = JSON.parse(String(init.body)).action;
      return Response.json(action === "prepare"
        ? { transfer: { endpoint, path: "u/test/upload", bucket: "incoming", token: "temporary" } }
        : { indexed: false });
    }
    if (init.method === "POST") return new Response(null, { status: 201, headers: { location: endpoint + "/session" } });
    if (init.method === "HEAD") return new Response(null, { headers: { "upload-offset": String(chunk) } });
    const offset = Number(new Headers(init.headers).get("upload-offset"));
    offsets.push(offset);
    if (offset && !interrupted) { interrupted = true; throw new TypeError("offline"); }
    return new Response(null, { status: 204, headers: { "upload-offset": String(offset + (init.body as Blob).size) } });
  });
  const file = new File([new Uint8Array(chunk + 16)], "kitob.pdf");
  const send = () => uploadLibraryFile(file, { title: "Kitob", subject: "", tags: "" }, () => {});
  await expect(send()).rejects.toThrow("offline");
  await expect(send()).resolves.toEqual({ indexed: false });
  expect(offsets).toEqual([0, chunk, chunk]);
  expect(saved.size).toBe(0);
});
