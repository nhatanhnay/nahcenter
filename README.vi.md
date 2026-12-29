# Nah Center

[English](README.md)

Một cửa sổ chứa phiên Claude Code, ChatGPT, Gemini và terminal của mọi project, trên Windows và trong WSL.

![Bốn project ở cột trái, một phiên đang mở](docs/main.png)

> **Dự án không chính thức.** Nah Center không do Anthropic, OpenAI hay Google làm, bảo trợ hay hỗ trợ. App chạy Claude Code nguyên bản qua [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview), chạy ChatGPT qua [Codex](https://github.com/openai/codex) nguyên bản của OpenAI, và chạy Gemini qua [Antigravity CLI](https://antigravity.google/docs/cli/acp/) nguyên bản của Google, đều bằng tài khoản hoặc API key của chính bạn.

## Làm được gì

- **Nhiều project, một khung.** Project nằm ở cột trái, vòng số cho biết cái nào đang chạy, vừa xong hay đang cần bạn. Mỗi lúc chỉ hiện một phiên hoặc một terminal.
- **ChatGPT và Gemini cạnh Claude.** Bấm **+** rồi chọn bên muốn mở. Dùng gói ChatGPT và Google AI bạn đang có, chung khung chat, lịch sử, xin quyền và thanh limit.
- **Claude giao việc cho ChatGPT và Gemini**, theo dõi như agent của chính nó, nhận kết quả rồi làm tiếp.
- **Windows và WSL cùng một chỗ.** Project WSL chạy ngay trong WSL, với đăng nhập, cài đặt và lịch sử ở đó.
- **Bấm là xem.** Ảnh, video, PDF, trang HTML, markdown và code mở thành tab cạnh hội thoại. Phóng to ảnh, chép ảnh, chép chữ hay chép cả file.
- **Sửa file .md ngay trên trang đang xem**, kể cả ô trong bảng.
- **Bảng Hoạt động:** RAM, CPU, sơ đồ agent, và các file phiên đó làm ra.
- **Hết limit thì tự chạy tiếp** khi limit có lại. **Tắt app thì Claude vẫn làm tiếp** trong nền.
- **Xem trên điện thoại.** Quét một mã QR là điện thoại thấy project nào đang chạy, cần bạn hay vừa xong, và nhận được thông báo. Bấm vào phiên để đọc và xem output, bật thêm thì trả lời và duyệt luôn từ điện thoại.
- **Giải phóng RAM** của một project mà vẫn giữ nguyên các tab.
- **Tìm trong lịch sử** theo tên phiên hoặc theo câu đã nói.

![Claude giao Gemini viết test, thẻ GEM đang chạy trong sơ đồ agent](docs/handoff.png)

## Cần có

- Windows 10 (1809 trở lên) hoặc Windows 11. Chưa hỗ trợ macOS và Linux.
- Một trong hai: gói Claude có kèm Claude Code, hoặc API key lấy ở [Claude Console](https://platform.claude.com)
- Có project trong WSL thì cần WSL và Claude Code cài bên trong nó
- Muốn dùng phiên ChatGPT thì cần gói ChatGPT có kèm Codex, như Plus
- Muốn dùng phiên Gemini thì cần tài khoản Google dùng được Antigravity, ví dụ có gói Google AI Pro

## Cài

1. Tải **[Nah-Center-Setup.exe](https://github.com/nhatanhnay/nahcenter/releases/latest/download/Nah-Center-Setup.exe)** rồi mở lên. Không cần quyền admin, không cần Git hay Node.js.
2. Trong lúc cài, nó tải Claude Code từ npm là nơi Anthropic phát hành, khoảng vài trăm MB nên đợi vài phút.
3. Xong thì app tự mở, từ đó có sẵn trong Start Menu.

File chưa có chữ ký số nên Windows có thể cảnh báo: bấm **More info**, rồi **Run anyway**. Không muốn vậy thì cài từ mã nguồn ở dưới.

Nah Center tự cập nhật từ repo này. Muốn gỡ thì vào **Settings**, **Apps** của Windows.

### Cài từ mã nguồn

Cần [Node.js](https://nodejs.org) 22.12 trở lên và [Git](https://git-scm.com/downloads/win). Mở PowerShell:

```powershell
git clone https://github.com/nhatanhnay/nahcenter
cd nahcenter
npm install
npm link
```

`npm install` tải vài trăm MB, vì có sẵn một bản Claude Code cho project Windows. Lần đầu gõ `nah` còn tải thêm Electron nên đợi một chút.

Rồi mở app:

```powershell
nah
```

Gõ lệnh này ở terminal nào cũng được. Sau lần mở đầu tiên, bạn mở app từ Start Menu (**Nah Center**) hoặc ghim vào taskbar, không cần terminal nữa.

## Đăng nhập

Nah Center không có đăng nhập riêng, app dùng đúng tài khoản mà Claude Code đang đăng nhập. **Bạn đang dùng lệnh `claude` hoặc extension VS Code trên máy này rồi thì không phải làm gì thêm.**

Windows và WSL giữ đăng nhập riêng. Có project ở đâu thì đăng nhập một lần ở đó.

### Project Windows

1. Mở một project Windows trong Nah Center (nút **Thêm project**).
2. Bấm **Cài đặt** ở góc trái dưới, rồi **Đổi tài khoản…**
3. Một tab terminal mở ra, lệnh `auth login` của Claude Code đã gõ sẵn. Nhấn Enter.
4. Đăng nhập trong trình duyệt. Terminal có hỏi mã thì dán mã trình duyệt đưa cho.
5. Vài giây sau Nah Center tự nhận ra, và hiện email của bạn trong **Cài đặt**.

Đã cài Claude Code trên Windows thì gõ `claude auth login` ở terminal nào cũng được.

### Project WSL

1. Chưa có Claude Code trong WSL thì cài:

   ```bash
   curl -fsSL https://claude.ai/install.sh | bash
   ```

   Bản nằm trong extension Claude Code của VS Code cũng dùng được.
2. Đăng nhập trong WSL:

   ```bash
   claude auth login
   ```

   Hoặc mở một project WSL trong Nah Center rồi làm như trên: **Cài đặt**, **Đổi tài khoản…**

### Dùng API key

Ghi key vào file cài đặt của Claude Code. Trên Windows là `%USERPROFILE%\.claude\settings.json`, trong WSL là `~/.claude/settings.json`:

```json
{
  "env": {
    "ANTHROPIC_API_KEY": "sk-ant-..."
  }
}
```

File đã có nội dung thì chỉ thêm phần `env` vào. **Cài đặt** sẽ ghi "Đang dùng API key". File này là chữ thường, ai mở cũng đọc được, nên đừng đưa vào repo. Remote Control và thanh usage cần tài khoản Claude nên không chạy với API key.

### ChatGPT

1. Bấm **+** trong project rồi chọn **Mở phiên ChatGPT**.
2. Lần đầu, tab mời bạn tải Codex: khoảng 165 MB, bung ra khoảng 500 MB, lấy từ npm là nơi OpenAI phát hành. Windows và mỗi bản WSL có một bản riêng.
3. Bấm **Đăng nhập ChatGPT** rồi làm tiếp trong trình duyệt.

**Máy đã đăng nhập Codex từ trước thì app dùng luôn tài khoản đó**, dù trên web bạn đang ở tài khoản khác. Xem email và tên gói ở **Cài đặt**, dòng ChatGPT; sai thì bấm **Đổi tài khoản ChatGPT…**. Danh sách model là do OpenAI trả về theo tài khoản, nên thấy thiếu model thì xem dòng này trước.

Trình duyệt không quay lại được app thì chọn **Dùng mã thay thế**. Tài khoản ChatGPT cũng riêng cho Windows và từng bản WSL.

### Gemini

1. Bấm **+** trong project rồi chọn **Mở phiên Gemini**.
2. Máy chưa có Antigravity CLI thì tab mời bạn tải. File lấy từ kho phát hành của chính Google, so mã kiểm tra của Google, rồi đặt đúng chỗ bộ cài của họ vẫn đặt, nên lệnh `agy` trong terminal và phiên trong app là một. Windows và mỗi bản WSL có một bản riêng.
3. Bấm **Đăng nhập Google** rồi làm tiếp trong trình duyệt. Ở WSL thì chép mã ở trang cuối dán vào tab.

Máy đã đăng nhập `agy` từ trước thì app cũng dùng luôn tài khoản đó. Xem và đổi ở **Cài đặt**, dòng Gemini.

Với tài khoản cá nhân, Google mặc định được dùng những gì bạn gửi để cải thiện model. Muốn tắt thì mở `agy` trong terminal, gõ `/config` rồi tắt **Enable Telemetry**.

### Đổi tài khoản

Cũng ở **Cài đặt**: Claude, ChatGPT và Gemini mỗi bên một dòng có email, tên gói và nút đổi riêng. Đổi xong thì các phiên đang mở tự nối lại bằng tài khoản mới, hội thoại giữ nguyên. Trình duyệt đang ở tài khoản nào thì đăng nhập bằng tài khoản đó, nên đổi ở trang web của bên đó trước. Lệnh `claude`, `codex`, `agy` và extension VS Code ở cùng nơi cũng đổi theo, vì dùng chung đăng nhập.

## Tài khoản và điều khoản của Anthropic

- Mật khẩu và token không đi qua Nah Center. Claude Code tự đăng nhập, trong terminal của nó và trình duyệt của bạn, rồi tự giữ thông tin đăng nhập.
- Mỗi người dùng tài khoản hoặc key của mình. Việc bạn dùng Claude theo điều khoản của Anthropic, không theo giấy phép của dự án này.
- ChatGPT cũng vậy: Codex tự đăng nhập và tự giữ thông tin trong `.codex` ở folder home, việc bạn dùng theo điều khoản của OpenAI.
- Gemini cũng vậy: lệnh `agy` tự đăng nhập và tự giữ thông tin. Mục 6 trong [điều khoản Antigravity của Google](https://antigravity.google/terms) cho một giao diện khác chạy chương trình nguyên bản qua ACP, đúng cách Nah Center làm, và cấm phần mềm khác dùng mã đăng nhập của nó. Nah Center không bao giờ đọc mã đó.
- [Trang pháp lý của Anthropic](https://code.claude.com/docs/en/legal-and-compliance) yêu cầu người làm sản phẩm trên Agent SDK dùng API key. Muốn làm sản phẩm hay dịch vụ từ mã nguồn này thì đọc trang đó trước. Chưa chắc có nên dùng gói Claude với Nah Center không thì dùng API key.

## Dùng

```
nah                 mở cửa sổ
nah .               thêm folder hiện tại vào cửa sổ đang mở
nah ../web ../api   thêm nhiều folder một lúc
nah --ram           so RAM của VS Code và Nah Center đang chạy
```

Nút **Thêm project** có sẵn: chọn folder trong WSL, chọn folder Windows, và danh sách folder mở gần đây trong VS Code.

Muốn hỏi chuyện không liên quan project nào thì chọn **Chat thường, không cần project** ở cùng menu. Phiên chạy trong folder `nah-chat` ở folder home của bạn, file Claude tạo ra cũng nằm ở đó.

Muốn gõ `nah .` ngay trong WSL, mở WSL ở folder nahcenter (`/mnt/c/...`) và chạy một lần:

```bash
mkdir -p ~/.local/bin && ln -sf "$PWD/bin/nah-wsl.sh" ~/.local/bin/nah
```

## WSL

Project trong WSL có nhãn **WSL**. Claude Code chạy bên trong WSL, dùng đúng đăng nhập, cài đặt, CLAUDE.md và lịch sử ở đó.
Nah Center tìm Claude Code trong WSL theo thứ tự: lệnh `claude`, rồi bản nằm trong extension Claude Code của VS Code; có nhiều bản thì dùng bản mới nhất.

## Phiên ChatGPT

- Nút **+** có cả hai bên, chọn model nào là mở tab của bên đó. Tab ChatGPT có nhãn **GPT**.
- Khung chat, lịch sử, tìm kiếm, bảng Hoạt động, giải phóng RAM, chạy tiếp khi tắt app và khi hết limit đều giống phiên Claude. Đứng ở tab nào thì góc trái dưới hiện limit của bên đó.
- Codex canh bằng một vùng an toàn chứ không hỏi từng lệnh. Hỏi trước: đọc thoải mái, sửa thì hỏi. Tự sửa file: làm trong project, muốn ra ngoài hay dùng mạng thì hỏi. Auto: như Tự sửa file, model khác xét duyệt thay bạn.
- Đổi model, effort hay chế độ lúc đang chạy thì có hiệu lực từ lượt sau.
- Không có Remote Control và Ultracode vì đó là của Claude. Quay lại thì chỉ quay được hội thoại, không quay được code, vì Codex không giữ bản cũ của file.
- Project có CLAUDE.md mà không có AGENTS.md thì phiên ChatGPT cũng đọc CLAUDE.md.
- Gõ `/review` để nhờ xem lại thay đổi chưa commit, `$tên` để gọi skill của Codex.

## Phiên Gemini

- Dùng như phiên ChatGPT, tab có nhãn **GEM**. Gói Google có kèm model Claude và GPT thì chọn được trong danh sách model; nhóm đó có limit riêng, góc trái dưới đổi theo.
- Theo Google, Auto trên Windows cần Windows 11 24H2 trở lên và tài khoản cá nhân; trong WSL thì dùng được như Linux. Máy không có thì phiên hỏi trước.
- Project nằm trong thư mục tạm của Windows (`%TEMP%`) thì Gemini tự sửa file mà không hỏi, kể cả ở chế độ Hỏi trước. Project ở chỗ khác thì hỏi bình thường.
- Gemini đọc GEMINI.md và AGENTS.md. Quay lại thì chỉ quay được hội thoại, không quay được code.

## Claude giao việc cho ChatGPT và Gemini

Cứ nói trong phiên Claude, ví dụ "giao ChatGPT viết test cho file này" hay "nhờ phiên Gemini kia xem lại đoạn vừa sửa".

- Claude mở một tab của bên đó cạnh tab của nó, hoặc nhắn vào tab đang có, nhận câu trả lời rồi làm tiếp. Giao nhiều việc một lúc cũng được, kết quả tự gửi về sau.
- Mỗi phiên được giao là một thẻ trong sơ đồ Agent của phiên Claude: đang làm gì, bao lâu, model nào, chiếm bao nhiêu RAM. Bấm tên để mở tab của nó, nút vuông để dừng riêng việc đó.
- Bên được giao làm trong cùng folder nhưng không thấy hội thoại giữa bạn và Claude, chỉ thấy những gì Claude viết cho nó.
- Quyền luôn theo bên chặt hơn, giữa chế độ của Claude lúc đó và chế độ của tab bên kia. Cần hỏi thì nó hỏi bạn ở tab của nó.
- Bấm dừng Claude lúc đang đợi thì việc đó cũng dừng.
- Claude chỉ có phần này khi máy đã có Codex hoặc Antigravity CLI.

## Phiên Claude

- Model: bấm tên model ở ô nhập. Effort: thanh kéo ngay cạnh đó. Ultracode: nút bật tắt, để Claude chia việc lớn cho nhiều agent (tốn usage hơn). Đổi lúc nào cũng được, kể cả khi Claude đang chạy, và chỉ áp dụng cho phiên đó.
- Quyền: bấm nút cạnh nút gửi hoặc Shift+Tab để chọn Auto, Hỏi trước, Kế hoạch... Phiên mới bắt đầu ở Auto như Claude Code; đổi được trong bảng đó hoặc trong Cài đặt.
- `@` để nhắc file, `/` để mở bảng lệnh, dán hoặc thả ảnh và file vào ô nhập.
- Bảng lệnh (nút `/`): đính kèm, quay lại, lưu câu trả lời, xuất hội thoại, model, effort, Ultracode, MCP, kiểu trả lời, quyền, và mọi lệnh cùng skill của Claude Code. Enter để chạy, Tab để điền lệnh rồi gõ thêm.
- Quay lại: rê chuột vào tin nhắn của bạn rồi bấm mũi tên cong. Khôi phục được code, hội thoại, hoặc tách thành phiên mới. File chỉ bị đổi bằng lệnh terminal thì không khôi phục được.
- Đồng hồ ở ô nhập là hạn của prompt cache: nhắn tiếp trước khi hết thì nhanh và đỡ tốn usage hơn.
- File Claude gửi cho bạn: ảnh và video hiện ngay trong hội thoại, bấm vào ảnh để phóng to; loại khác là nút bấm để xem.
- Kết quả review code, trang Claude đăng lên claude.ai và lời nhắn cho bạn luôn hiện rõ, không bị gấp lại. Kết quả của công cụ MCP (cả ảnh chụp) thì bấm mũi tên để mở.
- Mã màu như `#00c471` hay `hsl(48 95% 54%)` có ô màu bên cạnh.
- Link web: bấm vào thì hỏi mở trong Nah Center (thành một tab của project) hay bằng trình duyệt. Tích "Lần sau làm luôn, không hỏi" để nhớ lựa chọn; đổi lại ở nút `/`, mục "Khi bấm link". Chuột phải vào link thì luôn được chọn.
- Tab web: Ctrl+R tải lại, Ctrl+L sửa địa chỉ, Alt+←/→ lùi tiến. Đăng nhập trong tab được lưu riêng, không dùng chung với trình duyệt của bạn. Mỗi tab là một tiến trình riêng nên tốn thêm RAM; đóng tab là trả lại.
- Thanh tab: lăn chuột để xem các tab bị khuất, kéo tab để xếp lại thứ tự, nhấp đúp để đổi tên, bấm nút giữa để đóng. Tab file trong bảng Hoạt động cũng lăn và kéo được.
- Phiên mới và project chưa mở phiên nào đều có sẵn danh sách phiên gần đây, bấm vào là mở lại.
- Phiên cũ: nút đồng hồ. Gõ vào ô trên cùng để tìm trong mọi phiên của project, theo tên và theo nội dung tin nhắn; bấm vào chỗ khớp là tới đúng tin đó. Gõ không dấu cũng ra, gõ có dấu thì tìm đúng dấu. Có cả phiên bạn đã mở bằng VS Code hoặc terminal ở cùng project.
- Đừng mở cùng một phiên ở hai nơi cùng lúc.
- Gợi ý câu tiếp theo: sau mỗi lượt, Claude đoán câu bạn sắp nhắn và hiện chữ mờ trong ô nhập. Tab hoặc → để lấy, Esc để bỏ, gõ câu khác thì nó tự ẩn. Tắt ở nút `/`, mục "Gợi ý câu tiếp theo".
- Mở lại phiên dài thì app hiện khoảng 400 mục cuối. Cuộn lên gần đầu là tự tải tiếp phần cũ hơn.
- Hội thoại dài: app chỉ dựng phần gần màn hình để đỡ RAM, cuộn tới đâu dựng tới đó. Muốn chép cả hội thoại thì dùng "Xuất hội thoại" ở nút `/`, đừng dùng Ctrl+A.

## Xem và sửa file

![Sửa một ô trong bảng của file .md ngay trên trang đang xem](docs/edit.png)

Bấm vào đường dẫn file trong hội thoại, hoặc file trong tab Output, là mở thành một tab ở bảng bên phải. Ảnh, video, âm thanh, PDF, trang HTML, markdown và code đều xem được; `file.py:120` thì mở đúng dòng 120. Ctrl+bấm thì mở trong VS Code. Nút mũi tên hai đầu phóng ra cả cửa sổ.

- **Ảnh:** giữ Ctrl và lăn chuột để phóng ngay chỗ con trỏ. Ảnh to hơn khung thì giữ chuột kéo để xem chỗ khác, bấm vào ảnh hoặc Ctrl+`0` để về vừa khung.
- **Chép:** nút chép ở góc, hoặc Ctrl+C. Ảnh thì chép ảnh, file chữ thì chép nội dung, PDF và video thì chép chính file đó để dán vào folder hay khung chat. Bấm phải để chọn cách chép khác, có cả chép đường dẫn.
- **Sửa file .md:** bấm vào chữ nào là gõ được ngay chỗ đó, kể cả ô trong bảng và khối mã, rồi tự lưu. App chỉ thay đúng đoạn bạn sửa. Claude sửa chỗ khác của file cùng lúc thì giữ cả hai; sửa đúng đoạn đó thì app không ghi đè, phần bạn gõ nằm trong clipboard. Đoạn nào viết kiểu lạ chưa sửa thẳng được thì app báo mở bằng VS Code.
- **Loại khác** (Word, Excel, AVI...) có nút "Mở bằng app khác". File chạy được như .exe thì chỉ mở folder chứa nó.

| Phím khi sửa file .md | Việc |
|---|---|
| Enter | Thêm đoạn hoặc mục mới; trong bảng thì xuống ô dưới |
| Shift+Enter | Xuống dòng trong cùng đoạn |
| Tab / Shift+Tab | Ô kế / ô trước; ở ô cuối thì Tab thêm hàng |
| Ctrl+B / Ctrl+I | Đậm / nghiêng |
| Ctrl+Z / Ctrl+Y | Lùi / làm lại, kể cả sau khi đã lưu |
| Esc | Thôi sửa |

Bấm phải vào bảng để thêm hoặc xóa hàng. Bấm vào ô vuông của danh sách việc để đánh dấu xong.

## Góc trái dưới

- **Biểu đồ xung:** CPU, ổ đĩa và card của cả máy trong 2 phút gần nhất, 2 giây đo một lần. Rê chuột vào để xem tốc độ đọc ghi, VRAM, nhiệt độ. Card chỉ đo được với NVIDIA, vì số lấy từ `nvidia-smi` đi kèm driver. Thu nhỏ cửa sổ thì ngừng đo; muốn tắt hẳn thì vào Cài đặt, mục "Biểu đồ CPU, ổ đĩa, card".
- **Cột đứng:** RAM của Nah Center (cả app và mọi phiên Claude Code), và khi có project WSL đang chạy thì thêm RAM, swap, `/tmp` của cả WSL. Bấm vào RAM để xem từng project, từng phiên; bấm vào `/tmp` để xem cái gì to nhất trong đó.
- **Thanh ngang:** quota 5 giờ và quota tuần.

Màu cho biết số đó thuộc về đâu: xanh dương là Windows, tím là WSL, xanh ngọc là cả máy. Riêng quota luôn là thanh ngang màu xanh dương. RAM của WSL không tính phần cache file mà Linux tự nhả khi cần, nên thường thấp hơn số Task Manager báo.

Nút Cài đặt: cỡ chữ, chế độ của phiên mới, cách mở link, Remote Control, thông báo, gợi ý câu tiếp theo, đổi tài khoản.
Ctrl + lăn chuột, hoặc Ctrl + `=` và Ctrl + `-`, để phóng to, thu nhỏ chữ; Ctrl + `0` về mặc định. Con trỏ đang ở trên ảnh trong phần xem file thì các phím này phóng ảnh. Trong tab web, Ctrl + lăn chuột phóng to trang đó.

## Giải phóng RAM

Hết giờ làm một project thì rê chuột vào nó ở cột trái rồi bấm hình trăng, hoặc nút ⋯ của project, "Giải phóng RAM". App dừng Claude Code, terminal và trang web của project đó, còn các tab thì giữ nguyên.

- Bấm vào project hay tab nào thì tab đó mở lại, hội thoại đọc lại từ lịch sử. Chỉ tab bạn mở mới chiếm RAM.
- Chữ đang gõ dở vẫn còn.
- Phiên nào Claude đang làm dở thì để làm xong rồi mới giải phóng.
- Terminal đã gõ lệnh, hay phiên còn lệnh chạy nền (dev server chẳng hạn), thì app hỏi trước khi dừng. Có thể chọn chừa các tab đó.
- Terminal mở lại là một shell mới, cuộn lên để đọc chữ cũ.
- Remote Control của các phiên đó tắt cho tới khi bạn mở lại.

## Tắt app khi Claude đang làm

Phiên Claude, ChatGPT và Gemini chạy trong một tiến trình nền riêng. Tắt app lúc đang làm dở thì app hỏi: để chạy ngầm, dừng hết, hay ở lại. Để chạy ngầm thì Claude làm tiếp, mở lại Nah Center là nối vào đúng chỗ đang chạy, câu hỏi đang chờ cũng còn nguyên. App lỗi hay cập nhật giữa chừng cũng không ngắt phiên. Việc xong hết thì tiến trình nền tự thoát, không chiếm RAM nữa.

- Phiên đang rảnh thì tắt theo app như trước. Terminal cũng vậy, vì chỉ các phiên chat chạy ngầm được.
- Lúc app tắt thì chưa có thông báo của Windows khi Claude làm xong; mở lại app mới thấy. Điện thoại đã ghép thì vẫn nhận được, xem [Xem trên điện thoại](#xem-trên-điện-thoại).
- Không muốn chạy ngầm thì tắt ở Cài đặt, mục "Phiên đang dở chạy tiếp khi tắt app".
- Chữ đang gõ dở trong ô nhập được giữ lại qua các lần tắt app.

## Ngôn ngữ

Cài đặt, mục "Ngôn ngữ": Tiếng Việt hoặc English. Máy mới thì theo ngôn ngữ của Windows. Đổi xong giao diện tải lại, phiên đang chạy không bị ngắt.

## Hết limit giữa chừng

Phiên đang chạy dở mà hết limit thì app hiện giờ limit có lại, tới giờ đó tự cho Claude chạy tiếp đúng chỗ dừng. Chỉ cần để app mở. Bạn nhắn tin thì khỏi đợi; đổi sang tài khoản còn limit thì chạy tiếp ngay. Tắt app rồi mở lại thì phiên vẫn đợi tiếp; nếu limit đã có lại từ lâu trong lúc app tắt thì app hỏi trước. Sau 3 lần tự chạy tiếp liền nhau thì nghỉ, đợi bạn. Tắt ở Cài đặt, mục "Tự chạy tiếp khi limit có lại".

## Bảng Hoạt động

![Bảng Hoạt động: RAM, CPU, sơ đồ agent và các file Claude làm ra](docs/agents.png)

Mục "Agent" dưới ô nhập cho biết số agent đang chạy và tổng RAM của phiên. Bấm vào, hoặc Ctrl+Shift+A, để mở bảng. Phần trên là RAM, CPU, card của phiên và sơ đồ agent, phần dưới là các file Claude làm ra. Kéo mép trái hoặc vạch giữa để đổi cỡ.

- Agent đang chạy là một thẻ, xong thì thu lại thành một dòng. Mỗi agent cho biết đang làm gì, đã chạy bao lâu, bao nhiêu token, và RAM, CPU của lệnh agent đó đang chạy. Nút vuông để dừng riêng agent đó, bấm tên để tới chỗ của nó trong hội thoại.
- ChatGPT và Gemini đang làm việc Claude giao cũng là một thẻ, có nhãn GPT hay GEM và số RAM riêng, vì mỗi phiên bên đó là một tiến trình riêng.
- Vòng tròn ở thẻ phiên chính là phần ngữ cảnh đã dùng.
- Các agent của Claude chạy chung trong một tiến trình Claude Code, nên không tách được RAM hay CPU riêng cho từng agent. Phần dùng chung đó là ô màu "WSL" (tím) hoặc "Windows" (xanh dương), tùy phiên chạy ở đâu. "Code" (cam) là các lệnh Claude đang chạy.
- CPU là phần của phiên trong toàn bộ CPU của máy, như Task Manager.
- Card: chỉ hiện khi phiên có lệnh đang dùng card, và lệnh đó có chữ "card" ở dòng của nó. VRAM là của cả card, gồm cả phần Windows đang dùng, vì driver không cho biết riêng từng tiến trình trong WSL. Mới có cho phiên chạy trong WSL. Card của cả máy thì xem ở biểu đồ góc trái dưới.
- File Claude gửi, tạo hoặc sửa nằm trong tab Output, mới nhất ở trên. Bấm vào thì mở thành tab riêng, xem thêm ở mục [Xem và sửa file](#xem-và-sửa-file).
- Số đo cập nhật mỗi 2 giây khi bảng mở. Trong WSL là bộ nhớ thật tiến trình chiếm (PSS); trên Windows là working set.

## File hướng dẫn

Project chưa có CLAUDE.md thì tab này có nút **Để Claude viết**: Claude xem qua project rồi viết file, bằng lệnh `/init` của Claude Code, trong một phiên riêng.
Nút quyển sách trên mỗi project mở CLAUDE.md và các file hướng dẫn khác, chia theo lúc Claude đọc. AGENTS.md và GEMINI.md, là file ChatGPT và Gemini đọc, cũng nằm ở đây.
Ô tìm phía trên mở được mọi file chữ trong project, hoặc tạo file .md mới. Lưu bằng Ctrl+S.

## Remote Control

Mọi phiên Claude mở trong Nah Center tự bật Remote Control, nên xem và điều khiển được từ claude.ai/code và app Claude.
Nút Remote Control dưới ô nhập có viền xanh khi đang bật, chữ vàng khi chưa bật được; bấm vào để tắt cho phiên đó hoặc tắt hẳn.
Khi bật, nội dung phiên được lưu trên máy chủ Anthropic để đồng bộ giữa các thiết bị. Phiên chỉ điều khiển được khi Nah Center đang mở.

## Xem trên điện thoại

Nút **Xem trên điện thoại** ở góc trái dưới cho điện thoại hay laptop khác xem mọi project trong Nah Center: cái nào đang chạy và bao lâu rồi, cái nào cần bạn, cái nào vừa xong. Trang đó tên là Nah Satellite. Bấm vào một phiên để đọc hội thoại, xem kết quả từng lệnh và mở file nó làm ra. Mặc định tắt.

Có hai cách nối, chọn trong bảng:

- **Tailscale:** không cần máy chủ. Cài một app miễn phí trên máy tính và điện thoại.
- **VPS của tôi:** bạn có VPS thì cài [Nah Link](https://github.com/nhatanhnay/nahlink) lên đó bằng một lệnh. Điện thoại không phải cài gì, tên miền có cũng được, không có thì dùng thẳng IP.

### Bằng Tailscale

1. Cài [Tailscale](https://tailscale.com/download) trên máy này và trên điện thoại, đăng nhập cùng một tài khoản. Đây là mạng riêng nối các máy của bạn với nhau. Gói cá nhân của họ miễn phí, chỉ cho việc phi thương mại.
2. Bấm **Xem trên điện thoại**, rồi **Bật xem từ xa**. Lần đầu Tailscale có thể đưa một trang để bạn đồng ý bật HTTPS. Tên máy của bạn trong Tailscale khi đó nằm trong sổ chứng chỉ công khai, nên đừng đặt tên máy có gì riêng tư.
3. Bật Tailscale trên điện thoại và quét mã QR. Mã dùng được một lần, trong 5 phút.

### Bằng VPS

1. Trên VPS, chạy lệnh trong [trang của Nah Link](https://github.com/nhatanhnay/nahlink/blob/main/README.vi.md). Cuối cùng nó in ra một mã nối, VPS nào mã nấy.
2. Bấm **Xem trên điện thoại**, **Bật xem từ xa**, chọn **VPS của tôi**, rồi dán mã nối.
3. Quét mã QR bằng điện thoại.

Máy này gọi ra VPS nên nhà không phải mở cổng. Tin đi qua VPS được mã hóa bằng khóa chỉ điện thoại và máy này có. Trang web thì do VPS đưa ra, nên chỉ dùng VPS của chính bạn.

### Trên điện thoại

Trên Android, chọn **Cài đặt ứng dụng** trong menu của Chrome để có icon như một app. Trên iPhone thì mở địa chỉ trong bảng bằng Safari, thêm vào màn hình chính trước, mở từ đó rồi nhập mã trong bảng, vì app trên màn hình chính không dùng chung đăng nhập với Safari.

Bấm **Thông báo** trên điện thoại để được báo khi một project cần bạn quá 15 giây, hoặc khi một lượt chạy từ 1 phút trở lên vừa xong. Bật tắt riêng cho từng loại, từng thiết bị.

Nút **Output** trong một phiên liệt kê file nó tạo, sửa, gửi bạn, hoặc nhắc tới trong folder project (trừ file ẩn và file khóa). Ảnh, video, âm thanh, Markdown và chữ mở ngay trên điện thoại, file nào cũng lưu về được. PDF chỉ mở được ở trình duyệt biết hiện PDF. Qua VPS xem được file tới 25 MB, qua Tailscale tới 100 MB. File HTML chạy trong khung tách riêng, không có mạng, nên phần lấy từ internet hay từ file khác sẽ thiếu.

- Tắt app mà để phiên chạy ngầm thì điện thoại vẫn xem và vẫn được báo. Việc xong hết thì tiến trình nền ở lại thêm 30 phút cho bạn xem kết quả rồi mới thoát. Terminal thì chỉ thấy lúc app đang mở.
- Máy tính tắt hoặc ngủ, hay Nah Center đã tắt mà không còn phiên nào chạy, thì điện thoại báo mất nối.
- Gỡ một thiết bị trong cùng bảng đó, hoặc tắt mục của nó, là có hiệu lực ngay.

### Trả lời và duyệt từ điện thoại

Phần này tắt với mọi thiết bị, tới khi bạn bật **Cho trả lời và duyệt** cạnh thiết bị đó trong bảng trên máy tính. Khi đó điện thoại nhắn được cho phiên Claude, ChatGPT hay Gemini, trả lời câu hỏi của nó, và cho phép hoặc từ chối từng yêu cầu một.

- Điện thoại hiện cả câu lệnh hay chỗ sửa trước rồi mới tới nút. Yêu cầu dài quá không hiện hết được thì chỉ duyệt được trên máy tính.
- Trên điện thoại không có "không hỏi lại", và duyệt kế hoạch từ đó thì vẫn hỏi trước mỗi lần sửa file.
- Mỗi lần duyệt gắn với đúng một yêu cầu, nên bấm muộn hay bấm hai lần đều không có tác dụng.
- Không gõ được vào terminal, không mở phiên mới, không đổi cài đặt, không chạy lệnh bắt đầu bằng `/`.
- Phiên đã nghỉ vì bạn tắt app thì nhắn một tin là nó chạy lại, giữ đúng model và chế độ quyền của nó. Phiên đang ở chế độ không hỏi thì nhận tin là làm luôn, không hỏi.
- Bảng trên máy tính ghi lại những việc vừa làm từ điện thoại.

Bật rồi thì ai cầm điện thoại đó đang mở khóa cũng có thể cho phiên chạy lệnh trên máy bạn. Đi qua VPS thì ai chiếm được VPS cũng có thể, vì họ sửa được trang web mà điện thoại mở. Qua Tailscale thì không có rủi ro thứ hai này, vì trang đến thẳng từ máy tính của bạn.

## Usage

Góc trái dưới hiện phần đã dùng trong hạn mức 5 giờ và hạn mức tuần. Số chạy theo ngay trong lúc Claude làm, kể cả phần các agent phụ dùng.

## Thông báo của Windows

Khi bạn đang ở app khác, Nah Center báo lúc một phiên cần bạn (có tiếng) hoặc vừa xong (không tiếng). Bấm vào thông báo để mở đúng phiên đó.
Terminal chỉ báo khi có câu hỏi hoặc chuông. Tắt bật ở nút `/`, mục "Thông báo của Windows"; bật lại thì có một thông báo thử.
Windows bắt buộc app phải có lối tắt trong Start Menu mới hiện được thông báo, nên Nah Center tự tạo lối tắt "Nah Center" ở đó.

## Vòng số ở cột trái

| Vòng | Nghĩa |
|---|---|
| Vàng đặc | Cần bạn: xin quyền, câu hỏi hoặc tiếng chuông |
| Xanh dương, xoay | Đang chạy |
| Xanh lá | Vừa xong, bạn chưa xem |
| Xám | Không có gì mới |

Với terminal thường, trạng thái được đoán từ chữ in ra.

## Phím tắt

| Phím | Việc |
|---|---|
| Ctrl+1 … Ctrl+9 | Tới project theo số |
| Ctrl+Shift+J | Tới project cần bạn tiếp theo |
| Ctrl+Tab | Tab kế tiếp trong project |
| Ctrl+Shift+T / W | Mở tab mới / đóng tab |
| Ctrl+Shift+H | Phiên Claude cũ |
| Ctrl+Shift+E | File hướng dẫn |
| Ctrl+Shift+A | Bảng Hoạt động |
| Ctrl+Shift+O | Thêm project |
| Ctrl+Shift+B | Thu gọn cột trái |
| Shift+Tab | Đổi chế độ quyền |
| Enter / Shift+Enter | Gửi / xuống dòng |
| Ctrl+lăn chuột | Cỡ chữ, hoặc phóng ảnh khi con trỏ ở trên ảnh |
| 1, 2, 3 | Chọn khi Claude xin quyền |

Nhấp đúp vào tab để đổi tên.

Lần mở sau, các project và phiên Claude được mở lại.

## Cập nhật

App tự hỏi GitHub lúc mở và mỗi 30 phút. Có commit mới thì nó tải sẵn và hiện nút "Có bản mới, cập nhật" ở góc trái dưới. Bấm nút đó thì app tắt, thay file rồi tự mở lại; không bấm thì lần mở app kế tiếp cũng tự áp dụng. Phải cài thêm thư viện thì app hỏi trước, vì mất vài phút.
Cập nhật xong thì các phiên đang mở tự mở lại lần lượt, đúng project, đúng thứ tự tab, còn nguyên chữ đang gõ. Máy còn dưới 1 GB RAM thì dừng ở đó, phần còn lại bấm vào tab mới mở. Terminal không giữ được lệnh đang chạy, nên mở lại từ đầu ở đúng folder.

Phiên đang chạy vẫn chạy ngầm trong lúc app mở lại, bằng bản trước. Rảnh hết thì phần chạy ngầm tự đổi sang bản mới, và lúc đó điện thoại mới có trang mới. Không muốn đợi thì mở **Xem trên điện thoại**, bấm **Đổi ngay**: phiên dừng một chút rồi tự chạy tiếp. Lần nào phải cài thêm thư viện thì phiên cũng phải dừng, nên app hỏi: đợi các phiên xong rồi tự cập nhật, hoặc cập nhật ngay.

Nghĩa là bạn chạy đúng những gì đang có trên nhánh `main`. Muốn tự quyết thì tắt ở Cài đặt, mục "Tự cập nhật từ GitHub", rồi khi nào cần thì tự `git pull`. Nếu bạn có sửa code trong folder nahcenter thì app không ghi đè.

## Dữ liệu nào rời khỏi máy

- Claude Code gửi hội thoại lên Anthropic, như khi bạn dùng nó ở bất cứ đâu. Phiên ChatGPT gửi lên OpenAI qua Codex, phiên Gemini gửi lên Google qua Antigravity CLI, kể cả việc Claude giao sang.
- Remote Control bật sẵn. Khi bật, nội dung phiên còn được lưu trên máy chủ Anthropic để đồng bộ giữa các thiết bị. Tắt cho từng phiên hoặc tắt hẳn trong Cài đặt.
- Xem trên điện thoại mặc định tắt. Khi bật, thiết bị phải ghép bằng mã trước. Qua Tailscale thì Nah Center chỉ nghe ngay trên máy (127.0.0.1) và Tailscale đưa thiết bị của bạn vào. Qua VPS thì Nah Center gọi ra Nah Link của bạn; VPS thấy IP, lúc nối và cỡ tin, không đọc được nội dung, trừ khi có người chiếm được VPS và sửa trang web trên đó. Thiết bị thấy tên project, tên phiên và tab, trạng thái và giờ. Hội thoại, kết quả lệnh và file output chỉ được gửi khi bạn mở chúng trên thiết bị đã ghép, và Nah Link không lưu gì trong đó. Ai chiếm được VPS và sửa trang web đó thì từ lúc ấy đọc được những gì bạn mở, và làm được việc trong phiên nếu bạn cho thiết bị trả lời và duyệt. Bật thông báo trên thiết bị thì tên project và trạng thái đi qua máy chủ thông báo của hãng làm trình duyệt (Google, Apple, Mozilla hay Microsoft), đã mã hóa nên hãng không đọc được.
- Ngoài hai việc trên, Nah Center chỉ gọi tới GitHub để cập nhật, npm để tải thư viện và Codex, kho phát hành của Google để tải Antigravity CLI khi bạn dùng Gemini, cộng với trang bạn tự mở trong tab web. Không thống kê, không có máy chủ riêng.

## Gặp lỗi

| Lỗi | Thử |
|---|---|
| Không nhận ra lệnh `nah` | Mở terminal mới. Vẫn không được thì vào folder nahcenter chạy lại `npm link`. |
| "running scripts is disabled on this system" | PowerShell đang chặn script của npm. Gõ `nah.cmd` (và `npm.cmd`), hoặc cho phép với riêng bạn: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| npm 12 báo đã chặn install script của `node-pty` | Trên Windows thì bỏ qua được, file cần dùng đã dựng sẵn. |
| Phiên báo chưa đăng nhập | Đăng nhập ở đúng nơi project nằm (Windows hoặc WSL), rồi gửi lại tin nhắn. |
| Phiên ChatGPT thiếu model, ví dụ chỉ có Luna | Xem email và tên gói ở **Cài đặt**, dòng ChatGPT. Thường là do Codex đã đăng nhập sẵn một tài khoản khác. |
| Project WSL không tìm thấy Claude Code | Cài trong WSL bằng lệnh ở trên, rồi mở phiên mới. |
| Biểu tượng Remote Control màu vàng | Chưa kết nối được, hoặc phiên đang dùng API key. Phần còn lại của phiên vẫn chạy. |

Gỡ Nah Center: cài bằng file cài đặt thì vào **Settings**, **Apps** của Windows. Cài từ mã nguồn thì đóng app, chạy `npm rm -g nahcenter`, rồi xóa folder nahcenter, `%APPDATA%\nahcenter`, `%LOCALAPPDATA%\nahcenter` và lối tắt "Nah Center" trong Start Menu. Phiên và cài đặt của Claude Code nằm trong `.claude`, không bị đụng tới.

## Tình trạng

Dự án cá nhân, làm cho việc hằng ngày của một người và chia sẻ nguyên trạng. Phần lớn kiểm tra chạy trên Linux với WSL giả lập. Mỗi file cài đặt được thử trên máy Windows thật trước khi đăng, nhưng máy đó không có WSL và card đồ họa, nên vẫn có thể gặp lỗi. Phần xem trên điện thoại mới chạy thử với Tailscale và VPS giả lập. Phiên ChatGPT và Gemini được thử trên đó với Codex và Antigravity CLI thật, nhưng mô hình trả lời là giả. Gặp lỗi thì mở issue, ghi bạn đã làm gì, phiên bản Windows và kết quả `node -v`. Ảnh chụp màn hình nhớ che tên project và key.

Rất hoan nghênh pull request. Mã nguồn là JavaScript thuần, không cần build: `src/main.js` là tiến trình chính của Electron, `src/engine.js` nói chuyện với Agent SDK, `src/codex.js` với Codex, `src/agy.js` với Antigravity CLI, cả ba thường chạy trong tiến trình nền (`src/host.js`), `src/wsl.js` lo phần WSL, `src/satellite/` là phần xem trên điện thoại, các file còn lại trong `src/` là giao diện.

## Giấy phép

[MIT](LICENSE), áp dụng cho mã nguồn trong repo này. Claude Code và Claude Agent SDK được cài từ npm và theo điều khoản riêng của Anthropic. Codex được tải từ npm khi bạn dùng ChatGPT lần đầu, theo [Apache License 2.0](https://github.com/openai/codex/blob/main/LICENSE). Antigravity CLI được tải từ Google khi bạn dùng Gemini lần đầu, theo điều khoản riêng của Google.

Icon trong `src/icons.js` lấy từ [It's Hover](https://www.itshover.com) và sửa lại cho hợp app, theo [Apache License 2.0](src/icons-LICENSE.txt). Icon loại file trong `src/filetypes` lấy từ [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), theo [MIT License](src/filetypes/LICENSE.txt).
