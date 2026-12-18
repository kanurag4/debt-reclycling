// Main UI logic — only file allowed to touch the DOM or localStorage.

const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

// Glossary term annotation — degrades to a plain escaped label if
// kv-glossary.js failed to load, so a missing script never breaks rendering.
const T = (key, label) => window.kvGlossary ? kvGlossary.term(key, label) : escapeHtml(label);

const STORAGE_KEY = 'debt_recycling_inputs';

const els = {
  tabs:               document.querySelectorAll('.tab-btn'),
  // home loan
  loanBalance:        $('loanBalance'),
  propertyValue:      $('propertyValue'),
  interestRate:       $('interestRate'),
  loanTerm:           $('loanTerm'),
  monthlyRepayment:   $('monthlyRepayment'),
  autoRepayTag:       $('autoRepayTag'),
  resetRepayBtn:      $('resetRepayBtn'),
  // offset
  offsetBalance:      $('offsetBalance'),
  // stocks
  equityRelease:      $('equityRelease'),
  refinancingCosts:   $('refinancingCosts'),
  // property
  equityReleaseP:     $('equityReleaseP'),
  ipPrice:            $('ipPrice'),
  rentalYield:        $('rentalYield'),
  ipGrowth:           $('ipGrowth'),
  stampDuty:          $('stampDuty'),
  autoStampTag:       $('autoStampTag'),
  resetStampBtn:      $('resetStampBtn'),
  netEquityDisplay:   $('netEquityDisplay'),
  maintenanceCost:    $('maintenanceCost'),
  autoMaintTag:       $('autoMaintTag'),
  resetMaintBtn:      $('resetMaintBtn'),
  maintPctDisplay:    $('maintPctDisplay'),
  // investment loan
  investmentRate:       $('investmentRate'),
  investmentLoanTerm:   $('investmentLoanTerm'),
  effectiveRateDisplay: $('effectiveRateDisplay'),
  invLoanRepayDisplay:  $('invLoanRepayDisplay'),
  // income
  income:             $('income'),
  taxRateOverride:    $('taxRateOverride'),
  taxRateDerived:     $('taxRateDerived'),
  // investment assumptions
  investmentReturn:   $('investmentReturn'),
  dividendYield:      $('dividendYield'),
  frankingPct:        $('frankingPct'),
  years:              $('years'),
  yearsLabel:         $('yearsLabel'),
  sensitivityCheck:   $('sensitivityCheck'),
  // property
  propertyState:      $('propertyState'),
  propertyType:       $('propertyType'),
  // investment assumptions (budget/CGT)
  cgtRules:           $('cgtRules'),
  inflationRate:      $('inflationRate'),
  // warnings
  lvrWarning:         $('lvr-warning'),
  repaymentWarning:   $('repayment-warning'),
  // buttons
  calculateBtn:       $('calculateBtn'),
  resetBtn:           $('resetBtn'),
  downloadPdfBtn:     $('downloadPdfBtn'),
  // results
  placeholder:        $('placeholder'),
  results:            $('results'),
  cardTaxSaving:      $('cardTaxSaving'),
  cardTotalTax:       $('cardTotalTax'),
  cardTotalTaxSub:    $('cardTotalTaxSub'),
  cardWealthGain:     $('cardWealthGain'),
  cardWealthSub:      $('cardWealthSub'),
  cardWealthGainCGT:      $('cardWealthGainCGT'),
  cardWealthCGTSub:       $('cardWealthCGTSub'),
  cardWealthPreBudget:    $('cardWealthPreBudget'),
  cardWealthPreBudgetSub: $('cardWealthPreBudgetSub'),
  verdict:                $('verdict'),
  outOfPocketNote:    $('outOfPocketNote'),
  yearTableBody:      $('yearTableBody'),
};

const FIELD_MAP = {
  loanBalance:  { param: 'b', profileKey: 'mortgageBalance' },
  interestRate: { param: 'r', profileKey: 'mortgageRate' },
  propertyState:{ param: 's', profileKey: 'state' },
};

let activeTab = 'offset';
let loanChart = null;
let wealthChart = null;
let repaymentManual = false;
let stampDutyManual = false;
let maintenanceCostManual = false;

const DEFAULTS = {
  loanBalance: 600000, propertyValue: 900000, interestRate: 6.0,
  loanTerm: 30, monthlyRepayment: 0,
  offsetBalance: 100000,
  equityRelease: 100000, refinancingCosts: 0,
  equityReleaseP: 100000, ipPrice: 600000, rentalYield: 4.0, ipGrowth: 5.0, stampDuty: 0,
  maintenanceCost: 0, maintenanceCostManual: false,
  propertyState: 'NSW', propertyType: 'established-new', cgtRules: 'post-budget', inflationRate: 2.5,
  investmentRate: 6.0, investmentLoanTerm: 30,
  income: 120000, taxRateOverride: '',
  investmentReturn: 7.0, dividendYield: 4.0, frankingPct: 0, years: 20,
  sensitivityCheck: false,
  tab: 'offset', repaymentManual: false, stampDutyManual: false,
};

// One-line explanation under the tabs (defined up here: switchTab() runs during page load)
const TAB_EXPLAINERS = {
  offset: 'You have cash in your offset account. Use it to pay down your home loan, then borrow the same amount back as a separate investment loan and buy shares. Interest on the investment loan is tax-deductible; interest on your home loan isn\'t.',
  stocks: 'Borrow against the equity in your home on a separate investment loan and buy shares or ETFs. The interest is tax-deductible, and dividends plus the tax saving go towards paying off your home loan faster.',
  property: 'Use the equity in your home for an investment property\'s deposit and stamp duty, and borrow the rest. Rent and tax savings help cover the loans, and the property\'s growth builds your wealth.',
};

// Simple layout presets (defined up here: onCalculate() runs during page load)
const SIMPLE_OUTLOOK = {
  shares:   { low: { ret: 5, div: 3.5 }, mid: { ret: 7, div: 4 }, high: { ret: 9, div: 4 } },  // total return, dividends %
  property: { low: 3, mid: 5, high: 7 },                                                       // capital growth %
};
const SIMPLE_AMOUNT_LABELS = {
  offset: 'How much is in your offset account?',
  stocks: 'How much would you borrow to invest?',
  property: "How much of your home's equity would you use? (deposit + stamp duty)",
};

const STAMP_DUTY_RATES = {
  NSW: 0.039, VIC: 0.055, QLD: 0.035, SA: 0.040,
  WA: 0.035, TAS: 0.035, ACT: 0.035, NT: 0.045,
};

// ── Money formatting ──────────────────────────────────────────────────────────

function parseMoney(el) {
  const raw = String(el.value).replace(/,/g, '').trim();
  if (/e/i.test(raw)) return 0;   // reject exponential notation (e.g. "1e6" → 1, not 1,000,000)
  return Math.round(parseFloat(raw)) || 0;
}

function formatMoneyVal(n) {
  const num = parseInt(String(n).replace(/,/g, ''), 10);
  return isNaN(num) || num === 0 ? '' : num.toLocaleString('en-AU');
}

function formatMoneyInput(el) {
  const pos = el.selectionStart;
  const oldVal = el.value;
  const digitsBeforeCursor = (oldVal.slice(0, pos).match(/\d/g) || []).length;

  const raw = oldVal.replace(/[^\d]/g, '');
  if (!raw) { el.value = ''; return; }

  const formatted = Number(raw).toLocaleString('en-AU');
  el.value = formatted;

  // Restore cursor position relative to digit count
  let digitCount = 0;
  let newPos = formatted.length;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) digitCount++;
    if (digitCount === digitsBeforeCursor) { newPos = i + 1; break; }
  }
  el.setSelectionRange(newPos, newPos);
}

// ── Init ──────────────────────────────────────────────────────────────────────

const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
let scenarioParamsApplied = false;
let initializing = true; // suppresses profile push from auto-calc functions during load
const hadSavedStateOnLoad = !!localStorage.getItem(STORAGE_KEY); // captured before loadFromStorage() writes it

// Tracks which shared-profile fields the user has genuinely edited in this
// session. Only touched fields are pushed to the shared profile in
// saveToStorage() — this prevents an untouched, still-at-default field (e.g.
// propertyState left at 'NSW') from clobbering a value another tool
// legitimately wrote to the shared profile. Set to true only inside real
// user-input event handlers below — never during loadFromStorage,
// applyScenarioParams, or applyProfilePrefill, which apply values
// programmatically rather than via genuine user interaction.
const touchedProfileFields = { mortgageBalance: false, mortgageRate: false, state: false };

loadFromStorage();
applyScenarioParams();
applyProfilePrefill();
initializing = false;
updateTaxRateDisplay();
updateEffectiveRate();
updateInvLoanRepay();
updateYearsLabel();
bindEvents();
if (!isNative) {
  bindCopyLinkButton();
} else {
  const copyLinkBtn = document.getElementById('copyLinkBtn');
  if (copyLinkBtn) copyLinkBtn.style.display = 'none';
}
// Results show straight away and follow every change (2026-11-28); the Calculate button still works.
updateTabExplainer();
initSimple();
onCalculate(true);

// ── Cross-tool scenario links & profile pre-fill ───────────────────────────────

function applyScenarioParams() {
  if (isNative || !window.kvScenario) return;
  const params = window.kvScenario.readParams(FIELD_MAP);
  if (Object.keys(params).length === 0) return;
  if (params.loanBalance)   els.loanBalance.value   = formatMoneyVal(params.loanBalance);
  if (params.interestRate)  els.interestRate.value  = params.interestRate;
  if (params.propertyState) els.propertyState.value = params.propertyState;
  if (params.loanBalance || params.interestRate) autoCalcRepayment();
  if (params.propertyState && !stampDutyManual) autoCalcStampDuty();
  scenarioParamsApplied = true;
}

function applyProfilePrefill() {
  if (isNative || !window.kvScenario || scenarioParamsApplied) return;
  if (hadSavedStateOnLoad) return; // tool's own saved value always wins
  const profile = window.kvScenario.getProfile();
  let prefilled = false;
  if (profile.fields.mortgageBalance) {
    els.loanBalance.value = formatMoneyVal(profile.fields.mortgageBalance);
    prefilled = true;
  }
  if (profile.fields.mortgageRate) {
    els.interestRate.value = String(profile.fields.mortgageRate);
    prefilled = true;
  }
  if (profile.fields.state) {
    els.propertyState.value = profile.fields.state;
    prefilled = true;
  }
  if (prefilled) {
    if (!repaymentManual) autoCalcRepayment();
    if (!stampDutyManual) autoCalcStampDuty();
    showPrefillChip();
  }
}

function showPrefillChip() {
  const chip = document.createElement('div');
  chip.className = 'kv-prefill-chip';
  chip.innerHTML = 'Pre-filled from your other tools · <button type="button" id="clearPrefillBtn">clear</button>';
  els.loanBalance.parentElement.insertAdjacentElement('afterend', chip);
  document.getElementById('clearPrefillBtn').addEventListener('click', function () {
    els.loanBalance.value   = formatMoneyVal(DEFAULTS.loanBalance);
    els.interestRate.value  = DEFAULTS.interestRate;
    els.propertyState.value = DEFAULTS.propertyState;
    chip.remove();
    // autoCalcRepayment/autoCalcStampDuty call saveToStorage() internally, which
    // would push these hardcoded defaults into the shared profile — suppress that.
    initializing = true;
    if (!repaymentManual) autoCalcRepayment();
    if (!stampDutyManual) autoCalcStampDuty();
    initializing = false;
    saveLocalOnly();
  });
}

function bindCopyLinkButton() {
  const btn = document.getElementById('copyLinkBtn');
  if (!btn) return;
  btn.addEventListener('click', function () {
    const getValue = (inputId) => els[inputId] ? els[inputId].value : '';
    const link = window.kvScenario.buildLink(FIELD_MAP, getValue);
    navigator.clipboard.writeText(link).then(function () {
      btn.textContent = '✓ Copied!';
      btn.classList.add('copied');
      setTimeout(function () {
        btn.textContent = '🔗 Create link to share this scenario';
        btn.classList.remove('copied');
      }, 2000);
    });
  });
}

// ── Events ───────────────────────────────────────────────────────────────────

function bindEvents() {
  els.tabs.forEach(btn => btn.addEventListener('click', () => { switchTab(btn.dataset.tab); saveToStorage(); }));

  // Money input formatting
  document.querySelectorAll('.money-input').forEach(el => {
    el.addEventListener('input', () => formatMoneyInput(el));
  });

  // Auto-repayment
  els.loanBalance.addEventListener('input', () => { touchedProfileFields.mortgageBalance = true; onLoanDetailsChange(); });
  els.interestRate.addEventListener('input', () => { touchedProfileFields.mortgageRate = true; onLoanDetailsChange(); });
  els.loanTerm.addEventListener('input', onLoanDetailsChange);
  els.monthlyRepayment.addEventListener('input', onRepaymentManualEdit);
  els.resetRepayBtn.addEventListener('click', onResetRepayment);

  // Auto stamp duty + auto maintenance
  els.ipPrice.addEventListener('input', onIpPriceChange);
  els.stampDuty.addEventListener('input', onStampDutyManualEdit);
  els.resetStampBtn.addEventListener('click', onResetStampDuty);
  els.propertyState.addEventListener('change', () => {
    touchedProfileFields.state = true;
    if (!stampDutyManual) autoCalcStampDuty();
    saveToStorage();
  });
  els.maintenanceCost.addEventListener('input', onMaintenanceCostManualEdit);
  els.resetMaintBtn.addEventListener('click', onResetMaintenanceCost);

  // Effective rate + monthly cost
  els.income.addEventListener('input', () => { updateTaxRateDisplay(); updateEffectiveRate(); });
  els.taxRateOverride.addEventListener('input', updateEffectiveRate);
  els.investmentRate.addEventListener('input', () => { updateEffectiveRate(); updateInvLoanRepay(); });
  els.investmentLoanTerm.addEventListener('input', updateInvLoanRepay);
  els.offsetBalance.addEventListener('input', updateInvLoanRepay);
  els.equityRelease.addEventListener('input', updateInvLoanRepay);
  els.equityReleaseP.addEventListener('input', () => { updateInvLoanRepay(); updateNetEquity(); });
  els.stampDuty.addEventListener('input', () => { updateInvLoanRepay(); updateNetEquity(); });

  els.years.addEventListener('input', updateYearsLabel);
  els.calculateBtn.addEventListener('click', () => onCalculate());
  const inputPanel = document.querySelector('.input-panel');
  if (inputPanel) {
    ['input', 'change'].forEach(type => inputPanel.addEventListener(type, scheduleLiveCalc));
    // Reset buttons (repayment, stamp duty, maintenance) change values without an input event.
    inputPanel.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b && b !== els.calculateBtn) scheduleLiveCalc();
    });
  }
  els.resetBtn.addEventListener('click', onReset);
  els.downloadPdfBtn.addEventListener('click', () => window.print());

  // Resize charts when year table opens — prevents Chart.js overdrawing on layout shift
  $('yearDetails').addEventListener('toggle', () => {
    if (loanChart)   loanChart.resize();
    if (wealthChart) wealthChart.resize();
  });

  document.querySelectorAll('input, select').forEach(el => el.addEventListener('change', saveToStorage));
}

function switchTab(tab) {
  activeTab = tab;
  els.tabs.forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
  document.querySelectorAll('.strategy-fields').forEach(el => el.classList.remove('active'));
  $(`fields-${tab}`).classList.add('active');
  $('inv-stocks-fields').style.display = tab === 'property' ? 'none' : '';
  const cgtField = $('cgtRulesField');
  if (cgtField) cgtField.style.display = tab === 'property' ? 'none' : '';
  updateInvLoanRepay();
  updateTabExplainer();
  scheduleLiveCalc();
}

function updateTabExplainer() {
  const el = $('tabExplainer');
  if (el) el.textContent = TAB_EXPLAINERS[activeTab] || '';
}

// ── Auto-repayment ─────────────────────────────────────────────────────────────

function onLoanDetailsChange() {
  if (!repaymentManual) autoCalcRepayment();
}

function autoCalcRepayment() {
  const balance = parseMoney(els.loanBalance);
  const rate    = (parseFloat(els.interestRate.value) || 0) / 100;
  const term    = parseInt(els.loanTerm.value) || 30;
  if (balance > 0 && rate > 0 && term > 0) {
    els.monthlyRepayment.value = formatMoneyVal(Math.round(monthlyPayment(balance, rate, term)));
  }
  els.autoRepayTag.classList.remove('hidden');
  saveToStorage();
}

function onRepaymentManualEdit() {
  repaymentManual = true;
  els.autoRepayTag.classList.add('hidden');
}

function onResetRepayment() {
  repaymentManual = false;
  autoCalcRepayment();
}

// ── Auto stamp duty ────────────────────────────────────────────────────────────

function onIpPriceChange() {
  if (!stampDutyManual) autoCalcStampDuty();
  if (!maintenanceCostManual) autoCalcMaintenance();
}

function autoCalcStampDuty() {
  const price = parseMoney(els.ipPrice);
  const rate  = STAMP_DUTY_RATES[els.propertyState.value] ?? 0.039;
  els.stampDuty.value = formatMoneyVal(Math.round(price * rate));
  els.autoStampTag.classList.remove('hidden');
  updateNetEquity();
  updateInvLoanRepay();
  saveToStorage();
}

function onStampDutyManualEdit() {
  stampDutyManual = true;
  els.autoStampTag.classList.add('hidden');
  updateNetEquity();
}

function onResetStampDuty() {
  stampDutyManual = false;
  autoCalcStampDuty();
}

// ── Auto maintenance cost ───────────────────────────────────────────────────────

function autoCalcMaintenance() {
  const price = parseMoney(els.ipPrice);
  els.maintenanceCost.value = price > 0 ? formatMoneyVal(Math.round(price * 0.01)) : '';
  els.autoMaintTag.classList.remove('hidden');
  updateMaintPctDisplay();
  saveToStorage();
}

function onMaintenanceCostManualEdit() {
  maintenanceCostManual = true;
  els.autoMaintTag.classList.add('hidden');
  updateMaintPctDisplay();
}

function onResetMaintenanceCost() {
  maintenanceCostManual = false;
  autoCalcMaintenance();
}

function updateMaintPctDisplay() {
  const price = parseMoney(els.ipPrice);
  const cost  = parseMoney(els.maintenanceCost);
  if (price > 0 && cost > 0) {
    const pct = (cost / price * 100).toFixed(1);
    els.maintPctDisplay.textContent = `${pct}% of purchase price / yr`;
  } else if (price > 0) {
    els.maintPctDisplay.textContent = '0% of purchase price';
  } else {
    els.maintPctDisplay.textContent = '—';
  }
}

function updateNetEquity() {
  const equity = parseMoney(els.equityReleaseP);
  const duty   = parseMoney(els.stampDuty);
  const net    = equity - duty;
  els.netEquityDisplay.textContent = net > 0
    ? `Net deposit after costs: ${formatCurrency(net)}`
    : net < 0
      ? 'Stamp duty exceeds equity released — increase equity or reduce costs'
      : 'Net deposit after costs: —';
  els.netEquityDisplay.style.color = net < 0 ? 'var(--kv-fail)' : '';
}

// ── Derived displays ──────────────────────────────────────────────────────────

function updateTaxRateDisplay() {
  if (!String(els.income.value).replace(/,/g, '').trim()) {
    els.taxRateDerived.innerHTML = T('marginal-tax-rate', 'Marginal rate') + ': —';
    return;
  }
  const rate = marginalRate(parseMoney(els.income));
  els.taxRateDerived.innerHTML = T('marginal-tax-rate', 'Marginal rate') + `: ${(rate * 100).toFixed(1)}%`;
}

function updateEffectiveRate() {
  const invRate = (parseFloat(els.investmentRate.value) || 0) / 100;
  const override = parseFloat(els.taxRateOverride.value);
  const taxRate = isFinite(override) && els.taxRateOverride.value !== ''
    ? override / 100
    : marginalRate(parseMoney(els.income));
  const effective = invRate * (1 - taxRate);
  els.effectiveRateDisplay.textContent = invRate > 0
    ? `Effective rate after tax: ${(effective * 100).toFixed(2)}% (saves ${((invRate - effective) * 100).toFixed(2)}% p.a.)`
    : 'Effective rate after tax: —';
}

function updateInvLoanRepay() {
  const rate = (parseFloat(els.investmentRate.value) || 0) / 100;
  const term = parseInt(els.investmentLoanTerm.value) || 30;

  let amount = 0;
  if (activeTab === 'offset')        amount = parseMoney(els.offsetBalance);
  else if (activeTab === 'stocks')   amount = parseMoney(els.equityRelease);
  else if (activeTab === 'property') amount = Math.max(parseMoney(els.equityReleaseP) - parseMoney(els.stampDuty), 0);

  if (amount <= 0 || rate <= 0) {
    els.invLoanRepayDisplay.textContent = 'Monthly interest (I/O): —';
    return;
  }

  const monthlyIO  = (amount * rate) / 12;
  const monthlyPI  = monthlyPayment(amount, rate, term);
  els.invLoanRepayDisplay.textContent =
    `Monthly interest (I/O): ${formatCurrency(monthlyIO)} | P&I over ${term} yrs: ${formatCurrency(monthlyPI)}`;
}

function updateYearsLabel() {
  els.yearsLabel.textContent = `${els.years.value} years`;
}

// ── Storage ───────────────────────────────────────────────────────────────────

function saveToStorage() {
  saveLocalOnly();

  if (window.kvScenario && !isNative && !initializing) {
    const profileUpdate = {};
    if (touchedProfileFields.mortgageBalance) profileUpdate.mortgageBalance = parseMoney(els.loanBalance);
    if (touchedProfileFields.mortgageRate)    profileUpdate.mortgageRate = parseFloat(els.interestRate.value) || undefined;
    if (touchedProfileFields.state)           profileUpdate.state = els.propertyState.value;
    if (Object.keys(profileUpdate).length > 0) {
      window.kvScenario.saveProfile(profileUpdate);
    }
  }
}

function saveLocalOnly() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    tab: activeTab, repaymentManual, stampDutyManual, maintenanceCostManual,
    loanBalance:      els.loanBalance.value,
    propertyValue:    els.propertyValue.value,
    interestRate:     els.interestRate.value,
    loanTerm:         els.loanTerm.value,
    monthlyRepayment: els.monthlyRepayment.value,
    offsetBalance:    els.offsetBalance.value,
    equityRelease:    els.equityRelease.value,
    refinancingCosts: els.refinancingCosts.value,
    equityReleaseP:   els.equityReleaseP.value,
    ipPrice:          els.ipPrice.value,
    rentalYield:      els.rentalYield.value,
    ipGrowth:         els.ipGrowth.value,
    stampDuty:        els.stampDuty.value,
    maintenanceCost:  els.maintenanceCost.value,
    propertyState:    els.propertyState.value,
    investmentRate:      els.investmentRate.value,
    investmentLoanTerm:  els.investmentLoanTerm.value,
    income:           els.income.value,
    taxRateOverride:  els.taxRateOverride.value,
    investmentReturn: els.investmentReturn.value,
    dividendYield:    els.dividendYield.value,
    frankingPct:      els.frankingPct.value,
    years:            els.years.value,
    sensitivityCheck: els.sensitivityCheck.checked,
    propertyType:  els.propertyType.value,
    cgtRules:      els.cgtRules.value,
    inflationRate: els.inflationRate.value,
  }));
}

function loadFromStorage() {
  let data = {};
  try { data = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch {}
  const d = Object.assign({}, DEFAULTS, data);

  repaymentManual = !!d.repaymentManual;
  stampDutyManual = !!d.stampDutyManual;
  maintenanceCostManual = !!d.maintenanceCostManual;

  // Money fields (formatted with commas)
  els.loanBalance.value      = formatMoneyVal(d.loanBalance);
  els.propertyValue.value    = formatMoneyVal(d.propertyValue);
  els.monthlyRepayment.value = formatMoneyVal(d.monthlyRepayment);
  els.offsetBalance.value    = formatMoneyVal(d.offsetBalance);
  els.equityRelease.value    = formatMoneyVal(d.equityRelease);
  els.refinancingCosts.value = formatMoneyVal(d.refinancingCosts);
  els.equityReleaseP.value   = formatMoneyVal(d.equityReleaseP);
  els.ipPrice.value          = formatMoneyVal(d.ipPrice);
  els.stampDuty.value        = formatMoneyVal(d.stampDuty);
  els.maintenanceCost.value  = formatMoneyVal(d.maintenanceCost);
  els.income.value           = formatMoneyVal(d.income);

  // Non-money fields
  els.interestRate.value      = d.interestRate;
  els.loanTerm.value          = d.loanTerm;
  els.rentalYield.value       = d.rentalYield;
  els.ipGrowth.value          = d.ipGrowth;
  els.investmentRate.value    = d.investmentRate;
  els.investmentLoanTerm.value = d.investmentLoanTerm;
  els.taxRateOverride.value   = d.taxRateOverride;
  els.investmentReturn.value  = d.investmentReturn;
  els.dividendYield.value     = d.dividendYield;
  els.frankingPct.value          = d.frankingPct ?? 0;
  els.propertyState.value        = d.propertyState || 'NSW';
  els.propertyType.value         = d.propertyType   || DEFAULTS.propertyType;
  els.cgtRules.value             = d.cgtRules        || 'post-budget';
  els.inflationRate.value        = d.inflationRate   ?? 2.5;
  els.years.value                = d.years;
  els.sensitivityCheck.checked   = !!d.sensitivityCheck;

  els.autoRepayTag.classList.toggle('hidden', repaymentManual);
  els.autoStampTag.classList.toggle('hidden', stampDutyManual);
  els.autoMaintTag.classList.toggle('hidden', maintenanceCostManual);

  if (!repaymentManual) autoCalcRepayment();
  if (!stampDutyManual) autoCalcStampDuty();
  if (!maintenanceCostManual) autoCalcMaintenance(); else updateMaintPctDisplay();

  updateNetEquity();
  switchTab(d.tab || 'offset');
}

function onReset() {
  localStorage.removeItem(STORAGE_KEY);
  repaymentManual = false;
  stampDutyManual = false;

  els.loanBalance.value      = formatMoneyVal(DEFAULTS.loanBalance);
  els.propertyValue.value    = formatMoneyVal(DEFAULTS.propertyValue);
  els.monthlyRepayment.value = '';
  els.offsetBalance.value    = formatMoneyVal(DEFAULTS.offsetBalance);
  els.equityRelease.value    = formatMoneyVal(DEFAULTS.equityRelease);
  els.refinancingCosts.value = '';
  els.equityReleaseP.value   = formatMoneyVal(DEFAULTS.equityReleaseP);
  els.ipPrice.value          = formatMoneyVal(DEFAULTS.ipPrice);
  els.stampDuty.value        = '';
  els.maintenanceCost.value  = '';
  maintenanceCostManual      = false;
  els.income.value           = formatMoneyVal(DEFAULTS.income);

  els.interestRate.value       = DEFAULTS.interestRate;
  els.loanTerm.value           = DEFAULTS.loanTerm;
  els.rentalYield.value        = DEFAULTS.rentalYield;
  els.ipGrowth.value           = DEFAULTS.ipGrowth;
  els.investmentRate.value     = DEFAULTS.investmentRate;
  els.investmentLoanTerm.value = DEFAULTS.investmentLoanTerm;
  els.taxRateOverride.value    = '';
  els.investmentReturn.value   = DEFAULTS.investmentReturn;
  els.dividendYield.value      = DEFAULTS.dividendYield;
  els.frankingPct.value        = DEFAULTS.frankingPct;
  els.propertyState.value      = DEFAULTS.propertyState;
  els.propertyType.value       = DEFAULTS.propertyType;
  els.cgtRules.value           = DEFAULTS.cgtRules;
  els.inflationRate.value      = DEFAULTS.inflationRate;
  els.years.value              = DEFAULTS.years;

  els.autoRepayTag.classList.remove('hidden');
  els.autoStampTag.classList.remove('hidden');
  els.autoMaintTag.classList.remove('hidden');

  switchTab('offset');
  updateTaxRateDisplay();
  updateEffectiveRate();
  // autoCalcRepayment/autoCalcStampDuty/autoCalcMaintenance call saveToStorage()
  // internally, which would push these hardcoded defaults into the shared profile —
  // suppress that the same way onClearPrefill does.
  initializing = true;
  autoCalcRepayment();
  autoCalcStampDuty();
  autoCalcMaintenance();
  initializing = false;
  saveLocalOnly();
  updateInvLoanRepay();
  updateNetEquity();
  updateYearsLabel();
  scheduleLiveCalc();
}

// ── Calculate ─────────────────────────────────────────────────────────────────

// Live recalculation: any input, select, checkbox or button in the inputs panel re-runs it after a short pause,
// once the field's own handlers (comma formatting, auto repayment / stamp duty / maintenance) have run.
var liveCalcTimer = null; // var, not let: switchTab() runs during load, before this line executes
function scheduleLiveCalc() {
  clearTimeout(liveCalcTimer);
  liveCalcTimer = setTimeout(() => onCalculate(true), 300);
}

// Everything the engine needs, read from the form (shared by onCalculate and the simple view).
function buildScenarioInputs() {
  const loanBalance      = parseMoney(els.loanBalance);
  const propertyValue    = parseMoney(els.propertyValue);
  const interestRate     = (parseFloat(els.interestRate.value) || 0) / 100;
  const monthlyRepayment = parseMoney(els.monthlyRepayment);
  const income           = parseMoney(els.income);
  const years            = parseInt(els.years.value) || 20;
  const investmentRate   = Math.max(parseFloat(els.investmentRate.value) || 0, 0) / 100;

  let investmentReturn, dividendYield;
  if (activeTab === 'property') {
    dividendYield    = (parseFloat(els.rentalYield.value) || 0) / 100;
    investmentReturn = (parseFloat(els.ipGrowth.value)   || 0) / 100 + dividendYield;
  } else {
    investmentReturn = (parseFloat(els.investmentReturn.value) || 0) / 100;
    dividendYield    = (parseFloat(els.dividendYield.value)    || 0) / 100;
  }

  const override = parseFloat(els.taxRateOverride.value);
  const taxRate = isFinite(override) && els.taxRateOverride.value !== ''
    ? override / 100
    : marginalRate(income);

  let recycleAmount = 0;
  let releaseAmount = 0;

  if (activeTab === 'offset') {
    recycleAmount = parseMoney(els.offsetBalance);
  } else if (activeTab === 'stocks') {
    const equityGross = parseMoney(els.equityRelease);
    const refCosts    = parseMoney(els.refinancingCosts);
    recycleAmount = Math.max(equityGross - refCosts, 0);
    releaseAmount = equityGross;
  } else if (activeTab === 'property') {
    const equityGross = parseMoney(els.equityReleaseP);
    const stampDuty   = parseMoney(els.stampDuty);
    recycleAmount = Math.max(equityGross - stampDuty, 0);
    releaseAmount = equityGross;
  }

  // Repaid principal and interest over 1-40 whole years (owner, 2026-12-18): 0, negative or blank never means "free".
  const investmentLoanTerm = clampLoanTerm(els.investmentLoanTerm.value);

  const frankingPct = (parseFloat(els.frankingPct.value) || 0) / 100;
  const maintenanceCost = activeTab === 'property' ? parseMoney(els.maintenanceCost) : 0;

  const cgtRules     = activeTab === 'property' ? 'post-budget' : els.cgtRules.value;
  const ipPrice      = activeTab === 'property' ? parseMoney(els.ipPrice) : 0;
  const inflationRate = (parseFloat(els.inflationRate.value) || 0) / 100;

  // Property mode models the whole property (calc/recycling.js): the released equity pays the deposit + stamp duty
  // and an investment loan covers the rest; offset mode's baseline keeps the cash in the offset.
  const scenarioInputs = {
    mode: activeTab,
    loanBalance, interestRate, investmentRate, investmentLoanTerm,
    monthlyRepayment, recycleAmount,
    taxRate, investmentReturn, dividendYield, frankingPct, maintenanceCost,
    years, propertyValue, releaseAmount,
    cgtRules, ipPrice, inflationRate,
    stampDuty:    activeTab === 'property' ? parseMoney(els.stampDuty) : 0,
    propertyType: activeTab === 'property' ? els.propertyType.value : undefined,
  };
  return scenarioInputs;
}

// Investment loan term as the engine uses it: whole years, 1-40, blank or unreadable = 30.
function clampLoanTerm(v) {
  const n = Math.round(parseFloat(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), 40) : 30;
}

// silent = live update (typing, tab switch, page load): never scrolls the page.
function onCalculate(silent = false) {
  saveToStorage();

  const scenarioInputs = buildScenarioInputs();
  const { loanBalance, interestRate, monthlyRepayment, years, investmentReturn, propertyValue, releaseAmount } = scenarioInputs;

  const interestOnlyMin = (loanBalance * interestRate) / 12;
  els.repaymentWarning.style.display = monthlyRepayment < interestOnlyMin ? 'block' : 'none';

  const rows = runScenario(scenarioInputs);
  const rowsPreBudget = runScenario({ ...scenarioInputs, cgtRules: 'pre-budget', negativeGearingRestricted: false });

  let rowsHigh = null, rowsLow = null;
  if (els.sensitivityCheck.checked) {
    rowsHigh = runScenario({ ...scenarioInputs, investmentReturn: investmentReturn + 0.02 });
    rowsLow  = runScenario({ ...scenarioInputs, investmentReturn: Math.max(investmentReturn - 0.02, 0) });
  }

  const totalTaxSaved = rows.reduce((sum, r) => sum + r.taxSaving, 0);

  if (rows.lvrWarning) {
    const lvr = ((loanBalance + releaseAmount) / propertyValue * 100).toFixed(1);
    els.lvrWarning.style.display = 'block';
    els.lvrWarning.innerHTML = T('lvr', 'LVR') + ` after release: ${lvr}% — exceeds 80%. Lenders may require ` + T('lmi', 'LMI') + ' or decline.';
  } else {
    els.lvrWarning.style.display = 'none';
  }

  renderSimple(scenarioInputs, rows);   // first: a chart error in the full results must not blank the answer
  renderResults(rows, years, { totalTaxSaved, rowsHigh, rowsLow, rowsPreBudget });
  if (!silent) els.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── Simple layout (2026-11-28) ────────────────────────────────────────────────
// Three plain steps at the top of the page, each a front-end for the real fields in "Fine-tune" (kv-simple.js links
// them), and one answer drawn from the same engine run as the full results.
function setFieldValue(el, v) {
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function simpleAmountField() {
  return activeTab === 'offset' ? els.offsetBalance : activeTab === 'stocks' ? els.equityRelease : els.equityReleaseP;
}
function simpleOutlookKey() {
  if (activeTab === 'property') {
    const g = parseFloat(els.ipGrowth.value);
    return Object.keys(SIMPLE_OUTLOOK.property).find(k => SIMPLE_OUTLOOK.property[k] === g) || null;
  }
  const r = parseFloat(els.investmentReturn.value), d = parseFloat(els.dividendYield.value);
  return Object.keys(SIMPLE_OUTLOOK.shares).find(k => SIMPLE_OUTLOOK.shares[k].ret === r && SIMPLE_OUTLOOK.shares[k].div === d) || null;
}
function simpleWeeklyRent() {
  return Math.round(parseMoney(els.ipPrice) * (parseFloat(els.rentalYield.value) || 0) / 100 / 52);
}
function simpleSetRentYield() {
  const price = parseMoney(els.ipPrice);
  if (price > 0) setFieldValue(els.rentalYield, (kvSimple.toNum($('sRentWk').value) * 52 / price * 100).toFixed(2));
}

function initSimple() {
  if (!window.kvSimple || !$('simple')) return;
  const S = window.kvSimple;
  S.link($('sLoan'), els.loanBalance);
  S.link($('sRate'), els.interestRate, { kind: 'number', decimals: 2 });
  S.link($('sIncome'), els.income);
  S.link($('sPrice'), els.ipPrice);
  S.link($('sYears'), els.years, { kind: 'number', decimals: 0 });
  // The investment loan is a real loan: its own rate, repaid principal and interest over its own term (2026-12-18)
  S.link($('sInvRate'), els.investmentRate, { kind: 'number', decimals: 2, toReal: v => Math.max(v, 0) });
  S.link($('sInvTerm'), els.investmentLoanTerm, { kind: 'number', decimals: 0, toReal: clampLoanTerm });
  $('sPrice').addEventListener('input', simpleSetRentYield);   // keep the weekly rent, recompute the yield
  // Same parse as kvSimple.link: whole dollars, and an empty box changes nothing (blur puts the real value back)
  $('sRentWk').addEventListener('input', () => { if (S.moneyBox($('sRentWk')) !== null) simpleSetRentYield(); });
  $('sAmount').addEventListener('input', () => {
    const n = S.moneyBox($('sAmount'));
    if (n !== null) setFieldValue(simpleAmountField(), S.commas(n));
  });
  ['sRentWk', 'sAmount'].forEach(id => $(id).addEventListener('blur', scheduleLiveCalc));
  S.group($('sMode'), key => { switchTab(key); saveToStorage(); });
  S.group($('sOutlook'), key => {
    if (activeTab === 'property') setFieldValue(els.ipGrowth, SIMPLE_OUTLOOK.property[key]);
    else {
      setFieldValue(els.investmentReturn, SIMPLE_OUTLOOK.shares[key].ret);
      setFieldValue(els.dividendYield, SIMPLE_OUTLOOK.shares[key].div);
    }
  });
  S.group($('sPropType'), key => setFieldValue(els.propertyType, key));
}

function renderSimple(inp, rows) {
  if (!window.kvSimple || !$('simple') || !rows.length) return;
  const S = window.kvSimple, money = S.money;
  const isProp = activeTab === 'property';
  const last = rows[rows.length - 1], n = rows.length;

  // Keep the steps in step with the real fields (edits under Fine-tune, saved values, reset)
  S.syncAll();
  const keep = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  keep('sAmount', parseMoney(simpleAmountField()) ? S.commas(parseMoney(simpleAmountField())) : '');
  keep('sRentWk', simpleWeeklyRent() ? S.commas(simpleWeeklyRent()) : '');
  S.press($('sMode'), activeTab);
  $('sPropQs').hidden = !isProp;
  $('sAmountLabel').textContent = SIMPLE_AMOUNT_LABELS[activeTab];
  const okey = simpleOutlookKey();
  S.press($('sOutlook'), okey);
  $('sCustom').hidden = !!okey;
  S.press($('sPropType'), els.propertyType.value);
  $('sOutlook').querySelectorAll('[data-key]').forEach(b => {
    b.querySelector('small').textContent = isProp
      ? `property grows ${SIMPLE_OUTLOOK.property[b.dataset.key]}% a year`
      : `shares return ${SIMPLE_OUTLOOK.shares[b.dataset.key].ret}% a year`;
  });
  $('sYearsTxt').textContent = `${n} years`;
  $('sRepayLine').innerHTML = `Your repayment: about <b>${money(inp.monthlyRepayment)} a month</b>` +
    (repaymentManual ? ' (the figure you set under Fine-tune).' : ` (worked out from a ${parseInt(els.loanTerm.value) || 30}-year loan; change it under Fine-tune).`);
  if (isProp) {
    const rentYr = inp.ipPrice * inp.dividendYield;
    const typeNote = els.propertyType.value === 'existing' ? ' Set under Fine-tune: a property you already owned before 12 May 2026.' : '';
    $('sPropLine').innerHTML = `That's about <b>${money(rentYr)} a year</b> in rent (${(inp.dividendYield * 100).toFixed(1)}% of the price). ` +
      `We've allowed ${money(inp.stampDuty)} stamp duty (${escapeHtml(els.propertyState.value)}) and ${money(inp.maintenanceCost)} a year for rates, insurance and repairs.${typeNote}`;
  }

  // The answer (RAG)
  const gain = last.netWealthRecycling - last.netWealthBaseline;
  const gainCgt = last.netWealthAfterCGT - last.netWealthBaseline;
  const monthlyTopUp = Math.max(0, -rows[0].netCashFlow) / 12;
  const topUpYears = rows.filter(r => r.netCashFlow < 0).length;
  // Green only when it is well ahead and still ahead after tax on selling; ahead before tax but behind after = amber.
  S.answer($('sAnswer'), {
    tone: gain <= 0 ? 'bad' : gainCgt <= 0 ? 'meh' : gain > 50000 ? 'good' : 'meh',
    eyebrow: `After ${n} years`,
    big: gain >= 0 ? `About ${money(gain)} better off` : `About ${money(gain)} worse off`,
    sub: gain < 0 ? 'than if you left things as they are, with these numbers.'
      : gainCgt > 0 ? `than if you left things as they are, and still about ${money(gainCgt)} ahead after tax if you sold everything then.`
      : `than if you left things as they are. But if you sold everything then, tax on the profit would leave you about ${money(gainCgt)} behind.`,
  });
  $('sCost').hidden = !(monthlyTopUp > 0);
  if (monthlyTopUp > 0) {
    $('sCostAmt').textContent = `${money(monthlyTopUp)} a month`;
    $('sCostTxt').textContent = `from your pay to start with. The investment doesn't cover its own loan at first${topUpYears < n ? `; this shrinks over about ${topUpYears} years` : ''}.`;
  }

  // With / without
  $('sBarsTitle').textContent = `Where you'd be in ${n} years`;
  S.bars($('sBars'), [
    { label: 'With debt recycling', value: last.netWealthRecycling, cls: '' },
    { label: 'Without', value: last.netWealthBaseline, cls: 'alt' },
  ]);
  const inv = isProp ? 'Rental property worth' : 'Shares worth';
  $('sBreakdown').innerHTML = `<p><b>With debt recycling:</b> ${inv} ${money(last.investmentValue)}${last.recyclerCash > 0 ? `, savings ${money(last.recyclerCash)}` : ''};
    you'd still owe ${money(last.nonDeductibleBalance)} on your home and ${money(last.deductibleBalance)} on the investment loan.</p>
    <p><b>Without:</b> you'd still owe ${money(last.baselineBalance)} on your home${last.baselineAssets > 0 ? ` and have ${money(last.baselineAssets)} in cash` : ''}.
    (This side also gets the same extra money from your pay, used to pay off the home loan.)</p>`;

  // When does it pay off
  const gaps = rows.map(r => r.netWealthRecycling - r.netWealthBaseline);
  S.timeline($('sTl'), gaps);
  $('sTlEnd').textContent = `Year ${n}`;
  const firstAhead = rows.findIndex(r => r.netWealthRecycling > r.netWealthBaseline);
  const stays = firstAhead >= 0 && gaps.slice(firstAhead).every(g => g > 0);
  $('sTlText').textContent = firstAhead === 0 && stays ? 'With these numbers it is ahead from the first year, and the lead grows over time.'
    : firstAhead > 0 && stays ? `With these numbers it's behind for the first ${firstAhead > 1 ? firstAhead + ' years' : 'year'}, then pulls ahead.`
    : firstAhead >= 0 ? 'With these numbers it moves between ahead and behind; check the bars.'
    : 'With these numbers it never pulls ahead.';

  // What could go wrong, with a real cautious-case number
  // The worse case is always worse than the user's own figures: 2 points lower, or the Cautious preset if that is lower.
  const growthNow = isProp ? inp.investmentReturn - inp.dividendYield : inp.investmentReturn;
  const worseRate = Math.max(0, Math.min(growthNow - 0.02, (isProp ? SIMPLE_OUTLOOK.property.low : SIMPLE_OUTLOOK.shares.low.ret) / 100));
  const low = isProp
    ? { ...inp, investmentReturn: worseRate + inp.dividendYield }
    : { ...inp, investmentReturn: worseRate, dividendYield: Math.min(inp.dividendYield, SIMPLE_OUTLOOK.shares.low.div / 100) };
  const bad = runScenario(low), badLast = bad[bad.length - 1];
  const badGain = badLast.netWealthRecycling - badLast.netWealthBaseline;
  const cautious = (badGain >= 0 ? `only ${money(badGain)} ahead` : `${money(badGain)} behind`) +
    ` (${isProp ? 'growth' : 'returns'} of ${+(worseRate * 100).toFixed(1)}% a year)`;
  // Stocks: the whole amount borrowed (recycleAmount is after refinancing costs)
  const debt = isProp ? inp.ipPrice + inp.stampDuty : activeTab === 'stocks' ? inp.releaseAmount : inp.recycleAmount;
  S.list($('sRisks'), [
    activeTab === 'offset'
      // Offset: the cash pays the home loan down and is borrowed back, so total debt doesn't change (peer review 2026-12-18)
      ? `<b>Your cash buffer goes.</b> You swap ${money(debt)} of offset cash for ${money(debt)} of investment debt. Your total debt doesn't fall, and that cash is no longer there for emergencies.`
      : `<b>You'd owe more for longer.</b> About ${money(debt)} of new investment debt, on top of your home loan.`,
    isProp
      ? `<b>Property can sit empty or fall in value.</b> In a worse case you'd end up ${cautious}.`
      : `<b>Shares go down as well as up</b>, sometimes 30% in a bad year. In a worse case you'd end up ${cautious}.`,
    monthlyTopUp > 0
      ? `<b>It needs money from your pay.</b> About ${money(monthlyTopUp)} a month at the start. If your income drops, you still have to find it.`
      : '<b>Interest rates can rise.</b> Higher rates make the investment loan cost more.',
    '<b>It only works if you stick with it.</b> Selling early, or in a bad year, can turn a gain into a loss.',
    '<b>Tax rules can change.</b> These numbers use the 2026–27 Budget rules as announced.',
  ]);
}

// ── Render ────────────────────────────────────────────────────────────────────

function populatePrintInputs() {
  const override = parseFloat(els.taxRateOverride.value);
  const taxRate = isFinite(override) && els.taxRateOverride.value !== ''
    ? override / 100
    : marginalRate(parseMoney(els.income));

  const tabLabel = {
    offset: 'Offset Strategy',
    stocks: 'Equity → Stocks/ETFs',
    property: 'Equity → Investment Property',
  }[activeTab];

  const pairs = [
    ['Strategy',          tabLabel],
    ['Loan Balance',      formatCurrency(parseMoney(els.loanBalance))],
    ['Property Value',    formatCurrency(parseMoney(els.propertyValue))],
    ['Home Loan Rate',    els.interestRate.value + '% p.a.'],
    ['Loan Term',         els.loanTerm.value + ' yrs'],
    ['Monthly Repayment', formatCurrency(parseMoney(els.monthlyRepayment))],
  ];

  if (activeTab === 'offset') {
    pairs.push(['Offset Balance', formatCurrency(parseMoney(els.offsetBalance))]);
  } else if (activeTab === 'stocks') {
    pairs.push(['Equity Release', formatCurrency(parseMoney(els.equityRelease))]);
    const ref = parseMoney(els.refinancingCosts);
    if (ref > 0) pairs.push(['Refinancing Costs', formatCurrency(ref)]);
  } else if (activeTab === 'property') {
    pairs.push(
      ['Equity Release',   formatCurrency(parseMoney(els.equityReleaseP))],
      ['IP Purchase Price', formatCurrency(parseMoney(els.ipPrice))],
      ['Rental Yield',     els.rentalYield.value + '% p.a.'],
      ['Capital Growth',   els.ipGrowth.value + '% p.a.'],
      ['State',            els.propertyState.value],
      ['Stamp Duty',       formatCurrency(parseMoney(els.stampDuty))],
      ['Annual Maintenance', formatCurrency(parseMoney(els.maintenanceCost))],
    );
  }

  pairs.push(
    ['Inv. Loan Rate', els.investmentRate.value + '% p.a.'],
    ['Inv. Loan Term', els.investmentLoanTerm.value + ' yrs'],
    ['Annual Income',  formatCurrency(parseMoney(els.income))],
    ['Tax Rate',       (taxRate * 100).toFixed(1) + '%'],
  );

  if (activeTab !== 'property') {
    pairs.push(
      ['Expected Return', els.investmentReturn.value + '% p.a.'],
      ['Dividend Yield',  els.dividendYield.value + '% p.a.'],
    );
    const franking = parseFloat(els.frankingPct.value) || 0;
    if (franking > 0) pairs.push(['Franking', franking + '% franked']);
  }

  pairs.push(['Projection', els.years.value + ' years']);

  $('printInputsGrid').innerHTML = pairs.map(([label, value]) =>
    `<div class="pi-row"><span class="pi-label">${label}</span><span class="pi-value">${value}</span></div>`
  ).join('');
}

function renderResults(rows, years, { totalTaxSaved, rowsHigh = null, rowsLow = null, rowsPreBudget = null }) {
  els.placeholder.style.display = 'none';
  els.results.style.display = 'flex';
  populatePrintInputs();

  const last  = rows[rows.length - 1];
  const first = rows[0];

  // Tax saving (year 1)
  els.cardTaxSaving.textContent = formatCurrency(first.taxSaving);

  // Total tax saved over projection
  els.cardTotalTax.textContent    = formatCurrency(totalTaxSaved);
  els.cardTotalTax.className      = 'card-value pass';
  els.cardTotalTaxSub.textContent = `over ${years} years`;

  // Wealth gain (pre-CGT)
  const wealthGain = last.netWealthRecycling - last.netWealthBaseline;
  els.cardWealthGain.textContent = formatCurrency(wealthGain);
  els.cardWealthGain.className   = `card-value ${wealthGain >= 0 ? 'pass' : 'fail'}`;
  els.cardWealthSub.textContent  = `after ${years} years`;

  // Wealth gain after CGT
  const wealthGainCGT = last.netWealthAfterCGT - last.netWealthBaseline;
  els.cardWealthGainCGT.textContent = formatCurrency(wealthGainCGT);
  els.cardWealthGainCGT.className   = `card-value ${wealthGainCGT >= 0 ? 'pass' : 'fail'}`;
  els.cardWealthCGTSub.textContent  = `if exited in year ${years}`;

  // Pre-budget wealth gain (old rules: 50% CGT discount, no negative gearing restriction)
  if (rowsPreBudget) {
    const lastPre = rowsPreBudget[rowsPreBudget.length - 1];
    const wealthGainPre = lastPre.netWealthAfterCGT - lastPre.netWealthBaseline;
    els.cardWealthPreBudget.textContent = formatCurrency(wealthGainPre);
    els.cardWealthPreBudget.className   = `card-value ${wealthGainPre >= 0 ? 'pass' : 'fail'}`;
    els.cardWealthPreBudgetSub.textContent = `under pre-2026 rules`;
  }

  // Verdict: the answer in plain words, first thing on the results side
  const v = els.verdict;
  const afterCgt = ` (${formatCurrency(wealthGainCGT)} if you sold everything then and paid capital gains tax)`;
  if (wealthGain > 50000) {
    v.className   = 'verdict pass';
    v.textContent = `After ${years} years, recycling leaves you about ${formatCurrency(wealthGain)} better off than not recycling${afterCgt}.`;
  } else if (wealthGain > 0) {
    v.className   = 'verdict warn';
    v.textContent = `After ${years} years, recycling leaves you only about ${formatCurrency(wealthGain)} better off${afterCgt}: a small gain for the extra debt and risk.`;
  } else {
    v.className   = 'verdict fail';
    v.textContent = `With these numbers, recycling leaves you about ${formatCurrency(Math.abs(wealthGain))} worse off after ${years} years than not recycling.`;
  }
  renderWithWithout(last, years);

  // Out-of-pocket note (negatively geared)
  const year1CashFlow = first.netCashFlow;
  if (year1CashFlow < 0) {
    els.outOfPocketNote.style.display = 'block';
    els.outOfPocketNote.textContent =
      `Out-of-pocket cost: ~${formatCurrency(Math.round(-year1CashFlow))}/yr from salary — this strategy is negatively geared. You fund the shortfall from your income.`;
  } else {
    els.outOfPocketNote.style.display = 'none';
  }

  // Charts
  const labels = rows.map(r => `Yr ${r.year}`);

  renderLineChart('loanChart', labels, [
    { label: 'Recycling (total loan)', data: rows.map(r => r.totalLoanBalance), color: '#38bdf8' },
    { label: 'Baseline (no recycling)', data: rows.map(r => r.baselineBalance),  color: '#7b8eaa' },
  ], loanChart, c => { loanChart = c; });

  const wealthDatasets = [
    { label: 'Net Wealth (recycling)', data: rows.map(r => r.netWealthRecycling), color: '#22c55e' },
    { label: 'Net Wealth (baseline)',  data: rows.map(r => r.netWealthBaseline),  color: '#7b8eaa' },
  ];
  if (rowsHigh) wealthDatasets.push(
    { label: 'Optimistic (+2%)', data: rowsHigh.map(r => r.netWealthRecycling), color: '#86efac', dash: [6, 4] }
  );
  if (rowsLow) wealthDatasets.push(
    { label: 'Pessimistic (−2%)', data: rowsLow.map(r => r.netWealthRecycling), color: '#f97316', dash: [6, 4] }
  );

  renderLineChart('wealthChart', labels, wealthDatasets, wealthChart, c => { wealthChart = c; });

  // Table
  els.yearTableBody.innerHTML = '';
  rows.forEach(r => {
    const wDiff = r.netWealthRecycling - r.netWealthBaseline;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.year}</td>
      <td>${formatCurrency(r.nonDeductibleBalance)}</td>
      <td>${formatCurrency(r.totalLoanBalance)}</td>
      <td>${formatCurrency(r.baselineBalance)}</td>
      <td>${formatCurrency(r.investmentValue)}</td>
      <td class="td-warn">${formatCurrency(r.deductibleInterest)}</td>
      <td class="td-pass">${formatCurrency(r.taxSaving)}</td>
      <td class="${r.netCashFlow >= 0 ? 'td-pass' : 'td-warn'}">${formatCurrency(r.netCashFlow)}</td>
      <td class="${wDiff >= 0 ? 'td-pass' : 'td-warn'}">${formatCurrency(r.netWealthRecycling)}</td>
      <td class="${r.netWealthAfterCGT >= 0 ? 'td-pass' : 'td-warn'}">${formatCurrency(r.netWealthAfterCGT)}</td>
      <td>${formatCurrency(r.netWealthBaseline)}</td>
    `;
    els.yearTableBody.appendChild(tr);
  });

  renderNextStepSuggestion();
}

// ── Next-step suggestion: Debt Recycling → Salary Sacrifice / Super Compare ────

function renderNextStepSuggestion() {
  const container = document.getElementById('nextStepSuggestion');
  if (!container || isNative || !window.kvScenario) return;

  const income = parseMoney(els.income);
  if (!income || income <= 0) { container.innerHTML = ''; return; }

  const superCompareFieldMap = {
    salary: { param: 'i' },
  };
  const getValue = (inputId) => ({
    salary: String(income),
  }[inputId]);
  const href = window.kvScenario.buildLink(
    superCompareFieldMap,
    getValue,
    location.origin + '/super-compare/'
  );

  window.kvScenario.renderSuggestion(container, {
    text: 'Debt recycling frees up cash flow over time — see if directing some of it into extra super contributions via salary sacrifice grows your wealth faster',
    href,
    dismissKey: 'debt-recycling:super-compare',
  });
}

function renderLineChart(canvasId, labels, datasets, existingChart, setChart) {
  if (existingChart) existingChart.destroy();
  const chart = new Chart($(canvasId).getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: datasets.map(d => ({
        label: d.label, data: d.data, borderColor: d.color,
        backgroundColor: 'transparent', borderWidth: 2, pointRadius: 2, tension: 0.3,
        borderDash: d.dash || [],
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: '#7b8eaa', font: { size: 12 } } },
        tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y)}` } },
      },
      scales: {
        x: { ticks: { color: '#7b8eaa', font: { size: 11 } }, grid: { color: '#1e3050' } },
        y: {
          afterFit: (scale) => { scale.width = 88; },
          ticks: { color: '#7b8eaa', font: { size: 11 }, callback: v => formatCurrency(v), maxTicksLimit: 6 },
          grid: { color: '#1e3050' },
        },
      },
    },
  });
  setChart(chart);
}

// Side-by-side "with / without recycling" after the projection. The home's value is the same either way, so it
// is left out of both columns.
function renderWithWithout(last, years) {
  const el = $('withWithout');
  if (!el) return;
  const invLabel = activeTab === 'property' ? 'Investment property' : 'Shares / ETFs';
  const withoutAssetsLabel = activeTab === 'offset' ? 'Cash in offset / savings' : 'Savings';
  const rows = [
    [invLabel, last.investmentValue, null],
    [withoutAssetsLabel, last.recyclerCash || 0, last.baselineAssets || 0],
    ['Home loan', -last.nonDeductibleBalance, -last.baselineBalance],
    ['Investment loan', -last.deductibleBalance, null],
  ];
  const cell = (n) => n === null ? '<td class="ww-none">—</td>'
    : `<td class="${n < 0 ? 'ww-owe' : ''}">${n < 0 ? '−' : ''}${formatCurrency(Math.abs(n))}</td>`;
  el.innerHTML = `<h3>Where you'd be after ${years} years</h3>
    <table class="ww-table">
      <thead><tr><th></th><th>With recycling</th><th>Without</th></tr></thead>
      <tbody>${rows.filter(([, a, b]) => (a || 0) !== 0 || (b || 0) !== 0)
        .map(([l, a, b]) => `<tr><th scope="row">${l}</th>${cell(a)}${cell(b)}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Net position</th>${cell(last.netWealthRecycling)}${cell(last.netWealthBaseline)}</tr></tfoot>
    </table>
    <p class="ww-note">Your home's value is the same either way, so it's left out. Before any capital gains tax on selling.</p>`;
}

function hideResults() {
  els.placeholder.style.display = '';
  els.results.style.display = 'none';
  els.lvrWarning.style.display = 'none';
  els.repaymentWarning.style.display = 'none';
  els.outOfPocketNote.style.display = 'none';
}
