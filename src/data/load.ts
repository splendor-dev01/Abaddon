// Loads the Midtown dataset. The prototype embedded this JSON in the page; it is now a static file
// (public/data/nyc-midtown.json, same bytes). Top-level await means every world module that imports
// DATA evaluates only after it has arrived. See DATA_SOURCES.md for provenance.
import { fail } from '../core/util';

export async function loadData() {
  try {
    const res = await fetch(import.meta.env.BASE_URL + 'data/nyc-midtown.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } catch (e) {
    fail('The New York map data could not load. Check your connection and reload.');
    throw e;
  }
}
export const DATA: any = await loadData();
