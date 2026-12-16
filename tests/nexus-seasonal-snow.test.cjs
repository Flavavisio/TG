const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const js = fs.readFileSync('tg-nexus.js', 'utf8');
const css = fs.readFileSync('tg-nexus.css', 'utf8');
const start = js.indexOf('    const snowCalendar');
const end = js.indexOf('    function refresh()', start);
assert.ok(start > 0 && end > start);
class Element {
    constructor() { this.children = []; this.attributes = {}; this.style = {setProperty(){}}; }
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); this.parentNode = null; }
    setAttribute(k,v) { this.attributes[k] = v; }
}
const home = new Element();
const context = vm.createContext({Intl, home, allowed:true, now:'2026-11-30T23:59:59Z', document:{createElement:()=>new Element()},
    $:id=>id==='tgHome'?home:home.children.find(e=>e.id===id), active:()=>context.allowed});
vm.runInContext('const RealDate = Date; Date = class extends RealDate { constructor(){super(now)} };\n'+js.slice(start,end),context);
function check(now, count) {
    context.now=now;
    vm.runInContext('syncSeasonalSnow()',context);
    assert.equal(home.children.length,count,now);
    if(count) {
        assert.equal(home.children[0].children.length,20);
        assert.equal(home.children[0].attributes['aria-hidden'],'true');
    }
}
check('2026-11-30T23:59:59Z',0);
check('2026-12-01T00:00:00Z',1);
const layer=home.children[0];
check('2026-12-31T23:59:59Z',1);
assert.equal(home.children[0],layer);
check('2027-01-01T00:00:00Z',1);
check('2027-01-01T23:59:59Z',1);
check('2027-01-02T00:00:00Z',0);
check('2027-12-01T00:00:00Z',1);
context.allowed=false;check('2027-12-01T00:00:00Z',0);
context.allowed=true;check('2027-12-01T00:00:00Z',1);
assert.match(js,/function refresh\(\) \{\s*syncSeasonalSnow\(\)/);
assert.match(js,/window\.setInterval\(syncSeasonalSnow, 30000\)/);
assert.match(css,/#tgHome>#nxSeasonalSnow\{[^}]*pointer-events:none/);
assert.match(css,/@media\(prefers-reduced-motion:reduce\),print\{[^}]*display:none!important/);
for (const file of ['index.html','login.html','sw.js']) {
    const source=fs.readFileSync(file,'utf8');
    assert.ok(source.includes('tg-nexus.js?v=1.1.4-neve-natal'));
    assert.ok(source.includes('tg-nexus.css?v=1.2.1-neve-natal'));
}
console.log('PASS snow season: calendar boundaries, recurrence, session cleanup, idempotency, interaction/accessibility rules and cache references.');
