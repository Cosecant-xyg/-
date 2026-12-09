'use strict';

// 计分榜：按“局 × 玩家”展示每局得分，并在顶部汇总胜局/胜率。
const scoreboardModal = document.getElementById('scoreboardModal');
const scoreboardClose = document.getElementById('scoreboardClose');
const scoreboardSubtitle = document.getElementById('scoreboardSubtitle');
const scoreboardSummary = document.getElementById('scoreboardSummary');
const scoreboardScroll = document.getElementById('scoreboardScroll');

function scorePlayerKey(player) {
  return player.id || player.name || `seat-${player.seat}`;
}

function collectScoreboardPlayers(archives, room) {
  const map = new Map();
  for (const archive of archives) {
    for (const player of archive.players || []) {
      const key = scorePlayerKey(player);
      if (!map.has(key)) {
        map.set(key, {
          key,
          id: player.id || null,
          name: player.name,
          seat: player.seat,
          isBot: Boolean(player.isBot),
          wins: 0,
          rounds: 0,
          total: 0,
          current: false,
        });
      }
      const item = map.get(key);
      item.name = player.name || item.name;
      item.seat = player.seat;
      item.isBot = Boolean(player.isBot);
      if (Number.isFinite(player.score)) item.total = player.score;
    }
  }
  for (const player of room.players || []) {
    if (!player || player.empty) continue;
    const key = player.id || player.name;
    if (!map.has(key)) {
      map.set(key, {
        key,
        id: player.id || null,
        name: player.name,
        seat: player.seat,
        isBot: Boolean(player.isBot),
        wins: 0,
        rounds: 0,
        total: player.score || 0,
        current: false,
      });
    }
    const item = map.get(key);
    item.current = true;
    item.seat = player.seat;
    item.total = player.score || 0;
  }
  return [...map.values()].sort((a, b) => (
    (a.seat ?? 99) - (b.seat ?? 99) || a.name.localeCompare(b.name, 'zh-CN')
  ));
}

function archiveDeltaFor(archive, player) {
  const direct = archive.players?.find((item) => scorePlayerKey(item) === player.key);
  if (direct && typeof direct.roundDelta === 'number') return direct.roundDelta;
  const settlement = archive.settlement;
  if (settlement && Array.isArray(settlement.playerIds)) {
    const index = settlement.playerIds.indexOf(player.id);
    if (index >= 0 && Array.isArray(settlement.deltas)) return settlement.deltas[index];
  }
  if (direct && settlement && Array.isArray(settlement.deltas)) {
    const index = direct.seat;
    if (typeof settlement.deltas[index] === 'number') return settlement.deltas[index];
  }
  return null;
}

function playerWonArchive(archive, player) {
  const entry = archive.players?.find((item) => scorePlayerKey(item) === player.key);
  if (!entry) return false;
  if (archive.winnerCamp === 'landlord') return entry.role === '地主';
  if (archive.winnerCamp === 'farmer') return entry.role === '农民';
  return false;
}

function renderScoreboardModal(room) {
  if (!scoreboardModal || scoreboardModal.classList.contains('hidden')) return;
  if (!room) {
    scoreboardModal.classList.add('hidden');
    return;
  }
  if (state.archives === null || state.archivesCount !== room.archiveCount) {
    loadArchives().then(() => drawScoreboard(room));
    return;
  }
  drawScoreboard(room);
}

function drawScoreboard(room) {
  const archives = (state.archives || []).slice().sort((a, b) => a.round - b.round);
  scoreboardSubtitle.textContent = archives.length ? `${archives.length} 局` : '暂无对局';
  scoreboardSummary.innerHTML = '';
  scoreboardScroll.innerHTML = '';

  if (!archives.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = '本房间还没有已结束的对局。';
    scoreboardScroll.appendChild(empty);
    return;
  }

  const players = collectScoreboardPlayers(archives, room);
  for (const player of players) {
    player.wins = archives.filter((archive) => playerWonArchive(archive, player)).length;
    player.rounds = archives.filter((archive) => (
      archive.players || []
    ).some((entry) => scorePlayerKey(entry) === player.key)).length;
  }

  const summary = document.createElement('div');
  summary.className = 'scoreboard-cards';
  const sortedByScore = players.slice().sort((a, b) => b.total - a.total);
  for (const player of sortedByScore) {
    const card = document.createElement('div');
    card.className = `scoreboard-card${player.current ? ' current' : ''}`;
    const name = document.createElement('div');
    name.className = 'scoreboard-card-name';
    name.textContent = `${player.name}${player.isBot ? '（AI）' : ''}${player.current ? '' : '（已离开）'}`;
    const record = document.createElement('div');
    record.className = 'scoreboard-card-record';
    const rate = player.rounds ? Math.round(player.wins / player.rounds * 1000) / 10 : 0;
    record.textContent = `胜 ${player.wins} / ${player.rounds} 局 · 胜率 ${rate}%`;
    const total = document.createElement('div');
    const totalClass = player.total > 0 ? 'positive' : (player.total < 0 ? 'negative' : 'zero');
    total.className = `scoreboard-card-total ${totalClass}`;
    total.textContent = `${formatScore(player.total)} 分`;
    card.append(name, record, total);
    summary.appendChild(card);
  }
  scoreboardSummary.appendChild(summary);

  const table = document.createElement('table');
  table.className = 'scoreboard-table';
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  const roundHead = document.createElement('th');
  roundHead.textContent = '局';
  headRow.appendChild(roundHead);
  const totalHead = document.createElement('th');
  totalHead.textContent = '本局总分';
  totalHead.title = '该局结算时的本局总分';
  headRow.appendChild(totalHead);
  for (const player of players) {
    const th = document.createElement('th');
    th.textContent = player.name;
    th.title = player.isBot ? 'AI' : (player.current ? '在房间' : '已离开');
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const archive of archives) {
    const tr = document.createElement('tr');
    const roundCell = document.createElement('td');
    roundCell.className = 'scoreboard-round';
    roundCell.textContent = `第 ${archive.round} 局`;
    tr.appendChild(roundCell);
    const poolCell = document.createElement('td');
    poolCell.className = 'scoreboard-pool';
    const pool = archive.settlement?.poolScore ?? archive.settlement?.unitScore;
    poolCell.textContent = typeof pool === 'number' ? formatScore(pool) : '—';
    tr.appendChild(poolCell);
    for (const player of players) {
      const td = document.createElement('td');
      const delta = archiveDeltaFor(archive, player);
      if (typeof delta === 'number') {
        td.className = `scoreboard-delta ${delta > 0 ? 'positive' : (delta < 0 ? 'negative' : 'zero')}`;
        td.textContent = formatDelta(delta);
      } else {
        td.className = 'scoreboard-delta muted';
        td.textContent = '—';
      }
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  scoreboardScroll.appendChild(table);
}

function openScoreboardModal() {
  if (!state.room) return;
  scoreboardModal.classList.remove('hidden');
  renderScoreboardModal(state.room);
}

function closeScoreboardModal() {
  if (scoreboardModal) scoreboardModal.classList.add('hidden');
}

if (scoreboardBtn) scoreboardBtn.addEventListener('click', openScoreboardModal);
if (scoreboardClose) scoreboardClose.addEventListener('click', closeScoreboardModal);
if (scoreboardModal) {
  scoreboardModal.addEventListener('click', (event) => {
    if (event.target === scoreboardModal) closeScoreboardModal();
  });
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && scoreboardModal && !scoreboardModal.classList.contains('hidden')) {
    closeScoreboardModal();
  }
});
