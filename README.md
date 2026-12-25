# Nah Center

Một cửa sổ chứa phiên Claude Code và terminal của mọi project, trên Windows và trong WSL.

## Cài (một lần)

Cần Git và Node.js 22.12 trở lên (xem bằng `node -v`). Mở PowerShell trong Warp:

```
git clone https://github.com/nhatanhnay/nahcenter
cd nahcenter
npm install
npm link
```

`npm install` tải vài trăm MB, vì có Electron và một bản Claude Code cho project Windows.

Cập nhật: đóng Nah Center, vào folder này gõ `git pull`, rồi gõ `nah`. Thư viện mới (nếu có) tự cài khi mở.

Muốn gõ `nah .` ngay trong WSL, mở WSL ở folder nahcenter (`/mnt/c/...`) và chạy một lần:

```
mkdir -p ~/.local/bin && ln -sf "$PWD/bin/nah-wsl.sh" ~/.local/bin/nah
```

## Dùng

```
nah                 mở cửa sổ
nah .               thêm folder hiện tại vào cửa sổ đang mở
nah ../web ../api   thêm nhiều folder một lúc
nah --ram           so RAM của VS Code và Nah Center đang chạy
```

Nút **Thêm project** có sẵn: chọn folder trong WSL, chọn folder Windows, và danh sách folder mở gần đây trong VS Code.

## WSL

Project trong WSL có nhãn **WSL**. Claude Code chạy bên trong WSL, dùng đúng đăng nhập, cài đặt, CLAUDE.md và lịch sử ở đó.

## Tài khoản Claude

Cài đặt (góc trái dưới) hiện email và gói đang dùng của project đang mở. Bấm "Đổi tài khoản…" để thêm tài khoản khác hoặc chọn tài khoản cho riêng project đó. Các phiên đang mở tự nối lại, hội thoại giữ nguyên.
Tài khoản mặc định là của `~/.claude`, dùng chung với lệnh `claude` và extension VS Code. Tài khoản thêm vào nằm ở `~/.nahcenter/accounts`, chỉ tách phần đăng nhập; lịch sử phiên, cài đặt, CLAUDE.md, skills vẫn dùng chung. MCP toàn cục được chép sang một lần lúc thêm.
WSL và Windows giữ đăng nhập riêng. Có nhiều tài khoản thì usage ở góc trái là của tài khoản mà project đang mở dùng.
Nah Center tìm Claude Code trong WSL theo thứ tự: lệnh `claude`, rồi bản nằm trong extension Claude Code của VS Code; có nhiều bản thì dùng bản mới nhất.

## Phiên Claude

- Model và effort: bấm tên model ở ô nhập. Đổi lúc nào cũng được, kể cả khi Claude đang chạy, và chỉ áp dụng cho phiên đó.
- Quyền: bấm nút cạnh nút gửi (mặc định ghi "Hỏi trước"), hoặc Shift+Tab, để chọn Auto, Kế hoạch... Trong bảng đó có mục đặt chế độ mặc định cho phiên mới.
- `@` để nhắc file, `/` để mở bảng lệnh, dán hoặc thả ảnh và file vào ô nhập.
- Bảng lệnh (nút `/`): đính kèm, quay lại, lưu câu trả lời, xuất hội thoại, model, effort, Ultracode, MCP, kiểu trả lời, quyền, và mọi lệnh cùng skill của Claude Code. Enter để chạy, Tab để điền lệnh rồi gõ thêm.
- Quay lại: rê chuột vào tin nhắn của bạn rồi bấm mũi tên cong. Khôi phục được code, hội thoại, hoặc tách thành phiên mới. File chỉ bị đổi bằng lệnh terminal thì không khôi phục được.
- Đồng hồ ở ô nhập là hạn của prompt cache: nhắn tiếp trước khi hết thì nhanh và đỡ tốn usage hơn.
- Đường dẫn file: bấm vào là xem ngay trong app. Ảnh, video, âm thanh, PDF, trang HTML, markdown và code đều xem được; `file.py:120` thì mở đúng dòng 120. Mũi tên trái phải để chuyển giữa các ảnh và video. Ctrl+bấm thì mở trong VS Code.
- Loại khác (Word, Excel, AVI...) có nút "Mở bằng app khác". File chạy được như .exe thì chỉ mở folder chứa nó.
- Mã màu như `#00c471` hay `hsl(48 95% 54%)` có ô màu bên cạnh.
- Link web: bấm vào thì hỏi mở trong Nah Center (thành một tab của project) hay bằng trình duyệt. Tích "Lần sau làm luôn, không hỏi" để nhớ lựa chọn; đổi lại ở nút `/`, mục "Khi bấm link". Chuột phải vào link thì luôn được chọn.
- Tab web: Ctrl+R tải lại, Ctrl+L sửa địa chỉ, Alt+←/→ lùi tiến. Đăng nhập trong tab được lưu riêng, không dùng chung với trình duyệt của bạn. Mỗi tab là một tiến trình riêng nên tốn thêm RAM; đóng tab là trả lại.
- Phiên cũ: nút đồng hồ. Có cả phiên bạn đã mở bằng VS Code hoặc terminal ở cùng project.
- Đừng mở cùng một phiên ở hai nơi cùng lúc.
- Gợi ý câu tiếp theo: sau mỗi lượt, Claude đoán câu bạn sắp nhắn và hiện chữ mờ trong ô nhập. Tab hoặc → để lấy, Esc để bỏ, gõ câu khác thì nó tự ẩn. Tắt ở nút `/`, mục "Gợi ý câu tiếp theo".
- Hội thoại dài: app chỉ dựng phần gần màn hình để đỡ RAM, cuộn tới đâu dựng tới đó. Muốn chép cả hội thoại thì dùng "Xuất hội thoại" ở nút `/`, đừng dùng Ctrl+A.

## Cài đặt và RAM

Góc trái dưới có RAM đang chiếm (cả app và mọi phiên Claude Code, bấm vào để xem từng phiên) và nút Cài đặt: cỡ chữ, chế độ của phiên mới, cách mở link, Remote Control, thông báo, gợi ý câu tiếp theo, đổi tài khoản.
Ctrl + lăn chuột, hoặc Ctrl + `=` và Ctrl + `-`, để phóng to, thu nhỏ chữ; Ctrl + `0` về mặc định. Trong tab web, Ctrl + lăn chuột phóng to trang đó.

## Thông báo của Windows

Khi bạn đang ở app khác, Nah Center báo lúc một phiên cần bạn (có tiếng) hoặc vừa xong (không tiếng). Bấm vào thông báo để mở đúng phiên đó.
Terminal chỉ báo khi có câu hỏi hoặc chuông. Tắt bật ở nút `/`, mục "Thông báo của Windows"; bật lại thì có một thông báo thử.
Windows bắt buộc app phải có lối tắt trong Start Menu mới hiện được thông báo, nên Nah Center tự tạo lối tắt "Nah Center" ở đó.

## Agent và RAM

Mục "Agent" dưới ô nhập cho biết số agent đang chạy và tổng RAM của phiên. Bấm vào để mở sơ đồ:

- Mỗi thẻ là một agent: đang làm gì, đã chạy bao lâu, bao nhiêu token, và RAM của lệnh agent đó đang chạy. Nút vuông để dừng riêng agent đó, bấm tên để tới chỗ của nó trong hội thoại.
- Vòng tròn ở thẻ phiên chính là phần ngữ cảnh đã dùng.
- Các agent chạy chung trong một tiến trình Claude Code, nên không tách được RAM riêng cho từng agent. Phần dùng chung đó là dòng "Claude Code".
- Số đo cập nhật mỗi 2 giây khi bảng mở. Trong WSL là bộ nhớ thật tiến trình chiếm (PSS); trên Windows là working set.

## File hướng dẫn

Nút quyển sách trên mỗi project mở CLAUDE.md và các file hướng dẫn khác, chia theo lúc Claude đọc.
Ô tìm phía trên mở được mọi file chữ trong project, hoặc tạo file .md mới. Lưu bằng Ctrl+S.

## Remote Control

Mọi phiên Claude mở trong Nah Center tự bật Remote Control, nên xem và điều khiển được từ claude.ai/code và app Claude.
Nút Remote Control dưới ô nhập có viền xanh khi đang bật, chữ vàng khi chưa bật được; bấm vào để tắt cho phiên đó hoặc tắt hẳn.
Khi bật, nội dung phiên được lưu trên máy chủ Anthropic để đồng bộ giữa các thiết bị. Phiên chỉ điều khiển được khi Nah Center đang mở.

## Vòng số ở cột trái

| Vòng | Nghĩa |
|---|---|
| Cam đặc | Cần bạn: xin quyền, câu hỏi hoặc tiếng chuông |
| Xanh dương, xoay | Đang chạy |
| Xanh lá | Vừa xong, bạn chưa xem |
| Xám | Không có gì mới |

Với terminal thường, trạng thái được đoán từ chữ in ra.

## Usage

Góc trái dưới hiện phần đã dùng trong hạn mức 5 giờ và hạn mức tuần, cập nhật sau mỗi lượt trả lời.

## Phím tắt

| Phím | Việc |
|---|---|
| Ctrl+1 … Ctrl+9 | Tới project theo số |
| Ctrl+Shift+J | Tới project cần bạn tiếp theo |
| Ctrl+Tab | Tab kế tiếp trong project |
| Ctrl+Shift+T / W | Mở tab mới / đóng tab |
| Ctrl+Shift+H | Phiên Claude cũ |
| Ctrl+Shift+E | File hướng dẫn |
| Ctrl+Shift+A | Agent và RAM |
| Ctrl+Shift+O | Thêm project |
| Ctrl+Shift+B | Thu gọn cột trái |
| Enter / Shift+Enter | Gửi / xuống dòng |
| Esc | Dừng Claude |
| 1, 2, 3 | Chọn khi Claude xin quyền |

Nhấp đúp vào tab để đổi tên.

Đóng cửa sổ sẽ dừng việc đang chạy. Lần mở sau, các project và phiên Claude được mở lại.

Nah Center chạy Claude Code qua Agent SDK bằng đăng nhập của chính bạn. Dùng cho cá nhân thì được; nếu phát hành cho người khác, họ cần dùng API key riêng.
