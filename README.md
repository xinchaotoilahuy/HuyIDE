> **V5 Desktop:** Hướng dẫn mới tại [README_DESKTOP.md](README_DESKTOP.md). Nội dung bên dưới là tài liệu lịch sử V4, backend không đổi.

# HuyIDE — Account & Data Engine V4

Bản nâng cấp tiếp theo từ HuyIDE_Account_Data_V3.zip ngày 12/12/2026. Giữ kiến trúc GitHub Pages + Apps Script + Sheets + Drive và các phần editor/AI/compiler/intro/SFX hiện có. Không triển khai lên hệ thống LIVE trong quá trình tạo bản này.

## Nâng cấp an toàn từ bản đang sử dụng (không tạo cơ sở dữ liệu mới)

1. **Sao lưu trước**: tải bản cũ của `index.html`, `Code.gs`, bản sao Google Sheets và thư mục Drive HuyIDE_DATABASE vào nơi riêng tư. Từng tài khoản nên xuất workspace JSON trên bản cũ nếu có dữ liệu quan trọng. Giữ lại Script Properties (không công khai bí mật).
2. Mở **đúng dự án Apps Script hiện tại**. Thay nội dung `Code.gs` bằng file trong ZIP. `Bcrypt.gs` và `appsscript.json` không đổi; không cần tạo lại nếu đã có đúng bản cũ. Lưu. Không xóa Users, Sessions, EmailOTP, Limits, file workspace hoặc Script Properties. Không chạy tạo hệ thống mới. `khoiTao` có thể chạy lại trong chính dự án cũ để kiểm tra cấu trúc, nhưng không bắt buộc nếu cấu hình đang tốt.
3. Vào **Deploy → Manage deployments → Edit → New version → Deploy**, giữ nguyên deployment và URL /exec. Execute as: Me; access: Anyone nếu bản hiện tại sử dụng cơ chế đó. Mở URL /exec, kiểm tra JSON `{"ok":true,"service":"HuyIDE API","version":4,"configured":true}`. Nếu không đúng thì dừng, chưa thay frontend.
4. Mở `index.html`. URL `GAS_EXEC_URL` được giữ nguyên từ file gốc. Kiểm tra đó là đúng deployment của bạn. Upload **index.html và sw.js** cùng thư mục lên GitHub Pages (hoặc thử trên bản staging trước). Chờ GitHub Pages hoàn tất build theo trạng thái của chính GitHub. Không tải Code.gs, dữ liệu tài khoản hoặc Script Properties vào repository công khai.
5. Kiểm tra tài khoản thử nghiệm: đăng nhập, mở workspace cũ, sửa một dòng, thấy lưu cục bộ, kiểm tra đồng bộ cloud. Thử thêm một trình duyệt và xung đột. Chỉ triển khai rộng khi các bước nghiệm thu ở cuối thành công.

### Di chuyển dữ liệu cũ
- Không thay schema Sheets, UID, hash mật khẩu, token, cấu trúc workspace JSON schema 1 hay tên file Drive. Backend đọc được envelope cũ (không có history). Lần lưu có thay đổi đầu tiên sẽ bổ sung lịch sử. Các phiên cũ vẫn theo hạn 30 ngày.
- Workspace cục bộ cũ được đọc từ đúng khóa localStorage hiện có rồi chuyển vào IndexedDB nếu chưa có record mới. Không xóa bản localStorage cũ, không ghi đè dữ liệu IndexedDB khi mở lại. Cần dùng cùng origin/domain để trình duyệt có thể truy cập dữ liệu cũ.
- Các cài đặt nhẹ vẫn dùng localStorage theo tài khoản. Guest giữ vùng dữ liệu riêng. Không đồng bộ guest lên cloud.
- Nếu rollback frontend, bản cũ sẽ không thấy các chỉnh sửa mới trong IndexedDB. **Xuất JSON bản đang sử dụng trước khi rollback**; đừng coi localStorage cũ là bản mới nhất. Backend V2 không bảo toàn history V3 khi ghi. Không rollback backend khi có dữ liệu mới nếu chưa sao lưu và chưa có kế hoạch phục hồi.

## Nền tảng giữ lại từ V3

| Phần | Thay đổi |
|---|---|
| Tra cứu Users, Sessions, OTP, Limits | TextFinder khớp nguyên ô; CacheService chỉ giữ gợi ý số hàng 5 phút, luôn đọc và đối chiếu giá trị thật. Không cache mật khẩu, OTP hay trạng thái phiên. |
| Đăng nhập, đăng ký, reset | BCrypt cost 12 thực hiện ngoài khóa toàn cục; xác nhận lại dữ liệu/OTP trong khóa trước khi ghi. Login giới hạn 60 yêu cầu/phút toàn hệ thống (thay cho 24); vẫn khóa tài khoản sau 8 lần sai. |
| OTP | Giữ OTP HMAC, 10 phút, 5 lần thử, 60 giây giữa lần gửi, quota toàn hệ thống 25/giờ và 80/ngày. MailApp gửi ngoài khóa; lỗi gửi vô hiệu hóa đúng challenge và cho thử lại, vẫn tính quota. |
| Phiên | Token SHA-256 như cũ; kiểm tra trực tiếp dữ liệu khi gọi API, không lấy token qua query string. Thêm đăng xuất tất cả thiết bị. Reset vẫn thu hồi phiên. |
| Lưu trên máy | IndexedDB là nguồn chính; ghi bất đồng bộ, kiểm tra revision giữa nhiều tab. Chỉ báo lưu sau khi transaction hoàn tất. Không tự ghi đè khi tab khác cập nhật. |
| Phục hồi | Bản phục hồi localStorage riêng theo phiên ghi khi thất bại hoặc đóng trang khi chưa ghi xong; giới hạn quota trình duyệt. Nếu revision không khớp, không tự áp dụng, có thể xuất bản phục hồi trong menu Tài khoản. Khi IDB không khả dụng, dùng localStorage dự phòng và tắt auto-sync để tránh ghi đè cloud từ dữ liệu cũ. |
| Đồng bộ cloud | Tự đọc cloud khi vào IDE, debounce khoảng 3.5 giây sau lưu cục bộ, retry lũy tiến khi lỗi tạm thời, đồng bộ lại khi online/visible. Kiểm tra metadata khoảng 90 giây khi IDE hiển thị, không polling khi tab ẩn. Nếu hai bản thay đổi khác nhau, yêu cầu chọn bản cần giữ, không tự ghi đè. |
| Cloud patch | Chỉ gửi file đã thay đổi cùng thứ tự tệp, thư mục, cwd, tab đang mở nếu payload patch nhỏ hơn 85% snapshot. Server vẫn ghi envelope JSON đầy đủ vào Drive. Không đổi revision khi nội dung không đổi; mã thao tác giúp retry lần ghi gần nhất khi mất phản hồi. |
| Lịch sử | Tối đa 5 bản trước, tự giảm theo dung lượng envelope tối đa 9 MB UTF-8. Với workspace rất lớn có thể giữ ít hơn hoặc không có bản cũ. Khôi phục tạo revision mới, không dùng lại revision cũ. |
| Dung lượng | Tối đa 4 MB UTF-8 cho workspace cloud; nhập/xuất JSON trên máy tối đa 16 MB (còn tùy bộ nhớ, kích thước, số tệp). Tối đa 1.000 tab và thư mục như cũ. |
| Bảo trì | `donDepPhien` xóa session hết hạn/thu hồi và OTP cũ. Có thể cấu hình trigger time-driven hàng ngày trong Apps Script → Triggers → Add trigger → donDepPhien; không xóa dự án. |
| Bảo mật trình duyệt | Thêm no-referrer, CSP object-src/base-uri, kiểm tra UID khi bridge gọi API. Không tuyên bố cách ly XSS hoàn toàn. |

## Cách xử lý xung đột
- Nếu hiện “Có hai bản khác nhau”, trước hết **Xuất dự án JSON** để giữ bản cục bộ. Sau đó chọn **Mở bản cloud** để dùng bản cloud, hoặc **Lưu lên cloud** để giữ bản local (có xác nhận khi revision khác). Không tự gộp code.
- Nếu tab khác đang giữ workspace, xuất JSON tab này và tải lại trang để mở revision cục bộ mới nhất. Có thể xem **Xuất bản phục hồi cục bộ**. Bản phục hồi hợp lệ xuất dưới dạng workspace JSON và có thể nhập lại; trường hợp không hợp lệ xuất trạng thái thô để phục hồi thủ công.
- Nếu phiên hết hạn: dữ liệu cục bộ tiếp tục tồn tại nếu trình duyệt cho phép; đăng nhập lại để đồng bộ.
- Nếu bị giới hạn 4 MB: xuất JSON để sao lưu hoặc giảm kích thước workspace trước khi đồng bộ. Không bỏ qua thông báo lỗi lưu. Nếu quota trình duyệt đã hết, cả IDB và bản phục hồi đều có thể thất bại.

## Kiểm thử đã thực hiện (không gọi backend thật)

```sh
node test_backend.cjs
node test_local.cjs
```

- Backend mock: PASS kiểm thử gốc (khởi tạo, OTP, replay, expiry, BCrypt, login, reset, khóa tài khoản, phân tách dữ liệu, CAS) và V3 (TextFinder, cache row hint, BCrypt ngoài khóa, patch, history/restore, idempotency, no-op, logoutAll, lỗi email, dọn hàng khiến cache cũ).
- Local engine mock: PASS migration, hàng đợi bất đồng bộ, phân vùng tài khoản/guest, xung đột nhiều tab, lỗi quota giả lập, journal, phục hồi và fallback. Đây không phải IndexedDB thật.
- `node --check`: tất cả script inline outer/inner PASS.
- `test_browser.py`: bài kiểm thử Playwright cho IDE thật với backend mock đã chuẩn bị; chạy trong môi trường này bị chặn ngay ở điều hướng (`ERR_BLOCKED_BY_ADMINISTRATOR`), **chưa PASS**, chưa kiểm tra trực quan. Chạy trên máy của bạn bằng `python -m pip install playwright`, `python -m playwright install chromium`, `python test_browser.py`.

### Checklist nghiệm thu LIVE (chưa thực hiện)
- Đăng ký, nhận OTP thật, login email/username, reset, đổi tài khoản, đăng xuất mọi thiết bị, token cũ bị từ chối.
- Mở dữ liệu cũ với 2 tài khoản và guest; reload; mất mạng trong lúc gõ; reconnect; xác nhận cloud; trường hợp Drive quota/IDB quota; hai tab ghi khác nhau; hai thiết bị chỉnh khác nhau; khôi phục bản cũ; tệp tiếng Việt và tên thư mục.
- Xem DevTools để kiểm tra lỗi CORS, network, IndexedDB, thời gian login và thời gian sync trên deployment thật. Đo tải đồng thời ở staging trước khi tăng traffic.
- Kiểm tra editor, C++/Python, WASM, AI Completion, intro, SFX, WebGPU, mobile và offline tài nguyên đã cache. Không khẳng định tài nguyên AI/compiler chưa tải có thể chạy offline.

## Bổ sung V4 (chức năng đã triển khai)

- **Nhiều dự án**: tối đa 30 dự án/tài khoản, gồm Dự án chính tương thích dữ liệu cũ. Tạo dự án, xem danh sách, mở dự án trong menu Tài khoản. Mỗi dự án có key IndexedDB, metadata đồng bộ, revision, lịch sử, file Drive và bản sao lưu riêng. Catalog được tạo khi cần; không thay schema Sheets. Chưa có xóa/đổi tên dự án (tránh xóa dữ liệu ngoài ý muốn). Danh sách cần mạng; tài khoản mở lại mặc định vào Dự án chính.
- **Phiên đăng nhập**: xem danh sách phiên đang hoạt động theo thời hạn, thu hồi từng phiên khác hoặc tất cả phiên. Không gửi token/token hash xuống API danh sách. Không suy đoán tên máy hoặc địa chỉ IP. Người dùng vẫn có thể mở dữ liệu cục bộ trên máy đã lưu phiên khi ngoại tuyến và xác nhận cảnh báo; máy chủ xác minh lại khi gọi API sau khi có mạng. Không coi đây là xác thực offline của máy chủ.
- **Cài đặt**: Sao lưu cài đặt / Áp dụng cài đặt cloud, có xác nhận và CAS. Chỉ sao lưu theme, âm thanh, font và một số tuỳ chọn editor; không gửi mẫu code, cấu hình AI/phần cứng. Cài đặt dùng chung trong các dự án của tài khoản; áp dụng bản cloud sẽ lưu code trước khi mở lại IDE. Đây là đồng bộ thủ công theo yêu cầu, không tự ghi đè thiết bị.
- **Bản sao lưu riêng**: mỗi dự án có thêm một snapshot được lưu ở file Drive khác, độc lập với lịch sử trong envelope hiện tại. Tạo khi bản trên máy và cloud khớp nhau; thay bản sao lưu hoặc khôi phục cần xác nhận. CAS kiểm tra revision của cả bản lưu và bản sao lưu. Bản sao lưu vẫn ở cùng tài khoản Drive, không thay thế backup ngoài hệ thống. Nếu file cloud bị xóa, còn bản sao lưu riêng vẫn có thể khôi phục qua menu.
- **Đồng bộ**: đối chiếu nội dung khi mất phản hồi ghi, giảm lỗi retry khi có chỉnh sửa mới; không để sự kiện gõ liên tục ghi đè timer backoff. Server gắn mã thao tác với fingerprint nội dung để không xác nhận nhầm hai yêu cầu khác nhau dùng chung ID. Không tự gộp xung đột.
- **Ngoại tuyến**: sw.js cache network-first cho HTML công khai sau lần truy cập thành công; không cache API, POST, token, query hoặc dữ liệu workspace. Service Worker cần HTTPS và file sw.js cùng thư mục. Không tải toàn bộ mô hình/runtime chưa có trên máy. Đăng xuất khỏi server khi offline không thể được xác nhận cho đến khi có mạng.

## Nghiệm thu V4

Chạy `node test_backend.cjs`, `node test_local.cjs`, `node test_sw.cjs`. Kết quả thực tế trong `TEST_RESULTS.txt` gồm kiểm thử mock của project/catalog, cô lập UID và project, idempotency, phiên, cài đặt, backup, offline shell; kiểm tra cú pháp 19 script inline và sw.js. Trình duyệt Chromium bị chính sách môi trường chặn điều hướng; các tương tác UI chưa được xác nhận end-to-end. Chạy `test_browser.py` trên staging hoặc máy phát triển; test đó là smoke test tài khoản/đồng bộ gốc, không bao phủ mọi UI V4. Nghiệm thu thủ công: tạo 2 dự án, sửa độc lập, reload và mở lại từng dự án, thử tài khoản khác; tạo 2 phiên rồi thu hồi một phiên; sao lưu/áp dụng cài đặt; tạo backup, sửa cloud, khôi phục; offline/reconnect; xác minh code và AI/compiler như bản trước. Kiểm thử nhiều người dùng và quota trên staging trước LIVE.

## Những giới hạn chưa thể coi là 10/10

Apps Script + Sheets vẫn có giới hạn quota và khóa ghi toàn cục, tra cứu phiên theo bảng và ghi Drive nguyên envelope. Chưa benchmark tải thật, chưa audit bảo mật độc lập. Iframe cùng origin vẫn có thể đọc browser storage nếu mã độc chạy trong origin; chưa cách ly origin bằng sandbox riêng và chưa dùng HttpOnly cookies. Không có CAPTCHA/WAF. Chưa có gzip payload (không triển khai giải nén không giới hạn trên endpoint công khai), tự gộp xung đột, đồng bộ settings tự động hoặc định danh thiết bị vật lý. Lưu cục bộ vẫn snapshot toàn workspace, không phải mỗi tệp một record. Tài nguyên AI/compiler chỉ có thể dùng offline nếu đã tải đủ và còn trong cache; offline shell không bảo đảm mọi tính năng chạy offline. Không tự bật trigger hay triển khai bản LIVE. Những thay đổi này chủ động giữ kiến trúc miễn phí hiện tại và không tuyên bố 100% an toàn hoặc hiệu năng tuyệt đối.

## Cài đặt mới (chỉ dùng nếu thực sự chưa có backend)
Tạo Sheets riêng tư, mở Apps Script, dán Code.gs và Bcrypt.gs, manifest tương ứng. Đặt HUYIDE_AUTH_SECRET 64 ký tự hex từ CSPRNG (ví dụ `openssl rand -hex 32`), chạy `khoiTao` để tạo 4 bảng và thư mục riêng, deploy web app Execute as Me/Anyone theo quyền cho phép, điền /exec vào GAS_EXEC_URL trong index.html. Không dùng lại Sheets của dự án khác. Không công khai secret.

## V5.1 — Nút tải desktop

Cài đặt → Ứng dụng máy tính → Tải HuyIDE. Nhận diện hệ điều hành/kiến trúc, tải asset tương ứng từ GitHub Releases; dùng lại UI và hiệu ứng Cài đặt gốc. Xem README_DESKTOP.md mục 7. Phát hành tag v5.1.0 theo workflow. Không cần sửa backend.
