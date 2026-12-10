/** Real Gujarat localities with their PIN codes, used by the demo listings. */
export const DEMO_LOCALITIES = {
  // Ahmedabad
  prahladNagar: { city: 'Ahmedabad', locality: 'Prahlad Nagar', pinCode: '380015' },
  satellite: { city: 'Ahmedabad', locality: 'Satellite', pinCode: '380015' },
  vastrapur: { city: 'Ahmedabad', locality: 'Vastrapur', pinCode: '380015' },
  bodakdev: { city: 'Ahmedabad', locality: 'Bodakdev', pinCode: '380054' },
  thaltej: { city: 'Ahmedabad', locality: 'Thaltej', pinCode: '380059' },
  scienceCity: { city: 'Ahmedabad', locality: 'Science City', pinCode: '380060' },
  bopal: { city: 'Ahmedabad', locality: 'Bopal', pinCode: '380058' },
  shela: { city: 'Ahmedabad', locality: 'Shela', pinCode: '380058' },
  gota: { city: 'Ahmedabad', locality: 'Gota', pinCode: '382481' },
  chandkheda: { city: 'Ahmedabad', locality: 'Chandkheda', pinCode: '382424' },
  naranpura: { city: 'Ahmedabad', locality: 'Naranpura', pinCode: '380013' },
  navrangpura: { city: 'Ahmedabad', locality: 'Navrangpura', pinCode: '380009' },
  paldi: { city: 'Ahmedabad', locality: 'Paldi', pinCode: '380007' },
  maninagar: { city: 'Ahmedabad', locality: 'Maninagar', pinCode: '380008' },
  sanand: { city: 'Ahmedabad', locality: 'Sanand', pinCode: '382110' },
  changodar: { city: 'Ahmedabad', locality: 'Changodar', pinCode: '382213' },
  aslali: { city: 'Ahmedabad', locality: 'Aslali', pinCode: '382427' },
  dholera: { city: 'Ahmedabad', locality: 'Dholera', pinCode: '382455' },
  // Gandhinagar
  kudasan: { city: 'Gandhinagar', locality: 'Kudasan', pinCode: '382421' },
  sargasan: { city: 'Gandhinagar', locality: 'Sargasan', pinCode: '382421' },
  raysan: { city: 'Gandhinagar', locality: 'Raysan', pinCode: '382007' },
  infocity: { city: 'Gandhinagar', locality: 'Infocity', pinCode: '382009' },
  giftCity: { city: 'Gandhinagar', locality: 'GIFT City', pinCode: '382355' },
  // Surat
  vesu: { city: 'Surat', locality: 'Vesu', pinCode: '395007' },
  piplod: { city: 'Surat', locality: 'Piplod', pinCode: '395007' },
  adajan: { city: 'Surat', locality: 'Adajan', pinCode: '395009' },
  pal: { city: 'Surat', locality: 'Pal', pinCode: '395009' },
  althan: { city: 'Surat', locality: 'Althan', pinCode: '395017' },
  ringRoadSurat: { city: 'Surat', locality: 'Ring Road', pinCode: '395002' },
  sachinGidc: { city: 'Surat', locality: 'Sachin GIDC', pinCode: '394230' },
  // Vadodara
  alkapuri: { city: 'Vadodara', locality: 'Alkapuri', pinCode: '390007' },
  gotri: { city: 'Vadodara', locality: 'Gotri', pinCode: '390021' },
  akota: { city: 'Vadodara', locality: 'Akota', pinCode: '390020' },
  manjalpur: { city: 'Vadodara', locality: 'Manjalpur', pinCode: '390011' },
  vasnaBhayli: { city: 'Vadodara', locality: 'Vasna-Bhayli', pinCode: '391410' },
  porGidc: { city: 'Vadodara', locality: 'Por GIDC', pinCode: '391243' },
  // Rajkot
  kalawadRoad: { city: 'Rajkot', locality: 'Kalawad Road', pinCode: '360005' },
  universityRoad: { city: 'Rajkot', locality: 'University Road', pinCode: '360005' },
  ringRoad150: { city: 'Rajkot', locality: '150 Feet Ring Road', pinCode: '360005' },
  raiyaRoad: { city: 'Rajkot', locality: 'Raiya Road', pinCode: '360007' },
  mavdi: { city: 'Rajkot', locality: 'Mavdi', pinCode: '360004' },
  shapar: { city: 'Rajkot', locality: 'Shapar', pinCode: '360024' },
} as const;

export type DemoLocalityKey = keyof typeof DEMO_LOCALITIES;
