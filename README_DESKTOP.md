# HuyIDE V5.1 — Desktop Edition

## Đọc trước khi triển khai

V5 bổ sung ứng dụng desktop và trung tâm tải trên web, dùng chính frontend V4 và cùng endpoint Apps Script /exec. Không sửa Code.gs, Bcrypt.gs, Sheets, Drive hay dữ liệu tài khoản. Các app cài đặt đóng gói frontend trên máy; không phải shortcut/PWA mở website. Giữ editor, intro/SFX, theme, quản lý dự án/tài khoản, local-first, cloud, C++/Python WASM, AI JetBrains và các chức năng V4. Không bổ sung quyền shell/Node cho code người dùng. Đây là bản source + build pipeline, chưa phải bộ cài đã build và nghiệm thu.

### 1. Chạy trên máy đang phát triển

Cài Node.js 24 LTS từ nodejs.org. Mở Terminal (macOS/Linux) hoặc PowerShell (Windows), `cd` vào thư mục chứa package.json. Chạy:

```sh
npm install
npm test
npm start
```

`npm start` đóng gói bản sao web vào desktop/web rồi mở cửa sổ Electron. Không cần chạy HTTP server, không cần mở Chrome hoặc có mạng để mở giao diện đã cài. Cần internet khi cài dependencies lần đầu. Dùng tài khoản thử nghiệm để kiểm tra đăng nhập/cloud trên Apps Script hiện có. Nếu URL /exec thay đổi, chỉnh đúng `GAS_EXEC_URL` trong index.html, không tạo database khác.

Tạo installer trên hệ điều hành tương ứng:

```sh
npm run build:win    # Windows
npm run build:mac    # macOS
npm run build:linux  # Linux
```

Chạy một dòng tương ứng máy, output trong dist/. Để build kiến trúc khác, chạy `npm run prepare:desktop` rồi `npx electron-builder --win --arm64 --publish never` (ví dụ Windows ARM64). Nên dùng workflow bên dưới cho đa nền tảng. Không giả định mọi target cross-build được trên mọi host. Có thể cần gói GTK/NSS/ALSA, FUSE hoặc công cụ đóng gói tùy distro.

### 2. Phát hành cả Windows / macOS / Linux tự động với GitHub

Dùng ZIP `HuyIDE_V5_1_Public_Repo.zip` (không chứa backend), giải nén vào root repository GitHub Pages đang có. Giữ `.github/workflows/desktop-release.yml`, `.nojekyll`, `.gitignore` và các file bên dưới. Không đưa `Code.gs`, `Bcrypt.gs`, `appsscript.json`, Script Properties, bảng tính, file Drive hoặc mật khẩu/chứng chỉ vào repo công khai. Nếu repo đã theo dõi backend, `.gitignore` không tự loại bỏ file đã theo dõi; kiểm tra trước khi push. Không thay/xóa repo hiện có hoặc ghi đè README tùy chỉnh ngoài ý muốn. Sao lưu trước.

- Website mới cần bốn file public: `index.html`, `desktop-downloads.js`, `desktop-downloads.css`, `desktop-release.json`, và giữ `sw.js` như bản V4. Các file desktop/, package.json và workflow cần nằm ở root repo để GitHub Actions đóng gói.
- Với GitHub Pages `https://OWNER.github.io/REPO/`, trung tâm tải tự nhận OWNER/REPO. Với domain riêng hoặc repo release khác, chỉnh `desktop-release.json`: `{"repository":"OWNER/REPO"}` (điền giá trị thực tế). Build CI ghi repo đang chạy vào config riêng của app. Repo Releases phải công khai để người dùng tải không cần token. URL /exec là endpoint công khai, không phải bí mật.
- Nếu GitHub Actions bị tắt: Settings → Actions → General, cho phép workflow và các action chính thức cần thiết. Workflow chỉ yêu cầu quyền ghi contents ở job tạo draft release. Với repo public runner tiêu chuẩn thường miễn phí; repo private có quota/chi phí tùy plan, kiểm tra trước.
- Push source lên branch mặc định. Vào Actions → HuyIDE Desktop builds → Run workflow để test/đóng gói. Manual workflow chỉ tạo artifacts, chưa xuất bản public. Kiểm tra tất cả job và tải artifacts để test installer thật.
- Khi đã sẵn sàng tạo bản phát hành: trên máy phát triển `git tag v5.1.0` rồi `git push origin v5.1.0` (version tag phải bằng `package.json` có tiền tố v). Hoặc tạo tag đúng commit qua GitHub. Nếu tag đã tồn tại, không ghi đè; tăng version và dùng tag mới.
- Workflow chạy 6 tổ hợp build: Windows x64 và ARM64, macOS Intel và Apple Silicon, Linux x64 và ARM64. Linux có cả AppImage và deb. Có smoke test Electron trên các runner native (Windows ARM64 cross-build không có smoke trên thiết bị ARM64). Nếu bất kỳ job lỗi, draft release không được tạo. Kiểm tra logs, sửa lỗi, chạy lại. Chỉ sau khi tất cả pass, job publish tạo draft gồm 8 installer + SHA256SUMS.txt.
- GitHub → Releases → mở draft → kiểm tra đúng các file, ký công chứng nếu phân phối rộng, test thực tế trên máy phù hợp → Publish release. Trung tâm tải tự lấy latest stable release qua GitHub REST API. Nếu release chưa public, mất mạng, asset thiếu hoặc tên sai, UI hiện trạng thái chưa phát hành; không tạo link tải giả. Nếu API bị rate-limit, truy cập trang Releases của repository trực tiếp hoặc bấm Thử lại. Các bản pre-release không được hiển thị là stable.

### 3. Bộ cài dự kiến

| Nền tảng | Kiến trúc | Định dạng |
|---|---|---|
| Windows | x64, ARM64 | NSIS .exe |
| macOS | Intel x64, Apple Silicon arm64 | .dmg |
| Linux | x64, ARM64 | .AppImage và .deb |

AppImage cần quyền chạy file (ví dụ `chmod +x HuyIDE-*.AppImage`); một số distro cần FUSE tương thích. Debian/Ubuntu dùng `sudo apt install ./<tên-file>.deb`. macOS kéo app từ DMG vào Applications. Chỉ cài file từ repo chính thức sau khi kiểm tra checksum, không tắt Gatekeeper/SmartScreen toàn hệ thống. Windows build mặc định chưa ký; macOS chỉ cấu hình ad-hoc, không có Developer ID/notarization. Hệ điều hành có thể chặn installer chưa xác minh. Để phân phối chuyên nghiệp, thiết lập signing/notarization riêng với chứng chỉ hợp lệ và secrets GitHub, không commit credentials. Không khẳng định bản unsigned cài được trên mọi cấu hình hệ điều hành.

### 4. Cơ chế dữ liệu và tính năng

- Origin desktop ổn định `huyide://app/` được đăng ký standard + secure. Gói chỉ phục vụ bốn static asset từ allowlist; không mở cổng localhost, không cấp quyền đọc tệp tùy ý, không Node integration hoặc preload bridge cho renderer. BrowserWindow dùng sandbox, context isolation, webSecurity; điều hướng ngoài chỉ cho link Releases GitHub và model JetBrains qua trình duyệt hệ thống. Không tắt TLS/CORS/sandbox để ép chạy. Chưa có audit độc lập và iframe cùng origin vẫn là hạn chế kế thừa V4.
- IndexedDB và cache ở profile riêng của HuyIDE, không chung storage với Chrome/Safari. Đăng nhập cùng tài khoản để đồng bộ dự án cloud. Phần guest hoặc workspace chưa sync phải xuất JSON bên web rồi nhập trong app. Không tự đọc profile trình duyệt. Có thể phải đăng nhập lại khi đóng/mở ứng dụng vì sessionStorage V4 không phải phiên desktop lưu vĩnh viễn. Cache runtime và AI lần đầu sẽ tải lại cho profile app.
- Native menu, cửa sổ riêng, single instance, hộp thoại lưu file, đóng cửa sổ chờ flush IndexedDB (10 giây) rồi hỏi nếu không xác nhận lưu. Không hứa flush khi máy mất điện/force quit. Giữ cơ chế recovery V4.
- C++/Python tiếp tục WASM/Web Worker như V4; không tự chạy binary native hoặc shell. AI vẫn dùng model/engine đã có; nút chọn model JAR được mở thêm trong desktop. Tài nguyên WASM/AI phải tải lần đầu (hoặc chọn file model) và có trong cache để chạy offline. GPU/AI phụ thuộc thiết bị, chưa benchmark. Không coi giao diện mở offline là AI/compiler offline hoàn chỉnh.
- Kiểm tra bản mới qua menu HuyIDE → Tải / Kiểm tra bản mới hoặc Cài đặt → Ứng dụng máy tính → Tải HuyIDE. Không tự tải/cài executable ngầm; nâng cấp bằng bộ cài đã kiểm chứng. Giữ appId/profile khi nâng cấp; không xóa dữ liệu khi gỡ cài đặt Windows theo cấu hình NSIS.

### 5. Nghiệm thu trước phát hành

`npm test` chạy bộ test backend V4 nếu có mã backend riêng, test local mock, SW mock, kiểm tra allowlist, tên file/URL release, các target và cấu hình desktop. `npm run smoke` mở Electron với profile test riêng, thử Guest, secure context, Node không khả dụng, IndexedDB flush/reload và Blob Worker/WASM API. Linux runner cần `xvfb-run -a npm run smoke`. Bài smoke không kiểm chứng login thật, compile thật hoặc AI model thật. Khi phát hành cần thực hiện thủ công trên từng OS/kiến trúc:

1. Cài, chạy, đóng/mở, cập nhật, xác minh biểu tượng và hộp thoại; không xuất hiện lỗi crash hoặc mất dữ liệu.
2. Guest: tạo file/thư mục, kéo thả, nhập/xuất JSON, lưu khi đóng app và mở lại.
3. Login OTP, mở dự án cloud cũ, sửa code trên web và desktop, kiểm tra xung đột, lịch sử, backup, settings, logout và reset. Kiểm tra CORS Apps Script trên origin custom; nếu lỗi, sửa trên staging trước, không tắt webSecurity.
4. Compile C++ và chạy Python với input/output, stop, tải/cache runtime. Kiểm tra AI completion thật, nhập JAR, kiểm tra tốc độ và bộ nhớ. Mất mạng sau cache, khởi động lại và reconnect.
5. Check release UI với link public thật và SHA-256, test cả macOS Intel/ARM và Linux/Windows. Kiểm thử Windows ARM trên thiết bị ARM thật. Chỉ publish sau khi phù hợp.

### 6. Giới hạn kiểm chứng hiện tại

Đã chạy toàn bộ test Node trong môi trường tạo source, kiểm tra cú pháp JavaScript và staging copy. Không cài được dependencies Electron vì DNS registry.npmjs.org không truy cập được (EAI_AGAIN). Do đó chưa thực thi Electron smoke, chưa build installer .exe/.dmg/.AppImage/.deb, chưa chạy workflow GitHub Actions, chưa ký số, chưa kiểm thử Apps Script LIVE hoặc runtime AI/compiler trên các OS. Bản hiện tại pin Electron 45.7.0 và electron-builder 26.18.0; chưa có package-lock.json vì không cài được dependencies. Sau lần `npm install` thành công, rà soát lockfile, commit lockfile vào repo và chuyển CI sang `npm ci` để tái lập dependency; tiếp tục cập nhật bản vá Electron. Không tuyên bố 100% hoàn thiện hoặc bảo đảm tương thích tất cả thiết bị. Không thay đổi LIVE, backend giữ nguyên V4.

### 7. V5.1 — Tải trực tiếp trong Cài đặt

- Bỏ nút tải ở trang đăng nhập và toolbar, bỏ hộp thoại tải riêng. Thêm nhóm “Ứng dụng máy tính” vào Cài đặt gốc. Dùng đúng class `settingGroup`, `settingsGrid`, `settingsBtns`, và button gốc; không có CSS hoặc animation riêng.
- Mở Cài đặt: nhận diện OS và kiến trúc bằng UA Client Hints, thông tin nền tảng và dấu hiệu GPU Mac nếu cần; lấy release stable công khai. Mặc định Windows .exe, macOS .dmg, Linux .AppImage; người dùng Linux có thể chọn .deb. Bấm nút sẽ mở URL asset chính xác trong trình duyệt; không mở danh sách tải.
- Một số trình duyệt che thông tin kiến trúc, đặc biệt macOS Safari hoặc browser chạy giả lập. Khi không đủ dữ liệu, chọn thủ công trong danh sách có sẵn; không đoán chỉ từ chữ MacIntel. Có thể đổi lựa chọn nếu browser báo sai kiến trúc. Không tự tải trước khi bấm.
- Nếu release chưa có, thiếu asset hoặc mạng lỗi, hiển thị trạng thái/Thử lại. Service Worker cache JS giao diện tải, không cache thông tin tài khoản hay API.
- Kiểm thử V5.1: npm test PASS, 19 script inline kiểm tra cú pháp PASS, 12 trường hợp thiết bị và mô phỏng click/retry/asset PASS. Bài Playwright `test_desktop_settings.py` chưa chạy đến UI do Chromium báo ERR_BLOCKED_BY_ADMINISTRATOR; chưa xác minh hiệu ứng trực quan hoặc tải bộ cài thật.
