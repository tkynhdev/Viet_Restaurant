import CulinaryHeader from './components/CulinaryHeader'
import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import './App.css';
import './DesignPolish.css';
import './EditorialTheme.css';

import { CartProvider } from './context/CartContext';

const VirtualTour = lazy(() => import('./components/VirtualTour'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const CashShiftPage = lazy(() => import('./pages/CashShiftPage'));
const DishReport = lazy(() => import('./pages/DishReport'));
const MembersPage = lazy(() => import('./pages/MembersPage'));
const HealthPage = lazy(() => import('./pages/HealthPage'));
const BackupPage = lazy(() => import('./pages/BackupPage'));
const ActivityPage = lazy(() => import('./pages/ActivityPage'));
const InventoryPage = lazy(() => import('./pages/InventoryPage'));
const MenuPage = lazy(() => import('./pages/MenuPage'));
const culinaryLocal = import.meta.env.CULINARY_LOCAL
function CulinaryHome() {
  useEffect(() => { window.location.replace('/index.html' + location.search + location.hash) }, [])
  return null
}

const HomePage = lazy(() => import('./pages/HomePage'));
const AdminVoucherPage = lazy(() => import('./pages/AdminVoucherPage'));
const TableOrderPage = lazy(() => import('./pages/TableOrderPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const CartPage = lazy(() => import('./pages/CartPage'));
const AdminOrderPage = lazy(() => import('./pages/AdminOrderPage'));
const TableManagerPage = lazy(() => import('./pages/TableManagerPage'));
const PaymentResult = lazy(() => import('./pages/PaymentResult'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const StaffPage = lazy(() => import('./pages/StaffPage'));
const KitchenPage = lazy(() => import('./pages/KitchenPage'));
const InvoicePage = lazy(() => import('./pages/InvoicePage'));
const StaffCheckIn = lazy(() => import('./pages/StaffCheckIn'));
const AdminTimekeepingPage = lazy(() => import('./pages/AdminTimekeepingPage'));

import ProtectedRoute from './components/ProtectedRoute';
import ChatWidget from './components/ChatWidget';

import { getCurrentUser } from './utils/savedState';

// Component bảo vệ riêng cho Bếp
const ChefGuard = ({ children }) => {
  const user = getCurrentUser();
  const location = useLocation();

  // Nếu là CHEF mà cố tình vào trang khác (trừ login và checkin), đá về kitchen
  if (
    user &&
    user.role === 'CHEF' &&
    location.pathname !== '/kitchen' &&
    location.pathname !== '/login' &&
    location.pathname !== '/checkin'
  ) {
    return <Navigate to="/kitchen" replace />;
  }
  return children;
};

const AppContent = () => {
  const { pathname } = useLocation();
  const user = getCurrentUser();
  const role = user ? user.role : null;

  const fallbackRoute =
    role === 'CHEF'
      ? '/kitchen'
      : role === 'ADMIN'
        ? '/dashboard'
        : role === 'CASHIER' || role === 'STAFF'
          ? '/admin/orders'
          : '/';

  return (
    <>
      {culinaryLocal && ['/login','/profile','/cart','/payment-result','/tour-360'].includes(pathname) &&
        <CulinaryHeader signedIn={Boolean(user)} />}
      {pathname === (culinaryLocal ? '/experience' : '/') && role !== 'CHEF' && <ChatWidget />}

      <ChefGuard>
        <Suspense fallback={<p role="status" className="p-4">Đang tải…</p>}>
        <Routes>
          {culinaryLocal && <Route path="/culinary-chat" element={<ChatWidget embedded />} />}
          {culinaryLocal && <Route path="/tour-360" element={<main className="tour-page"><h1>Culinary Delights · 360°</h1><VirtualTour /></main>} />}
          {/* --- KHU VỰC CÔNG KHAI --- */}
          <Route path="/" element={culinaryLocal ? <CulinaryHome /> : <HomePage />} />
          {culinaryLocal && <Route path="/experience" element={<HomePage />} />}
          <Route path="/shifts" element={<ProtectedRoute allowedRoles={['ADMIN','CASHIER']}><CashShiftPage /></ProtectedRoute>} />
          <Route path="/admin/dish-report" element={<ProtectedRoute allowedRoles={['ADMIN']}><DishReport /></ProtectedRoute>} />
          <Route path="/admin/members" element={<ProtectedRoute allowedRoles={['ADMIN']}><MembersPage /></ProtectedRoute>} />
          <Route path="/admin/health" element={<ProtectedRoute allowedRoles={['ADMIN']}><HealthPage /></ProtectedRoute>} />
          <Route path="/admin/backups" element={<ProtectedRoute allowedRoles={['ADMIN']}><BackupPage /></ProtectedRoute>} />
          <Route path="/admin/activity" element={<ProtectedRoute allowedRoles={['ADMIN']}><ActivityPage /></ProtectedRoute>} />
          <Route path="/admin/inventory" element={<ProtectedRoute allowedRoles={['ADMIN']}><InventoryPage /></ProtectedRoute>} />
          <Route path="/admin/vouchers" element={<ProtectedRoute allowedRoles={['ADMIN']}><AdminVoucherPage /></ProtectedRoute>} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/table-order/:id/:code" element={<TableOrderPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/payment-result" element={<PaymentResult />} />

          {/* Route in hóa đơn */}
          <Route
            path="/print-invoice/:id"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'CASHIER', 'STAFF']}>
                <InvoicePage />
              </ProtectedRoute>
            }
          />

          {/* --- KHU VỰC BẢO VỆ (User/Admin) --- */}
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />

          {/* --- KHU VỰC ADMIN --- */}
          <Route
            path="/admin/staff"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <StaffPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/timekeeping"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminTimekeepingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/menu"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <MenuPage />
              </ProtectedRoute>
            }
          />

          {/* --- KHU VỰC VẬN HÀNH (ADMIN & THU NGÂN) --- */}
          <Route
            path="/admin/orders"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'CASHIER', 'STAFF']}>
                <AdminOrderPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tables"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'CASHIER']}>
                <TableManagerPage />
              </ProtectedRoute>
            }
          />

          {/* --- CHẤM CÔNG (MỌI NHÂN VIÊN) --- */}
          <Route
            path="/checkin"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'STAFF', 'CHEF', 'CASHIER']}>
                <StaffCheckIn />
              </ProtectedRoute>
            }
          />

          {/* --- BẾP ONLY --- */}
          <Route
            path="/kitchen"
            element={
              <ProtectedRoute allowedRoles={['CHEF', 'ADMIN']}>
                <KitchenPage role={role} />
              </ProtectedRoute>
            }
          />

          {/* Fallback thông minh: Điều hướng về trang phù hợp với Role */}
          <Route path="*" element={<Navigate to={fallbackRoute} replace />} />
        </Routes>
        </Suspense>
      </ChefGuard>
    </>
  );
};

function App() {
  return (
    <BrowserRouter>
      <CartProvider>
        <ToastContainer
          position="top-right"
          autoClose={3000}
          hideProgressBar={false}
          newestOnTop={true}
          closeOnClick
          rtl={false}
          pauseOnFocusLoss
          draggable
          pauseOnHover
          theme="light"
        />
        <AppContent />
      </CartProvider>
    </BrowserRouter>
  );
}

export default App;
