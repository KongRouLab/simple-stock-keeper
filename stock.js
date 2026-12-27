"use strict";

function check(ok, message = "資料格式、數值或關聯有誤") {
  if (!ok) throw new Error(message);
}

function amount(n) {
  check(Number.isSafeInteger(n) && n >= 0, "金額與數量須為有效的非負整數");
  return n;
}

function partsOf(item) {
  return item.parts ?? [{ id: item.id, qty: 1 }];
}

function transaction(item, gift, stock) {
  const parts = partsOf(item);
  return {
    time: Date.now(), name: item.name, gift, bundle: !!item.parts,
    price: gift ? 0 : item.price,
    cost: parts.reduce((sum, p) => sum + stock.get(p.id).cost * p.qty, 0),
    parts
  };
}

// Rebuild from snapshots so editing a bundle never changes an earlier sale.
function calculate(data) {
  check(data.version === 1 && [data.items, data.bundles, data.log].every(Array.isArray));
  const stock = new Map(), ids = new Set();
  let total = 0, revenue = 0, soldCost = 0, giftCost = 0, remaining = 0;
  function validateName(row) {
    check(typeof row.name === "string" && row.name.trim() && row.name.length <= 80);
    amount(row.price);
  }
  function validateParts(parts) {
    check(Array.isArray(parts) && parts.length);
    const used = new Set();
    for (const p of parts) {
      check(stock.get(p.id)?.sold !== undefined && !used.has(p.id), "組成商品重複或不存在，請確認套組及交易紀錄");
      used.add(p.id);
      check(amount(p.qty) > 0);
    }
  }
  for (const row of [...data.items, ...data.bundles]) {
    validateName(row);
    check(typeof row.id === "string" && /^[\w-]{1,80}$/.test(row.id) && !ids.has(row.id));
    ids.add(row.id);
  }
  for (const item of data.items) {
    check(!("parts" in item));
    total = amount(total + amount(item.initial) * amount(item.cost));
    stock.set(item.id, { cost: item.cost, left: item.initial, sold: 0, gifts: 0 });
  }
  for (const entry of data.log) {
    validateName(entry);
    validateParts(entry.parts);
    check(typeof entry.gift === "boolean" && (!entry.gift || entry.price === 0));
    check(typeof entry.bundle === "boolean" && (entry.bundle || (entry.parts.length === 1 && entry.parts[0].qty === 1)));
    check(amount(entry.time) <= 8640000000000000);
    amount(entry.cost);
    revenue = amount(revenue + entry.price);
    if (entry.gift) giftCost = amount(giftCost + entry.cost);
    else soldCost = amount(soldCost + entry.cost);
    for (const p of entry.parts) {
      const s = stock.get(p.id);
      s.left -= p.qty;
      check(s.left >= 0, "庫存不足，初始數量不可低於已售與贈送總數");
      s[entry.gift ? "gifts" : "sold"] += p.qty;
    }
  }
  for (const s of stock.values()) remaining += s.cost * s.left;
  for (const bundle of data.bundles) {
    validateParts(bundle.parts);
    let left = Infinity, cost = 0;
    for (const p of bundle.parts) {
      const s = stock.get(p.id);
      left = Math.min(left, Math.floor(s.left / p.qty));
      cost = amount(cost + s.cost * p.qty);
    }
    stock.set(bundle.id, { left, cost });
  }
  const currency = data.currency === undefined ? "TWD" : data.currency;
  check(currency === "TWD" || currency === "HKD", "不支援此幣別");
  const fee = amount(data.fee === undefined ? 0 : data.fee);
  const net = revenue - amount(soldCost + giftCost + fee);
  return { stock, currency, total, fee, net, target: amount(total + fee), revenue, soldCost, giftCost, remaining };
}

if (typeof module !== "undefined") module.exports = { calculate, transaction };
