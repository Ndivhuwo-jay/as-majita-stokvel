const assert = require("node:assert/strict");
// The 15 December payout leaves out anyone already paid out early
const r2DecPayout = (res) => res.ledger.filter((l) => !l.paidEarly).reduce((t, l) => t + l.payoutProj, 0);
const { computeYear, deadline, isLate } = require("../js/engine.js");
global.window = {};
require("../js/seed-data.js");
const s = window.STOKVEL_SEED;

const r = computeYear({ members: s.members, payments: s.payments, year: 2026, interest: 0, today: "2026-10-21" });
const by = Object.fromEntries(r.ledger.map((l) => [l.id, l]));

assert.equal(r.totals.collected, 76350);
assert.equal(by["m-jondow"].totalPaid, 27000);
assert.equal(by["m-jabu"].totalPaid, 27850);
assert.equal(by["m-jabu"].penaltiesPaid, 50);
assert.equal(by["m-jabu"].savings, 27800);
assert.equal(by["m-makhera"].totalPaid, 9000);
assert.equal(by["m-makhera"].penaltiesCharged, 100);
assert.equal(by["m-chinanga"].savings, 11000);
assert.equal(by["m-trevor"].status, "expelled");
assert.equal(by["m-trevor"].expelledMonth, 7);
assert.equal(by["m-funi"].status, "expelled");
// October is due by 7 November, so on 21 October it is not late yet
assert.equal(by["m-jondow"].status, "good");
assert.equal(by["m-jondow"].cells[9].state, "pending");
assert.equal(Math.round(r.totals.decPayoutNow + r.totals.fundNow), Math.round(r.totals.balance));
// Expelled members get back what they paid in less R50 per missed month, including months missed after expulsion.
// On 21 October Trevor has missed Feb, Mar, May, Jun, Jul, then Aug and Sep after expulsion (October is not due yet)
assert.equal(by["m-trevor"].totalPaid, 1500);
assert.equal(by["m-trevor"].missedCount, 7);
assert.equal(by["m-trevor"].penaltiesCharged, 350);
assert.equal(by["m-trevor"].cells[7].state, "missed");
assert.equal(by["m-trevor"].cells[9].state, "expelled");
assert.equal(by["m-trevor"].payoutNow, 1150);
// By 15 December October and November are missed too: 9 × R50 off R1 500
assert.equal(by["m-trevor"].payoutProj, 1050);
const trevorDec = computeYear({ members: s.members, payments: s.payments, year: 2026, interest: 0, today: "2026-12-08" }).ledger.find((l) => l.id === "m-trevor");
assert.equal(trevorDec.missedCount, 9);
assert.equal(trevorDec.payoutNow, 1050);
// Funi paid nothing, so there is nothing to refund and the penalties cannot be recovered
assert.equal(by["m-funi"].payoutNow, 0);
assert.equal(by["m-funi"].penaltyUnrecovered, 250);
// Everyone else gets their savings less unpaid penalties: Chinanga paid R11 000 with one penalty unpaid
assert.equal(by["m-jabu"].payoutNow, 27800);
// Owed to the Stokvel counts only active members: expelled members owe no contributions
assert.equal(r.totals.owedContrib + r.totals.owedPenalties, r.ledger.filter((l) => l.status !== "expelled" && l.status !== "withdrawn").reduce((t, l) => t + l.arrears + l.penaltyOwed, 0));
assert.ok(!r.totals.owedBy.some((o) => o.name === "Trevor" || o.name === "Funi"));
// A December withdrawal records what was actually paid; any difference stays with the Stokvel
const wdMembers = (amount) => s.members.map((m) => (m.id === "m-makhera" ? { ...m, withdrawn: "2026-12-08", ...(amount != null && { withdrawnAmount: amount }) } : m));
const wdRun = (amount) => computeYear({ members: wdMembers(amount), payments: s.payments, year: 2026, interest: 100, today: "2026-12-08" });
const wd = wdRun(8750), mak = wd.ledger.find((l) => l.id === "m-makhera");
assert.equal(mak.status, "withdrawn");
assert.equal(mak.paidOut, 8750);
assert.equal(mak.withdrawalKept, mak.savings - 8750);
assert.equal(wd.totals.withdrawnOut, 8750);
assert.equal(wd.monthTotals[10].withdrawals, 8750);
assert.equal(Math.round(wd.totals.fundNow * 100), Math.round((wd.totals.penaltiesPaid + wd.totals.penaltyDeducted + wd.totals.withdrawalKept + 100) * 100));
// Without a recorded amount, the member is assumed to have been paid their savings
const wdPlain = wdRun(null).ledger.find((l) => l.id === "m-makhera");
assert.equal(wdPlain.paidOut, wdPlain.savings);
assert.equal(wdPlain.withdrawalKept, 0);
// An expelled member can be paid out early: they stay expelled, leave the 15 December payout, and penalties stop
const expRun = (withdrawn, amount) => computeYear({ members: s.members.map((m) => (m.id === "m-trevor" ? { ...m, withdrawn, withdrawnAmount: amount } : m)), payments: s.payments, year: 2026, interest: 0, today: "2026-12-09" });
const expDec = expRun("2026-12-09", 1050), trevorPaid = expDec.ledger.find((l) => l.id === "m-trevor");
assert.equal(trevorPaid.status, "withdrawn");
assert.equal(trevorPaid.expelledMonth, 7);
assert.equal(trevorPaid.paidEarly, true);
assert.equal(trevorPaid.paidOut, 1050);
assert.equal(trevorPaid.withdrawalKept, 0);
assert.equal(expDec.totals.decPayoutProj, r2DecPayout(expDec) );
assert.equal(Math.round((expDec.totals.decPayoutNow + expDec.totals.fundNow) * 100), Math.round(expDec.totals.balance * 100));
// Paid out in September: Feb, Mar, May, Jun, Jul and Aug are charged, nothing after
const trevorSep = expRun("2026-09-15", 1200).ledger.find((l) => l.id === "m-trevor");
assert.equal(trevorSep.missedCount, 6);
assert.equal(trevorSep.savings, 1200);
assert.equal(trevorSep.cells[9].state, "withdrawn");
// Interest stays with the Stokvel: payouts do not change, the Stokvel's share grows by the interest
const withInterest = computeYear({ members: s.members, payments: s.payments, year: 2026, interest: 1587.27, today: "2026-10-21" });
assert.equal(withInterest.totals.decPayoutNow, r.totals.decPayoutNow);
assert.equal(Math.round((withInterest.totals.fundNow - r.totals.fundNow) * 100), 158727);
// What the Stokvel keeps is exactly the penalties plus the interest
assert.equal(Math.round(withInterest.totals.fundNow * 100), Math.round((withInterest.totals.penaltiesPaid + withInterest.totals.penaltyDeducted + 1587.27) * 100));

assert.equal(deadline(2026, 10), "2026-11-07");
assert.equal(deadline(2026, 12), "2027-01-07");
assert.equal(isLate({ date: "2026-11-07", month: "2026-10" }), false);
assert.equal(isLate({ date: "2026-11-08", month: "2026-10" }), true);
assert.equal(isLate({ date: "2026-10-20" }), false);

const one = (payments, today) => computeYear({ members: [{ id: "a", name: "A", joined: "2026-01-01" }], payments, year: 2026, interest: 0, today }).ledger[0];
const sept = (n) => Array.from({ length: n }, (_, i) => ({ memberId: "a", date: `2026-${String(i + 1).padStart(2, "0")}-15`, amount: 300 }));
// September unpaid: still pending on 7 October, missed with a penalty on 8 October
assert.equal(one(sept(8), "2026-10-07").cells[8].state, "pending");
assert.equal(one(sept(8), "2026-10-07").status, "good");
assert.equal(one(sept(8), "2026-10-08").cells[8].state, "missed");
assert.equal(one(sept(8), "2026-10-08").penaltiesCharged, 50);
// Paid on 3 October for September: on time, and counted for September
const paidEarlyOct = one([...sept(8), { memberId: "a", date: "2026-10-03", month: "2026-09", amount: 300 }], "2026-10-21");
assert.equal(paidEarlyOct.cells[8].state, "ontime");
assert.equal(paidEarlyOct.cells[9].state, "pending");
// Paid on 9 October for September: late, no penalty
const paidLate = one([...sept(8), { memberId: "a", date: "2026-10-09", month: "2026-09", amount: 300 }], "2026-10-21");
assert.equal(paidLate.cells[8].state, "late");
assert.equal(paidLate.status, "late");
assert.equal(paidLate.penaltiesCharged, 0);
// No December contribution: November is the last month, due by 7 December
const full = one(sept(10), "2026-12-07");
assert.equal(full.cells.length, 11);
assert.equal(full.cells[10].state, "pending");
assert.equal(full.status, "good");
assert.equal(one(sept(10), "2026-12-08").cells[10].state, "missed");
assert.equal(one(sept(11), "2026-12-20").status, "good");
console.log("All rule checks passed.");
