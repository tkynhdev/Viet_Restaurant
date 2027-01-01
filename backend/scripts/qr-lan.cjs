// Local Wi-Fi demo: expose only the compiled storefront QR route, never Vite or the admin API.
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');

function serveQr(host, dist, apiPort=5000, port=5174) {
    const network = Object.values(os.networkInterfaces()).flat().find(n=>n.address===host && n.family==='IPv4');
    if(!network || !/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) throw Error('Select a private Wi-Fi IPv4 address');
    const local = ip => ip.split('.').map((octet,i)=>Number(octet)&Number(network.netmask.split('.')[i])).join('.');
    const app = express();
    const html=fs.readFileSync(path.resolve(dist,'app.html'),'utf8').replace('</head>','<meta name="qr-lan" content="1"></head>');
    app.disable('x-powered-by');
    app.use((req,res,next)=>{
        if(local(req.socket.remoteAddress)!==local(host) || req.headers.host!==host+':'+port ||
           (req.headers.origin && req.headers.origin!=='http://'+host+':'+port))return res.sendStatus(403);
        res.set({'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
        next();
    });
    app.get(/^\/table-order\/\d+\/[a-f0-9]{64}\/?$/,(_req,res)=>res.type('html').send(html));
    app.use('/assets',express.static(path.resolve(dist,'assets'),{index:false,redirect:false}));
    app.use((req,res)=>{
        const qr=/^\/api\/tables\/\d+\/qr\/[a-f0-9]{64}(?:\/(?:join|opening|visits\/[a-f0-9-]{36}\/(?:orders|participate|requests|split)))?$/;
        const photo=/^\/uploads\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:jpe?g|png|webp|avif)$/i;
        if(!(['GET','POST'].includes(req.method)&&qr.test(req.path)) &&
           !(req.method==='GET' && photo.test(req.path)))return res.sendStatus(404);
        const headers={};
        for(const h of ['x-table-visit-token','content-type','content-length']) if(req.headers[h])headers[h]=req.headers[h];
        const upstream=http.request({host:'127.0.0.1',port:apiPort,path:req.path,method:req.method,headers,timeout:15000},reply=>{
            res.status(reply.statusCode);
            if(reply.headers['content-type'])res.set('Content-Type',reply.headers['content-type']);
            reply.pipe(res);
        });
        upstream.on('timeout',()=>upstream.destroy());
        upstream.on('error',()=>{if(!res.headersSent)res.sendStatus(502);else res.end()});
        req.pipe(upstream);
    });
    return app.listen(port,host,()=>console.log('Guest QR Wi-Fi http://'+host+':'+port));
}
module.exports=serveQr;
if(require.main===module)serveQr(process.argv[2],process.argv[3]||path.resolve(__dirname,'../../frontend/dist'));
