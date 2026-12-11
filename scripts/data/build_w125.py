"""Data for the W 125th St vertical slice (street.html): public/data/w125.json.

  python3 scripts/data/build_w125.py fetch <cache dir>   # planimetrics, street trees, hydrants (about 4 MB)
  python3 scripts/data/build_w125.py build <cache dir>   # needs the building footprints and TIGER roads that
                                                          # scripts/data/build_nyc.py fetch put in the same cache

Sources (see DATA_SOURCES.md, "W 125th St vertical slice"):
  NYC Open Data  5zhs-2jue  Building Footprints: outline, roof height, ground elevation, construction year, BIN
  NYC Open Data  52n9-sdep  NYC Planimetric Database: Sidewalk          (polygons)
  NYC Open Data  i36f-5ih7  NYC Planimetric Database: Roadbed           (polygons)
  NYC Open Data  ees7-4ufv  NYC Planimetric Database: Median            (polygons)
  NYC Open Data  5xvt-8cbk  NYC Planimetric Database: Curbs             (lines)
  NYC Open Data  uvpi-gqnh  2015 Street Tree Census, tree data          (points, species, trunk diameter)
  NYC Open Data  5bgh-vtsn  DEP Hydrants                                (points)
  US Census      TIGER/Line 2024 roads, New York County                 (centrelines and names)

Local frame: metres, origin at the TIGER intersection of W 125th St and St Nicholas Ave. +x runs along W 125th St
toward Frederick Douglass Blvd (east-south-east), -z is the street's left side (north-north-east). The ground is
treated as flat: the footprints' ground elevations on this stretch are listed in the output so that can be checked.
Standard library only; the downloaded files are read as data.
"""
import json, math, os, sys, urllib.parse, urllib.request, zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_nyc as B  # noqa: E402  (shared readers and geometry helpers)

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'data', 'w125.json')
SODA = 'https://data.cityofnewyork.us/resource/'
BOX = (40.8165, -73.9585, 40.8055, -73.9440)  # within_box(lat_nw, lon_nw, lat_se, lon_se)
PLANIMETRIC = {'sidewalk': '52n9-sdep', 'roadbed': 'i36f-5ih7', 'median': 'ees7-4ufv', 'curbs': '5xvt-8cbk',
               'hydrants': '5bgh-vtsn'}
# TIGER vertices of the intersections that define the frame (exact shared vertices in TIGER/Line 2024).
ORIGIN = (-73.952591, 40.810765)        # W 125th St x St Nicholas Ave
WEST = (-73.954011, 40.81137)           # W 125th St x Morningside Ave
EAST = (-73.951165, 40.810173)          # W 125th St x Frederick Douglass Blvd
WINDOW = (-340.0, 340.0, -260.0, 260.0)  # x0, x1, z0, z1 in the local frame
UA = {'User-Agent': 'abaddon-data/1.0'}


def get(url, path):
    if os.path.exists(path):
        return
    req = urllib.request.Request(url, headers=UA)
    data = urllib.request.urlopen(req, timeout=300).read()
    open(path, 'wb').write(data)
    print('got', os.path.basename(path), len(data) // 1024, 'KiB')


def fetch(cache):
    os.makedirs(cache, exist_ok=True)
    where = 'within_box(the_geom,%s,%s,%s,%s)' % BOX
    for name, ds in PLANIMETRIC.items():
        q = urllib.parse.urlencode({'$where': where, '$limit': 50000})
        get(SODA + ds + '.geojson?' + q, os.path.join(cache, 'w125_' + name + '.geojson'))
    q = urllib.parse.urlencode({'$where': 'latitude between %s and %s AND longitude between %s and %s'
                                % (BOX[2], BOX[0], BOX[1], BOX[3]), '$limit': 50000})
    get(SODA + 'uvpi-gqnh.json?' + q, os.path.join(cache, 'w125_trees.json'))


class Frame:
    def __init__(self):
        self.lat0 = ORIGIN[1]
        self.kx, self.ky = 111320 * math.cos(math.radians(self.lat0)), 110540  # as src/data/nyc.ts
        ex, ey = self._m(EAST)
        wx, wy = self._m(WEST)
        dx, dy = ex - wx, ey - wy
        L = math.hypot(dx, dy)
        self.e = (dx / L, dy / L)        # along the street, toward Frederick Douglass Blvd
        self.n = (-self.e[1], self.e[0])  # left of the street direction (north-north-east)
        self.bearing = math.degrees(math.atan2(self.e[0], self.e[1]))  # compass bearing of +x

    def _m(self, ll):
        return ((ll[0] - ORIGIN[0]) * self.kx, (ll[1] - ORIGIN[1]) * self.ky)

    def xz(self, lon, lat):
        mx, my = self._m((lon, lat))
        return (mx * self.e[0] + my * self.e[1], -(mx * self.n[0] + my * self.n[1]))


def inside(p):
    return WINDOW[0] <= p[0] <= WINDOW[1] and WINDOW[2] <= p[1] <= WINDOW[3]


def ring_cm(r, tol, min_area):
    """Closed ring -> open ring in centimetres after simplification (Douglas-Peucker at tol metres)."""
    if len(r) > 1 and r[0] == r[-1]:
        r = r[:-1]
    if len(r) < 3:
        return None
    far = max(range(len(r)), key=lambda i: (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2)
    s = B.dp(r[:far + 1], tol)[:-1] + B.dp(r[far:] + [r[0]], tol)[:-1]
    out = []
    for x, z in s:
        p = (round(x, 2), round(z, 2))
        if not out or out[-1] != p:
            out.append(p)
    if len(out) < 3 or abs(B.area(out)) < min_area:
        return None
    return out


def polys_of(geom):
    if geom is None:
        return []
    return geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]


def flat(r):
    return [c for p in r for c in p]


def build(cache):
    F = Frame()
    out = {'meta': {
        'about': 'W 125th St vertical slice, Harlem, Manhattan. Generated by scripts/data/build_w125.py.',
        'origin': {'lon': ORIGIN[0], 'lat': ORIGIN[1], 'name': 'W 125th St x St Nicholas Ave (TIGER/Line 2024)'},
        'x_bearing_deg': round(F.bearing, 2),
        'units': 'metres; +x along W 125th St toward Frederick Douglass Blvd; -z to the street\'s north side',
        'window': WINDOW,
        'sources': ['NYC Open Data 5zhs-2jue Building Footprints', 'NYC Open Data 52n9-sdep / i36f-5ih7 / ees7-4ufv /'
                    ' 5xvt-8cbk NYC Planimetric Database (Sidewalk, Roadbed, Median, Curbs)',
                    'NYC Open Data uvpi-gqnh 2015 Street Tree Census', 'NYC Open Data 5bgh-vtsn DEP Hydrants',
                    'US Census TIGER/Line 2024 roads (36061)'],
    }}
    # ---- buildings
    blds, seen, elev = [], set(), []
    for f in sorted(os.listdir(cache)):
        if not f.startswith('buildings_'):
            continue
        for ft in json.load(open(os.path.join(cache, f)))['features']:
            pr = ft['properties']
            key = pr.get('doitt_id') or pr.get('objectid')
            if key in seen or pr.get('feature_code') not in B.KEEP_FEATURES:
                continue
            seen.add(key)
            h_ft = float(pr.get('height_roof') or 0)
            if h_ft <= 0:
                continue
            for poly in polys_of(ft['geometry']):
                rings = []
                for k, ring in enumerate(poly):
                    pts = [F.xz(lon, lat) for lon, lat in ring]
                    if k == 0 and not any(inside(p) for p in pts):
                        break
                    r = ring_cm(pts, 0.12, 3.0 if k == 0 else 1.0)
                    if r is None:
                        if k == 0:
                            break
                        continue
                    rings.append(B.orient(r, cw=(k == 0)))
                if not rings:
                    continue
                g = float(pr.get('ground_elevation') or 0) * 0.3048
                yr = int(pr.get('construction_year') or 0)
                blds.append({'bin': pr.get('bin'), 'y': yr, 'h': round(h_ft * 0.3048, 2), 'g': round(g, 2),
                             'r': [flat(r) for r in rings]})
                if abs(rings[0][0][1]) < 60 and abs(rings[0][0][0]) < 160:
                    elev.append(g)
    out['buildings'] = blds
    if elev:
        out['meta']['ground_elevation_m_near_street'] = [round(min(elev), 1), round(max(elev), 1)]
    # ---- ground polygons and curbs
    for name in ('sidewalk', 'roadbed', 'median'):
        polys = []
        for ft in json.load(open(os.path.join(cache, 'w125_' + name + '.geojson')))['features']:
            for poly in polys_of(ft['geometry']):
                rings = []
                for k, ring in enumerate(poly):
                    r = ring_cm([F.xz(lon, lat) for lon, lat in ring], 0.05, 0.5)
                    if r is None:
                        if k == 0:
                            break
                        continue
                    rings.append(B.orient(r, cw=(k == 0)))
                if rings and any(inside(p) for p in rings[0]):
                    polys.append([flat(r) for r in rings])
        out[name] = polys
    curbs = []
    for ft in json.load(open(os.path.join(cache, 'w125_curbs.geojson')))['features']:
        g = ft['geometry']
        for line in (g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]):
            pts = B.dp([F.xz(lon, lat) for lon, lat in line], 0.05)
            if any(inside(p) for p in pts):
                curbs.append([round(c, 2) for p in pts for c in p])
    out['curbs'] = curbs
    # ---- points
    hyd = []
    for ft in json.load(open(os.path.join(cache, 'w125_hydrants.geojson')))['features']:
        lon, lat = ft['geometry']['coordinates']
        p = F.xz(lon, lat)
        if inside(p):
            hyd.append([round(p[0], 2), round(p[1], 2)])
    out['hydrants'] = hyd
    trees = []
    for t in json.load(open(os.path.join(cache, 'w125_trees.json'))):
        if t.get('status') != 'Alive' or not t.get('latitude'):
            continue
        p = F.xz(float(t['longitude']), float(t['latitude']))
        if inside(p):
            trees.append([round(p[0], 2), round(p[1], 2), int(t.get('tree_dbh') or 0), t.get('spc_common') or '',
                          t.get('health') or ''])
    out['trees'] = trees
    # ---- street centrelines and names (for signs and the minimap)
    z = zipfile.ZipFile(os.path.join(cache, 'roads.zip'))
    shp = B.read_shp_polylines(z.read('tl_2024_36061_roads.shp'))
    dbf = B.read_dbf(z.read('tl_2024_36061_roads.dbf'))
    streets = []
    for geom, row in zip(shp, dbf):
        if row['MTFCC'] not in B.ROAD_CLASS:
            continue
        for part in geom:
            pts = [F.xz(lon, lat) for lon, lat in part]
            if any(inside(p) for p in pts):
                streets.append({'name': row['FULLNAME'], 'mtfcc': row['MTFCC'],
                                'p': [round(c, 2) for p in pts for c in p]})
    out['streets'] = streets
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as fh:
        json.dump(out, fh, separators=(',', ':'))
    print('buildings', len(blds), 'sidewalk', len(out['sidewalk']), 'roadbed', len(out['roadbed']), 'median',
          len(out['median']), 'curbs', len(curbs), 'trees', len(trees), 'hydrants', len(hyd), 'streets',
          len(streets), '->', OUT, os.path.getsize(OUT) // 1024, 'KiB')
    print('meta', out['meta'].get('ground_elevation_m_near_street'), 'bearing', out['meta']['x_bearing_deg'])


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('fetch', 'build'):
        sys.exit(__doc__)
    (fetch if sys.argv[1] == 'fetch' else build)(sys.argv[2])
