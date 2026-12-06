const Database=require("better-sqlite3");
const cfg=require("../config");
const path=require("path"),fs=require("fs");
const dbPath=path.resolve(cfg.databasePath||"./data/vloter.sqlite");
fs.mkdirSync(path.dirname(dbPath),{recursive:true});
const db=new Database(dbPath);
db.pragma("journal_mode = WAL"); db.pragma("foreign_keys = ON");
db.exec(`
CREATE TABLE IF NOT EXISTS telegram_users(id INTEGER PRIMARY KEY, chat_id TEXT UNIQUE NOT NULL, username TEXT NOT NULL, first_name TEXT, linked_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS otps(username TEXT PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, telegram_id TEXT UNIQUE NOT NULL, username TEXT NOT NULL, balance INTEGER DEFAULT 0, role TEXT NOT NULL DEFAULT 'user', created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_seen TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,type TEXT NOT NULL,detail TEXT,amount INTEGER NOT NULL,status TEXT NOT NULL,encrypted_password TEXT,ptero_user_id INTEGER,created_at TEXT DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS transactions(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,order_id TEXT,kind TEXT NOT NULL,amount INTEGER NOT NULL,status TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS topup_requests(id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,amount INTEGER NOT NULL,proof_file_id TEXT,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT DEFAULT CURRENT_TIMESTAMP,reviewed_by TEXT,FOREIGN KEY(user_id) REFERENCES users(id));
`);
const cols=db.prepare("PRAGMA table_info(users)").all().map(x=>x.name);
if(!cols.includes("role")) db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
if(!cols.includes("last_seen")) db.exec("ALTER TABLE users ADD COLUMN last_seen TEXT DEFAULT CURRENT_TIMESTAMP");
const defaults={price_am:"1000",price_panel_1:"10000",price_panel_2:"18000",price_panel_3:"26000",price_panel_4:"34000",price_panel_5:"42000",price_panel_6:"50000",price_panel_7:"58000",price_panel_8:"66000",price_panel_9:"74000",price_panel_10:"82000",price_panel_UNLI:"150000",price_panel_ADP:"0",ptero_domain:cfg.pteroUrl||"",allocation_id:String(cfg.pteroAllocationId||""),channel_id:cfg.telegramChannelId||"",group_id:cfg.telegramGroupId||""};
const put=db.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)");
for(const [k,v] of Object.entries(defaults)) put.run(k,String(v));
function setting(k){return db.prepare("SELECT value FROM settings WHERE key=?").get(k)?.value}
function setSetting(k,v){db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(k,String(v))}
module.exports={db,setting,setSetting};
