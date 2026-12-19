export const cloud = document.documentElement.dataset.cloud === "true";
export async function api<T>(
  path: string,
  data?: unknown,
  files: File[] = [],
): Promise<T> {
  const form = new FormData();
  if (data !== undefined) form.set("data", JSON.stringify(data));
  for (const f of files) form.append("file", f);
  const res = await fetch(
    path,
    data === undefined
      ? {}
      : cloud
        ? {
            method: "POST",
            headers: { "X-Genie": "1", "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : { method: "POST", headers: { "X-Genie": "1" }, body: form },
  );
  if (cloud && res.status === 401)
    window.dispatchEvent(new Event("genie-login"));
  const value = await res.json();
  if (!res.ok) throw Error(value.error);
  return value;
}
export async function login() {
  if (cloud) {
    if (location.hash) history.replaceState(null, "", location.pathname);
    return;
  }
  if (location.hash) {
    const key = location.hash.slice(1);
    history.replaceState(null, "", location.pathname);
    const res = await fetch("/login", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "X-Genie": "1" },
    });
    if (!res.ok) throw Error("Open the private link printed by Genie");
  }
}
export function failure(e: unknown) {
  return e instanceof Error ? e.message : "Request failed";
}
