// Set-number rule shared with the pipeline (server/pipeline/src/lib.rs:111-135): 1 to 64 characters,
// the first a letter or digit, the rest letters, digits, '.' or '-'. Checked before a set number
// becomes part of a URL (T-02-04).
export const SET_NUM_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,63}$/;

export function isValidSetNum(s: unknown): s is string {
  return typeof s === 'string' && SET_NUM_RE.test(s);
}
