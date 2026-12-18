const { test } = require('node:test');
const assert = require('node:assert/strict');
const { runScenario } = require('../www/calc/recycling.js');

const near = (actual, expected, tol) =>
  assert.ok(Math.abs(actual - expected) <= tol,
    `Expected ~${expected} (±${tol}), got ${actual.toFixed(2)}`);

const BASE = {
  loanBalance: 600000, interestRate: 0.06, monthlyRepayment: 3597,
  recycleAmount: 100000, taxRate: 0.345, investmentReturn: 0.07,
  dividendYield: 0.04, years: 20, propertyValue: 0, releaseAmount: 0,
};

// Happy path
test('returns array of correct length', () => {
  const rows = runScenario(BASE);
  assert.equal(rows.length, 20);
});

test('year 1 tax saving ≈ $2,070 (100k × 6% × 34.5%)', () => {
  const rows = runScenario(BASE);
  near(rows[0].taxSaving, 2070, 10);
});

test('recycling net wealth > baseline after 20 years', () => {
  const rows = runScenario(BASE);
  const last = rows[19];
  assert.ok(last.netWealthRecycling > last.netWealthBaseline,
    `recycling ${last.netWealthRecycling.toFixed(0)} should beat baseline ${last.netWealthBaseline.toFixed(0)}`);
});

test('investment value grows over time', () => {
  const rows = runScenario(BASE);
  assert.ok(rows[19].investmentValue > rows[0].investmentValue);
});

// Edge: recycleAmount = 0 → no tax benefit
test('recycleAmount=0 → tax saving is 0 every year', () => {
  const rows = runScenario({ ...BASE, recycleAmount: 0 });
  rows.forEach(r => assert.equal(r.taxSaving, 0));
});

test('recycleAmount=0 → deductibleBalance stays 0', () => {
  const rows = runScenario({ ...BASE, recycleAmount: 0 });
  rows.forEach(r => assert.equal(r.deductibleBalance, 0));
});

// Edge: recycleAmount = full loan
test('offset mode, recycleAmount = full loan → nonDeductible starts at 0', () => {
  const rows = runScenario({ ...BASE, mode: 'offset', recycleAmount: 600000 });
  assert.equal(rows[0].nonDeductibleBalance, 0);
});

// Edge: 1-year projection
test('1-year projection returns 1 row', () => {
  const rows = runScenario({ ...BASE, years: 1 });
  assert.equal(rows.length, 1);
});

// Edge: 30-year projection
test('30-year projection returns 30 rows', () => {
  const rows = runScenario({ ...BASE, years: 30 });
  assert.equal(rows.length, 30);
});

// Edge: dividendYield = 0
test('dividendYield=0 → netDividends is 0', () => {
  const rows = runScenario({ ...BASE, dividendYield: 0 });
  rows.forEach(r => assert.equal(r.netDividends, 0));
});

// Edge: investmentReturn = 0
test('investmentReturn=0, dividendYield=0 → investmentValue stays flat', () => {
  const rows = runScenario({ ...BASE, investmentReturn: 0, dividendYield: 0 });
  rows.forEach(r => near(r.investmentValue, 100000, 1));
});

// P&I investment loan: deductible balance decreases over time
test('investmentLoanTerm provided → deductibleBalance decreases over projection', () => {
  const rows = runScenario({ ...BASE, investmentLoanTerm: 30 });
  assert.ok(rows[19].deductibleBalance < rows[0].deductibleBalance,
    `deductible should decrease, got yr1=${rows[0].deductibleBalance.toFixed(0)} yr20=${rows[19].deductibleBalance.toFixed(0)}`);
});

// P&I investment loan: total loan balance decreases each year
test('investmentLoanTerm provided → totalLoanBalance decreases each year', () => {
  const rows = runScenario({ ...BASE, investmentLoanTerm: 30 });
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].totalLoanBalance <= rows[i - 1].totalLoanBalance,
      `total loan should not increase: yr${i}=${rows[i-1].totalLoanBalance.toFixed(0)} → yr${i+1}=${rows[i].totalLoanBalance.toFixed(0)}`);
  }
});

// Edge: taxRate = 0
test('taxRate=0 → taxSaving is 0', () => {
  const rows = runScenario({ ...BASE, taxRate: 0 });
  rows.forEach(r => assert.equal(r.taxSaving, 0));
});

// LVR guard: 87.5% LVR → lvrWarning true
test('LVR 87.5% → lvrWarning true', () => {
  // $500k loan, release $200k on $800k property → (700k/800k) = 87.5%
  const rows = runScenario({
    ...BASE, loanBalance: 500000, propertyValue: 800000,
    releaseAmount: 200000, recycleAmount: 200000,
  });
  assert.equal(rows.lvrWarning, true);
});

// LVR guard: exactly 80% → lvrWarning false
test('LVR exactly 80% → lvrWarning false', () => {
  // $400k loan, release $240k on $800k property → (640k/800k) = 80%
  const rows = runScenario({
    ...BASE, loanBalance: 400000, propertyValue: 800000,
    releaseAmount: 240000, recycleAmount: 240000,
  });
  assert.equal(rows.lvrWarning, false);
});

// LVR guard: 1 cent over 80% → lvrWarning true
test('LVR 1 cent over 80% → lvrWarning true', () => {
  // $400k loan, release $240,001 on $800k property → just over 80%
  const rows = runScenario({
    ...BASE, loanBalance: 400000, propertyValue: 800000,
    releaseAmount: 240001, recycleAmount: 240001,
  });
  assert.equal(rows.lvrWarning, true);
});

// Negative: investment return below interest rate
test('return < interest rate → recycling still saves via tax', () => {
  const rows = runScenario({ ...BASE, investmentReturn: 0.04, dividendYield: 0.02 });
  assert.ok(rows[0].taxSaving > 0);
});

// Franking credits
test('frankingPct=0 (default) → netDividends same as grossDividends × (1 - taxRate)', () => {
  const rows = runScenario({ ...BASE, frankingPct: 0 });
  // $100k × 4% = $4,000 gross dividends; net = $4,000 × (1 - 0.345) = $2,620
  near(rows[0].netDividends, 2620, 5);
});

test('frankingPct=1 (100% franked) → netDividends larger than unranked', () => {
  const rowsNo  = runScenario({ ...BASE, frankingPct: 0 });
  const rowsFull = runScenario({ ...BASE, frankingPct: 1 });
  assert.ok(rowsFull[0].netDividends > rowsNo[0].netDividends,
    `franked (${rowsFull[0].netDividends.toFixed(0)}) should exceed unfranked (${rowsNo[0].netDividends.toFixed(0)})`);
});

test('frankingPct=1 → netDividends ≈ grossDividends × (1 + 30/70) × (1 - taxRate)', () => {
  const rows = runScenario({ ...BASE, frankingPct: 1 });
  // grossDividends=$4,000; frankingCredit=$4,000×(30/70)≈$1,714; taxable=$5,714; net=$5,714×0.655≈$3,743
  near(rows[0].netDividends, 3743, 5);
});

test('frankingPct=0.7 → netDividends between unfranked and fully franked', () => {
  const rowsNo   = runScenario({ ...BASE, frankingPct: 0 });
  const rows70   = runScenario({ ...BASE, frankingPct: 0.7 });
  const rowsFull = runScenario({ ...BASE, frankingPct: 1 });
  assert.ok(rows70[0].netDividends > rowsNo[0].netDividends);
  assert.ok(rows70[0].netDividends < rowsFull[0].netDividends);
});

test('omitting frankingPct → same result as frankingPct=0 (backward compat)', () => {
  const rowsDefault = runScenario(BASE);
  const rowsZero    = runScenario({ ...BASE, frankingPct: 0 });
  near(rowsDefault[0].netDividends, rowsZero[0].netDividends, 0.01);
  near(rowsDefault[0].taxSaving,    rowsZero[0].taxSaving,    0.01);
});

// Maintenance cost
test('omitting maintenanceCost → same netCashFlow as maintenanceCost=0 (backward compat)', () => {
  const rowsDefault = runScenario(BASE);
  const rowsZero    = runScenario({ ...BASE, maintenanceCost: 0 });
  near(rowsDefault[0].netCashFlow, rowsZero[0].netCashFlow, 0.01);
});

// Maintenance is a property cost (2026-11-28): it grows with the property and is deductible.
const PROP = { ...BASE, mode: 'property', ipPrice: 600000, stampDuty: 0, investmentReturn: 0.09, dividendYield: 0.04,
  investmentRate: 0.06, propertyType: 'existing' };
test('property: maintenanceCost reduces netCashFlow by its grown amount × (1 − taxRate)', () => {
  const cost = 6000;
  const rowsNo   = runScenario({ ...PROP, maintenanceCost: 0 });
  const rowsWith = runScenario({ ...PROP, maintenanceCost: cost });
  near(rowsNo[0].netCashFlow - rowsWith[0].netCashFlow, cost * 1.05 * (1 - BASE.taxRate), 1);
});

// ── Negative gearing restriction ────────────────────────────────────────────
// BASE is negatively geared: deductibleInterest ($6k) > grossDividends ($4k)

test('omitting negativeGearingRestricted → same taxSaving as false (backward compat)', () => {
  const rowsDefault    = runScenario(BASE);
  const rowsUnrestricted = runScenario({ ...BASE, negativeGearingRestricted: false });
  near(rowsDefault[0].taxSaving, rowsUnrestricted[0].taxSaving, 0.01);
});

test('negativeGearingRestricted=false → taxSaving = (interest + maintenance) × taxRate', () => {
  const rows = runScenario({ ...BASE, negativeGearingRestricted: false });
  // 100k × 6% = $6,000 interest; no maintenance; taxSaving = 6000 × 0.345 = 2070
  near(rows[0].taxSaving, 2070, 1);
});

// Established property bought after 12 May 2026: from year 2 (1 July 2027) deductions are capped at the rent.
test('established-new property, year 2: deductions claimed capped at the rent', () => {
  const rows = runScenario({ ...PROP, propertyType: 'established-new' });
  const rent2 = 600000 * 1.05 * 1.05 * 0.04;
  near(rows[1].taxSaving, rent2 * BASE.taxRate, 1);
});

test('established-new property: year 1 (before 1 July 2027) unrestricted; year 2 cash flow lower than existing', () => {
  const ex = runScenario({ ...PROP, propertyType: 'existing' });
  const en = runScenario({ ...PROP, propertyType: 'established-new' });
  near(en[0].netCashFlow, ex[0].netCashFlow, 0.01);
  assert.ok(en[1].netCashFlow < ex[1].netCashFlow);
});

test('negativeGearingRestricted=true, positively geared → taxSaving unchanged vs unrestricted', () => {
  // Make positively geared: dividendYield (7%) > investmentRate (4%)
  const positiveBase = { ...BASE, investmentRate: 0.04, dividendYield: 0.07, investmentReturn: 0.10 };
  const rowsUnrestricted = runScenario({ ...positiveBase, negativeGearingRestricted: false });
  const rowsRestricted   = runScenario({ ...positiveBase, negativeGearingRestricted: true });
  near(rowsRestricted[0].taxSaving, rowsUnrestricted[0].taxSaving, 0.01);
});

// ── CGT calculations ─────────────────────────────────────────────────────────

test('cgtLiability=0 when recycleAmount=0 (no investment gain)', () => {
  const rows = runScenario({ ...BASE, recycleAmount: 0 });
  rows.forEach(r => assert.equal(r.cgtLiability, 0));
});

test('post-budget CGT on shares: applies 30% min to inflation-indexed gain', () => {
  // With inflationRate=0 to isolate: indexed gain = nominal gain = 3k; cgtLiability ≈ 3000×0.345
  const rows = runScenario({ ...BASE, cgtRules: 'post-budget', inflationRate: 0 });
  near(rows[0].cgtLiability, 3000 * 0.345, 5);
});

test('post-budget CGT with 2.5% inflation: indexed gain < nominal gain', () => {
  // indexedCostBase yr1 = 100k × 1.025 = 102,500; investmentValue ≈ 103k
  // indexedGain ≈ 500; cgtLiability ≈ 500 × 0.345
  const rows = runScenario({ ...BASE, cgtRules: 'post-budget', inflationRate: 0.025 });
  near(rows[0].cgtLiability, 500 * 0.345, 5);
});

test('post-budget CGT: higher inflation → lower CGT liability', () => {
  const rowsLowInf  = runScenario({ ...BASE, cgtRules: 'post-budget', inflationRate: 0 });
  const rowsHighInf = runScenario({ ...BASE, cgtRules: 'post-budget', inflationRate: 0.05 });
  assert.ok(rowsHighInf[0].cgtLiability < rowsLowInf[0].cgtLiability,
    'higher inflation should reduce CGT via indexation');
});

test('pre-budget CGT on shares: 50% discount on nominal gain', () => {
  const rows = runScenario({ ...BASE, cgtRules: 'pre-budget' });
  near(rows[0].cgtLiability, 3000 * 0.5 * 0.345, 5);
});

test('with inflationRate=0: pre-budget CGT < post-budget CGT', () => {
  // Without indexation benefit, post-budget (full gain × 0.345) > pre-budget (half gain × 0.345)
  const rowsPre  = runScenario({ ...BASE, cgtRules: 'pre-budget',  inflationRate: 0 });
  const rowsPost = runScenario({ ...BASE, cgtRules: 'post-budget', inflationRate: 0 });
  assert.ok(rowsPre[0].cgtLiability < rowsPost[0].cgtLiability);
});

test('omitting inflationRate defaults to 2.5%', () => {
  const rowsDefault   = runScenario({ ...BASE, cgtRules: 'post-budget' });
  const rowsExplicit  = runScenario({ ...BASE, cgtRules: 'post-budget', inflationRate: 0.025 });
  near(rowsDefault[0].cgtLiability, rowsExplicit[0].cgtLiability, 0.01);
});

test('netWealthAfterCGT = netWealthRecycling − cgtLiability', () => {
  const rows = runScenario({ ...BASE, cgtRules: 'post-budget' });
  rows.forEach(r => {
    near(r.netWealthAfterCGT, r.netWealthRecycling - r.cgtLiability, 0.01);
  });
});

test('omitting cgtRules defaults to post-budget behaviour', () => {
  const rowsDefault  = runScenario(BASE);
  const rowsPostBudget = runScenario({ ...BASE, cgtRules: 'post-budget' });
  near(rowsDefault[0].cgtLiability, rowsPostBudget[0].cgtLiability, 0.01);
});

test('property tab: CGT based on full ipPrice growth, not equity-only investmentValue', () => {
  // inflationRate=0 to isolate the full-value mechanism
  // ipPrice=$600k growing at 5%/yr; after yr1: fullPropertyValue=630k; nominalGain=30k
  // cgtLiability = 30k × 0.345 ≈ 10350
  // Shares-only CGT would be: 100k×0.03=3k gain → 3k×0.345≈1035 (much smaller)
  const rows = runScenario({
    ...BASE, ipPrice: 600000, propertyType: 'established-new',
    investmentReturn: 0.09, dividendYield: 0.04,  // ipGrowthRate = 0.05
    cgtRules: 'post-budget', inflationRate: 0,
  });
  near(rows[0].cgtLiability, 30000 * 0.345, 50);
  assert.ok(rows[0].cgtLiability > 1035 * 5, 'property CGT should be much larger than equity-only CGT');
});

test('property tab CGT with 2.5% inflation: indexed gain reduces liability', () => {
  // indexedCostBase yr1 = 600k × 1.025 = 615k; fullPropertyValue = 630k; indexedGain = 15k
  // cgtLiability = 15k × 0.345 ≈ 5175
  const rows = runScenario({
    ...BASE, ipPrice: 600000, propertyType: 'established-new',
    investmentReturn: 0.09, dividendYield: 0.04,
    cgtRules: 'post-budget', inflationRate: 0.025,
  });
  near(rows[0].cgtLiability, 15000 * 0.345, 50);
});

// ── Fair comparison (2026-11-28) ─────────────────────────────────────────────

test('offset mode: the baseline keeps the offset cash and its interest saving', () => {
  const off = runScenario({ ...BASE, mode: 'offset' });
  const stk = runScenario({ ...BASE, mode: 'stocks' });
  // Offset: the cash pays the home loan down and is borrowed back. Shares: a second loan, the home loan stays whole.
  assert.ok(off[0].nonDeductibleBalance < stk[0].nonDeductibleBalance - 99000, 'offset cash pays the home loan down');
  near(off[0].deductibleBalance, stk[0].deductibleBalance, 0.01);
  assert.ok(off[0].netWealthBaseline > stk[0].netWealthBaseline + 99000, 'offset cash counted from year 1');
  assert.ok(off[19].baselineBalance < stk[19].baselineBalance, 'offset cuts the baseline loan faster');
  assert.ok(off[0].netWealthRecycling - off[0].netWealthBaseline < 15000, 'no instant $100k "gain"');
});

test('salary top-ups: the baseline pays the same extra money off its home loan', () => {
  const rows = runScenario({ ...BASE, mode: 'stocks', investmentLoanTerm: 30 });
  assert.ok(rows[0].netCashFlow < 0, 'negatively geared in year 1');
  near(rows[0].salaryTopUp, -rows[0].netCashFlow, 0.01);
  // baseline balance falls by its scheduled principal plus the top-up
  const sched = BASE.monthlyRepayment * 12 - 600000 * 0.06;
  near(rows[0].baselineBalance, 600000 - sched - rows[0].salaryTopUp, 1);
});

test('property mode models the whole property: rent, loan and value on the purchase price', () => {
  const rows = runScenario({ ...PROP, stampDuty: 23400 });
  near(rows[0].investmentValue, 630000, 1);
  near(rows[0].investmentIncome, 630000 * 0.04, 1);
  near(rows[0].deductibleInterest, (600000 + 23400) * 0.06, 1);
  // property value less the whole investment loan and the home loan
  near(rows[0].netWealthRecycling, 630000 - rows[0].deductibleBalance - rows[0].nonDeductibleBalance, 0.01);
});

test('established-new property: quarantined losses carry forward and reduce the CGT', () => {
  const rows = runScenario({ ...PROP, propertyType: 'established-new', inflationRate: 0 });
  assert.equal(rows[0].quarantinedLoss, 0);
  assert.ok(rows[1].quarantinedLoss > 0);
  assert.ok(rows[2].quarantinedLoss > rows[1].quarantinedLoss);
  const noLoss = runScenario({ ...PROP, propertyType: 'established-new', inflationRate: 0, investmentRate: 0.01 });
  // year 6: losses still carried forward reduce the gain; by year 16 later rent has used them all up
  assert.ok(rows[5].cgtLiability < noLoss[5].cgtLiability, 'leftover losses reduce the taxable gain');
  assert.equal(rows[19].quarantinedLoss, 0, 'used against later rent');
});

test('pre-budget comparison on a property: no quarantine, 50% discount', () => {
  const rows = runScenario({ ...PROP, propertyType: 'established-new', cgtRules: 'pre-budget' });
  assert.ok(rows.every(r => r.quarantinedLoss === 0));
  near(rows[0].cgtLiability, 30000 * 0.5 * BASE.taxRate, 1);
});

// ── Shares mode: the borrowed money is a SECOND loan (2026-12-18) ────────────
// Borrowing against the home to buy shares adds an investment loan; it pays none of the home loan off. Before this
// fix the recycler's home loan started at loanBalance − recycleAmount, an instant gain of the whole amount borrowed
// (recording 18 Dec: $221,594 ahead after year 1 on a $200,000 loan, $624,019 after 13 years).
const REC = { loanBalance: 800000, interestRate: 0.0629, investmentRate: 0.0613, investmentLoanTerm: 30,
  monthlyRepayment: 5297, taxRate: 0.47, investmentReturn: 0.09, dividendYield: 0.04, frankingPct: 0.7,
  years: 13, propertyValue: 1300000, cgtRules: 'post-budget', inflationRate: 0.03 };

test('shares mode: the home loan stays whole; the investment loan is added on top', () => {
  const rows = runScenario({ ...REC, mode: 'stocks', recycleAmount: 200000, releaseAmount: 200000 });
  const y1 = rows[0];
  // both sides pay the same scheduled repayment on the same $800,000; the recycler adds any surplus income
  assert.ok(y1.nonDeductibleBalance > 780000, `home loan after year 1 ${y1.nonDeductibleBalance.toFixed(0)}`);
  near(y1.deductibleBalance, 200000, 5000);
  // year-1 gap is what the shares did in one year, not the amount borrowed
  const gap1 = y1.netWealthRecycling - y1.netWealthBaseline;
  assert.ok(Math.abs(gap1) < 25000, `year-1 gap ${gap1.toFixed(0)}`);
});

test('shares mode borrowing more than the home loan owes is allowed (no cap at the loan balance)', () => {
  const rows = runScenario({ ...REC, loanBalance: 100000, monthlyRepayment: 800, mode: 'stocks',
    recycleAmount: 200000, releaseAmount: 200000, years: 1 });
  near(rows[0].deductibleBalance, 200000, 5000);
});

// Peer review 2026-12-18 follow-ups
test('shares mode: refinancing costs are borrowed too -- the loan is the gross amount, the shares the net', () => {
  const rows = runScenario({ ...REC, mode: 'stocks', recycleAmount: 190000, releaseAmount: 200000, years: 1 });
  // year-1 loan = $200,000 less one year of principal on a 30-year P&I loan at 6.13%
  assert.ok(rows[0].deductibleBalance > 197000, `investment loan ${rows[0].deductibleBalance.toFixed(0)}`);
  near(rows[0].investmentValue, 190000 * (1 + 0.09 - 0.04), 1);
});

test('no refinancing costs: offset and shares give the same gain (same total debt either way)', () => {
  const g = rows => rows[12].netWealthRecycling - rows[12].netWealthBaseline;
  const off = runScenario({ ...REC, mode: 'offset', recycleAmount: 200000 });
  const stk = runScenario({ ...REC, mode: 'stocks', recycleAmount: 200000, releaseAmount: 200000 });
  near(g(off), g(stk), 1);
});

test('shares mode at the full home loan amount keeps the home loan whole', () => {
  const rows = runScenario({ ...REC, mode: 'stocks', recycleAmount: 800000, releaseAmount: 800000, years: 1 });
  assert.ok(rows[0].nonDeductibleBalance > 780000);
});

test('a term of 0 or less is never a free loan: interest is still charged', () => {
  for (const investmentLoanTerm of [0, -5]) {
    const rows = runScenario({ ...REC, mode: 'stocks', recycleAmount: 200000, releaseAmount: 200000, investmentLoanTerm, years: 2 });
    near(rows[0].deductibleInterest, 200000 * 0.0613, 1);
    near(rows[0].investmentLoanMonthlyRepayment * 12, 200000 * 0.0613, 1);   // interest-only, never 0
  }
});
