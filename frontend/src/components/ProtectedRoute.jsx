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
    let user = null;

    try {
        user = JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
        user = null;
    }

    if (!token || !user) {
        return <Navigate to="/login" replace state={location.pathname === '/profile' ? { from: '/profile' } : undefined} />;
    }

    if (allowedRoles && !allowedRoles.includes(user.role)) {
        return <Navigate to={getFallbackPath(user.role)} replace />;
    }

    return children;
};

export default ProtectedRoute;
