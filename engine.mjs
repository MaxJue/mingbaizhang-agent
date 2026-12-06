// Deterministic legal & financial calculation engine for Mingbaizhang Agent (明白账).

/**
 * Solve true annualized IRR for installment loans with optional upfront fees ("砍头息/服务费").
 */
export function calculateRealIRR({ principal, months, monthlyPayment, upfrontFee = 0 }) {
  const P = Number(principal);
  const n = Math.round(Number(months));
  const A = Number(monthlyPayment);
  const F = Number(upfrontFee) || 0;

  if (!Number.isFinite(P) || P <= 0) throw new Error('借款本金必须大于 0');
  if (!Number.isFinite(n) || n < 1 || n > 600) throw new Error('期数需在 1–600 期之间');
  if (!Number.isFinite(A) || A <= 0) throw new Error('每期还款额必须大于 0');
  if (!Number.isFinite(F) || F < 0 || F >= P) throw new Error('前置费用须大于等于 0 且小于本金');

  const netReceived = P - F;
  const totalRepaid = A * n;
  const totalCost = totalRepaid - netReceived;
  const nominalTotalRate = (totalRepaid - P) / P;

  if (totalRepaid <= netReceived) {
    return {
      netReceived,
      totalRepaid,
      totalCost,
      monthlyRate: 0,
      aprPercent: 0,
      earPercent: 0,
      nominalSimpleAnnualPercent: Number(((nominalTotalRate / (n / 12)) * 100).toFixed(2)),
      riskTag: 'zero_or_negative'
    };
  }

  // Bisection on monthly rate r in [0, 5] (up to massive annualized rates)
  let lo = 0;
  let hi = 5.0;
  const npv = (r) => {
    if (r === 0) return netReceived - A * n;
    let pv = 0;
    let factor = 1;
    for (let i = 1; i <= n; i++) {
      factor *= 1 + r;
      pv += A / factor;
    }
    return netReceived - pv;
  };

  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) > 0) {
      // Net received > PV of payments => discount rate too high, lower hi
      hi = mid;
    } else {
      lo = mid;
    }
  }

  const monthlyRate = (lo + hi) / 2;
  const aprPercent = Number((monthlyRate * 12 * 100).toFixed(2));
  const earPercent = Number(((Math.pow(1 + monthlyRate, 12) - 1) * 100).toFixed(2));
  const nominalSimpleAnnualPercent = Number(((nominalTotalRate / (n / 12)) * 100).toFixed(2));

  let riskTag = 'normal';
  if (earPercent >= 36) riskTag = 'extreme_high';
  else if (earPercent >= 24) riskTag = 'very_high';
  else if (earPercent >= 14.4) riskTag = 'above_4x_lpr_ref';

  return {
    netReceived: Number(netReceived.toFixed(2)),
    totalRepaid: Number(totalRepaid.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
    monthlyRate: Number((monthlyRate * 100).toFixed(4)),
    aprPercent,
    earPercent,
    nominalSimpleAnnualPercent,
    riskTag
  };
}

const LEASE_RULES = [
  {
    id: 'excessive_penalty',
    severity: 'high',
    penalty: 22,
    title: '违约金畸高或没收全额押金',
    lawRef: '《民法典》第585条（约定违约金过分高于实际损失可请求法院/仲裁适当减少，通常以实际损失30%为参考基准）',
    advice: '建议修改为「按实际空置损失或不超过1个月租金上限赔偿，已交未使用租金及剩余押金应按日结算退还」。',
    patterns: [
      /(押金|保证金).{0,16}(全额扣除|不予退还|概不退还|全部没收)/,
      /违约金.{0,18}(100%|50%|两个月|三个月|半年|剩余全部租金)/,
      /(提前退租|解除合同).{0,20}(押金不退|扣除全部押金|赔付剩余)/
    ]
  },
  {
    id: 'utility_markup',
    severity: 'high',
    penalty: 18,
    title: '水电燃气存在加价转售风险',
    lawRef: '《电力法》第44条及各地城镇供水供电价格规定（居民合表或转供电不得擅自加价牟利）',
    advice: '要求在合同中写明「水费、电费、燃气费按市政/供电局实际缴费账单实报实销」，并留存电表初始拍照。',
    patterns: [
      /电费.{0,10}(1\.[2-9]|[2-9]\.?\d*)\s*元/,
      /水电.{0,14}(按房东|按物业|商业标准|统筹收取|1\.5元|2元)/,
      /每度电.{0,8}(1\.[1-9]|[2-9])/
    ]
  },
  {
    id: 'unilateral_eviction_or_hike',
    severity: 'high',
    penalty: 20,
    title: '房东单方随时涨租或任意清退',
    lawRef: '《民法典》第722条、第563条（租赁期内无约定重大违约事由，出租人不得单方涨租或随意解除合同）',
    advice: '删除单方涨租与任意解约权；如遇确需提前收回，须明确至少提前30日书面通知并双倍返还押金或赔偿搬家损失。',
    patterns: [
      /(甲方|房东|出租方).{0,14}(有权随时|可随时|单方).{0,14}(涨租|调整租金|收回房屋|解除合同|清退)/,
      /(3日|三日|24小时).{0,8}(内搬离|强制清退|清空物品)/
    ]
  },
  {
    id: 'unfair_repair_burden',
    severity: 'medium',
    penalty: 12,
    title: '主体设施与自然损耗维修责任全推租客',
    lawRef: '《民法典》第712条、第713条（出租人应当履行租赁物维修义务；自然损耗由出租人承担）',
    advice: '改为「非因乙方人为故意或重大过失导致的电器老化、管道渗漏、结构维修，均由甲方负责维修并承担费用」。',
    patterns: [
      /(一切|所有|全部).{0,10}(维修|修缮|损坏).{0,12}(由乙方|租客|承租方).{0,8}(承担|负责|自理)/,
      /自然损耗.{0,12}(乙方|承租方).{0,8}(赔偿|负责)/
    ]
  },
  {
    id: 'hidden_cleaning_fee',
    severity: 'medium',
    penalty: 10,
    title: '退租隐性扣费（高额清洁费/折旧费）',
    lawRef: '《民法典》第710条（按约定或租赁物性质使用导致损耗的，不承担赔偿责任）',
    advice: '删除模糊的「全面清洁费/折旧费」条款，入住时拍视频留存家电划痕与卫生现状。',
    patterns: [
      /(退租|退房).{0,16}(收取|扣除).{0,12}(清洁费|保洁费|折旧费|管理费)/,
      /(扣减|赔偿).{0,10}(折旧费|翻新费)/
    ]
  },
  {
    id: 'intrusion_or_utility_cut',
    severity: 'high',
    penalty: 20,
    title: '擅自入室或断水断电驱赶条款',
    lawRef: '《民法典》第708条及《治安管理处罚法》（租赁期间居住安宁权受保护，不得非法断水断电或擅入）',
    advice: '明确约定「未经乙方提前同意，甲方不得擅自进入房屋或采取断水断电、换锁等措施」。',
    patterns: [
      /(断水|断电|停水|停电|更换门锁).{0,14}(催缴|逼迁|处理)/,
      /(甲方|房东).{0,12}(随时进入|无需通知进入|自行开锁)/
    ]
  },
  {
    id: 'auto_renewal_trap',
    severity: 'medium',
    penalty: 10,
    title: '默认自动续约或高额续期限制',
    lawRef: '《民法典》第496条（格式条款提供方应对重大利害关系条款尽到提示说明义务）',
    advice: '明确「到期前30日双方书面确认是否续租，未书面确认不自动产生新租期或违约责任」。',
    patterns: [
      /(未提前.{0,6}通知|到期未搬).{0,14}(视为自动续租|自动延长一年|加收双倍)/
    ]
  }
];

/**
 * Audit a rental lease contract text deterministically.
 */
export function auditLeaseContract(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('请先粘贴或选择示例租房合同文本');

  const hits = [];
  let penaltySum = 0;

  for (const rule of LEASE_RULES) {
    let matchedSnippet = '';
    for (const re of rule.patterns) {
      const m = raw.match(re);
      if (m) {
        const idx = Math.max(0, m.index - 12);
        matchedSnippet = raw.slice(idx, Math.min(raw.length, m.index + m[0].length + 18)).replace(/\s+/g, ' ');
        break;
      }
    }
    if (matchedSnippet) {
      penaltySum += rule.penalty;
      hits.push({
        id: rule.id,
        severity: rule.severity,
        title: rule.title,
        lawRef: rule.lawRef,
        advice: rule.advice,
        snippet: matchedSnippet
      });
    }
  }

  const missingProtections = [];
  if (!/(退还押金|押金.{0,12}退还|工作日内退)/.test(raw)) {
    missingProtections.push('缺少明确的「退租后押金退还时限（如3–7个工作日内无息退还）」约定');
    penaltySum += 6;
  }
  if (!/(房屋交接|家具清单|设施清单|水表电表读数)/.test(raw)) {
    missingProtections.push('缺少「房屋交接与水电初始读数清单」附件约定');
    penaltySum += 4;
  }

  const score = Math.max(0, 100 - penaltySum);
  const riskLevel = score >= 80 ? 'low' : score >= 55 ? 'medium' : 'high';

  return {
    score,
    riskLevel,
    hits,
    missingProtections
  };
}

/**
 * Calculate statutory labor severance compensation (N / N+1 / 2N + annual leave).
 */
export function calculateSeverance({
  monthlyWage,
  monthsWorked,
  socialAvgWage = 12000,
  terminationType = 'n_plus_1',
  unusedLeaveDays = 0,
  unpaidOvertimeHours = 0
}) {
  const wage = Number(monthlyWage);
  const months = Number(monthsWorked);
  const avg = Number(socialAvgWage) || 12000;
  const leaveDays = Math.max(0, Number(unusedLeaveDays) || 0);
  const otHours = Math.max(0, Number(unpaidOvertimeHours) || 0);

  if (!Number.isFinite(wage) || wage <= 0) throw new Error('税前月均工资必须大于 0');
  if (!Number.isFinite(months) || months <= 0) throw new Error('在职月数必须大于 0');

  const fullYears = Math.floor(months / 12);
  const remMonths = months % 12;
  let nYears = fullYears + (remMonths >= 6 ? 1 : remMonths > 0 ? 0.5 : 0);

  const threeTimesAvg = avg * 3;
  const isCapped = wage > threeTimesAvg;
  const cappedWage = isCapped ? threeTimesAvg : wage;
  const cappedN = isCapped ? Math.min(nYears, 12) : nYears;

  let baseSeverance = 0;
  let noticePay = 0;
  if (terminationType === 'n') {
    baseSeverance = cappedN * cappedWage;
  } else if (terminationType === 'n_plus_1') {
    baseSeverance = cappedN * cappedWage;
    noticePay = wage; // 代通知金通常按上月实际工资口径
  } else if (terminationType === '2n') {
    baseSeverance = 2 * cappedN * cappedWage;
  } else {
    throw new Error('未知解除类型');
  }

  // Daily wage = monthlyWage / 21.75; unused annual leave extra 200% (total 300% including regular salary)
  const dailyWage = wage / 21.75;
  const leaveCompensation = leaveDays * dailyWage * 2;
  // Conservative 1.5x overtime reference
  const overtimeRef = otHours * (dailyWage / 8) * 1.5;
  const totalEstimated = baseSeverance + noticePay + leaveCompensation + overtimeRef;

  return {
    nYears,
    cappedN,
    isCapped,
    cappedWage: Number(cappedWage.toFixed(2)),
    baseSeverance: Number(baseSeverance.toFixed(2)),
    noticePay: Number(noticePay.toFixed(2)),
    leaveCompensation: Number(leaveCompensation.toFixed(2)),
    overtimeRef: Number(overtimeRef.toFixed(2)),
    totalEstimated: Number(totalEstimated.toFixed(2))
  };
}
