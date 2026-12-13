import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import './App.css';

import { CartProvider } from './context/CartContext';

import LoginPage from './pages/LoginPage';
import MenuPage from './pages/MenuPage';
import HomePage from './pages/HomePage';
import AdminVoucherPage from './pages/AdminVoucherPage';
import TableOrderPage from './pages/TableOrderPage';
import ProfilePage from './pages/ProfilePage';
import CartPage from './pages/CartPage';
import AdminOrderPage from './pages/AdminOrderPage';
import TableManagerPage from './pages/TableManagerPage';
import PaymentResult from './pages/PaymentResult';
import DashboardPage from './pages/DashboardPage';
import StaffPage from './pages/StaffPage';
import KitchenPage from './pages/KitchenPage';
import InvoicePage from './pages/InvoicePage';
import StaffCheckIn from './pages/StaffCheckIn';
import AdminTimekeepingPage from './pages/AdminTimekeepingPage';

import ProtectedRoute from './components/ProtectedRoute';
import ChatWidget from './components/ChatWidget';

const getCurrentUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
};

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
  useLocation(); // Re-render khi đổi route để đồng bộ user/role mới nhất sau khi login/logout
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
      {/* Chatbot hiển thị trên mọi trang (Trừ trang bếp cho đỡ rối) */}
      {role !== 'CHEF' && <ChatWidget />}

      <ChefGuard>
        <Routes>
          {/* --- KHU VỰC CÔNG KHAI --- */}
          <Route path="/" element={<HomePage />} />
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
