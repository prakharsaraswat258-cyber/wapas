// Makes tests/fixtures/gps-tagged.jpg: a sample photo with an EXIF block that
// holds a camera make and a GPS position (campus, roughly). The phase 04 test
// posts it through the real pipeline and checks the stored copy has no EXIF.
// Run once with: npx tsx scripts/make-gps-fixture.ts
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = "tests/fixtures/sample-water-bottle.jpg";
const OUT = "tests/fixtures/gps-tagged.jpg";

// Little-endian TIFF, offsets relative to the TIFF header.
const tiff = Buffer.alloc(166);
let p = 0;
const u16 = (v: number) => {
  tiff.writeUInt16LE(v, p);
  p += 2;
};
const u32 = (v: number) => {
  tiff.writeUInt32LE(v, p);
  p += 4;
};
const entry = (tag: number, type: number, count: number, value: number | number[]) => {
  u16(tag);
  u16(type);
  u32(count);
  if (Array.isArray(value)) {
    // Up to 4 bytes inline, left-justified.
    for (let i = 0; i < 4; i++) tiff.writeUInt8(value[i] ?? 0, p + i);
    p += 4;
  } else {
    u32(value);
  }
};

const BYTE = 1;
const ASCII = 2;
const LONG = 4;
const RATIONAL = 5;
const make = "WapasTestCam\0"; // 13 bytes

// Header
tiff.write("II", 0, "ascii");
p = 2;
u16(42);
u32(8);
// IFD0 at 8: Make, GPS IFD pointer
u16(2);
entry(0x010f, ASCII, make.length, 38);
entry(0x8825, LONG, 1, 52);
u32(0);
// Make string at 38
tiff.write(make, 38, "ascii");
// GPS IFD at 52
p = 52;
u16(5);
entry(0x0000, BYTE, 4, [2, 3, 0, 0]);
entry(0x0001, ASCII, 2, [0x4e, 0]); // "N"
entry(0x0002, RATIONAL, 3, 118);
entry(0x0003, ASCII, 2, [0x45, 0]); // "E"
entry(0x0004, RATIONAL, 3, 142);
u32(0);
// 31° 15' 12.96" N, 75° 42' 13.32" E
const rationals = (values: [number, number][]) => {
  for (const [n, d] of values) {
    u32(n);
    u32(d);
  }
};
p = 118;
rationals([[31, 1], [15, 1], [1296, 100]]);
rationals([[75, 1], [42, 1], [1332, 100]]);

const exifHeader = Buffer.from("Exif\0\0", "ascii");
const payload = Buffer.concat([exifHeader, tiff]);
const app1 = Buffer.alloc(4);
app1.writeUInt16BE(0xffe1, 0);
app1.writeUInt16BE(payload.length + 2, 2);

const jpeg = readFileSync(SOURCE);
if (jpeg.readUInt16BE(0) !== 0xffd8) throw new Error(`${SOURCE} is not a JPEG`);
writeFileSync(OUT, Buffer.concat([jpeg.subarray(0, 2), app1, payload, jpeg.subarray(2)]));
console.log(`Wrote ${OUT}`);
