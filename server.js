const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static("public"));

const rooms = new Map();
const MAX_PLAYERS = 10;

const PROMPTS = {
  short: [
    { jp: "今日はとてもいい天気です。", romaji: "kyouhatotemoiitenkidesu" },
    { jp: "ゲームをみんなで楽しもう。", romaji: "geemuwominnadetanoshimou" },
    { jp: "速く正確に入力しよう。", romaji: "hayakuseikakuninyuuryokushiyou" },
    { jp: "準備ができたら始めよう。", romaji: "junbigadekitarahajimeyou" }
  ],
  normal: [
    { jp: "放課後に友達と公園で待ち合わせをしました。", romaji: "houkagonitomodachitokouendemachiawasewoshimashita" },
    { jp: "新しいことに挑戦すると自分の世界が広がります。", romaji: "atarashiikotonichousensurutokojibunnosekaigahirogarimasu" },
    { jp: "毎日の小さな努力が大きな成長につながります。", romaji: "mainichinochiisanadoryokugaookinaseichounitsunagarimasu" },
    { jp: "周りの人と協力して最後まで頑張りましょう。", romaji: "mawarinohitotokyouryokushitesaigomadeganbarimashou" }
  ],
  long: [
    { jp: "休日には少し早起きをして遠くの町まで出かけてみたいと思います。", romaji: "kyuujitsunihasukoshihayaokiwoshitetookunomachimadedekaketemitaitoomoimasu" },
    { jp: "知らない場所を訪れると今まで気づかなかった発見に出会えることがあります。", romaji: "shiranaibashowotazunerutoimamade kizukanakattahakkennideaerukotogaarimasu".replace(/ /g, "") },
    { jp: "目標を決めて一歩ずつ進んでいけばいつか大きな結果につながるはずです。", romaji: "mokuhyouokimeteippozutsususundeikeba itsuka ookina kekka ni tsunagaruhazudesu".replace(/ /g, "") },
    { jp: "仲間と一緒に考えたり工夫したりする時間はとても大切な経験になります。", romaji: "nakamatoisshonikangaetarikufuushitarisurujikanhatotemotaisetsunakeikenninarimasu" }
  ]
};

function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    amount: room.amount,
    status: room.status,
    prompt: room.prompt ? room.prompt.jp : null,
    romaji: room.prompt ? room.prompt.romaji : null,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, progress: p.progress, finished: p.finished, place: p.place
    }))
  };
}

function broadcastRoom(room) {
  io.to(room.code).emit("room:update", publicRoom(room));
}

function makeCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

io.on("connection", socket => {
  socket.on("room:create", ({ name, amount }, callback = () => {}) => {
    name = String(name || "").trim().slice(0, 12);
    if (!name) return callback({ error: "名前を入力してください。" });
    const code = makeCode();
    const room = {
      code, hostId: socket.id,
      amount: ["short", "normal", "long"].includes(amount) ? amount : "normal",
      status: "waiting", prompt: null, startedAt: null, nextPlace: 1,
      players: new Map()
    };
    room.players.set(socket.id, { id: socket.id, name, progress: 0, typed: "", finished: false, place: null });
    rooms.set(code, room);
    socket.join(code);
    callback({ room: publicRoom(room) });
    broadcastRoom(room);
  });

  socket.on("room:join", ({ name, code }, callback = () => {}) => {
    name = String(name || "").trim().slice(0, 12);
    code = String(code || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!name) return callback({ error: "名前を入力してください。" });
    if (!room) return callback({ error: "ルームが見つかりません。コードを確認してください。" });
    if (room.status !== "waiting") return callback({ error: "このレースはすでに始まっています。" });
    if (room.players.size >= MAX_PLAYERS) return callback({ error: "このルームは満員です（最大10人）。" });
    if ([...room.players.values()].some(p => p.name === name)) return callback({ error: "その名前はすでに使われています。" });
    room.players.set(socket.id, { id: socket.id, name, progress: 0, typed: "", finished: false, place: null });
    socket.join(code);
    callback({ room: publicRoom(room) });
    broadcastRoom(room);
  });

  socket.on("room:setAmount", (amount, callback = () => {}) => {
    const room = [...rooms.values()].find(r => r.players.has(socket.id));
    if (!room) return callback({ error: "ルームに参加していません。" });
    if (room.hostId !== socket.id) return callback({ error: "変更できるのはルーム作成者です。" });
    if (room.status !== "waiting") return callback({ error: "レース開始後は変更できません。" });
    if (!["short", "normal", "long"].includes(amount)) return callback({ error: "文字量の指定が正しくありません。" });
    room.amount = amount;
    broadcastRoom(room);
    callback({ ok: true });
  });

  socket.on("race:start", callback => {
    const room = [...rooms.values()].find(r => r.players.has(socket.id));
    if (!room) return callback && callback({ error: "ルームに参加していません。" });
    if (room.hostId !== socket.id) return callback && callback({ error: "開始できるのはルーム作成者です。" });
    if (room.status !== "waiting") return callback && callback({ error: "レースは開始済みです。" });
    if (room.players.size < 1) return callback && callback({ error: "参加者がいません。" });
    const list = PROMPTS[room.amount];
    room.prompt = list[Math.floor(Math.random() * list.length)];
    room.status = "countdown";
    room.nextPlace = 1;
    for (const p of room.players.values()) {
      p.progress = 0; p.typed = ""; p.finished = false; p.place = null;
    }
    broadcastRoom(room);
    setTimeout(() => {
      if (!rooms.has(room.code) || room.status !== "countdown") return;
      room.status = "racing";
      room.startedAt = Date.now();
      io.to(room.code).emit("race:go", { startedAt: room.startedAt });
      broadcastRoom(room);
    }, 2500);
    if (callback) callback({ ok: true });
  });

  socket.on("race:typing", typed => {
    const room = [...rooms.values()].find(r => r.players.has(socket.id));
    if (!room || room.status !== "racing" || !room.prompt) return;
    const player = room.players.get(socket.id);
    if (player.finished) return;
    typed = String(typed || "").slice(0, room.prompt.romaji.length);
    let correct = 0;
    while (correct < typed.length && typed[correct] === room.prompt.romaji[correct]) correct++;
    player.typed = typed;
    player.progress = correct / room.prompt.romaji.length;
    if (correct === room.prompt.romaji.length) {
      player.finished = true;
      player.place = room.nextPlace++;
      player.finishedAt = Date.now();
    }
    broadcastRoom(room);
    if ([...room.players.values()].every(p => p.finished)) {
      room.status = "finished";
      broadcastRoom(room);
    }
  });

  socket.on("room:leave", () => leaveRoom(socket));
  socket.on("disconnect", () => leaveRoom(socket));
});

function leaveRoom(socket) {
  for (const [code, room] of rooms) {
    if (!room.players.has(socket.id)) continue;
    room.players.delete(socket.id);
    socket.leave(code);
    if (room.players.size === 0) {
      rooms.delete(code);
    } else {
      if (room.hostId === socket.id) room.hostId = room.players.keys().next().value;
      if (room.status === "waiting") broadcastRoom(room);
      else {
        broadcastRoom(room);
        if ([...room.players.values()].every(p => p.finished)) {
          room.status = "finished";
          broadcastRoom(room);
        }
      }
    }
    break;
  }
}

server.listen(PORT, () => console.log("Typing race server listening on " + PORT));
