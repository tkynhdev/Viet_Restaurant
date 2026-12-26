const Joi = require('joi');
const descriptor = Joi.array().length(128).items(Joi.number().strict().min(-1).max(1).required()).required().custom((v,h)=>v.reduce((s,n)=>s+n*n,0)>0.01?v:h.error('any.invalid'));
const coordinates = Joi.object({latitude:Joi.number().strict().min(-90).max(90).required(),longitude:Joi.number().strict().min(-180).max(180).required(),accuracy:Joi.number().strict().min(0).max(1000).required()}).required();
const hasFace = value => !descriptor.validate(value).error;
function distance(a,b) {
    if(!hasFace(a)||!hasFace(b))return Infinity;
    return Math.sqrt(a.reduce((sum,v,i)=>sum+(v-b[i])**2,0));
}
function distanceToShop(location) {
    const phi=10.855022*Math.PI/180, other=location.latitude*Math.PI/180;
    const delta=(location.longitude-106.785327)*Math.PI/180;
    const h=Math.sin((other-phi)/2)**2+Math.cos(phi)*Math.cos(other)*Math.sin(delta/2)**2;
    return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
// Client-reported coordinates and descriptors can be spoofed. This validates
// submissions server-side; it is not hardware attestation or proof of liveness.
module.exports={descriptor,coordinates,hasFace,distance,distanceToShop};
