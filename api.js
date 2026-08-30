const express = require('express');
const cors = require('cors');
const path = require('path');

// Build/version stamp — bump on each release so running version is verifiable
const VERSION = '2026-08-30-roadtown';

const app = express();
const PORT = process.env.PORT || 3000;

// --- API keys / secrets (must be supplied via environment / .env / compose) ---
const CONFIG = {
  NG_JWT: process.env.NG_JWT || '',
  SPEN_API_KEY: process.env.SPEN_API_KEY || '',
  UKPN_API_KEY: process.env.UKPN_API_KEY || '',
  ENWL_API_KEY: process.env.ENWL_API_KEY || '',
  NPG_API_KEY: process.env.NPG_API_KEY || '',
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
  console.log('[API] Fetching...');
  try {
    const [ng, ssen, ukpn, spen, enwl, npg] = await Promise.all([
      fetchNG(), fetchSSEN(), fetchUKPN(), fetchSPEN(), fetchENWL(), fetchNPG(),
    ]);
    const all = [...ng, ...ssen, ...ukpn, ...spen, ...enwl, ...npg];
    cache.incidents = dedupe(all);
    cache.lastFetch = Date.now();
    console.log(`[API] Cached ${cache.incidents.length} incidents` +
      ` (NG:${ng.length} SSEN:${ssen.length} UKPN:${ukpn.length})`);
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
  console.log('[Scheduler] Fetching...');
  try {
    const results = await Promise.allSettled([
      fetchNG(), fetchSSEN(), fetchUKPN(), fetchSPEN(), fetchENWL(), fetchNPG(),
    ]);
    const ng = results[0].status === 'fulfilled' ? results[0].value : [];
    const ssen = results[1].status === 'fulfilled' ? results[1].value : [];
    const ukpn = results[2].status === 'fulfilled' ? results[2].value : [];
    const spen = results[3].status === 'fulfilled' ? results[3].value : [];
    const enwl = results[4].status === 'fulfilled' ? results[4].value : [];
    const npg = results[5].status === 'fulfilled' ? results[5].value : [];
    if (results.some(r => r.status === 'rejected')) {
      console.error('[Scheduler] Rejected:', results.filter(r => r.status === 'rejected').map(r => r.reason?.message?.substring(0, 80)).join(' | '));
    }
    const all = [...ng, ...ssen, ...ukpn, ...spen, ...enwl, ...npg];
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
    console.log(`[Scheduler] Cached ${cache.incidents.length}` +
      ` (NG:${ng.length} SSEN:${ssen.length} UKPN:${ukpn.length} SPEN:${spen.length} ENWL:${enwl.length} NPG:${npg.length})`);
  } catch (e) { console.error('[Scheduler] Error:', e.message); }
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

// --- National Grid (Western Power) — direct tabular API + CKAN CSV with JWT ---
async function fetchNG() {
  const tabular = await fetchTabular();
  const csvData = await fetchCKAN();
  // Merge: CKAN CSV has lat/lon, tabular has ETR/planned flags
  // Dedupe by postcode, prefer CKAN data (has coords) when available
  const merged = [];
  const csvByPc = new Map();
  for (const item of csvData) {
    const key = item.postcode ? `pc_${item.postcode}` : `loc_${item.lon}_${item.lat}`;
    if (!csvByPc.has(key) || (item.customersAffected || 0) > (csvByPc.get(key).customersAffected || 0)) {
      csvByPc.set(key, item);
    }
  }
  const tabularKeys = new Set();
  for (const item of tabular) {
    const key = item.postcode ? `pc_${item.postcode}` : `loc_${item.lon}_${item.lat}`;
    tabularKeys.add(key);
    const csvItem = csvByPc.get(key);
    if (csvItem && csvItem.lat && csvItem.lon) {
      // Merge: take tabular status/ETR, csv coords
      merged.push({
        ...item,
        lon: csvItem.lon,
        lat: csvItem.lat,
        status: csvItem.status === 'Resolved' ? 'Resolved' : item.status,
        customersAffected: Math.max(item.customersAffected, csvItem.customersAffected),
        estRestoration: item.estRestoration || csvItem.estRestoration,
        reference: item.reference || csvItem.reference,
      });
    } else {
      merged.push(item);
    }
  }
  // Add CSV-only items (new postcodes not in tabular)
  for (const [key, csvItem] of csvByPc) {
    if (!tabularKeys.has(key)) {
      merged.push(csvItem);
    }
  }
  cache.ngLastFetch = Date.now();
  return merged;
}

async function fetchTabular() {
  try {
    const r = await fetch('https://powercuts.nationalgrid.co.uk/__powercuts/getTabularView', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    return (data.incidents || []).map(i => ({
      source: 'National Grid',
      dno: 'National Grid (Western Power)',
      postcode: i.postcodes?.[0] || '',
      area: i.areas?.[0] || '',
      status: i.etr === '1900-01-01 00:00:00' ? 'Live' : 'Planned',
      customersAffected: i.totalOff || 0,
      estRestoration: i.etr !== '1900-01-01 00:00:00' ? i.etr : '',
      lon: null, lat: null,
      lastUpdated: data.lastUpdated,
    }));
  } catch (e) { console.log('[NG-Tabular] Error'); return []; }
}


async function fetchCKAN() {
  try {
    // CKAN package metadata
    const pkg = await fetch('https://connecteddata.nationalgrid.co.uk/dataset/live-power-cuts/datapackage.json', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!pkg.ok) return [];
    const meta = await pkg.json();
    const csvResource = meta.resources?.find(r => r.format === 'CSV' && r.name?.toLowerCase().includes('power outage')) || meta.resources?.[0];
    const csvUrl = csvResource?.path || csvResource?.url || null;
    if (!csvUrl) return [];
    // Download CSV with JWT
    const csvRes = await fetch(csvUrl, {
      headers: { Authorization: 'Bearer ' + CONFIG.NG_JWT },
      signal: AbortSignal.timeout(15000),
    });
    if (!csvRes.ok) return [];
    const text = await csvRes.text();
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return [];
    const header = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
    return lines.slice(1).map(line => {
      const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
      const row = {};
      header.forEach((h, i) => row[h] = vals[i]);
      const lat = row['Location Latitude'] || row.latitude || null;
      const lon = row['Location Longitude'] || row.longitude || null;
      const pc = (row['Postcodes'] || '').toString().split(',')[0] || '';
      return {
        source: 'National Grid',
        dno: 'National Grid (Western Power)',
        postcode: pc,
        area: row['Region'] || '',
        status: (row['Status'] || '').toLowerCase().includes('restor') ? 'Resolved' : 'Live',
        customersAffected: parseInt(row['Confirmed Off'] || '0') || 0,
        estRestoration: row['ETR'] || '',
        lon: lon ? parseFloat(lon) : null,
        lat: lat ? parseFloat(lat) : null,
        lastUpdated: new Date().toISOString(),
        reference: row['Incident ID'] || '',
        message: row['Category'] || '',
        fullPostcodes: row['Postcodes'] || '',
      };
    }).filter(i => i.lat || (i.postcode && i.customersAffected > 0));
  } catch (e) { console.log('[NG-CKAN] Error:', e.message.substring(0, 80)); return []; }
}

// --- SSEN (Scottish & Southern) via OpenDataPortal v4 API ---
async function fetchSSEN() {
  try {
    const r = await fetch('https://external.distribution.prd.ssen.co.uk/opendataportal-prd/v4/api/getallfaults', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const faults = data.faults || [];
    return faults.map(f => {
      const loc = f.location || {};
      const affectedAreas = Array.isArray(f.affectedAreas) ? f.affectedAreas : [];
      // Pick the first affected area as the primary postcode
      const primaryPostcode = affectedAreas.length > 0 ? affectedAreas[0] : '';
      // Status mapping: jobStatus 'FI' = Finished/Resolved, 'I' = In progress, others = Live
      const jobStatus = f.jobStatus || '';
      let status = 'Live';
      if (jobStatus === 'FI') status = 'Resolved';
      else if (jobStatus === 'I' || jobStatus === 'IP') status = 'Live';
      // ETR
      const etr = f.estimatedRestorationTimeUtc || f.estimatedArrivalOnSiteUtc || '';
      return {
        source: 'SSEN',
        dno: 'SSEN (Scottish & Southern)',
        postcode: primaryPostcode,
        area: f.title || '',
        status: status,
        customersAffected: f.customerCount || 0,
        estRestoration: etr ? new Date(etr).toISOString() : '',
        lon: loc.longitude ?? null,
        lat: loc.latitude ?? null,
        lastUpdated: data.timestampUtc || new Date().toISOString(),
        reference: f.reference || '',
        message: f.message || '',
        allPostcodes: affectedAreas.join(', '),
        type: f.type || '',
      };
    });
  } catch (e) { console.log('[SSEN] Error:', e.message.substring(0, 80)); return []; }
}

// --- SP Energy Networks via OpenDataSoft (with API key) ---
async function fetchSPEN() {
  const API_KEY = CONFIG.SPEN_API_KEY;
  try {
    const r = await fetch('https://spenergynetworks.opendatasoft.com/api/explore/v2.1/catalog/datasets/national-energy-outage-data/records/?lang=en&limit=100', {
      headers: { Accept: 'application/json', 'Authorization': 'Apikey ' + API_KEY },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const statusMap = {
      'Awaiting': 'Live',
      'In Progress': 'Live',
      'Restored': 'Resolved',
      'Completed': 'Resolved',
    };
    return (data.results || []).map(rec => {
      let lat = rec.location_latitude ?? (rec.geo_point_2d?.lat ?? null);
      let lon = rec.location_longitude ?? (rec.geo_point_2d?.lon ?? null);
      const postcode = rec.post_code || '';
      const etr = rec.etr ? new Date(rec.etr).toISOString() : '';
      return {
        source: 'SP Energy Networks',
        dno: 'SP Energy Networks',
        postcode: postcode,
        area: rec.region || rec.licence_area || '',
        status: statusMap[rec.status] || rec.status || 'Live',
        customersAffected: rec.customers_affected || 0,
        estRestoration: etr,
        lon: lon,
        lat: lat,
        lastUpdated: rec.date_of_reported_fault || new Date().toISOString(),
        reference: rec.fault_id,
        message: '',
        allPostcodes: '',
        type: rec.voltage || '',
      };
    });
  } catch (e) { console.log('[SPEN] Error:', e.message.substring(0, 80)); return []; }
}

// --- UK Power Networks via OpenDataSoft ---
async function fetchUKPN() {
  const API_KEY = CONFIG.UKPN_API_KEY;
  try {
    const r = await fetch('https://ukpowernetworks.opendatasoft.com/api/explore/v2.1/catalog/datasets/ukpn-live-faults/records?limit=100&api_key=' + API_KEY, {
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const statusLabels = { 1: 'Planned', 2: 'Unplanned', 5: 'Restored' };
    return (data.results || []).map(rec => {
      const gp = rec.geopoint || {};
      return {
        source: 'UK Power Networks',
        dno: 'UK Power Networks',
        postcode: rec.postcodesaffected || '',
        area: rec.operatingzone || '',
        status: statusLabels[rec.statusid] || rec.powercuttype || 'Unknown',
        customersAffected: rec.nocustomeraffected || rec.noplannedcustomers || 0,
        estRestoration: rec.estimatedrestorationdate || rec.incidenttypetbcestimatedfriendlydescription || '',
        lon: gp.lon ?? null,
        lat: gp.lat ?? null,
        lastUpdated: rec.receiveddate || new Date().toISOString(),
        reference: rec.incidentreference,
        message: rec.mainmessage || '',
        fullPostcodes: rec.fullpostcodedata || '',
      };
    });
  } catch (e) { console.log('[UKPN] Error:', e.message.substring(0, 80)); return []; }
}

// --- Electricity North West via OpenDataSoft (with API key) ---
async function fetchENWL() {
  const API_KEY = CONFIG.ENWL_API_KEY;
  try {
    const r = await fetch('https://electricitynorthwest.opendatasoft.com/api/explore/v2.1/catalog/datasets/live_incidents/records?timezone=UTC&include_links=false&include_app_metas=false&apikey=' + API_KEY, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return [];
    const data = await r.json();
    const statusMap = {
      'Dispatched': 'Live',
      'En Route': 'Live',
      'On Time': 'Live',
      'Completed': 'Resolved',
    };
    return (data.results || []).map(rec => {
      const gp = rec.geo_point_2d || {};
      return {
        source: 'Electricity North West',
        dno: 'Electricity North West',
        postcode: '',
        area: rec.incident_type || '',
        status: statusMap[rec.incident_status] || rec.incident_status || 'Live',
        customersAffected: rec.customers_affected || 0,
        estRestoration: rec.estimated_restoration_time || '',
        lon: gp.lon ?? null,
        lat: gp.lat ?? null,
        lastUpdated: rec.outage_time || new Date().toISOString(),
        reference: rec.incident_num || '',
        message: '',
        allPostcodes: '',
        type: rec.incident_type || '',
      };
    });
  } catch (e) { console.log('[ENWL] Error:', e.message.substring(0, 80)); return []; }
}

// --- Northern Powergrid via OpenDataSoft ---
async function fetchNPG() {
  const API_KEY = CONFIG.NPG_API_KEY;
  try {
    const statusLabels = { 5: 'Live', 6: 'Live', 7: 'Live', 8: 'Resolved' };
    const incidents = [];           // grouped by incidentid
    const byId = new Map();
    let offset = 0;
    for (let page = 0; page < 12; page++) {
      const r = await fetch('https://northernpowergrid.opendatasoft.com/api/explore/v2.1/catalog/datasets/live-power-cuts-data/records?limit=100&offset=' + offset + '&timezone=UTC&include_links=false&include_app_metas=false&apikey=' + API_KEY, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) break;
      const data = await r.json();
      const rows = data.results || [];
      if (!rows.length) break;
      for (const rec of rows) {
        const key = rec.incidentid || rec.reference || `INCD-${rec.id}`;
        let g = byId.get(key);
        if (!g) {
          g = {
            source: 'Northern Powergrid',
            dno: 'Northern Powergrid',
            postcodes: new Set(),
            area: rec.area || '',
            status: statusLabels[rec.incidentstatus] || 'Live',
            customersAffected: 0,
            estRestoration: rec.estimatedtimetillresolution || '',
            lat: rec.lat ?? (rec.geopoint?.lat ?? null),
            lon: rec.lng ?? (rec.geopoint?.lon ?? null),
            lastUpdated: rec.updatedate || rec.insertdate || new Date().toISOString(),
            reference: rec.reference || `INCD-${rec.incidentid}`,
            message: rec.reason || rec.natureofoutage || '',
            type: rec.type || '',
          };
          byId.set(key, g);
          incidents.push(g);
        }
        if (Array.isArray(rec.postcode)) rec.postcode.forEach(p => p && g.postcodes.add(p));
        g.customersAffected += (rec.totalconfirmedpowercut || 0);
      }
      if (rows.length < 100) break;
      offset += 100;
    }
    // Finalise: join postcodes, pick primary
    for (const g of incidents) {
      g.allPostcodes = Array.from(g.postcodes).join(', ');
      g.postcode = g.postcodes.values().next().value || '';
      delete g.postcodes;
    }
    return incidents;
  } catch (e) { console.log('[NPG] Error:', e.message.substring(0, 80)); return []; }
}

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
