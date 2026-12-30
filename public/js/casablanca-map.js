/**
 * Casablanca Real GPS Data & Coordinate System
 * Origin (0, 0) = Twin Center / المعاريف (33.5868° N, -7.6319° W)
 * North = -Z, South = +Z, West (Atlantic/Aïn Diab) = -X, East (Hay Mohammadi) = +X
 */

export const CASA_ORIGIN = {
  lat: 33.5868,
  lon: -7.6319,
  // Scaled so players can cruise across all iconic Casablanca districts smoothly
  // ~1° lat -> ~24000m in game, ~1° lon -> ~20000m in game
  scaleLat: 24000,
  scaleLon: 20000
};

export const WORLD_BOUNDS = {
  minX: -980,
  maxX: 1080,
  minZ: -640,
  maxZ: 680
};

export function latLonToWorld(lat, lon) {
  const x = (lon - CASA_ORIGIN.lon) * CASA_ORIGIN.scaleLon;
  const z = -(lat - CASA_ORIGIN.lat) * CASA_ORIGIN.scaleLat;
  return { x, z };
}

export function worldToLatLon(x, z) {
  const lon = CASA_ORIGIN.lon + x / CASA_ORIGIN.scaleLon;
  const lat = CASA_ORIGIN.lat - z / CASA_ORIGIN.scaleLat;
  return { lat, lon };
}

// Major real Casablanca districts with real WGS84 coordinates
export const DISTRICTS = [
  {
    id: 'maarif',
    nameAr: 'المعاريف',
    nameFr: 'Maarif',
    subtitleAr: 'التوين سنتر · شارع المسيرة الخضراء',
    lat: 33.5868,
    lon: -7.6319,
    radius: 175,
    color: '#c8372d',
    arrivalVoice: 'مرحبا بك في المعاريف، حدا التوين سنتر!',
    spawnYaw: 0
  },
  {
    id: 'anfa',
    nameAr: 'أنفا وراسين',
    nameFr: 'Anfa / Racine',
    subtitleAr: 'شارع أنفا · مثلث الذهب',
    lat: 33.5898,
    lon: -7.6462,
    radius: 155,
    color: '#0e7490',
    arrivalVoice: 'وصلتي لأنفا وراسين، أجواء هادئة وزوينة!',
    spawnYaw: Math.PI / 2
  },
  {
    id: 'bourgogne',
    nameAr: 'بورغون',
    nameFr: 'Bourgogne',
    subtitleAr: 'شارع بورغون · قرب الساحل',
    lat: 33.5975,
    lon: -7.6415,
    radius: 145,
    color: '#047857',
    arrivalVoice: 'أنت الآن في حي بورغون، قريب من البحر!',
    spawnYaw: 0
  },
  {
    id: 'hassan2',
    nameAr: 'مسجد الحسن الثاني',
    nameFr: 'Mosquée Hassan II',
    subtitleAr: 'الكورنيش · الصومعة على المحيط',
    lat: 33.6075,
    lon: -7.6327,
    radius: 185,
    color: '#059669',
    arrivalVoice: 'تبارك الله، وصلتي لمسجد الحسن الثاني على شاطئ المحيط!',
    spawnYaw: -Math.PI / 2
  },
  {
    id: 'corniche',
    nameAr: 'عين الذئاب والكورنيش',
    nameFr: 'Aïn Diab / Corniche',
    subtitleAr: 'شارع الكورنيش · المحيط الأطلسي',
    lat: 33.5968,
    lon: -7.6695,
    radius: 210,
    color: '#0284c7',
    arrivalVoice: 'راك في عين الذئاب، استمتع بهواء البحر والكورنيش!',
    spawnYaw: Math.PI / 2
  },
  {
    id: 'cfc',
    nameAr: 'القطب المالي',
    nameFr: 'Casa Finance City',
    subtitleAr: 'حي أنفا الجديد · برج القطب المالي',
    lat: 33.5680,
    lon: -7.6565,
    radius: 175,
    color: '#334155',
    arrivalVoice: 'وصلتي للقطب المالي لكازا، المدينة العصرية!',
    spawnYaw: 0
  },
  {
    id: 'parc',
    nameAr: 'حديقة الجامعة العربية',
    nameFr: 'Parc Ligue Arabe',
    subtitleAr: 'شارع مولاي يوسف · قلب كازا',
    lat: 33.5880,
    lon: -7.6215,
    radius: 140,
    color: '#15803d',
    arrivalVoice: 'أنت حدا حديقة الجامعة العربية، النخيل والخضرة!',
    spawnYaw: 0
  },
  {
    id: 'nations_unies',
    nameAr: 'ساحة الأمم المتحدة',
    nameFr: 'Place Nations Unies',
    subtitleAr: 'وسط المدينة · خط الطرامواي T1',
    lat: 33.5952,
    lon: -7.6186,
    radius: 155,
    color: '#b45309',
    arrivalVoice: 'وصلتي لساحة الأمم المتحدة، رد البال من الطرامواي!',
    spawnYaw: -Math.PI / 2
  },
  {
    id: 'medina',
    nameAr: 'المدينة القديمة',
    nameFr: 'Ancienne Médina',
    subtitleAr: 'سور المدينة · باب مراكش',
    lat: 33.6025,
    lon: -7.6218,
    radius: 135,
    color: '#9a3412',
    arrivalVoice: 'أنت في المدينة القديمة لكازا، تاريخ وأصالة!',
    spawnYaw: Math.PI
  },
  {
    id: 'mohammed5',
    nameAr: 'شارع محمد الخامس',
    nameFr: 'Bd Mohammed V',
    subtitleAr: 'العمارة البيضاء · وسط المدينة',
    lat: 33.5918,
    lon: -7.6095,
    radius: 165,
    color: '#b91c1c',
    arrivalVoice: 'أنت الآن في شارع محمد الخامس، قلب الدار البيضاء!',
    spawnYaw: Math.PI / 2
  },
  {
    id: 'derb_sultan',
    nameAr: 'درب السلطان',
    nameFr: 'Derb Sultan',
    subtitleAr: 'شارع الفداء · ساحة السراغنة',
    lat: 33.5735,
    lon: -7.6078,
    radius: 185,
    color: '#c2410c',
    arrivalVoice: 'مرحبا بك في درب السلطان، الحي العريق والشعبي!',
    spawnYaw: 0
  },
  {
    id: 'casa_voyageurs',
    nameAr: 'محطة كازا فواياجور',
    nameFr: 'Casa Voyageurs',
    subtitleAr: 'ساحة القطار · شارع باحماد',
    lat: 33.5900,
    lon: -7.5905,
    radius: 160,
    color: '#0369a1',
    arrivalVoice: 'وصلتي لمحطة كازا فواياجور، محطة البراق والقطارات!',
    spawnYaw: -Math.PI / 2
  },
  {
    id: 'hay_mohammadi',
    nameAr: 'الحي المحمدي',
    nameFr: 'Hay Mohammadi',
    subtitleAr: 'شارع ابن تاشفين · شرق كازا',
    lat: 33.5930,
    lon: -7.5810,
    radius: 190,
    color: '#7c2d12',
    arrivalVoice: 'وصلتي للحي المحمدي، تحية لكل ولاد الدرب!',
    spawnYaw: Math.PI
  }
].map((d) => {
  const pos = latLonToWorld(d.lat, d.lon);
  return { ...d, x: Math.round(pos.x), z: Math.round(pos.z) };
});

// Real Casablanca Boulevard network (axis-aligned grid aligned near actual landmarks for clean driving)
export const EAST_WEST_ROADS = [
  { z: -500, width: 22, nameAr: 'شارع سيدي محمد بن عبد الله (الكورنيش)', nameFr: 'Bd de la Corniche', hasOceanNorth: true },
  { z: -260, width: 20, nameAr: 'شارع بورغون / المسجد', nameFr: 'Bd de Bourgogne' },
  { z: -120, width: 22, nameAr: 'شارع محمد الخامس', nameFr: 'Bd Mohammed V', tram: true },
  { z: 0, width: 26, nameAr: 'شارع المسيرة الخضراء / الزرقطوني', nameFr: 'Bd Al Massira / Zerktouni' },
  { z: 160, width: 20, nameAr: 'شارع عبد المومن / بئر أنزران', nameFr: 'Bd Bir Anzarane / Abdelmoumen' },
  { z: 320, width: 22, nameAr: 'شارع الفداء / أنوال', nameFr: 'Bd El Fida / Anoual' },
  { z: 450, width: 22, nameAr: 'شارع مولاي إسماعيل / القطب المالي', nameFr: 'Av. Main CFC' }
];

export const NORTH_SOUTH_ROADS = [
  { x: -750, width: 22, nameAr: 'كورنيش عين الذئاب', nameFr: 'Corniche Aïn Diab' },
  { x: -500, width: 22, nameAr: 'شارع أنفا / القطب المالي', nameFr: 'Bd d\'Anfa / CFC' },
  { x: -290, width: 20, nameAr: 'شارع فرانكلين روزفلت', nameFr: 'Bd Franklin Roosevelt' },
  { x: 0, width: 26, nameAr: 'شارع جان جوريس / التوين سنتر', nameFr: 'Rue Jean Jaurès / Twin Center' },
  { x: 210, width: 22, nameAr: 'شارع مولاي يوسف / الحسن الثاني', nameFr: 'Bd Moulay Youssef' },
  { x: 460, width: 22, nameAr: 'شارع لالة الياقوت / درب السلطان', nameFr: 'Bd Lalla Yacout / Derb Sultan' },
  { x: 830, width: 24, nameAr: 'شارع ابن تاشفين / كازا فواياجور', nameFr: 'Bd Ibn Tachfine' }
];

// Casa Tramway Line T1 path running along Boulevard Mohammed V (z = -120)
export const TRAM_ROUTE = {
  z: -120,
  minX: -280,
  maxX: 980,
  trackOffset: 0
};

// Ocean shoreline (North-West Atlantic Coast sweeping around Hassan II Mosque & Aïn Diab)
export function isOcean(x, z) {
  // North Atlantic coast above z = -540
  if (z < -545) return true;
  // West coast curving out at Aïn Diab
  if (x < -815) return true;
  // Diagonal coastal curve between Aïn Diab (-815, -260) and Hassan II (-50, -545)
  if (x < -300 && z < -490 + ((x + 815) * -0.10)) return true;
  return false;
}

export function distanceToOcean(x, z) {
  const northDist = Math.max(0, z - (-545));
  const westDist = Math.max(0, x - (-815));
  return Math.min(northDist, westDist);
}

export function getDistrictById(id) {
  return DISTRICTS.find((d) => d.id === id) || DISTRICTS[0];
}

export function getCurrentLocation(x, z) {
  let nearestDistrict = DISTRICTS[0];
  let bestDist = Infinity;
  for (const d of DISTRICTS) {
    const dx = x - d.x;
    const dz = z - d.z;
    const dist = Math.hypot(dx, dz);
    if (dist < bestDist) {
      bestDist = dist;
      nearestDistrict = d;
    }
  }

  let streetName = nearestDistrict.subtitleAr.split('·')[0].trim();
  let streetFr = nearestDistrict.nameFr;
  let bestRoadDist = Infinity;

  for (const r of EAST_WEST_ROADS) {
    const d = Math.abs(z - r.z);
    if (d < r.width * 0.9 && d < bestRoadDist) {
      bestRoadDist = d;
      streetName = r.nameAr;
      streetFr = r.nameFr;
    }
  }
  for (const r of NORTH_SOUTH_ROADS) {
    const d = Math.abs(x - r.x);
    if (d < r.width * 0.9 && d < bestRoadDist) {
      bestRoadDist = d;
      streetName = r.nameAr;
      streetFr = r.nameFr;
    }
  }

  const latLon = worldToLatLon(x, z);
  return {
    district: nearestDistrict,
    streetAr: streetName,
    streetFr,
    lat: latLon.lat,
    lon: latLon.lon
  };
}

// Road signage along iconic intersections
export const ROAD_SIGNS = [
  { x: -16, z: -18, labelAr: 'المعاريف · التوين سنتر', labelFr: 'MAARIF · TWIN CENTER', yaw: 0 },
  { x: 18, z: -136, labelAr: 'ساحة الأمم المتحدة', labelFr: 'PL. NATIONS UNIES', yaw: Math.PI },
  { x: -274, z: -16, labelAr: 'أنفا · عين الذئاب ⟶', labelFr: 'ANFA · AIN DIAB', yaw: Math.PI / 2 },
  { x: -16, z: -482, labelAr: 'مسجد الحسن الثاني', labelFr: 'MOSQUÉE HASSAN II', yaw: 0 },
  { x: -730, z: -260, labelAr: 'الكورنيش · عين الذئاب', labelFr: 'LA CORNICHE', yaw: Math.PI / 2 },
  { x: -480, z: 432, labelAr: 'القطب المالي CFC', labelFr: 'CASA FINANCE CITY', yaw: 0 },
  { x: 478, z: 302, labelAr: 'درب السلطان', labelFr: 'DERB SULTAN', yaw: Math.PI },
  { x: 810, z: -102, labelAr: 'كازا فواياجور · الحي المحمدي', labelFr: 'CASA VOYAGEURS', yaw: -Math.PI / 2 }
];
