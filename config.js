/* ====== CẤU HÌNH ỨNG DỤNG – có thể sửa trực tiếp tại đây hoặc trong mục Cài đặt Quản trị ====== */
window.APP_CONFIG = {
  TIEU_DE: 'SỔ LINH VỊ',                       // Tiêu đề lớn trên đầu trang
  PHU_DE: 'Cổng Thông Tin, Tra Cứu Linh Vị Trực Tuyến',
  TEN_LINH_DUONG: 'LINH ĐƯỜNG',                // Tên hiển thị trên mô hình & bảng hiệu
  TEN_TAB_TRA_CUU: 'Tra cứu & Linh Đường',     // Tên tab Tra cứu (có thể đổi trong Cài đặt)
  TEN_TAB_THONG_BAO: 'Thông báo',              // Tên tab Thông báo
  TEN_CHU_TIEU: 'Chú Tiểu Dẫn Đường',          // Tiêu đề khung trò chuyện Chú Tiểu
  DATA_URL: 'data/LINH_VI.xlsx',               // File Excel chốt (do công cụ đồng bộ chép vào)
  AN_BOT_SDT: true,                            // true = che bớt số điện thoại (0903***855)
  HIEN_LIEN_LAC: true,                         // false = ẩn hẳn cột ĐT-ĐC liên lạc
  SO_KET_QUA: 50,                              // số kết quả hiển thị mỗi lần
  MAC_DINH_3D: true,                           // true = mở sẵn mô hình Linh Đường
  HIEN_NUT_2D: false,                          // false = ẩn thanh chuyển Bản 2D (chỉ tự rơi về 2D nếu máy không hỗ trợ WebGL)
  SO_TANG_KE: 15,                              // Số tầng kệ xếp từ dưới lên trên trong Tủ mỗi Khu
  CHIEU_CAO_CHU_TIEU_CM: 170,                  // Chiều cao Chú Tiểu (cm) đối chiếu thực tế
  THONG_BAO: [
    { tieuDe: 'Chào mừng', ngay: '', noiDung: 'Nhập họ tên người đã khuất (không cần dấu) hoặc bấm Chú Tiểu để nói/gõ tra cứu và dẫn đường trực tiếp trong Linh Đường.' }
  ]
};
