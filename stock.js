"use strict";

function check(ok, message = "資料格式、數值或關聯有誤") {
  if (!ok) throw new Error(message);
}

function amount(n) {
  check(Number.isSafeInteger(n) && n >= 0, "金額與數量須為有效的非負整數");
  return n;
}

function cents(value) {
  const n = amount(Math.round(value * 100));
  check(value === n / 100, "成本最多可輸入兩位小數");
  return n;
}

// Round the cumulative cost so the last item accounts for every cent.
function allocated(s, qty) {
  if (!s.initial) return 0;
  const numerator = BigInt(s.totalCents) * BigInt(qty);
  return Number((numerator + BigInt(Math.floor(s.initial / 2))) / BigInt(s.initial));
}

function unitCost(total, initial) {
  check(amount(initial) > 0 || total === 0, "有製作成本時，初始數量須大於零");
  return allocated({ initial, totalCents: cents(total) }, 1) / 100;
}

function partsOf(item) {
  return item.parts ?? [{ id: item.id, qty: 1 }];
}

function transaction(item, gift, stock) {
  const parts = partsOf(item);
  return {
    time: Date.now(), name: item.name, gift, bundle: !!item.parts,
    price: gift ? 0 : item.price,
    cost: parts.reduce((sum, p) => {
      const s = stock.get(p.id);
      const used = s.initial - s.left;
      return sum + (allocated(s, used + p.qty) - allocated(s, used));
    }, 0) / 100,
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
    const initial = amount(item.initial);
    check(("totalCost" in item) !== ("cost" in item));
    const batch = "totalCost" in item ? item.totalCost : initial * amount(item.cost);
    const totalCents = cents(batch);
    total = amount(total + totalCents);
    stock.set(item.id, { initial, totalCents, cost: unitCost(batch, initial), left: initial, sold: 0, gifts: 0 });
  }
  for (const entry of data.log) {
    validateName(entry);
    validateParts(entry.parts);
    check(typeof entry.gift === "boolean" && (!entry.gift || entry.price === 0));
    check(typeof entry.bundle === "boolean" && (entry.bundle || (entry.parts.length === 1 && entry.parts[0].qty === 1)));
    check(amount(entry.time) <= 8640000000000000);
    const cost = cents(entry.cost);
    revenue = amount(revenue + entry.price);
    if (entry.gift) giftCost = amount(giftCost + cost);
    else soldCost = amount(soldCost + cost);
    for (const p of entry.parts) {
      const s = stock.get(p.id);
      s.left -= p.qty;
      check(s.left >= 0, "庫存不足，初始數量不可低於已售與贈送總數");
      s[entry.gift ? "gifts" : "sold"] += p.qty;
    }
  }
  for (const s of stock.values()) remaining += s.totalCents - allocated(s, s.initial - s.left);
  for (const bundle of data.bundles) {
    validateParts(bundle.parts);
    let left = Infinity, cost = 0;
    for (const p of bundle.parts) {
      const s = stock.get(p.id);
      left = Math.min(left, Math.floor(s.left / p.qty));
      cost = amount(cost + allocated(s, p.qty));
    }
    stock.set(bundle.id, { left, cost: cost / 100 });
  }
  const currency = data.currency === undefined ? "TWD" : data.currency;
  check(currency === "TWD" || currency === "HKD", "不支援此幣別");
  const fee = amount(data.fee === undefined ? 0 : data.fee);
  const net = (cents(revenue) - amount(soldCost + giftCost + cents(fee))) / 100;
  const target = amount(total + cents(fee)) / 100;
  total /= 100;
  remaining /= 100;
  soldCost /= 100;
  giftCost /= 100;
  return { stock, currency, total, fee, net, target, revenue, soldCost, giftCost, remaining };
}

if (typeof module !== "undefined") module.exports = { calculate, transaction };
