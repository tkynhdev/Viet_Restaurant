// Only explicit business fields belong here. Never pass request bodies or session objects as details.
module.exports = function record(tx, actor, action, entityId, details) {
    const { id:actorId, username, role } = actor;
    return tx.staffActivity.create({data:{actorId,username,role,action,entityId,details}});
};
