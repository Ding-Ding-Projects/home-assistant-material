/** The user and the default port the page tells people to connect with. */
export const SSH_PORT = 22222;
export const SSH_USER = "root";

/** Stands for the type of a hardware security key, which the page translates. */
export const SECURITY_KEY_TYPE = "SECURITY_KEY";

/**
 * The public key types an authorized_keys line can carry, with the names of
 * the length-prefixed fields that follow the type name in the key body.
 * Same table as the Supervisor's.
 */
const KEY_TYPES: Record<string, readonly string[]> = {
  "ssh-ed25519": ["key"],
  "ssh-rsa": ["e", "n"],
  "ecdsa-sha2-nistp256": ["curve", "point"],
  "ecdsa-sha2-nistp384": ["curve", "point"],
  "ecdsa-sha2-nistp521": ["curve", "point"],
  "sk-ssh-ed25519@openssh.com": ["key", "application"],
  "sk-ecdsa-sha2-nistp256@openssh.com": ["curve", "point", "application"],
};

const KEY_ALGORITHMS = Object.keys(KEY_TYPES);

const RE_BLOB = /^[A-Za-z0-9+/]{16,}={0,2}$/;
const RE_PARTIAL_BLOB = /^[A-Za-z0-9+/]*={0,2}$/;

// Every character that ends a line for some reader. The SSH server splits on
// a line feed only, so none of them may sit inside one key line.
// eslint-disable-next-line no-control-regex
const RE_LINE_BREAKS = /[\u0000-\u001f\u007f\u0085\u2028\u2029]/;
const RE_LINE_SPLIT = /[\r\n\u0085\u2028\u2029]/;

// Text that only a private key file contains: OpenSSH and PEM files, and the
// PuTTY format that PuTTYgen writes.
const RE_PRIVATE_KEY =
  /PRIVATE KEY|PuTTY-User-Key-File-|Private-Lines:|Private-MAC:/i;

/** The most the SSH server reads from one authorized_keys line. */
export const MAX_KEY_LENGTH = 3000;

export interface PublicKey {
  algorithm: string;
  /** A short label for the key type, such as ED25519 or RSA 4096. */
  type: string;
  comment: string;
  /** The decoded key body, which the fingerprint is made from. */
  bytes: Uint8Array;
  /** The options field before the key type, which the page never writes. */
  options: string;
}

const decodeBase64 = (value: string): Uint8Array | undefined => {
  try {
    const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
    const text = atob(padded);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      bytes[i] = text.charCodeAt(i);
    }
    return bytes.length ? bytes : undefined;
  } catch (_err) {
    return undefined;
  }
};

/** The length-prefixed fields of a key body, or undefined when it is cut off. */
const readFields = (bytes: Uint8Array): Uint8Array[] | undefined => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fields: Uint8Array[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    if (offset + 4 > bytes.length) {
      return undefined;
    }
    const length = view.getUint32(offset);
    offset += 4;
    if (offset + length > bytes.length) {
      return undefined;
    }
    fields.push(bytes.subarray(offset, offset + length));
    offset += length;
  }
  return fields;
};

const asText = (bytes: Uint8Array): string => String.fromCharCode(...bytes);

/** Whether the key body is a whole key of the declared type, with nothing extra. */
const blobIsValid = (algorithm: string, bytes: Uint8Array): boolean => {
  const fields = readFields(bytes);
  const names = KEY_TYPES[algorithm];
  if (
    !fields ||
    fields.length !== names.length + 1 ||
    asText(fields[0]) !== algorithm
  ) {
    return false;
  }
  return names.every((name, index) => {
    const value = fields[index + 1];
    if (!value.length) {
      return false;
    }
    if (name === "key") {
      return value.length === 32;
    }
    if (name === "curve") {
      return asText(value) === /nistp\d+/.exec(algorithm)?.[0];
    }
    return true;
  });
};

/** The bit length of an RSA key, read from the modulus in the key body. */
const rsaBits = (bytes: Uint8Array): number | undefined => {
  const modulus = readFields(bytes)?.[2];
  if (!modulus) {
    return undefined;
  }
  let first = 0;
  while (first < modulus.length && modulus[first] === 0) {
    first++;
  }
  return first < modulus.length
    ? (modulus.length - first - 1) * 8 + (32 - Math.clz32(modulus[first]))
    : undefined;
};

const keyTypeLabel = (algorithm: string, bytes: Uint8Array): string => {
  if (algorithm === "ssh-ed25519") {
    return "ED25519";
  }
  if (algorithm === "ssh-rsa") {
    const bits = rsaBits(bytes);
    return bits ? `RSA ${bits}` : "RSA";
  }
  if (algorithm.startsWith("sk-")) {
    return SECURITY_KEY_TYPE;
  }
  return "ECDSA";
};

/**
 * Split the options field off a line the way the SSH server does: it ends at
 * the first space or tab outside double quotes.
 */
const splitOptions = (line: string): [string, string] | undefined => {
  if (KEY_ALGORITHMS.includes(line.split(/\s+/, 1)[0])) {
    return ["", line];
  }
  let inQuote = false;
  let escaped = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (escaped) {
      escaped = false;
    } else if (char === "\\") {
      escaped = true;
    } else if (char === '"') {
      inQuote = !inQuote;
    } else if ((char === " " || char === "\t") && !inQuote) {
      return [line.slice(0, index), line.slice(index).replace(/^[ \t]+/, "")];
    }
  }
  return undefined;
};

/**
 * Take a public key line apart, or return undefined when it is not one. The
 * line must start with its key type, unless allowOptions is set (to read keys
 * that were written elsewhere), and the key body must be a whole key.
 */
export const parsePublicKey = (
  line: string,
  allowOptions = false
): PublicKey | undefined => {
  const text = line.trim();
  if (!text || RE_LINE_BREAKS.test(text)) {
    return undefined;
  }
  const split = splitOptions(text);
  if (!split || (split[0] && !allowOptions)) {
    return undefined;
  }
  const [options, rest] = split;
  const parts = rest.split(/\s+/);
  const [algorithm, blob] = parts;
  if (!KEY_ALGORITHMS.includes(algorithm) || !blob || !RE_BLOB.test(blob)) {
    return undefined;
  }
  const bytes = decodeBase64(blob);
  if (!bytes || !blobIsValid(algorithm, bytes)) {
    return undefined;
  }
  return {
    algorithm,
    type: keyTypeLabel(algorithm, bytes),
    comment: parts.slice(2).join(" ").trim(),
    bytes,
    options,
  };
};

/** The SHA256 fingerprint as OpenSSH prints it. */
export const fingerprintOf = async (bytes: Uint8Array): Promise<string> => {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", bytes as BufferSource)
  );
  let text = "";
  for (const byte of digest) {
    text += String.fromCharCode(byte);
  }
  return `SHA256:${btoa(text).replace(/=+$/, "")}`;
};

/** A fingerprint made safe for one path segment: no "+" or "/". */
export const toPathFingerprint = (fingerprint: string): string =>
  fingerprint
    .replace(/^SHA256:/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

export type KeyInputProblem =
  "private_key" | "multiple" | "too_long" | "not_a_key";

export type KeyInputCheck =
  | { state: "empty" }
  | { state: "ok"; key: PublicKey; line: string }
  | {
      state: "problem";
      problem: KeyInputProblem;
      /** The line could still turn into a key, so the message can wait. */
      partial: boolean;
    };

/** Whether what was typed so far could still turn into a key. */
const couldBecomeKey = (line: string): boolean => {
  const parts = line.split(/\s+/);
  if (parts.length === 1) {
    return KEY_ALGORITHMS.some((algorithm) => algorithm.startsWith(parts[0]));
  }
  return (
    parts.length === 2 &&
    KEY_ALGORITHMS.includes(parts[0]) &&
    RE_PARTIAL_BLOB.test(parts[1])
  );
};

/**
 * Check what was typed or pasted into the key field. A private key is
 * recognised before anything else so the page can clear it at once.
 */
export const checkKeyInput = (text: string): KeyInputCheck => {
  const trimmed = text.trim();
  if (!trimmed) {
    return { state: "empty" };
  }
  if (RE_PRIVATE_KEY.test(trimmed)) {
    return { state: "problem", problem: "private_key", partial: false };
  }
  const lines = trimmed
    .split(RE_LINE_SPLIT)
    .map((line) => line.trim())
    .filter((line) => line);
  if (lines.length > 1) {
    return { state: "problem", problem: "multiple", partial: false };
  }
  const [line] = lines;
  if (new TextEncoder().encode(line).length > MAX_KEY_LENGTH) {
    return { state: "problem", problem: "too_long", partial: false };
  }
  const key = parsePublicKey(line);
  if (!key) {
    return {
      state: "problem",
      problem: "not_a_key",
      partial: couldBecomeKey(line),
    };
  }
  return { state: "ok", key, line };
};

export interface ListedKey {
  line: string;
  name: string;
  type: string;
  fingerprint: string;
}

/** The keys the Supervisor listed, with their types and fingerprints. */
export const describeKeys = async (lines: string[]): Promise<ListedKey[]> =>
  Promise.all(
    lines.map(async (line) => {
      const key = parsePublicKey(line, true);
      return {
        line,
        name: key?.comment ?? "",
        type: key?.type ?? "",
        fingerprint: key ? await fingerprintOf(key.bytes) : "",
      };
    })
  );

/**
 * The host to put in the connect command. The address of the page is used
 * when it is one inside a home network; a remote address cannot be reached
 * by SSH, which stays inside the home network, so a local name stands in.
 */
export const connectHost = (hostname: string): string => {
  const host = hostname.replace(/^\[|\]$/g, "");
  const octets = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (octets) {
    const [a, b] = [Number(octets[1]), Number(octets[2])];
    const local =
      a === 10 ||
      a === 127 ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 169 && b === 254);
    return local ? host : "homeassistant.local";
  }
  if (host === "localhost" || /^[^.]+(\.local)?$/i.test(host)) {
    return host;
  }
  return "homeassistant.local";
};

export const connectCommand = (host: string, port = SSH_PORT): string =>
  `ssh ${SSH_USER}@${host} -p ${port}`;

/**
 * The toast after keys were removed, by how many are left: removing the last
 * one turns SSH off, and the toast says so.
 */
export const removedToastKey = (
  remaining: number,
  all: boolean
): "removed_toast" | "removed_off_toast" | "removed_all_toast" => {
  if (all) {
    return "removed_all_toast";
  }
  return remaining > 0 ? "removed_toast" : "removed_off_toast";
};

/** The toast after a key was added: only the first key turns SSH on. */
export const addedToastKey = (
  keysBefore: number
): "added_toast" | "added_more_toast" =>
  keysBefore > 0 ? "added_more_toast" : "added_toast";
