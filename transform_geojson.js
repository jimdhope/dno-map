#!/usr/bin/env node
// Transform NESO DNO license-area GeoJSON from OSGB36 (EPSG:27700) to WGS84 (EPSG:4326)
const fs = require('fs');
const proj4 = require('proj4');

proj4.defs('EPSG:27700', '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.060,0.1502,0.2470,0.8421,-20.4894 +units=m +no_defs');

const raw = JSON.parse(fs.readFileSync('/tmp/dno-map/dno_areas_raw.geojson', 'utf8'));

function transformCoords(coords) {
  if (typeof coords[0] === 'number') {
    return proj4('EPSG:27700', 'EPSG:4326', [coords[0], coords[1]]);
  }
  return coords.map(transformCoords);
}

raw.features.forEach(f => {
  f.geometry.coordinates = transformCoords(f.geometry.coordinates);
});
delete raw.crs;

fs.writeFileSync('/tmp/dno-map/public/dno-areas.geojson', JSON.stringify(raw));
console.log('Transformed', raw.features.length, 'features');
