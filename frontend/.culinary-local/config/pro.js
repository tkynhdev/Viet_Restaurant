window.restaurantPro = {
  branches: [
    {
      id: 'thao-dien', name: 'Thảo Điền', address: ['Khu Xuân Thủy, Thảo Điền, TP. Hồ Chí Minh', 'Xuan Thuy area, Thao Dien, Ho Chi Minh City'],
      phone: '+84000000001', displayPhone: '+84 000 000 001',
      point: [106.7358, 10.8036], opening: [['11:30', '14:00'], ['17:00', '22:30']],
      rooms: [['main', 'Sảnh chính', 'Main dining room'], ['garden', 'Sân vườn', 'Garden terrace'], ['flex', 'Linh hoạt', 'Any available area']],
      zones: [{ id: 'near', label: ['Khu vực gần · Thảo Điền', 'Nearby · Thao Dien'], fee: 25000 }, { id: 'extended', label: ['Khu vực mở rộng · An Phú', 'Extended · An Phu'], fee: 40000 }],
      photo: 'restaurant/dining-room.webp',
    },
    {
      id: 'trung-tam', name: 'Trung tâm', address: ['Khu Đồng Khởi, TP. Hồ Chí Minh', 'Dong Khoi area, Ho Chi Minh City'],
      phone: '+84000000002', displayPhone: '+84 000 000 002',
      point: [106.7029, 10.7754], opening: [['17:00', '22:00']],
      rooms: [['main', 'Sảnh chính', 'Main dining room'], ['private', 'Phòng riêng', 'Private room'], ['flex', 'Linh hoạt', 'Any available area']],
      zones: [{ id: 'near', label: ['Khu vực gần · Trung tâm', 'Nearby · City centre'], fee: 30000 }, { id: 'extended', label: ['Khu vực mở rộng · ven trung tâm', 'Extended · Inner city'], fee: 45000 }],
      photo: 'restaurant/private-room.webp',
    },
  ],
  pairs: { ribeye: 'spritz', salmon: 'peach', duck: 'pinot', risotto: 'chardonnay', cauliflower: 'spritz', burrata: 'peach' },
  bestSellers: ['ribeye', 'burrata', 'pappardelle', 'tart'],
  // Illustrative values for the featured dishes' regular servings.
  featuredNutrition: {
    burrata: { energy: 340, protein: 14, fat: 26, carbohydrates: 13, saturatedFat: 13, sodium: 410 },
    salmon: { energy: 480, protein: 38, fat: 31, carbohydrates: 12, saturatedFat: 11, sodium: 530 },
    scallops: { energy: 310, protein: 25, fat: 17, carbohydrates: 14, saturatedFat: 9, sodium: 520 },
    ribeye: { energy: 690, protein: 48, fat: 52, carbohydrates: 8, saturatedFat: 20, sodium: 760 },
    risotto: { energy: 590, protein: 18, fat: 24, carbohydrates: 76, saturatedFat: 11, sodium: 720 },
    duck: { energy: 640, protein: 36, fat: 38, carbohydrates: 39, saturatedFat: 14, sodium: 650 },
    chocolate: { energy: 420, protein: 7, fat: 29, carbohydrates: 33, saturatedFat: 17, sodium: 105 },
  },
  lunch: ['burrata', 'beets', 'soup', 'salmon', 'risotto', 'pappardelle', 'cauliflower', 'tart', 'panna', 'peach', 'spritz'],
  spice: { pappardelle: 'mild', cauliflower: 'mild', duck: 'medium' },
  modifiers: {
    size: {
      regular: { label: ['Tiêu chuẩn', 'Regular'], price: 0 },
      large: { label: ['Phần lớn', 'Large'], price: 65000 },
    },
    extras: {
      'herb-sauce': { label: ['Sốt rau thơm', 'Herb sauce'], price: 15000 },
      'roast-potato': { label: ['Khoai tây nướng', 'Roasted potatoes'], price: 35000 },
      'extra-ice': { label: ['Thêm đá', 'Extra ice'], price: 0 },
    },
  },
  bundles: [
    { id: 'garden-lunch', name: ['Bữa trưa vườn xanh', 'Garden lunch'], detail: ['Súp kem nấm, súp lơ nướng và trà đào lạnh.', 'Mushroom soup, grilled cauliflower and peach iced tea.'], photo: 'menu/cauliflower.webp', price: 465000, dishes: ['soup','cauliflower','peach'], allergens: ['Sữa', 'Milk'] },
    { id: 'dinner-two', name: ['Bữa tối cho hai', 'Dinner for two'], detail: ['Burrata, ribeye nướng và hai phần tart cam.', 'Burrata, grilled ribeye and two citrus tarts.'], photo: 'menu/category-mains.webp', price: 1090000, dishes: ['burrata','ribeye','tart','tart'], allergens: ['Sữa, lúa mì, trứng, hạt cây', 'Milk, wheat, egg, tree nuts'] },
  ],
  voucher: { code: 'DELIGHTS10', percentage: 10, minimum: 350000, cap: 100000 },
  freeShippingAt: 850000,
  happyHour: { from: '17:00', to: '18:30', drink: 'spritz', price: 85000 },
  giftValues: [500000, 1000000, 2000000, 3000000],
  giftThemes: [['classic', 'Cổ điển', 'Classic'], ['celebration', 'Kỷ niệm', 'Celebration']],
  reviewDemo: [
    { platform: 'Google', score: '4.8', count: 126, author: 'Hà N.', photo: 'restaurant/table.webp', quote: ['Bàn cạnh cửa sổ rất ấm cúng. Mình thích nhất cá hồi và tart cam.', 'We loved our window table, especially the salmon and citrus tart.'] },
    { platform: 'Tripadvisor', score: '4.7', count: 58, author: 'Minh L.', photo: 'menu/category-mains.webp', quote: ['Bữa tối đi từ burrata đến ribeye rất vừa vặn. Nhân viên gợi ý đồ uống hợp món.', 'From burrata to ribeye, dinner was well paced. The drink suggestions worked beautifully.'] },
    { platform: 'Yelp', score: '4.6', count: 24, author: 'An T.', photo: 'restaurant/private-room.webp', quote: ['Phòng riêng đủ yên tĩnh cho tiệc gia đình, bàn dài được chuẩn bị đẹp.', 'The private room was quiet enough for a family dinner, with a lovely long table.'] },
  ],
  socialDemo: [
    { photo: 'restaurant/table.webp', caption: ['Bàn tối cho hai', 'Dinner for two'] },
    { photo: 'menu/tart.webp', caption: ['Một lát tart cam', 'A slice of citrus tart'] },
    { photo: 'restaurant/terrace.webp', caption: ['Chạng vạng ở hiên', 'Twilight on the terrace'] },
    { photo: 'menu/category-starters.webp', caption: ['Burrata đầu bữa', 'Burrata to start'] },
  ],
  socialLinks: { instagram: '', facebook: '' },
  demoOrder: 'CDM-DEMO',
};
