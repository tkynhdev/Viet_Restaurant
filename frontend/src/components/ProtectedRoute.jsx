import { useEffect } from 'react';
import { getCurrentUser } from '../utils/savedState';
import { Navigate, useLocation } from 'react-router-dom';

const getFallbackPath = (role) => {
    switch (role) {
        case 'CHEF':
            return '/kitchen';
        case 'ADMIN':
            return '/dashboard';
        case 'CASHIER':
        case 'STAFF':
            return '/admin/orders';
        default:
            return '/';
    }
};

const ProtectedRoute = ({ children, allowedRoles }) => {
    const location = useLocation();
    const token = localStorage.getItem('token');
    const user = getCurrentUser();

    useEffect(() => {
        if (!token) return;
        let active = true, checking = false;
        const validate = async () => {
            if (checking || document.hidden || !navigator.onLine) return;
            checking = true;
            try {
                const response = await fetch((import.meta.env.VITE_API_URL || '') + '/api/auth/me', {
                    headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000)
                });
                if (active && [401, 403].includes(response.status) && token === localStorage.getItem('token')) {
                    localStorage.removeItem('token');
                    localStorage.removeItem('user');
                    window.location.replace('/login');
                }
            } catch { /* A network outage must not sign the user out. */ }
            finally { checking = false; }
        };
        const events = ['online', 'pageshow', 'session-check'];
        for (const event of events) window.addEventListener(event, validate);
        document.addEventListener('visibilitychange', validate);
        const timer = setInterval(validate, 60000);
        void validate();
        return () => {
            active = false;
            clearInterval(timer);
            for (const event of events) window.removeEventListener(event, validate);
            document.removeEventListener('visibilitychange', validate);
        };
    }, [token]);
    if (!token || !user) {
        return <Navigate to="/login" replace state={location.pathname === '/profile' ? { from: '/profile' } : undefined} />;
    }

    if (allowedRoles && !allowedRoles.includes(user.role)) {
        return <Navigate to={getFallbackPath(user.role)} replace />;
    }

    return children;
};

export default ProtectedRoute;
