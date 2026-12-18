import type { Settings, Asset } from "../domain/types.js";
import { ensure, hash } from "../domain/fs.js";
export function brand(c: Settings) {
  const { name, namespace, trademarks } = c.project;
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-$/, "");
  return {
    name,
    namespace,
    slug,
    trademarks,
    primary: c.branding.primaryColor,
    secondary: c.branding.secondaryColor,
    logo: !!c.branding.logo,
  };
}
function normalize(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function restricted(s: string, terms: string[]) {
  const norm = " " + normalize(s) + " ";
  return terms.some(
    (t) => normalize(t) && norm.includes(" " + normalize(t) + " "),
  );
}
export function cleanTerms(text: string, terms: string[]) {
  for (const t of terms)
    text = text.replace(
      new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
      "product",
    );
  return text;
}
export function boundary(files: Asset[], terms: string[]) {
  const set = new Set<string>();
  function windows(s: string, check: (h: string) => boolean) {
    const words = normalize(s).split(" ");
    for (let i = 0; i + 12 <= words.length; i++) {
      if (check(hash(words.slice(i, i + 12).join(" ")))) return true;
    }
    return false;
  }
  for (const a of files)
    if (a.role === "reference") {
      windows(a.bytes.toString(), (h) => {
        ensure(
          set.size < 200000,
          "Similarity index limit. Split reference set.",
        );
        set.add(h);
        return false;
      });
    }
  return (text: string) => {
    ensure(
      !restricted(text, terms),
      "Restricted brand in specification or output",
    );
    ensure(
      !/data:(?:image|audio|video)|https?:\/\/(?!localhost\b|127\.0\.0\.1\b)|<svg\b|BEGIN [A-Z ]*PRIVATE KEY|(?:token|password|secret|api_key)\s*[:=]\s*["'][^"']{6}/i.test(
        text,
      ),
      "External content, asset or secret blocked",
    );
    ensure(!windows(text, (h) => set.has(h)), "Reference overlap detected");
  };
}
