const axios=require("axios"),cfg=require("../config");
async function createUser({username,email,password,firstName,lastName}){
 const domain=String(cfg.pteroUrl||"").replace(/\/+$/,"");
 if(!domain||!cfg.pteroAppKey||cfg.pteroAppKey==="ISI_PLTA_BARU")throw Error("Domain Pterodactyl dan PLTA belum dikonfigurasi.");
 const url=new URL("/api/application/users",domain).toString();
 const r=await axios.post(url,{username,email,first_name:firstName||username,last_name:lastName||"VLOTER",password},{
  headers:{Authorization:"Bearer "+cfg.pteroAppKey,Accept:"Application/vnd.pterodactyl.v1+json","Content-Type":"application/json"},timeout:20000
 });
 return r.data.attributes;
}
module.exports={createUser};
