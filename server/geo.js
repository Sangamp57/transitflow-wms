"use strict";

const { round } = require("./util");

const ORIGIN = {
  name: "Shanghai Transit Hub",
  address: "Waigaoqiao Free Trade Zone, Pudong, Shanghai",
  city: "Shanghai",
  lat: 31.3450,
  lng: 121.5880
};

const CORRIDORS = [
  {
    match: ["beijing", "tianjin", "hebei"],
    points: [
      ["Suzhou", 31.2989, 120.5853],
      ["Wuxi", 31.4912, 120.3119],
      ["Changzhou", 31.8107, 119.9741],
      ["Nanjing", 32.0603, 118.7969],
      ["Xuzhou", 34.2044, 117.2858],
      ["Jinan", 36.6512, 117.1201],
      ["Tianjin", 39.3434, 117.3616],
      ["Beijing", 39.9042, 116.4074]
    ]
  },
  {
    match: ["shenzhen", "guangzhou", "dongguan", "guangdong", "foshan"],
    points: [
      ["Hangzhou", 30.2741, 120.1551],
      ["Ningbo", 29.8683, 121.5440],
      ["Wenzhou", 27.9938, 120.6994],
      ["Fuzhou", 26.0745, 119.2965],
      ["Xiamen", 24.4798, 118.0894],
      ["Shantou", 23.3541, 116.6819],
      ["Shenzhen", 22.5431, 114.0579]
    ]
  },
  {
    match: ["hangzhou", "jiaxing", "shaoxing"],
    points: [
      ["Jiaxing", 30.7522, 120.75],
      ["Hangzhou", 30.2741, 120.1551]
    ]
  },
  {
    match: ["nanjing", "jiangsu"],
    points: [
      ["Suzhou", 31.2989, 120.5853],
      ["Wuxi", 31.4912, 120.3119],
      ["Nanjing", 32.0603, 118.7969]
    ]
  },
  {
    match: ["shanghai", "pudong", "century avenue"],
    points: [
      ["Waigaoqiao", 31.3550, 121.5700],
      ["Pudong", 31.2304, 121.5442]
    ]
  }
];

const CITY_COORDS = {
  Beijing: [39.9042, 116.4074],
  Tianjin: [39.3434, 117.3616],
  Shenzhen: [22.5431, 114.0579],
  Guangzhou: [23.1291, 113.2644],
  Hangzhou: [30.2741, 120.1551],
  Nanjing: [32.0603, 118.7969],
  Suzhou: [31.2989, 120.5853],
  Shanghai: [31.2304, 121.4737]
};

function haversineKm(a, b) {
  const radius = 6371.0088;
  const toRad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
}

function routeWithDistances(route) {
  let total = 0;
  const points = route.map((point, index) => {
    const copy = { name: point.name || `Waypoint ${index + 1}`, lat: Number(point.lat), lng: Number(point.lng), distance: total };
    if (index > 0) {
      total += haversineKm(route[index - 1], point);
      copy.distance = total;
    }
    return copy;
  });
  return { points, total };
}

function destinationCity(address, fallback) {
  const text = String(address || "").toLowerCase();
  const cities = [
    ["Beijing", ["beijing"]],
    ["Shenzhen", ["shenzhen"]],
    ["Guangzhou", ["guangzhou"]],
    ["Hangzhou", ["hangzhou"]],
    ["Nanjing", ["nanjing"]],
    ["Tianjin", ["tianjin"]],
    ["Suzhou", ["suzhou"]],
    ["Shanghai", ["shanghai", "pudong"]]
  ];
  for (const [city, words] of cities) {
    if (words.some((word) => text.includes(word))) return city;
  }
  return fallback || "Shanghai";
}

function buildRoute(city, destLat, destLng) {
  const normalized = String(city || "").toLowerCase();
  const corridor = CORRIDORS.find((item) => item.match.some((word) => normalized.includes(word)));
  const route = [{ name: ORIGIN.name, lat: ORIGIN.lat, lng: ORIGIN.lng }];
  if (corridor) {
    corridor.points.forEach(([name, lat, lng]) => route.push({ name, lat, lng }));
  }
  const last = route[route.length - 1];
  route.push({ name: city || "Destination", lat: Number(destLat), lng: Number(destLng) });
  if (haversineKm(last, route[route.length - 1]) < 0.2) route.pop();
  return route;
}

function interpolate(route, progress) {
  const { points, total } = routeWithDistances(route);
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  const target = total * clamped;
  let index = 0;
  while (index < points.length - 1 && points[index + 1].distance < target) index++;
  const start = points[index];
  const end = points[Math.min(index + 1, points.length - 1)];
  const segment = Math.max(0.001, end.distance - start.distance);
  const ratio = Math.max(0, Math.min(1, (target - start.distance) / segment));
  const lat = start.lat + (end.lat - start.lat) * ratio;
  const lng = start.lng + (end.lng - start.lng) * ratio;
  const bearing = (Math.atan2(end.lng - start.lng, end.lat - start.lat) * 180) / Math.PI;
  const heading = bearing >= 0 ? bearing : bearing + 360;
  return {
    lat: round(lat, 6),
    lng: round(lng, 6),
    heading: round(heading, 1),
    distanceKm: round(total, 2),
    segmentName: end.name,
    segmentIndex: index
  };
}

function nearestProgress(route, point) {
  const { points, total } = routeWithDistances(route);
  let best = { distance: Infinity, progress: 0, point: points[0] };
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    const dx = end.lng - start.lng;
    const dy = end.lat - start.lat;
    const lengthSq = dx * dx + dy * dy;
    let t = lengthSq === 0 ? 0 : ((point.lng - start.lng) * dx + (point.lat - start.lat) * dy) / lengthSq;
    t = Math.max(0, Math.min(1, t));
    const projected = { lat: start.lat + dy * t, lng: start.lng + dx * t };
    const distance = haversineKm(point, projected);
    if (distance < best.distance) {
      best = {
        distance,
        progress: total === 0 ? 0 : (start.distance + (end.distance - start.distance) * t) / total,
        point: projected
      };
    }
  }
  return {
    progress: round(Math.max(0, Math.min(1, best.progress)), 4),
    offsetKm: round(best.distance, 3)
  };
}

module.exports = {
  ORIGIN, CITY_COORDS, buildRoute, destinationCity, interpolate, nearestProgress,
  routeWithDistances, haversineKm
};
