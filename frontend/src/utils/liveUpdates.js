export function subscribeUpdates(socket, topic, refresh, env = window) {
    const doc = env.document;
    let timer, last = Date.now();
    let dirty = false;
    function schedule() {
        dirty = true;
        if (timer || doc.hidden || !env.navigator.onLine) return;
        timer = env.setTimeout(() => {
            timer = null;
            if (doc.hidden || !env.navigator.onLine) return;
            last = Date.now();
            dirty = false;
            refresh();
        }, 400);
    }
    const change = topics => { if (Array.isArray(topics) && topics.includes(topic)) schedule(); };
    const visible = () => { if (!doc.hidden) schedule(); };
    const connect = () => { if (dirty || Date.now() - last > 1500) schedule(); };
    const disconnected = () => { dirty = true; };
    socket.on('reports_changed', change);
    socket.on('disconnect', disconnected);
    socket.on('connect', connect);
    doc.addEventListener('visibilitychange', visible);
    env.addEventListener('online', schedule);
    const fallback = env.setInterval(() => {
        if (!doc.hidden && Date.now() - last >= (socket.connected ? 60000 : 15000)) schedule();
    }, 15000);
    socket.connect();
    return () => {
        env.clearTimeout(timer);
        env.clearInterval(fallback);
        doc.removeEventListener('visibilitychange', visible);
        env.removeEventListener('online', schedule);
        socket.off('reports_changed', change);
        socket.off('connect', connect);
        socket.off('disconnect', disconnected);
        socket.disconnect();
    };
}
