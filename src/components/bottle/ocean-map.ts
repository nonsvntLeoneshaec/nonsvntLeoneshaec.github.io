/**
 * The map behind /bottle/, written by hand for this site: coastlines as a 1.5 degree dot grid,
 * the main surface currents as lines, and names for the shores. No outside data. No DOM here.
 */
export const COLS = 240;
export const ROWS = 120;
export const CELL = 1.5; // degrees

/** One bit per cell, west to east from 180°W, north to south. Inland seas are filled in. */
export const LAND =
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/+f///gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////AAAP8AAAAAAAAAAAAAAAAAAAAAAAAAAA/8f/////AAADAAAAAAAAAMAAAAAAAAAAAAAAAAAAAAA////+AAAAAAAADwAAf/gAAAAAAAAAAAAAH/AAAAAD///+AAAAAAAAPAAP//4AAAAAAAAAAAAAP/+AD4AB///8AAAAAAAA+AD////4AAAAAAAAAAAAP/8HP/gA///4AAAAAAAB4H//////3/8AAAAA////gf4H9/4Af//wAAAAf8AAAH/////////+AAwD/////gAP+D+A//8AAAAD//gP///////////////D////////8D/g//gAAAAH//w////////////////H////////wP/gf/AP4AAP7/H///////////////Ag////////AB/AP8ADgAA/n////////////////+AD///////+AMGAPwAAAQB/P////////////////8AD///////8APwABgAAABH/H//////////////h/gAA/gH////8AP8AAAAAAAD/D/////////////ADgAAAPAA/////AP/AAAAAAOAPH////////////8APgAAAwAAf////4P/gAAAAAOBuf////////////wAPAAAAAAAH////+f/4AAAAA2Bw/////////////gAPAAAgAAAL////+f/8AAAAB3j//////////////9AOAAIAAAAD///////8AAAAAHv//////////////9AIACAAAAAA///////7AAAAAA///////////////9AAAAAAAAAAP/////8HgAAAAB///////////////9AAAAAAAAAAf/////+HgAAAAD///////////////4AAAAAAAAAAf//////gAAAAAB///////////////wAAAAAAAAAAf//////AAAAAAB/7/////////////jAAAAAAAAAAf/////gAAAAAA/8c////////////+HgAAAAAAAAAf/////gAAAAAA/wuf///////////wAAAAAAAAAAAf////+AAAAAAA/Inc//////////3gGAAAAAAAAAAP////8AAAABQA/ACM//////////wwOAAAAAAAAAAP////8AAAAAAA+fkAf/////////4wcAAAAAAAAAAH////4AAAAAAAP/gCC/////////ww4AAAAAAAAAAD////wAAAAAAA//wAB/////////wHgAAAAAAAAAAA////gCAAAAAg//+EB/////////4MAAAAAAAAAAAAX///AAAAAAAB////9/////////4AAAAAAAAAAAAAb/4DAAAAAAAJ////9/////////4AAAAAAAAAAAAAL/wBgAAAAAAX//////7///////4IAAAAAAAAAAAAF/gAgAAAAAAH////+/8H//////wQCAAAAAAAAAAAE/gAIAAAAAAP//////+4P/////oAAAAAAAAAAAAAAfgAAAAAAAAf/////f/4H////+IAAAAAAAAYAAAAAfgD4AAAAAAf/////P/8B/+f/4AAAAAAAAACAAAAAPwwcAAAAAAf/////v/4A/4P+AAAAAAAAAAAAAAAAX5xB0AAAAAf/////n/wA/wH+AAAAAAAAAAAAAAAAB/gIAAAAAAf/////3/gAfgH+AIAAAAAAAAAAAAAAAHwAAQAAAI//////z+AAfAB/AIAAAAAAAAAAAAAAAB8AAQAAAA//////54AAfAB/AMAAAAAAAAAAAAAAAAcAAAAAAAf/////8AAAPAAvgAAAgAAAAAAAAAAAAAMD4AAAAAP/////+MAAOAAnAGAAAAAAAAAAAAAAAAGH/wAAAAH//////8AAGABiACAAAAAAAAAAAAAAAAD//4AAAAD//////4AABABgADAAAAAAAAAAAAAAAAAP/8AAAAB//////4AABAAwADBAAEAgAAAAAAAAAAAP//AAAAA8P////wAAAAA4BgAAAAAAAAAAAAAAAAAP//wAAAAAA////gAAgADYHgAAAAAAAAAAAAAAAAAP//wAAAAAA////AAAAABofgAAAAAAAAAAAAAAAAAf//4AAAAAA///+AAAAAAwfoQAAAAAAAAAAAAAABAf//8AAAAAA///+AAAAAAYfICAAAAAAAAAAAAAAAAf///gAAAAAf//8AAAAAAcPcD4AAAAAAAAAAAAAAA////+AAAAAf//4AAAAAAOCcD/AAAAAAAAAAAAAAA/////AAAAAP//4AQAAAAGAAAf2AAAAAAAAAAAAAA/////gAAAAP//4AAAAAABgAAP4QAAAAAAAAAAAAAf////gAIAAH//4AAAAAAAM8AP8AAAAAQAIAAAAAAP////AAAAAH//4AAAAAACAOAAECAAAAAAAAAAAAAP////AAAAAH//4AAAAAAAAAAAAAAAAAAAAAAAAAAH///+AAAAAH//4IAAAACAAAHhAAAABAAAAAAAAAAH///8AAAAAP//4YAAAAAAAAnjgAAAAAAAAAAAAAAB///8AAAIAP//48AAAAAAAB/zgAEAAAAIAAAAAAAA///8AAAAAP//x4AAAAAAAD//wAACAAAAAAAAAAAAf//8AAAAAP//B4AAAAAAAP//wAAAAAAAAAAAAAAAf//4AAAAAH//B4IAAAAAAf//4AAAEAAAAAAAAAAAf//4AAAAAH//BwQAAAAAD///8AMAAAAAAAAAAAAAf//gAAAAAH//BwAAAAAAD///+AAAAAAAAAAAAAAAf//AAAAAAD/+AQAAAAAAD////AAAAAAAAAAAAAAAf/8AAAAAAD/+AAAAAAAAD////AAAAAAAAAABAAAAf/8AAAAAAD/8AAAAAAAAD////AAAAAAAAAAAAAAAf/4AAAAAAB/4AAAAAAAAD////AAAAAAAAAAAAAAA//wAAAAAAB/4AAAAAAAAB////AAAAAAAAAAAAAAA//wAAAAAAA/gAAAAAAAAB/z//AAAAAAAAAAAAAAA//gAAAAAAAfAAAAAAAAAB8B/+AAAAAAAAAAAAAAA/8AAAAAAAAAAAAAAAAAAAAAP+AAAAAAAAAAAAAAB/8AAAAEAAAAAAAAAAAAAAAAH8AAIAAAAAAAAAAAB/4AAAAAAAAAAAAAAAAAAAAABwAAOAAAAAAAAAAAB/AAAAAAAAAAAAAAAAAAAAAAAAAAMAAAAAAAAAAAB+AAAAAAAAAAAAAAAAAAAAAAAYAAQAAAAAAAAAAAD+AAAAAAAAAAAAAAAAAAAAAAAYAAwIAAAAAAAAAAD+AAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAD8AAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAD8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD4AAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAD4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB4MAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHwAAAAAAAAAAAfAAAH/////8AAAAAAAAAAAAAAAAPgAAAAAAAAAAf//8////////8AAAAAAAAAAAAAAAfgAAAAAAAB///////////////8AAAAAAAAAAAAAB/gAAAAD///////////////////4AAAAAAAAAAAAD/gAAAAf///////////////////+AAAAAAf///////gAAAH////////////////////8AAAAAf////////+AAB/////////////////////4AAAH////////////A//////////////////////4A////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////';

/** [speed at the core in m/s, half-width in degrees, lon, lat, lon, lat, …] in the direction of flow. */
export const CURRENTS: readonly (readonly number[])[] = [
  // North Pacific
  [0.25, 5, -110, 13, -150, 14, -180, 14, -210, 14, -230, 14],
  [0.9, 2.5, 125, 13.5, 123, 19, 123, 24, 128, 29, 133, 31.5, 139, 33.5, 143, 36], // Kuroshio
  [0.25, 6, 143, 36, 155, 37, 170, 39, 190, 42, 210, 45, 222, 47],
  [0.2, 5, -130, 46, -127, 40, -123, 33, -117, 25, -112, 18], // California
  [0.3, 3, -138, 48, -135, 54, -143, 58.5, -153, 56.5, -165, 52.5, -180, 50.5], // Alaska
  [0.15, 3, 180, 51, 175, 56, 170, 57],
  [0.3, 3, 170, 57, 163, 55, 158, 50, 150, 44.5, 145, 41], // Oyashio
  [0.3, 2.5, 135, 5.5, 180, 6, 220, 6, 270, 6],
  [0.25, 2, 128, 32, 130, 35, 135, 38, 139, 42, 141, 45], // Tsushima
  // South Pacific
  [0.3, 5, -85, -4, -120, -4, -160, -5, -190, -7, -205, -12],
  [0.5, 2.5, 154, -16, 154.5, -25, 153.5, -32, 155, -37], // East Australian
  [0.12, 6, 155, -35, 170, -36, 190, -38, 240, -42, 275, -43],
  [0.2, 4, -77, -42, -74, -32, -73, -22, -79, -12, -86, -5], // Humboldt
  [0.3, 6, -180, -55, -120, -57, -75, -58, -55, -56, -40, -50, 0, -48, 60, -47, 120, -50, 180, -55], // Circumpolar
  // North Atlantic
  [0.2, 5, -20, 15, -40, 15, -58, 16],
  [0.5, 2, -58, 14, -70, 15, -80, 17.5, -85.8, 21, -86, 24, -83, 23.8, -79.8, 25.2],
  [1.1, 2, -79.6, 25.5, -79.5, 30, -75, 34.5, -68, 38, -55, 41, -45, 44], // Gulf Stream
  [0.25, 5, -45, 44, -30, 49, -15, 54, -6, 60, 3, 64, 12, 69, 25, 72.5],
  [0.2, 4, -15, 45, -13, 37, -17, 28, -19, 20, -25, 15], // Canary
  [0.1, 5, -45, 38, -25, 36, -14, 34],
  [0.25, 3, -10, 75, -20, 70, -33, 65, -42, 59.3, -50, 61], // East Greenland
  [0.3, 3, -58, 64, -60, 58, -52, 51, -49, 45], // Labrador
  [0.15, 1.5, -6, 36, 5, 37.3, 12, 37, 20, 34.5, 30, 32.5, 34, 34, 30, 36], // Mediterranean
  // South Atlantic
  [0.25, 5, 8, -8, -15, -7, -33, -4],
  [0.6, 2.5, -34, -4, -45, 1, -52, 7, -60, 12],
  [0.35, 3, -34, -9, -38, -17, -41, -24, -48, -30, -54, -37], // Brazil
  [0.15, 6, -54, -38, -30, -40, 0, -39, 14, -36],
  [0.2, 4, 15, -34, 12, -26, 9, -16, 5, -9], // Benguela
  [0.25, 2.5, -20, 6, -8, 3.5, 5, 4],
  [0.3, 2.5, -62, -55, -60, -48, -57, -40],
  // Indian Ocean
  [0.3, 5, 110, -13, 85, -14, 60, -15, 50, -13],
  [0.7, 3, 42, -13, 41, -20, 36, -27, 31, -32.5, 24, -36, 19, -37.5], // Agulhas
  [0.4, 2.5, 51, -17, 49.5, -25, 40, -28],
  [0.2, 5, 19, -39, 40, -40, 75, -38, 105, -35, 114, -34],
  [0.1, 4, 111, -34, 109, -25, 108, -16],
  [0.3, 3, 45, 0, 52, 9, 60, 14],
  [0.2, 3, 55, -4, 75, -3, 95, -3],
  [0.3, 2.5, 127, 3, 119, 0, 118, -6, 115, -9, 110, -12],
  [0.1, 4, 112, 8, 113, 16, 118, 20],
];

/** Shores by name: [name, lon, lat]. Towns, capes and islands only, no countries. */
export const SHORES: readonly (readonly [string, number, number])[] = [
  ['Sitka, Alaska', -135.3, 57], ['Kodiak Island', -153.5, 57.4], ['the Aleutian Islands', -176, 52], ['Nome, Alaska', -165.4, 64.5], ['Cordova, Alaska', -145.7, 60.5],
  ['Haida Gwaii', -132, 53.2], ['Vancouver Island', -126, 49.7], ['the Oregon coast', -124, 44.5], ['San Francisco', -122.5, 37.7], ['San Diego', -117.2, 32.7],
  ['Baja California', -114, 27.5], ['Mazatlán', -106.4, 23.2], ['Acapulco', -99.9, 16.8], ['the Nicoya Peninsula', -85.7, 10], ['Panama City', -79.5, 8.9],
  ['Buenaventura', -77.1, 3.9], ['Guayaquil', -80.5, -2.5], ['the Galápagos Islands', -90.5, -0.6], ['Lima', -77.1, -12], ['Arica', -70.3, -18.5],
  ['Antofagasta', -70.4, -23.7], ['Valparaíso', -71.6, -33], ['Chiloé Island', -74, -42.6], ['Punta Arenas', -72, -53], ['Easter Island', -109.3, -27.1],
  ['the island of Hawaiʻi', -155.5, 19.7], ['Oʻahu', -158, 21.5], ['Kauaʻi', -159.5, 22], ['Tahiti', -149.5, -17.6], ['the Marquesas Islands', -140, -9],
  ['the Cook Islands', -160, -9.8], ['Samoa', -172, -13.7], ['Tonga', -175, -21.2], ['Fiji', 178, -17.8], ['Vanuatu', 167, -15.5], ['New Caledonia', 165.5, -21.3],
  ['the Solomon Islands', 160, -9.3], ['Bougainville', 155, -6.2], ['the Marshall Islands', 171, 7.1], ['Pohnpei', 158.2, 6.9], ['Guam', 144.8, 13.5], ['Palau', 134.5, 7.5],
  ['the Ogasawara Islands', 142.2, 27], ['Okinawa', 127.8, 26.4], ['Amami Ōshima', 129.4, 28.3], ['Kagoshima', 130.6, 31.3], ['Kōchi', 133.5, 33.4], ['Shizuoka', 138.4, 34.8],
  ['Chōshi', 140.8, 35.7], ['Sendai', 141, 38.2], ['Kushiro', 144.4, 43], ['Wakkanai', 141.7, 45.4], ['Niigata', 139, 37.9], ['Jeddah', 39.2, 21.5], ['Port Sudan', 37.2, 19.6], ['Puri', 85.8, 19.8], ['Churchill', -94.2, 58.8], ['Inukjuak', -78.1, 58.5], ['Tuktoyaktuk', -133, 69.4], ['Tiksi', 128.9, 71.6], ['Akita', 140, 39.8], ['Aomori', 140.8, 41.2], ['Otaru', 141, 43.3], ['Tottori', 134.2, 35.5], ['Fukuoka', 130.2, 33.7],
  ['Busan', 129, 35.1], ['Jeju', 126.5, 33.8], ['Incheon', 126.6, 37.4], ['Dalian', 121.6, 38.9], ['Qingdao', 120.4, 36], ['Shanghai', 121.8, 31.2], ['Wenzhou', 120.8, 28],
  ['Xiamen', 118.1, 24.4], ['Hualien', 121.6, 24], ['Hong Kong', 114.2, 22.3], ['Hainan', 110, 18.6], ['Da Nang', 108.2, 16], ['Vũng Tàu', 107.1, 10.3],
  ['Pattaya', 100.9, 12.9], ['Kota Bharu', 102.3, 6.2], ['Singapore', 103.8, 1.3], ['Phuket', 98.3, 7.9], ['Aceh', 95.4, 5.5], ['Padang', 100.3, -1], ['Bali', 115.2, -8.7],
  ['Flores', 121, -8.6], ['Sulawesi', 120.5, -2.5], ['Halmahera', 128, 1], ['Borneo', 116.5, 3], ['Kuching', 110.3, 1.7], ['Mindanao', 126.2, 7.5], ['Samar', 125.3, 12], ['Luzon', 121.5, 16.5],
  ['Jayapura', 140.7, -2.5], ['Madang', 145.8, -5.2], ['New Britain', 151, -5], ['Port Moresby', 147.2, -9.5], ['Cairns', 145.8, -16.9], ['Brisbane', 153.2, -27.4], ['Sydney', 151.2, -33.9],
  ['Ninety Mile Beach, Victoria', 147.5, -38.2], ['Tasmania', 147, -42], ['Adelaide', 138.5, -35], ['Esperance', 121.9, -33.9], ['Perth', 115.7, -32], ['Shark Bay', 113.6, -25.8],
  ['Broome', 122.2, -18], ['Darwin', 130.8, -12.4], ['the Gulf of Carpentaria', 139.5, -17], ['Auckland', 174.8, -36.8], ['Wellington', 175, -41.3], ['Dunedin', 170.5, -45.9], ['the Chatham Islands', -176.5, -44],
  ['Kamchatka', 159, 53], ['Magadan', 151, 59.5], ['Sakhalin', 143, 50], ['Vladivostok', 132, 43], ['the coast of Chukotka', 178, 64], ['the Commander Islands', 166, 56],
  ['the Cocos Islands', 96.9, -12.2], ['Christmas Island', 105.6, -10.4], ['Yangon', 95.5, 16.2], ['Chittagong', 91.8, 22.3], ['Chennai', 80.3, 13], ['Sri Lanka', 81, 7], ['Kochi, Kerala', 76.2, 10],
  ['Mumbai', 72.8, 19], ['Karachi', 67, 24.8], ['the Maldives', 73.2, 4], ['Muscat', 58.6, 23.6], ['Salalah', 54, 17], ['Aden', 45, 12.8], ['Socotra', 51, 11.5], ['Mogadishu', 45.4, 2],
  ['Mombasa', 39.7, -4], ['Zanzibar', 39.4, -6.2], ['the Seychelles', 55.5, -4.6], ['Mauritius', 57.6, -20.2], ['Réunion', 55.5, -21], ['Toamasina', 49.4, -18.2], ['Mahajanga', 46, -15.7], ['Toliara', 43.7, -23.4],
  ['Beira', 35, -20], ['Maputo', 32.8, -26], ['Durban', 31, -29.9], ['Cape Town', 18.4, -33.9], ['the Kerguelen Islands', 69.5, -49.3], ['Walvis Bay', 14.5, -22.9], ['Luanda', 13.2, -8.8],
  ['Libreville', 9.4, 0.4], ['Lagos', 3.4, 6.4], ['Accra', -0.2, 5.5], ['Freetown', -13.2, 8.5], ['Dakar', -17.4, 14.7], ['Nouadhibou', -17, 20.9], ['Agadir', -9.7, 30.4], ['Cape Verde', -24, 15.5],
  ['the Canary Islands', -15.5, 28.4], ['Madeira', -17, 32.7], ['the Azores', -27, 38], ['Ascension Island', -14.4, -8], ['Saint Helena', -5.7, -16], ['Tristan da Cunha', -12.3, -37.1],
  ['Tangier', -5.8, 35.8], ['Algiers', 3, 36.8], ['Tunis', 10.6, 37], ['Benghazi', 20, 32], ['Alexandria', 29.9, 31.2], ['Beirut', 35.5, 33.9], ['Cyprus', 33, 35], ['Crete', 24.5, 35.2],
  ['Athens', 23.7, 37.8], ['Sicily', 14, 37.5], ['Sardinia', 9, 40], ['Corsica', 9, 42], ['Genoa', 9, 44.3], ['Dubrovnik', 18, 42.6], ['Marseille', 5.3, 43.2], ['Barcelona', 2.2, 41.4], ['Mallorca', 3, 39.6], ['Málaga', -4.4, 36.7],
  ['Lisbon', -9.2, 38.7], ['Galicia', -9, 43], ['Biarritz', -1.6, 43.6], ['Brittany', -4.5, 48.2], ['Cornwall', -5.5, 50.2], ['the west of Ireland', -10, 53], ['the Outer Hebrides', -7, 57.7], ['Shetland', -1.3, 60.3],
  ['Edinburgh', -2.5, 56], ['Norfolk, England', 1.5, 52.7], ['the Frisian Islands', 6, 53.4], ['Jutland', 8.2, 56.5], ['Stavanger', 5.6, 59], ['the Lofoten Islands', 14, 68], ['the North Cape', 25.8, 71], ['Murmansk', 35, 69], ['Gdańsk', 18.7, 54.5], ['Stockholm', 18.5, 59.4], ['Helsinki', 25, 60], ['Umeå', 20.5, 63.7],
  ['the Faroe Islands', -7, 62], ['Reykjavík', -22, 64.2], ['the north of Iceland', -18, 66], ['Svalbard', 17, 78], ['Novaya Zemlya', 56, 73], ['the east of Greenland', -37, 65.7], ['Nuuk', -51.7, 64.2],
  ['Baffin Island', -66, 66], ['Labrador', -59, 54.5], ['St. John’s, Newfoundland', -53, 47.6], ['Nova Scotia', -63, 45], ['Cape Cod', -70, 41.8], ['the New Jersey shore', -74, 40], ['Cape Hatteras', -75.7, 35.3], ['Savannah', -81, 32], ['Miami', -80.2, 25.8],
  ['Bermuda', -64.8, 32.3], ['the Bahamas', -77.5, 24.5], ['Havana', -82.4, 23.1], ['Jamaica', -77.3, 18], ['Hispaniola', -71, 18.8], ['Puerto Rico', -66.5, 18.2], ['Guadeloupe', -61.5, 16.2], ['Martinique', -61, 14.6], ['Trinidad', -61.3, 10.6], ['the Cayman Islands', -81.4, 19.3],
  ['Tampa', -82.8, 27.8], ['New Orleans', -89.8, 29.4], ['Galveston', -94.8, 29.3], ['Veracruz', -96.1, 19.2], ['Cancún', -86.9, 21], ['Belize', -88.2, 17.3], ['the Mosquito Coast', -83.5, 14], ['Cartagena', -75.5, 10.4], ['Caracas', -67, 10.6],
  ['Georgetown', -58.1, 6.8], ['Cayenne', -52.2, 5], ['Belém', -48, -0.8], ['Fortaleza', -38.5, -3.7], ['Recife', -34.9, -8], ['Salvador', -38.5, -13], ['Rio de Janeiro', -43, -23], ['Florianópolis', -48.5, -27.6], ['Montevideo', -56, -34.9], ['Mar del Plata', -57.5, -38], ['Patagonia', -66, -46], ['the Falkland Islands', -59, -51.7], ['South Georgia', -37, -54.3], ['the Antarctic Peninsula', -61, -65],
];
