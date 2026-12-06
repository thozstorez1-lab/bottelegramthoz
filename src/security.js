const crypto=require("crypto"),jwt=require("jsonwebtoken"),cfg=require("../config");
function key(){if(!/^[a-fA-F0-9]{64}$/.test(cfg.encryptionKey))throw Error("ENCRYPTION_KEY harus 64 karakter hex.");return Buffer.from(cfg.encryptionKey,"hex")}
function encrypt(text){const iv=crypto.randomBytes(12),c=crypto.createCipheriv("aes-256-gcm",key(),iv);const data=Buffer.concat([c.update(text,"utf8"),c.final()]);return [iv.toString("hex"),c.getAuthTag().toString("hex"),data.toString("hex")].join(":")}
function decrypt(s){const [iv,tag,data]=s.split(":");const d=crypto.createDecipheriv("aes-256-gcm",key(),Buffer.from(iv,"hex"));d.setAuthTag(Buffer.from(tag,"hex"));return Buffer.concat([d.update(Buffer.from(data,"hex")),d.final()]).toString("utf8")}
function hashOtp(code){return crypto.createHash("sha256").update(code).digest("hex")}
function sign(user){return jwt.sign({uid:user.id,tg:user.telegram_id,username:user.username},cfg.jwtSecret,{expiresIn:cfg.sessionTtlSeconds})}
function auth(req,res,next){try{const h=req.headers.authorization||"";const t=h.startsWith("Bearer ")?h.slice(7):"";req.session=jwt.verify(t,cfg.jwtSecret);next()}catch{return res.status(401).json({message:"Sesi tidak valid atau sudah berakhir."})}}
module.exports={encrypt,decrypt,hashOtp,sign,auth};
