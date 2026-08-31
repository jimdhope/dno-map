const express = require('express');
const cors = require('cors');
const path = require('path');

// Build/version stamp — bump on each release so running version is verifiable
const VERSION = '2026-08-31-n8n';

const app = express();
const PORT = process.env.PORT || 3000;

// --- Config (must be supplied via environment / .env / compose) ---
const CONFIG = {
  // n8n unified incidents endpoint (on VPS use internal http://n8n:5678/... ; locally can be the CF URL)
  N8N_WEBHOOK_URL: process.env.N8N_WEBHOOK_URL || 'http://n8n:5678/webhook/v1/incidents/active',
};

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Cache ---
let cache = {
  incidents: [],
  lastFetch: null,
  postcodeResults: {},
  prevGeo: [],
};

// --- DNO area mapping ---
const DNO_MAP = {
  // Northern Powergrid
  'AB3': 'Northern Powergrid', 'BT': 'Northern Powergrid', 'DD': 'Northern Powergrid',
  'DG': 'Northern Powergrid', 'HD': 'Northern Powergrid', 'HG': 'Northern Powergrid',
  'HX': 'Northern Powergrid', 'IV': 'Northern Powergrid', 'KW': 'Northern Powergrid',
  'LD': 'Northern Powergrid', 'LL': 'Northern Powergrid', 'LS': 'Northern Powergrid',
  'ML': 'Northern Powergrid', 'OL': 'Northern Powergrid', 'PA': 'Northern Powergrid',
  'PH': 'Northern Powergrid', 'S': 'Northern Powergrid', 'SR': 'Northern Powergrid',
  'TS': 'Northern Powergrid', 'WF': 'Northern Powergrid', 'ZE': 'Northern Powergrid',

  // SSEN
  'AB': 'SSEN', 'BD': 'SSEN', 'KY': 'SSEN', 'NE': 'SSEN', 'TD': 'SSEN',

  // National Grid (Western Power)
  'B': 'National Grid', 'BA': 'National Grid', 'BB': 'National Grid',
  'BH': 'National Grid', 'BL': 'National Grid', 'BR': 'National Grid',
  'BS': 'National Grid', 'CA': 'National Grid', 'CB': 'National Grid',
  'CF': 'National Grid', 'CH': 'National Grid', 'CM': 'National Grid',
  'CV': 'National Grid', 'DH': 'National Grid', 'DN': 'National Grid',
  'DT': 'National Grid', 'E': 'National Grid', 'EC': 'National Grid',
  'EH': 'National Grid', 'EN': 'National Grid', 'EX': 'National Grid',
  'FY': 'National Grid', 'G': 'National Grid', 'GL': 'National Grid',
  'GU': 'National Grid', 'HA': 'National Grid', 'HR': 'National Grid',
  'HU': 'National Grid', 'IP': 'National Grid', 'L': 'National Grid',
  'LA': 'National Grid', 'LE': 'National Grid', 'LN': 'National Grid',
  'NG': 'National Grid', 'NN': 'National Grid', 'NR': 'National Grid',
  'OX': 'National Grid', 'PL': 'National Grid', 'PO': 'National Grid',
  'RG': 'National Grid', 'S': 'National Grid', 'SE': 'National Grid',
  'SL': 'National Grid', 'SM': 'National Grid', 'SO': 'National Grid',
  'SP': 'National Grid', 'ST': 'National Grid', 'SY': 'National Grid',
  'TA': 'National Grid', 'TF': 'National Grid', 'TQ': 'National Grid',
  'TR': 'National Grid', 'WA': 'National Grid', 'WC': 'National Grid',
  'WD': 'National Grid', 'WR': 'National Grid', 'WS': 'National Grid',
  'WV': 'National Grid', 'YO': 'National Grid', 'WS': 'National Grid',

  // UK Power Networks
  'CR': 'UK Power Networks', 'E': 'UK Power Networks', 'EC': 'UK Power Networks',
  'EN': 'UK Power Networks', 'HA': 'UK Power Networks', 'IG': 'UK Power Networks',
  'KT': 'UK Power Networks', 'N': 'UK Power Networks', 'NW': 'UK Power Networks',
  'RM': 'UK Power Networks', 'SE': 'UK Power Networks', 'SW': 'UK Power Networks',
  'TW': 'UK Power Networks', 'UB': 'UK Power Networks', 'W': 'UK Power Networks',
  'WC': 'UK Power Networks', 'WG': 'UK Power Networks',
};

// --- Postcode helpers ---
function outwardCode(postcode) {
  const n = postcode.toUpperCase().replace(/\s/g, '');
  return n.match(/^([A-Z]{1,2}\d{1,2}[A-Z]?)/)?.[1] || n.slice(0, 3);
}

function lookupLatLon(postcode) {
  const oc = outwardCode(postcode);
  const CENTRES = {
    'AB': [-2.0, 57.0], 'AL': [-0.4, 51.8], 'B': [-2.0, 52.5],
    'BA': [-2.5, 51.5], 'BB': [-2.0, 53.5], 'BD': [-1.5, 53.5],
    'BH': [-1.5, 50.7], 'BL': [-3.0, 53.5], 'BR': [-0.1, 51.4],
    'BS': [-2.5, 51.5], 'CA': [-3.5, 54.5], 'CB': [-0.1, 52.2],
    'CF': [-3.0, 51.5], 'CH': [-2.5, 53.5], 'CM': [0.5, 51.5],
    'CR': [-0.1, 51.5], 'CT': [-1.0, 51.5], 'CV': [-1.5, 52.5],
    'DD': [-2.5, 54.5], 'DG': [-3.5, 55.5], 'DL': [-2.0, 54.5],
    'DN': [-1.0, 54.5], 'DT': [-3.0, 50.7], 'E': [-0.1, 51.5],
    'EC': [-0.1, 51.5], 'EH': [-3.0, 55.5], 'EN': [-0.3, 51.6],
    'EX': [-3.0, 50.7], 'FY': [-3.0, 53.5], 'G': [-3.5, 55.0],
    'GL': [-2.5, 51.5], 'GU': [0.3, 51.3], 'HA': [-0.3, 51.5],
    'HD': [-1.5, 53.5], 'HG': [-1.5, 53.5], 'HR': [-1.0, 51.5],
    'HU': [-1.0, 53.5], 'IG': [0.1, 51.5], 'IP': [1.0, 52.1],
    'IV': [-4.0, 56.0], 'KA': [-4.0, 55.5], 'KT': [0.3, 51.3],
    'KW': [-3.5, 58.0], 'L': [-2.5, 53.5], 'LA': [-3.5, 54.5],
    'LD': [-3.0, 51.5], 'LE': [-1.5, 52.5], 'LL': [-3.0, 51.5],
    'LN': [-0.5, 52.5], 'LS': [-1.5, 53.5], 'LU': [0.1, 51.6],
    'M': [-2.0, 53.5], 'ME': [0.3, 51.4], 'MK': [-0.8, 52.0],
    'N': [-0.2, 51.5], 'NE': [-1.5, 52.5], 'NG': [-1.0, 53.0],
    'NN': [-1.0, 52.5], 'NR': [-1.0, 52.6], 'NW': [-0.2, 51.5],
    'OL': [-2.0, 53.5], 'OX': [-1.5, 51.5], 'PA': [-4.5, 55.8],
    'PE': [-0.5, 52.5], 'PH': [-4.0, 56.5], 'PL': [-4.0, 50.5],
    'PO': [1.0, 51.0], 'PR': [-3.0, 53.5], 'RG': [-1.0, 51.5],
    'S': [-1.5, 53.0], 'SE': [0.0, 51.5], 'SL': [-0.5, 51.5],
    'SM': [-0.3, 51.4], 'SO': [-1.0, 51.0], 'SP': [-1.5, 51.5],
    'SR': [-3.0, 51.5], 'SS': [-3.0, 51.5], 'ST': [-2.5, 52.0],
    'SW': [-0.2, 51.5], 'SY': [-3.0, 52.0], 'TA': [-3.5, 51.0],
    'TD': [-3.0, 55.5], 'TF': [-2.5, 52.5], 'TQ': [-0.5, 51.0],
    'TR': [1.0, 51.0], 'TS': [-1.0, 54.5], 'TW': [-0.5, 51.3],
    'UB': [0.3, 51.5], 'W': [-0.2, 51.5], 'WA': [-3.0, 52.5],
    'WC': [-0.1, 51.5], 'WD': [-0.3, 51.6], 'WF': [-2.0, 54.0],
    'WS': [-2.0, 52.5], 'WV': [-2.5, 52.5], 'YO': [-1.5, 53.5],
    'ZE': [-3.5, 58.5],
  };
  if (CENTRES[oc]) return CENTRES[oc];
  const rough = {
    'A': [-2.0, 57.0], 'B': [-2.0, 52.5], 'C': [-3.0, 51.5],
    'D': [-2.0, 54.5], 'E': [-0.1, 51.5], 'F': [-3.0, 50.5],
    'G': [-3.5, 55.0], 'H': [-0.3, 51.5], 'K': [-4.0, 55.5],
    'L': [-2.5, 53.5], 'M': [-2.0, 53.5], 'N': [-0.2, 51.5],
    'P': [1.0, 51.0], 'R': [-1.0, 51.5], 'S': [-1.5, 53.0],
    'T': [-2.5, 52.0], 'W': [-0.2, 51.5],
  };
  const f = oc[0];
  if (rough[f]) return rough[f];
  return [-3.0, 53.0];
}

function findDno(postcode) {
  const oc = outwardCode(postcode);
  if (DNO_MAP[oc]) return DNO_MAP[oc];
  const lonLat = lookupLatLon(postcode);
  if (lonLat[1] > 55) return 'Northern Powergrid';
  if (lonLat[1] < 51 && lonLat[0] < -2) return 'National Grid';
  if (lonLat[1] > 52 && lonLat[0] > -2) return 'UK Power Networks';
  if (lonLat[0] < -3) return 'National Grid';
  return 'National Grid';
}

// --- API endpoints ---

app.get('/api/incidents', async (req, res) => {
  if (cache.lastFetch && Date.now() - cache.lastFetch < 4 * 60 * 1000) {
    return res.json({ incidents: cache.incidents, timestamp: cache.lastFetch });
  }
  console.log('[API] Fetching from n8n...');
  try {
    const all = await fetchFromN8n();
    cache.incidents = dedupe(all);
    cache.lastFetch = Date.now();
    console.log(`[API] Cached ${cache.incidents.length} incidents from n8n`);
    res.json({ incidents: cache.incidents, timestamp: cache.lastFetch });
  } catch (e) {
    console.error('[API] Error:', e.message);
    if (cache.incidents.length) return res.json({ incidents: cache.incidents, stale: true, timestamp: cache.lastFetch });
    res.status(500).json({ error: 'Failed to fetch incidents' });
  }
});

app.get('/api/postcode', async (req, res) => {
  const pc = (req.query.postcode || '').toUpperCase().replace(/\s/g, '');
  if (!pc) return res.status(400).json({ error: 'Postcode required' });
  if (!pc.match(/^[A-Z]{1,2}\d{1,2}[A-Z]?\d[A-Z]{2}$/))
    return res.status(400).json({ error: 'Invalid format. Use e.g. LS1 1AA' });

  const oc = outwardCode(pc);
  const [lon, lat] = lookupLatLon(pc);
  const dno = findDno(pc);
  const cacheKey = `pc_${oc}`;

  if (cache.postcodeResults[cacheKey] && Date.now() - cache.postcodeResults[cacheKey].timestamp < 4 * 60 * 1000) {
    return res.json({ ...cache.postcodeResults[cacheKey], searchLocation: { lon, lat }, dno, postcode: pc, outwardCode: oc });
  }

  // Get all incidents
  const allRes = await fetch(`http://localhost:${PORT}/api/incidents`);
  const allData = await allRes.json();
  const all = allData.incidents || [];

  // Find matches: same outward code
  const matches = all.filter(i => {
    if (!i.postcode) return false;
    const io = outwardCode(i.postcode);
    return io === oc || (io.length >= 2 && oc.length >= 2 && io.slice(0, 2) === oc.slice(0, 2));
  });

  // Also nearby (incidents with coords within ~40km)
  const nearby = all.filter(i => {
    if (!i.lon || !i.lat || matches.includes(i)) return false;
    const d = Math.sqrt((i.lon - lon) ** 2 + (i.lat - lat) ** 2 * 69 * 69);
    return d < 40;
  });

  const result = { postcode: pc, outwardCode: oc, searchLocation: { lon, lat }, dno, count: matches.length + nearby.length, incidents: [...matches, ...nearby], timestamp: Date.now() };
  cache.postcodeResults[cacheKey] = result;
  res.json(result);
});

app.get('/api/regions', (req, res) => {
  res.json({ regions: DNO_MAP });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', version: VERSION, uptime: process.uptime(), cacheSize: cache.incidents.length, lastFetch: cache.lastFetch });
});

const server = app.listen(PORT, () => {
  console.log(`Power Cut Map listening on :${PORT}`);
  console.log('  GET /                  - Web UI');
  console.log('  GET /api/incidents     - All incidents');
  console.log('  GET /api/postcode?postcode=LS1+1AA - Search');
  console.log('  GET /health            - Status');
  fetchAndCache();
});

setInterval(fetchAndCache, 4 * 60 * 1000);

async function fetchAndCache() {
  console.log('[Scheduler] Fetching from n8n...');
  try {
    const all = await fetchFromN8n();
    cache.incidents = dedupe(all);

    // Carry forward road/town from previous cache (avoid re-geocoding every cycle)
    const prevGeo = new Map(cache.prevGeo || []);
    for (const i of all) {
      const key = `${i.source}|${i.reference || i.postcode || ''}`;
      const g = prevGeo.get(key);
      if (g && (g.road || g.town)) {
        if (!i.road) i.road = g.road;
        if (!i.town) i.town = g.town;
      }
    }

    // Reverse-geocode incidents with coords but no postcode
    const needsPc = all.filter(i => i.lat && i.lon && !i.postcode);
    if (needsPc.length) {
      console.log(`[Scheduler] Reverse-geocoding ${needsPc.length} incidents with coords but no postcode`);
      const geocoded = await reverseGeocodeBatch(needsPc);
      // Merge geocoded postcodes back (match by source + reference)
      for (const g of geocoded) {
        const idx = all.findIndex(i => i.source === g.source && i.reference === g.reference);
        if (idx >= 0 && g.postcode && !all[idx].postcode) all[idx].postcode = g.postcode;
      }
    }

    // Forward-geocode incidents that have a postcode but no coordinates (e.g. National Grid)
    const needsCoords = all.filter(i => i.postcode && !i.lat && !i.lon);
    if (needsCoords.length) {
      console.log(`[Scheduler] Geocoding ${needsCoords.length} postcodes to coordinates`);
      await geocodePostcodes(needsCoords);
    }

    // Enrich road + town/city for any incident with coords but no road yet
    const needsRoad = all.filter(i => i.lat && i.lon && !i.road);
    if (needsRoad.length) {
      console.log(`[Scheduler] Enriching road/town for ${needsRoad.length} incidents`);
      await enrichRoadTown(needsRoad);
    }

    cache.incidents = dedupe(all);
    // Persist road/town for carry-forward next cycle
    cache.prevGeo = all
      .filter(i => i.lat && i.lon)
      .map(i => [`${i.source}|${i.reference || i.postcode || ''}`, { road: i.road || '', town: i.town || '' }]);
    cache.lastFetch = Date.now();
    console.log(`[Scheduler] Cached ${cache.incidents.length} incidents from n8n`);
  } catch (e) { console.error('[Scheduler] Error:', e.message); }
}

// Pull the unified incidents feed from n8n and map it to the internal shape.
async function fetchFromN8n() {
  const url = CONFIG.N8N_WEBHOOK_URL;
  if (!url) { console.error('[n8n] N8N_WEBHOOK_URL not set'); return []; }
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('n8n HTTP ' + r.status);
  const d = await r.json();
  const incidents = Array.isArray(d.data) ? d.data : [];
  return incidents.map(i => {
    const coords = i.location && i.location.coordinates;
    const lat = (coords && coords.length === 2) ? coords[1] : null;
    const lon = (coords && coords.length === 2) ? coords[0] : null;
    const startedAt = (i.timestamps && i.timestamps.started_at) || null;
    return {
      source: i.dno,
      dno: i.dno,
      incident_id: i.incident_id,
      reference: i.incident_id,
      postcode: i.postcode || '',
      status: i.status,
      lat, lon,
      customersAffected: (i.customers_affected == null) ? null : i.customers_affected,
      estRestoration: i.estimated_restoration || '',
      road: i.road || '',
      town: i.town || '',
      severity: i.severity || '',
      startedAt,
      provider_raw_data: i.provider_raw_data,
    };
  });
}

// Reverse-geocode: WGS84 lat/lon → nearest UK postcode via findthatpostcode.uk
// findthatpostcode shape: relationships.nearest_postcode.data.id
async function reverseGeocodeBatch(items) {
  const results = [];
  for (const item of items) {
    if (!item.lat || !item.lon || item.postcode) { results.push(item); continue; }
    try {
      const url = 'https://findthatpostcode.uk/points/' + item.lat + ',' + item.lon + '.json';
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (r.ok) {
        const d = await r.json();
        const pc = d?.data?.relationships?.nearest_postcode?.data?.id;
        if (pc) item.postcode = pc;
      }
    } catch (e) { /* keep original */ }
    results.push(item);
  }
  return results;
}

// Forward-geocode: UK postcode -> WGS84 lat/lon via postcodes.io
async function geocodePostcodes(items) {
  for (const item of items) {
    const pc = (item.postcode || '').replace(/\s/g, '');
    if (!pc) continue;
    try {
      const url = 'https://api.postcodes.io/postcodes/' + encodeURIComponent(pc);
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const d = await r.json();
      if (d?.result?.latitude != null && d?.result?.longitude != null) {
        item.lat = parseFloat(d.result.latitude);
        item.lon = parseFloat(d.result.longitude);
      }
    } catch (e) { /* leave blank */ }
  }
  return items;
}

// Street-level reverse geocode via OSM Nominatim → road + town/city
// Spaced ~1.1s between calls to respect Nominatim usage policy.
async function enrichRoadTown(items) {
  for (let k = 0; k < items.length; k++) {
    const item = items[k];
    if (k > 0) await new Promise(r => setTimeout(r, 1100));
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${item.lat}&lon=${item.lon}&zoom=18`;
      const r = await fetch(url, { headers: { 'User-Agent': 'dno-map/1.0 (power-cut dashboard)' }, signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const d = await r.json();
      const a = d?.address || {};
      item.road = a.road || a.pedestrian || a.footway || '';
      item.town = a.city || a.town || a.village || a.suburb || a.county || '';
    } catch (e) { /* leave blank */ }
  }
}

// --- (Old per-DNO direct fetchers removed — ingestion now handled by the n8n
// "Active Incidents" workflow and read via fetchFromN8n above.) ---

function dedupe(list) {
  const seen = new Map();
  for (const item of list) {
    const key = item.postcode ? `pc_${item.postcode}` : `loc_${item.lon}_${item.lat}`;
    if (!seen.has(key)) seen.set(key, item);
    else if ((item.customersAffected || 0) > (seen.get(key).customersAffected || 0)) seen.set(key, item);
  }
  return Array.from(seen.values());
}

process.on('SIGTERM', async () => {
  server.close(() => process.exit(0));
});
