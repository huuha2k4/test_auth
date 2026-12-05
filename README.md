# HaHome

HaHome là ứng dụng lưu lối tắt website cá nhân dùng React + Vite, NestJS và PostgreSQL trên Neon. Frontend và backend có lockfile riêng để triển khai thành hai project Vercel Hobby từ cùng một repository.

## 1. Cài đặt và cấu hình local

Dùng Node.js 24.x và npm. Từ thư mục gốc, chạy:

```powershell
npm --prefix backend ci
npm --prefix frontend ci
```

Tạo `backend/.env` và `frontend/.env` từ file `.env.example` tương ứng nếu chưa có. Cấu hình backend:

| Biến | Giá trị |
| --- | --- |
| `DATABASE_URL` | Chuỗi **pooled** lấy từ Neon Console → Connect. Chọn project `hacore-auth`, branch `production`, database `neondb`, role có quyền đọc, tạo và cập nhật hàng trong `public.users`. Giữ thông số TLS trong URL Neon và kiểm tra hostname có `-pooler`. |
| `DIRECT_URL` | Tùy chọn. Chuỗi kết nối **direct** cùng branch/database để CLI introspection. Nếu bỏ trống, CLI dùng `DATABASE_URL`. |
| `JWT_SECRET` | Chuỗi ngẫu nhiên tối thiểu 32 byte. Tạo bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`, rồi lưu riêng vào `.env`. |
| `FRONTEND_URL` | `http://localhost:5173` khi chạy local. Có thể liệt kê nhiều origin chính xác, phân tách bằng dấu phẩy. |

Frontend local dùng `VITE_API_URL=http://localhost:3000/api`. Mở frontend tại `http://localhost:5173` và dùng `localhost` nhất quán cho hai địa chỉ local để trình duyệt có thể dùng cookie `Secure` trên loopback. Bản build production luôn gọi API qua đường dẫn cùng origin `/api`.

## 2. Đồng bộ Prisma với bảng có sẵn

Sau khi điền `DATABASE_URL`, chạy từ thư mục gốc:

```powershell
npm --prefix backend run db:pull
npm --prefix backend run db:generate
```

`db pull` đọc metadata PostgreSQL, sau đó cập nhật file schema local. Kiểm tra model `User` còn map tới `public.users` với UUID, timestamp có múi giờ và các cột snake_case. Giữ các mapping tên trường vì chúng là tên mà repository sử dụng. Quy trình cho bảng hiện có chỉ cần introspection và generate. Các lệnh `prisma db push`, `prisma migrate reset` và `prisma migrate dev` có thể sửa hoặc xóa dữ liệu.

### Migration phiên đăng nhập

Database cũ đã có `users` và `bookmarks`. Áp dụng [migration phiên đăng nhập](backend/prisma/sql/20261204_auth_sessions.sql) lên database đích trước khi chạy backend mới:

```powershell
npm --prefix backend run db:migrate:sessions
```

Lệnh dùng `DIRECT_URL` nếu có, nếu không dùng `DATABASE_URL`. Xác nhận branch Neon đích trước khi chạy. SQL chạy trong transaction, chỉ bổ sung bảng `auth_sessions` và các index, có thể chạy lại. Build và khởi động backend không tự áp dụng migration.

## 3. Chạy local

Chạy backend trong một terminal PowerShell:

```powershell
$env:NODE_ENV = "development"
npm --prefix backend run dev
```

Chạy frontend trong terminal khác:

```powershell
npm --prefix frontend run dev
```

Mở [frontend local](http://localhost:5173/login), [Swagger local](http://localhost:3000/api/docs) hoặc [Swagger JSON](http://localhost:3000/api/docs-json) trong chế độ development. Build và khởi động backend theo cách production local bằng `npm --prefix backend run build` và `npm --prefix backend start`. Hai lệnh build có thể chạy khi chưa có thông tin kết nối Neon.

### API

| Method | Endpoint | Thành công | Chức năng |
| --- | --- | --- | --- |
| GET | `/api/health` | 200 | Trạng thái backend |
| GET | `/api/health/db` | 200 | Kiểm tra PostgreSQL bằng `SELECT 1`; trả 503 nếu không kết nối được |
| POST | `/api/auth/register` | 201 | Nhận `fullName`, `email`, `password`, `confirmPassword`; trả 409 khi email trùng |
| POST | `/api/auth/login` | 200 | Nhận `email`, `password`, trả Access Token và đặt refresh cookie |
| POST | `/api/auth/refresh` | 200 | Nhận refresh cookie và gửi cookie đã xoay cùng Access Token mới |
| GET | `/api/auth/me` | 200 | Trả hồ sơ an toàn; yêu cầu `Authorization: Bearer <accessToken>` |
| POST | `/api/auth/logout` | 200 | Thu hồi phiên từ refresh cookie và xóa cookie |

Access Token có hạn 15 phút và nằm trong RAM. Refresh Token có hạn tuyệt đối 30 ngày từ lần đăng nhập, được lưu trong cookie host-only `HttpOnly; Secure; SameSite=Strict` tại `/api/auth`. Mỗi lần refresh thay cookie, chỉ lưu hash của token hiện hành trong database. Yêu cầu đồng thời dùng token vừa xoay nhận `409` và có thể thử lại với cookie mới. Replay sau khoảng chờ ngắn sẽ thu hồi phiên. API kiểm tra phiên chưa hết hạn và chưa bị thu hồi khi xác thực Access Token.

Login, refresh và logout yêu cầu header `Origin` nằm trong `FRONTEND_URL`. Trình duyệt gửi header này tự động trên POST. Khi gọi bằng script, đặt `Origin` chính xác và dùng cùng một cookie jar cho login, refresh và logout.

Thành công trả `{ "success": true, "data": ... }`. Lỗi trả `{ "success": false, "error": { "message": "...", "details": ["..."] } }`, trong đó `details` chỉ có với lỗi DTO. Health DB trả thêm `data.status` và `data.responseTimeMs` khi mất kết nối. Dashboard hiển thị thời gian khứ hồi đo ở trình duyệt và thời gian truy vấn đo ở backend.

### Web & API

Sau khi đăng nhập, mở **Web & API** ở thanh bên hoặc vào `/bookmarks`. Mục này dùng bảng `public.bookmarks` có sẵn. Backend nhận chủ sở hữu từ Bearer JWT. Các API đều yêu cầu đăng nhập.

| Method | Endpoint | Dữ liệu |
| --- | --- | --- |
| GET | `/api/bookmarks` | Bộ lọc tùy chọn `q`, `category`, `favorite=true\|false` |
| POST | `/api/bookmarks` | `name`, `url`, `category`, `description`, `icon_url` tùy chọn |
| GET | `/api/bookmarks/:id` | Chi tiết website |
| PATCH | `/api/bookmarks/:id` | Các trường cần đổi. Gửi `null` để xóa ghi chú hoặc logo |
| DELETE | `/api/bookmarks/:id` | Xóa website |
| PATCH | `/api/bookmarks/:id/favorite` | `{ "isFavorite": true }` hoặc `false` |
| PATCH | `/api/bookmarks/reorder` | `category` và mảng `ids` theo thứ tự mong muốn. Các mục ngoài mảng giữ vị trí tương đối |

Sau khi tải lại `/bookmarks`, frontend khôi phục phiên và giữ nguyên đường dẫn. Trình duyệt ưu tiên URL ảnh biểu tượng do người dùng nhập, sau đó dùng favicon có sẵn cho Neon Console và Nodaroo Free. Với các trang khác, trình duyệt thử `/favicon.ico` của website rồi đến dịch vụ favicon của Google. Nếu ảnh vẫn không tải được, ứng dụng hiển thị biểu tượng quả địa cầu.

### Thông tin cá nhân và ảnh đại diện

Chạy [SQL bổ sung `avatar_key`](backend/prisma/sql/20261205_users_avatar_key.sql) thủ công trên Neon trước khi dùng phiên bản backend có hồ sơ cá nhân. Script thêm một cột nullable, giữ nguyên dữ liệu đã có và có thể chạy lại. Ứng dụng và quá trình build không tự áp dụng script.

Frontend đọc hồ sơ từ `GET /api/auth/me`. `PATCH /api/profile` nhận `fullName`. `POST /api/profile/avatar/uploads` nhận `contentType` và `size`, trả URL `PUT` có hiệu lực 5 phút và một ticket. Sau khi trình duyệt tải ảnh trực tiếp lên Tigris, `POST /api/profile/avatar/confirm` nhận ticket để backend xác minh và lưu WebP. `DELETE /api/profile/avatar` đưa hồ sơ về ảnh mặc định. Các API hồ sơ yêu cầu Bearer JWT. Email chỉ đọc.

Đặt năm biến `S3_*` theo `backend/.env.example`, chỉ ở backend. Bucket giữ chế độ private. CORS của bucket cần cho phép origin của frontend gửi `PUT` với header `Content-Type`. Trình duyệt tự gửi `Content-Length` của Blob đã ký. Hồ sơ, đăng nhập và refresh trả URL đọc có hạn cho ảnh đã lưu. PostgreSQL chỉ giữ object key.

Ảnh tạm dùng prefix `avatar-uploads/`. Backend dọn ảnh tạm khi xác nhận và dọn ảnh cũ sau khi database ghi thành công. Có thể đặt lifecycle hết hạn riêng cho prefix `avatar-uploads/` để dọn các lượt upload bị bỏ dở. Khi kho lưu trữ không xóa được một object, hoặc database mất kết nối đúng lúc commit và chưa thể xác minh ảnh đang dùng, tệp có thể cần dọn sau. [Tài liệu CORS của Tigris](https://www.tigrisdata.com/docs/buckets/cors/)

`npm --prefix backend run test:profile` chạy kiểm thử hồ sơ. Test tích hợp cần `PROFILE_TEST_DATABASE_URL` trỏ đến PostgreSQL kiểm thử đã có schema người dùng, phiên và migration avatar. Test tích hợp dùng bộ giả lập S3 cục bộ.

### Kiểm thử

```powershell
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run test:api
npm --prefix backend run test:neon
npm --prefix backend run test:bookmarks
npm --prefix backend run test:sessions
Invoke-RestMethod http://localhost:3000/api/health
Invoke-RestMethod http://localhost:3000/api/health/db
```

- `test:api` chạy Nest thật trên cổng local ngẫu nhiên. Bộ kiểm thử bao gồm JWT hết hạn, xác thực DTO, CORS, Helmet, Swagger, phản hồi database không khả dụng và 15 request health đồng thời.
- `test:neon` dùng URL từ môi trường hoặc `backend/.env`. Bộ kiểm thử tạo một tài khoản QA ngẫu nhiên, kiểm tra xung đột đăng ký đồng thời, băm bcrypt, cập nhật `last_login_at`, thông tin đăng nhập sai và 15 lần đọc hồ sơ đồng thời. Tác vụ dọn dẹp chỉ xóa chính bản ghi được tạo khi có cả UUID và email khớp, nên role kiểm thử cần thêm quyền xóa hàng đó. Khi thiếu URL, runner báo **skipped**.
- `test:bookmarks` tạo hai tài khoản QA ngẫu nhiên để kiểm tra CRUD, thứ tự lưu trên Neon và việc chặn truy cập chéo. Khi xóa hai tài khoản QA, PostgreSQL dọn bookmark của chúng theo khóa ngoại có sẵn.
- `test:sessions` yêu cầu `AUTH_TEST_DATABASE_URL` trỏ tới database kiểm thử đã áp dụng migration. Bộ kiểm thử xác minh thuộc tính cookie, thời hạn, race khi refresh, replay, thu hồi và hết hạn.
- Trong trình duyệt, đăng nhập, mở `/bookmarks`, tải lại và đóng/mở lại trình duyệt với cùng hồ sơ. Kiểm tra phiên được khôi phục tại route đó. Sau khi đăng xuất, tải lại route bảo vệ để xác nhận phiên đã bị thu hồi.

## 4. Đưa mã nguồn lên GitHub

Tạo repository GitHub trống. Từ thư mục gốc:

```powershell
git init -b main
git add .
git status --short
git commit -m "Build HaHome"
git remote add origin https://github.com/OWNER/hacore-auth.git
git push -u origin main
```

Kiểm tra chỉ có `.env.example` trong staging. Hai lockfile `package-lock.json` cần nằm trong Git.

## 5. Tạo hai project Vercel Hobby

Cấu hình biến môi trường trước lần deploy đầu tiên. Chỉ thực hiện deploy production sau khi đã được chủ dự án xác nhận.

| | Backend | Frontend |
| --- | --- | --- |
| Root Directory | `backend` | `frontend` |
| Framework Preset | NestJS | Vite |
| Node.js | 24.x | 24.x |
| Install Command | `npm ci --include=dev` | `npm ci --include=dev` |
| Build Command | `npm run build` | `npm run build` |
| Output Directory | `dist` | `dist` |
| Domain hiện tại | `test-auth-tau.vercel.app` | `test.hacore.dev` |

1. Trong Vercel, chọn **Add New → Project**, import repository GitHub và đặt Root Directory là `backend`. Giữ preset NestJS. `backend/vercel.json` chỉ định build và một region Singapore (`sin1`).
2. Backend dùng `DATABASE_URL` pooled của Neon, `JWT_SECRET` production và `FRONTEND_URL=https://test.hacore.dev`. Nếu có nhiều origin được phép, liệt kê từng origin chính xác. Áp dụng migration phiên vào đúng branch Neon trước khi deploy backend. `JWT_EXPIRES_IN` cũ có thể gỡ vì Access Token cố định 15 phút.
3. Deploy backend trước frontend. Bản build frontend gọi `https://test.hacore.dev/api/...` và Vercel rewrite đến `test-auth-tau.vercel.app`. Trình duyệt nhận cookie từ cùng origin với ứng dụng nên không phụ thuộc vào third-party cookies. Không bật cache cho rewrite API. Biến `VITE_API_URL` chỉ dùng khi chạy Vite development.
4. Với Preview, đổi đích rewrite sang backend Preview tương ứng và thêm đúng origin frontend Preview vào `FRONTEND_URL` ở backend Preview. Dùng secret và branch Neon tách biệt đã chạy migration.
5. Sau deploy, kiểm tra `/api/health` và `/api/health/db` trên hostname frontend qua rewrite. Trong tab Network, xác nhận `POST /api/auth/login` và `refresh` trả `Set-Cookie` với `HttpOnly; Secure; SameSite=Strict`, `Path=/api/auth` và không có `Domain`. Kiểm tra F5, mở lại trình duyệt, đăng xuất và F5 lại với chế độ chặn third-party cookies đang bật.
6. Phiên cũ trước đợt nâng cấp cần đăng nhập lại một lần để nhận refresh cookie.

Vercel phát hiện `src/main.ts` và đóng gói `dist/main.js` sau build thành một Function. Ứng dụng Nest giữ một Prisma Client khởi tạo khi có query đầu tiên. Adapter PostgreSQL dùng tối đa bốn kết nối mỗi instance, kết hợp endpoint pooler của Neon. API dùng Bearer JWT trong header, Helmet, CORS theo danh sách origin và Swagger chỉ trong development local. Các thông tin xác thực và mật khẩu không được lưu trong localStorage.

Tài liệu chính thức [NestJS trên Vercel](https://vercel.com/docs/frameworks/backend/nestjs), [region cho Vercel Functions](https://vercel.com/docs/functions/configuring-functions/region), [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) và [Prisma connection pool](https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool).
