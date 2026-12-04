// Sample catalogs from three (fictional) CPSE plants. Each organisation writes the same items differently.
export const CATALOG_A = {
  name: 'CPSE Alpha — Refinery stores',
  prefix: 'ALP',
  items: [
    'SS PIPE 304 2" SCH 40',
    'SS PIPE 2 INCH',
    'CS PIPE A106 4" SCH 80',
    'GATE VALVE CS 2 INCH 150#',
    'FLANGE SS316 WN 3"',
    'BALL BRG 6205 2RS',
    'ELBOW 90 SS304 1 INCH',
    'GASKET SPIRAL WOUND 4 IN SS316',
    'HEX BOLT M16X80 GR 8.8',
    'SS PIPE 316L 1-1/2" SCH 10',
    'GI PIPE 1/2 INCH MEDIUM',
  ],
};

export const CATALOG_B = {
  name: 'CPSE Beta — Power plant stores',
  prefix: 'BET',
  items: [
    'Stainless Pipe 304, 50mm',
    'Stainless Steel Pipe Grade 316 50mm Sch 40',
    'PIPE, CARBON STEEL, A106 GR B, DN 100, SCH 80',
    'VALVE GATE CARBON STEEL DN50 CLASS 300',
    'Weld Neck Flange Stainless 316 80 MM',
    'BEARING BALL 6205-2RS',
    'ELBOW 90DEG STAINLESS 316 25MM',
    'Spiral Wound Gasket, SS316, 100mm',
    'BOLT HEX M16 X 80 CLASS 8.8',
    'PIPE SS 304L DIA 40MM SCH10',
    'PIPE GALVANISED 15 MM',
  ],
};

export const CATALOG_C = {
  name: 'CPSE Gamma — Steel works stores',
  prefix: 'GAM',
  items: [
    'PIPE, SS304, DIA 50 MM',
    'STAINLES STEAL PIPE 316 2"',
    'CS PIPE 4 INCH SCH 40 A106',
    'BALL VALVE CS DN50 CLASS 150',
    'FLG WN SS 316 DN80',
    'BRG BALL 6205 ZZ',
    'ELB SS304 90DEG DN25',
    'GSKT SPIRAL SS316 DN100',
    'BOLT HEX M16X80 10.9',
    'MS PIPE 2 INCH SCH 40',
    'GI PIPE 15 NB',
  ],
};

export const ALL_CATALOGS = [CATALOG_A, CATALOG_B, CATALOG_C];

export const PLAYGROUND_PRESETS = [
  { name: 'Same item, 3 styles', a: 'SS PIPE 304 2 INCH', b: 'PIPE, SS304, DIA 50 MM' },
  { name: 'Grade upgrade', a: 'Stainless Steel Pipe, Grade 304, 50mm', b: 'STAINLES STEAL PIPE 316 2"' },
  { name: 'Grade downgrade', a: 'SS PIPE 316L 1-1/2" SCH 10', b: 'PIPE SS 304L DIA 40MM SCH10' },
  { name: 'Pressure class', a: 'GATE VALVE CS 2 INCH 150#', b: 'VALVE GATE CARBON STEEL DN50 CLASS 300' },
  { name: 'Bearing seal type', a: 'BALL BRG 6205 2RS', b: 'BRG BALL 6205 ZZ' },
  { name: 'Mixed trade-off', a: 'CS PIPE A106 4" SCH 80', b: 'PIPE, CARBON STEEL, A53, DN 100, SCH 160' },
  { name: 'Missing data', a: 'SS PIPE 2 INCH', b: 'Stainless Pipe 304, 50mm' },
];

export const HARMONIZER_SAMPLE = [
  ...CATALOG_A.items, ...CATALOG_B.items, ...CATALOG_C.items,
].join('\n');
