/** A user-selected content scope is never allowed to fall back to a global job. */
export const STORE_RESOURCE_KINDS: Readonly<Record<string, string>> = Object.freeze({
  PRODUCT: 'Product', COLLECTION: 'Collection', ARTICLE: 'Article',
  BLOG: 'Blog', PAGE: 'Page', METAOBJECT: 'Metaobject',
});
export const MAX_SELECTED_RESOURCES = 100;
export function isStoreResourceId(type: string, value: unknown): value is string {
  const kind = STORE_RESOURCE_KINDS[type];
  return typeof kind === 'string' && typeof value === 'string' &&
    new RegExp('^gid://shopify/' + kind + '/[1-9][0-9]{0,19}$').test(value);
}
export function selectedStoreResourceIds(value: unknown, types: string[], product?: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.length || value.length > MAX_SELECTED_RESOURCES ||
      types.length !== 1 || !value.every(id => isStoreResourceId(types[0], id)) ||
      new Set(value).size !== value.length ||
      (product !== undefined && (value.length !== 1 || value[0] !== product))) {
    throw new Error('Invalid selected Shopify content scope.');
  }
  return value;
}
export const resourceGroupBuckets = {
  'resources-needs-work': 'needsWork',
  'resources-assigned': 'assignedOnly',
  'resources-complete': 'complete',
  'resources-no-text': 'noText',
} as const;
export type ResourceGroup = keyof typeof resourceGroupBuckets;
export function isResourceGroup(group: string): boolean {
  return group === 'resources' || Object.prototype.hasOwnProperty.call(resourceGroupBuckets, group);
}
export function filterResourceGroup<T extends {bucket: string}>(rows: T[], group: string): T[] {
  return group === 'resources' ? rows
    : rows.filter(row => row.bucket === resourceGroupBuckets[group as ResourceGroup]);
}
