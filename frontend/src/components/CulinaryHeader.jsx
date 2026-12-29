import { useLocale } from '../locale'
import { ShoppingBag, UserRound } from 'lucide-react'

export default function CulinaryHeader({ signedIn }) {
  const en = useLocale() === 'en'
  return <header className="culinary-account">
    <link rel="stylesheet" href="/culinary/account.css" />
    <a href="/" aria-label={en ? 'Home' : 'Trang chủ'}><img src="/images/culinary-delights-logo.png" alt="Culinary Delights" /></a>
    <nav>
      <a href="/thuc-don.html">{en ? 'Menu' : 'Thực đơn'}</a>
      <a href="/dat-ban.html">{en ? 'Book a table' : 'Đặt bàn'}</a>
      <a href="/gio-hang.html"><ShoppingBag size={18}/>{en ? 'Cart' : 'Giỏ hàng'}</a>
    </nav>
    <a href={signedIn ? '/profile' : '/login'}><UserRound size={18}/>{signedIn ? (en ? 'Profile' : 'Hồ sơ') : (en ? 'Sign in' : 'Đăng nhập')}</a>
  </header>
}
