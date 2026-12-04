# Hacore Auth

Ứng dụng xác thực tài khoản dùng React + Vite, NestJS và PostgreSQL trên Neon. Frontend và backend có lockfile riêng để triển khai thành hai project Vercel Hobby từ cùng một repository.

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
| `JWT_EXPIRES_IN` | `1h` mặc định. Hỗ trợ hậu tố `s`, `m`, `h`, `d`. |
| `FRONTEND_URL` | `http://localhost:5173` khi chạy local. Có thể liệt kê nhiều origin chính xác, phân tách bằng dấu phẩy. |

Frontend local dùng `VITE_API_URL=http://localhost:3000/api`. Giá trị `VITE_*` được đưa vào bundle trình duyệt.

## 2. Đồng bộ Prisma với bảng có sẵn

Sau khi điền `DATABASE_URL`, chạy từ thư mục gốc:

```powershell
npm --prefix backend run db:pull
npm --prefix backend run db:generate
```

`db pull` đọc metadata PostgreSQL, sau đó cập nhật file schema local. Kiểm tra model `User` còn map tới `public.users` với UUID, timestamp có múi giờ và các cột snake_case. Giữ các mapping tên trường vì chúng là tên mà repository sử dụng. Quy trình cho bảng hiện có chỉ cần introspection và generate. Các lệnh `prisma db push`, `prisma migrate reset` và `prisma migrate dev` có thể sửa hoặc xóa dữ liệu.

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
| POST | `/api/auth/login` | 200 | Nhận `email`, `password`; trả `accessToken` và `user` |
| GET | `/api/auth/me` | 200 | Trả hồ sơ an toàn; yêu cầu `Authorization: Bearer <accessToken>` |
| POST | `/api/auth/logout` | 200 | Xác nhận đăng xuất; yêu cầu Bearer token |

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

Sau khi tải lại `/bookmarks`, đăng nhập lại sẽ đưa bạn về Web & API. Không cần thêm biến môi trường. Backend không gọi URL website để lấy favicon. Trình duyệt gửi hostname đến dịch vụ favicon và dùng icon mặc định nếu ảnh không tải được.

### Kiểm thử

```powershell
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run test:api
npm --prefix backend run test:neon
npm --prefix backend run test:bookmarks
Invoke-RestMethod http://localhost:3000/api/health
Invoke-RestMethod http://localhost:3000/api/health/db
```

- `test:api` chạy Nest thật trên cổng local ngẫu nhiên. Bộ kiểm thử bao gồm JWT hết hạn, xác thực DTO, CORS, Helmet, Swagger, phản hồi database không khả dụng và 15 request health đồng thời.
- `test:neon` dùng URL từ môi trường hoặc `backend/.env`. Bộ kiểm thử tạo một tài khoản QA ngẫu nhiên, kiểm tra xung đột đăng ký đồng thời, băm bcrypt, cập nhật `last_login_at`, thông tin đăng nhập sai và 15 lần đọc hồ sơ đồng thời. Tác vụ dọn dẹp chỉ xóa chính bản ghi được tạo khi có cả UUID và email khớp, nên role kiểm thử cần thêm quyền xóa hàng đó. Khi thiếu URL, runner báo **skipped**.
- `test:bookmarks` tạo hai tài khoản QA ngẫu nhiên để kiểm tra CRUD, thứ tự lưu trên Neon và việc chặn truy cập chéo. Khi xóa hai tài khoản QA, PostgreSQL dọn bookmark của chúng theo khóa ngoại có sẵn.
- Trong trình duyệt, truy cập thẳng `/dashboard` khi chưa đăng nhập, đăng ký, đăng nhập, kiểm tra thẻ tài khoản và hai thẻ kết nối, bấm kiểm tra lại, rồi đăng xuất. Tải lại Dashboard sau khi đăng nhập sẽ đưa về Login vì JWT nằm trong bộ nhớ của trang. JWT đã phát hành có hiệu lực đến khi hết hạn nếu vẫn còn một bản sao bên ngoài ứng dụng.

## 4. Đưa mã nguồn lên GitHub

Tạo repository GitHub trống. Từ thư mục gốc:

```powershell
git init -b main
git add .
git status --short
git commit -m "Build Hacore Auth"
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
| Domain dự kiến | `auth-api.hacore.dev` | `auth.hacore.dev` |

1. Trong Vercel, chọn **Add New → Project**, import repository GitHub và đặt Root Directory là `backend`. Giữ preset NestJS. `backend/vercel.json` chỉ định build và một region Singapore (`sin1`).
2. Đặt `DATABASE_URL` là URL pooled thật của Neon, `JWT_SECRET` là secret production riêng, `JWT_EXPIRES_IN=1h` và `FRONTEND_URL=https://auth.hacore.dev`. `DIRECT_URL` có thể giữ ở local vì build chỉ generate client.
3. Tạo project thứ hai từ cùng repository, đặt Root Directory là `frontend` và cấu hình `VITE_API_URL=https://auth-api.hacore.dev/api`. Rewrite trong `frontend/vercel.json` hỗ trợ truy cập trực tiếp hoặc refresh ở các route SPA.
4. Nếu kiểm thử qua Preview, cấu hình URL backend Preview tương ứng trong project frontend, thêm đúng origin Preview được phép vào CORS của backend và dùng secret cùng Neon branch phù hợp cho môi trường đó. Đổi biến Vite cần build lại frontend.
5. Vào **Settings → Domains** của mỗi project, thêm tên miền tương ứng, rồi tạo bản ghi DNS đúng theo giá trị Vercel hiển thị. Chờ Vercel xác nhận DNS và HTTPS. Nếu xác minh qua hostname `.vercel.app`, dùng hostname thực tế trong `VITE_API_URL` và `FRONTEND_URL` trong lần build đó.
6. Sau deploy, mở `https://auth-api.hacore.dev/api/health` và `/api/health/db` trên cùng host. Cả hai phải trả 200. Kiểm tra Swagger JSON trả 404, đăng ký/đăng nhập từ frontend, trạng thái hệ thống, đăng xuất và truy cập trực tiếp route Dashboard.

Vercel phát hiện `src/main.ts` và đóng gói `dist/main.js` sau build thành một Function. Ứng dụng Nest giữ một Prisma Client khởi tạo khi có query đầu tiên. Adapter PostgreSQL dùng tối đa bốn kết nối mỗi instance, kết hợp endpoint pooler của Neon. API dùng Bearer JWT trong header, Helmet, CORS theo danh sách origin và Swagger chỉ trong development local. LocalStorage chỉ lưu tùy chọn giao diện.

Tài liệu chính thức [NestJS trên Vercel](https://vercel.com/docs/frameworks/backend/nestjs), [region cho Vercel Functions](https://vercel.com/docs/functions/configuring-functions/region), [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) và [Prisma connection pool](https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool).
