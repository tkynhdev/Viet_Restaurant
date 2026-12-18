import React from 'react'
import ReactDOM from 'react-dom/client'
// Import Bootstrap CSS và Toastify CSS trước App để design tokens trong App.css ghi đè đúng thứ tự
import 'bootstrap/dist/css/bootstrap.min.css';
import 'react-toastify/dist/ReactToastify.css';
import App from './App.jsx'
import { CartProvider } from './context/CartContext';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <CartProvider> { }
      <App />
    </CartProvider>
  </React.StrictMode>,
)