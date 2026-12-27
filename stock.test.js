const assert = require("node:assert/strict");
const { calculate, transaction } = require("./stock");
const items = [
  { id:"a", name:"吊飾", initial:3, cost:60, price:150 },
  { id:"b", name:"徽章", initial:5, cost:30, price:80 }
];
const kit = { id:"k", name:"套組", price:300, parts:[{id:"a",qty:1},{id:"b",qty:2}] };
const data = { version:1, fee:100, items, bundles:[kit], log:[] };
const initial = calculate(data);
assert.equal(initial.target,430);
assert.equal(initial.stock.get("k").left,2);
data.log.push(transaction(kit,true,initial.stock));
const gifted = calculate(data);
assert.equal(gifted.stock.get("a").left,2);
assert.equal(gifted.stock.get("b").left,3);
assert.equal(gifted.revenue,0);
assert.equal(gifted.giftCost,120);
assert.equal(gifted.net,-220);
data.log.pop();
assert.deepEqual(calculate(data),initial);
data.log.push(transaction(kit,false,initial.stock));
items[0].cost = 70;
kit.parts = [{id:"a",qty:1}];
const sale = calculate(JSON.parse(JSON.stringify(data)));
assert.equal(sale.revenue,300);
assert.equal(sale.net,80);
assert.equal(sale.stock.get("b").sold,2);
assert.throws(()=>calculate({...data,fee:-1}));
assert.throws(()=>calculate({...data,items:[items[0],items[0]]}));
assert.throws(()=>calculate({...data,items:items.slice(0,1)}));
assert.throws(()=>calculate({...data,log:Array(3).fill(data.log[0])}));
assert.equal(initial.currency,"TWD");
const hk = calculate(JSON.parse(JSON.stringify({...data,currency:"HKD"})));
assert.equal(hk.currency,"HKD");
assert.equal(hk.net,sale.net);
assert.throws(()=>calculate({...data,currency:"USD"}));
