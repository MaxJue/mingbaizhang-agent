import {
  calculateRealIRR,
  auditLeaseContract,
  calculateSeverance
} from './engine.mjs';

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`panel-${btn.dataset.tab}`).classList.add('active');
  });
});

function copyText(btn, text) {
  navigator.clipboard?.writeText(text).then(() => {
    const old = btn.textContent;
    btn.textContent = '已复制 ✓';
    setTimeout(() => { btn.textContent = old; }, 1500);
  });
}

function runIRR() {
  const out = document.getElementById('out-irr');
  try {
    const P = Number(document.getElementById('irr-p').value);
    const n = Number(document.getElementById('irr-n').value);
    const A = Number(document.getElementById('irr-a').value);
    const F = Number(document.getElementById('irr-f').value);
    const r = calculateRealIRR({ principal: P, months: n, monthlyPayment: A, upfrontFee: F });
    const cls = r.earPercent >= 24 ? 'danger' : r.earPercent >= 14.4 ? 'warn' : 'ok';
    const verdict =
      r.earPercent >= 36
        ? '极高利率预警：已远超常见司法保护参考线，存在明显隐性高息/砍头息风险'
        : r.earPercent >= 24
        ? '高息预警：真实资金成本显著高于名义宣传利率，建议谨慎签约'
        : r.earPercent >= 14.4
        ? '高于一年期 LPR 4倍（约14.4%参考线）：名义宣传往往只按初始本金算，未扣除逐月本金递减'
        : '处于常规消费分期利率区间';
    out.innerHTML = `
      <div class="card">
        <div class="kpi-grid">
          <div class="kpi ${cls}"><div class="label">真实年化复利 (IRR)</div><div class="val">${r.earPercent}%</div></div>
          <div class="kpi"><div class="label">名义单利口径</div><div class="val">${r.nominalSimpleAnnualPercent}%</div></div>
          <div class="kpi"><div class="label">实际到手本金</div><div class="val">¥${r.netReceived.toLocaleString()}</div></div>
          <div class="kpi"><div class="label">总利息+费用成本</div><div class="val">¥${r.totalCost.toLocaleString()}</div></div>
        </div>
        <div class="hit ${cls === 'ok' ? 'medium' : ''}">
          <div class="hit-title">精算结论</div>
          <div>${verdict}</div>
          <div style="margin-top:4px;font-size:0.82rem;color:#475569;">月度真实利率 ${r.monthlyRate}% ｜ 年化 APR ${r.aprPercent}% ｜ 累计还款总额 ¥${r.totalRepaid.toLocaleString()}</div>
        </div>
      </div>
    `;
  } catch (e) {
    out.innerHTML = `<div class="card"><div class="hit">${e.message}</div></div>`;
  }
}

document.getElementById('btn-irr').addEventListener('click', runIRR);
document.getElementById('sample-irr-1').addEventListener('click', () => {
  document.getElementById('irr-p').value = 10000;
  document.getElementById('irr-n').value = 12;
  document.getElementById('irr-a').value = 900;
  document.getElementById('irr-f').value = 0;
  runIRR();
});
document.getElementById('sample-irr-2').addEventListener('click', () => {
  document.getElementById('irr-p').value = 10000;
  document.getElementById('irr-n').value = 12;
  document.getElementById('irr-a').value = 950;
  document.getElementById('irr-f').value = 1000;
  runIRR();
});

function runLease() {
  const out = document.getElementById('out-lease');
  try {
    const res = auditLeaseContract(document.getElementById('lease-text').value);
    const cls = res.riskLevel === 'high' ? 'danger' : res.riskLevel === 'medium' ? 'warn' : 'ok';
    const draft = [
      '【房东/中介签约前沟通模板】',
      ...res.hits.map((h, i) => `${i + 1}. 针对「${h.title}」：${h.advice}`),
      ...res.missingProtections.map((m, i) => `${res.hits.length + i + 1}. 补充约定：${m}`)
    ].join('\n');

    out.innerHTML = `
      <div class="card">
        <div class="kpi-grid">
          <div class="kpi ${cls}"><div class="label">合同安全评分</div><div class="val">${res.score} / 100</div></div>
          <div class="kpi"><div class="label">命高/中风险条款</div><div class="val">${res.hits.length} 条</div></div>
          <div class="kpi"><div class="label">缺失基础保障</div><div class="val">${res.missingProtections.length} 项</div></div>
        </div>
        ${res.hits.map((h) => `
          <div class="hit ${h.severity}">
            <div class="hit-title">${h.severity === 'high' ? '🔴 高风险' : '🟠 中风险'}：${h.title}</div>
            <div class="hit-snippet">命中原文：${h.snippet}</div>
            <div><strong>法规依据：</strong>${h.lawRef}</div>
            <div style="margin-top:4px;"><strong>修改建议：</strong>${h.advice}</div>
          </div>
        `).join('')}
        ${res.missingProtections.length ? `<div class="hit medium"><div class="hit-title">缺失保障提示</div><ul>${res.missingProtections.map((m) => `<li>${m}</li>`).join('')}</ul></div>` : ''}
        <div class="draft-box" id="lease-draft"></div>
        <button type="button" class="btn-copy" id="copy-lease-btn">复制全部沟通/改约话术</button>
      </div>
    `;
    document.getElementById('lease-draft').textContent = draft;
    document.getElementById('copy-lease-btn').addEventListener('click', (ev) => copyText(ev.target, draft));
  } catch (e) {
    out.innerHTML = `<div class="card"><div class="hit">${e.message}</div></div>`;
  }
}

document.getElementById('btn-lease').addEventListener('click', runLease);
document.getElementById('sample-lease-bad').addEventListener('click', () => {
  document.getElementById('lease-text').value =
`第一条 租期12个月，月租3200元，押一付三。若乙方提前退租，押金全额扣除，并赔付违约金两个月租金。
第二条 本房屋电费1.5元/度，水电按房东统筹标准收取。
第三条 甲方有权随时涨租或提前3日内搬离收回房屋；逾期未缴租金甲方可采取断水断电处理。
第四条 屋内一切维修及自然损耗均由乙方自行承担，退租收取800元全面清洁费。`;
  runLease();
});
document.getElementById('sample-lease-ok').addEventListener('click', () => {
  document.getElementById('lease-text').value =
`第一条 租期12个月，月租3200元，押金3200元。租赁期满无未结费用，甲方应在3个工作日内退还押金。
第二条 水、电、燃气费按市政与供电局实际账单实报实销，双方签署房屋交接与水表电表读数清单作为附件。
第三条 房屋主体结构及家电自然老化损耗由甲方负责维修。`;
  runLease();
});

function runSev() {
  const out = document.getElementById('out-sev');
  try {
    const monthlyWage = Number(document.getElementById('sv-wage').value);
    const monthsWorked = Number(document.getElementById('sv-months').value);
    const socialAvgWage = Number(document.getElementById('sv-avg').value);
    const terminationType = document.getElementById('sv-type').value;
    const unusedLeaveDays = Number(document.getElementById('sv-leave').value);
    const unpaidOvertimeHours = Number(document.getElementById('sv-ot').value);
    const r = calculateSeverance({
      monthlyWage,
      monthsWorked,
      socialAvgWage,
      terminationType,
      unusedLeaveDays,
      unpaidOvertimeHours
    });
    const draft = [
      '【离职赔偿核对明细 & 维权取证清单】',
      `1. 法定工龄系数 N = ${r.nYears}（封顶计薪基数 ¥${r.cappedWage}${r.isCapped ? '，已触发3倍社平封顶' : ''}，计发系数 ${r.cappedN}）`,
      `2. 经济补偿/赔偿金：¥${r.baseSeverance.toLocaleString()}`,
      `3. 代通知金（+1）：¥${r.noticePay.toLocaleString()}`,
      `4. 未休年假法定200%折算：¥${r.leaveCompensation.toLocaleString()}`,
      `5. 未结加班费参考：¥${r.overtimeRef.toLocaleString()}`,
      `▶ 预计可主张总额：¥${r.totalEstimated.toLocaleString()}`,
      '',
      '【关键取证清单（签任何离职协议前保留）】',
      '- 劳动合同、近12个月银行工资流水与社保公积金缴费记录',
      '- 公司书面辞退通知/微信沟通/钉钉审批截图（切勿轻易签「个人原因主动离职」）',
      '- 考勤打卡记录、加班审批记录与剩余年假系统截图'
    ].join('\n');

    out.innerHTML = `
      <div class="card">
        <div class="kpi-grid">
          <div class="kpi ok"><div class="label">预计法定总额</div><div class="val">¥${r.totalEstimated.toLocaleString()}</div></div>
          <div class="kpi"><div class="label">经济补偿/赔偿金</div><div class="val">¥${r.baseSeverance.toLocaleString()}</div></div>
          <div class="kpi"><div class="label">代通知金 (+1)</div><div class="val">¥${r.noticePay.toLocaleString()}</div></div>
          <div class="kpi"><div class="label">年假+加班折算</div><div class="val">¥${(r.leaveCompensation + r.overtimeRef).toLocaleString()}</div></div>
        </div>
        <div class="draft-box" id="sev-draft"></div>
        <button type="button" class="btn-copy" id="copy-sev-btn">复制赔偿明细与取证清单</button>
      </div>
    `;
    document.getElementById('sev-draft').textContent = draft;
    document.getElementById('copy-sev-btn').addEventListener('click', (ev) => copyText(ev.target, draft));
  } catch (e) {
    out.innerHTML = `<div class="card"><div class="hit">${e.message}</div></div>`;
  }
}

document.getElementById('btn-sev').addEventListener('click', runSev);
document.getElementById('sample-sev-1').addEventListener('click', () => {
  document.getElementById('sv-wage').value = 10000;
  document.getElementById('sv-months').value = 31;
  document.getElementById('sv-avg').value = 12000;
  document.getElementById('sv-type').value = 'n_plus_1';
  document.getElementById('sv-leave').value = 3;
  document.getElementById('sv-ot').value = 0;
  runSev();
});
document.getElementById('sample-sev-2').addEventListener('click', () => {
  document.getElementById('sv-wage').value = 45000;
  document.getElementById('sv-months').value = 160;
  document.getElementById('sv-avg').value = 12000;
  document.getElementById('sv-type').value = '2n';
  document.getElementById('sv-leave').value = 5;
  document.getElementById('sv-ot').value = 0;
  runSev();
});

runIRR();
