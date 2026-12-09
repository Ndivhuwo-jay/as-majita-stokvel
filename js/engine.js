// Contributions run January to November (LAST_MONTH); there is no December contribution
// Every member, expelled ones included, gets back what they paid in less R50 per missed month; interest stays with the Stokvel
const RULES = { MIN: 300, PENALTY: 50, CUTOFF_DAY: 7, EXPEL_AFTER: 3, PAYOUT_DAY: 15, LAST_MONTH: 11 };
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}

// The month a payment counts for: its `month` field ("2026-10"), or else the month it was received in
function payMonth(p) {
  const m = /^(\d{4})-(\d{2})/.exec(String(p.month || p.date || ""));
  return m ? { y: +m[1], m: +m[2] } : null;
}

// A month's contribution is due by the 7th of the following month (October by 7 November)
function deadline(y, m) {
  const pad = (n) => String(n).padStart(2, "0");
  return m === 12 ? `${y + 1}-01-${pad(RULES.CUTOFF_DAY)}` : `${y}-${pad(m + 1)}-${pad(RULES.CUTOFF_DAY)}`;
}

function isLate(p) {
  const f = payMonth(p);
  return !!f && String(p.date).slice(0, 10) > deadline(f.y, f.m);
}

function computeYear({ members, payments, year, interest, today }) {
  const t = parseDate(today);
  const cm = t.y > year ? 13 : t.y < year ? 0 : t.m;
  const todayISO = String(today).slice(0, 10);

  const monthTotals = MONTHS.slice(0, RULES.LAST_MONTH).map((name, i) => ({
    month: i + 1, name, collected: 0, onTime: 0, late: 0, penalties: 0,
    paidCount: 0, lateCount: 0, missedCount: 0, withdrawals: 0,
  }));

  const byMember = {};
  for (const p of payments) {
    const f = payMonth(p);
    if (!parseDate(p.date) || !f || f.y !== year) continue;
    // A payment marked for December (only possible by CSV) counts towards November
    (byMember[p.memberId] ||= []).push({ ...p, fm: Math.min(f.m, RULES.LAST_MONTH), late: isLate(p), amount: Number(p.amount) || 0 });
  }

  const ledger = [];
  for (const mem of members) {
    const join = parseDate(mem.joined) || { y: year, m: 1, d: 1 };
    if (join.y > year) continue;
    const start = join.y < year ? 1 : join.m;
    const wd = mem.withdrawn ? parseDate(mem.withdrawn) : null;
    const withdrawnThisYear = wd && wd.y === year;
    if (wd && wd.y < year) continue;
    const lastDue = withdrawnThisYear ? Math.min(wd.m - 1, RULES.LAST_MONTH) : RULES.LAST_MONTH;
    const pays = (byMember[mem.id] || []).sort((a, b) => (a.date < b.date ? -1 : 1));

    let due = 0, totalPaid = 0, penaltiesCharged = 0, penaltiesPaid = 0, contributions = 0;
    let monthsContributed = 0, consecutive = 0, expelledMonth = null, lateCount = 0;
    const cells = [];
    const lastMonth = withdrawnThisYear ? wd.m : RULES.LAST_MONTH;

    // Money received for a month settles unpaid penalties first, then adds to savings
    const receive = (m, inMonth, paid) => {
      totalPaid += paid;
      const toPenalty = Math.min(paid, penaltiesCharged - penaltiesPaid);
      penaltiesPaid += toPenalty;
      contributions += paid - toPenalty;
      const mt = monthTotals[m - 1];
      mt.collected += paid;
      for (const p of inMonth) p.late ? (mt.late += p.amount) : (mt.onTime += p.amount);
      return toPenalty;
    };

    for (let m = 1; m <= RULES.LAST_MONTH; m++) {
      const inMonth = pays.filter((p) => p.fm === m);
      const paid = inMonth.reduce((s, p) => s + p.amount, 0);
      if (m < start) { cells.push({ m, state: "na", paid: 0 }); continue; }
      // Nothing is due after a withdrawal, whether or not the member had been expelled
      if (m > lastMonth) { cells.push({ m, state: "withdrawn", paid: 0 }); continue; }
      // Expelled members owe no more contributions, but every month they miss still costs the R50 penalty.
      // Anything they still pay is theirs: it settles penalties first and the rest is refunded with their savings
      if (expelledMonth) {
        receive(m, inMonth, paid);
        const missed = paid === 0 && m <= cm && m <= lastDue && todayISO > deadline(year, m);
        if (missed) {
          penaltiesCharged += RULES.PENALTY;
          monthTotals[m - 1].missedCount++; monthTotals[m - 1].penalties += RULES.PENALTY;
        }
        cells.push({ m, state: missed ? "missed" : "expelled", paid });
        continue;
      }
      if (m > cm) { cells.push({ m, state: "future", paid: 0 }); continue; }

      const owed = m <= lastDue;
      const open = todayISO <= deadline(year, m);
      const toPenalty = receive(m, inMonth, paid);
      const late = inMonth.length > 0 && inMonth[0].late;
      const mt = monthTotals[m - 1];

      let state;
      if (paid > 0) {
        monthsContributed++; consecutive = 0;
        state = late ? "late" : "ontime";
        mt.paidCount++;
        if (late) { mt.lateCount++; lateCount++; }
        // A part payment for a month still before its deadline is not arrears yet
        if (owed) due += open ? Math.min(RULES.MIN, paid - toPenalty) : RULES.MIN;
      } else if (!owed) {
        state = "withdrawn";
      } else if (open) {
        state = "pending";
      } else {
        state = "missed";
        due += RULES.MIN;
        penaltiesCharged += RULES.PENALTY;
        mt.missedCount++; mt.penalties += RULES.PENALTY;
        consecutive++;
        if (consecutive >= RULES.EXPEL_AFTER) expelledMonth = m;
      }
      cells.push({ m, state, paid });
    }

    const penaltyOwed = penaltiesCharged - penaltiesPaid;
    const arrears = Math.max(0, due - contributions);
    const credit = Math.max(0, contributions - due);
    // Unpaid penalties come off the savings; a member with too little saved cannot cover them all
    const penaltyDeducted = Math.min(penaltyOwed, contributions);
    const penaltyUnrecovered = penaltyOwed - penaltyDeducted;
    const savings = contributions - penaltyDeducted;
    const missedCount = cells.filter((c) => c.state === "missed").length;
    const lastSettled = [...cells].reverse().find((c) => c.state === "ontime" || c.state === "late" || c.state === "missed");

    let status;
    // Once paid out, a member shows as withdrawn even if they had been expelled (expelledMonth still records it)
    if (withdrawnThisYear) status = "withdrawn";
    else if (expelledMonth) status = "expelled";
    else if (arrears > 0 || penaltyOwed > 0) status = "arrears";
    else if (lastSettled && lastSettled.state === "late") status = "late";
    else status = "good";

    let remaining = 0;
    if (status !== "expelled" && status !== "withdrawn") {
      for (const c of cells) if (c.state === "future" || c.state === "pending") remaining++;
    }
    const projContrib = contributions + remaining * RULES.MIN;
    const projMonths = monthsContributed + remaining;
    // By 15 December an expelled member will also have missed every month up to November not yet past its deadline
    const projMissedAfter = expelledMonth ? cells.filter((c) => c.state === "expelled" && !c.paid).length : 0;
    const projPenaltyDeducted = Math.min(penaltyOwed + projMissedAfter * RULES.PENALTY, projContrib);
    const projSavings = projContrib - projPenaltyDeducted;

    // A withdrawing member is paid what was actually handed over (withdrawnAmount), or their savings if none was recorded.
    // Any difference stays with the Stokvel. A December withdrawal is shown against November, the last month
    const paidOut = withdrawnThisYear ? (mem.withdrawnAmount != null ? Number(mem.withdrawnAmount) : savings) : 0;
    const withdrawalKept = withdrawnThisYear ? savings - paidOut : 0;
    if (withdrawnThisYear) monthTotals[Math.min(wd.m, RULES.LAST_MONTH) - 1].withdrawals += paidOut;

    ledger.push({
      id: mem.id, name: mem.name, joined: mem.joined, withdrawn: mem.withdrawn || null,
      cells, status, due, totalPaid, contributions, penaltiesCharged, penaltiesPaid, penaltyOwed,
      arrears, credit, savings, monthsContributed, missedCount, lateCount, expelledMonth,
      penaltyDeducted, penaltyUnrecovered, projPenaltyDeducted, paidOut, withdrawalKept, paidEarly: !!withdrawnThisYear,
      remaining, projContrib, projMonths, projSavings,
      payoutNow: withdrawnThisYear ? paidOut : savings, payoutProj: withdrawnThisYear ? paidOut : projSavings,
    });
  }

  const sum = (k, rows = ledger) => rows.reduce((s, r) => s + r[k], 0);
  const collected = sum("totalPaid");
  const withdrawnOut = sum("paidOut");
  let running = 0;
  for (const mt of monthTotals) { running += mt.collected - mt.withdrawals; mt.balance = running; mt.closedOrOpen = mt.month <= cm; }

  const active = ledger.filter((r) => r.status !== "expelled" && r.status !== "withdrawn");
  // Members who withdrew, expelled or not, were paid when they left; everyone else is paid on 15 December
  const dec = ledger.filter((r) => !r.paidEarly);
  const totals = {
    collected, withdrawnOut, interest,
    balance: collected - withdrawnOut + interest,
    penaltiesPaid: sum("penaltiesPaid"),
    penaltyOwed: sum("penaltyOwed"),
    penaltyDeducted: sum("penaltyDeducted"),
    penaltyDeductedProj: sum("projPenaltyDeducted"),
    penaltyUnrecovered: sum("penaltyUnrecovered"),
    withdrawalKept: sum("withdrawalKept"),
    arrears: sum("arrears"),
    // Only active members still owe the Stokvel: expelled and withdrawn members' penalties come off their payout instead
    owedContrib: sum("arrears", active),
    owedPenalties: sum("penaltyOwed", active),
    owedBy: active.filter((r) => r.arrears + r.penaltyOwed > 0).map((r) => ({ name: r.name, amount: r.arrears + r.penaltyOwed })),
    decPayoutNow: sum("payoutNow", dec),
    decPayoutProj: sum("payoutProj", dec),
    futureContrib: active.reduce((s, r) => s + r.remaining * RULES.MIN, 0),
    counts: ledger.reduce((c, r) => ((c[r.status] = (c[r.status] || 0) + 1), c), {}),
  };
  totals.fundNow = totals.balance - totals.decPayoutNow;
  totals.balanceProj = totals.balance + totals.futureContrib;
  totals.fundProj = totals.balanceProj - totals.decPayoutProj;
  return { ledger, monthTotals, totals, cm };
}

if (typeof module !== "undefined" && module.exports) module.exports = { computeYear, RULES, MONTHS, parseDate, payMonth, deadline, isLate };
