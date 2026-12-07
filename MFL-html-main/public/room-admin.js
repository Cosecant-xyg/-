'use strict';

// 主机房间管理 / 玩家自助换座。所有实际操作都通过服务端协议完成。
const roomAdminModal = document.getElementById('roomAdminModal');
const roomAdminClose = document.getElementById('roomAdminClose');
const roomAdminSubtitle = document.getElementById('roomAdminSubtitle');
const roomAdminScroll = document.getElementById('roomAdminScroll');
const roomAdminFoot = document.getElementById('roomAdminFoot');

let roomAdminMode = 'manage';
let roomAdminMoveFrom = null;

function roomAdminPlayer(room, seat) {
  return (room.players || []).find((player) => player && player.seat === seat && !player.empty) || null;
}

function roomAdminSeatLabel(seat) {
  return `${seat + 1} 号位`;
}

function closeRoomAdmin() {
  roomAdminMoveFrom = null;
  if (roomAdminModal) roomAdminModal.classList.add('hidden');
}

function openRoomAdmin() {
  if (!state.room) return;
  roomAdminMode = 'manage';
  roomAdminMoveFrom = null;
  roomAdminModal.classList.remove('hidden');
  renderRoomAdmin(state.room);
}

function openSeatPicker() {
  if (!state.room) return;
  roomAdminMode = 'seat';
  roomAdminMoveFrom = null;
  roomAdminModal.classList.remove('hidden');
  renderRoomAdmin(state.room);
}

function sendRoomAdmin(action, extra = {}) {
  if (typeof sendAction === 'function') sendAction(action, extra);
}

function renderRoomAdmin(room) {
  if (!roomAdminModal || roomAdminModal.classList.contains('hidden')) return;
  if (!room) {
    closeRoomAdmin();
    return;
  }
  if (!['waiting', 'ended'].includes(room.phase)) {
    closeRoomAdmin();
    return;
  }
  const managing = roomAdminMode === 'manage' && room.canManageRoom;
  roomAdminSubtitle.textContent = managing ? '主机管理' : '选择空位换座';
  roomAdminScroll.innerHTML = '';
  roomAdminFoot.innerHTML = '';

  const list = document.createElement('div');
  list.className = 'room-admin-seats';
  for (let seat = 0; seat < (room.mode?.playerCount || room.players.length); seat += 1) {
    const player = roomAdminPlayer(room, seat);
    const card = document.createElement('div');
    card.className = `room-admin-seat${player ? '' : ' empty'}${seat === room.viewerSeat ? ' you' : ''}`;
    const head = document.createElement('div');
    head.className = 'room-admin-seat-head';
    const name = document.createElement('b');
    name.textContent = player ? `${player.name}${player.isYou ? '（你）' : ''}` : '空位';
    const meta = document.createElement('span');
    meta.className = 'subtle';
    meta.textContent = player
      ? `${player.isBot ? 'AI' : '真人'} · ${formatScore(player.score)} 分${player.connected ? '' : ' · 离线'}`
      : roomAdminSeatLabel(seat);
    head.append(name, meta);
    card.appendChild(head);

    if (roomAdminMoveFrom === seat) {
      const tip = document.createElement('div');
      tip.className = 'room-admin-tip';
      tip.textContent = '请选择目标位置（空位移动，有人则交换）';
      card.appendChild(tip);
    }

    const actions = document.createElement('div');
    actions.className = 'room-admin-actions';

    if (managing) {
      if (roomAdminMoveFrom === null) {
        if (player) {
          const moveBtn = document.createElement('button');
          moveBtn.type = 'button';
          moveBtn.className = 'small-btn';
          moveBtn.textContent = '换座';
          moveBtn.addEventListener('click', () => {
            roomAdminMoveFrom = seat;
            renderRoomAdmin(state.room);
          });
          actions.appendChild(moveBtn);
          if (!player.isYou) {
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'small-btn danger-btn';
            removeBtn.textContent = player.isBot ? '删除 AI' : '踢出';
            removeBtn.addEventListener('click', () => {
              const label = player.isBot ? '删除这个 AI' : `踢出 ${player.name}`;
              if (!window.confirm(`${label}？`)) return;
              sendRoomAdmin('adminKick', { seat });
            });
            actions.appendChild(removeBtn);
          }
        } else {
          const fillBtn = document.createElement('button');
          fillBtn.type = 'button';
          fillBtn.className = 'small-btn';
          fillBtn.textContent = '补 AI';
          fillBtn.addEventListener('click', () => {
            sendRoomAdmin('addBots');
          });
          actions.appendChild(fillBtn);
        }
      } else if (roomAdminMoveFrom !== seat) {
        const target = document.createElement('button');
        target.type = 'button';
        target.className = 'small-btn';
        target.textContent = player ? `与 ${player.name} 交换` : '移到这里';
        target.addEventListener('click', () => {
          sendRoomAdmin('adminMoveSeat', {
            fromSeat: roomAdminMoveFrom,
            targetSeat: seat,
            swap: Boolean(player),
          });
          roomAdminMoveFrom = null;
        });
        actions.appendChild(target);
      }
      if (roomAdminMoveFrom !== null) {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'small-btn';
        cancel.textContent = '取消换座';
        cancel.addEventListener('click', () => {
          roomAdminMoveFrom = null;
          renderRoomAdmin(state.room);
        });
        actions.appendChild(cancel);
      }
    } else if (!player) {
      const sit = document.createElement('button');
      sit.type = 'button';
      sit.className = 'small-btn';
      sit.textContent = '坐这里';
      sit.addEventListener('click', () => {
        sendRoomAdmin('moveSeat', { targetSeat: seat });
        closeRoomAdmin();
      });
      actions.appendChild(sit);
    } else if (seat === room.viewerSeat) {
      const here = document.createElement('span');
      here.className = 'subtle';
      here.textContent = '当前座位';
      actions.appendChild(here);
    }

    if (actions.childNodes.length) card.appendChild(actions);
    list.appendChild(card);
  }
  roomAdminScroll.appendChild(list);

  if (managing) {
    const fill = document.createElement('button');    fill.type = 'button';
    fill.className = 'small-btn';
    fill.textContent = '补满 AI';
    fill.disabled = (room.players || []).every((player) => player && !player.empty);
    fill.addEventListener('click', () => sendRoomAdmin('addBots'));
    roomAdminFoot.appendChild(fill);

    const start = document.createElement('button');
    start.type = 'button';
    start.className = 'primary-btn';
    start.textContent = room.canStart ? '开始下一局' : '等待满员';
    start.disabled = !room.canStart;
    start.addEventListener('click', () => sendRoomAdmin('start'));
    roomAdminFoot.appendChild(start);

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'small-btn';
    copy.textContent = '复制邀请链接';
    copy.addEventListener('click', () => {
      if (typeof copyLinkBtn !== 'undefined' && copyLinkBtn) copyLinkBtn.click();
    });
    roomAdminFoot.appendChild(copy);

    if (room.autoRestartAt) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'small-btn';
      cancel.textContent = '取消自动开局';
      cancel.addEventListener('click', () => {
        sendRoomAdmin('toggleKeepAutoPlay', { enabled: false });
      });
      roomAdminFoot.appendChild(cancel);
    }
  }
}

if (roomAdminBtn) roomAdminBtn.addEventListener('click', openRoomAdmin);
if (seatSwitchBtn) seatSwitchBtn.addEventListener('click', openSeatPicker);
if (roomAdminClose) roomAdminClose.addEventListener('click', closeRoomAdmin);
if (roomAdminModal) {
  roomAdminModal.addEventListener('click', (event) => {
    if (event.target === roomAdminModal) closeRoomAdmin();
  });
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && roomAdminModal && !roomAdminModal.classList.contains('hidden')) {
    closeRoomAdmin();
  }
});
