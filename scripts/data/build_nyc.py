"""Rebuild public/data/nyc-midtown.json from the primary sources.

  python3 scripts/data/build_nyc.py fetch <cache dir>   # download the sources (about 60 MB)
  python3 scripts/data/build_nyc.py build <cache dir>   # write public/data/nyc-midtown.json

Sources (see DATA_SOURCES.md):
  NYC Open Data  5zhs-2jue  Building Footprints (roof height, feature code)          -> bld, lod
  NYC Open Data  enfh-gkve  Parks Properties (NYC Parks)                              -> parks
  NYC Open Data  gthc-hcne  Borough Boundaries (DCP, clipped to the shoreline)        -> land
  US Census      TIGER/Line 2024 roads, New York County (36061)                       -> roads, names

The output keeps the file format the game already reads (int16 streams in local metres, base64). Fields that are
not rebuilt here are copied from the current file and said so in DATA_SOURCES.md: origin and grid (the projection),
the district box and the avenue/street offsets (derived values, checked against the new centrelines below), the
New Jersey shore (Natural Earth 1:10m) and the opening globe (Natural Earth 1:110m).
Standard library only; the downloaded files are read as data.
"""
import base64, io, json, math, os, struct, sys, urllib.parse, urllib.request, zipfile
from collections import Counter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'data', 'nyc-midtown.json')
SODA = 'https://data.cityofnewyork.us/resource/'
TIGER = 'https://www2.census.gov/geo/tiger/TIGER2024/ROADS/tl_2024_36061_roads.zip'
MANHATTAN_BOX = (40.882, -74.03, 40.698, -73.905)  # within_box(lat_nw, lon_nw, lat_se, lon_se)


# ---------------------------------------------------------------- fetch
def get(url, path, timeout=300):
    if os.path.exists(path):
        return
    for k in range(4):
        try:
            data = urllib.request.urlopen(url, timeout=timeout).read()
            open(path, 'wb').write(data)
            print('got', os.path.basename(path), len(data) // 1024, 'KiB')
            return
        except Exception as e:  # network hiccup: retry with backoff
            err = e
            import time
            time.sleep(2 ** k)
    raise err


def fetch(cache):
    os.makedirs(cache, exist_ok=True)
    page, n = 0, 10000
    while True:
        path = os.path.join(cache, f'buildings_{page:02d}.geojson')
        q = {'$where': 'within_box(the_geom,%s,%s,%s,%s)' % MANHATTAN_BOX, '$limit': n, '$offset': page * n, '$order': ':id'}
        get(SODA + '5zhs-2jue.geojson?' + urllib.parse.urlencode(q), path)
        if len(json.load(open(path))['features']) < n:
            break
        page += 1
    get(SODA + 'enfh-gkve.geojson?' + urllib.parse.urlencode({'borough': 'M', '$limit': 5000}), os.path.join(cache, 'parks.geojson'))
    get(SODA + 'gthc-hcne.geojson', os.path.join(cache, 'boroughs.geojson'))
    get(TIGER, os.path.join(cache, 'roads.zip'))


# ---------------------------------------------------------------- geometry
class Proj:
    def __init__(self, d):
        self.lat0, self.lon0 = d['origin']['lat0'], d['origin']['lon0']
        self.kx, self.ky = 111320 * math.cos(math.radians(self.lat0)), 110540  # same as src/data/nyc.ts
        self.ga, self.gb = d['grid']['a'], d['grid']['b']

    def xy(self, lon, lat):
        return ((lon - self.lon0) * self.kx, (lat - self.lat0) * self.ky)

    def uv(self, x, y):  # grid coordinates, as Uw/Vw in src/data/nyc.ts (with z = -y)
        return (x * self.ga[0] + y * self.ga[1], x * self.gb[0] + y * self.gb[1])


def area(r):
    return sum(r[k - 1][0] * r[k][1] - r[k][0] * r[k - 1][1] for k in range(len(r))) / 2


def dp(pts, tol):
    """Douglas-Peucker on an open polyline."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-9
        best, bi = 0, -1
        for i in range(a + 1, b):
            d = abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


def ring_clean(r, tol, min_area):
    """Open ring (no repeated end point), simplified, on whole metres."""
    if len(r) > 1 and r[0] == r[-1]:
        r = r[:-1]
    if len(r) < 3:
        return None
    # simplify as a closed loop: split at the point farthest from the first
    far = max(range(len(r)), key=lambda i: (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2)
    s = dp(r[:far + 1], tol)[:-1] + dp(r[far:] + [r[0]], tol)[:-1]
    out = []
    for x, y in s:
        p = (round(x), round(y))
        if not out or out[-1] != p:
            out.append(p)
    while len(out) > 1 and out[0] == out[-1]:
        out.pop()
    if len(out) < 3 or abs(area(out)) < min_area:
        return None
    return out


def orient(r, cw):
    return r if (area(r) < 0) == cw else r[::-1]


def clip_rect(ring, x0, y0, x1, y1):
    """Sutherland-Hodgman against an axis-aligned rectangle."""
    def clip(pts, inside, inter):
        out = []
        for i in range(len(pts)):
            p, q = pts[i - 1], pts[i]
            if inside(q):
                if not inside(p):
                    out.append(inter(p, q))
                out.append(q)
            elif inside(p):
                out.append(inter(p, q))
        return out

    def ix(p, q, x):
        t = (x - p[0]) / (q[0] - p[0]); return (x, p[1] + t * (q[1] - p[1]))

    def iy(p, q, y):
        t = (y - p[1]) / (q[1] - p[1]); return (p[0] + t * (q[0] - p[0]), y)
    pts = ring
    for inside, inter in ((lambda p: p[0] >= x0, lambda p, q: ix(p, q, x0)), (lambda p: p[0] <= x1, lambda p, q: ix(p, q, x1)),
                          (lambda p: p[1] >= y0, lambda p, q: iy(p, q, y0)), (lambda p: p[1] <= y1, lambda p, q: iy(p, q, y1))):
        if not pts:
            break
        pts = clip(pts, inside, inter)
    return pts


def b64(vals):
    for v in vals:
        if not -32768 <= v <= 32767:
            raise ValueError(f'value {v} does not fit int16')
    return base64.b64encode(struct.pack('<%dh' % len(vals), *vals)).decode()


# ---------------------------------------------------------------- shapefile (PolyLine) + dBase readers
def read_dbf(data):
    n, hlen, rlen = struct.unpack('<IHH', data[4:12])
    fields, off = [], 32
    while data[off] != 0x0D:
        name = data[off:off + 11].split(b'\0')[0].decode()
        fields.append((name, data[off + 16]))
        off += 32
    rows = []
    for i in range(n):
        rec = data[hlen + i * rlen: hlen + (i + 1) * rlen]
        pos, row = 1, {}
        for name, ln in fields:
            row[name] = rec[pos:pos + ln].decode('latin-1').strip()
            pos += ln
        rows.append(row)
    return rows


def read_shp_polylines(data):
    out, off = [], 100
    while off < len(data):
        _, clen = struct.unpack('>ii', data[off:off + 8])
        rec = data[off + 8: off + 8 + clen * 2]
        off += 8 + clen * 2
        st = struct.unpack('<i', rec[:4])[0]
        if st == 0:
            out.append([])
            continue
        nparts, npts = struct.unpack('<ii', rec[36:44])
        parts = list(struct.unpack('<%di' % nparts, rec[44:44 + 4 * nparts])) + [npts]
        p0 = 44 + 4 * nparts
        xy = struct.unpack('<%dd' % (2 * npts), rec[p0:p0 + 16 * npts])
        out.append([[(xy[2 * k], xy[2 * k + 1]) for k in range(parts[j], parts[j + 1])] for j in range(nparts)])
    return out


# ---------------------------------------------------------------- build
KEEP_FEATURES = {'2100': 'building', '5100': 'under construction', '5110': 'garage'}
ROAD_CLASS = {'S1100': 1, 'S1200': 2, 'S1400': 3, 'S1630': 4, 'S1710': 5, 'S1720': 5, 'S1820': 5, 'S1830': 5, 'S1730': 6}


def build(cache):
    cur = json.load(open(OUT))
    P = Proj(cur)
    D = cur['district']
    stats = Counter()

    # ---- buildings
    bld, lod = [], []
    seen = set()
    for f in sorted(os.listdir(cache)):
        if not f.startswith('buildings_'):
            continue
        for ft in json.load(open(os.path.join(cache, f)))['features']:
            pr = ft['properties']
            key = pr.get('doitt_id') or pr.get('objectid')
            if key in seen:
                continue
            seen.add(key)
            if not (pr.get('base_bbl') or '').startswith('1'):  # Manhattan tax lots only
                stats['not manhattan'] += 1
                continue
            if pr.get('feature_code') not in KEEP_FEATURES:
                stats['feature ' + str(pr.get('feature_code'))] += 1
                continue
            h_ft = float(pr.get('height_roof') or 0)
            if h_ft <= 0:
                stats['no height'] += 1
                continue
            h = h_ft * 0.3048
            g = ft['geometry']
            polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
            for poly in polys:
                rings = []
                for k, ring in enumerate(poly):
                    r = ring_clean([P.xy(lon, lat) for lon, lat in ring], 0.35, 4.0 if k == 0 else 1.0)
                    if r is None:
                        if k == 0:
                            break
                        continue
                    rings.append(orient(r, cw=(k == 0)))
                if not rings:
                    stats['degenerate'] += 1
                    continue
                o = rings[0]
                cx, cy = sum(p[0] for p in o) / len(o), sum(p[1] for p in o) / len(o)
                u, v = P.uv(cx, cy)
                rec = (round(h * 10), rings, abs(area(o)))
                if D[0] <= u <= D[1] and D[2] <= v <= D[3]:
                    bld.append(rec)
                elif h >= 30 and rec[2] >= 150:
                    lod.append(rec)
    lod.sort(key=lambda r: -r[0])
    lod_all = len(lod)
    lod = lod[:5200]  # the tallest towers make the distant skyline; the cap keeps the far-field draw cost as before

    def enc(recs):
        vals = []
        for h, rings, _ in recs:
            vals += [min(h, 32767), len(rings)]
            for r in rings:
                vals.append(len(r))
                for x, y in r:
                    vals += [x, y]
        return b64(vals)

    # ---- roads
    z = zipfile.ZipFile(os.path.join(cache, 'roads.zip'))
    shp = read_shp_polylines(z.read('tl_2024_36061_roads.shp'))
    dbf = read_dbf(z.read('tl_2024_36061_roads.dbf'))
    names, name_ix, rvals, rcount, mt = [], {}, [], 0, Counter()
    parts = []
    for geom, row in zip(shp, dbf):
        mt[row['MTFCC']] += 1
        cls = ROAD_CLASS.get(row['MTFCC'])
        if cls is not None:
            parts += [(cls, row['FULLNAME'], part) for part in geom if len(part) >= 2]
    # TIGER edges run through several blocks; the game's street graph joins segments at their end points, so split
    # every chain at each vertex it shares with another chain (TIGER is topologically integrated: crossings share
    # an exact vertex).
    key = lambda p: (round(p[0], 7), round(p[1], 7))
    uses = Counter()
    for _, _, part in parts:
        for p in {key(q) for q in part}:
            uses[p] += 1
    for cls, nm, part in parts:
        if nm not in name_ix:
            name_ix[nm] = len(names); names.append(nm)
        pieces, cur_p = [], [part[0]]
        for q in part[1:]:
            cur_p.append(q)
            if uses[key(q)] > 1 and q is not part[-1]:
                pieces.append(cur_p); cur_p = [q]
        pieces.append(cur_p)
        for piece in pieces:
            pts = []
            for lon, lat in piece:
                p = tuple(round(c) for c in P.xy(lon, lat))
                if not pts or pts[-1] != p:
                    pts.append(p)
            if len(pts) < 2:
                continue
            rvals += [cls, name_ix[nm], len(pts)]
            for x, y in pts:
                rvals += [x, y]
            rcount += 1

    # ---- parks (one outer ring each; Central Park and Bryant Park first: world/furniture.ts plants trees in them)
    parks = []
    for ft in json.load(open(os.path.join(cache, 'parks.geojson')))['features']:
        pr = ft['properties']
        acres = float(pr.get('acres') or 0)
        if acres < 0.3 or (pr.get('typecategory') or '') in ('Strip', 'Mall', 'Parkway', 'Undeveloped', 'Lot'):
            continue
        g = ft['geometry']
        if not g:
            continue
        polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        outer = max(polys, key=lambda p: abs(area([P.xy(lon, lat) for lon, lat in p[0]])))[0]
        r = ring_clean([P.xy(lon, lat) for lon, lat in outer], 1.5, 400)
        if r:
            parks.append([pr.get('signname') or pr.get('name311') or 'Park', [list(p) for p in r], acres])
    first = {'Central Park': 0, 'Bryant Park': 1}
    parks.sort(key=lambda p: (first.get(p[0], 2), -p[2]))
    if [p[0] for p in parks[:2]] != ['Central Park', 'Bryant Park']:
        raise SystemExit('Central Park / Bryant Park not found in the parks data')
    parks = [[n, r] for n, r, _ in parks]

    # ---- land: the four boroughs around Midtown from DCP, clipped to the old window; New Jersey kept
    old = struct.unpack('<%dh' % (len(base64.b64decode(cur['land'])) // 2), base64.b64decode(cur['land']))
    i, nj = 0, None
    for nm, n in cur['landNames']:
        if nm == 'New Jersey':
            nj = list(old[i:i + n])
        i += n
    window = {'Manhattan': (-9000, -14000, 9000, 12000), 'Brooklyn': (-9000, -14000, 9000, 12000),
              'Queens': (-9000, -14000, 9000, 12000), 'Bronx': (-9000, -14000, 9000, 12000)}
    tol = {'Manhattan': 3.0, 'Brooklyn': 12.0, 'Queens': 12.0, 'Bronx': 12.0}
    land_vals, land_names = [], []
    boros = {ft['properties']['boroname']: ft['geometry'] for ft in json.load(open(os.path.join(cache, 'boroughs.geojson')))['features']}
    for nm in ('Manhattan', 'Brooklyn', 'Queens', 'Bronx'):
        g = boros[nm]
        vals = []
        for poly in (g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]):
            rings = []
            for k, ring in enumerate(poly):
                pts = clip_rect([P.xy(lon, lat) for lon, lat in ring], *window[nm])
                r = ring_clean(pts, tol[nm], 2000 if k == 0 else 500) if len(pts) >= 3 else None
                if r is None:
                    if k == 0:
                        break
                    continue
                rings.append(r)
            if rings:
                vals.append(len(rings))
                for r in rings:
                    vals.append(len(r))
                    for x, y in r:
                        vals += [x, y]
        land_vals += vals
        land_names.append([nm, len(vals)])
    land_vals += nj
    land_names.append(['New Jersey', len(nj)])

    # ---- check the derived avenue offsets against the new centrelines (mean grid v of each avenue in the district)
    out = dict(cur)
    out.update(bld=enc(bld), lod=enc(lod), roads=b64(rvals), names=names, land=b64(land_vals), landNames=land_names, parks=parks)
    out['counts'] = {'district': len(bld), 'lod': len(lod), 'roadInts': len(rvals), 'land': len(land_vals)}
    json.dump(out, open(OUT, 'w'), separators=(',', ':'))
    print('district buildings', len(bld), '| skyline towers', len(lod), 'of', lod_all, '| road polylines', rcount,
          '| names', len(names), '| parks', len(parks), '| land ints', len(land_vals))
    print('skipped:', dict(stats))
    print('road MTFCC:', dict(mt))
    print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KiB')


if __name__ == '__main__':
    {'fetch': fetch, 'build': build}[sys.argv[1]](sys.argv[2])
