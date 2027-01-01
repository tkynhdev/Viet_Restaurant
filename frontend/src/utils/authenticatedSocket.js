import { io } from 'socket.io-client';

export const createAuthenticatedSocket = () => {
    const socket = io(import.meta.env.VITE_API_URL, {
        autoConnect: false,
        auth: callback => callback({ token: localStorage.getItem('token') })
    });
    socket.on('disconnect', reason => {
        if (reason === 'io server disconnect') window.dispatchEvent(new Event('session-check'));
    });
    return socket;
};
