// Year-by-year debt recycling projection engine. Pure — no DOM.
//
// Fair-comparison rules (2026-11-28):
//   • Same money on both sides. When recycling costs more than it brings in (negatively geared), the shortfall
//     comes from salary; the "don't recycle" baseline gets that same salary money as extra home-loan repayments.
//   • Offset mode: without recycling the cash stays in the offset — it cuts the home loan's interest and is still
//     the household's money, so the baseline keeps both. The offset cash pays the home loan down; the same amount is
//     borrowed back as the investment loan.
//   • Shares mode (2026-12-18): money borrowed against the home is a SECOND loan, the investment loan. It pays none
//     of the home loan off, so both sides start with the whole home loan (it used to start at loanBalance −
//     recycleAmount: an instant "gain" of everything borrowed), and the amount is not capped at the home loan.
//   • Property mode models the whole property: the released equity pays the deposit and stamp duty, an investment
//     loan covers the rest, rent and costs are on the property's value, and CGT is on the property's own gain.
//   • Established property bought after 12 May 2026: losses above the rent are quarantined from year 2 (1 July
//     2027) and carried forward against later rent, then against the capital gain on sale.
//
// inputs:
//   mode                - 'offset' | 'stocks' | 'property' (default: 'property' when ipPrice > 0, else 'stocks')
//   loanBalance         - current home loan balance
//   interestRate        - home loan annual rate (e.g. 0.06)
//   monthlyRepayment    - scheduled monthly repayment on the home loan
//   recycleAmount       - offset/stocks: amount invested (offset balance, or equity released less refinancing costs)
//   releaseAmount       - equity released (stocks/property); LVR check; stocks: the investment loan (gross, so
//                         refinancing costs are borrowed too -- their 5-year tax deduction is not modelled)
//   propertyValue       - home value, for the LVR check
//   investmentRate      - investment loan annual rate (default interestRate)
//   investmentLoanTerm  - investment loan term in years (P&I); null, 0 or less = interest-only (the page clamps 1-40)
//   taxRate             - marginal tax rate (e.g. 0.32)
//   investmentReturn    - shares: total annual return (e.g. 0.07)
//   dividendYield       - shares: part of the return paid as dividends (e.g. 0.04)
//   frankingPct         - shares: fraction of dividends franked (0–1)
//   cgtRules            - shares: 'post-budget' (indexation + 30% minimum, default) | 'pre-budget' (50% discount)
//   ipPrice             - property: purchase price
//   stampDuty           - property: stamp duty paid from the released equity
//   rentalYield         - property: gross rent as a fraction of the property's value (default dividendYield)
//   ipGrowthRate        - property: annual capital growth (default investmentReturn − dividendYield)
//   maintenanceCost     - property: annual costs in today's dollars (rates, insurance, repairs), deductible;
//                         grows with the property's value
//   propertyType        - property: 'existing' (bought before 12 May 2026: split CGT rule, full negative gearing)
//                         | 'new-build' (full negative gearing, lower of the two CGT methods)
//                         | 'established-new' (losses quarantined from year 2, indexation + 30% minimum)
//   negativeGearingRestricted - legacy flag; same as propertyType 'established-new'
//   inflationRate       - for CGT indexation (default 0.025)
//   years               - projection length

const CGT_TRANSITION_YEARS  = 0.6;    // ~now (late 2026) to 1 July 2027, for the pre-12-May-2026 split rule

function _pmt(principal, annualRate, termYears) {
  if (principal <= 0 || termYears <= 0) return 0;
  if (annualRate === 0) return principal / (termYears * 12);
  const m = annualRate / 12;
  const n = termYears * 12;
  return principal * m * Math.pow(1 + m, n) / (Math.pow(1 + m, n) - 1);
}

function _cgtOld(costBase, salePrice, rate) {
  return Math.max(salePrice - costBase, 0) * 0.5 * rate;
}
function _cgtNew(costBase, salePrice, rate, inflation, years) {
  return Math.max(salePrice - costBase * Math.pow(1 + inflation, years), 0) * Math.max(0.30, rate);
}
// Bought before 12 May 2026, sold after 1 July 2027: 50% discount on the gain to the transition, indexation after.
function _cgtSplit(costBase, salePrice, rate, inflation, years, growth) {
  if (years <= CGT_TRANSITION_YEARS) return _cgtOld(costBase, salePrice, rate);
  const atTransition = costBase * Math.pow(1 + growth, CGT_TRANSITION_YEARS);
  const pre  = Math.max(atTransition - costBase, 0) * 0.5 * rate;
  const post = Math.max(salePrice - atTransition * Math.pow(1 + inflation, years - CGT_TRANSITION_YEARS), 0)
    * Math.max(0.30, rate);
  return pre + post;
}

function runScenario(inputs) {
  const {
    loanBalance,
    interestRate,
    monthlyRepayment,
    taxRate,
    years,
    propertyValue = 0,
    releaseAmount = 0,
  } = inputs;

  const ipPrice   = inputs.ipPrice ?? 0;
  const mode      = inputs.mode ?? (ipPrice > 0 ? 'property' : 'stocks');
  const isProperty = mode === 'property' && ipPrice > 0;

  const investmentRate     = inputs.investmentRate     ?? interestRate;
  const investmentLoanTerm = inputs.investmentLoanTerm ?? null;
  const investmentReturn   = inputs.investmentReturn   ?? 0;
  const dividendYield      = inputs.dividendYield      ?? 0;
  const frankingPct        = inputs.frankingPct        ?? 0;
  const cgtRules           = inputs.cgtRules           ?? 'post-budget';
  const inflationRate      = inputs.inflationRate      ?? 0.025;
  const maintenanceToday   = inputs.maintenanceCost    ?? 0;
  const stampDuty          = inputs.stampDuty          ?? 0;
  const rentalYield        = inputs.rentalYield        ?? dividendYield;
  const ipGrowthRate       = inputs.ipGrowthRate       ?? (investmentReturn - dividendYield);
  const propertyType       = inputs.propertyType
    ?? (inputs.negativeGearingRestricted ? 'established-new' : 'existing');
  // cgtRules 'pre-budget' on a property = the "without budget changes" comparison: no quarantine, 50% discount.
  const preRules           = cgtRules === 'pre-budget';
  const quarantine         = isProperty && propertyType === 'established-new' && !preRules;

  // Offset: can't recycle more than the home loan (the offset cash pays it down). Shares: a separate loan of the
  // amount borrowed. Property: the released equity funds the deposit and stamp duty; the investment loan covers the
  // rest, so the deductible debt is the whole price plus stamp duty.
  const isOffset = mode === 'offset';
  let recycleAmount, startDeductible;
  if (isProperty) {
    recycleAmount = 0;
    startDeductible = ipPrice + stampDuty;
  } else if (isOffset) {
    recycleAmount = Math.min(inputs.recycleAmount ?? 0, loanBalance);
    startDeductible = recycleAmount;
  } else {
    recycleAmount = Math.max(inputs.recycleAmount ?? 0, 0);
    startDeductible = Math.max(releaseAmount || 0, recycleAmount);   // the whole amount borrowed, costs included
  }

  const annualInvRepayment = investmentLoanTerm > 0
    ? _pmt(startDeductible, investmentRate, investmentLoanTerm) * 12
    : null;

  const lvrWarning = propertyValue > 0
    ? (loanBalance / propertyValue) + (releaseAmount / propertyValue) > 0.80
    : false;

  // Recycling side
  let nonDeductible   = isOffset ? loanBalance - recycleAmount : loanBalance;
  let deductible      = startDeductible;
  let investmentValue = isProperty ? ipPrice : recycleAmount;
  let recyclerCash    = 0;        // spare cash once the home loan is gone
  let quarantined     = 0;        // carried-forward rental losses (established-new)

  // Baseline ("don't recycle"): offset mode keeps the cash in the offset
  const baselineOffset = isOffset ? recycleAmount : 0;
  let baselineBalance  = loanBalance;
  let baselineCash     = 0;       // salary top-ups once the baseline home loan is gone

  const annualRepayment = monthlyRepayment * 12;
  const result = [];

  for (let y = 1; y <= years; y++) {
    const deductibleInterest = deductible * investmentRate;
    const invRepayment = annualInvRepayment ?? deductibleInterest;   // interest-only when no term

    let income, netIncomeAfterTax, taxSaving, maintenance = 0;
    if (isProperty) {
      investmentValue *= (1 + ipGrowthRate);
      const rent = investmentValue * rentalYield;
      maintenance = maintenanceToday * Math.pow(1 + ipGrowthRate, y);
      let net = rent - deductibleInterest - maintenance;              // taxable rental result
      if (quarantine && y >= 2) {
        if (net < 0) { quarantined += -net; net = 0; }
        else if (quarantined > 0) { const used = Math.min(quarantined, net); quarantined -= used; net -= used; }
      }
      const tax = net * taxRate;                                      // negative = refund against salary
      income = rent;
      netIncomeAfterTax = rent - tax;
      taxSaving = Math.max(0, rent - net) * taxRate;                  // deductions actually claimed this year × rate
    } else {
      // Shares: dividends paid out as cash (taxed, franking credits offset), growth stays in the shares.
      const gross = investmentValue * dividendYield;
      const credit = gross * frankingPct * (30 / 70);
      income = gross;
      netIncomeAfterTax = (gross + credit) * (1 - taxRate);
      taxSaving = deductibleInterest * taxRate;
      investmentValue += investmentValue * (investmentReturn - dividendYield);
    }

    // Shares: after-tax dividends + the interest deduction's tax saving − the loan repayment.
    // Property: rent after tax (a loss gives a refund) − the loan repayment − running costs.
    const netCashFlow = isProperty
      ? netIncomeAfterTax - invRepayment - maintenance
      : netIncomeAfterTax + taxSaving - invRepayment;
    const salaryTopUp = Math.max(-netCashFlow, 0);
    const surplus     = Math.max(netCashFlow, 0);

    if (annualInvRepayment !== null) {
      deductible = Math.max(deductible - Math.max(annualInvRepayment - deductibleInterest, 0), 0);
    }

    // Recycling home loan: scheduled P&I + any surplus; overflow once it's gone becomes cash
    const ndInterest = nonDeductible * interestRate;
    const ndPaid     = Math.max(annualRepayment - ndInterest, 0) + surplus;
    if (ndPaid > nonDeductible) { recyclerCash += ndPaid - nonDeductible; nonDeductible = 0; }
    else nonDeductible -= ndPaid;

    // Baseline home loan: same scheduled repayment, interest only on the part not covered by the offset,
    // plus the salary money the recycler had to put in this year
    const blInterest = Math.max(baselineBalance - baselineOffset, 0) * interestRate;
    const blPaid     = Math.max(annualRepayment - blInterest, 0) + salaryTopUp;
    if (blPaid > baselineBalance) { baselineCash += blPaid - baselineBalance; baselineBalance = 0; }
    else baselineBalance -= blPaid;

    // CGT if everything were sold this year
    let cgtLiability;
    if (isProperty) {
      const costBase = ipPrice + stampDuty;
      const sale = investmentValue - quarantined;                     // leftover losses reduce the gain
      if (preRules) cgtLiability = _cgtOld(costBase, sale, taxRate);
      else if (propertyType === 'existing') cgtLiability = _cgtSplit(costBase, sale, taxRate, inflationRate, y, ipGrowthRate);
      else if (propertyType === 'new-build') cgtLiability = Math.min(_cgtOld(costBase, sale, taxRate), _cgtNew(costBase, sale, taxRate, inflationRate, y));
      else cgtLiability = _cgtNew(costBase, sale, taxRate, inflationRate, y);
    } else if (cgtRules === 'pre-budget') {
      cgtLiability = _cgtOld(recycleAmount, investmentValue, taxRate);
    } else {
      cgtLiability = _cgtNew(recycleAmount, investmentValue, taxRate, inflationRate, y);
    }

    const netWealthRecycling = investmentValue + recyclerCash - nonDeductible - deductible;
    const netWealthBaseline  = baselineOffset + baselineCash - baselineBalance;

    result.push({
      year: y,
      nonDeductibleBalance: nonDeductible,
      deductibleBalance: deductible,
      totalLoanBalance: nonDeductible + deductible,
      baselineBalance,
      investmentValue,
      investmentIncome: income,
      deductibleInterest,
      taxSaving,
      netInterestCost: deductibleInterest * (1 - taxRate),
      netDividends: isProperty ? 0 : netIncomeAfterTax,
      netCashFlow,
      salaryTopUp,
      extraRepayment: surplus,
      quarantinedLoss: quarantined,
      recyclerCash,                                  // spare cash once the recycler's home loan is gone
      baselineAssets: baselineOffset + baselineCash, // what the "don't recycle" side owns besides the home
      investmentLoanMonthlyRepayment: invRepayment / 12,
      effectiveInvestmentRate: investmentRate * (1 - taxRate),
      netWealthRecycling,
      netWealthBaseline,
      cgtLiability,
      netWealthAfterCGT: netWealthRecycling - cgtLiability,
    });
  }

  result.lvrWarning = lvrWarning;
  return result;
}

if (typeof module !== 'undefined') module.exports = { runScenario };
