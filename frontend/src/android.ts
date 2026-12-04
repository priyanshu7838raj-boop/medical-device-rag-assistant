type NativeBridge = { request(id: number, method: string, path: string, body: string): void };
const host = window as Window & {
  DocuSenseAndroid?: NativeBridge;
  docuSenseReply?: (id: number, result: { data?: unknown; error?: string }) => void;
};
export const android = host.DocuSenseAndroid;
let nextId = 0;
const pending = new Map<number, (result: { data?: unknown; error?: string }) => void>();
if (android) {
  document.documentElement.classList.add("docusense-android");
  host.docuSenseReply = (id, result) => {
    const finish = pending.get(id);
    pending.delete(id);
    finish?.(result);
  };
}
export function androidRequest<T>(path: string, method = "GET", body = ""): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, (result) => {
      if (result.error) reject(new Error(result.error));
      else resolve(result.data as T);
    });
    try {
      android!.request(id, method, path, body);
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}
