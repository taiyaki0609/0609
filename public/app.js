const socket = io();
const $ = id => document.getElementById(id);
let currentRoom = null;
let myId = null;
let selectedAmount = "normal";
let countdownTimer = null;
let hasStartedTyping = false;

socket.on("connect", () => { myId = socket.id; });
socket.on("room:update", room => {
  if (!currentRoom || room.code !== currentRoom.code) return;
  currentRoom = room;
  renderRoom(room);
});
socket.on("race:go", () => {
  $("raceHeading").textContent = "スタート！";
  $("countdown").textContent = "GO!";
  $("typingInput").disabled = false;
  $("typingInput").focus();
  hasStartedTyping = true;
});

function show(section) {
  ["entry", "lobby", "race"].forEach(id => $(id).classList.toggle("hidden", id !== section));
}
function setMessage(id, message) { $(id).textContent = message || ""; }
function enterRoom(room) {
  currentRoom = room;
  selectedAmount = room.amount;
  show("lobby");
  $("roomCodeLabel").textContent = room.code;
  document.querySelectorAll(".amount-option").forEach(btn => btn.classList.toggle("selected", btn.dataset.amount === selectedAmount));
  renderRoom(room);
}
function renderRoom(room) {
  $("roomCodeLabel").textContent = room.code;
  $("playerCount").textContent = room.players.length + " / 10人";
  $("playerList").innerHTML = room.players.map((p, i) =>
    '<div class="player"><span class="avatar">' + (i + 1) + '</span><span>' + escapeHtml(p.name) + '</span>' +
    (p.id === room.hostId ? '<span class="host">HOST</span>' : '') + '</div>'
  ).join("");
  const isHost = room.hostId === myId;
  $("startBtn").classList.toggle("hidden", !isHost || room.status !== "waiting");
  $("amountPicker").classList.toggle("hidden", !isHost || room.status !== "waiting");
  if (room.status === "countdown" || room.status === "racing" || room.status === "finished") {
    if ($("race").classList.contains("hidden")) beginRaceView(room);
    else updateRace(room);
  }
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

$("createBtn").addEventListener("click", () => {
  const name = $("playerName").value.trim();
  socket.emit("room:create", { name, amount: selectedAmount }, result => {
    if (result.error) return setMessage("entryMessage", result.error);
    setMessage("entryMessage", "");
    enterRoom(result.room);
  });
});
$("joinBtn").addEventListener("click", () => {
  const name = $("playerName").value.trim();
  const code = $("roomCode").value.trim();
  socket.emit("room:join", { name, code }, result => {
    if (result.error) return setMessage("entryMessage", result.error);
    setMessage("entryMessage", "");
    enterRoom(result.room);
  });
});
document.querySelectorAll(".amount-option").forEach(btn => btn.addEventListener("click", () => {
  if (!currentRoom || currentRoom.hostId !== myId) return;
  selectedAmount = btn.dataset.amount;
  socket.emit("room:setAmount", selectedAmount, result => {
    if (result && result.error) return setMessage("lobbyMessage", result.error);
    setMessage("lobbyMessage", "");
    document.querySelectorAll(".amount-option").forEach(b => b.classList.toggle("selected", b === btn));
  });
}));
$("startBtn").addEventListener("click", () => {
  socket.emit("race:start", result => { if (result && result.error) setMessage("lobbyMessage", result.error); });
});
$("leaveBtn").addEventListener("click", leaveRoom);
$("backToLobbyBtn").addEventListener("click", () => {
  leaveRoom();
});
function leaveRoom() {
  socket.emit("room:leave");
  currentRoom = null;
  $("typingInput").value = "";
  $("typingInput").disabled = true;
  $("resultPanel").classList.add("hidden");
  show("entry");
}
$("copyCodeBtn").addEventListener("click", async () => {
  if (!currentRoom) return;
  try { await navigator.clipboard.writeText(currentRoom.code); $("copyCodeBtn").textContent = "コピー済み"; }
  catch { $("copyCodeBtn").textContent = currentRoom.code; }
});
$("typingInput").addEventListener("input", () => {
  if (!currentRoom || !hasStartedTyping) return;
  socket.emit("race:typing", $("typingInput").value.toLowerCase().replace(/[^a-z]/g, ""));
});

function beginRaceView(room) {
  show("race");
  $("resultPanel").classList.add("hidden");
  $("backToLobbyBtn").classList.add("hidden");
  $("typingInput").value = "";
  $("typingInput").disabled = true;
  hasStartedTyping = false;
  $("typingProgress").textContent = "0%";
  if ($("promptProgressBar")) $("promptProgressBar").style.width = "0%";
  $("raceHeading").textContent = "まもなくスタート";
  $("japanesePrompt").textContent = room.prompt || "";
  renderRomaji(room.romaji || "", 0);
  let count = 3;
  $("countdown").textContent = count;
  clearInterval(countdownTimer);
  countdownTimer = setInterval(() => {
    count--;
    $("countdown").textContent = count > 0 ? count : "準備";
    if (count <= 0) clearInterval(countdownTimer);
  }, 800);
  renderTracks(room.players);
}
function renderRomaji(target, progressChars) {
  const safe = escapeHtml(target);
  $("romajiPrompt").innerHTML = safe.split("").map((char, i) =>
    '<span class="' + (i < progressChars ? "done" : i === progressChars ? "next" : "") + '">' + escapeHtml(char) + '</span>'
  ).join("");
}
function renderTracks(players) {
  $("raceTracks").innerHTML = players.map((p, i) =>
    '<div class="track-row"><span>' + escapeHtml(p.name) + '</span><div class="track"><div class="track-finish"></div><span class="car" style="left:' + Math.max(2, p.progress * 96) + '%">🏃</span></div></div>'
  ).join("");
}
function updateRace(room) {
  $("japanesePrompt").textContent = room.prompt || "";
  const me = room.players.find(p => p.id === myId);
  const total = (room.romaji || "").length;
  const typed = me ? Math.round(me.progress * total) : 0;
  renderRomaji(room.romaji || "", typed);
  const percent = Math.round((me ? me.progress : 0) * 100);
  $("typingProgress").textContent = percent + "%";
  if ($("promptProgressBar")) $("promptProgressBar").style.width = percent + "%";
  renderTracks(room.players);
  if (room.status === "finished") {
    $("raceHeading").textContent = "レース終了！";
    $("countdown").textContent = "FINISH";
    $("typingInput").disabled = true;
    hasStartedTyping = false;
    const ranking = [...room.players].filter(p => p.finished).sort((a, b) => a.place - b.place);
    $("resultPanel").classList.remove("hidden");
    $("resultPanel").innerHTML = '<h3>🏁 レース結果</h3>' + ranking.map(p =>
      '<div class="result-line">' + p.place + '位　' + escapeHtml(p.name) + (p.id === myId ? '（あなた）' : '') + '</div>'
    ).join("") + (ranking.length ? "" : '<p>完走者はいませんでした。</p>');
    $("backToLobbyBtn").classList.remove("hidden");
  } else if (room.status === "countdown") {
    $("raceHeading").textContent = "まもなくスタート";
  } else {
    $("raceHeading").textContent = "レース中";
  }
}
