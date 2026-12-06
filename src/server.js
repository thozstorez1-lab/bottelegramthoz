const express=require("express"),helmet=require("helmet");
const cfg=require("../config");
const {initTelegram}=require("./telegram");
const app=express();
app.use(helmet());
app.get("/health",(_,res)=>res.json({ok:true,service:"VLOTER ASTRA Telegram",payments:"manual"}));
app.listen(cfg.port||2008,()=>{console.log("VLOTER ASTRA service listening on "+(cfg.port||2008));initTelegram();});
