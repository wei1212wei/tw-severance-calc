import test from 'node:test';
import assert from 'node:assert/strict';
import { diffTenureYMD, getNoticeDays, calculateTaiwanSeverance, buildScripts } from './calc.js';

test('diffTenureYMD & Ministry of Labor new-system severance formula (3y 6m 15d @ 60,000)', () => {
  const d = diffTenureYMD('2023-07-01', '2027-01-16');
  assert.equal(d.valid, true);
  assert.equal(d.years, 3);
  assert.equal(d.months, 6);
  assert.equal(d.days, 15);

  const r = calculateTaiwanSeverance({
    years: 3,
    months: 6,
    days: 15,
    avgMonthlyWage: 60000,
    actualNoticeGiven: 10,
    unusedLeaveDays: 5,
    eiCap: 50600,
    insuredWage: 60000,
    dependents: 1,
    isOver45OrDisabled: false,
    claimedMonthsBeforeNewJob: 2,
  });

  // 勞動部釋例：年資 = 3 + (6 + 15/30)/12 = 3.541666... -> 基數 = 1.7708333 -> * 60,000 = 106,250
  assert.equal(r.severancePay, 106250);
  // 3 年以上預告期 = 30 天；實際提前 10 天 -> 短少 20 天預告工資 = 20 * 2,000 = 40,000
  assert.equal(r.statutoryNoticeDays, 30);
  assert.equal(r.shortNoticeDays, 20);
  assert.equal(r.noticePay, 40000);
  // 未休特休 5 天 = 10,000
  assert.equal(r.unusedLeavePay, 10000);
  assert.equal(r.totalEmployerPayout, 156250);
  // 2027 就保上限 50,600 × 70%（1 名眷屬）= 35,420/月
  assert.equal(r.effectiveInsuredWage, 50600);
  assert.equal(r.monthlyUnemploymentBenefit, 35420);
  // 領 2 個月後就業 -> 剩 4 個月 × 35,420 × 50% = 70,840
  assert.equal(r.earlyReemploymentBonus, 70840);
});

test('severance caps at 6 months average wage for tenure > 12 years & notice days follow Labor Standards Act Art. 16', () => {
  assert.equal(getNoticeDays(0, 2), 0);
  assert.equal(getNoticeDays(0, 3), 10);
  assert.equal(getNoticeDays(1, 0), 20);
  assert.equal(getNoticeDays(3, 0), 30);

  const r = calculateTaiwanSeverance({
    years: 15,
    months: 0,
    days: 0,
    avgMonthlyWage: 50000,
    actualNoticeGiven: 30,
    eiCap: 45800,
    insuredWage: 50000,
    dependents: 0,
    isOver45OrDisabled: true,
    claimedMonthsBeforeNewJob: 0,
  });

  assert.equal(r.isSeveranceCapped, true);
  assert.equal(r.cappedBaseMonths, 6);
  assert.equal(r.severancePay, 300000);
  assert.equal(r.noticePay, 0);
  // 45,800 * 60% = 27,480 * 9 months = 247,320
  assert.equal(r.monthlyUnemploymentBenefit, 27480);
  assert.equal(r.maxBenefitMonths, 9);
  assert.equal(r.maxTotalUnemploymentBenefit, 247320);
});

test('buildScripts returns clean copy-paste templates with statutory numbers', () => {
  const r = calculateTaiwanSeverance({ years: 2, months: 0, days: 0, avgMonthlyWage: 48000, actualNoticeGiven: 0 });
  const s = buildScripts(r, '2027-02-28');
  assert.ok(s.voluntary.includes('20 天'));
  assert.ok(s.voluntary.includes('2027-02-08'));
  assert.ok(s.layoffCheck.includes('非自願離職證明書'));
  assert.ok(s.jobSearchLeave.includes('有薪謀職假'));
});
