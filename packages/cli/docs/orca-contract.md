# Orca contract

Những gì `team` dựa vào ở Orca, đã kiểm chứng bằng spike ngày 2026-12-29 (Orca 1.4.324, Run `run_c533c1fc79a9`, worker `claude/haiku`). Khi Orca đổi phiên bản, chạy lại spike trước khi đổi adapter (`adapters/orca-cli.ts`).

## Lệnh `team` dùng

Mọi lệnh đều truyền `--json`, và là `orca orchestration <lệnh>` trừ `orca worktree rm`. Các lệnh phía Orchestrator (`run-create`, `task-create`, `task-list`, `worker-start`, `worktree rm`) truyền thêm `--environment local`, và `--run <id>` ở lệnh nào nhận flag này. Riêng `send --type worker_done` của worker không truyền hai flag đó.

| Bước | Lệnh Orca | Trả về (`result`) |
|---|---|---|
| Tạo Run | `run-create --objective <text>` | `runId, objective` |
| Tạo Task | `task-create --run <id> --task-title <text> --spec-file -` (spec qua stdin) | `taskId, status: "ready"` |
| Liệt kê Task | `task-list --run <id>` | `tasks[]: {id, status, title}`; status là một trong `pending, ready, dispatched, completed, failed, blocked` |
| Worker của Run (mỗi lệnh `team`) | `worker-list --run <id> --limit 100 [--cursor <c>]` | `workers[]: {dispatchId, taskId, state, attention?}`, mới nhất trước; còn trang thì có `nextCursor`, adapter đọc hết. `state` kết thúc: `succeeded, failed, stopped, abandoned`. `attention` là một trong `guidance, input, approval, failure, interruption, unverifiable` |
| Đọc worker (lệnh in cho Orchestrator) | `worker-read --dispatch <id> [--cursor <c>] [--limit <n>]` | `dispatchId, source, provider, transcript: {messages[], nextCursor, limited, returnedMessageCount}, cursor, status`: output có giới hạn, đọc tiếp bằng `--cursor`; đọc được cả sau khi terminal đã release. `team` không parse |
| Câu hỏi đang chờ (mỗi lệnh `team`) | `inbox --terminal run:<id> --pending-questions` | chỉ mailbox của coordinator (`--run` gồm cả mail gửi worker). `messages[]: {id, questionStatus, payload: {taskId, dispatchId}}`; chỉ lấy `pending`. Trả lời: `reply --id <msg> --run <id> --body <text>` |
| Permission prompt (chỉ khi có `attention: approval`) | `inbox --terminal run:<id> --full --limit 200` | `payload` là **chuỗi JSON** `{dispatchId, approval: {approvalId, state, summary: {title}}}`. Prompt mở là mail `type: escalation`, `state: open`; khi được trả lời hoặc hết hạn Orca gửi thêm mail (thường `type: status`) cùng `approvalId`, `state: answered\|expired`. Từ chối: `deny --dispatch <id> --prompt <approvalId> --reason <text>`. Duyệt: `approve` cùng flag, chỉ khi `body` của mail mở ghi sẵn lệnh đó (user bật cho coordinator duyệt và prompt không bắt người duyệt) |
| Start worker | `worker-start --run <id> --task <id> --worktree new-child --name <n> --base-branch <sha> --setup run` hoặc `--worktree path:<p>`, rồi `--agent <a> [--model <m>] [--effort <e>]` | `dispatchId, taskId, runId, agent, model, terminal, workspace` (`<repoId>::<path>`); `new-child` có thêm `baseRef, keptOpen` |
| Worker báo xong | (worker, qua `team submit`) `send --type worker_done --outcome succeeded\|failed --task-id <id> --dispatch-id <id> --report-path <p> --subject <s> --body-file -`. Không truyền `--run`: Dispatch đã xác định Run. Không truyền `--environment`: theo `send --help`, từ một agent flag này chạy lệnh trên server đó và không giao mail; `send` trơn mặc định gửi tới coordinator của worker. Chưa kiểm chứng việc giao mail từ `team submit` với Orca thật | Mail tới Run: `payload: {taskId, dispatchId, outcome, reportPath}` |
| Gửi tiếp việc cho worker đã xong | `send --to dispatch:<id> --subject <s> --body-file <f>` | `delivery: "follow_up"` cùng **`taskId` và `dispatchId` mới** |
| Worker còn sống không | `worker-list --run <id>` | Mỗi dòng có `state, liveness, terminalState` |
| Xóa worktree worker | `orca worktree rm --worktree path:<p> [--force]`. Không có `--force` thì Orca từ chối khi còn file untracked, nên `team close --remove-worktree` truyền nó khi chỉ còn report `.team/` untracked. Orca giữ branch local. Theo `--help` và mã CLI của Orca, chưa chạy với Orca thật | `removed: true` là đã xóa xong. `removing: true` (thêm `stopsCaller: true` khi gọi từ trong worktree đó) mới chỉ bắt đầu và còn có thể lỗi, nên adapter coi là lỗi và không event nào được ghi |

`--spec-file -`, `--worktree path:`, `--effort`, và `send` với `--body-file -` lấy từ `--help` của Orca, chưa chạy trong spike.

## Điều đã kiểm chứng và hệ quả cho thiết kế

| # | Quan sát | Hệ quả |
|---|---|---|
| 1 | `run-create` **giữ** các Run cũ của coordinator, và mail của chúng vẫn đánh thức coordinator. Lệnh không có `--run` dùng Run mới nhất. Chỉ `run-use` mới gỡ các Run khác | Adapter luôn truyền `--run`. Không bao giờ tự gọi `run-use`. Nhận lại Run ở session mới là bước tường minh (`team resume`), vì nó lấy Run khỏi session đang giữ |
| 2 | Orca không có lệnh nào tra Run theo worktree | `runId` lấy từ event `run.started` của feature, không hỏi Orca |
| 3 | `task-create` không có key idempotency: gọi hai lần tạo hai Task | `idem_key` của event `task.dispatched` chặn tạo trùng. `--retry-request <id>` chỉ dùng khi không biết một lệnh ghi đã thành công hay chưa |
| 4 | Payload `worker_done` có `outcome` và `reportPath`, **không có verdict**. `failed` chỉ có nghĩa là worker không làm xong được | Verdict (`implemented`, `pass`, `changes requested`…) đi qua `team submit --verdict` và nằm trong event `report.submitted`. `team submit` ghi event rồi gửi `worker_done` |
| 5 | Gửi tiếp việc cho worker đã xong tạo Task và Dispatch **mới** | Một round fix gửi qua `send` phải ghi `task.dispatched` với id mới lấy từ receipt |
| 6 | Sandbox của worker **chặn ghi ra ngoài workspace** (`/private/tmp`: "operation not permitted") | Report nằm trong workspace của worker, không nằm ở `/tmp` |
| 7 | `node:sqlite` chạy qua Bash ghi được vào `$(git rev-parse --git-common-dir)/team/` từ child worktree (spike chỉ với Claude). Codex `workspace-write` chỉ ghi được worktree và `writable_roots`, nên `team submit` vào `.git` báo "unable to open database file" nếu agent không escalate (run acceptance parallel-e2e) | `team.db` nằm ở `<main checkout>/.team`, thư mục có trong `writable_roots` của Codex |
| 8 | Tool Write của Claude hỏi quyền khi ghi vào `.git` ("sensitive file") | Agent không bao giờ tự ghi vào `.git`. DB nằm ngoài `.git`, ở `.team/` |
| 9 | `new-child` tạo worktree từ `refs/remotes/origin/main`, nên không có các commit local chưa push | `team dispatch` đọc commit của branch feature trước `worker-start`, truyền chính SHA đó vào `--base-branch` và ghi nó làm `start_commit`, nên branch tiến lên giữa chừng không làm lệch range review (đã thử 2026-12-29: `orca worktree create --base-branch <sha>` tạo worktree đúng tại SHA). Mỗi ticket một worktree (`--name <feature>-<NN>`). Chưa chạy nhiều `new-child` song song với Orca thật |
| 10 | Một permission prompt của worker đến coordinator dưới dạng `escalation`. Mail đó giữ `approval.state: "open"` cả sau khi đã trả lời; việc trả lời là một mail thứ hai (đọc từ mã Orca 1.4.324, chưa quan sát với prompt thật) | `team next` lấy trạng thái đang chờ từ `attention` của `worker-list`; prompt mở là `approvalId` chưa có mail đóng, mỗi prompt một mục. Duyệt hay từ chối là quyết định của Orchestrator hoặc PO, không tự động |
| 11 | Worker chết không báo (đóng trong Orca): Dispatch `failed` nhưng Task trở lại `ready` để start lại (`run_5d5c129290ba`, đọc ngày 2026-12-29) | Task coi là kết thúc khi `task-list` báo `completed, failed, blocked`, **hoặc** mọi Dispatch của nó trong `worker-list` đã kết thúc |
| 12 | Worktree con không có file untracked (`.env`…). `orca.yaml` đã commit có `scripts.setup` chạy khi Orca tạo worktree, với `ORCA_ROOT_PATH` (main checkout) và `ORCA_WORKTREE_PATH` (đã thử 2026-12-29: `worktree create --setup run` chạy setup symlink một file từ `$ORCA_ROOT_PATH`; chưa thử qua `worker-start`). Theo `worker-start --help`, không có `--setup` thì setup từ `orca.yaml` bị bỏ qua cho tới khi repo được duyệt trong Orca, và worktree đang có không chạy lại setup | `team dispatch` truyền `--setup run` khi tạo `new-child`; Orca từ chối flag này với `--worktree path:` |
| 13 | Project secrets của Orca (cài trong project settings) có trong biến môi trường của terminal Orca mở ở child worktree của project, và chỉ của project đó (đã thử 2026-12-29: `DATABASE_URL` của repo teams có, secret của project khác không). Agent khởi chạy bằng cùng đường gộp env theo code của Orca; chưa thấy trực tiếp trong một worker | Biến môi trường của worker đi qua Project secrets, không cần file. `orca.yaml` (dòng 12) chỉ dành cho công cụ bắt buộc đọc file |

## Session id của provider (nối Dispatch với usage)

Kiểm tra ngày 2026-12-30 trên một worker `claude` (structured session). Không lệnh Orca nào trả id này thành một trường:

- `worker-show --full`: `worker.effects[kind=terminal].sessionId` là session id **của Orca**, không phải của provider.
- `worker-read --json`: `sourceIdentity` là chuỗi mờ, đổi giữa các lần đọc. Id của Claude chỉ nằm bên trong `transcript.messages[].id` và `turnItemId`, định dạng nội bộ: không parse.

Nguồn dùng được là môi trường của lệnh mà agent tự chạy trong worker (`team submit`): Claude Code đặt `CLAUDE_CODE_SESSION_ID` (trùng `sessionId` trong transcript, [env-vars](https://code.claude.com/docs/en/env-vars)), Codex đặt `CODEX_THREAD_ID` (trùng id trong `session_meta` của rollout, [shell_environment.rs](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/shell_environment.rs)). Worker không chạy `team submit` thì session id là unknown. Một round fix gửi qua `send` chạy tiếp trong cùng session, nên usage của từng Dispatch phải cắt theo cửa sổ thời gian của nó. Hiện chưa thu usage: id này để cho nguồn usage sau này.
