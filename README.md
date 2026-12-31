# HOYEON 2611010 — Mô phỏng vận hành (bản demo trực tuyến)

[![▶ Mở mô phỏng HOYEON 2611010](https://img.shields.io/badge/%E2%96%B6%20M%E1%BB%9E%20M%C3%94%20PH%E1%BB%8ENG-HOYEON%202611010-16a34a?style=for-the-badge&logo=googlechrome&logoColor=white)](https://truong-68.github.io/cty-09-mo-phong-hoyeon/)

**▶ Bấm nút trên hoặc mở trực tiếp:** <https://truong-68.github.io/cty-09-mo-phong-hoyeon/>

Trang HTML tĩnh mô phỏng chu trình vận hành máy **HOYEON 2611010 — Standard Vision Inspection MC** theo phong cách HMI công nghiệp. Chạy hoàn toàn trong trình duyệt, không cần cài đặt, không kết nối PLC/camera/servo thật và không gửi dữ liệu ra ngoài.

## Có gì trong bản demo?

| Khu vực | Nội dung |
| --- | --- |
| **01 · Vận hành** | Sơ đồ máy động (SVG), 2 khung camera mô phỏng ảnh chụp và đường đo, bộ đếm OK/NG, bảng kết quả gần nhất, nhật ký. |
| **02 · Kết quả đo** | Bảng kết quả từng sản phẩm, thông số đánh giá minh họa, xuất CSV (UTF-8), xóa bảng và bộ đếm. |
| **03 · I/O & PLC** | Bảng ngõ vào `P0000–P000F` và bảng ngõ ra/tín hiệu bắt tay PC–PLC (mô phỏng) có LED. |
| **04 · Hồ sơ máy** | Tóm tắt máy, bảng linh kiện chính và nguồn tham chiếu. |

### Điều khiển

- **START** (P0001): chạy chu trình mới hoặc chạy tiếp khi đang tạm dừng.
- **STOP** (P0002): tạm dừng, giữ nguyên tiến độ.
- **RESET**: đưa máy về trạng thái đầu; bị từ chối nếu EMG còn nhấn hoặc vùng nguy hiểm còn bị che.
- **EMG** (P0000) / **AREA_SENSOR** (P0003) / **Ngắt CAMERA 2**: mô phỏng các tình huống dừng khẩn và lỗi.
- **Tốc độ mô phỏng**, **Tỷ lệ NG**, **Kiểu cấp sản phẩm**, **Dry run**.

## Bản trực tuyến và bản offline khác gì?

- Hình máy động dựng theo render thiết kế góc trước, góc chéo và hình cụm cơ khí của HOYEON 2611010: tủ đứng hai cửa, kính hông, màn hình tay đòn, cụm trục đứng và khay nhô ra mặt bàn. Hình dựng không phải ảnh chụp máy đã lắp.
- Góc **Nhìn từ trên** mô phỏng X (cụm camera sang ngang), Y (khay trước–sau) và Z (đầu trượt nâng/hạ, xem ở hình cạnh). Khay dạng lưới, gá góc và dải gá 8 vị trí mô phỏng theo ảnh `co-cau-nhin-tu-tren.jpg` và `cum-chuyen-khay.jpg`. Hình chiếu kích thước hiện có ghi kích thước bao máy, không xác nhận kích thước riêng của ô, bước ô (pitch) hay vị trí limit.
- Mỗi lượt chỉ chuyển một khay trên ray Y. Demo diễn hoạt tay người đặt khay đã có sản phẩm vào gá trước máy và lấy cả khay sau khi ray trả về. Khi khay NG đầy, demo dừng gắp để diễn hoạt thao tác lấy khay đầy và đặt khay trống.
- Bản trực tuyến **không kèm thư viện ảnh render/hình chiếu/I-O gốc** (các ảnh này chỉ có trong repo hồ sơ nội bộ).
- Bản offline đầy đủ trong repo hồ sơ (Private) có thêm thư viện 12 ảnh, lightbox và ảnh I/O gốc. Sau khi clone repo hồ sơ, nhấp đúp `Mo-mo-phong.bat` hoặc mở trực tiếp `08-Mo-phong-HOYEON/index.html`.
- Trang này cũng có thể mở offline: tải repo này về rồi nhấp đúp `Mo-mo-phong.bat` hoặc mở `index.html`.

## Lưu ý quan trọng

Đây là **bản mô phỏng minh họa**, không phải trình tự PLC/Ladder hay bài đo Vision đã xác nhận của HOYEON:

- Trình tự chu trình một khay, vị trí bàn đặt khay, khay NG 3×2, cách 2 camera chia nhau đo H/W lần lượt và toàn bộ tên ngõ ra `Y/D` là **giả định mô phỏng**.
- Thông số đo `H = 10.00 ± 0.10 mm`, `W = 6.00 ± 0.08 mm`, Offset `+0.02` / `−0.01` mm là số minh họa lấy ý tưởng từ chương trình mẫu, không phải bài đo VisionMaster thật.
- Hồ sơ nội bộ chưa có source PLC/Ladder, bảng I/O ngõ ra hoặc cấu hình Vision của máy HOYEON.
- **Không dùng trang này để đấu dây hoặc vận hành máy thật.**

## Tệp trong repo

| Tệp | Vai trò |
| --- | --- |
| [`index.html`](index.html) | Giao diện 4 tab, SVG sơ đồ máy, bảng kết quả, I/O, hồ sơ máy. |
| [`style.css`](style.css) | Giao diện HMI công nghiệp tối, responsive. |
| [`app.js`](app.js) | Trạng thái máy, động cơ mô phỏng, canvas camera, CSV, lightbox. Không dùng thư viện ngoài. |
| [`Mo-mo-phong.bat`](Mo-mo-phong.bat) | Mở nhanh bản offline trên Windows. |

## Ghi nguồn

Bản demo được dựng từ hồ sơ thiết kế, BOM, ảnh và mã mẫu trong repo nội bộ **PC Control & Vision** của cùng tác giả. Repo hồ sơ đầy đủ là Private và không được phát hành kèm ở đây.
