/**
 * Precomputed 96x66 Natural Earth land/sea bitmask derived directly from
 * apps/web/public/land.geojson (exact 1:1 alignment with arabia-detail.webp & world-relief.webp).
 * Total tiles: 6336 (4789 land, 1547 sea).
 */
const LAND_MASK_B64 =
  'AMD/////////////AOD/////////////AMD/////////////D/D//////////////////////////////////////////////////////////////////////6P/////v////////wH/////v////////wH+////f7///////wP8////f9///////wP8/////97//////wP4/////+7//////wP4/////wn//////wfw/////wH//////w+A/////wP+/////x8A/v///wP8/////z8A/OH//wf4//////8AYMD//wf4/////38AAMj//x/w//////8MAIz//x/g//////8OAAb//z/A//////8NAA+A/z/g//////8HgAcA/3/A//////8PwA8A///A//////8P4A8A//8B///////f/z8A//8A/v////////8A//8B+P////////8P//8A+P////////8P//8D8P////////8f//8D8P////////8///8P8P////////9///8f8P////////8f//8f8P////////8f//8f8P////////8P//8/4P////////8P//8f4P////////8H//8/wP////////8B//8fAP////////8A//8/AP7///////8A//8/APz///////8A//8/APj///////8A//8/APz//////x8A////APj//////w8A////AfD//////wcA////A+D//////wEA////A+D//////wAA////B8D//////wAA////B4D/////BwAA////DwD/////AQAA////D4D///8/AAAA////HwD///9/AAAA////HwD///8/AAAA////fwD///8PAAAA/////4D///8AAAAA/////wP//z8AAAAA/////wf//w8AAAAA/////w/+/wcAAAAA/////x/+fwAAAAAA/////z/+HwAAAAAA/////3/+AAAAAAAA///////8AAAAAAAA//////8BAAAAAAAA//////8DAAAAAAAA//////8BAAACAAAA';

let cachedBytes: Uint8Array | null = null;

function getMaskBytes(): Uint8Array {
  if (cachedBytes) return cachedBytes;
  const bin = atob(LAND_MASK_B64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  cachedBytes = arr;
  return arr;
}

export function isNaturalEarthLandTile(c: number, r: number, cols = 96): boolean {
  const idx = r * cols + c;
  const bytes = getMaskBytes();
  const byteIdx = idx >> 3;
  if (byteIdx < 0 || byteIdx >= bytes.length) return false;
  return ((bytes[byteIdx] >> (idx & 7)) & 1) === 1;
}
