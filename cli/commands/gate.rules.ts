// What the gate commands say when a required value is missing or a NAME is not one; used by the parser errors and the implementation.
export const gateName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const gateNameRule = `NAME must match ${gateName.source.slice(1, -1)}`;

/** By action, then by the flag or positional placeholder that is missing. */
export const gateMissing = {
  open: { NAME: 'NAME required (gate1, gate2, ...)', material: '--material PATH required (the document the PO decides on)' },
  resolve: { 'NAME|gate-id': 'NAME or gate id required', answer: "--answer TEXT required (the PO's answer)" },
};
