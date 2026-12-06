import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRealIRR,
  auditLeaseContract,
  calculateSeverance
} from '../engine.mjs';

test('calculateRealIRR exposes true annualized rate on equal-principal-style installment', () => {
  // Borrow 10,000, pay 900/mo for 12 months => advertised "8% flat fee", true EAR ~ 15.45%
  const res = calculateRealIRR({ principal: 10000, months: 12, monthlyPayment: 900, upfrontFee: 0 });
  assert.equal(res.netReceived, 10000);
  assert.equal(res.totalRepaid, 10800);
  assert.ok(res.aprPercent > 14 && res.aprPercent < 15, `apr=${res.aprPercent}`);
  assert.ok(res.earPercent > 15 && res.earPercent < 16.5, `ear=${res.earPercent}`);
  assert.equal(res.riskTag, 'above_4x_lpr_ref');
});

test('calculateRealIRR detects upfront fee (砍头息) spike', () => {
  const res = calculateRealIRR({ principal: 10000, months: 12, monthlyPayment: 950, upfrontFee: 1000 });
  assert.equal(res.netReceived, 9000);
  assert.ok(res.earPercent > 40, `expected >40%, got ${res.earPercent}`);
  assert.equal(res.riskTag, 'extreme_high');
});

test('auditLeaseContract catches multiple high-risk clauses and missing protections', () => {
  const badLease = `
    第一条 租期12个月，若乙方提前退租，押金全额扣除，并赔付违约金两个月租金。
    第二条 本房屋电费1.5元/度，水电按房东统筹标准收取。
    第三条 甲方有权随时涨租或3日内搬离，否则采取断水断电处理。
    第四条 屋内一切维修由乙方自理。
  `;
  const audit = auditLeaseContract(badLease);
  assert.equal(audit.riskLevel, 'high');
  assert.ok(audit.score < 30, `score=${audit.score}`);
  const ids = new Set(audit.hits.map((h) => h.id));
  assert.ok(ids.has('excessive_penalty'));
  assert.ok(ids.has('utility_markup'));
  assert.ok(ids.has('unilateral_eviction_or_hike'));
  assert.ok(ids.has('intrusion_or_utility_cut'));
  assert.ok(ids.has('unfair_repair_burden'));
  assert.equal(audit.missingProtections.length, 2);
});

test('calculateSeverance computes N, N+1, 2N and 3x social cap accurately', () => {
  // 2 years 7 months => N = 3; monthlyWage = 10000; N+1 => 40,000
  const r1 = calculateSeverance({
    monthlyWage: 10000,
    monthsWorked: 31,
    socialAvgWage: 12000,
    terminationType: 'n_plus_1',
    unusedLeaveDays: 0
  });
  assert.equal(r1.nYears, 3);
  assert.equal(r1.baseSeverance, 30000);
  assert.equal(r1.noticePay, 10000);
  assert.equal(r1.totalEstimated, 40000);

  // Over 3x cap (wage 50,000 > 36,000), 15 years => cappedN = 12, base = 432,000, 2N = 864,000
  const r2 = calculateSeverance({
    monthlyWage: 50000,
    monthsWorked: 180,
    socialAvgWage: 12000,
    terminationType: '2n',
    unusedLeaveDays: 5
  });
  assert.equal(r2.isCapped, true);
  assert.equal(r2.cappedN, 12);
  assert.equal(r2.baseSeverance, 864000);
  assert.ok(r2.leaveCompensation > 22900 && r2.leaveCompensation < 23000);
});
