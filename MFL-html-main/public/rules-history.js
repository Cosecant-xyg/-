function ruleList(items) {
  return `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
}

function renderRules() {
  const room = state.room;
  const mode = room?.mode;
  const testMode = Boolean(mode?.testMode);
  const testConfig = room?.testConfig || null;
  const playerCount = mode?.playerCount || '-';
  const deckCount = mode?.deckCount || '-';
  const landlordSlots = mode?.landlordSlots || '-';
  const farmerHand = testMode && testConfig ? testConfig.farmerHandCount : (mode?.farmerHandCount || '-');
  const groupSize = testMode && testConfig && deckCount !== '-'
    ? (54 * deckCount - playerCount * farmerHand) / landlordSlots
    : (mode?.landlordGroupSize || '-');
  const totalCards = deckCount !== '-' ? deckCount * 54 : '-';
  const configLines = [
    `人数：<b>${playerCount}</b> 人`,
    `牌副数：<b>${deckCount}</b> 副（${totalCards} 张）`,
    `地主标记：<b>${landlordSlots}</b> 个`,
    `农民手牌：<b>${farmerHand}</b> 张`,
    `每组地主牌：<b>${groupSize}</b> 张`,
    `地主手牌 = 农民手牌 + 拿到的地主牌`,
    `当前模式：${escapeHtml(mode?.name || '等待加入房间')}`,
  ];
  if (testMode && testConfig) {
    const farmerWin = testConfig.farmerWinNeed === 'auto' ? '自动（普通 2 / 独龙 3）' : `固定 ${testConfig.farmerWinNeed} 人`;
    configLines.push(`测试模式当前设置：地主需 <b>${testConfig.landlordWinNeed}</b> 个名额；农民需 <b>${farmerWin}</b>；地主牌<b>${testConfig.landlordCardsVisible ? '可见' : '隐藏（盲选）'}</b>。`);
  }
  rulesConfig.innerHTML = ruleList(configLines);
  const markerFlow = mode?.markerFlow;
  rulesDeal.innerHTML = ruleList(markerFlow ? [
    '每名玩家先发相同数量的农民手牌。',
    '剩余牌中随机放置地主标记牌；拿到标记的玩家成为地主。',
    '一名玩家拿到两个标记时成为“独龙”，会拿走两组地主牌；两个标记分开时，两名地主各拿一组。',
    '地主牌组内按牌面从大到小排列，地主选择自己的一组。',
    '地主到下一个地主之间农民数最多者先出；并列时由地主决定（两名地主都是 AI 时，AI 按各自手牌计算先手优势）。',
  ] : [
    '经典 3 人模式：每人 17 张，叫分决定地主。',
    '地主获得 3 张底牌，底牌公开。',
    '地主先出牌。',
  ]);
  rulesPlay.innerHTML = ruleList([
    '牌型：单张、对子、顺子（≥5 张，3~A）、连对（≥3 对）、三带、四带、飞机、星炸、王炸。',
    'N 带 M：带单/带对数量为 floor(N/2) 组，必须同 N、同类型且主牌更大才能压。',
    '飞机：连续三张，可带单/带对；不允许只带一部分。',
    '星炸：4 张及以上同点；王炸：2 张及以上王。',
    '跨序列按“1 王 ≈ 2 星”比较：n 王 > 2n 星；对 2n+1 星看大王数；< 2n+2 星。',
    '同一手牌有多种解释时必须先声明牌型；压不过的牌型不能出。',
    '其余玩家都不要时，上一手出牌者重新领出。',
  ]);
  const testLandlordNeed = testMode && testConfig ? testConfig.landlordWinNeed : null;
  const testFarmerNeed = testMode && testConfig && testConfig.farmerWinNeed !== 'auto'
    ? testConfig.farmerWinNeed
    : null;
  const victoryLines = testMode ? [
    `地主：已出完地主的名额和达到 <b>${testLandlordNeed ?? '总名额一半（向上取整）'}</b>。`,
    `农民：已出完的农民人数达到 <b>${testFarmerNeed ?? '局内实际农民数的一半（向上取整）'}</b>。`,
    '独龙局：一名玩家拿两个名额，农民人数为 5；普通双地主局农民人数为 4。',
    '先达到本阵营胜利条件的一方获胜。',
    '底分 10；炸弹/王炸使倍率翻倍；按实际地主/农民人数分摊分数。',
  ] : [
    '地主：已出完地主的名额和 ≥ 总名额的一半（向上取整）。',
    '农民：已出完的农民人数 ≥ 局内实际农民数的一半（向上取整）。',
    '独龙局：一名玩家拿两个名额，农民人数为 5；普通双地主局农民人数为 4。',
    '先达到本阵营胜利条件的一方获胜。',
    '底分 10；炸弹/王炸使倍率翻倍；按实际地主/农民人数分摊分数。',
  ];
  rulesVictory.innerHTML = ruleList(victoryLines);
}

function openRules() {
  if (!state.room) return;
  renderRules();
  rulesModal.classList.remove('hidden');
}

function closeRules() {
  rulesModal.classList.add('hidden');
}

function archiveEvents(archive) {
  return (archive?.events || []).filter((entry) => entry && entry.event);
}

function renderHistoryStats(archives) {
  const node = document.getElementById('historyStats');
  if (!node) return;
  const total = archives.length;
  if (!total) {
    node.textContent = '暂无统计';
    return;
  }
  const landlordWins = archives.filter((archive) => archive.winnerCamp === 'landlord').length;
  const farmerWins = archives.filter((archive) => archive.winnerCamp === 'farmer').length;
  const rate = (wins) => `${(wins / total * 100).toFixed(1)}%`;
  node.textContent = `地主胜率 ${rate(landlordWins)}（${landlordWins}/${total}） · `
    + `农民胜率 ${rate(farmerWins)}（${farmerWins}/${total}）`;
}

function renderHistoryModal() {
  if (!state.room) return;
  const archives = (state.room.roundArchives || []).slice().sort((a, b) => a.round - b.round);
  renderHistoryStats(archives);
  historyModalScroll.innerHTML = '';
  if (!archives.length) {
    historyPageLabel.textContent = '暂无已结束对局';
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = '本房间还没有已结束的历史对局。';
    historyModalScroll.appendChild(empty);
    historyPrevBtn.disabled = true;
    historyNextBtn.disabled = true;
    historyExportBtn.disabled = true;
    return;
  }
  state.historyPage = Math.max(0, Math.min(state.historyPage, archives.length - 1));
  const archive = archives[state.historyPage];
  historyPageLabel.textContent = `${state.historyPage + 1} / ${archives.length} · 第 ${archive.round} 局`;
  const head = document.createElement('div');
  head.className = 'history-archive-head';
  const camp = archive.winnerCamp === 'landlord' ? '地主' : (archive.winnerCamp === 'farmer' ? '农民' : '-');
  head.textContent = `第 ${archive.round} 局 · ${camp}阵营胜利`;
  historyModalScroll.appendChild(head);

  const entries = archiveEvents(archive);
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = '这一局没有可展示的事件。';
    historyModalScroll.appendChild(empty);
  } else {
    for (const entry of entries) {
      const line = document.createElement('div');
      line.className = `history-line ${entry.event?.type || ''}`;
      line.textContent = historyEventText(entry);
      historyModalScroll.appendChild(line);
    }
  }
  if (archive.settlement) {
    const line = document.createElement('div');
    line.className = 'history-line victory';
    line.textContent = `结算：本局总分 ${formatScore(archive.settlement.poolScore ?? archive.settlement.unitScore ?? 0)}，`
      + `倍率 x${formatScore(archive.settlement.multiplier)}，`
      + `${archive.settlement.landlordWon ? '地主阵营获胜' : '农民阵营获胜'}`;
    historyModalScroll.appendChild(line);
  }
  for (const hand of archive.remainingHands || []) {
    const line = document.createElement('div');
    line.className = 'history-line remaining';
    const cards = displaySortedCards(hand.cards || []).map((card) => cardDisplay(card)).join(' ');
    line.textContent = `${hand.role}-${hand.name}-剩余 ${hand.cards.length} 张：${cards}`;
    historyModalScroll.appendChild(line);
  }

  historyPrevBtn.disabled = state.historyPage <= 0;
  historyNextBtn.disabled = state.historyPage >= archives.length - 1;
  historyExportBtn.disabled = false;
}

function openHistoryModal() {
  if (!state.room) return;
  const archives = (state.room.roundArchives || []).slice().sort((a, b) => a.round - b.round);
  state.historyPage = archives.length ? archives.length - 1 : 0;
  renderHistoryModal();
  historyModal.classList.remove('hidden');
}

function closeHistoryModal() {
  historyModal.classList.add('hidden');
}

function exportArchive() {
  const archives = (state.room?.roundArchives || []).slice().sort((a, b) => a.round - b.round);
  const archive = archives[state.historyPage];
  if (!archive) return;
  const lines = [
    '斗地主历史对局记录',
    `房间：${state.room.roomCode}`,
    `第 ${archive.round} 局`,
    `导出时间：${new Date().toLocaleString()}`,
    '',
  ];
  for (const entry of archiveEvents(archive)) lines.push(historyEventText(entry));
  if (archive.settlement) {
    lines.push('', `结算：本局总分 ${formatScore(archive.settlement.poolScore ?? archive.settlement.unitScore ?? 0)}，`
      + `倍率 x${formatScore(archive.settlement.multiplier)}，`
      + `${archive.settlement.landlordWon ? '地主阵营获胜' : '农民阵营获胜'}`);
  }
  if (archive.remainingHands?.length) {
    lines.push('', '终局剩余手牌：');
    for (const hand of archive.remainingHands) {
      const cards = displaySortedCards(hand.cards || []).map((card) => cardDisplay(card)).join(' ');
      lines.push(`${hand.role}-${hand.name}-剩余 ${hand.cards.length} 张：${cards}`);
    }
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `斗地主-${state.room.roomCode}-第${archive.round}局-${localTimestamp()}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

if (typeof rulesBtn !== 'undefined' && rulesBtn) rulesBtn.addEventListener('click', openRules);
if (typeof rulesClose !== 'undefined' && rulesClose) rulesClose.addEventListener('click', closeRules);
if (typeof rulesModal !== 'undefined' && rulesModal) {
  rulesModal.addEventListener('contextmenu', (event) => {
    if (event.target === rulesModal) {
      event.preventDefault();
      closeRules();
    }
  });
  rulesModal.addEventListener('click', (event) => {
    if (event.target === rulesModal) closeRules();
  });
}
if (typeof historyBtn !== 'undefined' && historyBtn) historyBtn.addEventListener('click', openHistoryModal);
if (typeof historyClose !== 'undefined' && historyClose) historyClose.addEventListener('click', closeHistoryModal);
if (typeof historyModal !== 'undefined' && historyModal) {
  historyModal.addEventListener('click', (event) => {
    if (event.target === historyModal) closeHistoryModal();
  });
}
if (typeof historyPrevBtn !== 'undefined' && historyPrevBtn) {
  historyPrevBtn.addEventListener('click', () => {
    state.historyPage = Math.max(0, state.historyPage - 1);
    renderHistoryModal();
  });
}
if (typeof historyNextBtn !== 'undefined' && historyNextBtn) {
  historyNextBtn.addEventListener('click', () => {
    const archives = state.room?.roundArchives || [];
    state.historyPage = Math.min(archives.length - 1, state.historyPage + 1);
    renderHistoryModal();
  });
}
if (typeof historyExportBtn !== 'undefined' && historyExportBtn) {
  historyExportBtn.addEventListener('click', exportArchive);
}
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!historyModal.classList.contains('hidden')) {
    closeHistoryModal();
    return;
  }
  if (!rulesModal.classList.contains('hidden')) closeRules();
});
