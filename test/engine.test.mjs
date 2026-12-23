import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {compileCatalog,quote} from '../src/engine.mjs';
const load=()=>JSON.parse(readFileSync(new URL('../examples/catalog.json',import.meta.url),'utf8'));
const setup=()=>compileCatalog(load());
test('demo totals and tier evidence',()=>{
 const r=quote(setup(),{quantity:5,options:{housing:1,mount:2,sensor:1}});
 assert.equal(r.ok,true);assert.equal(r.totalMinor,92500);
 assert.deepEqual(r.lines.map(l=>[l.id,l.quantity,l.unitMinor,l.tierMinQty]),[['base',5,10500,5],['housing',5,2300,1],['mount',10,1250,10],['sensor',5,3200,1]]);
});
test('missing dependency returns no quote',()=>{const r=quote(setup(),{quantity:1,options:{housing:1}});assert.equal(r.ok,false);assert.equal(r.errors[0].required,'sensor');assert.equal('totalMinor' in r,false)});
test('one-sided incompatibility prevents quote',()=>{const r=quote(setup(),{quantity:1,options:{blank:1,sensor:1,mount:1}});assert.deepEqual(r.errors,[{code:'INCOMPATIBLE_OPTIONS',options:['blank','sensor'] }])});
test('quantity limits and invalid values',()=>{for(const value of [0,-1,1.5,3,'1',null])assert.equal(quote(setup(),{quantity:1,options:{mount:value}}).ok,false); for(const qty of [0,-1,1.1,Infinity])assert.equal(quote(setup(),{quantity:qty}).ok,false)});
test('unsafe and unknown option keys',()=>{for(const id of ['constructor','__proto__','unknown']) assert.equal(quote(setup(),{quantity:1,options:JSON.parse('{"'+id+'":1}')}).errors[0].code,'UNKNOWN_OPTION')});
test('dependence cycle rejected',()=>{const c=load();c.options.mount.requires=['housing'];assert.throws(()=>compileCatalog(c),/Dependency cycle/)});
test('unknown references rejected',()=>{const c=load();c.options.mount.requires=['absent'];assert.throws(()=>compileCatalog(c),/unknown option/)});
test('impossible required closure rejected',()=>{const c=load();c.options.housing.requires=['sensor','blank'];assert.throws(()=>compileCatalog(c),/incompatible/)});
test('invalid tier ordering and money rejected',()=>{const c=load();c.base.tiers.push({minQty:3,unitMinor:20});assert.throws(()=>compileCatalog(c),/tiers/); c.base.unitMinor=1.23; assert.throws(()=>compileCatalog(c),/unitMinor/)});
test('overflow is reported not rounded',()=>{assert.equal(quote(setup(),{quantity:Number.MAX_SAFE_INTEGER}).errors[0].code,'ARITHMETIC_OVERFLOW')});
test('total overflow independent of line overflow',()=>{const c=load();c.base.unitMinor=Number.MAX_SAFE_INTEGER-1; assert.equal(quote(compileCatalog(c),{quantity:1,options:{blank:1}}).errors[0].code,'ARITHMETIC_OVERFLOW')});
test('deterministic order and frozen catalog',()=>{const c=setup();assert.deepEqual(quote(c,{quantity:1,options:{mount:1,sensor:1}}),quote(c,{quantity:1,options:{sensor:1,mount:1}}));assert.throws(()=>c.options.mount.unitMinor=0)});
test('tiers apply exact threshold',()=>{assert.equal(quote(setup(),{quantity:4}).lines[0].unitMinor,12000);assert.equal(quote(setup(),{quantity:5}).lines[0].unitMinor,10500)});
test('CLI execution produces identical quote',()=>{const result=JSON.parse(execFileSync(process.execPath,['cli.mjs','examples/catalog.json','examples/request.json'],{encoding:'utf8'})); assert.equal(result.totalMinor,92500);const invalid=spawnSync(process.execPath,['cli.mjs']);assert.equal(invalid.status,2)});

test('base is reserved for the base line',()=>{const c=load();c.options.base={unitMinor:1};assert.throws(()=>compileCatalog(c),/reserved option/)});
