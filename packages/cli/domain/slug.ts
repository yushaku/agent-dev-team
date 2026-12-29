/** A name the caller chooses (a feature, a finding's key): lowercase letters, digits and dashes. */
export const isSlug = (text: string): boolean => /^[a-z0-9][a-z0-9-]*$/.test(text);
