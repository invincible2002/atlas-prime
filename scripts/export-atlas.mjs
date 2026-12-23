import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { feature } from "topojson-client";

mkdirSync("public/data", { recursive: true });
mkdirSync("public/textures", { recursive: true });

const topo110 = JSON.parse(readFileSync("node_modules/world-atlas/countries-110m.json", "utf8"));
const geo110 = feature(topo110, topo110.objects.countries);
writeFileSync("public/data/world-110m.json", JSON.stringify(geo110));

const topo50 = JSON.parse(readFileSync("node_modules/world-atlas/countries-50m.json", "utf8"));
const geo50 = feature(topo50, topo50.objects.countries);
writeFileSync("/tmp/atlas_countries_50m.json", JSON.stringify(geo50));

console.log("Exported world-110m.json:", geo110.features.length, "features");
console.log("Exported /tmp/atlas_countries_50m.json:", geo50.features.length, "features");
