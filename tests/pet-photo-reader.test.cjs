const test = require('node:test');
const assert = require('node:assert/strict');
const reader = require('../js/pet-photo-reader.js');

test('HP uses the maximum, not the remaining HP', () => {
    assert.equal(reader.parseNumber(' 950 / 1410\n', true), 1410);
    for (const text of ['1500/1410', '0/0', '10/100/1000', '12.34', '-20']) assert.equal(reader.parseNumber(text, true), null);
    assert.equal(reader.parseNumber('.205.'), 205);
});
test('a repeated current-stat table must never replace Lv.1 initials', () => {
    const current = { hp: 1380, atk: 282, def: 163, agi: 212 };
    assert.equal(reader.classifyTable(current, { ...current }), 'current');
    assert.equal(reader.classifyTable(current, { hp: 57, atk: 10, def: 6, agi: 8 }), 'initial');
    assert.equal(reader.classifyTable(current, { hp: 57, atk: 282, def: 163, agi: 212 }), 'unknown');
    assert.equal(reader.classifyTable(current, { hp: null, atk: 10, def: 6, agi: 8 }), 'unknown');
});
test('renamed, unknown or ambiguous pets leave the name blank, without guessing variants', () => {
    const pets = [{name:'모가로스'},{name:'모가로스(환)'},{name:'백호(각)'},{name:'(신)백호'},{name:'(신)백호'}];
    assert.equal(reader.matchName('모가로스',pets),'모가로스');
    assert.equal(reader.matchName('백호（각）',pets),'백호(각)');
    for (const text of ['우리 귀요미','모가로','백호','신백호','']) assert.equal(reader.matchName(text,pets),null);
});
function table(dx = 0, dy = 0, scale = 1) {
    const cell = (x,y,w,h) => ({x:dx+x*scale,y:dy+y*scale,w:w*scale,h:h*scale});
    return [
        ...Array.from({length:7}, (_,i)=>cell(66,74+i*25,i<3?112:97,18)),
        ...[282,308,336].flatMap(y=>Array.from({length:5},(_,i)=>cell(70+i*77,y,61,18)))
    ];
}
test('the layout follows the table when translated or resized', () => {
    for (const [x,y,scale] of [[0,0,1],[160,800,1],[40,200,2]]) {
        const result = reader.findLayout(table(x,y,scale));
        assert(result);
        assert.equal(result.cells[0].y, y+282*scale);
        assert.equal(result.column.length,7);
    }
});
test('an incomplete or multi-pet screenshot asks for a crop instead of guessing', () => {
    assert.equal(reader.findLayout(table().slice(1)),null);
    assert.equal(reader.findLayout([...table(),...table(1000,0)]),null);
});
