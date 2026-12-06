/** Project keys are 2 to 10 characters: capital letters and digits, starting with a letter (WEB, APP2). */
export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;

export function isValidProjectKey(key: string) {
  return PROJECT_KEY_PATTERN.test(key);
}

/** What a user typed as a key, cleaned up as they type: capitals and digits only, at most 10. */
export function normalizeProjectKey(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
}

/**
 * A key to offer for a new project name: "Website redesign" gives WRE, "Mobile" gives MOB.
 * Several words use their initials (topped up from the last word to 3 letters); one word
 * uses its first 3 letters. A key already in `taken` gets a number (WRE2). Empty when the
 * name has no letters to build one from. Pure: the caller passes the keys in use.
 */
export function suggestProjectKey(name: string, taken: string[]) {
  const plain = name.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const words = plain.split(/[^A-Za-z0-9]+/).filter((w) => /^[A-Za-z]/.test(w));
  if (words.length === 0) return "";

  let base: string;
  if (words.length === 1) {
    base = words[0].slice(0, 3);
  } else {
    base = words
      .slice(0, 4)
      .map((w) => w[0])
      .join("");
    const last = words[words.length - 1];
    for (let i = 1; base.length < 3 && i < last.length; i++) base += last[i];
  }
  base = normalizeProjectKey(base);
  if (base.length < 2) return "";

  const used = new Set(taken.map((k) => k.toUpperCase()));
  if (!used.has(base)) return base;
  for (let n = 2; n < 100; n++) {
    const candidate = `${base.slice(0, 10 - String(n).length)}${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return "";
}
