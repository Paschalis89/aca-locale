export const STORE_MAX_CONTENTS = 100;
export const STORE_MAX_FIELDS = 500;
export type Selection = Record<string, { title: string; available: number }>;
export function toggleContent(selection: Selection, gid: string, title: string, available: number): Selection {
  if (Object.prototype.hasOwnProperty.call(selection, gid)) {
    const next = { ...selection }; delete next[gid]; return next;
  }
  if (!Number.isSafeInteger(available) || available <= 0 || Object.keys(selection).length >= STORE_MAX_CONTENTS) return selection;
  return { ...selection, [gid]: { title, available } };
}
export function selectedBatch(selection: Selection) {
  const gids = Object.keys(selection), fields = Object.values(selection).reduce((n,r)=>n+r.available,0);
  return { gids, fields, maxItems: Math.min(fields, STORE_MAX_FIELDS) };
}
export function reconcilePage(selection: Selection, resources: {gid:string;title:string|null;available:number}[]): Selection {
  let next = selection;
  for (const resource of resources) {
    if (!Object.prototype.hasOwnProperty.call(next,resource.gid)) continue;
    if (resource.available <= 0) { next = {...next}; delete next[resource.gid]; }
    else if (next[resource.gid].available !== resource.available) {
      next = {...next,[resource.gid]:{title:resource.title||next[resource.gid].title,available:resource.available}};
    }
  }
  return next;
}
