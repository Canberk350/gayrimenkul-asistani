import { expect, it } from "vitest";
import { lowerTag, lowerTagsIn, tagLine } from "../src/lib/tags";

const office = { always: ["#remaxflex", "#remaxflextürkiye"], mention: "" };

it("writes hashtags in small letters, the Turkish way", () => {
  expect(["#Bornova", "#SatılıkDaire", "#İzmirEmlak", "#IsıtmaVar", "#Instagram", "#Investment", "#SATILIK"].map(lowerTag))
    .toEqual(["#bornova", "#satılıkdaire", "#izmiremlak", "#ısıtmavar", "#instagram", "#investment", "#satılık"]);
  expect(lowerTagsIn("Urla'da ev #TaşEv\nhttps://a.com/Ilan#Foto #Urla")).toBe("Urla'da ev #taşev\nhttps://a.com/Ilan#Foto #urla");
});

it("always adds the office, drops doubles and keeps to the site's limit", () => {
  expect(tagLine("#Urla #urla #RemaxFlex", office)).toBe("#urla #remaxflex #remaxflextürkiye");
  expect(tagLine("Bornova, Satılık Daire", office)).toBe("#bornova #satılıkdaire #remaxflex #remaxflextürkiye");
  expect(tagLine("#a #b #c #d #e", office, 5)).toBe("#a #b #c #remaxflex #remaxflextürkiye");
  expect(tagLine("", { ...office, mention: "@ofis" })).toBe("#remaxflex #remaxflextürkiye @ofis");
});
