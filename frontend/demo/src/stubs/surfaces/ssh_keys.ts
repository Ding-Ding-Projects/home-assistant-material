import type { SshKeysInfo } from "../../../../src/data/hassio/ssh-keys";
import {
  fingerprintOf,
  parsePublicKey,
  toPathFingerprint,
} from "../../../../src/panels/config/ssh-access/ssh-access";

// Settings > SSH access. The Supervisor keeps the keys as authorized_keys
// lines. These two are sample keys whose bodies spell out that they are not
// real, so their fingerprints belong to no key anyone holds.

const ENDPOINT = "/os/ssh/authorized_keys";

/** A key body of length-prefixed fields, as an SSH public key holds it. */
const sampleKey = (algorithm: string, fields: string[], comment: string) => {
  // Every field here is shorter than 256 bytes, so its 4-byte length is
  // three zero bytes and the length.
  const field = (text: string) =>
    String.fromCharCode(0, 0, 0, text.length) + text;
  const body = [algorithm, ...fields].map(field).join("");
  return `${algorithm} ${btoa(body)} ${comment}`;
};

let keys: string[] = [
  // An ED25519 key body is 32 bytes.
  sampleKey(
    "ssh-ed25519",
    ["DEMO-SAMPLE-KEY-NOT-REAL-LAPTOP1"],
    "sample-laptop (demo key)"
  ),
  sampleKey(
    "ecdsa-sha2-nistp256",
    ["nistp256", "\x04DEMO-SAMPLE-KEY-NOT-A-REAL-PUBLIC-POINT-FOR-THE-TABLET"],
    "sample-tablet (demo key)"
  ),
];

const pathFingerprint = async (line: string) => {
  const key = parsePublicKey(line, true);
  return key ? toPathFingerprint(await fingerprintOf(key.bytes)) : "";
};

/**
 * Answers the Supervisor calls of the SSH access page, or undefined when the
 * call is for another endpoint.
 */
export const sshKeysResponse = (msg: {
  endpoint: string;
  method: string;
  data?: { key?: string };
}): Promise<SshKeysInfo | null> | undefined => {
  if (msg.endpoint === ENDPOINT) {
    if (msg.method === "post" && msg.data?.key) {
      keys = [...keys, msg.data.key.trim()];
    } else if (msg.method === "delete") {
      keys = [];
    }
    return Promise.resolve(
      msg.method === "get" ? { keys: [...keys], mode: "os", port: 22222 } : null
    );
  }
  if (msg.endpoint.startsWith(`${ENDPOINT}/`) && msg.method === "delete") {
    const wanted = decodeURIComponent(msg.endpoint.slice(ENDPOINT.length + 1));
    return Promise.all(keys.map(pathFingerprint)).then((fingerprints) => {
      keys = keys.filter((_key, index) => fingerprints[index] !== wanted);
      return null;
    });
  }
  return undefined;
};
