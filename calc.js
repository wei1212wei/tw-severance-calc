// 2027 台灣離職預告期、新制資遣費、失業給付＆提早就業津貼計算引擎（100% 瀏覽器本機運作，零上傳，MIT）

export const EI_CAPS = {
  2026: 45800,
  2027: 50600,
};

function clampPos(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 計算兩日期之年、月、畸零日數（以實際日曆月計算，與勞動部年資試算邏輯對齊）
 */
export function diffTenureYMD(startStr, endStr) {
  const s = new Date(`${startStr}T00:00:00Z`);
  const e = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) {
    return { valid: false, years: 0, months: 0, days: 0, totalDays: 0 };
  }

  // 實務離職生效日若含該日，先以日曆差計算
  let years = e.getUTCFullYear() - s.getUTCFullYear();
  let months = e.getUTCMonth() - s.getUTCMonth();
  let days = e.getUTCDate() - s.getUTCDate();

  if (days < 0) {
    months -= 1;
    // 上一個月天數
    const prevMonthLastDay = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), 0)).getUTCDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  const totalDays = Math.round((e.getTime() - s.getTime()) / 86400000);
  return { valid: true, years, months, days, totalDays };
}

/**
 * 依勞基法第 16 條計算法定離職預告天數
 * - 未滿 3 個月：0 天
 * - 滿 3 個月未滿 1 年：10 天
 * - 滿 1 年未滿 3 年：20 天
 * - 滿 3 年以上：30 天
 */
export function getNoticeDays(years, months) {
  const totalMonths = years * 12 + months;
  if (totalMonths < 3) return 0;
  if (totalMonths < 12) return 10;
  if (totalMonths < 36) return 20;
  return 30;
}

export function subtractDaysIso(dateStr, daysToSubtract) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() - Math.max(0, Math.round(daysToSubtract)));
  return d.toISOString().slice(0, 10);
}

/**
 * 完整試算：新制資遣費、預告工資、失業給付、提早就業獎助津貼
 */
export function calculateTaiwanSeverance(input) {
  const years = Math.max(0, Math.floor(Number(input.years) || 0));
  const months = Math.max(0, Math.min(11, Math.floor(Number(input.months) || 0)));
  const days = Math.max(0, Math.min(30, Math.floor(Number(input.days) || 0)));

  const avgMonthlyWage = clampPos(input.avgMonthlyWage);
  const actualNoticeGiven = Math.max(0, Math.floor(Number(input.actualNoticeGiven) || 0));
  const unusedLeaveDays = clampPos(input.unusedLeaveDays);

  // 就業保險投保薪資上限（可選 45,800 或 2027 新制 50,600）
  const eiCap = Number(input.eiCap) === 50600 ? 50600 : 45800;
  const rawInsuredWage = clampPos(input.insuredWage || avgMonthlyWage);
  const effectiveInsuredWage = Math.min(rawInsuredWage, eiCap);

  const dependents = Math.max(0, Math.min(2, Math.floor(Number(input.dependents) || 0)));
  const isOver45OrDisabled = Boolean(input.isOver45OrDisabled);
  const claimedMonthsBeforeNewJob = Math.max(0, Math.floor(Number(input.claimedMonthsBeforeNewJob) || 0));

  // 1. 勞基法第 16 條預告期 & 預告工資
  const statutoryNoticeDays = getNoticeDays(years, months);
  const shortNoticeDays = Math.max(0, statutoryNoticeDays - actualNoticeGiven);
  const dailyWage = avgMonthlyWage / 30;
  const noticePay = Math.round(shortNoticeDays * dailyWage);
  const paidJobSearchDaysPerWeek = statutoryNoticeDays > 0 ? 2 : 0;

  // 2. 勞退新制資遣費（勞工退休金條例第 12 條）
  // 勞動部官方算法：基數 = 0.5 × [年 + (月 + 日/30) / 12]，最高上限 6 個月
  const tenureYearsDecimal = years + (months + days / 30) / 12;
  const rawBaseMonths = tenureYearsDecimal * 0.5;
  const cappedBaseMonths = Math.min(6, rawBaseMonths);
  const isSeveranceCapped = rawBaseMonths > 6;
  const severancePay = Math.round(avgMonthlyWage * cappedBaseMonths);

  // 3. 未休特休折現（參考加計）
  const unusedLeavePay = Math.round(unusedLeaveDays * dailyWage);
  const totalEmployerPayout = severancePay + noticePay + unusedLeavePay;

  // 4. 非自願離職失業給付（就業保險法）
  // 60% + 每名無工作收入扶養親屬 10%（最多 +20%，上限 80%）
  const benefitRatePct = 60 + dependents * 10;
  const monthlyUnemploymentBenefit = Math.round(effectiveInsuredWage * (benefitRatePct / 100));
  const maxBenefitMonths = isOver45OrDisabled ? 9 : 6;
  const maxTotalUnemploymentBenefit = monthlyUnemploymentBenefit * maxBenefitMonths;

  // 5. 提早就業獎助津貼（未領滿期間找到新工作滿 3 個月，領取剩餘給付之 50%）
  const clampedClaimed = Math.min(maxBenefitMonths, claimedMonthsBeforeNewJob);
  const remainingMonths = Math.max(0, maxBenefitMonths - clampedClaimed);
  const earlyReemploymentBonus = remainingMonths > 0
    ? Math.round(remainingMonths * monthlyUnemploymentBenefit * 0.5)
    : 0;
  const totalWithEarlyJob = clampedClaimed * monthlyUnemploymentBenefit + earlyReemploymentBonus;

  return {
    years,
    months,
    days,
    tenureYearsDecimal,
    avgMonthlyWage,
    dailyWage,
    statutoryNoticeDays,
    actualNoticeGiven,
    shortNoticeDays,
    noticePay,
    paidJobSearchDaysPerWeek,
    rawBaseMonths,
    cappedBaseMonths,
    isSeveranceCapped,
    severancePay,
    unusedLeaveDays,
    unusedLeavePay,
    totalEmployerPayout,
    eiCap,
    effectiveInsuredWage,
    dependents,
    benefitRatePct,
    monthlyUnemploymentBenefit,
    maxBenefitMonths,
    maxTotalUnemploymentBenefit,
    claimedMonthsBeforeNewJob: clampedClaimed,
    remainingMonths,
    earlyReemploymentBonus,
    totalWithEarlyJob,
  };
}

export function buildScripts(result, leaveDateStr) {
  const fmt = (n) => `NT$${Math.round(n || 0).toLocaleString('zh-TW')}`;
  const lastDay = leaveDateStr || '（請填入離職生效日）';
  const latestNotify = leaveDateStr && result.statutoryNoticeDays > 0
    ? subtractDaysIso(leaveDateStr, result.statutoryNoticeDays)
    : '（依實際約定）';

  return {
    voluntary: `主管您好：\n\n感謝公司與您這段時間的照顧與指導。因個人職涯規劃，經過審慎思考後，決定向公司提出離職。\n\n依勞動基準法第 16 條規定，我的年資（${result.years} 年 ${result.months} 個月）法定預告期為 ${result.statutoryNoticeDays} 天，預計最後工作日為 ${lastDay}（最晚提報基準日為 ${latestNotify}）。\n\n接下來這段期間我會整理好完整的業務交接清單與文件，全力配合交接安排，讓團隊運作順暢不受影響。再次感謝您的支持與協助！`,
    layoffCheck: `HR／主管您好：\n\n感謝稍早告知公司組織調整與資遣安排。為確保雙方離職手續順利完成，想先與公司書面確認以下法定項目與入帳時間：\n\n1. 非自願離職證明書（依勞基法第 11 條勾選離職原因，請勿開立自願離職書）與服務證明書。\n2. 勞退新制資遣費：依年資 ${result.years} 年 ${result.months} 個月 ${result.days} 天試算基數約 ${result.cappedBaseMonths.toFixed(4)} 個月，預估 ${fmt(result.severancePay)}（依法應於離職後 30 日內發給）。${result.shortNoticeDays > 0 ? `\n3. 預告工資：法定預告期 ${result.statutoryNoticeDays} 天，扣除實際提前通知 ${result.actualNoticeGiven} 天，尚餘 ${result.shortNoticeDays} 天預估 ${fmt(result.noticePay)}。` : ''}${result.unusedLeaveDays > 0 ? `\n4. 未休特別休假 ${result.unusedLeaveDays} 天折現：預估 ${fmt(result.unusedLeavePay)}。` : ''}\n\n以上再煩請人資協助核對並提供明細表，謝謝您！`,
    jobSearchLeave: `主管／HR 您好：\n\n依勞動基準法第 16 條第 2 項規定，勞工於接到資遣預告後，為另謀工作得於工作時間請假外出，每星期請假時數不得超過二日之工作時間，請假期間工資照給。\n\n預計於本週【○月○日（星期○）】申請有薪謀職假【1 天】進行面試，手邊交接事項皆已提前安排妥當，再麻煩協助核假，謝謝！`,
  };
}
