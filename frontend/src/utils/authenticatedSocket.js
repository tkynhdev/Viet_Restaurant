import { io } from 'socket.io-client';

export const createAuthenticatedSocket = () => io(import.meta.env.VITE_API_URL, {
    autoConnect: false,
    auth: callback => callback({ token: localStorage.getItem('token') })
});
