const TelegramBot=require("node-telegram-bot-api");
const crypto=require("crypto"),cfg=require("../config");
const {db,setting,setSetting}=require("./db");
const {createUser}=require("./pterodactyl");
let bot=null;
const admins=new Set((cfg.telegramAdminIds||[]).map(String));
const sessions=new Map();
const money=n=>"Rp"+Number(n||0).toLocaleString("id-ID");
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const isAdmin=id=>admins.has(String(id));
const id=()=> "VLA-"+crypto.randomBytes(6).toString("hex").toUpperCase();
const userByChat=cid=>db.prepare("SELECT * FROM users WHERE telegram_id=?").get(String(cid));
const tgByChat=cid=>db.prepare("SELECT * FROM telegram_users WHERE chat_id=?").get(String(cid));
function getUser(cid,username){
 let u=userByChat(cid);
 if(!u){const r=db.prepare("INSERT INTO users(telegram_id,username) VALUES(?,?)").run(String(cid),username||"telegram");u=db.prepare("SELECT * FROM users WHERE id=?").get(r.lastInsertRowid);}
 db.prepare("UPDATE users SET username=COALESCE(?,username),last_seen=CURRENT_TIMESTAMP WHERE id=?").run(username||null,u.id);
 return db.prepare("SELECT * FROM users WHERE id=?").get(u.id);
}
function card(title,body=""){
 const cleanTitle=String(title).toUpperCase();
 return `<b>✦ V L O T E R   A S T R A</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n<b>▰ ${cleanTitle}</b>\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n${body}\n<code>━━━━━━━━━━━━━━━━━━━━</code>\n<tg-spoiler>◆ Secure • Fast • Reliable</tg-spoiler>\n<i>VLOTER ASTRA  •  Management System</i>`;
}
function section(name,body){return `<b>◈ ${name}</b>\n${body}`;}
function infoLine(label,value){return ` <code>┊</code> <b>${label}</b>  ${value}`;}
function statusLine(label,value){return ` ${value}  <b>${label}</b>`;}
function send(cid,text,extra={}){return bot.sendMessage(cid,text,{parse_mode:"HTML",disable_web_page_preview:true,...extra});}
function edit(cid,mid,text,markup){return bot.editMessageText(text,{chat_id:cid,message_id:mid,parse_mode:"HTML",disable_web_page_preview:true,reply_markup:markup}).catch(()=>send(cid,text,{reply_markup:markup}));}
function notifyBoth(text){
 const targets=[setting("group_id")||cfg.telegramGroupId,setting("channel_id")||cfg.telegramChannelId].filter(Boolean);
 for(const target of [...new Set(targets)]) send(target,text).catch(e=>console.error("Notify:",e.message));
}
function mainKeys(cid){
 const u=userByChat(cid), reseller=u?.role==="reseller";
 const rows=[
  [{text:"🛍  BELI PANEL",callback_data:"buy"},{text:"💠  TOP UP SALDO",callback_data:"topup"}],
  [{text:"👤  PROFIL SAYA",callback_data:"profile"},{text:"🧾  RIWAYAT",callback_data:"history"}],
  [{text:"🧰  TOOLS CENTER",callback_data:"tools"},{text:"🌐  BAHASA",callback_data:"language"}],
  [{text:"💎  AM SUPPORT  •  Rp1.000",callback_data:"am_service"}]
 ];
 if(reseller) rows.splice(1,0,[{text:"🤝  RESELLER CENTER",callback_data:"reseller"}]);
 if(isAdmin(cid)) rows.push([{text:"⚙️  ADMIN CONSOLE",callback_data:"admin"}]);
 return {inline_keyboard:rows};
}
const adminKeys=()=>({inline_keyboard:[
 [{text:"📊  OVERVIEW",callback_data:"stats"},{text:"💰  PRICE MANAGER",callback_data:"prices_admin"}],
 [{text:"➕  CREDIT BALANCE",callback_data:"add_balance"},{text:"🤝  GRANT RESELLER",callback_data:"add_reseller"}],
 [{text:"🕓  TOP UP REVIEW",callback_data:"pending_topups"}],
 [{text:"🛠  SYSTEM SETTINGS",callback_data:"settings"}],
 [{text:"↩  BACK TO MENU",callback_data:"home"}]
]});
function ask(cid,state,prompt){sessions.set(String(cid),state);return send(cid,card("INPUT DIPERLUKAN",prompt),{reply_markup:{inline_keyboard:[[{text:"✕  CANCEL",callback_data:"cancel"}]]}});}
function panelPrices(){return ["1","2","3","4","5","6","7","8","9","10","UNLI","ADP"].map(k=>({key:k,price:Number(setting("price_panel_"+k)||0)}));}
async function startPanel(cid,key){
 sessions.set(String(cid),{step:"panel_username",packageKey:key});
 return send(cid,card("BUAT AKUN PANEL",`Paket: <b>${esc(key==="UNLI"?"UNLIMITED":key==="ADP"?"ADP":key+" GB")}</b>\n<i>STEP 01 / ACCOUNT</i>\nKirim username untuk akun Pterodactyl kamu.`),{reply_markup:{inline_keyboard:[[{text:"✕  CANCEL",callback_data:"cancel"}]]}});
}
async function handleText(msg){
 const cid=msg.chat.id,s=sessions.get(String(cid)); if(!s||!msg.text)return;
 const value=msg.text.trim(); if(value.startsWith("/"))return;
 if(s.step==="panel_username"){
  if(!/^[A-Za-z0-9_-]{3,24}$/.test(value))return send(cid,"Username harus 3–24 karakter dan hanya boleh berisi huruf, angka, _ atau -.");
  s.username=value;s.step="panel_email";return send(cid,card("EMAIL","<i>STEP 02 / CONTACT</i>\nMasukkan alamat email yang valid."));
 }
 if(s.step==="panel_email"){
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))return send(cid,"Alamat email belum valid. Periksa kembali format email kamu.");
  s.email=value;s.step="panel_password";return send(cid,card("PASSWORD","<i>STEP 03 / SECURITY</i>\nBuat password sementara minimal 12 karakter. Gunakan password unik dan jangan kirim password pribadi."));
 }
 if(s.step==="panel_password"){
  if(value.length<12||value.length>128)return send(cid,"Password harus terdiri dari 12–128 karakter.");
  sessions.delete(String(cid));
  const u=getUser(cid,msg.from.username),key=s.packageKey,admin=isAdmin(cid),reseller=u.role==="reseller";
  if(key==="ADP"&&!admin)return send(cid,card("AKSES DITOLAK","ADP hanya dapat dibuat oleh admin."));
  if(!admin&&!reseller&&u.balance<Number(setting("price_panel_"+key)||0))return send(cid,card("SALDO TIDAK CUKUP","Saldo belum mencukupi. Silakan ajukan top up manual."));
  if(!cfg.pteroUrl||!cfg.pteroAppKey||cfg.pteroAppKey==="ISI_PLTA_BARU")return send(cid,card("KONFIGURASI BELUM LENGKAP","Layanan belum siap. Admin perlu menyelesaikan konfigurasi domain dan Application API key."));
  await send(cid,card("MEMPROSES","Membuat akun di panel Pterodactyl…"));
  try{
   const p=await createUser({username:s.username,email:s.email,password:value,firstName:s.username,lastName:"VLOTER"});
   const price=(admin||reseller)?0:Number(setting("price_panel_"+key)||0);
   const order=id();
   const tx=db.transaction(()=>{
    if(!admin&&!reseller){const r=db.prepare("UPDATE users SET balance=balance-? WHERE id=? AND balance>=?").run(price,u.id,price);if(!r.changes)throw Error("Saldo berubah atau tidak cukup; transaksi dibatalkan.");}
    db.prepare("INSERT INTO orders(id,user_id,type,detail,amount,status,ptero_user_id) VALUES(?,?,'panel',?,?,'completed',?)").run(order,u.id,`${key} | ${s.username} | ${s.email}`,price,p.id);
    db.prepare("INSERT INTO transactions(id,user_id,order_id,kind,amount,status) VALUES(?,?,?,'purchase',?,'paid')").run(id(),u.id,order,price);
   });tx();
   const domain=cfg.pteroUrl;
   const body=`Order: <code>${order}</code>\nUsername: <code>${esc(s.username)}</code>\nEmail: <code>${esc(s.email)}</code>\nPaket: <b>${esc(key)}</b>\nDomain: ${esc(domain)}\nUser ID: <code>${p.id}</code>\nBiaya: <b>${price?money(price):"GRATIS"}</b>`;
   await send(cid,card("AKUN PANEL BERHASIL",body),{reply_markup:mainKeys(cid)});
   notifyBoth(card("AKUN PANEL DIBUAT",`Order: <code>${order}</code>\nUser: <code>${esc(s.username)}</code>\nPaket: ${esc(key)}\nPemesan: <code>${cid}</code>\nBiaya: ${price?money(price):"GRATIS"}`));
  }catch(e){console.error("Pterodactyl:",e.message);send(cid,card("GAGAL MEMBUAT AKUN",esc(e.message)),{reply_markup:mainKeys(cid)});}
  return;
 }
 if(s.step==="topup_amount"){
  const amount=Number(value);if(!Number.isSafeInteger(amount)||amount<1000||amount>10000000)return send(cid,"Nominal tidak valid. Masukkan angka antara Rp1.000–Rp10.000.000.");
  s.amount=amount;s.step="topup_proof";return send(cid,card("BUKTI TRANSFER",`Nominal: <b>${money(amount)}</b>\nKirim foto bukti transfer sebagai foto Telegram. Admin akan memeriksa secara manual.`));
 }
 if(s.step==="add_balance"||s.step==="add_reseller"){
  const m=value.match(/^(\d{5,15})(?:\s+(\d+))?$/);if(!m)return send(cid,"Format ID Telegram [nominal].");
  if(s.step==="add_balance"){
   const amount=Number(m[2]);if(!amount)return send(cid,"Contoh: <code>123456789 25000</code>");
   const u=getUser(m[1],"tg"+m[1]);db.prepare("UPDATE users SET balance=balance+? WHERE id=?").run(amount,u.id);
   sessions.delete(String(cid));send(m[1],card("SALDO MASUK",`Admin menambahkan ${money(amount)}.`)).catch(()=>{});
   return send(cid,card("SALDO DITAMBAHKAN",`${m[1]} • ${money(amount)}`),{reply_markup:adminKeys()});
  }
  const u=getUser(m[1],"tg"+m[1]);db.prepare("UPDATE users SET role='reseller' WHERE id=?").run(u.id);
  sessions.delete(String(cid));send(m[1],card("AKSES RESELLER AKTIF","Kamu sekarang dapat membuat akun panel 1–10 GB dan UNLI secara gratis. ADP tetap khusus admin.")).catch(()=>{});
  notifyBoth(card("RESELLER BARU",`Telegram ID: <code>${m[1]}</code>`));
  return send(cid,card("RESELLER DITAMBAHKAN",`ID: <code>${m[1]}</code>`),{reply_markup:adminKeys()});
 }
 if(s.step==="set_price"){
  const m=value.match(/^([1-9]|10|UNLI|ADP)\s+(\d+)$/i);if(!m)return send(cid,"Contoh: <code>2 15000</code>");
  setSetting("price_panel_"+m[1].toUpperCase(),Number(m[2]));sessions.delete(String(cid));return send(cid,card("HARGA DIPERBARUI",`${m[1]} • ${money(m[2])}`),{reply_markup:adminKeys()});
 }
}
async function onPhoto(msg){
 const cid=msg.chat.id,s=sessions.get(String(cid));if(!s||s.step!=="topup_proof")return;
 const u=getUser(cid,msg.from.username),proof=msg.photo[msg.photo.length-1].file_id,req=id();
 db.prepare("INSERT INTO topup_requests(id,user_id,amount,proof_file_id) VALUES(?,?,?,?)").run(req,u.id,s.amount,proof);
 sessions.delete(String(cid));
 await send(cid,card("BUKTI DITERIMA",`Request: <code>${req}</code>\nNominal: <b>${money(s.amount)}</b>\nStatus: MENUNGGU VERIFIKASI ADMIN`),{reply_markup:mainKeys(cid)});
 const text=card("TOP UP MENUNGGU VERIFIKASI",`Request: <code>${req}</code>\nUser ID: <code>${cid}</code>\nNominal: <b>${money(s.amount)}</b>`);
 const targets=[...new Set([...(cfg.telegramAdminIds||[]).map(String),setting("group_id")||cfg.telegramGroupId,setting("channel_id")||cfg.telegramChannelId].filter(Boolean))];
 for(const t of targets){
  try{await bot.sendPhoto(t,proof,{caption:text,parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"✅ APPROVE",callback_data:"approve_"+req},{text:"❌ REJECT",callback_data:"reject_"+req}]]}});}catch(e){console.error("Proof forward:",e.message);}
 }
}
async function onCallback(q){
 const cid=q.message.chat.id,mid=q.message.message_id,d=q.data;await bot.answerCallbackQuery(q.id).catch(()=>{});
 if(d==="home")return edit(cid,mid,card("MENU UTAMA","Silakan pilih modul yang ingin kamu akses."),mainKeys(cid));
 if(d==="cancel"){sessions.delete(String(cid));return edit(cid,mid,card("DIBATALKAN","Kembali ke menu."),mainKeys(cid));}
 if(d==="profile"){
  const u=getUser(cid,q.from.username);return edit(cid,mid,card("INFORMASI PENGGUNA",`${section("ACCOUNT DETAILS",infoLine("Telegram ID",`<code>${cid}</code>`)+"\n"+infoLine("Nama",esc(q.from.first_name||"-"))+"\n"+infoLine("Username",`@${esc(q.from.username||"-")}`)+"\n"+infoLine("Role",`<b>${esc(u.role.toUpperCase())}</b>`))}\n\n${section("WALLET",`<b>${isAdmin(cid)?"∞  UNLIMITED":money(u.balance)}</b>`)}`),mainKeys(cid));
 }
 if(d==="buy"||d==="reseller"){
  const u=getUser(cid,q.from.username),res=d==="reseller"&&u.role==="reseller";
  if(d==="reseller"&&!res)return;
  const rows=panelPrices().filter(x=>x.key!=="ADP").map(x=>[{text:`${x.key==="UNLI"?"UNLI":x.key+" GB"} • ${res||isAdmin(cid)?"GRATIS":money(x.price)}`,callback_data:"pack_"+x.key}]);
  if(isAdmin(cid))rows.push([{text:"🛡️ BUAT ADP (ADMIN)",callback_data:"pack_ADP"}]);
  rows.push([{text:"↩  BACK TO MENU",callback_data:"home"}]);
  return edit(cid,mid,card(res?"RESELLER • PANEL GRATIS":"PILIH PAKET","<i>SELECT YOUR PACKAGE</i>\nPilih paket akun yang tersedia untuk melanjutkan."),{inline_keyboard:rows});
 }
 if(d.startsWith("pack_")){const k=d.slice(5);if(k==="ADP"&&!isAdmin(cid))return;return startPanel(cid,k);}
 if(d==="topup"){sessions.set(String(cid),{step:"topup_amount"});return send(cid,card("TOP UP MANUAL","<i>MANUAL PAYMENT REQUEST</i>\n\n① Masukkan nominal top up.\n② Kirim foto bukti pembayaran.\n③ Tunggu verifikasi admin.\n\n<code>MIN  Rp1.000   •   MAX  Rp10.000.000</code>\nPastikan transfer hanya ke tujuan resmi dari admin."));}
 if(d==="history"){
  const u=userByChat(cid);const rows=u?db.prepare("SELECT id,type,amount,status,created_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 8").all(u.id):[];
  return edit(cid,mid,card("RIWAYAT",rows.length?rows.map((x,i)=>`<b>${i+1}. ${String(x.type).toUpperCase()}</b>\n<code>${x.id}</code>  •  ${money(x.amount)}  •  ${String(x.status).toUpperCase()}`).join("\n\n"):"Belum ada aktivitas transaksi.\n<i>Riwayat akan muncul setelah kamu menggunakan layanan.</i>"),mainKeys(cid));
 }
 if(d==="tools")return edit(cid,mid,card("TOOLS","<i>UTILITY & SYSTEM INFORMATION</i>\n\n🟢 Status bot\n🔹 Informasi koneksi panel\n🔹 Panduan keamanan akun\n🔹 Bantuan penggunaan layanan\n\n<tg-spoiler>Fitur yang mengganggu atau menyerang server tidak disediakan.</tg-spoiler>"),mainKeys(cid));
 if(d==="language")return edit(cid,mid,card("BAHASA","🇮🇩 <b>Bahasa Indonesia</b>\nBahasa antarmuka saat ini aktif."),mainKeys(cid));
 if(d==="am_service"){
  const u=getUser(cid,q.from.username),price=1000;
  if(!isAdmin(cid)&&u.balance<price)return edit(cid,mid,card("SALDO TIDAK CUKUP","Layanan bantuan AM resmi seharga Rp1.000. Top up manual terlebih dahulu."),mainKeys(cid));
  const order=id();db.transaction(()=>{if(!isAdmin(cid)){const r=db.prepare("UPDATE users SET balance=balance-1000 WHERE id=? AND balance>=1000").run(u.id);if(!r.changes)throw Error("Saldo tidak cukup.");}
   db.prepare("INSERT INTO orders(id,user_id,type,detail,amount,status) VALUES(?,?,'am_support','Bantuan penggunaan/instalasi resmi',1000,'pending')").run(order,u.id);
  })();
  notifyBoth(card("ORDER AM SUPPORT",`Order: <code>${order}</code>\nUser: <code>${cid}</code>\nHarga: <b>Rp1.000</b>\nLayanan: bantuan penggunaan/instalasi resmi`));
  return edit(cid,mid,card("ORDER DITERIMA",`Order: <code>${order}</code>\nHarga: <b>Rp1.000</b>\nAdmin akan menghubungi untuk bantuan resmi. Bot tidak mengaktifkan Premium atau melewati verifikasi pembelian.`),mainKeys(cid));
 }
 if(d==="admin"){if(!isAdmin(cid))return;return edit(cid,mid,card("ADMIN CONTROL","<i>CONTROL DESK  /  OWNER ACCESS</i>\n\n▸ Manajemen pengguna & saldo\n▸ Persetujuan top up manual\n▸ Hak akses reseller\n▸ Harga layanan & konfigurasi"),adminKeys());}
 if(!isAdmin(cid))return;
 if(d==="add_balance")return ask(cid,{step:"add_balance"},"Kirim <code>ID_TELEGRAM NOMINAL</code>.");
 if(d==="add_reseller")return ask(cid,{step:"add_reseller"},"Kirim ID Telegram pengguna yang akan dijadikan reseller.");
 if(d==="prices_admin")return edit(cid,mid,card("ATUR HARGA","Pilih paket, lalu kirim format PAKET NOMINAL."),{inline_keyboard:[...panelPrices().map(x=>[{text:`${x.key} • ${money(x.price)}`,callback_data:"setprice_"+x.key}]),[{text:"↩  ADMIN CONSOLE",callback_data:"admin"}]]});
 if(d.startsWith("setprice_"))return ask(cid,{step:"set_price"},"Kirim contoh: <code>2 15000</code>.");
 if(d==="stats"){const users=db.prepare("SELECT COUNT(*) n FROM users").get().n,orders=db.prepare("SELECT COUNT(*) n FROM orders").get().n;return edit(cid,mid,card("DASHBOARD",`Pengguna: ${users}\nPesanan: ${orders}`),adminKeys());}
 if(d==="pending_topups"){const rows=db.prepare("SELECT * FROM topup_requests WHERE status='pending' ORDER BY created_at DESC LIMIT 10").all();return edit(cid,mid,card("TOP UP PENDING",rows.length?rows.map(x=>`${x.id} • ${money(x.amount)} • user #${x.user_id}`).join("\n"):"Tidak ada request."),adminKeys());}
 if(d.startsWith("approve_")||d.startsWith("reject_")){
  const [action,req]=d.split("_"),r=db.prepare("SELECT * FROM topup_requests WHERE id=? AND status='pending'").get(req);if(!r)return bot.answerCallbackQuery(q.id,{text:"Permintaan ini sudah ditinjau sebelumnya."});
  if(action==="approve"){
   db.transaction(()=>{db.prepare("UPDATE topup_requests SET status='approved',reviewed_by=? WHERE id=?").run(String(cid),req);db.prepare("UPDATE users SET balance=balance+? WHERE id=?").run(r.amount,r.user_id);db.prepare("INSERT INTO transactions(id,user_id,order_id,kind,amount,status) VALUES(?,?,?,'topup',?,'paid')").run(id(),r.user_id,req,r.amount);})();
   const target=db.prepare("SELECT telegram_id FROM users WHERE id=?").get(r.user_id).telegram_id;send(target,card("TOP UP DISETUJUI",`${money(r.amount)} telah ditambahkan ke saldo.`)).catch(()=>{});
   notifyBoth(card("TOP UP APPROVED",`Request: <code>${req}</code>\nNominal: ${money(r.amount)}`));
  }else{db.prepare("UPDATE topup_requests SET status='rejected',reviewed_by=? WHERE id=?").run(String(cid),req);const target=db.prepare("SELECT telegram_id FROM users WHERE id=?").get(r.user_id).telegram_id;send(target,card("TOP UP DITOLAK","Silakan hubungi admin jika ada kekeliruan.")).catch(()=>{});}
  return edit(cid,mid,card("REQUEST DIPROSES",`${req} • ${action.toUpperCase()}`),adminKeys());
 }
 if(d==="settings")return edit(cid,mid,card("PENGATURAN","Group ID dan Channel ID dibaca dari config.js atau tabel settings. PLTA dan domain wajib diatur di config.js.\n\nAuto-delete 48 jam belum dijalankan: API yang ada belum menyediakan data aktivitas server yang dapat dipercaya. Sistem tidak akan menghapus server hanya berdasarkan aktivitas chat bot."),adminKeys());
}
function initTelegram(){
 if(!cfg.telegramBotToken||cfg.telegramBotToken==="ISI_TOKEN_BOT_BARU"){console.warn("Isi token bot baru pada config.js");return;}
 bot=new TelegramBot(cfg.telegramBotToken,{polling:true});
 bot.on("polling_error",e=>console.error("Telegram polling:",e.message));
 bot.on("callback_query",q=>onCallback(q).catch(e=>console.error("Callback:",e.message)));
 bot.on("photo",m=>onPhoto(m).catch(e=>console.error("Photo:",e.message)));
 bot.on("message",m=>{
  if(m.text==="/start"){const u=getUser(m.chat.id,m.from.username);db.prepare("INSERT INTO telegram_users(chat_id,username,first_name) VALUES(?,?,?) ON CONFLICT(chat_id) DO UPDATE SET username=excluded.username,first_name=excluded.first_name,linked_at=CURRENT_TIMESTAMP").run(String(m.chat.id),m.from.username||"telegram",m.from.first_name||"");return send(m.chat.id,card("CONTROL CENTER",`${section("IDENTITAS PENGGUNA",infoLine("Telegram ID",`<code>${m.chat.id}</code>`)+"\n"+infoLine("Nama",`<b>${esc(m.from.first_name||"Pengguna")}</b>`)+"\n"+infoLine("Username",`@${esc(m.from.username||"-")}`)+"\n"+infoLine("Akses",`<b>${u.role.toUpperCase()}</b>`))}\n\n${section("STATUS LAYANAN",statusLine("Bot online","🟢")+"\n"+statusLine("Mode transaksi","🔹 Manual review"))}\n\n<i>Pilih layanan melalui tombol navigasi di bawah.</i>`),{reply_markup:mainKeys(m.chat.id)});}
  if(m.text==="/admin"&&isAdmin(m.from.id))return send(m.chat.id,card("ADMIN CONTROL","Panel admin VLOTER ASTRA."),{reply_markup:adminKeys()});
  if(m.text)handleText(m).catch(e=>console.error("Text:",e.message));
 });
 console.log("VLOTER ASTRA bot started.");
}
module.exports={initTelegram,notify:notifyBoth,sendToUser:(cid,t)=>bot&&send(cid,t),isAdmin};
