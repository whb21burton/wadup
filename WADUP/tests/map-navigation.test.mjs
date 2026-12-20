import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../pages/index.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../styles/globals.css',import.meta.url),'utf8');

test('one map navigation layout across all viewport widths',()=>{
  assert.doesNotMatch(page,/Toggle sidebar|renderDesktopCategoryList|desktop-food-map|isMobileMap/);
  assert.equal(page.match(/aria-label="Map categories"/g)?.length,1);
  assert.match(page,/className="mobile-map-top"[\s\S]*?mobile-wadup-header[\s\S]*?\{renderMobileChips\(\)\}/);
  assert.match(page,/className="mobile-map-bottom"[\s\S]*?mobile-happenings-toggle[\s\S]*?renderDayStrip\('day-strip'\)/);
  assert.doesNotMatch(css,/\.hud\s*\{[^}]*display:\s*none/);
  assert.match(css,/\.mobile-map-top\s*\{\s*top:\s*0/);
  assert.match(css,/\.mobile-map-bottom\s*\{\s*bottom:\s*0/);
  assert.match(css,/\.mobile-map-top \.chips\s*\{[^}]*overflow-x:\s*auto/);
});
test('account retains food raters and community rankings on every map',()=>{
  assert.match(page,/mapMobileMenu=\{\{\s*onFoodRaters:[\s\S]*?onCommunityRanks:[\s\S]*?<FoodLeaderboard/);
});
