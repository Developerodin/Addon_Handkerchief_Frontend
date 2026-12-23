/**
 * Checks the item master required fields before save.
 * Material Code is required. Product Name and Factory Code are optional.
 * @param input - Current role flags and the values that may still be required
 * @returns An error message, or null when the form can be saved
 */
export function getItemFormRequiredError(input: {
  isProduction: boolean;
  isFinal: boolean;
  materialCode?: string | null;
  category?: unknown;
}): string | null {
  if (!String(input.materialCode || '').trim()) {
    return 'Material Code is required.';
  }
  if (!input.isProduction && !input.isFinal && !input.category) {
    return 'Please fill in all required fields.';
  }
  return null;
}
